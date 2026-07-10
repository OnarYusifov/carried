#!/usr/bin/env python3
"""
Valorant career scraper + 30/30/40 control analysis.

Pulls every stored Competitive match for a Riot ID from the HenrikDev API,
classifies each game by whether the result was in your control, records full
party (premade) metadata for all 10 players, and writes an incremental .xlsx.

Re-running the script only fetches games it hasn't seen yet (dedup by match_id),
then appends them -- so adding 10 new games never re-checks the old hundreds.

Buckets (Result x team-relative ACS):
    Won  + your ACS BELOW your 4 teammates' avg -> "Free Win (carried)"   [the ~30%]
    Lost + your ACS ABOVE your 4 teammates' avg -> "Dragged Down"         [the ~30%]
    otherwise (your play matched the result)    -> "In Your Hands"        [the ~40%]
"""

from __future__ import annotations

import argparse
import os
import sys
import time
from collections import Counter
from datetime import datetime, timezone

import requests
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

API_BASE = "https://api.henrikdev.xyz/valorant"
MIN_INTERVAL = 2.1          # seconds between requests (30 req/min Standard tier)
MAX_RETRIES = 5
PAGE_SIZE = 100             # stored-matches page size
CHECKPOINT_EVERY = 15       # save the workbook every N newly-fetched matches

# Bucket labels (kept as constants so the Summary sheet stays in sync)
B_FREE_WIN = "Free Win (carried)"
B_DRAGGED = "Dragged Down"
B_HANDS_WON = "In Your Hands (earned win)"
B_HANDS_LOST = "In Your Hands (cost loss)"

GAME_COLUMNS = [
    "match_id", "date", "map", "result", "score",
    "my_agent", "my_rank", "my_acs", "team_avg_acs", "acs_vs_team",
    "team_acs_rank", "my_kda", "my_hs_pct", "bucket", "bucket_reason",
    "my_party_size", "my_party_with", "my_team_parties", "enemy_parties",
    "ally_1", "ally_2", "ally_3", "ally_4", "ally_5",
    "enemy_1", "enemy_2", "enemy_3", "enemy_4", "enemy_5",
    "started_raw",  # epoch seconds, used for sorting (hidden-ish, kept last)
]

PLAYER_COLUMNS = [
    "match_id", "date", "map", "side", "is_me", "name", "tag",
    "party_id", "party_label", "party_size", "agent", "rank",
    "acs", "kills", "deaths", "assists", "kd", "hs_pct", "won",
]


# --------------------------------------------------------------------------- #
# Config / env
# --------------------------------------------------------------------------- #
def load_env(path=".env"):
    """Minimal .env loader (no external dependency)."""
    if os.path.exists(path):
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, _, val = line.partition("=")
                os.environ.setdefault(key.strip(), val.strip())


# --------------------------------------------------------------------------- #
# HTTP with rate limiting + retries
# --------------------------------------------------------------------------- #
class Api:
    def __init__(self, key):
        self.session = requests.Session()
        self.session.headers["Authorization"] = key
        self._last = 0.0

    def _throttle(self):
        wait = MIN_INTERVAL - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        self._last = time.monotonic()

    def get(self, path, params=None):
        """GET {API_BASE}{path}; returns the JSON 'data' field or raises."""
        url = f"{API_BASE}{path}"
        for attempt in range(1, MAX_RETRIES + 1):
            self._throttle()
            try:
                resp = self.session.get(url, params=params, timeout=30)
            except requests.RequestException as exc:
                if attempt == MAX_RETRIES:
                    raise
                print(f"  ! network error ({exc}); retry {attempt}/{MAX_RETRIES}")
                time.sleep(2 * attempt)
                continue

            if resp.status_code == 200:
                return resp.json().get("data")
            if resp.status_code == 429:
                retry_after = float(resp.headers.get("Retry-After", 5))
                print(f"  ! rate limited; sleeping {retry_after:.0f}s")
                time.sleep(retry_after + 0.5)
                continue
            if resp.status_code in (404, 400):
                # genuinely missing / bad -> let caller decide
                raise FileNotFoundError(f"{resp.status_code} for {url}")
            if 500 <= resp.status_code < 600:
                backoff = min(60, 3 * attempt * attempt)
                print(f"  ! server {resp.status_code}; retry {attempt}/{MAX_RETRIES} in {backoff}s")
                time.sleep(backoff)
                continue
            resp.raise_for_status()
        raise RuntimeError(f"Failed after {MAX_RETRIES} attempts: {url}")


# --------------------------------------------------------------------------- #
# API helpers
# --------------------------------------------------------------------------- #
def resolve_account(api, name, tag):
    data = api.get(f"/v1/account/{name}/{tag}")
    return data["puuid"], data["region"]


def _iso_to_epoch(s):
    """'2026-05-31T16:29:45.246Z' -> epoch seconds."""
    if not s:
        return 0
    return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()


def fetch_all_match_ids(api, region, name, tag):
    """Page through stored Competitive matches, newest-first.
    Returns [(match_id, act_short, started_epoch)]."""
    items, page = [], 1
    while True:
        data = api.get(
            f"/v1/stored-matches/{region}/{name}/{tag}",
            params={"mode": "competitive", "size": PAGE_SIZE, "page": page},
        )
        if not data:
            break
        for m in data:
            meta = m["meta"]
            items.append((meta["id"], meta["season"]["short"], _iso_to_epoch(meta.get("started_at"))))
        if len(data) < PAGE_SIZE:
            break
        page += 1
    # de-dup while preserving order
    seen, ordered = set(), []
    for mid, act, ts in items:
        if mid not in seen:
            seen.add(mid)
            ordered.append((mid, act, ts))
    return ordered


def fetch_match(api, region, match_id):
    return api.get(f"/v2/match/{match_id}")


# --------------------------------------------------------------------------- #
# tracker.gg -- complete match-ID source (Henrik's stored history is partial)
# --------------------------------------------------------------------------- #
TRACKER_URL = "https://api.tracker.gg/api/v2/valorant/standard/matches/riot"
TRACKER_HEADERS = {
    "User-Agent": ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                   "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"),
    "Accept": "application/json",
    "Referer": "https://tracker.gg/",
}


def _slug(s):
    return "".join(c if c.isalnum() else "_" for c in (s or "")).strip("_") or "act"


def harvest_tracker_ids(name, tag, stop_before=None):
    """Page tracker.gg's match list, newest-first. Returns
    [{id, ts, season_id, season_name, map, result}].

    tracker.gg has this player's full history (Henrik's stored set does not),
    so we use it purely as the match-ID source; rich per-match detail still
    comes from Henrik /v2/match. stop_before (epoch) ends paging early once
    games are older than the requested window.
    """
    import urllib.parse
    handle = urllib.parse.quote(f"{name}#{tag}")
    sess = requests.Session()
    sess.headers.update(TRACKER_HEADERS)
    out, nxt, page = [], None, 0
    while True:
        params = {"type": "competitive"}
        if nxt:
            params["next"] = nxt
        for attempt in range(1, MAX_RETRIES + 1):
            try:
                r = sess.get(f"{TRACKER_URL}/{handle}", params=params, timeout=30)
            except requests.RequestException as exc:
                if attempt == MAX_RETRIES:
                    raise
                time.sleep(2 * attempt)
                continue
            if r.status_code == 200:
                break
            print(f"  ! tracker.gg {r.status_code}; retry {attempt}/{MAX_RETRIES}")
            time.sleep(3 * attempt)
        else:
            raise RuntimeError("tracker.gg unreachable (Cloudflare or rate limit)")

        body = r.json().get("data", {})
        matches = body.get("matches", [])
        if not matches:
            break
        oldest = None
        for m in matches:
            md = m["metadata"]
            ts = _iso_to_epoch(md.get("timestamp"))
            oldest = ts
            out.append({
                "id": m["attributes"]["id"],
                "ts": ts,
                "season_id": m["attributes"].get("seasonId"),
                "season_name": md.get("seasonName", ""),
                "map": md.get("mapName", ""),
                "result": md.get("result", ""),
            })
        page += 1
        nxt = body.get("metadata", {}).get("next")
        if not nxt:
            break
        if stop_before is not None and oldest is not None and oldest < stop_before:
            break
        time.sleep(0.4)   # be polite to tracker.gg

    seen, ordered = set(), []
    for it in out:
        if it["id"] not in seen:
            seen.add(it["id"])
            ordered.append(it)
    return ordered


# --------------------------------------------------------------------------- #
# Parsing / classification
# --------------------------------------------------------------------------- #
def _acs(player, rounds):
    return round(player["stats"]["score"] / rounds, 1) if rounds else 0.0


def _hs_pct(stats):
    hs, bs, ls = stats.get("headshots", 0), stats.get("bodyshots", 0), stats.get("legshots", 0)
    total = hs + bs + ls
    return round(hs / total * 100, 1) if total else 0.0


def _party_labels(players):
    """Assign A,B,C... to parties of size >= 2, in order of first appearance."""
    counts = Counter(p["party_id"] for p in players)
    labels, nxt = {}, 0
    for p in players:
        pid = p["party_id"]
        if counts[pid] >= 2 and pid not in labels:
            labels[pid] = chr(65 + nxt)
            nxt += 1
    return labels, counts


def _team_party_summary(team_players):
    counts = Counter(p["party_id"] for p in team_players)
    sizes = sorted((n for n in counts.values() if n >= 2), reverse=True)
    names = {2: "duo", 3: "trio", 4: "4-stack", 5: "5-stack"}
    parts = [names.get(s, f"{s}-stack") for s in sizes]
    solos = sum(1 for n in counts.values() if n == 1)
    if solos:
        parts.append(f"{solos} solo")
    return ", ".join(parts) if parts else "all solo"


def _player_cell(p, rounds, labels):
    label = labels.get(p["party_id"], "-")
    s = p["stats"]
    return (f"{p['name']}#{p['tag']} [{label}] {p['character']} "
            f"ACS{_acs(p, rounds):.0f} {s['kills']}/{s['deaths']}/{s['assists']}")


def parse_match(data, my_puuid):
    """Return (game_row dict, [player_row dicts]) or (None, None) if unparseable."""
    md = data["metadata"]
    rounds = md.get("rounds_played") or 0
    players = data["players"]["all_players"]
    me = next((p for p in players if p["puuid"] == my_puuid), None)
    if me is None or rounds == 0:
        return None, None

    my_team = me["team"]                       # "Red" / "Blue"
    opp_team = "Blue" if my_team == "Red" else "Red"
    teams = data["teams"]
    won = bool(teams[my_team.lower()]["has_won"])
    my_rounds = teams[my_team.lower()]["rounds_won"]
    opp_rounds = teams[opp_team.lower()]["rounds_won"]

    allies = [p for p in players if p["team"] == my_team]
    enemies = [p for p in players if p["team"] == opp_team]
    teammates = [p for p in allies if p["puuid"] != my_puuid]

    my_acs = _acs(me, rounds)
    team_avg = round(sum(_acs(t, rounds) for t in teammates) / len(teammates), 1) if teammates else 0.0
    above = my_acs > team_avg

    # rank within my own team (1 = top ACS)
    team_acs_sorted = sorted(allies, key=lambda p: _acs(p, rounds), reverse=True)
    my_rank_in_team = next(i for i, p in enumerate(team_acs_sorted, 1) if p["puuid"] == my_puuid)

    if won and not above:
        bucket, reason = B_FREE_WIN, f"Won while {team_avg - my_acs:.0f} ACS below team avg"
    elif (not won) and above:
        bucket, reason = B_DRAGGED, f"Lost while {my_acs - team_avg:.0f} ACS above team avg"
    elif won and above:
        bucket, reason = B_HANDS_WON, f"Won, {my_acs - team_avg:.0f} ACS above team avg"
    else:
        bucket, reason = B_HANDS_LOST, f"Lost, {team_avg - my_acs:.0f} ACS below team avg"

    labels, _counts = _party_labels(players)
    my_pid = me["party_id"]
    my_party_size = sum(1 for p in players if p["party_id"] == my_pid)
    party_mates = [f"{p['name']}#{p['tag']}" for p in teammates if p["party_id"] == my_pid]
    my_party_with = ", ".join(party_mates) if party_mates else "solo queue"

    started_raw = md.get("game_start", 0)
    # local time (matches what tracker.gg shows the player)
    date_str = datetime.fromtimestamp(started_raw).strftime("%Y-%m-%d %H:%M") if started_raw else ""

    ally_cells = [_player_cell(p, rounds, labels) for p in
                  sorted(allies, key=lambda p: _acs(p, rounds), reverse=True)]
    enemy_cells = [_player_cell(p, rounds, labels) for p in
                   sorted(enemies, key=lambda p: _acs(p, rounds), reverse=True)]
    ally_cells += [""] * (5 - len(ally_cells))
    enemy_cells += [""] * (5 - len(enemy_cells))

    s = me["stats"]
    game = {
        "match_id": md["matchid"],
        "date": date_str,
        "map": md.get("map", ""),
        "result": "Win" if won else "Loss",
        "score": f"{my_rounds}-{opp_rounds}",
        "my_agent": me["character"],
        "my_rank": me.get("currenttier_patched", ""),
        "my_acs": my_acs,
        "team_avg_acs": team_avg,
        "acs_vs_team": round(my_acs - team_avg, 1),
        "team_acs_rank": f"{my_rank_in_team}/5",
        "my_kda": f"{s['kills']}/{s['deaths']}/{s['assists']}",
        "my_hs_pct": _hs_pct(s),
        "bucket": bucket,
        "bucket_reason": reason,
        "my_party_size": my_party_size,
        "my_party_with": my_party_with,
        "my_team_parties": _team_party_summary(allies),
        "enemy_parties": _team_party_summary(enemies),
        "started_raw": started_raw,
    }
    for i in range(5):
        game[f"ally_{i+1}"] = ally_cells[i]
        game[f"enemy_{i+1}"] = enemy_cells[i]

    player_rows = []
    for p in players:
        ps = p["stats"]
        deaths = ps["deaths"] or 1
        player_rows.append({
            "match_id": md["matchid"],
            "date": date_str,
            "map": md.get("map", ""),
            "side": "Ally" if p["team"] == my_team else "Enemy",
            "is_me": "YES" if p["puuid"] == my_puuid else "",
            "name": p["name"],
            "tag": p["tag"],
            "party_id": p["party_id"],
            "party_label": labels.get(p["party_id"], "-"),
            "party_size": sum(1 for q in players if q["party_id"] == p["party_id"]),
            "agent": p["character"],
            "rank": p.get("currenttier_patched", ""),
            "acs": _acs(p, rounds),
            "kills": ps["kills"],
            "deaths": ps["deaths"],
            "assists": ps["assists"],
            "kd": round(ps["kills"] / deaths, 2),
            "hs_pct": _hs_pct(ps),
            "won": "Win" if (p["team"] == my_team) == won else "Loss",
        })
    return game, player_rows


# --------------------------------------------------------------------------- #
# Workbook I/O
# --------------------------------------------------------------------------- #
def load_existing(path):
    """Return (games, players, known_ids) read back from an existing workbook."""
    if not os.path.exists(path):
        return [], [], set()
    wb = load_workbook(path, read_only=True, data_only=True)
    games, players = [], []
    if "Games" in wb.sheetnames:
        games = _read_sheet(wb["Games"], GAME_COLUMNS)
    if "Players" in wb.sheetnames:
        players = _read_sheet(wb["Players"], PLAYER_COLUMNS)
    wb.close()
    known = {g["match_id"] for g in games if g.get("match_id")}
    return games, players, known


def _read_sheet(ws, expected_cols):
    rows = ws.iter_rows(values_only=True)
    try:
        header = list(next(rows))
    except StopIteration:
        return []
    out = []
    for r in rows:
        if r is None or all(c is None for c in r):
            continue
        out.append({h: v for h, v in zip(header, r)})
    return out


HEADER_FILL = PatternFill("solid", fgColor="1F2A44")
HEADER_FONT = Font(bold=True, color="FFFFFF")
BUCKET_FILLS = {
    B_FREE_WIN: PatternFill("solid", fgColor="C6EFCE"),    # green
    B_DRAGGED: PatternFill("solid", fgColor="FFC7CE"),     # red
    B_HANDS_WON: PatternFill("solid", fgColor="BDD7EE"),   # blue
    B_HANDS_LOST: PatternFill("solid", fgColor="BDD7EE"),  # blue
}


def _write_table(ws, columns, rows):
    ws.append(columns)
    for c in range(1, len(columns) + 1):
        cell = ws.cell(row=1, column=c)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(horizontal="center")
    bucket_col = columns.index("bucket") + 1 if "bucket" in columns else None
    for r in rows:
        ws.append([r.get(col) for col in columns])
        if bucket_col:
            fill = BUCKET_FILLS.get(r.get("bucket"))
            if fill:
                ws.cell(row=ws.max_row, column=bucket_col).fill = fill
    ws.freeze_panes = "A2"
    # rough column widths
    for c, col in enumerate(columns, 1):
        width = 12
        if col in ("bucket", "bucket_reason", "my_party_with",
                   "my_team_parties", "enemy_parties", "name") or col.startswith(("ally_", "enemy_")):
            width = 30
        if col == "match_id":
            width = 36
        ws.column_dimensions[get_column_letter(c)].width = width


def _write_summary(ws, games):
    n = len(games)
    wins = sum(1 for g in games if g["result"] == "Win")
    counts = Counter(g["bucket"] for g in games)
    free = counts[B_FREE_WIN]
    dragged = counts[B_DRAGGED]
    hands_won = counts[B_HANDS_WON]
    hands_lost = counts[B_HANDS_LOST]
    hands = hands_won + hands_lost

    def pct(x):
        return f"{x / n * 100:.1f}%" if n else "-"

    ws.append(["Valorant Career Control Report"])
    ws["A1"].font = Font(bold=True, size=14)
    ws.append([])
    rows = [
        ("Total competitive games", n, ""),
        ("Overall record", f"{wins}W - {n - wins}L", pct(wins) + " winrate"),
        ("", "", ""),
        ("THE 30/30/40 SPLIT", "count", "share"),
        ("Won regardless (carried / free wins)", free, pct(free)),
        ("Lost regardless (dragged down)", dragged, pct(dragged)),
        ("In your hands (your play matched result)", hands, pct(hands)),
        ("", "", ""),
        ("WITHIN 'IN YOUR HANDS' (the games you control)", "", ""),
        ("  Won (earned)", hands_won, ""),
        ("  Lost (cost it)", hands_lost, ""),
        ("  Your real winrate when it mattered",
         f"{hands_won}/{hands}", f"{hands_won / hands * 100:.1f}%" if hands else "-"),
    ]
    for label, val, extra in rows:
        ws.append([label, val, extra])

    # party performance
    ws.append([])
    ws.append(["WINRATE BY YOUR PARTY SIZE", "games", "winrate"])
    by_size = {}
    for g in games:
        size = g.get("my_party_size") or 1
        by_size.setdefault(size, []).append(g)
    for size in sorted(by_size):
        grp = by_size[size]
        w = sum(1 for g in grp if g["result"] == "Win")
        label = {1: "Solo queue", 2: "Duo", 3: "Trio", 4: "4-stack", 5: "5-stack"}.get(size, f"{size}-stack")
        ws.append([label, len(grp), f"{w / len(grp) * 100:.1f}%" if grp else "-"])

    ws["A4"].font = ws["A9"].font = Font(bold=True)
    ws.column_dimensions["A"].width = 46
    ws.column_dimensions["B"].width = 14
    ws.column_dimensions["C"].width = 16


def write_workbook(path, games, players):
    games = sorted(games, key=lambda g: g.get("started_raw") or 0, reverse=True)
    wb = Workbook()
    _write_summary(wb.active, games)
    wb.active.title = "Summary"
    _write_table(wb.create_sheet("Games"), GAME_COLUMNS, games)
    _write_table(wb.create_sheet("Players"), PLAYER_COLUMNS, players)
    tmp = path + ".tmp"
    wb.save(tmp)
    os.replace(tmp, path)   # atomic-ish; never leaves a half-written file


def _write_lastrun(out, added_ids):
    """Record which match_ids were added this run, so review.py can report
    only the newly-added games."""
    import json
    with open(out + ".lastrun.json", "w", encoding="utf-8") as fh:
        json.dump({"out": out, "added": added_ids}, fh)


def _fetch_into(api, region, puuid, new_ids, games, players, added):
    """Fetch each match id, parse, append to games/players/added. Resilient:
    a match that errors is skipped (stays unknown, retried next run)."""
    for i, mid in enumerate(new_ids, 1):
        try:
            data = fetch_match(api, region, mid)
            game, prows = parse_match(data, puuid)
        except FileNotFoundError:
            print(f"  [{i}/{len(new_ids)}] {mid[:8]} not available (skip, retry next run)")
            continue
        except Exception as exc:
            print(f"  [{i}/{len(new_ids)}] {mid[:8]} error: {exc} (skip, retry next run)")
            continue
        if game is None:
            print(f"  [{i}/{len(new_ids)}] {mid[:8]} unparseable (skip, retry next run)")
            continue
        games.append(game)
        players.extend(prows)
        added.append(game["match_id"])
        print(f"  [{i}/{len(new_ids)}] {game['date']}  {game['map']:<10} "
              f"{game['result']:<4} {game['score']:<6} ACS{game['my_acs']:<6} -> {game['bucket']}")


def run_update(api, puuid, region, name, tag, args):
    """Fast incremental update: harvest only recent games (last N days),
    append any new current-Act games to the existing file. No full rescan,
    no drop step -- existing older games are preserved as-is."""
    from datetime import datetime, timedelta
    lookback = int(os.environ.get("UPDATE_LOOKBACK_DAYS", "120"))
    stop = (datetime.now() - timedelta(days=lookback)).timestamp()
    print(f"Harvesting recent games (last {lookback} days) from tracker.gg ...")
    tmatches = harvest_tracker_ids(name, tag, stop_before=stop)
    if not tmatches:
        sys.exit("ERROR: tracker.gg returned no matches.")
    season_name = tmatches[0]["season_name"]
    current_season = tmatches[0]["season_id"]
    out = args.out or f"{name}_{tag}_{_slug(season_name)}.xlsx".replace(" ", "_")

    games, players, known = load_existing(out)
    new_ids = [m["id"] for m in tmatches
               if m["season_id"] == current_season and m["id"] not in known]
    print(f"  current Act '{season_name}': {len(known)} stored, {len(new_ids)} new  ->  {out}")

    added = []
    if new_ids:
        _fetch_into(api, region, puuid, new_ids, games, players, added)
    write_workbook(out, games, players)
    _write_lastrun(out, added)
    print(f"\nDone. {len(added)} new games added; {len(games)} total -> {out}")


# --------------------------------------------------------------------------- #
# Main
# --------------------------------------------------------------------------- #
def main():
    load_env()
    ap = argparse.ArgumentParser(description="Scrape a Valorant career and build the 30/30/40 control report.")
    ap.add_argument("--riot", default=os.environ.get("RIOT_ID"), help="RiotID as Name#Tag")
    ap.add_argument("--region", default=os.environ.get("REGION"), help="eu / na / ap / kr / latam / br")
    ap.add_argument("--out", default=None, help="output .xlsx path (default: <name>_<tag>_<act>.xlsx)")
    ap.add_argument("--act", default=os.environ.get("ACT"),
                    help="Act to scrape, e.g. e11a3 (default: current Act). Use 'all' for full career.")
    ap.add_argument("--since", default=os.environ.get("SINCE"),
                    help="only keep games on/after this local date, YYYY-MM-DD")
    ap.add_argument("--until", default=os.environ.get("UNTIL"),
                    help="only keep games on/before this local date, YYYY-MM-DD (default: today)")
    ap.add_argument("--limit", type=int, default=0, help="only fetch up to N new matches (0 = all)")
    ap.add_argument("--update", action="store_true",
                    help="fast incremental: scan only recent games, append new ones to the "
                         "current-Act file (skips the full-history rescan). Used by review.py.")
    args = ap.parse_args()

    key = os.environ.get("HENRIK_API_KEY")
    if not key:
        sys.exit("ERROR: HENRIK_API_KEY not set (put it in .env).")
    if not args.riot or "#" not in args.riot:
        sys.exit("ERROR: provide --riot Name#Tag (or set RIOT_ID in .env).")

    name, tag = args.riot.split("#", 1)
    api = Api(key)

    print(f"Resolving {name}#{tag} ...")
    puuid, region = resolve_account(api, name, tag)
    region = args.region or region
    print(f"  puuid={puuid}  region={region}")

    if args.update:
        run_update(api, puuid, region, name, tag, args)
        return

    # local date window -> epoch bounds
    lo = datetime.strptime(args.since, "%Y-%m-%d").timestamp() if args.since else None
    hi = (datetime.strptime(args.until, "%Y-%m-%d").timestamp() + 86400) if args.until else None

    def in_window(ts):
        return (lo is None or ts >= lo) and (hi is None or ts < hi)

    print("Harvesting match list from tracker.gg ...")
    tmatches = harvest_tracker_ids(name, tag, stop_before=lo)
    if not tmatches:
        sys.exit("ERROR: tracker.gg returned no matches (profile private, wrong ID, or blocked).")
    current_season = tmatches[0]["season_id"]
    current_name = tmatches[0]["season_name"]

    act = (args.act or "").lower()
    if act == "all":
        target_label, sel = "all", tmatches
    elif args.act:
        target_label = args.act
        sel = [m for m in tmatches if args.act.lower() in (m["season_name"] or "").lower()]
    else:
        target_label = _slug(current_name)
        sel = [m for m in tmatches if m["season_id"] == current_season]

    wanted = [m for m in sel if in_window(m["ts"])]
    wanted_ids = {m["id"] for m in wanted}

    suffix = target_label
    if args.since or args.until:
        suffix = f"{args.since or 'start'}_to_{args.until or 'today'}"
    out = args.out or f"{name}_{tag}_{suffix}.xlsx".replace(" ", "_")
    win = f" | window {args.since or '...'}..{args.until or 'today'}" if (args.since or args.until) else ""
    print(f"  tracker has {len(tmatches)} matches; season='{current_name}'"
          f" act-filter='{args.act or 'current'}'{win}  ->  {out}")

    games, players, known = load_existing(out)
    # drop any previously-stored rows that fall outside the requested filter
    games = [g for g in games if g.get("match_id") in wanted_ids]
    kept_ids = {g["match_id"] for g in games}
    players = [p for p in players if p.get("match_id") in kept_ids]
    known = kept_ids
    print(f"Existing workbook: {len(known)} in-filter games already recorded.")

    # newest-first order preserved from tracker
    new_ids = [m["id"] for m in wanted if m["id"] not in known]
    if args.limit:
        new_ids = new_ids[:args.limit]
    print(f"  {len(wanted_ids)} games match filter, {len(new_ids)} new to fetch from Henrik.")
    if not new_ids:
        print("Nothing new. Rewriting report from cached data ...")
        write_workbook(out, games, players)
        _write_lastrun(out, [])
        print(f"Done -> {out}")
        return

    fetched, added_ids = 0, []
    for i, mid in enumerate(new_ids, 1):
        try:
            data = fetch_match(api, region, mid)
            game, prows = parse_match(data, puuid)
        except FileNotFoundError:
            print(f"  [{i}/{len(new_ids)}] {mid[:8]} not available (skip, retry next run)")
            continue
        except Exception as exc:
            # never let one bad match abort the whole crawl; it stays unknown
            # and is retried on the next run since we never recorded it.
            print(f"  [{i}/{len(new_ids)}] {mid[:8]} error: {exc} (skip, retry next run)")
            continue
        if game is None:
            print(f"  [{i}/{len(new_ids)}] {mid[:8]} unparseable (skip, retry next run)")
            continue
        games.append(game)
        players.extend(prows)
        added_ids.append(game["match_id"])
        fetched += 1
        print(f"  [{i}/{len(new_ids)}] {game['date']}  {game['map']:<10} "
              f"{game['result']:<4} {game['score']:<6} ACS{game['my_acs']:<6} -> {game['bucket']}")
        if fetched % CHECKPOINT_EVERY == 0:
            write_workbook(out, games, players)
            print(f"      ...checkpoint saved ({fetched} new)")

    write_workbook(out, games, players)
    _write_lastrun(out, added_ids)
    print(f"\nDone. {fetched} new games added; {len(games)} total -> {out}")


if __name__ == "__main__":
    main()
