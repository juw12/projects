// Not only Bitcoin: a rule that follows the three busiest coins, on practice money, next to the rules
// of slow.js.
//
// The list is made once a month: the three coins with the most trade in them, out of a short choice
// that Indodax sells for rupiah. A coin on the list is bought on the day it closes above its highest
// close of the last 40 days, but only while Bitcoin is above its average of the last 100 days. Every
// buy gets its three ways out at once: a stop under the price, a goal far above it, and 40 days. The
// stop also says how much is bought: being stopped out costs 3% of the pot, and one coin never gets
// more than a third of it.
//
// On past prices it earned about as much in a year as the rules that trade, fell half as far and won
// more of its trades (README has the numbers). Whether that holds on days nobody has seen yet is what
// this file measures, with pretend money and Indodax's costs.
//
// The pot has a record of its own (storage key "coins"), so nothing in this file can become a signal
// for the sender, an order or a message.
//
// record = {
//   startedAt           when the pot started
//   month, list         the month the list is from ("2026-12"), and its coins, the busiest first
//   judged              the daily close (00:00 UTC, 07:00 WIB) it looked at last
//   rule                what it saw there: { up, close, average, coins: [{ coin, close, high }] }, where
//                       up, close and average are Bitcoin's
//   cash                the rupiah that is in no coin
//   held                { coin: { amount, spent, price, stop, goal, day, last } }: day is the close that
//                       said buy, last the newest price
//   rate                rupiah for one USDT at the last look
//   peak, dip, trades   as in slow.js; a sale also says why: "stop", "goal" or "time"
// }
// Amounts of money are in rupiah. The price of a coin, its stop and its goal are in USDT.

import { SLOW, lastClose } from "./slow.js";
import { atr } from "./strategy.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export const COINS = {
  start: SLOW.start, // rupiah, the same as in the other pots
  // Coins with a rupiah market at Indodax that people really trade in (23 December 2026).
  choice: ["BTC", "ETH", "SOL", "XRP", "HYPE", "DOGE", "BNB", "PEPE", "SUI", "LINK", "LTC", "ADA", "TRX", "AVAX", "BCH"],
  list: 3, // coins on the list, and the most it holds at once
  busy: 90, // days of trade that decide which coins are the busiest
  high: 40, // days: a close above all of them says buy
  average: 100, // days of Bitcoin's average
  range: 14, // days its usual daily range is measured over
  stop: 2.5, // the stop is this many daily ranges under the price paid ...
  goal: 6, // ... and the goal this many times that distance above it
  days: 40, // the longest a coin is held
  risk: 0.03, // the part of the pot that is lost at the stop
  most: 1 / 3, // the largest part of the pot in one coin
  worse: 0.001, // a coin other than Bitcoin is bought and sold this much worse still
};

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const buyCost = (coin) => SLOW.buyCost + (coin === "BTC" ? 0 : COINS.worse);
const sellCost = (coin) => SLOW.sellCost + (coin === "BTC" ? 0 : COINS.worse);

export const monthOf = (time) => new Date(time).toISOString().slice(0, 7);

// The busiest coins, the busiest first. `days` = { coin: its finished daily candles, oldest first }.
export function busiest(days) {
  const traded = (coin) => days[coin].slice(-COINS.busy).reduce((sum, day) => sum + day.v * day.c, 0);
  return Object.keys(days)
    .map((coin) => [coin, traded(coin)])
    .sort((one, other) => other[1] - one[1])
    .slice(0, COINS.list)
    .map(([coin]) => coin);
}

export function startCoins(now) {
  return { startedAt: now, month: "", list: [], judged: 0, rule: null, cash: COINS.start, held: {}, rate: 0, peak: COINS.start, dip: 0, trades: [] };
}

// What the pot would give in rupiah if every coin in it were sold at its newest price.
export const coinsWorth = (record) =>
  Object.entries(record.held).reduce((sum, [coin, one]) => sum + one.amount * one.last * record.rate * (1 - sellCost(coin)), record.cash);

function buy(record, coin, idr, price, stop, now) {
  record.cash -= idr;
  record.held[coin] = { amount: (idr * (1 - buyCost(coin))) / (price * record.rate), spent: idr, price, stop, goal: price + COINS.goal * (price - stop), day: lastClose(now), last: price };
  record.trades.push({ at: now, side: "buy", coin, idr, price });
}

function sell(record, coin, why, now) {
  const { amount, last } = record.held[coin];
  const idr = amount * last * record.rate * (1 - sellCost(coin));
  delete record.held[coin];
  record.cash += idr;
  record.trades.push({ at: now, side: "sell", coin, idr, price: last, why });
}

// Every round: the newest prices of what is held ({ coin: price }), and a sale at the stop or the goal.
export function followCoins(record, prices, rate, now) {
  record.rate = rate;
  for (const [coin, one] of Object.entries(record.held)) {
    if (!prices[coin]) continue;
    one.last = prices[coin];
    if (one.last <= one.stop) sell(record, coin, "stop", now);
    else if (one.last >= one.goal) sell(record, coin, "goal", now);
  }
}

// Once a day, after followCoins: what has been held for 40 days is sold, and a coin of the list that
// closed above its 40 days is bought at its price now. `days` has the finished daily candles of
// Bitcoin and of every coin on the list, `prices` what they cost now.
export function judgeCoins(record, days, prices, now) {
  const closes = (coin) => days[coin].map((day) => day.c);
  const bitcoin = closes("BTC");
  if (bitcoin.length < COINS.average) throw new Error(`the rule with three coins needs ${COINS.average} finished days of BTC, not ${bitcoin.length}`);
  const close = bitcoin[bitcoin.length - 1];
  const average = mean(bitcoin.slice(-COINS.average));
  const up = close > average;
  const coins = record.list.map((coin) => {
    const list = closes(coin);
    return { coin, close: list[list.length - 1], high: list.length > COINS.high ? Math.max(...list.slice(-COINS.high - 1, -1)) : null };
  });

  for (const [coin, one] of Object.entries(record.held)) {
    if (lastClose(now) - one.day >= COINS.days * DAY_MS) sell(record, coin, "time", now);
  }
  const pot = Object.values(record.held).reduce((sum, one) => sum + one.amount * one.last * record.rate, record.cash);
  for (const { coin, close: last, high } of coins) {
    if (!up || high === null || last <= high || record.held[coin] || Object.keys(record.held).length >= COINS.list) continue;
    const ranges = atr(days[coin], COINS.range);
    const stop = prices[coin] - COINS.stop * ranges[ranges.length - 1];
    if (!(stop > 0)) continue;
    const part = Math.min(COINS.most, COINS.risk / (1 - stop / prices[coin]));
    buy(record, coin, Math.min(record.cash, part * pot), prices[coin], stop, now);
  }

  record.rule = { up, close, average, coins };
  record.judged = lastClose(now);
  const worth = coinsWorth(record);
  record.peak = Math.max(record.peak, worth);
  record.dip = Math.min(record.dip, worth / record.peak - 1);
}
