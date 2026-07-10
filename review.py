#!/usr/bin/env python3
"""
Post-session review.  Run this after you play:

    python review.py

It (1) fetches your newly-played Competitive games, (2) finds the ones YOU cost
(lost while underperforming your team), and (3) tells you which they are and why
-- with survival front and centre, since that's your focus.

Only the games added THIS run are reviewed, so you won't re-read old ones.
"""
from __future__ import annotations
import glob
import json
import os
import subprocess
import sys

from openpyxl import load_workbook

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
HERE = os.path.dirname(os.path.abspath(__file__))
COST = "In Your Hands (cost loss)"


def kda(s):
    try:
        return tuple(int(x) for x in str(s).split("/"))
    except Exception:
        return (0, 0, 0)


def load_games(path):
    wb = load_workbook(path, data_only=True)
    g = wb["Games"]; hdr = [c.value for c in g[1]]
    out = {}
    for r in g.iter_rows(min_row=2, values_only=True):
        if r and any(c is not None for c in r):
            d = dict(zip(hdr, r))
            out[d["match_id"]] = d
    return out


def why(g):
    """Survival-first explanation of why this game was on you."""
    k, d, a = kda(g["my_kda"])
    try:
        mr, opp = (int(x) for x in str(g["score"]).split("-"))
    except Exception:
        mr, opp = 0, 0
    rounds = mr + opp or 1
    dpr = d / rounds
    kd = k / max(1, d)
    lines = []
    # survival (the lever you chose)
    survive = ("you survived well" if dpr < 0.6 else
               "you died a lot" if dpr < 0.8 else "you died almost every round")
    lines.append(f"SURVIVAL: {d} deaths in {rounds} rounds = {dpr:.2f}/round, K/D {kd:.2f}  ({survive})")
    # impact
    lines.append(f"IMPACT:   {g['my_acs']} ACS, {abs(g['acs_vs_team']):.0f} below your team avg "
                 f"-> {g['team_acs_rank']} on your team")
    # aim
    if g["my_hs_pct"] < 25:
        lines.append(f"AIM:      {g['my_hs_pct']}% headshots (low) -- aim was off this game")
    # verdict
    if dpr >= 0.8:
        verdict = "Trading yourself out too early. Survive = play for the next round, not the highlight."
    elif kd < 0.8 and g["my_hs_pct"] >= 25:
        verdict = "Aim was there but you kept dying in bad spots -- positioning/timing, not aim."
    else:
        verdict = "Low output across the board -- a flat game; reset and refocus."
    lines.append(f"VERDICT:  {verdict}")
    return lines


def main():
    print("Fetching your newly-played games ...\n")
    proc = subprocess.run([sys.executable, os.path.join(HERE, "valo_report.py"), "--update"],
                          cwd=HERE)
    if proc.returncode != 0:
        sys.exit("valo_report.py failed -- see output above.")

    # find the most recent run's sidecar
    sidecars = sorted(glob.glob(os.path.join(HERE, "*.xlsx.lastrun.json")),
                      key=os.path.getmtime)
    if not sidecars:
        sys.exit("No lastrun record found.")
    info = json.load(open(sidecars[-1], encoding="utf-8"))
    out, added = info["out"], info["added"]

    print("\n" + "=" * 74)
    if not added:
        print("No new games since last run. Nothing to review -- go play some. :)")
        print("=" * 74)
        return

    games = load_games(out)
    new = [games[mid] for mid in added if mid in games]
    cost = [g for g in new if g["bucket"] == COST]
    new.sort(key=lambda g: g.get("started_raw") or 0, reverse=True)
    cost.sort(key=lambda g: g.get("started_raw") or 0, reverse=True)

    wins = sum(1 for g in new if g["result"] == "Win")
    print(f"SESSION REVIEW  —  {len(new)} new games  ({wins}W-{len(new)-wins}L)")
    print(f"Games YOU cost: {len(cost)}")
    print("=" * 74)

    if not cost:
        print("\nNo games you cost this session. Clean play -- keep it up.")
        return

    print("\nThese are the games to review:\n")
    for g in cost:
        print(f"  ● {g['date']}   {g['map']}   {g['score']}   ({g['my_agent']})")
        for line in why(g):
            print(f"      {line}")
        print()

    # session takeaway on survival
    deaths = [kda(g["my_kda"])[1] for g in cost]
    avg_d = sum(deaths) / len(deaths)
    print("-" * 74)
    print(f"Across the games you cost this session: avg {avg_d:.1f} deaths/game.")
    print("Watch the replays focusing ONLY on your deaths: were you first to die,")
    print("caught off-angle, or over-rotating? That's your rank lever.")


if __name__ == "__main__":
    main()
