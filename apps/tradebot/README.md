# TradeBot

**Optional quiet operation.** The Worker setting `TRADEBOT_NO_PUSH = "1"` suppresses
automatic Telegram deliveries, including alerts, trade notices and desktop changes.
Owner commands still get replies. Rounds and reports continue; suppressed messages are not
replayed. Remove the setting to restore notifications. Monitor the dashboard when quiet.

The standalone Mac `--once` sender has a three-minute deadline. Exit 124 indicates a
timeout. In real mode it also sets the buying safety stop: verify outstanding orders and
balances before clearing it. This does not cancel any order already at the exchange.

A trading agent you talk to in Telegram. It watches real live crypto prices, decides by fixed
rules, and trades a **practice account** (10,000 USDT of pretend money) on its own, day and night.
It runs on a free Cloudflare Worker, so nothing has to stay open on your PC.

**Practice money unless you switch it on.** Real orders are off as shipped and need three
switches that only you can set. It is not financial advice. See "Real money" at the bottom.

## Set it up (once, about 3 minutes)

1. In Telegram, open **@BotFather**, send `/newbot`, pick a name and a username ending in `bot`.
   BotFather answers with a token like `123456789:AA...`.
2. On the PC, from the repository folder, run:

       python apps/tradebot/tools/connect_telegram.py

   It asks for that token and your setup code (TradeBot's own, or the one GlowBot uses). Both are typed hidden
   and the script saves neither. It prints a one-time pairing link. (TradeBot's own code was replaced on
   16 Nov 2026; the owner keeps it in Windows Credential Manager on his PC, as "TradeBot setup code".)
3. Open the pairing link on your phone and tap **Start**. You are now the owner, and the agent
   starts its first round right away.

Only the owner can use the bot. Anyone else gets "This bot is private".
To hand the bot to another Telegram account, run the script again with `--new-pairing`.

## What it does by itself

Every 5 minutes the agent wakes up and:

- checks every open position against its stop at the live price, and sells if the stop is hit;
- once per finished candle, looks at each market on the watchlist and buys or sells by the rules;
- sends you a message for every trade, with the reason and what it can lose in dollars;
- sends a summary once a day (07:00 WIB): what it bought and sold and why, which offers you
  approved or skipped, what it holds, what each coin is waiting for, and any time it could not
  check prices. When the Indodax sender is set up, the same message ends with where the
  Indodax copies stand (practice or real money, what is held, the result so far, and when
  the sender was last heard);
- tells you in plain words if it cannot read prices for 30 minutes (stops are not checked
  then), and again when they are back.

## Money is in rupiah

Every coin market prices in USDT, so the books are kept in USDT, but the bot talks rupiah:
amounts and prices are shown as `Rp182.520.000`, and typed amounts are read as rupiah
(`/buy BTC 2000000`, `/buy BTC 2jt`, `/buy BTC 500rb`, `/reset 100jt`; `$50` or `50usdt` still means dollars).
The rate (rupiah per USDT) comes from Indodax's USDT/IDR market, then CoinGecko, then open.er-api.com,
is read at most once an hour, and the last good rate is kept if all three are down. Until a first
rate arrives the bot talks in dollars, so a missing rate never becomes a wrong amount. `/help` shows
the rate in use and `GET /v1/status` shows it as `rupiah`. Real orders stay in USDT (that is what the
exchange takes) and are shown as USDT with rupiah beside them; `/live size 200rb` works too.

## Commands

| Command | What it does |
|---|---|
| `/status` | Account value, cash, open positions, profit |
| `/report` | The daily status now: the account, plus where the Indodax copies stand |
| `/signals` | What the agent sees in each market right now, and why it would or would not buy |
| `/headsup` | How near a buy or a sale is for each coin, the price it needs, and the earliest time it can happen (an estimate). See [The heads-up](#the-heads-up-before-a-buy-or-a-sale) |
| `/buy BTC 2jt` | Buy Rp2 juta of BTC now (without the amount, the agent sizes it) |
| `/sell BTC`, `/sell all` | Sell now |
| `/watch DOGE`, `/unwatch DOGE`, `/watchlist` | Choose the markets (starts with BTC, ETH, SOL) |
| `/auto on`, `/auto off` | Trade alone, or ask you first with Approve / Skip buttons |
| `/pause`, `/resume` | Stop or allow new buys (stops still work while paused) |
| `/risk 1` | Risk per trade, 0.1 to 5 percent of the account |
| `/timeframe 4h` | Candle size: 15m, 1h, 4h or 1d |
| `/backtest BTC` | Try the rules on past prices and compare with just holding |
| `/history` | Closed trades |
| `/desk`, `/desk off` | The second opinion (Bull, Bear, Risk) and how its calls turned out |
| `/live` | Real money on Luno, in rupiah: off, shadow (rehearsal) or on. See [Real money](#real-money-luno-in-rupiah-off-by-default) |
| `/mt5` | The MetaTrader 5 demo account the PC bridge copies to: balance, open copies, how old the numbers are. See [MetaTrader 5](#metatrader-5-demo-account-only) |
| `/indodax` | The copies at Indodax in rupiah, made by the sender on your PC: open copies, result, how old the numbers are. See [Indodax](#indodax-rupiah-through-a-sender-on-your-pc-practice-first) |
| `/holding`, `/analysis`, `/trades` | Indodax: what is held and the free rupiah; the market and what the strategy needs before it buys or sells; each finished buy and sale |
| `/plan` | Indodax with real money: the plan's stage, the money put in, what it is worth now, and the range a test on past prices gave for 1, 3, 6 and 12 months (not a promise) |
| `/learn` | Indodax: the score from 0 to 10 for how far the rules are proven, its curve, and what the sender's own study of the rules found (replay on past prices, the test on unseen prices, the measured cost of a real trade) and its verdict: keep, watch or review. It never changes the rules by itself |
| `/phone` | A private link to a live page for your phone (read-only). A new `/phone` switches the old link off. The same link as a QR code: the **Phone** button in the TradeBot window on the PC |
| `/indodax pause`, `/indodax resume` | Stop or allow new buys at Indodax (open copies are still sold). The sender reads it within a minute |
| `/reset` | Start over with fresh practice money (asks first) |
| `/help` | The short version of this page |

## Talking to it

- After pairing, a welcome message says what the bot is, that the money is pretend, and what
  to try first.
- A misspelled command that only shows something is simply run, with a note:
  `/stauts` shows the status. One that would change the account is only offered:
  `/sel DOGE` answers "Did you mean `/sell DOGE`? Nothing was done."
- A few everyday sentences work for looking ("how is it going?" shows the status).
  Nothing is ever bought or sold from a sentence.
- With `/auto off`, each offer shows the amount, the stop, the dollar loss if the stop is
  hit, and a "Tap by" time (the close of the current candle). No answer means no buy. An
  offer you skip or let lapse is not repeated until the signal goes away and comes back.
- When something fails, the answer says what happened and what to do next. Raw exchange
  errors never reach the chat.

## The rules

A plain trend-follower. It only buys, never shorts, and uses no borrowed money.

- **Buy** when the price is above the 200-candle average, the 30-candle average is above the
  80-candle average, and RSI(14) is between 50 and 70 (rising, but not overheated).
- **Size** each buy so that hitting the stop loses about 1% of the account, and never more than
  25% of the account in one market.
- **Stop** 4 ATR(14) below the price. The stop follows the price up and never moves down.
- **Sell** when the stop is hit, the 30-candle average falls under the 80, or a candle closes
  under the 200-candle average.
- **Wait** 6 candles after a sale before buying the same market again.
- **Limits**: at most 3 positions at once; no new buys for the rest of the day after the
  account drops 3% in one day.

Every pretend trade pays a 0.10% fee and 0.05% slippage, so the results are not flattering.

**The rules changed in 0.20.0 (27 November 2026), on the owner's word.** Until then the averages
were 20 and 50 candles and the stop 3 ATR. The study's replay (`indodax/learn.py`, Bitcoin at
Indodax's prices, March 2020 to November 2026, Rp20.000 per buy, costs taken off) gave the old
rules 213 trades, 30 in 100 won, about +Rp4.584 a year, deepest dip -Rp11.976; it gives these
rules 147 trades, 33 in 100 won, about +Rp8.194 a year, deepest dip -Rp10.225. Fewer trades,
slower to buy and slower to sell. This version was the best of 84 tried on the same past
prices, so part of its lead is hindsight: it is a result on past prices, not a promise. The
study's own verdict that day was `watch`, not `review`, and no real trade had been finished yet.
Figures elsewhere in these files that are dated before 0.20.0 were measured with the old rules.
The numbers live in `PARAMS` (`src/strategy.js`), `LIVE` (`indodax/learn.py`, which the desk and
its agents read), `tools/plan_backtest.py` and `freqtrade/user_data/strategies/TradeBotTrend.py`;
`indodax/test_learn.py` checks that the first three say the same.

## How the rules did on past prices

Real exchange candles up to 26 November 2026 (the rules of 0.20.0, the bot's own `/backtest`
code, 1000 candles a market), 1% risk per trade, fee and slippage included.
"Worst drop" is the largest fall from a peak along the way.

| Market | Span | Bot | Just holding | Bot worst drop | Holding worst drop | Trades (wins) |
|---|---|---|---|---|---|---|
| BTC 1d | 798 days | +2.4% | -2.1% | -2.6% | -53.0% | 8 (3) |
| BTC 4h | 133 days | +4.6% | -2.0% | -1.8% | -34.6% | 6 (2) |
| BTC 1h | 33 days | -1.6% | -26.7% | -1.6% | -31.8% | 5 (0) |
| ETH 1d | 798 days | -0.2% | -28.9% | -3.3% | -67.6% | 11 (2) |
| ETH 4h | 133 days | +4.1% | -5.8% | -2.7% | -43.4% | 7 (3) |
| ETH 1h | 33 days | -0.1% | -29.6% | -1.2% | -35.9% | 6 (1) |
| SOL 1d | 798 days | -0.3% | -47.2% | -3.9% | -76.3% | 10 (4) |
| SOL 4h | 133 days | +2.1% | -2.1% | -3.9% | -46.6% | 7 (3) |
| SOL 1h | 33 days | -2.1% | -30.4% | -2.1% | -36.5% | 6 (0) |

Read it honestly: these rules keep the account roughly flat with small drops. They protect money
well when the market falls and miss most of the gain when it rises. **They are not a proven way to
make money**, and a handful of trades per test is too few to prove anything either way. Past
prices do not predict future ones. `/backtest` in the bot reruns this on fresh prices any time.

## Three other rules next to it (practice money only)

Since December 2026, on the owner's word, three other rules run next to the rules above, on pretend
money only (`src/slow.js` and `src/coins.js`).

**The slower rule** (since 22 December) looks at Bitcoin once a day, after the daily close at
07:00 WIB:

- **In or out**: above the average of the last 100 daily closes it holds Bitcoin, under it only rupiah.
- **How much**: 30% divided by how far the price swings in a year (measured over the last 30 days),
  at most the whole pot. A price that swings 60% a year fills half the pot.
- **Small changes are skipped**: less than a fifth of the pot is not worth its costs. Going out is
  always done.
- **The stop line** (since 23 December): when its pot is 40% under its top, or has made no new top
  for three years, the rule no longer works. It then sells everything and does not start again by
  itself.

**The same rules without the trailing stop** (since 23 December) buy like the rules that trade: the
same three checks at the same 4-hour close, and the same wait after a sale. They sell when momentum
or the uptrend is lost, or at the sender's own 8% stop, and not when the price falls back 4 ATRs.

**The three busiest coins** (since 23 December) is not about Bitcoin alone:

- **The list**: on the first of each month the three coins with the most trade of the last 90 days, out
  of 15 that Indodax sells for rupiah. Bitcoin and Ether have always been on it.
- **In**: on the day a coin of the list closes above its highest close of the last 40 days, and only
  while Bitcoin is above the average of its last 100 daily closes.
- **Out**: at a stop 2.5 average daily ranges (ATR, 14 days) under the price paid, at a goal six times
  that far above it, or after 40 days. The price is looked at every 5 minutes.
- **How much**: so much that the stop costs 3% of the pot, and at most a third of the pot in one coin.

Four pots of Rp1.000.000 pay the same costs (0.3111% on a buy and 0.5211% on a sale: Indodax's fee
and tax, and a price 0.1% worse; 0.2% worse for a coin other than Bitcoin). Three follow these rules.
The fourth follows the rules that trade, the way the sender does: it buys and sells with the practice
account's Bitcoin and has the sender's own 8% stop. The phone page, its copy and `/v1/indodax/view`
show all four. Their records are separate (storage keys `slow` and `coins`) and the practice account
is only read, so they never become a signal for the sender, an order or a Telegram message.

The same comparison on past prices up to 22 December 2026 (signals from Binance's candles, bought
and sold at Indodax's rupiah prices, the whole pot in each trade, the same costs), as the yearly
result and the worst drop from a peak:

| Since | Slower rule | The rules that trade | Without the trailing stop | Just holding |
|---|---|---|---|---|
| July 2018 | +34.0%, -21.0% | +43.0%, -38.7% | +59.6%, -32.5% | +30.1%, -73.8% |
| January 2023 | +28.8%, -19.8% | +28.3%, -24.8% | +41.3%, -24.2% | +34.2%, -61.2% |
| January 2025 | +1.1%, -18.4% | -1.4%, -23.1% | +3.0%, -20.2% | -26.6%, -61.2% |

- **Leaving the trailing stop out** also earned more in 19 of 20 checks on other coins and in all 15
  settings around it. It is not the safer rule: from March 2012 to June 2018 it fell 70.5% from its
  top (56.0% with the stop), and its worst two years lost 58% (33% with it).
- **The stop line** was never touched since 2012: at worst the slower rule was 31% under its top, and
  it waited at most 23 months for a new one. In 11 long dead stretches of other markets (Japan 1990
  to 2012, American shares 2000 to 2013, oil and others) it ended the rule with 60 to 121% of the pot
  left. In about one of five shuffled five-year futures it ended a rule that still worked.

**The three coins on past prices** (1 July 2018 to 22 December 2026, the coins' prices in USDT times
the rupiah for one USDT, the same costs; the other pots above are at Indodax's own Bitcoin prices, where
they do a little better than at these):

| Since | The three busiest coins | The slower rule at the same prices |
|---|---|---|
| July 2018 | +40.0%, -21.8% | +28.4%, -24.3% |
| January 2023 | +30.5%, -21.8% | +23.4%, -23.7% |

- 107 trades, about 13 a year, 59 of 100 won. 2018 (-3.1%) and 2022 (-14.8%) were the losing years.
- **No hindsight in the list**: it was made from 277 coins, 66 of them gone since, with what was known
  in that month.
- **Looked for in 448 nearby settings**: 423 made money in both halves of the past. Of the 20 best of
  2018 to 2022, 17 also made more for each point of their worst drop than the slower rule after 2022.
- **At six hours of the day**, written a second time from scratch: 34 to 42% a year, worst drops of 21
  to 24%. With every price 1% worse: 31% a year, worst drop 29%.
- **Bitcoin alone from 2012 to June 2018**, years no setting was chosen on, with up to the whole pot in
  it: 91 to 114% a year at the six hours with worst drops of 21 to 29% (the slower rule 89 to 112%, 23
  to 32%), and 56 to 62 of 100 trades won.
- **Buying the same coins on random days** with the same stop, goal and size did as well in none of 300
  tries (22% a year in the middle). Lists of 10 and 20 coins did worse, and so did one without Bitcoin.
- `src/coins.js` run over those years placed the orders of the test: 210 of 214 the same, the other four
  a few days apart after a day in May 2019 that Binance was closed for some hours.

All four were chosen with these prices in view, so this is a result on past prices, not a promise.
The pots measure it on days nobody has seen yet, and that takes months, not weeks.

**Known signals do not win almost every trade.** The same day 30 of them (moving averages, MACD,
RSI, Bollinger, Supertrend, Ichimoku, Turtle and others, textbook settings) were run on daily and
4-hour candles through the same prices and costs. Of the 60, 30 ended above zero since July 2018 and
18 beat just holding. The five best of 2018 to 2022 made 57% a year in those years and 29% a year
after them. A rule that does win almost every trade is easy to make: buying more on the way down and
selling all of it at +1.5% won 585 of 586 rounds, made 4.4% a year and was down 69% on the way.

## The heads-up: before a buy or a sale

The rules judge a coin once per candle, on the candle's closing price. So while a candle is still
forming, each check can be turned into a price: "this check passes if the candle closes above X".
`src/headsup.js` does that arithmetic, and the bot tells you how near the next buy or sale is.

| Level | A buy (nothing held) | A sale (a coin is held) |
|---|---|---|
| 🟢 / 🔴 likely | at the price now all 3 checks would pass at the close | at the price now momentum or the uptrend would be lost at the close |
| 🟡 / 🟠 near | the close it needs is less than one usual candle move away | the selling close, or the stop, is less than one usual candle move away |
| ⚪ far | further than that | further than that |
| ⏳ wait | still leaving the coin alone after a sale | |

"One usual candle move" is the ATR, the average size of a candle lately.

- **Where you see it.** `/headsup` (or ask "when will you buy?"), under each coin in `/signals`,
  in the Indodax report and `/analysis`, on the phone page, and in the desktop app (Overview, the
  strategist, the desk lead and the live feed).
- **What the bot sends by itself.** In the last hour before a candle closes (4h candles close at
  03:00, 07:00, 11:00, 15:00, 19:00 and 23:00 WIB): one message when a buy or a sale looks likely
  at the price then, and one more at the close if it did not happen after all. At any hour: one
  message when the price comes within one usual move of the stop (in real mode also within 2% of
  the sender's own stop). Each sign is sent once, not at every 5-minute check.
- **The earliest time.** For a buy that is not likely yet, the bot replays the rules on a set of
  plain moves from the price now for the next 60 candles, and names the first candle at which
  all 3 checks would pass. The moves: ten steady ones (flat, easing, and climbing up to one usual
  move per candle), and climbs with pullbacks (one candle up and one half back, or two up and one
  most of the way back; no candle larger than two usual moves). The pullbacks matter: a straight
  climb from a weak market pushes RSI over 70, so the rules never buy on it, while a real climb
  breathes and keeps RSI in its band. The estimate is a lower bound to plan around, and it says
  which move and which price it needs. It is not a forecast: the bot does not know where the
  price goes.
- **It never orders.** The heads-up is read-only. Buys and sales are still made at the close by
  the three checks, and by the stops. In real mode a buy sign is sent only when the sender would
  really buy (not paused, safety stop off, fewer coins held than the most allowed); too little
  free rupiah is said in the sign. The prices in it are the world price turned into rupiah, so
  they differ a little from Indodax's own.
- `test/headsup.test.js` checks every level against the rules' own decision, candle by candle.

## The desk: a second opinion (Bull, Bear, Risk)

Borrowed from [TradingAgents](https://github.com/TauricResearch/TradingAgents), the most-starred
LLM trading project: before every buy the rules want, three voices look at the same numbers and
argue it out in one call to Workers AI (Llama 3.3 70B; if Cloudflare refuses a model for the account it falls back to Llama 3.1 8B, then Gemma 3 12B - free plan):

- **Bull**: the best honest case for buying now;
- **Bear**: the best honest case against;
- **Risk**: what could go wrong, and whether the stop distance is sensible;

then one verdict, "take it" or "pass on it", with how sure they are (1 to 5). It shows under every
Bought message and every offer.

**The desk never decides.** The 3 checks buy, size and sell exactly as before; with the desk off,
slow or down, the bot trades the same, to the cent (there is a test for that). The desk only sees
numbers, never the coin's name or the date, so the model cannot "remember" how that day went.
`/desk` shows its record: how the trades it said "take it" to did against the ones it said "pass
on it" to. `/desk off` stops asking it.

Whether it helps is measured, not assumed: `tools/desk_eval.mjs` replays the rules over past
prices and asks the same model about a spread-out sample of the buys. The GitHub check
"TradeBot desk check" runs it whenever the desk changes, and the result is in its summary (it needs
the Cloudflare API token to have the **Workers AI: Read** permission; without it the check says so
and skips). `GET /v1/desk` asks the live desk one sample question, to show it answers. Only if
"take it" beats "pass on it" clearly, over many trades, would it be worth letting the desk veto.

## Merged from the old signals bot

`juw12/signals` (RSI + MACD alerts on XRP, DOGE and AVAX, run on the PC) is folded in here. Both
rule sets were replayed on the same 3 years of Binance 4h candles (Nov 2023 to Nov 2026, fees and
slippage included, 1% risk per trade):

| coin | TradeBot's rules | signals' rules | just holding |
|---|---|---|---|
| BTC | +14.8% (worst drop 5.5%) | +5.4% | +64% |
| ETH | +8.4% | -0.4% | -13% |
| SOL | +16.4% | +2.8% | +9% |
| XRP | +6.6% | -6.2% | +66% |
| DOGE | +14.7% | -3.8% | -32% |
| AVAX | -13.2% | -0.4% | -80% |

TradeBot's rules did better on 5 of 6 coins, so they stay. The coins signals called "robust" (XRP,
DOGE) lost money on its own rules over 3 years. XRP and DOGE work with these rules and can be
added any time with `/watch XRP` and `/watch DOGE`; AVAX lost money either way. In the most recent
18 months every rule set was roughly flat while holding fell 25 to 72%: the rules mostly protect,
they have not shown an edge.

## The freqtrade twin

`freqtrade/` runs the same rules on [freqtrade](https://github.com/freqtrade/freqtrade), the most
used open-source crypto bot, in dry run. It runs natively on Windows too (no Docker needed): `freqtrade/run-windows.ps1`. See
`freqtrade/README.md`. The GitHub check "TradeBot twin" backtests it with freqtrade's own engine.

The twin's Telegram bot can be answered from this Worker: `POST /v1/twin/setup` connects the
second bot, and `freqtrade/twin_report.py` on the PC then sends the twin's numbers here once a
minute (off until `TWIN_REPORT_KEY` is in the twin's `.env`). The bot shows `/status`, `/profit`
and `/trades` to TradeBot's owner, says when the PC has gone quiet, and tells each buy and sell.
It only shows: nothing is sent back to the PC. On an office network that blocks Telegram, check
that sending the numbers out this way is allowed before switching reports on.

## MetaTrader 5 (demo account only)

`mt5/bridge.py` copies the practice account's open coins into a MetaTrader 5 **demo** account. The
Worker cannot do that itself: MetaTrader 5 only takes orders from a program on the same Windows PC
as its terminal. So the bridge runs on that PC, asks this Worker once a minute which coins are
held (`GET /v1/mt5/signals`), buys the broker's smallest lot of each on its crypto symbols (BTCUSD
and so on), closes the ones the practice account has sold, and posts the demo account's numbers
back (`POST /v1/mt5/report`) for `/mt5` in Telegram.

- **Practice money only.** A real or contest account gets no order; that is checked again before
  every single order.
- **Crypto symbols, not forex pairs.** The rules run on BTC, ETH and SOL prices. EURUSD or gold
  would need their own prices and rules, which are not built.
- **Off until switched on.** `POST /v1/mt5/setup` (setup code) gives the bridge key once; the
  bridge does nothing until that key is in `mt5/.env` on the PC.
- **Not tried on a real terminal yet.** Its 42 tests run against a pretend MetaTrader 5.

Setup, settings and limits: `mt5/README.md`.

## Indodax (rupiah, through a sender on your PC, practice first)

`indodax/bridge.py` holds a small copy of the practice account's open coins on
[Indodax](https://indodax.com)'s rupiah markets. The Worker cannot do that itself: Indodax answers
Cloudflare's servers with HTTP 403. So the sender runs on a PC, asks this Worker once a minute
which coins are held (`GET /v1/indodax/signals`), buys a fixed rupiah amount of each (Rp50.000 by
default, at most 2 open), sells the ones the practice account has sold or that fell to its own 8%
stop, and posts the copies back (`POST /v1/indodax/report`) for `/indodax` in Telegram.

- **Practice is the default.** Pretend money at Indodax's real prices and fee. No order is sent and
  no Indodax key is needed.
- **Real money is switched on only on the PC**, by you: your own API key (view and trade, withdraw
  off), `INDODAX_MODE=real` and a confirm sentence, all three in the sender's `.env`. Nothing in
  Telegram or on this Worker can switch it on, and the Worker never holds an Indodax key.
- **The key is checked first.** A real buy also waits until `run-windows.ps1 -Check` has passed on
  that PC with the key that is set. Until then real mode buys nothing and `/indodax` says so.
- **Telegram can pause it.** `/indodax pause` stops new buys, in practice and with real money;
  `/indodax resume` allows them again. Selling and the stop are never paused. A misspelled pause
  or resume is only offered, never run.
- **Never called practice by mistake.** A report that does not say "practice" is shown as real
  money, and you get one warning message when the sender turns to real money.
- **The stop only works while the PC is on.** Indodax holds no stop order for these copies. With
  real money in play (real mode, or a real copy open), you get one Telegram message when the
  sender has been silent for about 10 to 15 minutes, and one more when it is back. In practice
  mode `/indodax` shows how old the numbers are and nothing is sent.
- **Off until switched on.** `POST /v1/indodax/setup` (setup code) gives the sender's key once; the
  sender does nothing until that key is in `indodax/.env` on the PC.
- **A call that fails is tried again (0.17.5).** When the sender cannot reach this Worker, it
  tries twice more in the same minute, the second time through the PC's other proxy when it has
  two. Before, that minute was lost. An order the office proxy refused before it left the PC
  (407) no longer drops the buy and sets the safety stop: it goes out the next minute, under the
  same name. An order whose answer was lost is still never sent a second time.
- **The sender runs without its window (0.18.0).** The button "Run without this window" (or
  `TradeBot.exe --background on`) hands the sender to Windows: it starts at sign-in, is started
  again within 5 minutes if it ends, and shows nothing on the screen. Closing the window then
  stops nothing. Only one sender can run on a PC. The PC must still be on, awake and signed in.
  0.18.1: Stop the sender now really stops that sender (in 0.18.0 Windows ended only the app's
  starter and the sender went on).
- **The phone page is an app, paired by QR code (0.19.0).** The **Phone** button in the TradeBot
  window shows the private link as a QR code. Scan it with the phone's camera: the phone need not
  be on the PC's Wi-Fi (mobile data works too), because the page is served by this Worker. On an
  iPhone, Share and then Add to Home Screen makes it an app with its own icon and no browser bar.
  It is the same read-only page as `/phone`: it shows, it cannot buy, sell or pause. There is one
  link at a time: a new code switches off the old link, the `/phone` link and an icon made from
  it, and Telegram says so once. The PC keeps the link in `indodax/desk_phone.json` (private, not
  in git, never in the log). The QR code is drawn by `indodax/qr.py` (standard library; checked
  square by square against two other QR encoders and read back by a QR reader).
- **A phone whose network blocks this address (0.19.1).** Some mobile and office networks put
  their own page in place of `*.workers.dev`. The iPhone then refuses to open the link and says the
  website uses HSTS (or "not private"): the page and its certificate are fine, the network is in
  the way, and no header here can change that. For those phones the PC fetches the same page with
  the sender's key (`GET /v1/indodax/phone-copy`) and writes it to a file:
  `TradeBot.exe --phone-file <path>` (no window, no order, the sender is not touched). Anything
  that can carry a file to the phone then shows it; on the owner's PC Cairn's dashboards do, through
  GitHub (`cairn dashboards add tradebot <path> --title TradeBot --build "TradeBot.exe --phone-file
  <path>"`). The copy cannot reload itself, so it says when it was made, counts its own age, and
  warns in red once no newer copy has arrived for 20 minutes. It has no link in it and no key.
- **A PC that sleeps is not a message every time (0.20.1).** A sleeping PC wakes for a minute
  now and then, and each time TradeBot said "I have not heard from the sender" and then "the
  sender is back": 36 pairs on 28 November 2026. Now, with no real copy open, a silence is told
  at most once a day, and not at all while buying is paused (nothing is held and nothing is
  bought, so nothing waits on the sender). With a real copy open every silence is still told:
  the sender's stop only works while it runs.
- **Paused with nothing held is quiet (0.20.2).** While buying is paused and no copy is open, the
  rounds send nothing in real mode: no daily report, no sign, no "I cannot read prices". Commands
  still answer, and `/indodax resume` brings the messages back.
- **A sale is written down before it is sent (0.20.3).** A buy always was. A cycle cut off by its
  deadline, a crash or a power cut right after a sale had left the PC knew nothing of that sale. If
  Indodax then turned the next try away for being busy or for the clock, the sale got a new name and
  could be made a second time, from the owner's own coins on the same account. Now the next cycle
  first asks Indodax what became of the order, and such an answer no longer gives a new name. Found
  in a rehearsal against a pretend Indodax with random faults (24,000 cycles), before it happened.
- **Pause buying from that copy (0.19.2).** With `--phone-buttons` the PC adds two buttons to the
  copy: **Pause buying** and **Allow buying again** (asked twice). The copy cannot reach the PC, so
  the page around it (Cairn's Dashboards page) sends the button's name through the private relay
  repo, and Cairn starts `TradeBot.exe --phone-action <name>` on the PC. That entry knows two
  names, `pause` and `resume`, and calls `POST /v1/indodax/pause` with the sender's key: the same
  switch as the window's buttons and `/indodax pause`, so Telegram says it too. Any other name is
  refused and changes nothing; every request is written to `indodax/phone_actions.log`. Nothing
  can be bought or sold from the phone. The Worker's page and its rules are unchanged: the
  buttons are added on the PC, because only the PC's carrier can bring a press back.
- **Not tried on a real Indodax account yet.** Its 100 tests run against a pretend exchange. Only
  the public prices were read from the real Indodax.

- **In real mode Telegram is about Indodax only.** The practice account's own messages are not
  sent; the 07:00 WIB message is the full Indodax report (free rupiah, holdings, market, what is
  needed before a buy or a sale, history, result). An offer to buy is written for the real buy
  (the sender's fixed size, Indodax's price), and so is its approval.
- **In real mode every command answers about the real account.** `/status` is the real account in
  short (free rupiah, coins, result, what happens next); `/help` and the command menu list only
  what is about real money; `/signals`, `/history` and `/backtest` answer as `/analysis`,
  `/trades` and `/learn`. `/headsup` says how near a buy or a sale is at Indodax, with the
  sender's own stop. `/buy`, `/risk` and `/reset` are refused and change nothing: a coin is
  bought only when all 3 checks pass, at the size set on the PC. `/pause` and `/resume` are the
  same switch as the app's button. `/sell BTC` sells a coin that is held at Indodax (the sender
  does it within about a minute). The practice account still decides each buy and sale behind
  this; it is just never shown. The twin's bot answers that it is retired and points here.
- **A plan for a small account.** With real money and the free rupiah reported, the report carries
  a plan block (`/plan` shows it alone): money put in, worth now, the stage (protect the money
  first; a bigger buy only after the account earned 10%, two at once after 30%; never raised by
  itself), and what a test of the same rules gave on past prices. That test
  (`tools/plan_backtest.py`: BTC, March 2020 to November 2026, 147 trades, Rp20.000 per buy,
  Indodax prices, about 0.9% costs per trade) won 33 trades in 100 and made about Rp8.200 a year,
  with a worst year of -Rp6.700. Over 12 months the middle result was +Rp6.500 and 1 start in 10
  lost Rp2.300 or more. A past result is not a promise.
- **Why BTC only.** `tools/coin_study.py` runs the same rules on ten coins at Indodax's prices
  (18 November 2026). In the last three years 6 of the 10 lost money (ETH -Rp900 a year, BNB
  -Rp2.100, LINK -Rp9.800, AVAX -Rp11.800). The coin that was best before November 2023 (ETH)
  lost money after it, and the worst before (DOGE) was the best after: the past winner does not
  name the next one. With BTC, ETH and SOL sharing the one slot since 2021 the test made more
  (Rp5.200 to Rp7.300 a year against Rp2.600 for BTC alone), but that figure moves by Rp2.000 a
  year with nothing more than which coin is bought when two signal on the same candle, and most
  of it came from SOL in 2023. In every order the deepest dip was deeper (-Rp11.500 to -Rp14.100
  against -Rp10.700), and with BTC first 2025 and 2026 lost more (-Rp3.400 and -Rp6.600 against
  -Rp700 and -Rp2.400). All ten coins in the one slot gave between -Rp4.300 and +Rp1.900 a year
  with a dip of Rp39.100 to Rp67.300. BTC also has the smallest gap between buy and sell price.
  So it trades BTC only; SOL is the one to watch (4.9 years of prices, up in 3 of 5 years). A
  past result is not a promise.
- **It studies its own rules, and changes nothing by itself.** Every four hours and after each
  buy or sale the sender runs `indodax/learn.py`: it replays the rules that trade on every
  4-hour candle since March 2020, replays 81 nearby versions, and for each half year picks the
  best version of the three years before and judges it on that half year only (prices it has
  not seen). It also measures what a real buy and sale cost against Indodax's price in that
  minute; from five real trades on the replay uses the measured cost instead of the assumed
  0.9%. The verdict is keep, watch (another version did better lately and is followed on
  paper) or review (that version stayed ahead for 90 days and 8 trades, and picking by the past
  also won on the unseen half years). Each study also gives one score from 0 to 10 for how far
  the rules are proven (unseen prices 3, steady years 2, dips 2, real money 3; not a win rate and
  not a forecast) and keeps one point a day as a curve; the scale is frozen in code, so the score
  moves only when something measured moves. `/learn` shows the score, its parts and the curve
  first, the full report carries four lines of it, and a review is told once. The study only reads prices: it cannot order, and the rules
  and the size of a buy are changed by hand only (`skills/tradebot-learn/SKILL.md` says how).
  Winning almost every trade is not the goal and is not promised: rules that almost never lose
  do it by keeping losing trades open until one ends the account.
- **One window on the PC.** `indodax/desk.py` runs the sender hidden and shows the same report;
  its Study tab shows the score, its curve and what is still being collected
  (`indodax/test_desk.py` tests the parts without a window). Its Agents tab shows the bot as
  six rule-based roles (research analyst, market analyst, strategist, risk manager, execution
  trader, desk lead) with a live feed, a chart of Indodax's price that can be zoomed and slid
  (candles, EMA 30/80/200, SMA 200, RSI, entry, stop and the 1:3 mark, every buy and sale),
  the trades with their results and a top-down reading of the day, 4-hour, 1-hour and
  15-minute charts (`indodax/agents.py`, tested by `indodax/test_agents.py`). No AI and no
  order code in it. Selling at 1:3 and the top-down filter were tested and are followed on
  paper by the study; the rules that trade were not changed. Since 0.15.0 it also shows four
  things borrowed from [TradingAgents](https://github.com/TauricResearch/TradingAgents) and
  [Vibe-Trading](https://github.com/HKUDS/Vibe-Trading), as measured numbers and not as an AI's
  opinion: the market's mood, a bull-against-bear count with a five-step rating, three views of
  the risk, and buy-and-hold as a yardstick (`indodax/README.md` has the numbers). They are
  shown only and never order. Since 0.16.0 the Overview, the strategist, the desk lead and the
  live feed also show the server's heads-up for each coin (how near a buy or a sale is, with a
  green, red, amber or grey dot). Since 0.17.0 the desk also keeps a decision log
  (`indodax/decisions.py`): every call the desk lead makes, with the price at that moment, is
  marked later against what the price did 1, 4 and 24 hours after — right, wrong or flat — and
  the list sits under the desk lead (`indodax/test_decisions.py` tests it). Shown only: it
  writes nothing into the rules and places no order. The plain-words guide is
  `indodax/GUIDE.md`. It is also built as one Windows app,
  `TradeBot.exe`, that needs no Python: release `tradebot-desk` of this repository
  (`.github/workflows/trade-bot-desk.yml`).

Setup, settings, limits and the real-money section: `indodax/README.md`.

## Where the prices come from

Finished candles from public market-data addresses, no account or key needed: Gate first, then
Kraken, MEXC, OKX and Binance's data mirror. The first one that answers is used, and the one that
answered last is asked first next time. Checked from Cloudflare on 2026-11-13: Gate, Kraken and
MEXC answered, OKX sometimes said "too many requests", and Binance refused Cloudflare (403).
`/v1/probe` shows what answers right now. Prices older than two candles are refused, so the agent
never trades on stale numbers.

## For developers

    cd apps/tradebot
    node --test test/*.test.js     # no network, no installs: a pretend Telegram, prices and clock
    node tools/transcript.js --out chat.md   # four scripted days of chat, as the owner sees it
    cd mt5 && python -m unittest   # the MetaTrader 5 bridge against a pretend terminal
    cd ../indodax && python -m unittest   # the Indodax sender against a pretend exchange

`tools/transcript.js` drives the real Worker through a fixed script (setup, trades, typos, an
outage, a reset) with scripted prices, and writes every message as Markdown.
`test/transcript.test.js` checks that chat on every run: every command gets an answer, the
HTML is valid and short enough for Telegram, no raw error, exchange pair name or cut-off text
appears, every trade message says "practice", and no secret is printed.

| Address | What it answers |
|---|---|
| `GET /v1/status` | alive, which build, whether a bot is connected and the agent is running. Its `indodax` block shows the sender's state as yes/no and counts only (mode, paused, keys set, key checked, safety stop, open copies, real copies): no amounts, coins or results. Its `slow` block says whether the two rules on practice money run: since when, the last close each read, holding or not, how many trades, and when the slower one crossed its stop line (`endedAt`). Its `coins` block says the same about the rule with three coins, with how many it holds |
| `GET /v1/probe` | whether the Worker can read live prices from each source |
| `POST /v1/setup` | owner only (setup code): connect a bot token, set the webhook, make a pairing link |
| `POST /v1/telegram` | Telegram's webhook, checked with the secret Telegram sends back |
| `GET /v1/venues` | which Indonesian exchanges answer from Cloudflare (public prices, no keys) |
| `POST /v1/twin/setup` | owner only (setup code): connect the twin's bot, get the report key once |
| `POST /v1/twin/report` | the PC's reporter (report key): what the twin is doing right now |
| `POST /v1/twin/telegram` | Telegram's webhook for the twin's bot |
| `POST /v1/mt5/setup` | owner only (setup code): get the MetaTrader 5 bridge key once (`{"newKey": true}` replaces it) |
| `GET /v1/mt5/signals` | the PC's bridge (bridge key): which coins the practice account holds, with their stops |
| `POST /v1/mt5/report` | the PC's bridge (bridge key): what the demo account looks like right now |
| `POST /v1/indodax/setup` | owner only (setup code): get the Indodax sender's key once (`{"newKey": true}` replaces it) |
| `GET /v1/indodax/signals` | the PC's sender (its key): which coins the practice account holds |
| `POST /v1/indodax/report` | the PC's sender (its key): its copies at Indodax, practice or real |
| `GET /v1/indodax/view` | the desk window on the PC (the sender's key): the full Indodax report as data |
| `POST /v1/indodax/pause` | the desk window on the PC (the sender's key): `{"paused": true}` stops new buys, `false` allows them |
| `GET /v1/indodax/phone?k=` | the phone page (the private link from `/phone` in Telegram or the Phone button's QR code): the full report, read-only |
| `POST /v1/indodax/phone-link` | the desk window on the PC (the sender's key): `{"check": "<key>"}` says whether that phone link still works and changes nothing; `{"fresh": true}` makes a new link and switches the old one off |
| `GET /v1/indodax/phone-icon.png` | the phone page's icon for the home screen (public, a picture only) |
| `GET /v1/indodax/phone-copy` | the PC (the sender's key): the phone page as `{"page": "<html>"}`, marked as a copy with its time, for `TradeBot.exe --phone-file`. Changes nothing and makes no link |

One Durable Object holds the settings and the practice account; its alarm is the agent's clock.
The bot token lives only inside that Durable Object, never in this repository or in logs.
Pushing to `main` runs `.github/workflows/trade-bot-worker.yml`: tests (the Worker's, the
MetaTrader 5 bridge's and the Indodax sender's), bundle, deploy, then a check that the new build answers and can read
prices.

| File | What it holds |
|---|---|
| `src/strategy.js` | the rules |
| `src/slow.js` | two of the other rules on practice money: the slower daily one with its stop line, the one without the trailing stop, and the pots and costs they share with the rules that trade |
| `src/coins.js` | the third of them: the three busiest coins, its list, its pot and its three ways out |
| `src/paper.js` | the practice account (fees, slippage) |
| `src/backtest.js` | the rules replayed on past candles |
| `src/market.js` | live candles from Gate, Kraken, MEXC, OKX, Binance |
| `src/agent.js` | the 5-minute round, stops, limits, approvals |
| `src/bot.js`, `src/render.js` | commands, typo handling and message text |
| `src/index.js` | the Worker, the Durable Object, setup and pairing |
| `src/twin.js` | the twin's bot: tidy a report, spot new trades, write the messages |
| `src/mt5.js` | the MetaTrader 5 side: what the bridge should hold, tidy its report, write the messages |
| `mt5/bridge.py` | the PC program that copies to a MetaTrader 5 demo account (`mt5/test_bridge.py` tests it) |
| `src/indodax.js` | the Indodax side: tidy the sender's report, spot new copies, write the messages |
| `indodax/bridge.py` | the PC program that copies to Indodax in rupiah, practice by default (`indodax/test_bridge.py` tests it) |
| `src/live.js` | real money: the limits, the gap rules, rehearsal and the real copies |
| `src/luno.js`, `src/exchange.js` | the two exchanges real orders can go to: Luno (rupiah) and Tokocrypto (USDT) |
| `src/venues.js` | which Indonesian exchanges answer from Cloudflare |
| `tools/transcript.js` | the scripted chat used to review and test the wording |

## Real money (Luno in rupiah, off by default)

The bot can copy its practice buys and sells to a real [Luno](https://www.luno.com) account
(licensed in Indonesia, rupiah markets, answers Cloudflare's servers). You pay and are paid in
rupiah; there is no USDT step. It is built so that a mistake costs little:

| Limit | Value |
|---|---|
| Size of each real buy | fixed, 10 USDT worth of rupiah by default (about Rp165.000); `/live size 150rb`, from 5 to 50 USDT worth |
| Most it may hold at once | 3 buys |
| Daily stop | after real losses of one buy size in a day, no more real buys that day |
| Gap rule (buying) | a coin is copied only while its buying and selling price on the exchange are under 0.5% apart for that order size, and the book has enough offers |
| Gap rule (selling) | a real coin is not sold into a book that is thin or more than 2% apart: it is kept, you get a 🚨 message, and the sale is tried again at the next practice sell of that coin |
| Any order error | real copying stops at once (back to rehearsal) and you get a 🚨 message |

**On Luno that means bitcoin only.** Measured 16 Nov 2026:

| Exchange | Answers Cloudflare | BTC gap | ETH gap | SOL gap | BTC traded in 24 h |
|---|---|---|---|---|---|
| Indodax | no (HTTP 403) | 0.105% | 0.159% | 0.165% | Rp35.3 billion |
| Luno | yes | 0.080% | 52% | 74% | Rp12.5 million |
| Upbit Indonesia | yes | 1.02% | 1.47% | 1.79% | Rp0.65 million |

ETH and SOL are not blocked by name. The gap rule refuses them while their books look like that,
and would let them through if Luno's books ever tighten. `GET /v1/live` shows what it would do now.

**What a trade costs on Luno.** Fee 0.2122% on a buy and 0.3722% on a sell (Luno's fee page, read
by web search and not checked against a real fill), plus the 0.08% gap: about 0.66% for one buy and
sell of bitcoin. A trade has to gain more than that before it earns anything.

**Not tried on the real exchange yet.** Reading prices and order books is checked against the real
Luno. Placing an order, reading the fill and reading the balance follow Luno's documentation and
pass against a pretend Luno in the tests; they need a funded account before they can be proven.

Three switches must all be on before a single real order is sent:

1. **Keys.** Make a Luno API key that can **trade only** (no withdrawals), then store it:
   `npx wrangler secret put LUNO_API_KEY_ID` and `npx wrangler secret put LUNO_API_SECRET`.
   A Worker has no fixed IP address, so the key cannot be locked to one; trade-only is the guard.
2. **Arm.** Set `LIVE_TRADING = "enabled"` in `wrangler.toml` (it ships as `"off"`) and deploy.
3. **Chat.** Send `/live on confirm` in Telegram.

| Command | What it does |
|---|---|
| `/live` | Mode, limits, what is missing, the real copies held |
| `/live shadow` | Rehearsal: shows what it would buy for real at Luno's own prices and fees, sends nothing (works without keys) |
| `/live on confirm` | Start copying for real (only when keys and the arm switch are set) |
| `/live off` | No new real buys. Real coins already bought are still sold by the rules |
| `/live size 150rb` | Rupiah per real buy (or `/live size 10` for USDT worth), 5 to 50 USDT worth |

`/reset` is refused while real coins are held, so the bot never forgets something it owns.
`GET /v1/live` shows the exchange, the mode, the switches and, per coin, the gap and whether a
copy would be taken or refused (never balances, and no key is used).

**Other exchanges.** `EXCHANGE` in `wrangler.toml` picks the exchange: `"luno"` (the default) or
`"tokocrypto"` (USDT markets, secrets `TOKO_API_KEY` and `TOKO_API_SECRET`). Tokocrypto answers
HTTP 403 to Cloudflare's servers (checked 13 Nov 2026, the same as Binance), so its orders cannot
leave the Worker; that is why it is not the default. Indodax has the busiest rupiah books but also
refuses Cloudflare, so it would need a sender outside Cloudflare. Measured 16 Nov 2026 with public
price requests only: Indodax answered a plainly named client from an Indonesian PC (HTTP 200) and
refused Cloudflare's servers and any client whose name contains "bot" (HTTP 403). It has a phone
app in Indonesia and a documented trade API, so it is the next exchange to add, with a sender on
a PC like the MetaTrader 5 bridge; that is not built. (The owner could not find Luno's app in the
Indonesian app store; not checked here.) Upbit Indonesia answers but its
gaps cost 1 to 1.8% a trade. `GET /v1/venues` asks these exchanges (and Reku, prices only) from
inside the Worker and shows which ones answer; no keys are sent and nothing is bought. Pintu,
GoTrade, Stockbit and Pluang have no order API for ordinary customers, so no bot can trade through
them.

Honest warning: the rules have no proven edge. The backtest beat holding on past prices, which says
little about the next month, and no set of rules wins every trade. Run `/live shadow` for a few
weeks and compare with the practice account before `/live on`.
