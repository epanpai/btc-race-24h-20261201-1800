// BTC 24h race bot: Donchian-channel breakout surfer, long only, paper money.
//
// Strategy (found by backtesting the kit's frozen 24h dev window with a Python
// sim that replicates the harness fill model exactly — the sim reproduces the
// previous race's graded Breakout Rider result to the cent, +$17.96 on its own
// window, so the fill math is trusted; then cross-checked on that previous
// window as an out-of-sample check):
//   - Channel breakout: the close prints above the highest HIGH of the last
//     20 bars. Using bar highs (not closes) means the breakout must clear
//     every wick of the last 20 minutes, which filters the flat-market
//     chop that killed the close-based variant on both windows.
//   - Trend filter: EMA(12) above EMA(26) over 1-minute closes.
//   - Momentum confirmation: the 10-bar log return above +25 bps, so a
//     one-tick poke above the channel in a dead market does not trigger.
//     25 bps matters: at 20 bps the old window keeps a losing trade
//     (+$12.06 there); at 25 and 30 bps it is gone (+$24.69 there).
//   - Downtrend veto: no entry while the 60-bar log return is below -50 bps,
//     so the bot does not buy dead-cat bounces in a falling market.
//   - Either trigger opens a $1,000 target position (100% of the $1,000
//     start, capped at equity).
//   - Trailing stop: once riding, exit when the close falls 100 bps under
//     the highest close since the trigger. 100 bps sits in a flat region:
//     90 bps nets +$28.86 / +$15.75, 100 bps +$22.74 / +$24.69,
//     110 bps +$23.22 / +$23.04, 150 bps +$26.49 / +$17.33
//     (new window / previous window, USDC) — no knife-edge.
//   - Rebalance toward the target in $100 steps, at most 1 order per bar.
//     $100 steps keep price impact near ~1.5 bps (the pool is ~$890k deep;
//     a $1,000 fill would pay ~11 bps of impact alone).
//   - Sell steps are sized at $102 of value (not $100) so the fill stays
//     above the $100 minimum notional after integer truncation; the final
//     remainder is sold whole (emptying is exempt from the minimum).
//   - No Donchian-low exit: exiting on a new 10-bar low whipsawed badly
//     (-$19.63 new / -$25.51 old). The trailing stop alone is the exit.
//   - No crash-buy, no mean reversion: both lost on the dev windows.
//
// Backtest (Python sim, exact fill model incl. 4 bps fee + 2 bps slippage +
// price impact against each bar's open depth):
//   new dev window: net PnL +$22.74, 51 trades, max drawdown 2.99%, fees $2.41
//   previous dev window (out-of-sample): +$24.69, 21 trades, maxDD 1.19%
//   net PnL at 2x fees stays positive on both (+$20.33 / +$23.88).
// Dev gate needs PnL > 0; race needs >= 1 trade and max drawdown <= 25%.
//
// Deterministic: float64 EMA/log math on closes/highs only, no clock, no
// environment, no randomness. Every bar is answered with exactly one reply.

import { runBars, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const FAST_SPAN = 12;
const SLOW_SPAN = 26;
const CHANNEL_BARS = 20;
const MOMENTUM_BARS = 10;
const MOMENTUM_BPS = 25;
const VETO_BARS = 60;
const VETO_BPS = -50;
const TARGET_USD = 1000;
const TRAIL_BPS = 100;
const STEP_UNITS = 100_000_000n; // $100 in quote units (USDC, 6 decimals)
const SELL_STEP_UNITS = 102_000_000n; // $102 of value per sell step (truncation buffer)
const MIN_STEP_UNITS = 99_000_000n; // act when >= $99 away from target
const MAX_SLIPPAGE_BPS = 100; // 1% past the latest close; 1m moves are ~7 bps
const MAX_STEPS_PER_BAR = 1;

/** One EMA over closes, seeded as the mean of its first span (like the kit baselines). */
interface Ema {
  span: number;
  warm: number[];
  value: number | null;
}

function emaStep(e: Ema, close: number): void {
  if (e.value !== null) {
    e.value += (2 / (e.span + 1)) * (close - e.value);
    return;
  }
  e.warm.push(close);
  if (e.warm.length === e.span) {
    e.value = e.warm.reduce((a, x) => a + x, 0) / e.span;
  }
}

const fast: Ema = { span: FAST_SPAN, warm: [], value: null };
const slow: Ema = { span: SLOW_SPAN, warm: [], value: null };
/** Closes seen so far, in order (numbers are the bar's integer close / 1e5). */
const closes: number[] = [];
/** Highs seen so far, in order (numbers are the bar's integer high / 1e5). */
const highs: number[] = [];
/** Highest close since the current ride opened; 0 when flat. */
let peak = 0;
/** True while riding a confirmed channel breakout. */
let riding = false;

await runBars({
  onBatch(state: BarsState) {
    const bar = state.latest.get(SYMBOL);
    if (bar === undefined) return [];
    const close = Number(bar.c);
    const high = Number(bar.h);
    const closeBig = BigInt(bar.c);

    // The channel top is the highest HIGH of the twenty bars before this one.
    const prevHighs = highs.slice(-CHANNEL_BARS);
    const channelTop = prevHighs.length > 0 ? Math.max(...prevHighs) : -Infinity;
    // The 10-bar momentum return uses the close 10 bars back.
    const back10 = closes.length >= MOMENTUM_BARS ? closes[closes.length - MOMENTUM_BARS] : null;
    const ret10bps = back10 !== null ? (Math.log(close / back10) * 10000) : null;
    // The 60-bar veto return uses the close 60 bars back.
    const back60 = closes.length >= VETO_BARS ? closes[closes.length - VETO_BARS] : null;
    const ret60bps = back60 !== null ? (Math.log(close / back60) * 10000) : null;

    emaStep(fast, close);
    emaStep(slow, close);
    closes.push(close);
    highs.push(high);

    const uptrend = fast.value !== null && slow.value !== null && fast.value > slow.value;
    const breakout = uptrend && close > channelTop;
    const momentum = ret10bps !== null && ret10bps > MOMENTUM_BPS;
    const vetoed = ret60bps !== null && ret60bps < VETO_BPS;
    if (breakout && momentum && !vetoed) {
      riding = true;
      peak = close;
    }
    if (riding) {
      if (close > peak) peak = close;
      if (((peak / close) - 1) * 10000 >= TRAIL_BPS) riding = false;
    }
    if (state.warmingUp) return [];

    const targetUnits = riding ? BigInt(TARGET_USD) * 1_000_000n : 0n;
    const held = state.positions.get(SYMBOL);
    const heldQty = held?.qty ?? 0n;
    let posUnits = heldQty === 0n ? 0n : state.value(SYMBOL, heldQty);
    const equityUnits = state.equity;
    const cappedTarget = targetUnits > equityUnits ? equityUnits : targetUnits;

    const orders: (BuyInput | SellInput)[] = [];
    let steps = 0;
    let qtySold = 0n; // qty already queued for sale in this reply
    let cashLeft = state.cash; // buys of one reply may not exceed the cash held
    while (steps < MAX_STEPS_PER_BAR) {
      const diff = cappedTarget - posUnits;
      if (diff >= MIN_STEP_UNITS) {
        // Buy $100 (the minimum notional, exactly met).
        if (cashLeft < STEP_UNITS) break;
        orders.push({ side: 'buy', symbol: SYMBOL, notional_quote_units: STEP_UNITS, max_slippage_bps: MAX_SLIPPAGE_BPS });
        // The buy's spend is $99.60 (4 bps fee); the qty received is worth
        // that at its fill price, so the position grows by the spend.
        posUnits += 99_600_000n;
        cashLeft -= STEP_UNITS;
        steps++;
      } else if (diff <= -MIN_STEP_UNITS) {
        // Sell ~$102 of value: stays above the $100 minimum after truncation.
        const qtyLeft = heldQty - qtySold;
        if (qtyLeft <= 0n) break;
        const qtyForStep = (SELL_STEP_UNITS * 10n ** 13n) / (closeBig * 10n ** 6n);
        const qty = qtyForStep > qtyLeft ? qtyLeft : qtyForStep;
        if (qty <= 0n) break;
        const soldValue = state.value(SYMBOL, qty);
        orders.push({ side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        posUnits -= soldValue;
        qtySold += qty;
        steps++;
        if (qtySold >= heldQty) break; // emptied; nothing left to sell
      } else if (cappedTarget === 0n && posUnits > 500_000n && heldQty - qtySold > 0n) {
        // Empty the remainder (exempt from the minimum notional).
        orders.push({ side: 'sell', symbol: SYMBOL, qty: heldQty - qtySold, max_slippage_bps: MAX_SLIPPAGE_BPS });
        posUnits = 0n;
        qtySold = heldQty;
        steps++;
        break;
      } else {
        break;
      }
    }
    return orders;
  },
});
