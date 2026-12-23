import assert from "node:assert/strict";
import { test } from "node:test";

import { cleanReport, fullReport, phonePage } from "../src/indodax.js";
import { useRate } from "../src/render.js";
import { SLOW, complete, follow, judge, judgeCandle, judgeDay, lastClose, potShare, potWorth, rebalance, startSlow } from "../src/slow.js";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 22, 9, 50); // 22 Dec 2026, 16:50 WIB
const near = (actual, expected, room = 1e-9) => assert.ok(Math.abs(actual - expected) <= room, `${actual} is not ${expected}`);

// Daily closes that take the same two steps in turn: up, down, up, down ...
function closes(days, up, down) {
  const list = [100];
  while (list.length < days) list.push(list[list.length - 1] * (1 + (list.length % 2 ? up : down)));
  return list;
}

test("slower rule: rupiah under the 100-day average, Bitcoin above it, and less of it the more the price swings", () => {
  assert.equal(judge(closes(99, 0.01, -0.006)), null, "99 days are too few");
  assert.equal(judge(closes(120, 0.006, -0.01)).wanted, 0, "a falling price: stay in rupiah");
  assert.equal(judge(closes(120, 0.01, -0.006)).wanted, 1, "a calm climb: the whole pot, and never more");

  // Steps of +5% and -3% in turn: 30 moves with a spread of 4%, about 78% in a year.
  const wild = judge(closes(121, 0.05, -0.03));
  near(wild.swing, 0.04 * Math.sqrt(30 / 29) * Math.sqrt(365));
  near(wild.wanted, 0.3 / wild.swing);
  assert.ok(wild.wanted > 0.38 && wild.wanted < 0.39);

  // Only the last 100 days are in the average: what was before them changes nothing.
  const recent = closes(100, 0.01, -0.006);
  assert.deepEqual(judge([9000, 9000, ...recent]), judge(recent));
});

test("slower rule: a pot pays Indodax's costs both ways, skips small changes and always leaves completely", () => {
  const pot = startSlow(1e9, NOW).slow;
  rebalance(pot, 0, 1e9, NOW);
  assert.deepEqual(pot.trades, [], "nothing to sell is not a trade");

  rebalance(pot, 1, 1e9, NOW);
  assert.equal(pot.cash, 0);
  near(pot.btc, (1000000 * (1 - 0.003111)) / 1e9, 1e-15);
  near(potWorth(pot, 1e9), 1000000 * (1 - 0.003111) * (1 - 0.005211), 1e-6);

  rebalance(pot, 0.85, 1e9, NOW + DAY);
  assert.equal(pot.trades.length, 1, "15% less is not worth its costs");
  rebalance(pot, 0.5, 1e9, NOW + 2 * DAY);
  near(potShare(pot, 1e9), 0.5, 0.002);
  rebalance(pot, 0.1, 1e9, NOW + 3 * DAY);
  rebalance(pot, 0, 1e9, NOW + 4 * DAY);
  assert.equal(pot.btc, 0, "a small rest is sold too when the rule wants out");
  assert.deepEqual(pot.trades.map((trade) => trade.side), ["buy", "sell", "sell", "sell"]);
  assert.ok(pot.cash < 1000000 && pot.cash > 990000, "the price never moved: only the costs are gone");
});

test("the pot with the rules that trade moves as the sender does: once per new buy, never late, out with the signal or at the 8% stop", () => {
  const record = startSlow(1e9, NOW);
  const { live } = record;
  const held = (openedAt) => ({ openedAt });
  follow(record, held(NOW - 1), 1e9, NOW);
  assert.equal(live.btc, 0, "a buy from before the pots is not joined");

  const first = held(NOW + DAY);
  follow(record, first, 1e9, NOW + DAY);
  assert.equal(live.cash, 0, "a new buy: all in");
  follow(record, first, 1.1e9, NOW + 2 * DAY);
  assert.equal(live.trades.length, 1, "the same buy is copied once");
  follow(record, null, 1.1e9, NOW + 3 * DAY);
  near(live.cash, 1000000 * 1.1 * (1 - 0.003111) * (1 - 0.005211), 1e-6);
  assert.equal(live.btc, 0, "sold in the practice account: sold here");

  const second = held(NOW + 4 * DAY);
  follow(record, second, 1e9, NOW + 4 * DAY);
  follow(record, second, 0.93e9, NOW + 5 * DAY);
  assert.ok(live.btc > 0, "7% down: still held");
  follow(record, second, 0.92e9, NOW + 6 * DAY);
  assert.equal(live.btc, 0, "8% under the price paid: the sender's own stop");
  follow(record, second, 1e9, NOW + 7 * DAY);
  assert.equal(live.btc, 0, "that buy is over, also when the price comes back");
  follow(record, held(NOW + 8 * DAY), 1e9, NOW + 8 * DAY);
  assert.ok(live.btc > 0, "the next buy is copied again");
  assert.deepEqual([record.at, record.price], [NOW + 8 * DAY, 1e9]);
});

// What the rules that trade see at a finished candle. With these numbers all their checks pass.
const FOUR_HOURS = 4 * 60 * 60 * 1000;
const seen = ({ close = 110, fast = 105, slow = 100, regime = 90, rsi = 60, atr = 1 } = {}) => ({
  closed: [{}],
  series: { closes: [close], fast: [fast], slow: [slow], regime: [regime], rsi: [rsi], atr: [atr] },
});

test("the pot without the trailing stop buys with the rules that trade and holds until their trend is over", () => {
  const record = startSlow(1e9, NOW);
  const { live, noTrail } = record;
  let at = NOW;
  const round = (view, price, position = null) => {
    follow(record, position, price, at);
    judgeCandle(record, seen(view), FOUR_HOURS, at);
    at += FOUR_HOURS;
  };
  round({}, 1e9, { openedAt: NOW });
  assert.equal(noTrail.btc > 0 && noTrail.cash === 0, true, "all checks pass: all in");
  assert.deepEqual(noTrail.trades, live.trades, "the same buy as the rules that trade");
  assert.equal(noTrail.judged, Date.UTC(2026, 11, 22, 8), "the candle that closed at 15:00 WIB");

  // Four ATRs under the close of 110 is 106. At 105 the practice account has sold at that stop.
  round({ close: 105 }, 0.955e9);
  assert.equal(live.btc, 0, "the rules that trade are out");
  assert.ok(noTrail.btc > 0, "without the trailing stop it is still in: the trend goes on");
  const sold = at;
  round({ close: 89 }, 0.93e9);
  assert.equal(noTrail.btc, 0, "under the long average: the rules themselves sell");
  assert.equal(noTrail.lastExit, sold);

  // The same wait as in the practice account before the next buy, and the other way out: momentum.
  for (let candle = 1; candle < 6; candle++) round({}, 1e9);
  assert.equal(noTrail.btc, 0, "five candles after the sale: still waiting");
  round({}, 1e9);
  assert.ok(noTrail.btc > 0, "six candles after it: the next buy");
  round({ fast: 99 }, 1.05e9);
  assert.equal(noTrail.btc, 0, "momentum turned down: sold");
  assert.deepEqual(noTrail.trades.map((trade) => trade.side), ["buy", "sell", "buy", "sell"]);
  assert.equal(live.trades.length, 2, "and the pot with the rules that trade never followed it");
});

test("the pot without the trailing stop keeps the sender's own stop, and that buy is then over", () => {
  const record = startSlow(1e9, NOW);
  const { noTrail } = record;
  follow(record, null, 1e9, NOW);
  judgeCandle(record, seen(), FOUR_HOURS, NOW);
  follow(record, null, 0.93e9, NOW + 5 * 60 * 1000);
  assert.ok(noTrail.btc > 0, "7% down: still held");
  follow(record, null, 0.92e9, NOW + 10 * 60 * 1000);
  assert.equal(noTrail.btc, 0, "8% under the price paid, in the middle of a candle");

  let at = NOW + FOUR_HOURS;
  const next = (view) => {
    follow(record, null, 1e9, at);
    judgeCandle(record, seen(view), FOUR_HOURS, at);
    at += FOUR_HOURS;
  };
  next({});
  assert.equal(noTrail.btc, 0, "the rules still hold that buy: it is not made twice");
  next({ fast: 99 });
  for (let candle = 0; candle < 6; candle++) next({});
  assert.ok(noTrail.btc > 0, "their next buy is made again");
  assert.deepEqual(noTrail.trades.map((trade) => trade.side), ["buy", "sell", "buy"]);
});

test("a record from before the pot without the trailing stop gets one that starts now", () => {
  const pot = { cash: 1000000, btc: 0, peak: 1000000, dip: 0, trades: [] };
  const started = NOW - DAY;
  const old = { startedAt: started, startPrice: 830000000, at: NOW - 1, price: 1e9, judged: lastClose(NOW), rule: null, slow: { ...pot, trades: [] }, live: { ...pot, trades: [], signal: 0, paid: 0 } };
  const record = complete(old, NOW);
  assert.deepEqual([record.slow.startedAt, record.slow.peakAt, record.live.startedAt, record.noTrail.startedAt], [started, started, started, NOW]);
  assert.deepEqual(record.noTrail, startSlow(1e9, NOW).noTrail, "the same as a new one");
  assert.deepEqual(complete(structuredClone(record), NOW + DAY), record, "done once");

  // A buy the older pot may still copy is from before the new pot: that one buys only its own.
  follow(record, { openedAt: NOW - 60000 }, 1e9, NOW);
  judgeCandle(record, seen({ rsi: 80 }), FOUR_HOURS, NOW);
  assert.deepEqual([record.live.trades.length, record.noTrail.trades.length], [1, 0]);
});

test("slower rule: once a day it is noted, its pot follows, and each pot keeps its deepest dip", () => {
  const record = startSlow(1e9, NOW);
  assert.throws(() => judgeDay(record, closes(60, 0.01, -0.006), NOW), /needs 100 finished days, not 60/);
  assert.equal(record.judged, 0, "not judged: the next round asks again");

  judgeDay(record, closes(120, 0.01, -0.006), NOW);
  assert.equal(record.judged, Date.UTC(2026, 11, 22), "the close of 07:00 WIB");
  assert.equal(lastClose(NOW), record.judged);
  assert.equal(record.rule.wanted, 1);
  assert.equal(record.slow.cash, 0);

  follow(record, null, 0.8e9, NOW + DAY);
  judgeDay(record, closes(120, 0.01, -0.006), NOW + DAY);
  near(record.slow.dip, 0.8 * (1 - 0.003111) * (1 - 0.005211) - 1, 1e-9);
  assert.equal(record.live.dip, 0, "the other pot stayed in rupiah");
  follow(record, null, 2e9, NOW + 2 * DAY);
  judgeDay(record, closes(120, 0.01, -0.006), NOW + 2 * DAY);
  near(record.slow.dip, 0.8 * (1 - 0.003111) * (1 - 0.005211) - 1, 1e-9);
  assert.ok(record.slow.peak > 1900000);
  assert.deepEqual([record.slow.peakAt, record.live.peakAt, record.noTrail.peakAt], [NOW + 2 * DAY, NOW, NOW], "the day of each pot's last top");
});

test("slower rule: 40% under its top, or three years without a new one, it sells everything and does not start again", () => {
  const climb = closes(120, 0.01, -0.006);
  const wants = judge(climb).wanted;
  assert.equal(wants, 1, "the rule itself goes on wanting Bitcoin");
  // A pot that bought at 1e9 and is at its top at 2e9.
  const atTop = () => {
    const record = startSlow(1e9, NOW);
    judgeDay(record, climb, NOW);
    follow(record, null, 2e9, NOW + DAY);
    judgeDay(record, climb, NOW + DAY);
    return record;
  };
  const day = (record, price, days) => {
    follow(record, null, price, NOW + days * DAY);
    judgeDay(record, climb, NOW + days * DAY);
  };

  const fallen = atTop();
  day(fallen, 1.21e9, 2);
  assert.equal(fallen.slow.ended, undefined, "39.5% under the top: it goes on");
  assert.ok(fallen.slow.btc > 0);
  day(fallen, 1.2e9, 3);
  assert.deepEqual(fallen.slow.ended, { at: NOW + 3 * DAY, why: "dip" });
  assert.equal(fallen.slow.btc, 0, "all sold, whatever the rule wants");
  const { cash } = fallen.slow;
  day(fallen, 5e9, 4);
  assert.deepEqual([fallen.slow.btc, fallen.slow.cash, fallen.slow.trades.length], [0, cash, 2], "never bought again");
  assert.deepEqual(fallen.slow.ended, { at: NOW + 3 * DAY, why: "dip" }, "and the day it ended stays");
  assert.equal(fallen.rule.wanted, 1);

  const waited = atTop();
  day(waited, 1.9e9, 3 * 365);
  assert.equal(waited.slow.ended, undefined, "a day less than three years after its top");
  day(waited, 1.9e9, 3 * 365 + 1);
  assert.deepEqual(waited.slow.ended, { at: NOW + (3 * 365 + 1) * DAY, why: "wait" });
  assert.equal(waited.slow.btc, 0);

  const late = atTop();
  day(late, 2.1e9, 3 * 365 + 1);
  assert.equal(late.slow.ended, undefined, "a new top on that very day: it goes on");
  assert.equal(late.slow.peakAt, NOW + (3 * 365 + 1) * DAY);
});

// ---------------------------------------------------------------- the card on the report pages

const REPORT = { mode: "real", keys: true, checked: true, orderIdr: 30000, maxOpen: 1, stopPercent: 8, cash: 51000, positions: [], closed: [], result: { practice: 0, real: 0 }, today: { practice: 0, real: 0, buys: 0 }, notes: [], market: [] };
const cardOf = (slow) => {
  const view = { configured: true, report: cleanReport(REPORT), at: NOW - 20000, now: NOW, paused: false, slow };
  const { html } = fullReport(view);
  return { block: html.split("\n\n").find((part) => part.startsWith("<b>Three rules")) || "", page: phonePage(html, NOW, view) };
};

test("the card says it is practice, shows the three pots and what the slower rule sees", () => {
  useRate(18000);
  const record = startSlow(830000000, NOW);
  const fresh = cardOf(record).block;
  assert.match(fresh, /^<b>Three rules on practice money<\/b> \(since 22 Dec\)\n/);
  assert.match(fresh, /Three pretend pots of Rp1\.000\.000 each, side by side\. Nothing here is bought at Indodax/);
  for (const name of ["Slower rule", "The rules that trade now", "The same without the trailing stop"]) {
    assert.ok(fresh.includes(`\n• ${name}: <b>Rp1.000.000</b> (0.0%) · all in rupiah · no trade yet\n`), name);
  }
  assert.match(fresh, /• Bitcoin itself: 0\.0% \(price of 22 Dec 16:50 WIB\)\n/);
  assert.match(fresh, /has not read its daily prices yet\. It tries again every 5 minutes\.\n→ [^\n]+compare the three after some months\.$/);

  // The numbers of 22 December 2026: 36% under the average.
  record.rule = { wanted: 0, close: 45047.52, average: 70493.8, swing: 0.82 };
  record.judged = lastClose(NOW);
  assert.match(cardOf(record).block, /The slower rule says: <b>stay in rupiah<\/b>\. On 22 Dec 07:00 WIB Bitcoin was at Rp810\.855\.360, 36% under its average of the last 100 days \(Rp1\.268\.888\.400\)\./);

  // In Bitcoin with a part of the pot, after a buy, a sale and a fall.
  record.rule = { wanted: 0.37, close: 72000, average: 71900, swing: 0.81 };
  Object.assign(record.slow, { cash: 630000, btc: 370000 / 415000000, peak: 1200000, peakAt: NOW - 40 * DAY, dip: -0.214, trades: [{ side: "buy" }, { side: "sell" }, { side: "buy" }] });
  record.noTrail.startedAt = NOW + DAY;
  record.price = 415000000;
  const later = cardOf(record);
  assert.match(later.block, /• Slower rule: <b>Rp998\.072<\/b> \(-0\.2%\) · 37% in Bitcoin · 2 buys, 1 sale · deepest dip -21\.4%\n/);
  assert.match(later.block, /• The same without the trailing stop \(since 23 Dec\): <b>/, "a pot that started later says so");
  assert.match(later.block, /• Bitcoin itself: -50\.0%/);
  assert.match(later.block, /says: <b>hold Bitcoin with about 37% of the pot<\/b>, the rest in rupiah\. The more the price swings, the smaller that part\. On 22 Dec 07:00 WIB Bitcoin was at [^,]+, less than 1% above its average/);
  assert.match(later.block, /Its stop line: it ends for good when its pot is 40% under its top, or has made no new top for 3 years\. Now it is 17% under, and the last top was 40 days ago\.\n→ /);
  assert.match(later.page, /<section><h2>Three rules on practice money <small>\(since 22 Dec\)<\/small><\/h2><p>Three pretend pots/, "a card of its own on the page");
  assert.match(later.page, /<p class="note">→ The slower rule looks once a day, just after 07:00 WIB/);
  assert.match(later.page, /<span class="mode real">REAL MONEY<\/span>/, "and the page itself still says real money");
  assert.equal(cardOf(null).block, "", "no pots, no card");

  // Past its stop line the card says when and why, and nothing about what the rule would want.
  Object.assign(record.slow, { cash: 700000, btc: 0, ended: { at: NOW, why: "dip" } });
  const ended = cardOf(record).block;
  assert.match(ended, /The slower rule <b>ended<\/b> on 22 Dec: its pot was 40% under its top\. It sold all its Bitcoin and does not start again by itself\.\n→ /);
  assert.equal(/The slower rule says|stop line/.test(ended), false);
  record.slow.ended.why = "wait";
  assert.match(cardOf(record).block, /on 22 Dec: its pot had made no new top for 3 years\. It sold/);
  useRate(null);
});
