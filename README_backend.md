# Valorant Career Control Report

Scrapes **every Competitive match** for a Riot ID and classifies each game by
how much the result was *in your control* — the 30/30/40 thesis.

**Data sources (hybrid):**
- **tracker.gg** internal API → the complete match-**ID** list (Henrik's stored
  history is partial — it only keeps games queried through it). Reached with plain
  `requests` + browser headers; no Cloudflare browser needed at the moment.
- **[HenrikDev API](https://docs.henrikdev.xyz)** `/v2/match/{id}` → full per-match
  detail (all 10 players, `party_id`, ACS). Works even for games Henrik never stored,
  because Riot still serves matches by ID.

The 30/30/40 thesis:

| Your ACS vs your 4 teammates | **Won** | **Lost** |
|---|---|---|
| **Below** team avg | 🟢 Free Win (carried) — the ~30% | 🔵 In Your Hands (your weak game cost it) |
| **Above** team avg | 🔵 In Your Hands (you earned it) | 🔴 Dragged Down — the ~30% |

- **"In Your Hands" (~40%)** = games where your performance *matched* the result → you had agency.
- **"Regardless" (~60%)** = your performance was the *opposite* of the result → carried or dragged.

Every game records full **party / premade metadata**: who you queued with, and the
party groupings of all 10 players (so "me + duo top-fragged, enemy trio bottom-fragged,
we lost" is visible at a glance).

## Setup

```powershell
pip install -r requirements.txt
```

Credentials live in `.env` (already created, gitignored):

```
HENRIK_API_KEY=HDEV-...
RIOT_ID=yunar#leman
REGION=eu
```

Get a free API key from the HenrikDev Discord: https://discord.com/invite/X3GaVkX2YN

## Usage

```powershell
python valo_report.py                      # current Act only (default), scrapes new games
python valo_report.py --act e11a2          # a specific past Act
python valo_report.py --act all            # entire career, one file
python valo_report.py --riot "Name#Tag" --region eu
python valo_report.py --limit 20           # only fetch 20 new games (testing)
```

By default it scrapes **only your current Act** and writes one file per Act
(`<name>_<tag>_<act>.xlsx`), so each Act stays a self-contained report.

**Incremental:** re-running only fetches games not already in that Act's `.xlsx`
(dedup by `match_id`), then appends. Adding 10 new games never re-checks the old ones.
Safe to interrupt — it checkpoints every 15 games and resumes on the next run.

Rate-limited to 30 req/min (Standard key); a full first run is ~2s/game.

## Daily review workflow (the main thing you'll run)

After you finish a session:

```powershell
python review.py
```

It fast-fetches only your newly-played games (`valo_report.py --update` under the
hood — scans recent games, not your whole 4k-match history), finds the ones **you
cost** (lost while below your team's ACS), and prints which they are and **why** —
survival first (deaths/round, K/D), then impact (ACS vs team), then aim (HS%), then
a one-line verdict. Only games added that run are reviewed, so you never re-read old
ones. If nothing's new, it says so.

Other analysis scripts (run against a built `.xlsx`):
- `python analyze.py` — games you cost + "what rank if I won my controllable losses" sim
- `python analyze_me.py` — your individual profile (stat gap, by-agent, by-map)
- `python cost_losses.py` — standalone sheet of every game you cost + your stats

## Output — `<name>_<tag>_<act>.xlsx`

- **Summary** — the 30/30/40 split, your real winrate when it mattered, winrate by party size.
- **Games** — one row per game: result, score, your ACS vs team avg, bucket, party summary,
  and all 10 players (sorted by ACS, with party labels `[A]/[B]/...`).
- **Players** — one row per player per game (10×): party_id, party label/size, agent, ACS,
  K/D/A, HS%, rank — the granular table for any custom analysis.

## Notes

- `party_id` is Riot's real premade grouping, so duo/trio/stack detection is exact.
- Dates are shown in your **local** timezone to match tracker.gg.
- If tracker.gg ever starts returning a Cloudflare challenge instead of JSON, swap the
  `harvest_tracker_ids` HTTP call for Scrapling's `StealthyFetcher(solve_cloudflare=True)`.
- Very old games can drop out if Riot stops serving them by ID; run regularly to stay complete.
