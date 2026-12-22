// The slower daily rule on practice money, next to the rules that trade the real money.
//
// The rule looks at Bitcoin once a day. Above the average price of the last 100 days it holds
// Bitcoin, under it only rupiah, and the more the price swings the smaller the part it holds. On
// past prices it fell less far than the rules that trade (README has the numbers). Whether that
// holds on days nobody has seen yet is what this file measures, with pretend money.
//
// Two pots start at the same moment with the same rupiah and pay the same costs:
//   slow   the slower daily rule
//   live   the rules that trade, moved the way the sender moves its copy: it buys when the practice
//          account buys Bitcoin, sells when that account sells, and sells at the sender's own stop
//
// The practice account is only read here. The pots have a record of their own (storage key "slow"),
// so nothing in this file can become a signal for the sender, an order or a message.
//
// record = {
//   startedAt, startPrice   when the pots started, and the price of one Bitcoin then
//   at, price               the last look, and the price then
//   judged                  the daily close (00:00 UTC, 07:00 WIB) the slower rule looked at last
//   rule                    what it saw there: { wanted, close, average, swing }, prices in USDT
//   slow, live              the pots: { cash, btc, peak, dip, trades }; live also has { signal, paid }
// }
// Every amount and every price is in rupiah, except the two in `rule`.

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
};

// The last daily close at `now`: days end at 00:00 UTC.
export const lastClose = (now) => Math.floor(now / DAY_MS) * DAY_MS;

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

const newPot = () => ({ cash: SLOW.start, btc: 0, peak: SLOW.start, dip: 0, trades: [] });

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

// ---------------------------------------------------------------- the record

export function startSlow(price, now) {
  return { startedAt: now, startPrice: price, at: now, price, judged: 0, rule: null, slow: newPot(), live: { ...newPot(), signal: 0, paid: 0 } };
}

// Every round: the new price, and the pot with the rules that trade. `position` is the practice
// account's Bitcoin, or null. Like the sender it buys once for each new buy, and a buy from before
// the pots started is not joined.
export function follow(record, position, price, now) {
  const pot = record.live;
  record.at = now;
  record.price = price;
  if (pot.btc > 0) {
    if (!position || price <= pot.paid * (1 - SLOW.stopPercent / 100)) sell(pot, pot.btc, price, now);
  } else if (position && position.openedAt >= record.startedAt && position.openedAt !== pot.signal) {
    const spent = pot.cash;
    buy(pot, spent, price, now);
    pot.signal = position.openedAt;
    pot.paid = spent / pot.btc;
  }
}

// Once a day: the slower rule looks at the finished days and its pot follows. How far each pot is
// under its best day is noted here too, once a day, as in the test on past prices.
export function judgeDay(record, closes, now) {
  const rule = judge(closes);
  if (!rule) throw new Error(`the slower rule needs ${SLOW.average} finished days, not ${closes.length}`);
  rebalance(record.slow, rule.wanted, record.price, now);
  record.rule = rule;
  record.judged = lastClose(now);
  for (const pot of [record.slow, record.live]) {
    const worth = potWorth(pot, record.price);
    pot.peak = Math.max(pot.peak, worth);
    pot.dip = Math.min(pot.dip, worth / pot.peak - 1);
  }
}
