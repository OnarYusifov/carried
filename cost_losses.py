#!/usr/bin/env python3
"""Write a standalone sheet of every game you COST + your individual stats.

A "cost" game = bucket "In Your Hands (cost loss)" (you lost while your ACS
was below your team average). Focus is entirely on YOUR stats.
"""
from __future__ import annotations
import argparse, glob, os, sys, statistics
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill, Border, Side

from valo_report import load_env, Api

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
COST = "In Your Hands (cost loss)"


def kda(s):
    try:
        return tuple(int(x) for x in str(s).split("/"))
    except Exception:
        return (0, 0, 0)


def main():
    load_env()
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", default=None)
    ap.add_argument("--riot", default=os.environ.get("RIOT_ID"))
    ap.add_argument("--region", default=os.environ.get("REGION", "eu"))
    args = ap.parse_args()
    path = args.file or (sorted(glob.glob("*V26*A3.xlsx")) or sorted(glob.glob("*.xlsx")))[-1]

    wb = load_workbook(path, data_only=True)
    g = wb["Games"]; hdr = [c.value for c in g[1]]
    rows = [dict(zip(hdr, r)) for r in g.iter_rows(min_row=2, values_only=True)
            if r and any(c is not None for c in r)]
    cost = [r for r in rows if r["bucket"] == COST]
    cost.sort(key=lambda r: r.get("started_raw") or 0, reverse=True)

    # RR per game (recent games only; blank if older than mmr-history window)
    rr_by_id = {}
    try:
        name, tag = args.riot.split("#", 1)
        api = Api(os.environ["HENRIK_API_KEY"])
        mmr = api.get(f"/v1/mmr-history/{args.region}/{name}/{tag}") or []
        rr_by_id = {e["match_id"]: e["mmr_change_to_last_game"] for e in mmr}
    except Exception as exc:
        print(f"(could not fetch RR history: {exc})")

    out_wb = Workbook()
    ws = out_wb.active
    ws.title = "Games I Cost"

    cols = ["Date", "Map", "Agent", "Score", "ACS", "K", "D", "A", "K/D",
            "HS%", "RR", "ACS vs team", "Place in team"]
    title = f"GAMES I COST  —  {len(cost)} of {len(rows)} ({len(cost)/len(rows)*100:.0f}%)  —  lost while underperforming my team"
    ws.append([title])
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(cols))
    ws["A1"].font = Font(bold=True, size=13, color="FFFFFF")
    ws["A1"].fill = PatternFill("solid", fgColor="7A1F1F")
    ws["A1"].alignment = Alignment(horizontal="center")

    ws.append(cols)
    for c in ws[2]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="9C2A2A")
        c.alignment = Alignment(horizontal="center")

    thin = Side(style="thin", color="DDDDDD")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    acs_vals = []
    for r in cost:
        k, d, a = kda(r["my_kda"])
        rr = rr_by_id.get(r["match_id"])
        acs_vals.append(r["my_acs"])
        ws.append([
            r["date"], r["map"], r["my_agent"], r["score"], r["my_acs"],
            k, d, a, round(k / max(1, d), 2), r["my_hs_pct"],
            rr if isinstance(rr, int) else "", r["acs_vs_team"], r["team_acs_rank"],
        ])
        row = ws.max_row
        for c in ws[row]:
            c.alignment = Alignment(horizontal="center")
            c.border = border
        # red-flag your worst games (ACS < 150)
        if r["my_acs"] < 150:
            ws.cell(row=row, column=5).fill = PatternFill("solid", fgColor="FFC7CE")

    # averages row
    avgr = ws.max_row + 1
    ws.append(["AVERAGE", "", "", "",
               round(statistics.mean(acs_vals), 1) if acs_vals else 0,
               round(statistics.mean([kda(r["my_kda"])[0] for r in cost]), 1),
               round(statistics.mean([kda(r["my_kda"])[1] for r in cost]), 1),
               round(statistics.mean([kda(r["my_kda"])[2] for r in cost]), 1),
               round(statistics.mean([kda(r["my_kda"])[0] / max(1, kda(r["my_kda"])[1]) for r in cost]), 2),
               round(statistics.mean([r["my_hs_pct"] for r in cost]), 1),
               sum(v for v in (rr_by_id.get(r["match_id"]) for r in cost) if isinstance(v, int)),
               round(statistics.mean([r["acs_vs_team"] for r in cost]), 1), ""])
    for c in ws[avgr]:
        c.font = Font(bold=True)
        c.fill = PatternFill("solid", fgColor="F2DCDB")
        c.alignment = Alignment(horizontal="center")

    widths = [17, 10, 10, 8, 7, 5, 5, 5, 7, 7, 7, 12, 13]
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[chr(64 + i)].width = w
    ws.freeze_panes = "A3"

    out = path.replace(".xlsx", "_COST_LOSSES.xlsx")
    out_wb.save(out)
    print(f"Wrote {len(cost)} cost-loss games -> {out}")
    print(f"  avg in these games: ACS {round(statistics.mean(acs_vals),1)}, "
          f"HS {round(statistics.mean([r['my_hs_pct'] for r in cost]),1)}%")


if __name__ == "__main__":
    main()
