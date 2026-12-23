// Two other rules on practice money, next to the rules that trade the real money.
//
// The slower rule looks at Bitcoin once a day. Above the average price of the last 100 days it holds
// Bitcoin, under it only rupiah, and the more the price swings the smaller the part it holds. On
// past prices it fell less far than the rules that trade (README has the numbers).
//
// The other one is the rules that trade without their trailing stop, the stop that climbs with the
// price: they sell when the trend is over. On past prices they earned more.
//
// Whether that holds on days nobody has seen yet is what this file measures, with pretend money.
// Three pots with the same rupiah pay the same costs:
//   slow     the slower daily rule
//   live     the rules that trade, moved the way the sender moves its copy: it buys when the practice
//            account buys Bitcoin, sells when that account sells, and sells at the sender's own stop
//   noTrail  the same without the trailing stop. The practice account does not run those rules, so
//            this pot also keeps what they hold
//
// The slower rule has a stop line: when its pot is far under its top, or has made no new top for
// years, the rule no longer works. It then sells everything and never buys again by itself.
//
// The practice account is only read here. The pots have a record of their own (storage key "slow"),
// so nothing in this file can become a signal for the sender, an order or a message.
//
// record = {
//   startedAt, startPrice   when the pots started, and the price of one Bitcoin then
//   at, price               the last look, and the price then
//   judged                  the daily close (00:00 UTC, 07:00 WIB) the slower rule looked at last
//   rule                    what it saw there: { wanted, close, average, swing }, prices in USDT
//   slow, live, noTrail     the pots: { startedAt, cash, btc, peak, peakAt, dip, trades }
//                           slow also has ended: { at, why }, once it has crossed its stop line
//                           live and noTrail also have { signal, paid }: the buy copied last
//                           noTrail also has { judged, position, lastExit }: the candle close its
//                           rules looked at last, what they hold, and when they last sold
// }
// Every amount and every price is in rupiah, except the two in `rule`.

import { decideAt } from "./strategy.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export const SLOW = {
  symbol: "BTCUSDT",
  start: 1000000, // rupiah in each pot: big enough that every buy is over Indodax's smallest order
  average: 100, // days
  swing: 30, // days the swing of the price is measured over
  calm: 0.3, // the swing it aims for in a year: a price that swings 60% a year fills half the pot
  band: 0.2, // a change of less than a fifth of the pot is not worth its costs
  buyCost: 0.003111, // Indodax's 0.2111% on a buy, and a price 0.1% worse than the one shown
  sellCost: 0.005211, // 0.4211% on a sale, tax included, and the same worse price
  stopPercent: 8, // the sender's own stop, under what was paid
  endDip: 0.4, // the stop line of the slower rule: its pot this far under its top ...
  endWait: 3 * 365 * DAY_MS, // ... or this long without a new one
};

// The last time a candle of this length closed at `now`. Days end at 00:00 UTC.
export const lastClose = (now, length = DAY_MS) => Math.floor(now / length) * length;

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

// What the rule wants after these daily closes (oldest first): the part of the pot that should be
// in Bitcoin, from 0 to 1. null when there are too few days.
export function judge(closes) {
  if (closes.length < SLOW.average) return null;
  const close = closes[closes.length - 1];
  const average = mean(closes.slice(-SLOW.average));
  const recent = closes.slice(-SLOW.swing - 1);
  const moves = recent.slice(1).map((value, index) => value / recent[index] - 1);
  const middle = mean(moves);
  const daily = Math.sqrt(moves.reduce((sum, move) => sum + (move - middle) ** 2, 0) / (moves.length - 1));
  const swing = daily * Math.sqrt(365);
  return { wanted: close > average ? Math.min(1, SLOW.calm / swing) : 0, close, average, swing };
}

// ---------------------------------------------------------------- a pot

const newPot = (now) => ({ startedAt: now, cash: SLOW.start, btc: 0, peak: SLOW.start, peakAt: now, dip: 0, trades: [] });
const copyPot = (now) => ({ ...newPot(now), signal: 0, paid: 0 });
const noTrailPot = (now) => ({ ...copyPot(now), judged: 0, position: null, lastExit: 0 });

// What a pot would give in rupiah if its Bitcoin were sold at this price.
export const potWorth = (pot, price) => pot.cash + pot.btc * price * (1 - SLOW.sellCost);

// The part of a pot that is in Bitcoin, from 0 to 1.
export const potShare = (pot, price) => (pot.btc * price) / (pot.cash + pot.btc * price);

function buy(pot, idr, price, now) {
  pot.cash -= idr;
  pot.btc += (idr * (1 - SLOW.buyCost)) / price;
  pot.trades.push({ at: now, side: "buy", idr, price });
}

function sell(pot, btc, price, now) {
  const idr = btc * price * (1 - SLOW.sellCost);
  pot.btc -= btc;
  pot.cash += idr;
  pot.trades.push({ at: now, side: "sell", idr, price });
}

// Bring a pot to the wanted part in Bitcoin. Small changes are left alone; leaving is always done.
export function rebalance(pot, wanted, price, now) {
  const total = pot.cash + pot.btc * price;
  const change = wanted - potShare(pot, price);
  if (wanted === 0) {
    if (pot.btc > 0) sell(pot, pot.btc, price, now);
  } else if (change > SLOW.band) {
    buy(pot, Math.min(pot.cash, change * total), price, now);
  } else if (change < -SLOW.band) {
    sell(pot, Math.min(pot.btc, (-change * total) / price), price, now);
  }
}

// Move a pot the way the sender moves its copy: it buys once for each new buy, with all it has, and
// sells when the position is gone or at the sender's own stop. A buy from before the pot started is
// not joined. `position` is what the rules hold ({ openedAt }), or null.
function copy(pot, position, price, now) {
  if (pot.btc > 0) {
    if (!position || price <= pot.paid * (1 - SLOW.stopPercent / 100)) sell(pot, pot.btc, price, now);
  } else if (position && position.openedAt >= pot.startedAt && position.openedAt !== pot.signal) {
    const spent = pot.cash;
    buy(pot, spent, price, now);
    pot.signal = position.openedAt;
    pot.paid = spent / pot.btc;
  }
}

// ---------------------------------------------------------------- the record

export function startSlow(price, now) {
  return { startedAt: now, startPrice: price, at: now, price, judged: 0, rule: null, slow: newPot(now), live: copyPot(now), noTrail: noTrailPot(now) };
}

// A record from before 23 December 2026 has no pot without the trailing stop: that one starts now.
// Its other two pots started with the record, and have made no new top since.
export function complete(record, now) {
  if (record.noTrail) return record;
  for (const pot of [record.slow, record.live]) Object.assign(pot, { startedAt: record.startedAt, peakAt: record.startedAt });
  record.noTrail = noTrailPot(now);
  return record;
}

// Every round: the new price, and the two pots that copy. `position` is the practice account's
// Bitcoin, or null.
export function follow(record, position, price, now) {
  record.at = now;
  record.price = price;
  copy(record.live, position, price, now);
  copy(record.noTrail, record.noTrail.position, price, now);
}

// Once per finished candle: the rules that trade judge it for the pot without the trailing stop.
// `view` is what the practice account sees (look in agent.js) and `length` its candle. The answer
// also says where the trailing stop belongs, and leaving that out is the whole difference.
export function judgeCandle(record, view, length, now) {
  const pot = record.noTrail;
  const { action } = decideAt(view.series, view.closed.length - 1, {
    position: pot.position,
    barsSinceExit: pot.lastExit ? Math.floor((now - pot.lastExit) / length) : null,
  });
  if (action === "buy") pot.position = { openedAt: now };
  if (action === "sell") Object.assign(pot, { position: null, lastExit: now });
  pot.judged = lastClose(now, length);
  copy(pot, pot.position, record.price, now);
}

// Has the slower rule crossed its stop line? "dip" when its pot is too far under its top, "wait" when
// it has made no new one for too long, "" while it is fine.
function crossed(pot, price, now) {
  const worth = potWorth(pot, price);
  if (worth > pot.peak) return "";
  if (worth <= pot.peak * (1 - SLOW.endDip)) return "dip";
  return now - pot.peakAt >= SLOW.endWait ? "wait" : "";
}

// Once a day: the slower rule looks at the finished days and its pot follows, until it crosses its
// stop line. How far each pot is under its best day is noted here too, once a day, as in the test on
// past prices.
export function judgeDay(record, closes, now) {
  const rule = judge(closes);
  if (!rule) throw new Error(`the slower rule needs ${SLOW.average} finished days, not ${closes.length}`);
  const { slow } = record;
  if (!slow.ended) {
    const why = crossed(slow, record.price, now);
    if (why) slow.ended = { at: now, why };
    rebalance(slow, why ? 0 : rule.wanted, record.price, now);
  }
  record.rule = rule;
  record.judged = lastClose(now);
  for (const pot of [slow, record.live, record.noTrail]) {
    const worth = potWorth(pot, record.price);
    if (worth > pot.peak) Object.assign(pot, { peak: worth, peakAt: now });
    pot.dip = Math.min(pot.dip, worth / pot.peak - 1);
  }
}
