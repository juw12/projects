import assert from "node:assert/strict";
import { test } from "node:test";

import { cleanReport, fullReport, phonePage } from "../src/indodax.js";
import { useRate } from "../src/render.js";
import { SLOW, follow, judge, judgeDay, lastClose, potShare, potWorth, rebalance, startSlow } from "../src/slow.js";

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
});

// ---------------------------------------------------------------- the card on the report pages

const REPORT = { mode: "real", keys: true, checked: true, orderIdr: 30000, maxOpen: 1, stopPercent: 8, cash: 51000, positions: [], closed: [], result: { practice: 0, real: 0 }, today: { practice: 0, real: 0, buys: 0 }, notes: [], market: [] };
const cardOf = (slow) => {
  const view = { configured: true, report: cleanReport(REPORT), at: NOW - 20000, now: NOW, paused: false, slow };
  const { html } = fullReport(view);
  return { block: html.split("\n\n").find((part) => part.startsWith("<b>Slower rule")) || "", page: phonePage(html, NOW, view) };
};

test("slower rule: the card says it is practice, shows both pots and what the rule sees", () => {
  useRate(18000);
  const record = startSlow(830000000, NOW);
  const fresh = cardOf(record).block;
  assert.match(fresh, /^<b>Slower rule on practice money<\/b> \(since 22 Dec\)\n/);
  assert.match(fresh, /Two pretend pots of Rp1\.000\.000 each, side by side\. Nothing here is bought at Indodax/);
  assert.match(fresh, /• Slower rule: <b>Rp1\.000\.000<\/b> \(0\.0%\) · all in rupiah · no trade yet\n/);
  assert.match(fresh, /• The rules that trade now: <b>Rp1\.000\.000<\/b> \(0\.0%\) · all in rupiah · no trade yet\n/);
  assert.match(fresh, /• Bitcoin itself: 0\.0% \(price of 22 Dec 16:50 WIB\)\n/);
  assert.match(fresh, /has not read its daily prices yet\. It tries again every 5 minutes\.$/);

  // The numbers of 22 December 2026: 36% under the average.
  record.rule = { wanted: 0, close: 45047.52, average: 70493.8, swing: 0.82 };
  record.judged = lastClose(NOW);
  assert.match(cardOf(record).block, /The slower rule says: <b>stay in rupiah<\/b>\. On 22 Dec 07:00 WIB Bitcoin was at Rp810\.855\.360, 36% under its average of the last 100 days \(Rp1\.268\.888\.400\)\./);

  // In Bitcoin with a part of the pot, after a buy, a sale and a fall.
  record.rule = { wanted: 0.37, close: 72000, average: 71900, swing: 0.81 };
  record.slow = { cash: 630000, btc: 370000 / 415000000, peak: 1200000, dip: -0.214, trades: [{ side: "buy" }, { side: "sell" }, { side: "buy" }] };
  record.price = 415000000;
  const later = cardOf(record);
  assert.match(later.block, /• Slower rule: <b>Rp998\.072<\/b> \(-0\.2%\) · 37% in Bitcoin · 2 buys, 1 sale · deepest dip -21\.4%\n/);
  assert.match(later.block, /• Bitcoin itself: -50\.0%/);
  assert.match(later.block, /says: <b>hold Bitcoin with about 37% of the pot<\/b>, the rest in rupiah\. The more the price swings, the smaller that part\. On 22 Dec 07:00 WIB Bitcoin was at [^,]+, less than 1% above its average/);
  assert.match(later.page, /<section><h2>Slower rule on practice money <small>\(since 22 Dec\)<\/small><\/h2><p>Two pretend pots/, "a card of its own on the page");
  assert.match(later.page, /<p class="note">→ It looks once a day, just after 07:00 WIB/);
  assert.match(later.page, /<span class="mode real">REAL MONEY<\/span>/, "and the page itself still says real money");
  assert.equal(cardOf(null).block, "", "no pots, no card");
  useRate(null);
});
