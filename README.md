# Channel Surfer 24h — BTC Race Bot

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/epanpai/btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/epanpai/btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A trading bot for the [24-hour BTC race](https://make.fun/bounty/btc-race-24h-20261201-1800) (make.fun). It trades Coinbase Wrapped BTC (cbBTC) against USDC on Solana Orca pool prices, one 1-minute bar at a time, with $1,000 of paper money. Simulation only — no real money is traded.

## Strategy

Ride Donchian-channel breakouts, long only:

- **Channel breakout:** the close prints above the highest HIGH of the last 20 bars. Using bar highs (not closes) means the breakout must clear every wick of the last 20 minutes, which filters the flat-market chop that killed the close-based variant on both dev windows tested.
- **Trend filter:** EMA(12) above EMA(26) over 1-minute closes.
- **Momentum confirmation:** the 10-bar log return above +25 bps — a one-tick poke above the channel in a dead market does not trigger. 25 bps matters: at 20 bps the previous window keeps a losing trade (+$12.06 there); at 25 and 30 bps it is gone (+$24.69 there).
- **Downtrend veto:** no entry while the 60-bar log return is below −50 bps, so the bot does not buy dead-cat bounces in a falling market.
- The trigger opens a **$1,000 target position** (100% of the $1,000 start, capped at equity).
- **Trailing stop:** once riding, exit when the close falls 100 bps under the highest close since the trigger. 100 bps sits in a flat region: 90 bps nets +$28.86 / +$15.75, 100 bps +$22.74 / +$24.69, 110 bps +$23.22 / +$23.04, 150 bps +$26.49 / +$17.33 (this window / previous window, USDC) — no knife-edge.
- **Sizing:** rebalance toward the target in **$100 steps**, at most 1 order per bar. $100 steps keep price impact near ~1.5 bps (the pool is ~$890k deep; a $1,000 fill would pay ~11 bps of impact alone). Sell steps are sized at $102 of value so the fill stays above the $100 minimum notional after integer truncation; the final remainder is sold whole (emptying is exempt from the minimum).

What did *not* work (tested on the dev window with the exact fill model): a Donchian-low exit on a new 10-bar low (−$19.63 / −$25.51 — constant whipsaw), EMA-cross entries (8/21: −$28.17 / −$15.53; 12/26 with momentum: −$23.32 / −$3.22), and a 250 bps trailing stop (great on this window at +$36.45 but loses on the previous one, −$2.26 — too slow to exit a falling market). The 1-minute bars are mostly noise (std 7.25 bps) against ~26 bps round-trip cost at full size, so the money is in riding the few big up-moves and sitting out flat and falling markets.

## Results on the frozen dev window (local grade)

```
node cli/makefun.mjs grade-local --kit . --bot . --driver process
net PnL: +$22.71   trades: 51   max drawdown: 3.00%   rejected orders: 0
net PnL at 2x fees: +$20.29   deterministic (two runs identical, L1 regrade reproduced byte for byte)
```

Cross-check on the previous race's dev window (out-of-sample, same code): +$24.69, 21 trades, max drawdown 1.19%.

Dev gate needs net PnL > $0; the race needs ≥ 1 trade and max drawdown ≤ 25%.

## Files

- `main.ts` — the bot (Node 22, TypeScript, erasable syntax only). Deterministic: float64 EMA/log math on closes/highs only, no clock, no environment, no randomness.
- `vendor/makefun-bars.ts` — byte-identical copy of the kit's `sdk/makefun-bars.ts` protocol shim.
- `BUILD_LOG.md` — the research log: data analysis, strategy sweeps, and what did not work.

## Grade locally

From the unpacked kit directory:

```
node cli/makefun.mjs grade-local --kit . --bot <path-to-this-repo> --driver process
```
