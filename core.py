#!/usr/bin/env python3
"""
Analysis core for the "Carried or Got Carried" web app.

Reuses the scraping/parsing plumbing from valo_report.py but returns a single
JSON-serializable dict instead of writing xlsx. A global SQLite match cache
stores raw Henrik match JSON keyed by match_id -- matches are SHARED between
players, so this cache pays off across users (and within a lobby).
"""
from __future__ import annotations

import json
import os
import sqlite3
import threading
from datetime import datetime, timedelta

from valo_report import (
    Api, harvest_tracker_ids, fetch_match, parse_match, resolve_account,
    _slug, load_env,
    B_FREE_WIN, B_DRAGGED, B_HANDS_WON, B_HANDS_LOST,
)

CACHE_DB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cache.db")
LOOKBACK_DAYS = int(os.environ.get("ANALYZE_LOOKBACK_DAYS", "120"))

TIERS = {3: "Iron 1", 4: "Iron 2", 5: "Iron 3", 6: "Bronze 1", 7: "Bronze 2",
         8: "Bronze 3", 9: "Silver 1", 10: "Silver 2", 11: "Silver 3",
         12: "Gold 1", 13: "Gold 2", 14: "Gold 3", 15: "Platinum 1",
         16: "Platinum 2", 17: "Platinum 3", 18: "Diamond 1", 19: "Diamond 2",
         20: "Diamond 3", 21: "Ascendant 1", 22: "Ascendant 2", 23: "Ascendant 3",
         24: "Immortal 1", 25: "Immortal 2", 26: "Immortal 3", 27: "Radiant"}

_db_lock = threading.Lock()


def _db():
    conn = sqlite3.connect(CACHE_DB, check_same_thread=False)
    conn.execute("CREATE TABLE IF NOT EXISTS matches (match_id TEXT PRIMARY KEY, json TEXT)")
    return conn


def elo_to_rank(elo):
    elo = max(0, int(round(elo)))
    tier = 3 + elo // 100
    rr = elo % 100
    if tier >= 27:
        return "Radiant", min(999, elo - 2400)
    return TIERS.get(tier, f"tier{tier}"), rr


def _kda(s):
    try:
        return tuple(int(x) for x in str(s).split("/"))
    except Exception:
        return (0, 0, 0)


def _cached_match(api, region, match_id):
    """Return raw Henrik match data, using the shared SQLite cache."""
    with _db_lock:
        conn = _db()
        row = conn.execute("SELECT json FROM matches WHERE match_id=?", (match_id,)).fetchone()
        conn.close()
    if row:
        return json.loads(row[0])
    data = fetch_match(api, region, match_id)        # may raise; caller handles
    with _db_lock:
        conn = _db()
        conn.execute("INSERT OR REPLACE INTO matches VALUES (?,?)", (match_id, json.dumps(data)))
        conn.commit()
        conn.close()
    return data


def _why(g):
    """Survival-first explanation for a cost game."""
    k, d, a = _kda(g["my_kda"])
    try:
        mr, opp = (int(x) for x in str(g["score"]).split("-"))
    except Exception:
        mr, opp = 0, 0
    rounds = (mr + opp) or 1
    dpr = round(d / rounds, 2)
    kd = round(k / max(1, d), 2)
    if dpr >= 0.8:
        verdict = "Traded yourself out too early — play for the next round, not the highlight."
    elif kd < 0.8 and g["my_hs_pct"] >= 25:
        verdict = "Aim was there but you died in bad spots — positioning, not aim."
    else:
        verdict = "Flat game across the board — reset and refocus."
    return {"deaths": d, "rounds": rounds, "dpr": dpr, "kd": kd, "verdict": verdict}


def analyze_profile(riot, region=None, progress=None):
    """Analyze the CURRENT ACT for a Riot ID. progress(done, total, msg) optional."""
    load_env()
    api = Api(os.environ["HENRIK_API_KEY"])
    name, tag = riot.split("#", 1)

    def step(done, total, msg):
        if progress:
            progress(done, total, msg)

    step(0, 0, "Looking up account...")
    puuid, acc_region = resolve_account(api, name, tag)
    region = region or acc_region

    step(0, 0, "Fetching match list from tracker.gg...")
    stop = (datetime.now() - timedelta(days=LOOKBACK_DAYS)).timestamp()
    tmatches = harvest_tracker_ids(name, tag, stop_before=stop)
    if not tmatches:
        raise ValueError("No competitive matches found for that Riot ID.")
    season_id = tmatches[0]["season_id"]
    season_name = tmatches[0]["season_name"]
    ids = [m["id"] for m in tmatches if m["season_id"] == season_id]
    total = len(ids)

    games = []
    for i, mid in enumerate(ids, 1):
        step(i, total, f"Analyzing game {i}/{total}...")
        try:
            data = _cached_match(api, region, mid)
            game, _rows = parse_match(data, puuid)
        except Exception:
            continue
        if game:
            games.append(game)
    if not games:
        raise ValueError("Could not parse any matches (they may be too old to fetch).")

    # rank + RR economy from mmr-history
    try:
        mmr = api.get(f"/v1/mmr-history/{region}/{name}/{tag}") or []
    except Exception:
        mmr = []
    rr_by_id = {e["match_id"]: e["mmr_change_to_last_game"] for e in mmr}
    wins_rr = [e["mmr_change_to_last_game"] for e in mmr if e["mmr_change_to_last_game"] > 0]
    loss_rr = [e["mmr_change_to_last_game"] for e in mmr if e["mmr_change_to_last_game"] < 0]
    avg_win = round(sum(wins_rr) / len(wins_rr), 1) if wins_rr else 20.0
    avg_loss = round(sum(loss_rr) / len(loss_rr), 1) if loss_rr else -20.0
    cur = mmr[0] if mmr else {}
    cur_elo = cur.get("elo", 0)
    cur_rank = cur.get("currenttierpatched", "Unranked")
    cur_rr = cur.get("ranking_in_tier", 0)
    card = (cur.get("images") or {}).get("small") if isinstance(cur.get("images"), dict) else None

    # buckets
    n = len(games)
    wins = sum(1 for g in games if g["result"] == "Win")
    losses = n - wins
    carried = sum(1 for g in games if g["bucket"] == B_HANDS_WON)
    got_carried = sum(1 for g in games if g["bucket"] == B_FREE_WIN)
    dragged = sum(1 for g in games if g["bucket"] == B_DRAGGED)
    costed = sum(1 for g in games if g["bucket"] == B_HANDS_LOST)
    hands = carried + costed

    def pc(x):
        return round(x / n * 100, 1) if n else 0

    # rank simulation: win every controllable loss
    cost_games_raw = [g for g in games if g["bucket"] == B_HANDS_LOST]
    swing = sum(avg_win - rr_by_id.get(g["match_id"], avg_loss) for g in cost_games_raw)
    sim_elo = cur_elo + swing
    sim_name, sim_rr = elo_to_rank(sim_elo)
    sim_wins = wins + costed
    break_even = round(abs(avg_loss) / (avg_win + abs(avg_loss)) * 100) if (avg_win + abs(avg_loss)) else 50

    cost_games = []
    for g in sorted(cost_games_raw, key=lambda g: g.get("started_raw") or 0, reverse=True):
        w = _why(g)
        cost_games.append({
            "date": g["date"], "map": g["map"], "agent": g["my_agent"],
            "score": g["score"], "acs": g["my_acs"], "kda": g["my_kda"],
            "kd": w["kd"], "hs": g["my_hs_pct"], "deaths": w["deaths"],
            "dpr": w["dpr"], "acs_vs_team": g["acs_vs_team"],
            "rr": rr_by_id.get(g["match_id"]), "verdict": w["verdict"],
        })

    return {
        "riot": f"{name}#{tag}", "region": region,
        "season": season_name,
        "rank": {"name": cur_rank, "rr": cur_rr, "elo": cur_elo, "card": card},
        "totals": {"games": n, "wins": wins, "losses": losses, "winrate": pc(wins)},
        "buckets": {
            "carried": {"n": carried, "pct": pc(carried)},
            "got_carried": {"n": got_carried, "pct": pc(got_carried)},
            "dragged": {"n": dragged, "pct": pc(dragged)},
            "costed": {"n": costed, "pct": pc(costed)},
        },
        "wins_split": {
            "carried": carried, "got_carried": got_carried,
            "carried_pct": round(carried / wins * 100) if wins else 0,
            "got_carried_pct": round(got_carried / wins * 100) if wins else 0,
        },
        "losses_split": {
            "costed": costed, "dragged": dragged,
            "costed_pct": round(costed / losses * 100) if losses else 0,
            "dragged_pct": round(dragged / losses * 100) if losses else 0,
        },
        "controllable": {
            "games": hands, "won": carried, "lost": costed,
            "winrate": round(carried / hands * 100) if hands else 0,
        },
        "rr_economy": {"win": avg_win, "loss": avg_loss, "break_even": break_even},
        "sim": {
            "record": f"{sim_wins}W-{n - sim_wins}L",
            "winrate": round(sim_wins / n * 100) if n else 0,
            "rr_swing": round(swing),
            "from_rank": f"{cur_rank} ({cur_rr} RR)",
            "to_rank": f"{sim_name} ({sim_rr} RR)",
            "to_rank_name": sim_name,
        },
        "cost_games": cost_games,
    }


if __name__ == "__main__":
    import sys
    print(json.dumps(analyze_profile(sys.argv[1] if len(sys.argv) > 1 else "yunar#leman",
                                     progress=lambda d, t, m: print(f"  {m}", file=sys.stderr)),
                     indent=2, ensure_ascii=False))
