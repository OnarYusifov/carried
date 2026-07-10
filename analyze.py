#!/usr/bin/env python3
"""
Analyze a career xlsx produced by valo_report.py:

  1. Deep-dive every game you COST (bucket "In Your Hands (cost loss)").
  2. Simulate: if you'd won every game that was in your control, what would
     your winrate be -- and, using your real per-game RR from Henrik's
     mmr-history, what rank would that put you at?

Usage:
  python analyze.py                       # uses .env RIOT_ID/REGION + newest xlsx
  python analyze.py --file yunar_leman_2026-05-23_to_today.xlsx
"""
from __future__ import annotations

import argparse
import glob
import os
import sys

import requests
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill

from valo_report import load_env, Api, GAME_COLUMNS  # reuse plumbing

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

COST_BUCKET = "In Your Hands (cost loss)"
HANDS_BUCKETS = {COST_BUCKET, "In Your Hands (earned win)"}

# Henrik / Riot competitive tier id -> name
TIERS = {3: "Iron 1", 4: "Iron 2", 5: "Iron 3", 6: "Bronze 1", 7: "Bronze 2",
         8: "Bronze 3", 9: "Silver 1", 10: "Silver 2", 11: "Silver 3",
         12: "Gold 1", 13: "Gold 2", 14: "Gold 3", 15: "Platinum 1",
         16: "Platinum 2", 17: "Platinum 3", 18: "Diamond 1", 19: "Diamond 2",
         20: "Diamond 3", 21: "Ascendant 1", 22: "Ascendant 2", 23: "Ascendant 3",
         24: "Immortal 1", 25: "Immortal 2", 26: "Immortal 3", 27: "Radiant"}


def elo_to_rank(elo):
    """Henrik elo = (tier-3)*100 + RR-in-tier (continuous up to Immortal 3)."""
    elo = max(0, int(round(elo)))
    tier = 3 + elo // 100
    rr = elo % 100
    if tier >= 27:
        return "Radiant", elo - 2400  # approx; Radiant is leaderboard-based
    return TIERS.get(tier, f"tier{tier}"), rr


def read_sheet(ws):
    rows = ws.iter_rows(values_only=True)
    header = list(next(rows))
    out = []
    for r in rows:
        if r and any(c is not None for c in r):
            out.append(dict(zip(header, r)))
    return out


def fetch_mmr_history(api, region, name, tag):
    data = api.get(f"/v1/mmr-history/{region}/{name}/{tag}")
    return data or []


def main():
    load_env()
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", default=None, help="career xlsx (default: newest *_to_today / *.xlsx)")
    ap.add_argument("--riot", default=os.environ.get("RIOT_ID"))
    ap.add_argument("--region", default=os.environ.get("REGION", "eu"))
    args = ap.parse_args()

    path = args.file
    if not path:
        cands = sorted(glob.glob("*_to_today.xlsx")) or sorted(glob.glob("*.xlsx"))
        if not cands:
            sys.exit("No xlsx found. Run valo_report.py first.")
        path = cands[-1]
    print(f"Analyzing: {path}\n")

    wb = load_workbook(path, data_only=True)
    games = read_sheet(wb["Games"])
    players = read_sheet(wb["Players"])

    name, tag = args.riot.split("#", 1)
    api = Api(os.environ["HENRIK_API_KEY"])
    mmr = fetch_mmr_history(api, args.region, name, tag)
    rr_by_id = {e["match_id"]: e["mmr_change_to_last_game"] for e in mmr}
    wins = [e["mmr_change_to_last_game"] for e in mmr if e["mmr_change_to_last_game"] > 0]
    losses = [e["mmr_change_to_last_game"] for e in mmr if e["mmr_change_to_last_game"] < 0]
    avg_win = round(sum(wins) / len(wins), 1) if wins else 20.0
    avg_loss = round(sum(losses) / len(losses), 1) if losses else -20.0
    cur = mmr[0] if mmr else {}
    cur_elo = cur.get("elo", 0)
    cur_rank = cur.get("currenttierpatched", "?")
    cur_rr = cur.get("ranking_in_tier", 0)

    # players grouped by match for party/teammate context
    pl_by_match = {}
    for p in players:
        pl_by_match.setdefault(p["match_id"], []).append(p)

    cost = [g for g in games if g["bucket"] == COST_BUCKET]
    hands = [g for g in games if g["bucket"] in HANDS_BUCKETS]
    total = len(games)
    wins_n = sum(1 for g in games if g["result"] == "Win")

    # ----------------------------------------------------------------- #
    # PART 1 — games you cost
    # ----------------------------------------------------------------- #
    print("=" * 78)
    print(f"PART 1 — GAMES YOU COST ({len(cost)} of {total})")
    print("  (lost while your ACS was below your team's average)")
    print("=" * 78)
    for g in cost:
        mates = [p for p in pl_by_match.get(g["match_id"], [])
                 if p["side"] == "Ally" and not p["is_me"]]
        top = max(mates, key=lambda p: p["acs"] or 0) if mates else None
        rr = rr_by_id.get(g["match_id"])
        rr_s = f"{rr:+d} RR" if isinstance(rr, int) else "n/a"
        print(f"\n  {g['date']}  {g['map']}  ({g['score']})   {rr_s}")
        print(f"     you: ACS {g['my_acs']}  ({g['acs_vs_team']:+} vs team avg {g['team_avg_acs']}),"
              f"  KDA {g['my_kda']},  HS {g['my_hs_pct']}%,  rank-in-team {g['team_acs_rank']}")
        print(f"     queued with: {g['my_party_with']}")
        if top:
            print(f"     top teammate: {top['name']}#{top['tag']} ({top['agent']}) ACS {top['acs']}")
    # patterns
    if cost:
        avg_deficit = round(sum(g["acs_vs_team"] for g in cost) / len(cost), 1)
        from collections import Counter
        maps = Counter(g["map"] for g in cost)
        print("\n  " + "-" * 40)
        print(f"  Pattern: avg ACS deficit in these games: {avg_deficit} below team")
        print(f"  Maps: {', '.join(f'{m} x{c}' for m, c in maps.most_common())}")
        net_rr = sum(rr_by_id.get(g["match_id"], avg_loss) for g in cost)
        print(f"  Net RR bled in cost games: {net_rr:+.0f}")

    # ----------------------------------------------------------------- #
    # PART 2 — simulation
    # ----------------------------------------------------------------- #
    print("\n" + "=" * 78)
    print("PART 2 — 'WHAT IF I WON THE GAMES I CONTROLLED' SIMULATION")
    print("=" * 78)
    actual_wr = wins_n / total * 100 if total else 0
    sim_wins = wins_n + len(cost)
    sim_wr = sim_wins / total * 100 if total else 0
    hands_won = sum(1 for g in hands if g["result"] == "Win")
    print(f"\n  Current rank:        {cur_rank}  ({cur_rr} RR,  elo {cur_elo})")
    print(f"  RR economy:          win {avg_win:+} / loss {avg_loss:+}  "
          f"(you need ~{abs(avg_loss)/(avg_win+abs(avg_loss))*100:.0f}% winrate just to hold rank)")
    print(f"\n  Actual record:       {wins_n}W-{total-wins_n}L   ({actual_wr:.1f}% winrate)")
    print(f"  In-your-hands games: {len(hands)}  (won {hands_won}, lost {len(cost)})  "
          f"-> controllable winrate {hands_won/len(hands)*100:.0f}%" if hands else "")
    print(f"\n  SIMULATED (win all {len(cost)} controllable losses):")
    print(f"     record  {sim_wins}W-{total-sim_wins}L   ({sim_wr:.1f}% winrate)")

    # RR: replace each cost game's actual change with an average win
    swing = 0.0
    for g in cost:
        actual = rr_by_id.get(g["match_id"], avg_loss)
        swing += (avg_win - actual)
    sim_elo = cur_elo + swing
    sim_name, sim_rr = elo_to_rank(sim_elo)
    print(f"\n     RR swing from flipping those games: {swing:+.0f} RR")
    print(f"     projected rank:  {cur_rank} ({cur_rr} RR)  ->  {sim_name} ({sim_rr} RR)")
    print(f"\n  (Estimate: assumes an average win = {avg_win:+} RR and that MMR/RR gains")
    print(f"   don't compound across the flipped games. Real climb would likely be a bit")
    print(f"   higher, since winning also raises the RR you earn per future win.)")

    # ----------------------------------------------------------------- #
    # write an Analysis sheet alongside (separate file to avoid locks)
    # ----------------------------------------------------------------- #
    out = path.replace(".xlsx", "_ANALYSIS.xlsx")
    awb = Workbook()
    ws = awb.active
    ws.title = "Cost Losses"
    cols = ["date", "map", "score", "rr_change", "my_acs", "acs_vs_team",
            "team_avg_acs", "my_kda", "my_hs_pct", "team_acs_rank", "my_party_with"]
    ws.append(cols)
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="9C2A2A")
    for g in cost:
        ws.append([g["date"], g["map"], g["score"], rr_by_id.get(g["match_id"]),
                   g["my_acs"], g["acs_vs_team"], g["team_avg_acs"], g["my_kda"],
                   g["my_hs_pct"], g["team_acs_rank"], g["my_party_with"]])
    s = awb.create_sheet("Rank Sim")
    for label, val in [
        ("Current rank", f"{cur_rank} ({cur_rr} RR)"),
        ("RR per win / loss", f"{avg_win:+} / {avg_loss:+}"),
        ("Actual record", f"{wins_n}W-{total-wins_n}L ({actual_wr:.1f}%)"),
        ("Controllable winrate", f"{hands_won}/{len(hands)}" if hands else "-"),
        ("If you won all controllable losses", f"{sim_wins}W-{total-sim_wins}L ({sim_wr:.1f}%)"),
        ("RR swing", f"{swing:+.0f}"),
        ("Projected rank", f"{sim_name} ({sim_rr} RR)"),
    ]:
        s.append([label, val])
    s.column_dimensions["A"].width = 36
    s.column_dimensions["B"].width = 26
    for c in range(1, len(cols) + 1):
        ws.column_dimensions[chr(64 + c)].width = 16
    awb.save(out)
    print(f"\nWrote -> {out}")


if __name__ == "__main__":
    main()
