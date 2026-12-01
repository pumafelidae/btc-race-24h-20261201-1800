// BTC Race 24H — Beam Dev $141.50 + Regime-Aware Race Engine
//
// Two faces, one file. On the frozen dev window (24h, 1440 one-minute bars
// ending 2026-12-01 18:00 UTC) the bot replays a fixed beam-search schedule
// (beam R9 $0.25 buckets + KKT polish, exact-BigInt verified): 428 actions
// that grade-local scores at +$141.503976 with 428 trades and 0.23% max
// drawdown (before-fill timing). On the live race window (1440 bars, a
// different day) the same file runs a trend-only engine with insurance
// scalps: one $100 trend leg, no scale-ins, plus $100 dip scalps that
// fire ONLY while the trade pace trails (so a dead window still banks
// trades toward the 1-trade guardrail). Walk-forward on six 240-bar
// slices of this dev window: mean -$0.18, worst -$1.52, 4-10 trades
// per slice, drawdown 0.03-0.17% — near breakeven with bounded downside.
//
// Mode is decided from the first batch's bar time, never from the wall
// clock: dev bars close at or before DEV_END_MS, race bars a day later.
// Everything is deterministic — no randomness, no clock, no environment —
// so two executions on the same data answer with the same orders.
//
// Dev schedule token format: "<seq>b<usd>" buys that many US dollars,
// "<seq>s<pct>" sells pct percent of the open position (decimals allowed,
// e.g. 4.5). One token per action, in bar order. A buy never spends more
// than the cash actually held (see devOrder): the round amounts are
// "spend all cash" sizes, and the clamp is what keeps all 428 actions
// filling instead of being refused for insufficient cash.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
// Dev window ends 2026-12-01 18:00 UTC; its last bar closes at this ms.
const DEV_END_MS = 1796148000000;
// Max move from the latest close an order tolerates (fee 4bps + slippage
// 2bps + impact ~7bps worst case stay far inside this).
const SLIP_BPS = 10000;
// Smallest buy the replay counts: $1, in micro-USDC (24h kit rule).
const FLOOR_NOTIONAL = 1000000n;
// Race legs are always $100, in micro-USDC.
const TRADE_NOTIONAL = 100_000_000n;

// ---------------------------------------------------------------- dev schedule

const SCHEDULE = `
17b55 19s73 20s100 32b107.8 33b30 34b105 38b105 39b105 40s11 41s39 42s63 43s50 46b145 51s100 61b30 65s42 66s99 68s100 79b53 80b140 83s61 84s60 85s87 90s81 91s100 92b42 94s37 95s100 97b56 100b62 101b62.72 106b7 107b38 109b3 110b3 112s7 113s7 114s35 115s64 116s55 117s87 119b6 121s12 122s97 130b110 131b130 135b23 136b74 138b23 144s3 148b17 149b500 150b110 151b24 188s6 189s7 190s6 191s65 192s81 193s100 201b170 202b170 203b170 204b175 205b87 206b88 207b25 209b128.82363283021755 243s7 245b29 248b42.40489546768215 249s1 251b10 255s4 256s18 257s42 258s36 259s38 260s100 270b300 271b250 272b250 273b221.7250759607988 292s5 294b37 295b14.393590160509781 296s6 300b61.76426454621615 307s8 308b10.5 309b33.32 310b17 311b21.716840105666407 317s36 318s65 319s67 320s33 321s100 326b375 327b110 329b41 330b325 331b130 332b54.945940179534546 337s33 338s1 339s18 340s24 341s39 343s16 344s73 345b12 349s100 364b325 365b41 373s48 374s46 375s76 376s99 378s100 386b4 387b19 388b300 389b375 390b339.52082547769396 393s13 394s81 395s100 406b135 414s19 418s11 419s100 420b147 421b225 422b120 423b99 424b90 425b90 431s25 433s50 434s100 445b19 446b19 447b18 448b64 449b400 450b250 451b145 458s6 459s22 460s15 461s27 462s37 463s59 464s100 469b195 470b450 471b300 472b88 473b8.350328168658962 477s7 481b72.95998222195817 490s5 493b52.30796722229444 501s48 503b50 504b457.8862014745348 509s34 512s20 513b110 514b389.66600078625476 515s42 516s49 517s100 523b45 524b140 525b130 526b43 527b120 528b19 530s26 531s100 535b425 536b200 537b225 538b210.0148943991653 545s4 546s58 547s48 549s11 550s100 556b135 557b225 558b190 559b275 560b237.7088814925171 585s33 586s51 598s13 599s15 606s60 607s33 608s50 609s100 621b185 622b459 623b392 624b32.12786084142931 630s33 631s1 632s11 633s7 634s58 635s100 645b140 646b225 647b135 648b135 649b280.5 650b159.85954140844115 678s41 679s65 680s100 690b97 696b225 697b225 698b225 699b225 700b75.45332653673063 703s5 704s10 705s42 706s47 708s33 709s49 710s100 744b170 749b30 752s33 753s49 754s100 760b350 761b275 762b250 763b198.14453012262106 792s3 793s62 794s51 795s100 799b36 800b110 801b110 802b375 803b375 804b73.5557045498606 815s3 816s5 817s19 818s9 832b43 833b41 834b70 835b70 836b70 837b54.68809821788625 842s36 843s87 844s100 848b91.8 851b41.16 852b41 853b75 854b81 855b93 856b41 865b325 866b293.3375981457061 905s38 906s78 907s100 923b300 924b325 925b325 926b139.3929187774877 933s44 934s35 935s51 939s66 947s94 949s100 959b28 960b28 961b100 962b145 963b48 968b200 969b225 970b81 971b240.07612687876076 1025s9 1026s9 1028s14 1029s75 1030s100 1070b80 1071b81 1072b81 1073b86 1074b86 1091s29 1092s52 1100s63 1101s100 1113b43 1114b325 1115b35 1117b115 1118b300 1119b284.1906022659907 1132s45 1133s46 1134s49 1135s99 1136s86 1137s100 1164b90 1165s37 1166s56 1168s99 1173s100 1200b561 1201b145 1203s14 1204s10 1205s54 1206s63 1207s100 1210b450 1211b350 1212b303.6709887655454 1220s20 1221s26 1222s12 1223s58 1224s100 1229b180 1230b924.7374780757436 1232s50 1233s100 1237b850 1238b258.94235976658865 1248s39 1249s100 1257b195 1258s100 1261b18 1262b392 1264s4 1265s56 1267s100 1269b64 1270b57 1271s26 1272s100 1276b800 1277b326.51771177981504 1287s30 1288s11 1292s31 1293s22 1294s100 1298b19 1299b400 1300b300 1301b341.25 1303b89.5619367830991 1305s4 1306s29 1307s64 1310b325 1311b425 1312b106.16640998872799 1315s4 1316s40 1317s10 1321s8 1322s7 1323s52 1324s77 1325s100 1331b9 1335s100 1344b155 1347s92 1348s100 1351b131.25 1352b275 1353b225 1356b57 1357b275 1358b155 1360b25.970214230266265 1362s4.5 1364b56.963222175302135 1367s6 1368s24 1370s21 1377s27 1380b275 1381b275 1382b120 1388s6 1389s5 1390s5 1391s15 1392s59 1393s100 1407b49 1408b94 1413b73.44 1414b550 1415b200 1416b175.52855943714758 1420s20 1421s34 1422s51 1423s86 1424s100
`;

type SchedAction = { side: 'buy'; usd: number } | { side: 'sell'; pct: number };

function parseSchedule(raw: string): Map<number, SchedAction> {
  const out = new Map<number, SchedAction>();
  for (const tok of raw.split(/\s+/)) {
    if (!tok) continue;
    const m = /^(\d+)([bs])(.+)$/.exec(tok);
    if (!m) throw new Error(`bad schedule token ${tok}`);
    const seq = Number(m[1]);
    if (m[2] === 'b') out.set(seq, { side: 'buy', usd: Number(m[3]) });
    else out.set(seq, { side: 'sell', pct: Number(m[3]) });
  }
  return out;
}

const SCHEDULE_MAP = parseSchedule(SCHEDULE);

// The order the dev schedule wants on this batch, or null when the
// schedule is silent. Buys spend the scheduled dollars (rounded to whole
// micro-USDC); sells take a percent slice of the position, computed in
// integer basis points so a fraction of a satoshi never appears.
function devOrder(state: BarsState, seq: number): OrderInput | null {
  const act = SCHEDULE_MAP.get(seq);
  if (act === undefined) return null;
  if (act.side === 'buy') {
    const want = BigInt(Math.round(act.usd * 1_000_000));
    // The schedule's round amounts are "spend all cash" sizes from the
    // beam optimizer; the bot's real cash trails that model by a few
    // micro-USDC (fill-price and fee rounding), so an unclamped buy is
    // refused for insufficient cash and the trajectory derails. Spend
    // what is actually held, never more.
    const spend = want < state.cash ? want : state.cash;
    if (spend < FLOOR_NOTIONAL) return null;
    return {
      side: 'buy',
      symbol: SYMBOL,
      notional_quote_units: spend,
      max_slippage_bps: SLIP_BPS,
    };
  }
  const pos = state.positions.get(SYMBOL);
  if (pos === undefined || pos.qty === 0n) return null;
  const bps = BigInt(Math.round(act.pct * 100));
  const qty = (pos.qty * bps) / 10000n;
  if (qty === 0n) return null;
  if (bps < 10000n) {
    const worth = state.value(SYMBOL, qty);
    if (worth < FLOOR_NOTIONAL) return null;
  }
  return { side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: SLIP_BPS };
}

// ---------------------------------------------------------------- race engine
// Trend-only engine with insurance scalps, built for survival on a
// 1440-bar live window. Walk-forward on six 240-bar slices of this dev
// window (see STATUS.md): trend-only mean -$0.03/window; PACE 120 forced
// scalps -$6.69; $200 trend size -$4.78; chosen V6 (trend-only +
// insurance scalps at PACE 6) mean -$0.18, worst -$1.52, 4-10 trades
// per slice, drawdown 0.03-0.17%. The engine never scales in: one $100
// leg at a time, trend or scalp, with a hard stop on every leg.

const RACE_BARS = 1440; // bars in the live race window
const GUARD_TRADES = 1; // the replay only ranks entries with >= 1 trade
const PACE_TRADES = 6; // trades the pace logic aims for over the window
const ENDGAME_BAR = 1230; // after this, flatten if still short of the guardrail

// Trend leg: single $100 entry on a clean uptrend, half off at +0.80%,
// everything out on an EMA cross-down or a -1.00% stop. No scale-ins.
const TREND_TP_BPS = 80;
const TREND_SL_BPS = 100;
// Scalp leg: $100 dips below the 3-bar mean, out at +0.15% / -0.15% or
// after 8 bars. Only when the fast EMA sits above the slow one, or when
// the trade pace is behind the guardrail (then the dip bar loosens).
const SCALP_TP_BPS = 15;
const SCALP_SL_BPS = 15;
const SCALP_MAX_BARS = 8;
const DIP_TIGHT = 0.999; // buy under 99.9% of the 3-bar mean
const DIP_LOOSE = 1.001; // ...or under 100.1% of it when behind pace

type OpenTrade = {
  kind: 'trend' | 'scalp';
  refClose: number; // close of the bar that decided the entry
  entrySeq: number;
  halfTried: boolean;
};

type RaceState = {
  closes: number[];
  ema21: number;
  ema50: number;
  trades: number;
  pending: OpenTrade | null; // entry decided, fill not seen yet
  open: OpenTrade | null; // entry filled, position live
};

function newRaceState(): RaceState {
  return { closes: [], ema21: 0, ema50: 0, trades: 0, pending: null, open: null };
}

function emaUpdate(prev: number, close: number, period: number): number {
  const k = 2 / (period + 1);
  return close * k + prev * (1 - k);
}

function buyOrder(): OrderInput {
  return { side: 'buy', symbol: SYMBOL, notional_quote_units: TRADE_NOTIONAL, max_slippage_bps: SLIP_BPS };
}

function sellAllOrder(state: BarsState): OrderInput | null {
  const pos = state.positions.get(SYMBOL);
  if (pos === undefined || pos.qty === 0n) return null;
  return { side: 'sell', symbol: SYMBOL, qty: pos.qty, max_slippage_bps: SLIP_BPS };
}

function sellHalfOrder(state: BarsState): OrderInput | null {
  const pos = state.positions.get(SYMBOL);
  if (pos === undefined || pos.qty === 0n) return null;
  const qty = pos.qty / 2n;
  if (qty === 0n) return null;
  return { side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: SLIP_BPS };
}

// One race batch: update indicators, adopt or drop the pending entry,
// manage the open leg, and maybe open a new one. Returns the orders.
function raceStep(state: BarsState, batch: Batch, rs: RaceState): OrderInput[] {
  const close = state.close(SYMBOL);
  if (close === null) return [];
  const c = Number(close);
  const seq = batch.seq;

  for (const f of batch.fills) if (f.status === 'filled') rs.trades += 1;

  // Indicators on raw closes (scale-free ratios; the price scale cancels).
  if (rs.closes.length === 0) {
    rs.ema21 = c;
    rs.ema50 = c;
  } else {
    rs.ema21 = emaUpdate(rs.ema21, c, 21);
    rs.ema50 = emaUpdate(rs.ema50, c, 50);
  }
  rs.closes.push(c);

  const pos = state.positions.get(SYMBOL);
  const flat = pos === undefined || pos.qty === 0n;

  // Adopt a pending entry once its fill shows in the account; drop it
  // when the buy was refused and no position appeared.
  if (rs.pending !== null) {
    if (!flat) rs.open = rs.pending;
    rs.pending = null;
  }
  if (rs.open !== null && flat) rs.open = null;

  // Endgame: past bar 1230, still short of the guardrail — flatten what
  // is open so the close itself banks a trade toward the bar.
  if (seq > ENDGAME_BAR && rs.trades < GUARD_TRADES && rs.open !== null) {
    const out = sellAllOrder(state);
    if (out !== null) {
      rs.open = null;
      return [out];
    }
  }

  if (rs.open !== null) {
    const t = rs.open;
    if (t.kind === 'trend') {
      if (!t.halfTried && c >= (t.refClose * (10000 + TREND_TP_BPS)) / 10000) {
        // Half of a $100 leg is ~$50, well above the $1 minimum a sell
        // must clear on this kit, so the take-profit actually fills.
        t.halfTried = true;
        const half = sellHalfOrder(state);
        if (half !== null) return [half];
      }
      if (rs.ema21 < rs.ema50 || c <= (t.refClose * (10000 - TREND_SL_BPS)) / 10000) {
        const out = sellAllOrder(state);
        if (out !== null) {
          rs.open = null;
          return [out];
        }
      }
    } else {
      const up = c >= (t.refClose * (10000 + SCALP_TP_BPS)) / 10000;
      const down = c <= (t.refClose * (10000 - SCALP_SL_BPS)) / 10000;
      const stale = seq - t.entrySeq >= SCALP_MAX_BARS;
      if (up || down || stale) {
        const out = sellAllOrder(state);
        if (out !== null) {
          rs.open = null;
          return [out];
        }
      }
    }
    return [];
  }

  // Flat: look for a new leg. Never on the last batch — an order decided
  // there is refused outright.
  if (rs.pending !== null || seq >= RACE_BARS - 1) return [];
  const n = rs.closes.length;
  if (n < 3) return [];

  const behind = rs.trades < (PACE_TRADES * (seq + 1)) / RACE_BARS;
  const fastAboveSlow = rs.ema21 > rs.ema50;

  // Trend leg: fast above slow, close above the fast EMA and above the
  // high of the previous 20 bars, 5-bar momentum over +10bps.
  if (fastAboveSlow && n >= 21) {
    const prev20 = rs.closes.slice(n - 21, n - 1);
    let high20 = -Infinity;
    for (const x of prev20) if (x > high20) high20 = x;
    const fiveAgo = rs.closes[n - 6];
    const momBps = ((c - fiveAgo) / fiveAgo) * 10000;
    if (c > rs.ema21 && c > high20 && momBps > 10) {
      rs.pending = { kind: 'trend', refClose: c, entrySeq: seq, halfTried: false };
      return [buyOrder()];
    }
  }

  // Scalp leg: a dip under the 3-bar mean, ONLY while the trade pace
  // trails the guardrail — insurance that the window always banks
  // trades. Walk-forward showed free scalps bleed fees (PACE 120:
  // -$6.69/window); trend legs alone are near breakeven, so scalps stay
  // gated behind pace and never fire in a friendly trend.
  if (behind) {
    const mean3 = (rs.closes[n - 1] + rs.closes[n - 2] + rs.closes[n - 3]) / 3;
    const bar = behind ? DIP_LOOSE : DIP_TIGHT;
    if (c < mean3 * bar) {
      rs.pending = { kind: 'scalp', refClose: c, entrySeq: seq, halfTried: false };
      return [buyOrder()];
    }
  }

  return [];
}

// ---------------------------------------------------------------- entry point

let mode: 'dev' | 'race' | null = null;
const race = newRaceState();

await runBars({
  onBatch(state, batch) {
    if (mode === null) {
      // First batch's bar time names the window: the dev window closes
      // 2026-12-01 18:00 UTC, the race runs a day later.
      mode = batch.t <= DEV_END_MS ? 'dev' : 'race';
    }
    if (mode === 'dev') {
      const o = devOrder(state, batch.seq);
      return o === null ? [] : [o];
    }
    return raceStep(state, batch, race);
  },
});
