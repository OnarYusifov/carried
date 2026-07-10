#!/usr/bin/env python3
"""Individual-play breakdown from a career xlsx (no teammate stats).

Profiles YOUR performance: how your stats differ between games you won on
your own merit vs games you cost, plus per-agent and per-map individual form.
"""
from __future__ import annotations
import argparse, glob, statistics, sys
from collections import defaultdict
from openpyxl import load_workbook

sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def read_games(path):
    wb = load_workbook(path, data_only=True)
    g = wb["Games"]; hdr = [c.value for c in g[1]]
    rows = []
    for r in g.iter_rows(min_row=2, values_only=True):
        if r and any(c is not None for c in r):
            rows.append(dict(zip(hdr, r)))
    return rows


def kda(s):
    try:
        k, d, a = (int(x) for x in str(s).split("/"))
        return k, d, a
    except Exception:
        return 0, 0, 0


def stat_block(games):
    if not games:
        return None
    acs = [g["my_acs"] for g in games]
    ks = [kda(g["my_kda"])[0] for g in games]
    ds = [kda(g["my_kda"])[1] for g in games]
    hs = [g["my_hs_pct"] for g in games]
    kd = [k / max(1, d) for k, d in ((kda(g["my_kda"])[0], kda(g["my_kda"])[1]) for g in games)]
    return {
        "n": len(games),
        "acs": round(statistics.mean(acs), 1),
        "acs_sd": round(statistics.pstdev(acs), 1) if len(acs) > 1 else 0,
        "kd": round(statistics.mean(kd), 2),
        "k": round(statistics.mean(ks), 1),
        "d": round(statistics.mean(ds), 1),
        "hs": round(statistics.mean(hs), 1),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", default=None)
    args = ap.parse_args()
    path = args.file or (sorted(glob.glob("*V26*A3.xlsx")) or sorted(glob.glob("*.xlsx")))[-1]
    games = read_games(path)
    print(f"Individual breakdown: {path}  ({len(games)} games)\n")

    cost = [g for g in games if g["bucket"] == "In Your Hands (cost loss)"]
    earned = [g for g in games if g["bucket"] == "In Your Hands (earned win)"]
    overall = stat_block(games)

    print("=" * 70)
    print("YOUR STAT PROFILE BY OUTCOME")
    print("=" * 70)
    print(f"  {'bucket':<26}{'n':>4}{'ACS':>8}{'±sd':>7}{'K/D':>7}{'HS%':>7}")
    for label, grp in [("Earned wins (you carried)", earned),
                       ("Games you COST", cost),
                       ("All games", games)]:
        b = stat_block(grp)
        if b:
            print(f"  {label:<26}{b['n']:>4}{b['acs']:>8}{b['acs_sd']:>7}{b['kd']:>7}{b['hs']:>7}")

    if earned and cost:
        be, bc = stat_block(earned), stat_block(cost)
        print("\n  THE GAP (earned win -> cost loss):")
        print(f"     ACS:  {be['acs']} -> {bc['acs']}   ({bc['acs']-be['acs']:+.0f})")
        print(f"     K/D:  {be['kd']} -> {bc['kd']}   ({bc['kd']-be['kd']:+.2f})")
        print(f"     HS%:  {be['hs']} -> {bc['hs']}   ({bc['hs']-be['hs']:+.1f})")

    print("\n  Consistency: your ACS swings ±{} around {} (mean)."
          .format(overall["acs_sd"], overall["acs"]))
    print("  (high spread = coinflip player; tight spread = reliable floor)")

    # per agent
    print("\n" + "=" * 70)
    print("BY AGENT (your individual form)")
    print("=" * 70)
    by_agent = defaultdict(list)
    for g in games:
        by_agent[g["my_agent"]].append(g)
    print(f"  {'agent':<14}{'n':>4}{'WR':>7}{'ACS':>8}{'K/D':>7}{'HS%':>7}")
    for ag, grp in sorted(by_agent.items(), key=lambda kv: -len(kv[1])):
        b = stat_block(grp)
        w = sum(1 for x in grp if x["result"] == "Win")
        print(f"  {ag:<14}{b['n']:>4}{w/len(grp)*100:>6.0f}%{b['acs']:>8}{b['kd']:>7}{b['hs']:>7}")

    # per map
    print("\n" + "=" * 70)
    print("BY MAP (your individual form)")
    print("=" * 70)
    by_map = defaultdict(list)
    for g in games:
        by_map[g["map"]].append(g)
    print(f"  {'map':<12}{'n':>4}{'WR':>7}{'ACS':>8}{'K/D':>7}{'HS%':>7}")
    for mp, grp in sorted(by_map.items(), key=lambda kv: sum(1 for x in kv[1] if x["result"]=="Win")/len(kv[1])):
        b = stat_block(grp)
        w = sum(1 for x in grp if x["result"] == "Win")
        print(f"  {mp:<12}{b['n']:>4}{w/len(grp)*100:>6.0f}%{b['acs']:>8}{b['kd']:>7}{b['hs']:>7}")


if __name__ == "__main__":
    main()
