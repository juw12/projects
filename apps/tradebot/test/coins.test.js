import assert from "node:assert/strict";
import { test } from "node:test";

import { COINS, busiest, coinsWorth, followCoins, judgeCoins, monthOf, startCoins } from "../src/coins.js";
import { cleanReport, fullReport } from "../src/indodax.js";
import { SLOW, startSlow } from "../src/slow.js";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 22, 0, 5); // 22 Dec 2026, 07:05 WIB
const RATE = 16000;
const near = (actual, expected, room = 1e-9) => assert.ok(Math.abs(actual - expected) <= room, `${actual} is not ${expected}`);

// Finished days that end at the last close before `now`: each opens at the close before it, and its
// price moves `wide` of its value during the day.
function daysOf(closes, { now = NOW, wide = 0.04, traded = 1000 } = {}) {
  const last = Math.floor(now / DAY) * DAY - DAY;
  return closes.map((c, index) => ({ t: last - (closes.length - 1 - index) * DAY, o: closes[Math.max(0, index - 1)], h: c * (1 + wide / 2), l: c * (1 - wide / 2), c, v: traded }));
}
const flat = (count, value) => Array.from({ length: count }, () => value);
const climb = [...flat(109, 100), 101]; // the last close is above everything before it
const under = [...flat(109, 100), 99];
const priced = (days) => Object.fromEntries(Object.entries(days).map(([coin, list]) => [coin, list[list.length - 1].c]));

// A record with this list, one second after it was started.
function started(list, now = NOW) {
  return Object.assign(startCoins(now), { list, month: monthOf(now), rate: RATE });
}

test("three coins: the list is made of the most traded ones, by the rupiah of 90 days and not by the number of coins", () => {
  const days = {
    BTC: daysOf(flat(110, 50000), { traded: 10 }),
    ETH: daysOf(flat(110, 2000), { traded: 100 }),
    SOL: daysOf(flat(110, 100), { traded: 1500 }),
    PEPE: daysOf(flat(110, 0.00001), { traded: 1e9 }),
    XRP: daysOf([...flat(20, 100000), ...flat(90, 1)], { traded: 5000 }), // its busy days are too long ago
  };
  assert.deepEqual(busiest(days), ["BTC", "ETH", "SOL"]);
  assert.equal(monthOf(Date.UTC(2026, 11, 31, 23, 59)), "2026-12");
  assert.equal(monthOf(Date.UTC(2027, 0, 1)), "2027-01");
});

test("three coins: it buys a coin that closes above its 40 days, only while Bitcoin is above its average", () => {
  const record = started(["BTC", "ETH", "SOL"]);
  const days = { BTC: daysOf(under), ETH: daysOf(climb), SOL: daysOf(climb) };
  judgeCoins(record, days, priced(days), NOW);
  assert.deepEqual([record.rule.up, record.trades, record.cash], [false, [], COINS.start], "Bitcoin is under its average: nothing is bought");
  assert.equal(record.judged, Date.UTC(2026, 11, 22), "the close of 07:00 WIB");

  // Bitcoin is above its average here without a new high of its own.
  const calm = [...flat(60, 90), ...flat(49, 102), 101];
  const good = { BTC: daysOf(calm), ETH: daysOf(climb), SOL: daysOf([...climb.slice(0, -1), 100]) };
  judgeCoins(record, good, priced(good), NOW);
  assert.equal(record.rule.up, true);
  assert.deepEqual(record.rule.coins.map(({ coin, close, high }) => [coin, close, high]), [["BTC", 101, 102], ["ETH", 101, 100], ["SOL", 100, 100]]);
  assert.deepEqual(record.trades.map(({ side, coin }) => [side, coin]), [["buy", "ETH"]], "as high as before is not higher");

  const fresh = started(["BTC", "ETH", "SOL"]);
  const young = { BTC: daysOf(calm), ETH: daysOf(climb.slice(-40)), SOL: daysOf(under) };
  judgeCoins(fresh, young, priced(young), NOW);
  assert.deepEqual([fresh.trades, fresh.rule.coins[1].high], [[], null], "40 days are too few to know the highest of the 40 before");
  assert.throws(() => judgeCoins(fresh, { ...young, BTC: daysOf(calm.slice(-99)) }, priced(young), NOW), /needs 100 finished days of BTC, not 99/);
});

test("three coins: the stop decides how much is bought, and no coin gets more than a third of the pot", () => {
  // Bitcoin swings little and hits the third; the other swings 10% a day and is bought for less.
  const days = { BTC: daysOf(climb, { wide: 0.02 }), ETH: daysOf(climb, { wide: 0.1 }) };
  const record = started(["BTC", "ETH"]);
  judgeCoins(record, days, priced(days), NOW);
  const { BTC, ETH } = record.held;
  near(BTC.spent, COINS.start / 3, 1e-6);
  near(BTC.amount, (BTC.spent * (1 - 0.003111)) / (101 * RATE), 1e-12);
  near(ETH.spent * (1 - ETH.stop / ETH.price), 0.03 * COINS.start, 1e-6);
  near(ETH.amount, (ETH.spent * (1 - 0.004111)) / (101 * RATE), 1e-12);
  near(ETH.goal - ETH.price, 6 * (ETH.price - ETH.stop), 1e-9);
  assert.equal(ETH.day, Date.UTC(2026, 11, 22));
  near(record.cash, COINS.start - BTC.spent - ETH.spent, 1e-6);
  near(coinsWorth(record), record.cash + BTC.amount * 101 * RATE * (1 - 0.005211) + ETH.amount * 101 * RATE * (1 - 0.006211), 1e-6);
  assert.ok(record.dip < 0 && record.dip > -0.01, "the costs of two buys");

  // The same day again: what is held is not bought twice.
  judgeCoins(record, days, priced(days), NOW);
  assert.equal(record.trades.length, 2);
});

test("three coins: a coin is sold at its stop, at its goal or after 40 days, and may be bought again later", () => {
  const days = { BTC: daysOf(climb), ETH: daysOf(climb), SOL: daysOf(climb) };
  const record = started(["BTC", "ETH", "SOL"]);
  judgeCoins(record, days, priced(days), NOW);
  assert.deepEqual(Object.keys(record.held), ["BTC", "ETH", "SOL"]);
  const { BTC, ETH, SOL } = structuredClone(record.held);

  followCoins(record, { BTC: BTC.stop + 0.01, ETH: ETH.goal - 0.01 }, RATE, NOW + DAY);
  assert.equal(record.trades.length, 3, "near the stop and near the goal is not there yet");
  assert.equal(record.held.SOL.last, 101, "a price that was not read changes nothing");

  const before = record.cash;
  followCoins(record, { BTC: BTC.stop, ETH: ETH.goal, SOL: 102 }, RATE, NOW + 2 * DAY);
  assert.deepEqual(record.trades.slice(3).map(({ coin, side, why }) => [coin, side, why]), [["BTC", "sell", "stop"], ["ETH", "sell", "goal"]]);
  near(record.cash, before + BTC.amount * BTC.stop * RATE * (1 - 0.005211) + ETH.amount * ETH.goal * RATE * (1 - 0.006211), 1e-6);

  const later = (count) => {
    const now = NOW + count * DAY;
    const quiet = { BTC: daysOf(under, { now }), ETH: daysOf(under, { now }), SOL: daysOf(under, { now }) };
    followCoins(record, priced(quiet), RATE, now);
    judgeCoins(record, quiet, priced(quiet), now);
  };
  later(39);
  assert.ok(record.held.SOL, "39 days: still held");
  later(40);
  assert.deepEqual(record.trades[record.trades.length - 1], { at: NOW + 40 * DAY, side: "sell", coin: "SOL", idr: SOL.amount * 99 * RATE * (1 - 0.006211), price: 99, why: "time" });
  assert.deepEqual(record.held, {});

  const again = { BTC: daysOf(climb, { now: NOW + 41 * DAY }), ETH: daysOf(under, { now: NOW + 41 * DAY }), SOL: daysOf(under, { now: NOW + 41 * DAY }) };
  judgeCoins(record, again, priced(again), NOW + 41 * DAY);
  assert.deepEqual(Object.keys(record.held), ["BTC"]);
});

test("three coins: a coin that left the list is kept until its own way out, and takes a place", () => {
  const days = { BTC: daysOf(climb), ETH: daysOf(climb), SOL: daysOf(climb) };
  const record = started(["BTC", "ETH", "SOL"]);
  judgeCoins(record, days, priced(days), NOW);
  record.list = ["BTC", "ETH", "XRP"];
  const next = { BTC: daysOf(climb, { now: NOW + DAY }), ETH: daysOf(climb, { now: NOW + DAY }), XRP: daysOf(climb, { now: NOW + DAY }) };
  judgeCoins(record, next, priced(next), NOW + DAY);
  assert.deepEqual(Object.keys(record.held), ["BTC", "ETH", "SOL"], "three at most");
  followCoins(record, { SOL: 1 }, RATE, NOW + DAY);
  judgeCoins(record, next, priced(next), NOW + DAY);
  assert.deepEqual(Object.keys(record.held), ["BTC", "ETH", "XRP"]);
});

test("three coins: the report shows the fourth pot, why it waits and what it holds", () => {
  const report = cleanReport({ mode: "real", keys: true, checked: true, orderIdr: 30000, maxOpen: 1, stopPercent: 8, cash: 51000, positions: [], closed: [], market: [], notes: [], result: {}, today: {} });
  const slow = startSlow(1e9, NOW - DAY);
  const text = (coins) => fullReport({ configured: true, report, at: NOW, now: NOW, paused: false, slow, coins }).html;
  assert.match(text(null), /Three rules on practice money[\s\S]*Three pretend pots[\s\S]*compare the three/);
  assert.equal(/three coins|busiest/.test(text(null)), false, "nothing about it before its first round");

  const record = started(["BTC", "ETH", "SOL"]);
  const quiet = { BTC: daysOf([...flat(109, 100), 68]), ETH: daysOf(climb), SOL: daysOf(climb) };
  judgeCoins(record, quiet, priced(quiet), NOW);
  const waiting = text(record);
  assert.match(waiting, /<b>Four rules on practice money<\/b>[\s\S]*Four pretend pots of Rp1\.000\.000/);
  assert.match(waiting, /• The three busiest coins \(since 22 Dec\): <b>Rp1\.000\.000<\/b> \(0\.0%\) · all in rupiah · no trade yet/);
  assert.match(waiting, /follows <b>BTC, ETH, SOL<\/b> this month/);
  assert.match(waiting, /Now it <b>buys nothing<\/b>: Bitcoin is 32% under that average\./);

  const good = { BTC: daysOf(climb), ETH: daysOf([...climb.slice(0, -1), 98]), SOL: daysOf(climb.slice(-30)) };
  judgeCoins(record, good, priced(good), NOW + 1);
  const holding = text(record);
  assert.match(holding, /holds BTC · 1 buy, 0 sales/);
  assert.match(holding, /it is looking: BTC is held, ETH 3% to go, SOL is too new\./);
  assert.match(holding, /BTC: 0\.0% since 22 Dec, stop at \$\d+[\d.,]*, goal at \$\d+/);
  assert.equal(SLOW.start, COINS.start, "every pot starts with the same rupiah");
});
