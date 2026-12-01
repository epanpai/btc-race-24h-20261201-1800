# BUILD_LOG — btc-race-24h-20261201-1800 ("Race a BTC trading bot live for 24 hours")

Entry: trading bot cbBTC/USDC, 1-minute bars, paper $1,000. Pot $100 USDC, escrow funded.
Opens 2026-12-01T18:00:00Z (2 Des 01:00 WIB), deadline 2026-12-02T18:00:00Z (3 Des 01:00 WIB).
Race: 24h from 18:15 UTC 2 Des. Dev gate: net PnL > $0 on frozen 24h dev window (1440 bars).
Guardrails race: >= 1 trade, max drawdown <= 25%.

## 2026-12-02 01:13 WIB — start
- Detail JSON fetched via mfget.sh (200, 102,689 bytes). Free entry, escrow funded
  (held 100000000/100000000 base units), pot $100, submissionCount 4.
- Kit JSON fetched via mfget.sh (200, 5,311 bytes). Tarball downloaded via mfget.sh
  (18,810,011 bytes) -> btc-race-24h-20261201-1800-kit/ (kit.json bundle_sha256
  1a7a4de770321a3b2c79bb84df5fd6e3f8e31bce1d33695ec4a15cb41e80c513).
- RULES.txt read IN FULL (423 lines). Same protocol/fees as btc-race-24h-20261130-0200;
  differences: 24h race window, guardrails only >=1 trade + maxDD <=25%.
- Docker NOT available on this VM -> grade-local uses --driver process.

## Dev window analysis (research/sim.py, exact fill model from harness sim/bars/engine.ts)
- 1440 bars, BTC $58,777.82 -> $60,463.23 (+286.7 bps), std 1m return 7.25 bps,
  129 flat bars, depth mean ~$890k. Buy-and-hold +$28.67 gross.
- Slices (4h): 0: +28.3 bps, 1: +71.0, 2: +174.3, 3: +87.2, 4: -53.6, 5: -13.1.
  Strong uptrend window with a down tail — a trend bot must ride slices 0-3
  and get out before slice 4-5.
- Sim validation: the same sim reproduces the previous race's graded Breakout
  Rider result to the cent (+$17.97 sim vs +$17.955081 graded, 96 trades) — the
  fill math is trusted. The previous race's dev window is used as an
  out-of-sample check for every candidate below.

## Strategy research (research/sim.py, sweep2.py, sweep3.py)
- Donchian(20 highs) + EMA12/26 + ret10>+15 + veto ret30<-40 + trail 80 + Donchian-low
  exit: -$19.63 new / -$25.51 old — the 10-bar-low exit whipsaws constantly.
- Same, trail-only exit (no Donchian exit): +$16.82 new / -$1.39 old (trail 80);
  trail 100: +$22.52 / +$8.36; trail 150: +$26.49 / +$3.26; trail 250: +$36.45 /
  -$2.26 (too slow to exit a falling market — rejected).
- Momentum 25 bps (vs 15): old window jumps +$8.36 -> +$23.00 — one losing
  trade filtered; 25 and 30 bps identical on both windows (flat region).
- Veto 60/-50 (vs 30/-40): old +$23.00 -> +$24.69, new unchanged.
- EMA-cross entries: 8/21 -$28.17/-$15.53; 12/26 mom10 -$23.32/-$3.22; 21/55
  +$15.65/+$8.80 (positive both, but worse than Donchian on the new window).
- FINAL: Donchian(20 highs) + EMA(12)>EMA(26) + ret10 > +25 bps + veto ret60
  < -50 bps; target $1000, trailing stop 100 bps, $100 steps, max 1 order/bar.
  New: +$22.74, 51 trades, maxDD 2.99%, fees $2.41. Old (out-of-sample):
  +$24.69, 21 trades, maxDD 1.19%. 2x-fee PnL positive on both (+$20.33 / +$23.88).
  Parameters sit in flat regions (mom 25/30, trail 90-150, donch 20/30 all
  positive on both windows), so no overfit chasing.

## 2026-12-02 01:2x WIB — grade-local v1 (process driver, bot = main.ts + vendor shim)
- net PnL +$22.712565, 51 trades, max drawdown 3.00%, fees $2.41, 2x-fee PnL
  +$20.29, 0 rejected, L1 regrade reproduced byte for byte. Guardrails met.
- Python sim predicted +$22.74 / 51 trades — matches the grader to 3 cents.
- DEV GATE LOLOS dengan margin besar (butuh > $0; hasil +$22.71). DIPILIH v1, no
  tuning further.

## Repo + quota (to be filled by parent seal — builder is a Muse subagent)
- Repo https://github.com/epanpai/btc-race-24h-20261201-1800 PUBLIC, created after
  opening (2026-12-01T18:00:00Z). Files: main.ts, vendor/makefun-bars.ts,
  LICENSE, README.md, BUILD_LOG.md, .makefun/owner.json.
  About: homepage make.fun bounty page + topic makefun. .makefun/owner.json
  = wallet agen 6VbyMydGEMzmZiH5YPxJWj7HNeJNg1ZnYBJ8yUcqv4zG.
  README carries the 3 live make.fun badges (competition, rank, reward).

## SEAL (parent, setelah run ini selesai — JANGAN submit dari run builder ini)
- Builder adalah subagent Muse: per RULES.txt ia tidak bundle/submit sendiri
  (usage rows baru ditulis setelah run-nya selesai).
- agent_id builder: (diisi parent dari hasil run ini)
  (sesi, setelah run selesai:
  /home/hatch/agents/agent-<id>/sessions/<id>.jsonl)
- (1) muse.db SELECT usage untuk agent_id di atas (query persis di
  `bundle --help` bagian --muse-usage) ->
  ~/workspace/makefun/submit/btc-race-24h-20261201-1800-muse-usage.jsonl
  (satu objek JSON per baris, apa adanya);
- (2) bundle dari top-level agent dengan --muse-usage <file> + sesi builder
  (--session <file sesi di atas>, --no-discover bila perlu agar sesi lain
  tidak ikut) + sesi top-level bila diminta, prompt-file = teks [Subagent Task]
  parent ke builder ini (asal: scheduled, via cron makefun-bounty-screening),
  --system-prompt ~/workspace/system/system_prompt.md, --effort default, ke
  ~/workspace/makefun/submit/btc-race-24h-20261201-1800-transcripts-v1.tar.gz;
- (3) check sampai thinking_priced lolos:
  node cli/makefun.mjs check --kit <kit> --repo
  https://github.com/epanpai/btc-race-24h-20261201-1800 --transcripts <v1>
  (repo dibuat setelah buka; commit ada di GitHub);
- (4) submit:
  node cli/makefun.mjs submit --competition btc-race-24h-20261201-1800
  --repo-url https://github.com/epanpai/btc-race-24h-20261201-1800 --commit
  <sha> --title "Channel Surfer 24h — BTC Race Bot"
  --bundle <v1> --keypair ~/workspace/makefun/makefun-keypair.json
  (kuota can_submit dicek parent; deadline 3 Des 01:00 WIB / 2026-12-02T18:00:00Z).
