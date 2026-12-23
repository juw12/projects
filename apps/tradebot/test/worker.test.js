import assert from "node:assert/strict";
import { test } from "node:test";

import { TICK_MS } from "../src/agent.js";
import { nearest } from "../src/bot.js";
import { createWorker } from "../src/index.js";
import { TIMEFRAMES } from "../src/market.js";
import { sha256Hex } from "../src/util.js";
import { FakeNamespace, binanceRows, fakeFetch, fakeLuno, makeCandles, makeClock, reply } from "./fakes.js";

const TOKEN = "123456789:AAfake_token_for_tests_only_0123456789";
const TWIN_TOKEN = "555000111:AAtwin_token_for_tests_only_0123456789"; // the twin's own bot
const SETUP_CODE = "open-sesame";
const HOST = "https://trade-bot.test";
const OWNER = 111;
const STRANGER = 222;

// The whole Worker with a pretend Telegram, pretend price sources and a clock moved by hand.
// routes: extra pretend addresses for one test, asked before the usual ones.
async function harness({ routes = [] } = {}) {
  const now = makeClock();
  const scene = { BTCUSDT: { trend: "up" }, ETHUSDT: { trend: "down" }, SOLUSDT: { trend: "down" } };
  const sent = []; // every Bot API call: { method, ...params }
  const twinSent = []; // the same, for the twin's bot
  const fetch = fakeFetch([
    ...routes,
    [
      `https://api.telegram.org/bot${TWIN_TOKEN}/`,
      (url, init) => {
        const method = url.split("/").pop();
        twinSent.push({ method, ...JSON.parse(init.body) });
        if (method === "getMe") return reply({ ok: true, result: { id: 888, username: "juwen_twin_bot", first_name: "TradeBot Twin" } });
        return reply({ ok: true, result: method === "sendMessage" ? { message_id: twinSent.length } : true });
      },
    ],
    [
      `https://api.telegram.org/bot${TOKEN}/`,
      (url, init) => {
        const method = url.split("/").pop();
        sent.push({ method, ...JSON.parse(init.body) });
        if (method === "getMe") return reply({ ok: true, result: { id: 999, username: "juwen_trade_bot", first_name: "TradeBot" } });
        return reply({ ok: true, result: method === "sendMessage" ? { message_id: sent.length } : true });
      },
    ],
    ["https://api.telegram.org/", () => reply({ ok: false, error_code: 401, description: "Unauthorized" }, { status: 401 })],
    [
      "https://data-api.binance.vision/",
      (url) => {
        const query = new URL(url).searchParams;
        const market = scene[query.get("symbol")];
        if (!market) return reply({ code: -1121, msg: "Invalid symbol." }, { status: 400 });
        const candles = makeCandles({ now: now(), timeframeMs: TIMEFRAMES[query.get("interval")].ms, count: Number(query.get("limit")), ...market });
        return reply(binanceRows(candles));
      },
    ],
    ["https://www.okx.com/", () => reply({ code: "51001", msg: "Instrument ID does not exist", data: [] })],
    ["https://www.cloudflare.com/cdn-cgi/trace", () => new Response("fl=1\nloc=SG\ncolo=SIN\n")],
  ]);
  const { worker, Trader } = createWorker({ fetch, now });
  const env = { BUILD: "test", SETUP_CODE_SHA256: `${"0".repeat(64)},${await sha256Hex(SETUP_CODE)}` };
  env.TRADER = new FakeNamespace(Trader, env, now);
  const storage = () => env.TRADER.object("main").storage;

  const call = async (method, path, { headers = {}, body } = {}) => {
    const response = await worker.fetch(new Request(HOST + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  // A page a browser opens (the phone page): the status and the HTML as text.
  const page = async (path) => {
    const response = await worker.fetch(new Request(HOST + path), env);
    return { status: response.status, text: await response.text() };
  };
  let updateId = 1000;
  const webhook = async (update, secret) => {
    const config = (await storage().get("config")) || {};
    return call("POST", "/v1/telegram", {
      headers: { "X-Telegram-Bot-Api-Secret-Token": secret === undefined ? config.secret : secret },
      body: { update_id: ++updateId, ...update },
    });
  };
  const texts = [];
  // Send a message (or tap a button) and get back the texts the bot sent in answer.
  const exchange = async (update) => {
    const before = sent.length;
    const answer = await webhook(update);
    assert.equal(answer.status, 200);
    return sent.slice(before);
  };
  const say = async (text, from = OWNER) => {
    const calls = await exchange({ message: { message_id: 1, from: { id: from }, chat: { id: from, type: "private" }, text } });
    return calls.filter((entry) => entry.method === "sendMessage").map((entry) => entry.text).join("\n---\n");
  };
  const tap = (data, text = "question", from = OWNER) =>
    exchange({ callback_query: { id: "cb1", from: { id: from }, data, message: { message_id: 7, chat: { id: from, type: "private" }, text } } });
  const round = async () => {
    const before = sent.length;
    await env.TRADER.runAlarms();
    return sent.slice(before).filter((entry) => entry.method === "sendMessage").map((entry) => entry.text).join("\n---\n");
  };
  const connect = async () => {
    const answer = await call("POST", "/v1/setup", { headers: { "X-Setup-Code": SETUP_CODE }, body: { token: TOKEN } });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    return answer.body;
  };
  const pair = async () => {
    const { pairLink } = await connect();
    return say("/start " + pairLink.split("start=")[1]);
  };

  // The twin: connect its bot, send a report as the PC would, and talk to its bot.
  const twinConnect = async (body = { token: TWIN_TOKEN }) => {
    const answer = await call("POST", "/v1/twin/setup", { headers: { "X-Setup-Code": SETUP_CODE }, body });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    return answer.body;
  };
  const twinReport = (key, snapshot) => call("POST", "/v1/twin/report", { headers: key ? { "X-Twin-Key": key } : {}, body: snapshot });
  const twinTexts = (from) => twinSent.slice(from).filter((entry) => entry.method === "sendMessage").map((entry) => entry.text).join("\n---\n");
  const twinSay = async (text, from = OWNER, chat = { id: from, type: "private" }) => {
    const twin = (await storage().get("twin")) || {};
    const before = twinSent.length;
    const answer = await call("POST", "/v1/twin/telegram", {
      headers: { "X-Telegram-Bot-Api-Secret-Token": twin.secret },
      body: { update_id: ++updateId, message: { message_id: 1, from: { id: from }, chat, text } },
    });
    assert.equal(answer.status, 200);
    return twinTexts(before);
  };
  return { now, scene, sent, twinSent, fetch, env, storage, call, page, webhook, say, tap, round, connect, pair, texts, twinConnect, twinReport, twinTexts, twinSay };
}

test("before setup the worker is alive, unconfigured and trades practice money only", async () => {
  const { call } = await harness();
  const status = await call("GET", "/v1/status");
  assert.equal(status.status, 200);
  assert.deepEqual(
    { ...status.body, version: "x" },
    { ok: true, service: "trade-bot", version: "x", build: "test", money: "practice", configured: false, bot: null, paired: false, running: false, lastRound: null, rupiah: null, twin: { configured: false, bot: null, lastReportAt: null }, mt5: { configured: false, lastReportAt: null, demo: null }, indodax: { configured: false, lastReportAt: null, mode: null, paused: false, keys: null, checked: null, tripped: null, openCopies: null, realOpen: null }, slow: null, coins: null },
  );
  assert.equal((await call("GET", "/nope")).status, 404);
  assert.equal((await call("POST", "/v1/telegram", { headers: { "X-Telegram-Bot-Api-Secret-Token": "guess" }, body: { update_id: 1 } })).status, 403);
});

test("setup needs the setup code and a real token, then points the webhook here", async () => {
  const { call, connect, sent, storage } = await harness();
  assert.equal((await call("POST", "/v1/setup", { body: { token: TOKEN } })).status, 403);
  assert.equal((await call("POST", "/v1/setup", { headers: { "X-Setup-Code": "wrong" }, body: { token: TOKEN } })).status, 403);
  const bad = await call("POST", "/v1/setup", { headers: { "X-Setup-Code": SETUP_CODE }, body: { token: "hello" } });
  assert.equal(bad.status, 400);
  const refused = await call("POST", "/v1/setup", { headers: { "X-Setup-Code": SETUP_CODE }, body: { token: "987654321:AAnot_the_token_telegram_knows_0123456789" } });
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /Telegram did not accept the token/);

  const answer = await connect();
  assert.equal(answer.bot.username, "juwen_trade_bot");
  assert.equal(answer.webhook, HOST + "/v1/telegram");
  assert.match(answer.pairLink, /^https:\/\/t\.me\/juwen_trade_bot\?start=[0-9a-f]{32}$/);
  assert.equal(JSON.stringify(answer).includes(TOKEN), false);

  const hook = sent.find((entry) => entry.method === "setWebhook");
  const config = await storage().get("config");
  assert.equal(hook.secret_token, config.secret);
  assert.deepEqual(hook.allowed_updates, ["message", "callback_query"]);
  assert.ok(sent.find((entry) => entry.method === "setMyCommands").commands.some((entry) => entry.command === "status"));

  const status = (await call("GET", "/v1/status")).body;
  assert.deepEqual([status.configured, status.paired, status.running, status.bot], [true, false, false, "juwen_trade_bot"]);
  assert.equal(JSON.stringify(status).includes(TOKEN), false);
});

test("only the pairing link makes an owner; everyone else is turned away", async () => {
  const { connect, say, webhook, sent, call, storage, round } = await harness();
  const { pairLink } = await connect();
  const code = pairLink.split("start=")[1];

  assert.match(await say("/start", STRANGER), /not paired yet/);
  assert.match(await say("/start wrongcode", STRANGER), /not paired yet/);
  assert.equal((await webhook({ message: { from: { id: OWNER }, chat: { id: OWNER, type: "private" }, text: "/status" } }, "wrong-secret")).status, 403);

  const welcome = await say("/start " + code);
  assert.match(welcome, /You are the owner/);
  assert.match(welcome, /\$10,000\.00/);
  assert.match(welcome, /Not financial advice/);
  assert.equal((await storage().get("config")).ownerId, OWNER);

  // The link works once.
  assert.match(await say("/start " + code, STRANGER), /This bot is private/);
  assert.match(await say("/status", STRANGER), /This bot is private/);
  assert.ok(sent.filter((entry) => entry.chat_id === STRANGER).every((entry) => !/Value|\$/.test(entry.text)));

  // The agent starts by itself: the first round runs at once and buys the rising market.
  assert.equal((await call("GET", "/v1/status")).body.running, true);
  const first = await round();
  assert.match(first, /Bought BTC/);
  assert.equal(sent[sent.length - 1].chat_id, OWNER);
  const status = (await call("GET", "/v1/status")).body;
  assert.deepEqual(status.lastRound.markets, 3);
  assert.equal(status.lastRound.errors, 0);
});

test("no-push leaves the practice book, alarms and owner replies running", async () => {
  const { env, now, pair, round, say, storage, sent } = await harness();
  await pair();
  env.TRADEBOT_NO_PUSH = "1";
  const before = sent.length;
  assert.equal(await round(), "");
  assert.equal(await storage().getAlarm(), now() + TICK_MS);
  await env.TRADER.object("main").instance.deliver({ token: TOKEN, chatId: OWNER }, [{ html: "report" }]);
  assert.equal(sent.slice(before).filter(entry => entry.method === "sendMessage").length, 0);
  assert.match(await say("/status"), /• <b>BTC<\/b>/);
  env.TRADEBOT_NO_PUSH = "0";
  await env.TRADER.object("main").instance.deliver({ token: TOKEN, chatId: OWNER }, [{ html: "back" }]);
  assert.equal(sent.at(-1).text, "back");
});

test("the agent keeps its 5-minute rhythm, stops out, and reports it in /status and /history", async () => {
  const { now, scene, pair, round, say, storage } = await harness();
  await pair();
  assert.match(await round(), /Bought BTC/);
  assert.equal(await storage().getAlarm(), now() + TICK_MS);

  const holding = await say("/status");
  assert.match(holding, /Practice account/);
  assert.match(holding, /• <b>BTC<\/b>/);
  assert.match(holding, /Agent: trading alone · 4h candles · risk 1% per trade/);

  assert.equal(await round(), "", "nothing is due before five minutes pass");
  scene.BTCUSDT.drop = 0.2;
  now.advance(TICK_MS);
  const stopped = await round();
  assert.match(stopped, /Sold BTC/);
  assert.match(stopped, /stop hit/);

  assert.match(await say("/status"), /Holding nothing right now/);
  const history = await say("/history");
  assert.match(history, /Closed trades<\/b>: 1, 0 won/);
  assert.match(history, /🔴 BTC -\$/);
});

test("a failing round still rings again", async () => {
  const { now, pair, env, storage } = await harness();
  await pair();
  await storage().put("state", "not a state");
  await env.TRADER.runAlarms();
  assert.equal(await storage().getAlarm(), now() + TICK_MS);
});

test("ask mode: the owner approves or skips each buy with a button", async () => {
  const { pair, say, round, tap, sent, now } = await harness();
  await pair();
  assert.match(await say("/auto off"), /I ask you before every buy/);
  const offer = sent.slice(-1)[0] && (await round());
  assert.match(offer, /Buy BTC\?/);
  const keyboard = sent.filter((entry) => entry.method === "sendMessage").pop().reply_markup.inline_keyboard;
  assert.deepEqual(keyboard[0].map((button) => button.callback_data), ["ok:BTCUSDT", "no:BTCUSDT"]);
  assert.match(await say("/status"), /Holding nothing right now/);

  // A stranger tapping the button gets nothing.
  const stranger = await tap("ok:BTCUSDT", "Buy BTC?", STRANGER);
  assert.deepEqual(stranger.map((entry) => entry.method), ["answerCallbackQuery"]);
  assert.match(stranger[0].text, /private/);

  const approved = await tap("ok:BTCUSDT", "Buy BTC?");
  assert.deepEqual(approved.map((entry) => entry.method), ["answerCallbackQuery", "editMessageText", "sendMessage"]);
  assert.match(approved[1].text, /Approved/);
  assert.deepEqual(approved[1].reply_markup, { inline_keyboard: [] });
  assert.match(approved[2].text, /Bought BTC/);

  // The same button a second time: the offer is gone.
  const again = await tap("ok:BTCUSDT", "Buy BTC?");
  assert.match(again[0].text, /Already bought/);
  assert.ok(now() > 0);
});

test("a repeated update is handled once", async () => {
  const { pair, call, storage, sent } = await harness();
  await pair();
  const config = await storage().get("config");
  const update = { update_id: 5, message: { from: { id: OWNER }, chat: { id: OWNER, type: "private" }, text: "/pause" } };
  const post = () => call("POST", "/v1/telegram", { headers: { "X-Telegram-Bot-Api-Secret-Token": config.secret }, body: update });
  const before = sent.length;
  assert.deepEqual((await post()).body, { ok: true });
  assert.deepEqual((await post()).body, { ok: true, duplicate: true });
  assert.equal(sent.length - before, 1);
});

test("commands: trading by hand, the watchlist, settings, backtest and reset", async () => {
  const { pair, say, round, scene, tap, storage } = await harness();
  await pair();
  assert.match(await say("/pause"), /Paused/);
  assert.equal(await round(), "", "paused: the first round buys nothing");

  assert.match(await say("/help"), /\/backtest BTC/);
  assert.match(await say("hello"), /I only understand commands/);
  assert.match(await say("/nonsense"), /I only understand commands/);

  // By hand.
  assert.match(await say("/buy"), /Say what to buy/);
  assert.match(await say("/buy ETH 500"), /Bought ETH[\s\S]*\$500\.00[\s\S]*I will look after it/);
  assert.match(await say("/buy ETH 500"), /Already holding ETH/);
  assert.match(await say("/buy BTC 99999999"), /Only \$9,500\.00 of cash is left/);
  assert.match(await say("/buy NOPE 50"), /Not bought[\s\S]*cannot find a NOPE\/USDT market/);
  assert.match(await say("/buy BTC -5"), /amount is in dollars/);
  assert.match(await say("/sell BTC"), /Not holding BTC/);
  assert.match(await say("/sell all"), /Sold ETH/);
  assert.match(await say("/sell all"), /Holding nothing/);

  // The watchlist.
  scene.DOGEUSDT = { trend: "up", start: 0.1 };
  assert.match(await say("/watch doge"), /Watching <b>DOGE<\/b>, now \$/);
  assert.match(await say("/watch DOGE"), /Already watching/);
  assert.match(await say("/watch NOPE"), /cannot find a NOPE\/USDT market/);
  assert.match(await say("/watchlist"), /BTC, ETH, SOL, DOGE/);
  assert.match(await say("/unwatch SOL"), /Stopped watching SOL/);
  assert.match(await say("/unwatch SOL"), /not on the watchlist/);

  // Signals explain themselves; a buy that is blocked says why.
  const signals = await say("/signals");
  assert.match(signals, /<b>BTC<\/b> \$[\d,.]+: <b>BUY<\/b>/);
  assert.match(signals, /✅ Trend: price above the 200-candle average/);
  assert.match(signals, /but not buying: buying is paused/);
  assert.match(signals, /<b>ETH<\/b> \$[\d,.]+: <b>WAIT<\/b>/);
  assert.match(signals, /❌ Momentum/);

  // Settings.
  assert.match(await say("/risk"), /Risk is <b>1%<\/b>/);
  assert.match(await say("/risk 2"), /now <b>2%<\/b>/);
  assert.match(await say("/risk 50"), /between 0.1 and 5/);
  assert.match(await say("/timeframe"), /I read <b>4h<\/b> candles/);
  assert.match(await say("/timeframe 1h"), /I now read <b>1h<\/b> candles/);
  assert.match(await say("/timeframe 7m"), /Choose one of: 15m, 1h, 4h, 1d/);
  assert.match(await say("/auto"), /Auto is <b>on<\/b>/);
  assert.match(await say("/resume"), /Resumed/);

  // Backtest: the rules on past prices, next to simply holding.
  const tested = await say("/backtest BTC");
  assert.match(tested, /Backtest<\/b> · 1h candles/);
  assert.match(tested, /<b>BTC<\/b> · last \d+ days \(Binance\)/);
  assert.match(tested, /Bot:  \+[\d.]+% · worst drop -[\d.]+%/);
  assert.match(tested, /Hold: \+[\d.]+%/);
  assert.match(await say("/backtest"), /<b>DOGE<\/b> · last/);

  // Reset asks first.
  assert.match(await say("/reset 50"), /between \$100\.00 and/);
  assert.match(await say("/reset 5000"), /Start over with <b>\$5,000\.00<\/b>/);
  assert.equal((await storage().get("state")).trades.length, 2);
  const kept = await tap("keep", "Start over?");
  assert.match(kept[1].text, /Kept as it is/);
  const fresh = await tap("reset:5000", "Start over?");
  assert.match(fresh[2].text, /Fresh start with <b>\$5,000\.00<\/b>/);
  const state = await storage().get("state");
  assert.equal(state.portfolio.cash, 5000);
  assert.deepEqual(state.trades, []);
  assert.equal(state.settings.riskPct, 2, "settings survive a reset");
  assert.deepEqual(state.settings.watchlist, ["BTCUSDT", "ETHUSDT", "DOGEUSDT"]);
});

test("the probe asks every price source from inside the worker and remembers the answer", async () => {
  const { call, fetch } = await harness();
  const probe = (await call("GET", "/v1/probe")).body;
  assert.equal(probe.ok, true);
  assert.equal(probe.where, "SG/SIN");
  assert.equal(probe.sources.Binance.ok, true);
  assert.equal(probe.sources.Binance.candles, 5);
  assert.ok(probe.sources.Binance.price > 0);
  assert.equal(probe.sources.OKX.ok, false);
  const calls = fetch.calls.length;
  await call("GET", "/v1/probe");
  assert.equal(fetch.calls.length, calls, "a second look within five minutes costs nothing");
});

test("a new pairing link takes the bot away from the old owner", async () => {
  const { pair, call, say, env, storage } = await harness();
  await pair();
  const answer = await call("POST", "/v1/setup", { headers: { "X-Setup-Code": SETUP_CODE }, body: { newPairing: true } });
  assert.equal(answer.status, 200);
  assert.match(answer.body.pairLink, /start=/);
  assert.match(await say("/status"), /not paired yet/);
  await env.TRADER.runAlarms();
  assert.equal(await storage().getAlarm(), null, "no owner, no rounds");
  assert.match(await say("/start " + answer.body.pairLink.split("start=")[1], STRANGER), /You are the owner/);
});

test("typos and everyday words: showing is done with a note, acting is only offered", async () => {
  const { pair, say, storage } = await harness();
  await pair();
  assert.equal(nearest("stauts"), "status");
  assert.equal(nearest("sel"), "sell");
  assert.equal(nearest("hist"), "history");
  assert.equal(nearest("nonsense"), null);
  assert.equal(nearest("constructor"), null);

  // A misspelled command that only shows something is simply run.
  const status = await say("/stauts");
  assert.match(status, /I read \/stauts as \/status/);
  assert.match(status, /practice/);

  // One that would change the account is offered, never done.
  const before = await storage().get("state");
  const sell = await say("/sel DOGE");
  assert.match(sell, /Did you mean <code>\/sell DOGE<\/code>\? Nothing was done/);
  assert.match(await say("/paus"), /Did you mean <code>\/pause<\/code>/);
  const after = await storage().get("state");
  assert.equal(after.settings.paused, before.settings.paused);
  assert.deepEqual(after.trades, before.trades);

  // Everyday words that clearly ask to see something.
  assert.match(await say("how is it going?"), /I read that as \/status/);
  assert.match(await say("status"), /I read that as \/status/);
  assert.match(await say("buy BTC 100"), /Did you mean <code>\/buy BTC 100<\/code>/);

  // Everything else is turned away in plain words.
  assert.match(await say("hello"), /I only understand commands/);
  assert.match(await say("/nonsense"), /I only understand commands/);
  assert.match(await say("/constructor"), /I only understand commands/);
});

// ---------------------------------------------------------------- the twin's bot and the exchange check

// What the PC's reporter sends (see freqtrade/twin_report.py).
function twinSnapshot(extra = {}) {
  return {
    state: "running",
    dryRun: true,
    strategy: "TradeBotTrend",
    exchange: "gate",
    timeframe: "4h",
    stake: "USDT",
    maxOpen: 3,
    balance: { total: 10000, free: 10000, start: 10000 },
    profit: { closed: 0, all: 0, allPct: 0, trades: 0, closedTrades: 0, wins: 0, losses: 0 },
    open: [],
    closed: [],
    ...extra,
  };
}

test("the twin's bot: setup needs the code and a second bot, keeps waiting messages, and shows the report key once", async () => {
  const { call, connect, twinConnect, twinReport, twinSent, sent, storage } = await harness();
  assert.equal((await call("POST", "/v1/twin/setup", { body: { token: TWIN_TOKEN } })).status, 403);
  assert.equal((await call("POST", "/v1/twin/setup", { headers: { "X-Setup-Code": "wrong" }, body: { token: TWIN_TOKEN } })).status, 403);
  assert.equal((await call("POST", "/v1/twin/setup", { headers: { "X-Setup-Code": SETUP_CODE }, body: {} })).status, 400, "no token yet");
  assert.equal((await call("POST", "/v1/twin/setup", { headers: { "X-Setup-Code": SETUP_CODE }, body: { token: "hello" } })).status, 400);

  // TradeBot's own token cannot serve both bots: its webhook would be taken away.
  await connect();
  const mainCalls = sent.length;
  const own = await call("POST", "/v1/twin/setup", { headers: { "X-Setup-Code": SETUP_CODE }, body: { token: TOKEN } });
  assert.equal(own.status, 400);
  assert.match(own.body.error, /TradeBot's own bot/);
  assert.deepEqual(sent.slice(mainCalls).map((entry) => entry.method), ["getMe"], "TradeBot's webhook was not touched");

  const first = await twinConnect();
  assert.equal(first.bot.username, "juwen_twin_bot");
  assert.equal(first.webhook, HOST + "/v1/twin/telegram");
  assert.equal(first.ownerPaired, false);
  assert.match(first.reportKey, /^[0-9a-f]{64}$/);
  assert.equal(JSON.stringify(first).includes(TWIN_TOKEN), false);

  const hook = twinSent.find((entry) => entry.method === "setWebhook");
  const twin = await storage().get("twin");
  assert.equal(hook.url, HOST + "/v1/twin/telegram");
  assert.equal(hook.secret_token, twin.secret);
  assert.deepEqual(hook.allowed_updates, ["message"]);
  assert.equal("drop_pending_updates" in hook, false, "a /start sent while the bot was deaf still gets its answer");
  assert.deepEqual(twinSent.find((entry) => entry.method === "setMyCommands").commands.map((entry) => entry.command), ["status", "profit", "trades", "help"]);

  // Only the key's hash is kept.
  assert.equal(JSON.stringify(twin).includes(first.reportKey), false);
  assert.equal(twin.keyHash, await sha256Hex(first.reportKey));

  const status = (await call("GET", "/v1/status")).body;
  assert.deepEqual(status.twin, { configured: true, bot: "juwen_twin_bot", lastReportAt: null });
  assert.equal(JSON.stringify(status).includes(TWIN_TOKEN), false);

  // Setting up again (no token needed) keeps the key, so the PC's reporter keeps working.
  const again = await twinConnect({});
  assert.equal(again.reportKey, null);
  assert.match(again.note, /still works/);
  assert.equal((await twinReport(first.reportKey, twinSnapshot())).status, 200);
  assert.equal((await storage().get("twin")).secret, twin.secret);

  // A new key on request: the old one stops working.
  const renewed = await twinConnect({ newKey: true });
  assert.match(renewed.reportKey, /^[0-9a-f]{64}$/);
  assert.notEqual(renewed.reportKey, first.reportKey);
  assert.equal((await twinReport(first.reportKey, twinSnapshot())).status, 403);
  assert.equal((await twinReport(renewed.reportKey, twinSnapshot())).status, 200);
});

test("twin reports: only the report key gets in, the numbers are kept, and buys and sells are told to the owner", async () => {
  const { call, pair, twinConnect, twinReport, twinSent, twinTexts, sent, storage, now } = await harness();
  assert.equal((await twinReport("a".repeat(64), twinSnapshot())).status, 403, "no twin connected yet");
  await pair();
  const { reportKey, ownerPaired } = await twinConnect();
  assert.equal(ownerPaired, true);

  assert.equal((await twinReport("", twinSnapshot())).status, 403);
  assert.equal((await twinReport("b".repeat(64), twinSnapshot())).status, 403);
  assert.equal((await twinReport(reportKey, [1, 2, 3])).status, 400);
  const notJson = await call("POST", "/v1/twin/report", { headers: { "X-Twin-Key": reportKey } });
  assert.equal(notJson.status, 400);
  const huge = await twinReport(reportKey, twinSnapshot({ strategy: "x".repeat(40000) }));
  assert.equal(huge.status, 413);
  assert.equal((await storage().get("twin")).snapshot, null, "nothing refused was kept");

  const mainCalls = sent.length;
  const before = twinSent.length;
  const first = await twinReport(reportKey, twinSnapshot({ secret: "not kept" }));
  assert.deepEqual(first.body, { ok: true, at: now(), told: 0 });
  assert.equal((await call("GET", "/v1/status")).body.twin.lastReportAt, now());
  assert.equal("secret" in (await storage().get("twin")).snapshot, false);

  const open = { id: 7, pair: "BTC/USDT", amount: 0.03, openRate: 100000, rate: 100500, stake: 3000, profit: 15, profitPct: 0.5, openedAt: now() };
  now.advance(60000);
  const bought = await twinReport(reportKey, twinSnapshot({ open: [open], balance: { total: 10015, free: 7000, start: 10000 } }));
  assert.equal(bought.body.told, 1);
  assert.match(twinTexts(before), /Twin bought BTC<\/b> · pretend money\n\$3,000\.00 at \$100,000\.00/);
  assert.equal(twinSent[twinSent.length - 1].chat_id, OWNER);

  now.advance(60000);
  assert.equal((await twinReport(reportKey, twinSnapshot({ open: [open] }))).body.told, 0, "nothing changed, nothing said");

  now.advance(60000);
  const closed = { id: 7, pair: "BTC/USDT", profit: 120, profitPct: 4, closedAt: now(), reason: "exit_signal" };
  const result = { closed: 120, all: 120, allPct: 1.2, trades: 1, closedTrades: 1, wins: 1, losses: 0 };
  const sold = await twinReport(reportKey, twinSnapshot({ closed: [closed], profit: result }));
  assert.equal(sold.body.told, 1);
  assert.match(twinTexts(before), /Twin sold BTC<\/b>[\s\S]*Result: <b>\+\$120\.00<\/b> \(\+4[\s\S]*the rules said sell/);

  assert.equal(sent.length, mainCalls, "TradeBot's own bot said nothing: the twin speaks through its own bot");
});

test("the twin's bot answers TradeBot's owner only, and says when the PC has gone quiet", async () => {
  const { call, connect, say, twinConnect, twinReport, twinSay, twinSent, storage, now } = await harness();
  const { pairLink } = await connect();
  const { reportKey } = await twinConnect();
  const twin = await storage().get("twin");
  const update = (id, text) => ({ update_id: id, message: { message_id: 1, from: { id: OWNER }, chat: { id: OWNER, type: "private" }, text } });

  // Telegram's secret is the only way in.
  for (const secret of ["", "guess", (await storage().get("config")).secret]) {
    const refused = await call("POST", "/v1/twin/telegram", { headers: { "X-Telegram-Bot-Api-Secret-Token": secret }, body: update(1, "/status") });
    assert.equal(refused.status, 403);
  }
  assert.equal(twinSent.filter((entry) => entry.method === "sendMessage").length, 0);

  // TradeBot has no owner yet, so the twin's bot has nobody to answer.
  assert.match(await twinSay("/start"), /TradeBot has no owner yet/);
  await say("/start " + pairLink.split("start=")[1]);

  assert.match(await twinSay("/status", STRANGER), /This bot is private/);
  assert.equal(await twinSay("/status", OWNER, { id: -500, type: "group" }), "", "groups are ignored");

  // His /start from before the PC ever reported.
  const hello = await twinSay("/start");
  assert.match(hello, /TradeBot's twin/);
  assert.match(hello, /I have not heard from the twin yet/);

  assert.equal((await twinReport(reportKey, twinSnapshot())).status, 200);
  const live = await twinSay("/status");
  assert.match(live, /Value: <b>\$10,000\.00<\/b>/);
  assert.match(live, /Last heard from the twin: just now\./);
  assert.match(await twinSay("/profit"), /No trade has closed yet/);
  assert.match(await twinSay("/forceexit all"), /I cannot buy, sell or stop it from here/);

  now.advance(45 * 60000);
  const old = await twinSay("/status");
  assert.match(old, /⚠️ Last heard from the twin 45 minutes ago/);
  assert.match(old, /these numbers are old/);

  // Telegram repeats an update when the answer was slow: answered once.
  const post = () => call("POST", "/v1/twin/telegram", { headers: { "X-Telegram-Bot-Api-Secret-Token": twin.secret }, body: update(77, "/help") });
  const before = twinSent.length;
  assert.deepEqual((await post()).body, { ok: true });
  assert.deepEqual((await post()).body, { ok: true, duplicate: true });
  assert.equal(twinSent.length - before, 1);
});

test("the exchange check asks the Indonesian exchanges from inside the worker and remembers the answer", async () => {
  const { call, fetch } = await harness({
    routes: [
      ["https://indodax.com/api/ticker/btcidr", () => reply({ ticker: { last: "1734567000" } })],
      ["https://indodax.com/tapi", () => reply({ success: 0, error: "Bad sign.", error_code: "invalid_credentials" })],
      ["https://www.tokocrypto.com/", () => new Response("<html>blocked</html>", { status: 403 })],
    ],
  });
  const answer = await call("GET", "/v1/venues");
  assert.equal(answer.status, 200);
  assert.equal(answer.body.ok, true);
  assert.equal(answer.body.where, "SG/SIN");
  assert.equal(answer.body.venues.Indodax.btcIdr, 1734567000);
  assert.equal(answer.body.venues["Indodax orders"].ok, true);
  assert.equal(answer.body.venues.Tokocrypto.ok, false);
  assert.equal(answer.body.venues.Tokocrypto.status, 403);
  assert.equal(answer.body.venues.Luno.ok, false);
  const calls = fetch.calls.length;
  await call("GET", "/v1/venues");
  assert.equal(fetch.calls.length, calls, "a second look within five minutes costs nothing");
});

test("the real-money check reads Luno without keys: bitcoin would be copied, ETH and SOL would not", async () => {
  const luno = fakeLuno();
  const { call } = await harness({
    routes: [
      ["https://indodax.com/api/ticker/usdtidr", () => reply({ ticker: { last: "16500" } })],
      ["https://api.luno.com/", (url, init) => luno.fetch(url, init)],
    ],
  });
  const answer = await call("GET", "/v1/live");
  assert.equal(answer.status, 200);
  assert.equal(answer.body.ok, true);
  assert.equal(answer.body.exchange, "Luno");
  assert.equal(answer.body.quote, "IDR");
  assert.equal(answer.body.maxSpreadPercent, 0.5);
  assert.equal(answer.body.mode, "off");
  assert.equal(answer.body.armed, false);
  assert.equal(answer.body.markets.BTCUSDT.market, "XBTIDR");
  assert.equal(answer.body.markets.BTCUSDT.copied, true);
  assert.ok(answer.body.markets.BTCUSDT.spreadPercent < 0.5);
  assert.equal(answer.body.markets.ETHUSDT.copied, false);
  assert.match(answer.body.markets.ETHUSDT.refused, /apart/);
  assert.equal(answer.body.markets.SOLUSDT.copied, false);
  assert.match(answer.body.markets.SOLUSDT.refused, /too few SOL offers/);
  assert.ok(luno.requests.length > 0, "Luno was asked");
  assert.ok(luno.requests.every((request) => !request.headers.Authorization), "no key was sent");
  assert.equal(luno.orders().length, 0);
});

// ---------------------------------------------------------------- MetaTrader 5 (the bridge on the PC)

// What the bridge sends when the demo account holds nothing.
function mt5Report(extra = {}) {
  return { loggedIn: true, demo: true, tradeAllowed: true, server: "MetaQuotes-Demo", currency: "USD", leverage: 100, balance: 10000, equity: 10000, positions: [], notes: [], ...extra };
}

const MT5_SETUP = { headers: { "X-Setup-Code": SETUP_CODE }, body: {} };

test("mt5: setup needs the setup code, shows the bridge key once, and a new key replaces the old one", async () => {
  const { call, storage } = await harness();
  assert.equal((await call("POST", "/v1/mt5/setup", { body: {} })).status, 403);
  assert.equal((await call("POST", "/v1/mt5/setup", { headers: { "X-Setup-Code": "wrong" }, body: {} })).status, 403);
  assert.equal((await storage().get("mt5")) || null, null, "nothing was made without the code");

  const first = (await call("POST", "/v1/mt5/setup", MT5_SETUP)).body;
  assert.equal(first.ok, true);
  assert.equal(first.ownerPaired, false);
  assert.match(first.bridgeKey, /^[0-9a-f]{64}$/);
  assert.match(first.note, /MT5_BRIDGE_KEY/);

  // Only the key's hash is kept.
  const kept = await storage().get("mt5");
  assert.equal(JSON.stringify(kept).includes(first.bridgeKey), false);
  assert.equal(kept.keyHash, await sha256Hex(first.bridgeKey));
  assert.deepEqual((await call("GET", "/v1/status")).body.mt5, { configured: true, lastReportAt: null, demo: null });

  const again = (await call("POST", "/v1/mt5/setup", MT5_SETUP)).body;
  assert.equal(again.bridgeKey, null);
  assert.match(again.note, /still works/);
  assert.equal((await call("GET", "/v1/mt5/signals", { headers: { "X-Mt5-Key": first.bridgeKey } })).status, 200);

  const renewed = (await call("POST", "/v1/mt5/setup", { headers: { "X-Setup-Code": SETUP_CODE }, body: { newKey: true } })).body;
  assert.match(renewed.bridgeKey, /^[0-9a-f]{64}$/);
  assert.notEqual(renewed.bridgeKey, first.bridgeKey);
  assert.equal((await call("GET", "/v1/mt5/signals", { headers: { "X-Mt5-Key": first.bridgeKey } })).status, 403);
  assert.equal((await call("GET", "/v1/mt5/signals", { headers: { "X-Mt5-Key": renewed.bridgeKey } })).status, 200);
});

test("mt5: only the bridge key reads the signals, and they follow the practice account", async () => {
  const { call, pair, round, say, now } = await harness();
  const signals = (key) => call("GET", "/v1/mt5/signals", { headers: key ? { "X-Mt5-Key": key } : {} });
  assert.equal((await signals("a".repeat(64))).status, 403, "no bridge key exists yet");
  const { bridgeKey } = (await call("POST", "/v1/mt5/setup", MT5_SETUP)).body;
  assert.equal((await signals("")).status, 403);
  assert.equal((await signals("b".repeat(64))).status, 403);
  assert.equal((await call("POST", "/v1/mt5/signals", { headers: { "X-Mt5-Key": bridgeKey }, body: {} })).status, 404, "signals are only read");

  // Nobody is paired, so no round has run: nothing to act on.
  const idle = (await signals(bridgeKey)).body;
  assert.deepEqual(idle, { ok: true, at: now(), lastRoundAt: null, fresh: false, wanted: [] });

  await pair();
  assert.match(await round(), /Bought BTC/);
  const held = (await signals(bridgeKey)).body;
  assert.equal(held.fresh, true);
  assert.equal(held.lastRoundAt, now());
  assert.deepEqual(held.wanted.map((item) => item.symbol), ["BTCUSDT"]);
  assert.equal(held.wanted[0].openedAt, now());
  assert.ok(held.wanted[0].stop > 0, "the practice stop travels with the signal");

  // The agent goes quiet for longer than three rounds: the coin is still listed, but not to act on.
  now.advance(3 * TICK_MS + 1000);
  const quiet = (await signals(bridgeKey)).body;
  assert.equal(quiet.fresh, false);
  assert.equal(quiet.wanted.length, 1);

  // Sold in the practice account: nothing is wanted any more.
  await say("/sell BTC");
  assert.deepEqual((await signals(bridgeKey)).body.wanted, []);
});

test("mt5 reports: only the bridge key gets in, and copies are told to the owner through TradeBot's own bot", async () => {
  const { call, pair, sent, twinSent, storage, now } = await harness();
  const post = (key, body) => call("POST", "/v1/mt5/report", { headers: key ? { "X-Mt5-Key": key } : {}, body });
  assert.equal((await post("a".repeat(64), mt5Report())).status, 403, "no bridge key exists yet");
  await pair();
  const { bridgeKey, ownerPaired } = (await call("POST", "/v1/mt5/setup", MT5_SETUP)).body;
  assert.equal(ownerPaired, true);

  assert.equal((await post("", mt5Report())).status, 403);
  assert.equal((await post("b".repeat(64), mt5Report())).status, 403);
  assert.equal((await post(bridgeKey, [1, 2, 3])).status, 400);
  assert.equal((await call("POST", "/v1/mt5/report", { headers: { "X-Mt5-Key": bridgeKey } })).status, 400, "not JSON");
  assert.equal((await post(bridgeKey, mt5Report({ server: "x".repeat(40000) }))).status, 413);
  assert.equal((await storage().get("mt5")).report, null, "nothing refused was kept");

  const texts = (from) => sent.slice(from).filter((entry) => entry.method === "sendMessage").map((entry) => entry.text).join("\n---\n");
  const before = sent.length;
  const first = await post(bridgeKey, mt5Report({ login: 12345678, name: "Juwen" }));
  assert.deepEqual(first.body, { ok: true, at: now(), told: 0 });
  assert.deepEqual((await call("GET", "/v1/status")).body.mt5, { configured: true, lastReportAt: now(), demo: true });
  assert.equal(JSON.stringify(await storage().get("mt5")).includes("12345678"), false, "the login number is not kept");

  const btc = { symbol: "BTCUSDT", brokerSymbol: "BTCUSD", volume: 0.01, openPrice: 100000, price: 100500, stop: 96000, profit: 5, openedAt: now() };
  now.advance(60000);
  assert.equal((await post(bridgeKey, mt5Report({ equity: 10005, positions: [btc] }))).body.told, 1);
  assert.match(texts(before), /MT5 demo bought BTC<\/b> · pretend money\n0\.01 lot of BTCUSD at \$100,000\.00/);
  assert.equal(sent[sent.length - 1].chat_id, OWNER);

  now.advance(60000);
  assert.equal((await post(bridgeKey, mt5Report({ positions: [btc] }))).body.told, 0, "nothing changed, nothing said");

  now.advance(60000);
  assert.equal((await post(bridgeKey, mt5Report({ balance: 10012 }))).body.told, 1);
  assert.match(texts(before), /MT5 demo closed BTC<\/b>/);

  // The terminal is logged in to a real account: one warning, and the status says it is not a demo.
  now.advance(60000);
  const mark = sent.length;
  assert.equal((await post(bridgeKey, { loggedIn: true, demo: false, server: "Broker-Live" })).body.told, 1);
  assert.match(texts(mark), /not a demo account[\s\S]*sent no orders/);
  assert.equal((await post(bridgeKey, { loggedIn: true, demo: false, server: "Broker-Live" })).body.told, 0, "said once");
  assert.equal((await call("GET", "/v1/status")).body.mt5.demo, false);

  assert.equal(twinSent.length, 0, "the twin's bot is not involved");
});

test("mt5: /mt5 in Telegram shows what the bridge last reported, and only shows", async () => {
  const { call, pair, say, sent, now } = await harness();
  await pair();
  assert.match(await say("/mt5"), /MetaTrader 5<\/b> is not set up/);
  assert.match(await say("/mt5@juwen_trade_bot"), /is not set up/);

  const { bridgeKey } = (await call("POST", "/v1/mt5/setup", MT5_SETUP)).body;
  assert.match(await say("/mt5"), /set up, but I have not heard from the bridge/);

  const btc = { symbol: "BTCUSDT", brokerSymbol: "BTCUSD", volume: 0.01, openPrice: 100000, price: 100500, stop: 96000, profit: 5, openedAt: now() };
  await call("POST", "/v1/mt5/report", { headers: { "X-Mt5-Key": bridgeKey }, body: mt5Report({ equity: 10005, positions: [btc] }) });
  const shown = await say("/mt5");
  assert.match(shown, /demo account \(pretend money\) · MetaQuotes-Demo/);
  assert.match(shown, /<b>BTC<\/b> 0\.01 lot \(BTCUSD\)/);
  assert.match(shown, /Last heard from the bridge: just now\./);
  assert.equal(shown.includes(bridgeKey), false);

  // Everyday words and a near miss reach it too, because it only shows.
  assert.match(await say("metatrader"), /I read that as \/mt5[\s\S]*demo account/);
  assert.match(await say("/mt"), /I read \/mt as \/mt5/);
  assert.match(await say("/help"), /\/mt5 the MetaTrader 5 demo account/);
  assert.ok(sent.find((entry) => entry.method === "setMyCommands").commands.some((entry) => entry.command === "mt5"));

  // The PC goes quiet: the numbers stay, marked as old.
  now.advance(10 * 60 * 1000);
  assert.match(await say("/mt5"), /⚠️ Last heard from the bridge 10 minutes ago/);
});

// ---------------------------------------------------------------- Indodax (the sender on the PC)

// What the sender posts when it holds nothing, in practice.
function indodaxReport(extra = {}) {
  return {
    mode: "practice",
    keys: false,
    tripped: false,
    trippedWhy: "",
    orderIdr: 50000,
    maxOpen: 2,
    stopPercent: 8,
    positions: [],
    closed: [],
    result: { practice: 0, real: 0 },
    today: { practice: 0, real: 0, buys: 0 },
    notes: [],
    ...extra,
  };
}

const INDODAX_SETUP = { headers: { "X-Setup-Code": SETUP_CODE }, body: {} };

test("indodax: setup needs the setup code, shows the sender's key once, and a new key replaces the old one", async () => {
  const { call, storage } = await harness();
  assert.equal((await call("POST", "/v1/indodax/setup", { body: {} })).status, 403);
  assert.equal((await call("POST", "/v1/indodax/setup", { headers: { "X-Setup-Code": "wrong" }, body: {} })).status, 403);
  assert.equal((await storage().get("indodax")) || null, null, "nothing was made without the code");

  const first = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  assert.equal(first.ok, true);
  assert.equal(first.ownerPaired, false);
  assert.match(first.bridgeKey, /^[0-9a-f]{64}$/);
  assert.match(first.note, /INDODAX_BRIDGE_KEY[\s\S]*starts in practice/);

  // Only the key's hash is kept.
  const kept = await storage().get("indodax");
  assert.equal(JSON.stringify(kept).includes(first.bridgeKey), false);
  assert.equal(kept.keyHash, await sha256Hex(first.bridgeKey));
  assert.deepEqual((await call("GET", "/v1/status")).body.indodax, { configured: true, lastReportAt: null, mode: null, paused: false, keys: null, checked: null, tripped: null, openCopies: null, realOpen: null });

  const again = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  assert.equal(again.bridgeKey, null);
  assert.match(again.note, /still works/);
  assert.equal((await call("GET", "/v1/indodax/signals", { headers: { "X-Indodax-Key": first.bridgeKey } })).status, 200);

  const renewed = (await call("POST", "/v1/indodax/setup", { headers: { "X-Setup-Code": SETUP_CODE }, body: { newKey: true } })).body;
  assert.match(renewed.bridgeKey, /^[0-9a-f]{64}$/);
  assert.notEqual(renewed.bridgeKey, first.bridgeKey);
  assert.equal((await call("GET", "/v1/indodax/signals", { headers: { "X-Indodax-Key": first.bridgeKey } })).status, 403);
  assert.equal((await call("GET", "/v1/indodax/signals", { headers: { "X-Indodax-Key": renewed.bridgeKey } })).status, 200);

  // The MT5 bridge's key is a different key: neither opens the other's door.
  const mt5 = (await call("POST", "/v1/mt5/setup", MT5_SETUP)).body;
  assert.equal((await call("GET", "/v1/indodax/signals", { headers: { "X-Indodax-Key": mt5.bridgeKey } })).status, 403);
  assert.equal((await call("GET", "/v1/mt5/signals", { headers: { "X-Mt5-Key": renewed.bridgeKey } })).status, 403);
});

test("indodax: only the sender's key reads the signals, and they follow the practice account", async () => {
  const { call, pair, round, say, now } = await harness();
  const signals = (key) => call("GET", "/v1/indodax/signals", { headers: key ? { "X-Indodax-Key": key } : {} });
  assert.equal((await signals("a".repeat(64))).status, 403, "no key exists yet");
  const { bridgeKey } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  assert.equal((await signals("")).status, 403);
  assert.equal((await signals("b".repeat(64))).status, 403);
  assert.equal((await call("POST", "/v1/indodax/signals", { headers: { "X-Indodax-Key": bridgeKey }, body: {} })).status, 404, "signals are only read");

  // Nobody is paired, so no round has run: nothing to act on.
  assert.deepEqual((await signals(bridgeKey)).body, { ok: true, at: now(), lastRoundAt: null, fresh: false, wanted: [], paused: false });

  await pair();
  assert.match(await round(), /Bought BTC/);
  const held = (await signals(bridgeKey)).body;
  assert.equal(held.fresh, true);
  assert.deepEqual(held.wanted.map((item) => item.symbol), ["BTCUSDT"]);
  assert.equal(held.wanted[0].openedAt, now());

  // The agent goes quiet for longer than three rounds: the coin is still listed, but not to act on.
  now.advance(3 * TICK_MS + 1000);
  const quiet = (await signals(bridgeKey)).body;
  assert.equal(quiet.fresh, false);
  assert.equal(quiet.wanted.length, 1);

  // Sold in the practice account: nothing is wanted any more.
  await say("/sell BTC");
  assert.deepEqual((await signals(bridgeKey)).body.wanted, []);
});

test("indodax reports: only the sender's key gets in, and copies are told to the owner through TradeBot's own bot", async () => {
  const { call, pair, sent, twinSent, storage, now } = await harness();
  const post = (key, body) => call("POST", "/v1/indodax/report", { headers: key ? { "X-Indodax-Key": key } : {}, body });
  assert.equal((await post("a".repeat(64), indodaxReport())).status, 403, "no key exists yet");
  await pair();
  const { bridgeKey, ownerPaired } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  assert.equal(ownerPaired, true);

  assert.equal((await post("", indodaxReport())).status, 403);
  assert.equal((await post("b".repeat(64), indodaxReport())).status, 403);
  assert.equal((await post(bridgeKey, [1, 2, 3])).status, 400);
  assert.equal((await call("POST", "/v1/indodax/report", { headers: { "X-Indodax-Key": bridgeKey } })).status, 400, "not JSON");
  assert.equal((await post(bridgeKey, indodaxReport({ trippedWhy: "x".repeat(40000) }))).status, 413);
  assert.equal((await storage().get("indodax")).report, null, "nothing refused was kept");

  const texts = (from) => sent.slice(from).filter((entry) => entry.method === "sendMessage").map((entry) => entry.text).join("\n---\n");
  const before = sent.length;
  // The first report: nothing to compare it with. Things the sender should never send are not kept.
  const first = await post(bridgeKey, indodaxReport({ balanceIdr: 987654321, apiKey: "SECRET-INDODAX-KEY", email: "someone@example.com" }));
  assert.deepEqual(first.body, { ok: true, at: now(), told: 0 });
  assert.deepEqual((await call("GET", "/v1/status")).body.indodax, { configured: true, lastReportAt: now(), mode: "practice", paused: false, keys: false, checked: false, tripped: false, openCopies: 0, realOpen: 0 });
  const kept = JSON.stringify(await storage().get("indodax"));
  assert.equal(kept.includes("987654321"), false, "a balance is not kept");
  assert.equal(kept.includes("SECRET-INDODAX-KEY"), false, "a key is not kept");
  assert.equal(kept.includes("someone@example.com"), false, "an address is not kept");

  const btc = { symbol: "BTCUSDT", pair: "btc_idr", real: false, quantity: 0.00003, spent: 50000, price: 1650000000, now: 1650000000, value: 50000, openedAt: now() };
  now.advance(60000);
  assert.equal((await post(bridgeKey, indodaxReport({ positions: [btc], today: { practice: 0, real: 0, buys: 1 } }))).body.told, 1);
  assert.match(texts(before), /Indodax bought BTC<\/b> · pretend money\nPaid Rp50\.000 at Rp1\.650\.000\.000 per coin\nOpen copies: 1/);
  assert.equal(sent[sent.length - 1].chat_id, OWNER);

  now.advance(60000);
  assert.equal((await post(bridgeKey, indodaxReport({ positions: [btc] }))).body.told, 0, "nothing changed, nothing said");

  now.advance(60000);
  const sold = { symbol: "BTCUSDT", real: false, spent: 50000, received: 51200, at: now(), how: "sold" };
  assert.equal((await post(bridgeKey, indodaxReport({ closed: [sold], result: { practice: 1200, real: 0 } }))).body.told, 1);
  assert.match(texts(before), /Indodax sold BTC<\/b> · pretend money\nPaid Rp50\.000, got Rp51\.200: \+Rp1\.200/);
  assert.equal(texts(before).includes("REAL"), false, "practice was never called real");

  // The sender is switched to real money on the PC: one warning, and the status says so.
  now.advance(60000);
  const mark = sent.length;
  assert.equal((await post(bridgeKey, indodaxReport({ mode: "real", keys: true, closed: [sold] }))).body.told, 1);
  assert.match(texts(mark), /REAL MONEY mode[\s\S]*Rp50\.000 per buy, at most 2 open[\s\S]*Only you can switch this on/);
  assert.equal((await post(bridgeKey, indodaxReport({ mode: "real", keys: true, closed: [sold] }))).body.told, 0, "said once");
  assert.equal((await call("GET", "/v1/status")).body.indodax.mode, "real");

  // A real copy is labelled as real, and the safety stop is told once when it comes on.
  now.advance(60000);
  const eth = { symbol: "ETHUSDT", pair: "eth_idr", real: true, quantity: 0.001, spent: 50000, price: 50000000, now: 50000000, value: 50000, openedAt: now() };
  const bought = sent.length;
  assert.equal((await post(bridgeKey, indodaxReport({ mode: "real", keys: true, positions: [eth], closed: [sold] }))).body.told, 1);
  assert.match(texts(bought), /Indodax bought ETH<\/b> · <b>REAL MONEY<\/b>/);
  const stopped = sent.length;
  const tripped = indodaxReport({ mode: "real", keys: true, positions: [eth], closed: [sold], tripped: true, trippedWhy: "Lost Rp150.000 today <limit>" });
  assert.equal((await post(bridgeKey, tripped)).body.told, 1);
  assert.match(texts(stopped), /The safety stop is on\.<\/b> Lost Rp150\.000 today &lt;limit&gt;[\s\S]*run-windows\.ps1 -Clear/);
  assert.equal((await post(bridgeKey, tripped)).body.told, 0, "said once");

  // A report that does not say "practice" is never treated as practice.
  assert.equal((await post(bridgeKey, { positions: [] })).status, 200);
  assert.equal((await call("GET", "/v1/status")).body.indodax.mode, "real");

  assert.equal(twinSent.length, 0, "the twin's bot is not involved");
});

test("indodax: /indodax in Telegram shows what the sender last reported", async () => {
  const { call, pair, say, sent, now } = await harness();
  await pair();
  assert.match(await say("/indodax"), /<b>Indodax<\/b> is not set up/);
  assert.match(await say("/indodax@juwen_trade_bot"), /is not set up/);

  const { bridgeKey } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  assert.match(await say("/indodax"), /set up, but I have not heard from the sender/);

  const btc = { symbol: "BTCUSDT", pair: "btc_idr", real: false, quantity: 0.00003, spent: 50000, price: 1650000000, now: 1700000000, value: 51515, openedAt: now() };
  await call("POST", "/v1/indodax/report", { headers: { "X-Indodax-Key": bridgeKey }, body: indodaxReport({ positions: [btc], today: { practice: 0, real: 0, buys: 1 } }) });
  const shown = await say("/indodax");
  assert.match(shown, /<b>Indodax<\/b> · practice \(pretend money at Indodax's real prices\)/);
  assert.match(shown, /• <b>BTC<\/b> · pretend money · paid Rp50\.000 · worth Rp51\.515 now \(\+Rp1\.515\)/);
  assert.match(shown, /Today \(from 07:00 WIB\): pretend Rp0 · 1 buy\n/);
  assert.match(shown, /Last heard from the sender: just now\./);
  assert.equal(shown.includes(bridgeKey), false);
  assert.equal(shown.includes("REAL"), false, "practice is not shown a real-money word");

  // Everyday words and a near miss reach it too, because without pause or resume it only shows.
  assert.match(await say("indodax"), /I read that as \/indodax[\s\S]*practice \(pretend money/);
  assert.match(await say("/indoda"), /I read \/indoda as \/indodax/);
  assert.match(await say("/help"), /\/indodax the copies at Indodax in rupiah/);
  assert.ok(sent.find((entry) => entry.method === "setMyCommands").commands.some((entry) => entry.command === "indodax"));

  // The PC goes quiet: the numbers stay, marked as old, and it says nothing is sold either.
  now.advance(10 * 60 * 1000);
  const old = await say("/indodax");
  assert.match(old, /⚠️ Last heard from the sender 10 minutes ago/);
  assert.match(old, /nothing is sold either/);
});

test("indodax: the daily summary and /report say where the Indodax copies stand", async () => {
  const { call, pair, say, round, now, sent } = await harness();
  await pair();
  now.advance(TICK_MS);
  await round();

  // Not set up: /report is the account alone.
  const alone = await say("/report");
  assert.match(alone, /practice/i);
  assert.equal(alone.includes("<b>Indodax</b>"), false);

  const { bridgeKey } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  const post = (body) => call("POST", "/v1/indodax/report", { headers: { "X-Indodax-Key": bridgeKey }, body });
  const real = indodaxReport({ orderIdr: 20000, maxOpen: 1 });
  const part = /\n\n<b>Indodax<\/b> · practice \(pretend money\)\nEach buy: Rp20\.000 · at most 1 open\nHolding nothing\.\nResult so far: pretend Rp0\nLast heard from the sender: just now\./;
  const times = (text) => (text.match(/<b>Indodax<\/b> ·/g) || []).length;

  // The day turns (07:00 WIB) while the sender is running: one message carries both.
  now.advance(24 * 60 * 60 * 1000);
  assert.equal((await post(real)).status, 200);
  const morning = await round();
  const summary = morning.split("\n---\n").find((text) => text.includes("Daily summary"));
  assert.ok(summary, morning);
  assert.match(summary, /^🗓 <b>Daily summary<\/b>/);
  assert.match(summary, part);
  assert.equal(times(morning), 1, "said once, in the summary");

  // Asked for at any time, and in everyday words.
  const asked = await say("/report");
  assert.match(asked, part);
  assert.equal(times(asked), 1);
  assert.match(await say("daily report"), /I read that as \/report[\s\S]*practice \(pretend money\)/);
  assert.match(await say("/help"), /\/report the account and the Indodax copies in one message/);
  assert.ok(sent.find((entry) => entry.method === "setMyCommands").commands.some((entry) => entry.command === "report"));
  assert.equal((await say("/status")).includes("<b>Indodax</b>"), false, "/status stays the account alone");

  // The summary can also be brought by /status after a quiet night, and the PC was off then:
  // it says the numbers are old instead of looking fine.
  now.advance(24 * 60 * 60 * 1000);
  const late = await say("/status");
  const second = late.split("\n---\n").find((text) => text.includes("Daily summary"));
  assert.ok(second, late);
  assert.match(second, /<b>Indodax<\/b> · practice \(pretend money\)/);
  assert.match(second, /⚠️ Last heard from the sender 24 hours ago/);
  assert.equal(times(late), 1);
});

test("indodax: /indodax pause and resume set a flag the sender reads, and a near miss never sets it", async () => {
  const { call, pair, say, storage } = await harness();
  await pair();
  const status = async () => (await call("GET", "/v1/status")).body.indodax;

  // Before the setup there is nothing to pause, and nothing is set.
  assert.match(await say("/indodax pause"), /⚠️ Indodax is not set up, so there is nothing to pause\. Nothing was changed/);
  assert.equal((await status()).paused, false);

  const { bridgeKey } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  const signals = async () => (await call("GET", "/v1/indodax/signals", { headers: { "X-Indodax-Key": bridgeKey } })).body;
  const post = (body) => call("POST", "/v1/indodax/report", { headers: { "X-Indodax-Key": bridgeKey }, body });
  assert.equal((await signals()).paused, false);

  // A misspelled command and plain words are only offered: buying is not stopped or allowed by a guess.
  assert.match(await say("/indoda pause"), /Did you mean <code>\/indodax pause<\/code>\? Nothing was done/);
  assert.match(await say("indodax pause"), /Did you mean <code>\/indodax pause<\/code>\? Nothing was done/);
  assert.equal((await signals()).paused, false);

  // Paused before the first report: the flag is set and the sender will read it when it runs.
  assert.match(await say("/indodax pause"), /⏸ <b>Indodax buying is paused\.<\/b>[\s\S]*is not answering right now[\s\S]*\/indodax resume/);
  assert.equal((await signals()).paused, true);
  assert.equal((await status()).paused, true);
  assert.equal((await storage().get("state")).settings.indodaxPaused, true);

  // The sender reports, not having read it yet; then it reports that it has.
  await post(indodaxReport());
  assert.match(await say("/indodax"), /⏸ <b>Buying is paused from Telegram\.<\/b>[\s\S]*The sender has not read this yet\. It asks once a minute\./);
  await post(indodaxReport({ paused: true }));
  const read = await say("/indodax");
  assert.match(read, /Buying is paused from Telegram/);
  assert.equal(read.includes("has not read this yet"), false);
  assert.match(await say("/indodax PAUSE"), /Indodax buying is paused[\s\S]*reads this within a minute/, "the word is read in any case");

  // A guess does not allow buying again either.
  assert.match(await say("/indoda resume"), /Did you mean <code>\/indodax resume<\/code>\? Nothing was done/);
  assert.match(await say("indodax resume"), /Did you mean <code>\/indodax resume<\/code>\? Nothing was done/);
  assert.equal((await signals()).paused, true);

  assert.equal(await say("/indodax resume"), "▶️ <b>Indodax buying is allowed again.</b> The sender on your PC reads this within a minute.");
  assert.equal((await signals()).paused, false);
  assert.equal((await status()).paused, false);
  assert.match(await say("/indodax"), /▶️ Buying is allowed again\. The sender reads that within a minute\./);
  await post(indodaxReport());
  assert.equal((await say("/indodax")).includes("allowed again"), false);

  // Any other word after /indodax changes nothing and shows the copies.
  assert.match(await say("/indodax stop"), /<b>Indodax<\/b> · practice/);
  assert.equal((await signals()).paused, false);

  // Resuming in real money says so, and says when the key was never checked.
  await post(indodaxReport({ mode: "real", keys: true }));
  await say("/indodax pause");
  assert.match(await say("/indodax resume"), /REAL MONEY<\/b> mode: the next copy is bought with your own rupiah, Rp50\.000 per buy[\s\S]*has not passed the check on the PC/);
  assert.match(await say("/help"), /\/pause no new buys \(what you hold is still watched and sold\) · \/resume allows buying again/);
});

test("indodax: a sender that goes quiet with real money in play is told once, and so is its return", async () => {
  const { call, pair, round, now } = await harness();
  await pair();
  const { bridgeKey } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  const post = (body) => call("POST", "/v1/indodax/report", { headers: { "X-Indodax-Key": bridgeKey }, body });
  const alerts = (text) => (text.match(/I have not heard from the sender on your PC/g) || []).length;
  const eth = { symbol: "ETHUSDT", pair: "eth_idr", real: true, quantity: 0.001, spent: 50000, price: 50000000, now: 50000000, value: 50000, openedAt: now() };

  // Practice with nothing real open: silence is not an alarm, however long it lasts.
  await post(indodaxReport());
  assert.equal(alerts(await round()), 0);
  now.advance(4 * TICK_MS);
  assert.equal(alerts(await round()), 0);

  // Real mode with a real copy open.
  await post(indodaxReport({ mode: "real", keys: true, checked: true, positions: [eth] }));
  const status = (await call("GET", "/v1/status")).body.indodax;
  assert.deepEqual(
    { ...status, lastReportAt: "x" },
    { configured: true, lastReportAt: "x", mode: "real", paused: false, keys: true, checked: true, tripped: false, openCopies: 1, realOpen: 1 },
  );
  assert.equal(JSON.stringify(status).includes("ETH"), false, "the public status names no coin");
  assert.equal(JSON.stringify(status).includes("50000"), false, "and shows no amount");

  now.advance(TICK_MS);
  assert.equal(alerts(await round()), 0, "five minutes is not yet a silence");
  now.advance(TICK_MS + 1000);
  const told = await round();
  assert.equal(alerts(told), 1);
  assert.match(told, /<b>1 open copy is REAL MONEY\.<\/b> Start the sender again, or sell at Indodax yourself\./);
  assert.match(told, /nothing is sold either/);
  now.advance(TICK_MS);
  assert.equal(alerts(await round()), 0, "one silence is one message");
  now.advance(6 * TICK_MS);
  assert.equal(alerts(await round()), 0);

  // The sender comes back: said first, once.
  const back = await post(indodaxReport({ mode: "real", keys: true, checked: true, positions: [eth] }));
  assert.equal(back.body.told, 1);
  const again = await post(indodaxReport({ mode: "real", keys: true, checked: true, positions: [eth] }));
  assert.equal(again.body.told, 0);

  // A second silence is told again; back in practice with the real copy still open counts too.
  await post(indodaxReport({ positions: [eth] }));
  now.advance(2 * TICK_MS + 1000);
  assert.equal(alerts(await round()), 1);
});

test("indodax: a PC that sleeps and wakes with nothing real open is one message a day, and none while buying is paused", async () => {
  const { call, pair, round, say, now } = await harness();
  await pair();
  const { bridgeKey } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  const post = (body) => call("POST", "/v1/indodax/report", { headers: { "X-Indodax-Key": bridgeKey }, body });
  const alerts = (text) => (text.match(/I have not heard from the sender on your PC/g) || []).length;
  const real = () => indodaxReport({ mode: "real", keys: true, checked: true });
  const DAY = 24 * 60 * 60 * 1000;

  // Six times: a quarter of an hour asleep, then awake for one report.
  const night = async () => {
    let told = 0;
    let back = 0;
    for (let wake = 0; wake < 6; wake++) {
      now.advance(3 * TICK_MS + 1000);
      told += alerts(await round());
      back += (await post(real())).body.told;
    }
    return { told, back };
  };
  await post(real());
  assert.deepEqual(await night(), { told: 1, back: 1 }, "the first silence and its return, then quiet");

  // A day later it may be said once more.
  now.advance(DAY);
  await post(real());
  assert.deepEqual(await night(), { told: 1, back: 1 });

  // Buying paused, nothing held: the sleeping PC is not told at all, however long it goes on.
  now.advance(DAY);
  await post(real());
  assert.match(await say("/indodax pause"), /paused/i);
  assert.deepEqual(await night(), { told: 0, back: 0 });
  now.advance(DAY);
  assert.equal(alerts(await round()), 0);

  // Allowed again: the next silence is told.
  await post(real());
  await say("/indodax resume");
  await say("/indodax resume");
  const after = await night();
  assert.equal(after.told, 1);
});

test("indodax: the message that the sender is back reaches the owner", async () => {
  const { call, pair, round, sent, now } = await harness();
  await pair();
  const { bridgeKey } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  const post = (body) => call("POST", "/v1/indodax/report", { headers: { "X-Indodax-Key": bridgeKey }, body });
  await post(indodaxReport({ mode: "real", keys: true, checked: true }));
  await round();
  now.advance(2 * TICK_MS + 1000);
  assert.match(await round(), /I have not heard from the sender[\s\S]*No real copy is open, so nothing of yours is at risk right now\./);

  const before = sent.length;
  await post(indodaxReport({ mode: "real", keys: true, checked: true }));
  const texts = sent.slice(before).filter((entry) => entry.method === "sendMessage");
  assert.equal(texts.length, 1);
  assert.equal(texts[0].chat_id, OWNER);
  assert.equal(texts[0].text, "✅ <b>Indodax: the sender on your PC is back.</b> It reports again: nothing open. /indodax shows it.");
});

test("indodax in real money: practice messages stop, the report is complete, and the phone page and desktop routes are private", async () => {
  const { call, page, pair, say, round, now, sent } = await harness();
  await pair();
  now.advance(TICK_MS);
  await round();
  const { bridgeKey } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  const key = { "X-Indodax-Key": bridgeKey };
  const post = (body) => call("POST", "/v1/indodax/report", { headers: key, body });
  const real = indodaxReport({
    mode: "real",
    keys: true,
    checked: true,
    orderIdr: 20000,
    maxOpen: 1,
    cash: 50000,
    market: [{ coin: "btc", bid: 1650000000, ask: 1651000000 }],
    closed: [{ symbol: "BTCUSDT", real: true, quantity: 0.000012, spent: 20000, received: 20900, boughtAt: now() - 7200000, at: now() - 3600000, how: "sold" }],
    result: { practice: 0, real: 900 },
  });
  assert.equal((await post(real)).status, 200);

  // The day turns: one message, the full Indodax report, and no word about pretend money.
  now.advance(24 * 60 * 60 * 1000);
  assert.equal((await post(real)).status, 200);
  const morning = await round();
  assert.match(morning, /REAL MONEY/);
  assert.match(morning, /Free rupiah[^\n]*Rp50\.000/);
  assert.match(morning, /Rp1\.650\.000\.000/, "the market it trades is in the report");
  assert.match(morning, /sold[^\n]*for Rp20\.900 · \+Rp900/, "and so is the history");
  assert.match(morning, /At Indodax you hold no BTC: the strategy bought it earlier/, "a coin held only in practice is explained");
  assert.equal(/pretend|practice money|Daily summary/i.test(morning), false, morning);

  // Buying paused with nothing held: the next mornings bring no report. Allowed again: it is back.
  assert.match(await say("/indodax pause"), /paused/i);
  now.advance(24 * 60 * 60 * 1000);
  assert.equal((await post(real)).status, 200);
  assert.equal(await round(), "", "the account rests: the day turns without a message");
  now.advance(24 * 60 * 60 * 1000);
  assert.equal(await round(), "", "also when the sender is not heard from");
  assert.equal((await post(real)).status, 200);
  await say("/indodax resume");
  await say("/indodax resume");
  now.advance(24 * 60 * 60 * 1000);
  assert.equal((await post(real)).status, 200);
  assert.match(await round(), /REAL MONEY/, "buying allowed again: the daily report is sent again");

  // Each part can be asked for alone, by command or in everyday words.
  const full = await say("/report");
  assert.match(full, /Free rupiah/);
  assert.match(full, /Rp1\.650\.000\.000/);
  const holding = await say("/holding");
  assert.match(holding, /Free rupiah[^\n]*Rp50\.000/);
  assert.match(holding, /No coin\. All the money is in rupiah\./);
  assert.match(await say("/analysis"), /Rp1\.650\.000\.000/);
  assert.match(await say("/trades"), /Rp900/);
  assert.match(await say("apa yang saya punya sekarang"), /Free rupiah/);
  assert.match(await say("kenapa belum beli"), /Rp1\.650\.000\.000/);
  assert.match(await say("riwayat"), /Rp900/);
  assert.match(await say("hello there"), /Free rupiah/, "anything else gets the full report");

  // The plan: by command, in everyday words and in the full report. Money put in is the free
  // rupiah less what trading earned so far (50.000 - 900).
  const plan = await say("/plan");
  assert.match(plan, /Indodax: the plan/);
  assert.match(plan, /Money put in: Rp49\.100 · worth now: (<b>)?Rp50\.000/);
  assert.match(plan, /Stage 1 of 3/);
  assert.match(plan, /not a promise/);
  assert.equal(/History/.test(plan), false, "the plan alone, without the history");
  assert.match(await say("what is the target"), /Money put in: Rp49\.100/);
  assert.match(full, /Money put in: Rp49\.100/);
  // A minute in which the PC could not read the balance does not blank the plan...
  const { cash: unread, ...blank } = real;
  assert.equal(unread, 50000);
  now.advance(60 * 1000);
  assert.equal((await post(blank)).status, 200);
  assert.match(await say("/plan"), /Money put in: Rp49\.100/);
  // ...but a balance not read for a quarter of an hour is no longer shown as if it were known.
  now.advance(16 * 60 * 1000);
  assert.equal((await post(blank)).status, 200);
  assert.equal(/Money put in|Free rupiah/.test(await say("/plan")), false);
  assert.equal((await post(real)).status, 200);

  // The sender's own study: nothing yet, then by command, in everyday words and in the full report.
  assert.match(await say("/learn"), /Indodax: what I learned[\s\S]*No study has arrived yet/);
  const study = {
    at: now() - 60000,
    candles: 14700,
    versions: 81,
    order: 20000,
    trades: 213,
    wins: 30,
    perYear: 4600,
    dip: -12000,
    yearUp: 63,
    monthUp: 39,
    unseen: { windows: 8, up: 2, live: 9487, picked: 12899 },
    cost: { assumed: 0.9, measured: null, trades: 0, used: "assumed" },
    challenger: { rules: "averages 30/80/300, RSI 50 to 70, stop 4 ATR", days: 0, trades: 0, lead: 0 },
    verdict: "watch",
  };
  const studied = await post({ ...real, learn: study });
  assert.equal(studied.body.told, 0, "a study that only watches is not a message");
  const learned = await say("/learn");
  assert.match(learned, /Indodax: what I learned/);
  assert.match(learned, /213 trades, 30 of 100 won/);
  assert.match(learned, /keep the rules/);
  assert.match(learned, /never changes the rules or the size of a buy/);
  assert.equal(/History|Money put in/.test(learned), false, "the study alone");
  assert.match(await say("what is your win rate"), /Indodax: what I learned/);
  assert.match(await say("sudah belajar apa"), /Indodax: what I learned/);
  assert.match(await say("how confident are you"), /Indodax: what I learned/);
  assert.match(await say("/report"), /Self-study[\s\S]*\/learn(<\/code>)? tells all of it/);
  assert.match(await say("what is the target"), /Indodax: the plan/, "the plan keeps its own words");
  assert.match(await say("/help"), /\/learn what my own study of the rules found/);
  // A version that earns a review is told once; the rules themselves are never changed from here.
  const earned = { ...real, learn: { ...study, verdict: "review", challenger: { ...study.challenger, days: 95, trades: 9, lead: 3100 } } };
  assert.equal((await post(earned)).body.told, 1);
  assert.equal((await post(earned)).body.told, 0);
  assert.equal((await post(real)).status, 200);

  // The desktop app's routes take the sender's key and nothing else.
  assert.equal((await call("GET", "/v1/indodax/view")).status, 403);
  assert.equal((await call("GET", "/v1/indodax/view", { headers: { "X-Indodax-Key": "wrong" } })).status, 403);
  const seen = await call("GET", "/v1/indodax/view", { headers: key });
  assert.equal(seen.status, 200);
  assert.equal(seen.body.report.cash, 50000);
  assert.equal(seen.body.report.mode, "real");
  assert.equal((await call("POST", "/v1/indodax/pause", { body: { paused: true } })).status, 403);
  assert.equal((await call("GET", "/v1/status")).body.indodax.paused, false);
  assert.equal((await call("POST", "/v1/indodax/pause", { headers: key, body: { paused: true } })).status, 200);
  assert.equal((await call("GET", "/v1/status")).body.indodax.paused, true);
  assert.equal((await call("POST", "/v1/indodax/pause", { headers: key, body: { paused: "yes" } })).status, 400, "only true or false");
  assert.equal((await call("POST", "/v1/indodax/pause", { headers: key, body: { paused: false } })).status, 200);
  assert.equal((await call("GET", "/v1/status")).body.indodax.paused, false);

  // The phone page: a private link from /phone, read-only, and a new link switches the old one off.
  const linkOf = (text) => text.match(/https:\/\/[^\s<]+\/v1\/indodax\/phone\?k=[A-Za-z0-9_-]+/)[0].replace(/^https:\/\/[^/]+/, "");
  const first = linkOf(await say("/phone"));
  const shown = await page(first);
  assert.equal(shown.status, 200);
  assert.match(shown.text, /REAL MONEY/);
  assert.match(shown.text, /Rp50\.000/);
  assert.match(shown.text, /<h1>TradeBot · Indodax<\/h1>/, "the page opens with the glance, not with the long report");
  assert.match(shown.text, /<span>Free rupiah<\/span>/);
  assert.equal(/<(a|button|form|input|script)[\s>]/i.test(shown.text), false, "read-only: nothing to press");
  assert.equal(shown.text.includes(bridgeKey), false, "the page never carries the sender's key");
  assert.equal((await page("/v1/indodax/phone?k=wrong")).status, 403);
  assert.equal((await page("/v1/indodax/phone")).status, 403);
  const second = linkOf(await say("/phone"));
  assert.notEqual(second, first);
  assert.equal((await page(first)).status, 403, "the old link is dead");
  assert.equal((await page(second)).status, 200);

  // Added to the iPhone's home screen it opens like an app: its own name, its own icon, no browser bars.
  assert.match(shown.text, /<meta name="apple-mobile-web-app-capable" content="yes">/);
  assert.match(shown.text, /<meta name="apple-mobile-web-app-title" content="TradeBot">/);
  assert.match(shown.text, /<link rel="apple-touch-icon" href="\/v1\/indodax\/phone-icon\.png">/);
  const icon = await page("/v1/indodax/phone-icon.png");
  assert.equal(icon.status, 200);
  assert.equal(icon.text.slice(1, 4), "PNG", "a picture, and no key is needed for it");
  assert.match((await page("/v1/indodax/phone?k=wrong")).text, /Phone in the TradeBot window/);

  // The desktop app shows the link as a QR code. It asks with the sender's key: is my link still the
  // live one (changes nothing), or make a new one (the one before stops working, and the owner is told).
  const keyOf = (link) => link.split("?k=")[1];
  const ask = (body, headers = key) => call("POST", "/v1/indodax/phone-link", { headers, body });
  assert.equal((await ask({ fresh: true }, {})).status, 403);
  assert.equal((await ask({ fresh: true }, { "X-Indodax-Key": "wrong" })).status, 403);
  assert.equal((await ask({})).status, 400, "it must say what it wants");
  assert.deepEqual((await ask({ check: keyOf(second) })).body, { ok: true, live: true });
  assert.deepEqual((await ask({ check: keyOf(first) })).body, { ok: true, live: false });
  assert.deepEqual((await ask({ check: "" })).body, { ok: true, live: false });
  assert.equal((await page(second)).status, 200, "asking changes nothing");
  const before = sent.length;
  const made = await ask({ fresh: true });
  assert.equal(made.status, 200);
  assert.match(made.body.link, /^https:\/\/trade-bot\.test\/v1\/indodax\/phone\?k=[0-9a-f]{48}$/);
  const third = made.body.link.replace(HOST, "");
  assert.equal((await page(second)).status, 403, "the link from Telegram is dead now");
  assert.equal((await page(third)).status, 200);
  const told = sent.slice(before).filter((entry) => entry.method === "sendMessage").map((entry) => entry.text).join("\n");
  assert.match(told, /new link to your live page was made in the TradeBot window/);
  assert.equal(told.includes(keyOf(third)), false, "the link itself goes to the PC only");

  // A phone whose network blocks this address gets the page through GitHub: the PC fetches a copy
  // with the sender's key. No link is made or switched off by that, and nobody is messaged.
  assert.equal((await call("GET", "/v1/indodax/phone-copy")).status, 403);
  assert.equal((await call("GET", "/v1/indodax/phone-copy", { headers: { "X-Indodax-Key": "wrong" } })).status, 403);
  assert.equal((await call("GET", `/v1/indodax/phone-copy?k=${keyOf(third)}`)).status, 403, "the phone link's key is not the sender's key");
  assert.equal((await call("GET", "/v1/indodax/phone-copy", { headers: { "X-Indodax-Key": keyOf(third) } })).status, 403);
  const quiet = sent.length;
  const copy = await call("GET", "/v1/indodax/phone-copy", { headers: key });
  assert.equal(copy.status, 200);
  assert.equal(copy.body.ok, true);
  assert.match(copy.body.page, /^<!doctype html>/);
  assert.match(copy.body.page, /REAL MONEY/);
  assert.match(copy.body.page, /<span>Free rupiah<\/span><strong>Rp50\.000<\/strong>/);
  assert.match(copy.body.page, /<p class="copy">Copy made /);
  assert.equal(copy.body.page.includes("http-equiv"), false, "a copy does not reload itself");
  assert.equal(copy.body.page.includes(bridgeKey), false, "the copy never carries the sender's key");
  assert.equal(copy.body.page.includes(keyOf(third)), false, "nor the phone link");
  assert.equal(sent.length, quiet, "fetching a copy sends no message");
  assert.equal((await page(third)).status, 200, "and the phone link still works");
  assert.match(await say("/phone"), /cannot open the page \(HSTS, or not private\)\? Then its network blocks this address/);
});

test("indodax in real money: every command is about the real account, and nothing is said about practice", async () => {
  const { call, pair, say, tap, round, now, sent, storage, twinConnect, twinSay } = await harness();
  await pair();
  now.advance(TICK_MS);
  await round(); // the book buys BTC here, before the sender is in real mode
  const { bridgeKey } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  const key = { "X-Indodax-Key": bridgeKey };
  const post = (body) => call("POST", "/v1/indodax/report", { headers: key, body });
  const wanted = async () => (await call("GET", "/v1/indodax/signals", { headers: key })).body.wanted.map((item) => item.symbol);
  const book = async () => (await storage().get("state"));
  const real = indodaxReport({ mode: "real", keys: true, checked: true, orderIdr: 20000, maxOpen: 1, cash: 50000, market: [{ coin: "btc", bid: 1650000000, ask: 1651000000 }] });
  assert.equal((await post(real)).status, 200);
  const heard = [];
  const ask = async (text) => {
    const answer = await say(text);
    heard.push(`${text} -> ${answer}`);
    return answer;
  };

  // /status is the real account: the sender's own numbers, and what happens next.
  const status = await ask("/status");
  assert.match(status, /Indodax: status<\/b> · ⚠️ <b>REAL MONEY/);
  assert.match(status, /Free rupiah at Indodax: <b>Rp50\.000<\/b> · enough for 2 buys of Rp20\.000/);
  assert.match(status, /No coin\. All the money is in rupiah\./);
  assert.match(status, /Result so far: <b>REAL<\/b> Rp0/);
  assert.match(status, /Next: I judge each coin when the 4h candle closes/);
  assert.match(status, /Last heard from the sender/);
  assert.match(status, /\/report has everything/);
  assert.equal(/History|Money put in|Self-study/.test(status), false, "short: the long parts stay in /report");
  assert.match(await ask("status"), /I read that as \/status[\s\S]*Indodax: status/);
  assert.match(await ask("/stats"), /I read \/stats as \/status[\s\S]*Indodax: status/);
  assert.match(await ask("/indodax"), /Indodax: status/);
  assert.match(await ask("/live"), /Indodax: status/);

  // /help and /start tell how the real money is traded, with the commands that are about it.
  for (const word of ["/help", "/start"]) {
    const help = await ask(word);
    assert.match(help, /REAL MONEY<\/b> at Indodax/);
    assert.match(help, /buys Rp20\.000 of the coin at Indodax/);
    assert.match(help, /\/status the real account in short/);
    assert.match(help, /Buying by hand \(\/buy\) is off/);
    assert.equal(/\/reset|\/risk|\/backtest|\/live/.test(help), false, help);
  }

  // The book's own views give way to the real ones.
  assert.match(await ask("/signals"), /Indodax: market and signals[\s\S]*Rp1\.650\.000\.000/);
  assert.match(await ask("/history"), /Indodax: history[\s\S]*No real trade is finished yet\./);
  assert.match(await ask("/backtest BTC"), /Indodax: what I learned/);

  // Nothing is bought, resized or erased by hand.
  const before = await book();
  assert.deepEqual(Object.keys(before.portfolio.positions), ["BTCUSDT"]);
  assert.match(await ask("/buy ETH 2jt"), /Nothing was bought\. Buying by hand is off while real money is on[\s\S]*Rp20\.000 per buy/);
  assert.match(await ask("/buy"), /Nothing was bought/);
  assert.match(await ask("/bu ETH"), /Nothing was bought/, "a near miss is refused the same way");
  assert.match(await ask("/risk 5"), /Nothing was changed\.[\s\S]*Rp20\.000 per buy, at most 1 open/);
  assert.match(await ask("/reset 100jt"), /Nothing was erased\. Your Indodax account cannot be reset from here/);
  assert.equal(sent.filter((entry) => entry.method === "sendMessage").pop().reply_markup, undefined, "no button to start over");
  const pressed = await tap("reset:10000", "Start over?");
  assert.match(pressed[0].text, /Nothing was erased/);
  const after = await book();
  assert.deepEqual(after.portfolio, before.portfolio);
  assert.equal(after.settings.riskPct, before.settings.riskPct);
  assert.equal(after.trades.length, before.trades.length);

  // /pause and /resume are the one switch the sender reads; /resume also lifts an older pause.
  assert.match(await ask("/pause"), /⏸ <b>Indodax buying is paused\.<\/b>[\s\S]*\/resume allows buying again\./);
  assert.equal((await call("GET", "/v1/status")).body.indodax.paused, true);
  assert.equal((await book()).settings.paused, false);
  assert.match(await ask("/status"), /Next: Buying is paused, so nothing is bought\.[\s\S]*⏸ Buying is paused\. \/resume allows it again\./);
  const older = await book();
  older.settings.paused = true;
  await storage().put("state", older);
  assert.match(await ask("/resume"), /▶️ <b>Indodax buying is allowed again\.<\/b>[\s\S]*REAL MONEY<\/b> mode/);
  assert.equal((await call("GET", "/v1/status")).body.indodax.paused, false);
  assert.equal((await book()).settings.paused, false);
  assert.match(await ask("pause"), /Did you mean <code>\/pause<\/code>\? Nothing was done/, "a guess never stops or allows buying");

  // /sell is about coins held at Indodax. With none, nothing is done, whatever the book holds.
  assert.match(await ask("/sell BTC"), /You hold no coin at Indodax right now, so there is nothing to sell\. Nothing was done/);
  assert.match(await ask("/sell all"), /You hold no coin at Indodax right now/);
  assert.deepEqual(await wanted(), ["BTCUSDT"]);
  const holding = { ...real, cash: 30000, positions: [{ symbol: "BTCUSDT", pair: "btc_idr", real: true, quantity: 0.000012, spent: 20000, price: 1651000000, now: 1650000000, value: 19988, openedAt: now() - 60000 }] };
  assert.equal((await post(holding)).status, 200);
  assert.match(await ask("/status"), /<b>BTC<\/b> · <b>REAL MONEY<\/b>[\s\S]*Next: You hold 1 coin at Indodax, the most at one time/);
  assert.match(await ask("/sell"), /Say what to sell: <code>\/sell BTC<\/code> or <code>\/sell all<\/code>\. At Indodax you hold: BTC\./);
  assert.match(await ask("/sell ETH"), /You hold no ETH at Indodax, so nothing was sold\. You hold: BTC\./);
  assert.deepEqual(await wanted(), ["BTCUSDT"]);
  const selling = await ask("/sell BTC");
  assert.match(selling, /Selling BTC at Indodax<\/b> · ⚠️ <b>REAL MONEY<\/b>\nThe sender on your PC sells it within about a minute/);
  assert.match(selling, /\/pause stops new buys/);
  assert.deepEqual(await wanted(), [], "the sender now sells it");
  assert.match(await ask("/sell all"), /Selling BTC at Indodax/, "asked again before the sender has sold: still on its way");

  // Not one answer mentions practice or pretend money.
  for (const word of ["/report", "/holding", "/analysis", "/headsup", "when will you buy", "/trades", "/plan", "/learn", "/auto", "/watchlist", "hello there", "/nonsense"]) await ask(word);
  for (const line of heard) assert.equal(/pretend|practice/i.test(line), false, line);

  // The command menu in Telegram follows: only what is about the real account.
  const menu = sent.filter((entry) => entry.method === "setMyCommands").pop().commands.map((entry) => entry.command);
  assert.deepEqual(menu, ["status", "report", "holding", "analysis", "headsup", "trades", "plan", "learn", "phone", "pause", "resume", "sell", "auto", "help"]);
  const menus = sent.filter((entry) => entry.method === "setMyCommands").length;
  await ask("/status");
  assert.equal(sent.filter((entry) => entry.method === "setMyCommands").length, menus, "set once, not with every message");

  // The twin's bot showed the practice twin: it now says so and points at the real account.
  await twinConnect();
  const twin = await twinSay("/status");
  assert.match(twin, /This bot is retired/);
  assert.match(twin, /open @juwen_trade_bot and send \/status/);
  assert.equal(/Rp|\$/.test(twin), false, "no practice numbers");

  // Back in practice, the book is shown again and the full menu returns.
  assert.equal((await post(indodaxReport())).status, 200);
  assert.match(await say("/status"), /Practice account/);
  assert.ok(sent.filter((entry) => entry.method === "setMyCommands").pop().commands.some((entry) => entry.command === "reset"));
  assert.match(await twinSay("/help"), /How this bot works/);
});

test("indodax in real money, ask mode: the offer and its approval are about the real buy", async () => {
  const { call, pair, say, tap, round, sent } = await harness();
  await pair();
  assert.match(await say("/auto off"), /I ask you before every buy/);
  const { bridgeKey } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  const key = { "X-Indodax-Key": bridgeKey };
  const real = indodaxReport({ mode: "real", keys: true, checked: true, orderIdr: 20000, maxOpen: 1, cash: 50000, market: [{ coin: "btc", bid: 1650000000, ask: 1651000000 }] });
  assert.equal((await call("POST", "/v1/indodax/report", { headers: key, body: real })).status, 200);

  const offer = await round();
  assert.match(offer, /Buy BTC at Indodax\?<\/b> · ⚠️ <b>REAL MONEY<\/b>\nRp20\.000 of your own rupiah, at about Rp1\.651\.000\.000 per coin/);
  assert.match(offer, /Stop: it is sold if the Indodax price falls 8% under the price paid/);
  assert.match(offer, /Why: /);
  assert.match(offer, /Approving lets the sender on your PC buy it within about a minute/);
  assert.equal(/pretend|practice|of the account/i.test(offer), false, offer);
  const keyboard = sent.filter((entry) => entry.method === "sendMessage").pop().reply_markup.inline_keyboard;
  assert.deepEqual(keyboard[0].map((button) => button.callback_data), ["ok:BTCUSDT", "no:BTCUSDT"]);

  // Paused: an approval buys nothing, and the offer is not used up.
  await say("/pause");
  const round2 = await tap("ok:BTCUSDT", "Buy BTC at Indodax?");
  assert.match(round2[0].text, /Nothing was bought: buying is paused/);
  assert.deepEqual((await call("GET", "/v1/indodax/signals", { headers: key })).body.wanted, []);
});

test("indodax in real money, ask mode: approving tells the real buy, and a skip offers no buy by hand", async () => {
  const { call, pair, say, tap, round } = await harness();
  await pair();
  await say("/auto off");
  const { bridgeKey } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  const key = { "X-Indodax-Key": bridgeKey };
  const real = indodaxReport({ mode: "real", keys: true, checked: true, orderIdr: 20000, maxOpen: 1, cash: 50000, market: [{ coin: "btc", bid: 1650000000, ask: 1651000000 }] });
  assert.equal((await call("POST", "/v1/indodax/report", { headers: key, body: real })).status, 200);
  await round();

  // The first message in real mode also sets the short menu; that call is not part of the answer.
  const approved = (await tap("ok:BTCUSDT", "Buy BTC at Indodax?")).filter((entry) => entry.method !== "setMyCommands");
  assert.deepEqual(approved.map((entry) => entry.method), ["answerCallbackQuery", "editMessageText", "sendMessage"]);
  assert.match(approved[0].text, /Approved BTC\. The sender on your PC buys it at Indodax\./);
  assert.match(approved[1].text, /Approved \d\d:\d\d WIB: the sender on your PC buys it at Indodax within about a minute/);
  assert.match(approved[2].text, /Approved BTC<\/b> · ⚠️ <b>REAL MONEY<\/b>[\s\S]*Rp20\.000 of your own rupiah\. I tell you when it is bought\./);
  for (const entry of approved) assert.equal(/pretend|practice/i.test(entry.text), false, entry.text);
  assert.deepEqual((await call("GET", "/v1/indodax/signals", { headers: key })).body.wanted.map((item) => item.symbol), ["BTCUSDT"]);

  const skipped = await tap("no:ETHUSDT", "Buy ETH at Indodax?");
  assert.equal(/\/buy/.test(skipped.map((entry) => entry.text).join("\n")), false);
});

test("indodax in real money: the heads-up reaches Telegram before a buy, on request, and when the sender's stop is close", async () => {
  const { call, pair, say, round, now, scene, sent, storage } = await harness();
  scene.BTCUSDT.trend = "down"; // nothing is bought while the market falls
  await pair();
  now.advance(TICK_MS);
  await round();
  const { bridgeKey } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  const key = { "X-Indodax-Key": bridgeKey };
  const told = async (body) => {
    const before = sent.length;
    assert.equal((await call("POST", "/v1/indodax/report", { headers: key, body })).status, 200);
    return sent.slice(before).filter((entry) => entry.method === "sendMessage").map((entry) => entry.text).join("\n---\n");
  };
  const real = (extra = {}) => indodaxReport({ mode: "real", keys: true, checked: true, orderIdr: 20000, maxOpen: 1, cash: 50000, market: [{ coin: "btc", bid: 1650000000, ask: 1651000000 }], ...extra });
  await told(real());

  // Far from a buy: /headsup says so, with the price it needs and an estimate that is called one.
  const far = await say("/headsup");
  assert.match(far, /Indodax: heads-up<\/b> · ⚠️ <b>REAL MONEY/);
  assert.match(far, /<b>BTC<\/b>\n⚪ Heads-up: no buy/);
  assert.match(far, /Earliest by my estimate: /);
  assert.match(far, /When I tell you by myself/);
  assert.match(await say("when will you buy"), /I read that as \/headsup[\s\S]*Indodax: heads-up/);
  assert.match(await say("kapan beli"), /Indodax: heads-up/);
  assert.match(await say("why no buy yet"), /Indodax: market and signals/, "why is still answered by the analysis");

  // The market turns up. Hours before the close nothing is sent; in the last hour the sign comes, once.
  scene.BTCUSDT.trend = "up";
  now.advance(TICK_MS);
  assert.equal(await round(), "");
  now.advance(3 * 60 * 60 * 1000);
  await told(real()); // the sender is alive
  const sign = await round();
  assert.match(sign, /Heads-up: a BTC buy looks likely at 15:00 WIB<\/b> · ⚠️ <b>REAL MONEY<\/b>/);
  assert.match(sign, /closes in 40 minutes/);
  assert.match(sign, /the sender on your PC buys Rp20\.000 of BTC at Indodax within about a minute/);
  assert.equal(/practice|pretend/i.test(sign), false);
  assert.equal(sign.includes("---"), false, "one message");
  assert.deepEqual((await storage().get("state")).portfolio.positions, {}, "a sign buys nothing");
  now.advance(TICK_MS);
  assert.equal(await round(), "");
  assert.match(await say("/headsup"), /🟢 Heads-up: a buy looks likely at 15:00 WIB/);
  // The desktop app reads the same heads-up as data.
  const view = (await call("GET", "/v1/indodax/view", { headers: key })).body;
  assert.equal(view.signals[0].soon.level, "likely");
  assert.match(view.signals[0].soon.lines[0], /a buy looks likely/);

  // The sender's own stop: told once when the Indodax price is close to it.
  const paid = 1650000000;
  const held = (price) => real({ cash: 30000, positions: [{ symbol: "BTCUSDT", pair: "btc_idr", real: true, quantity: 0.0000121, spent: 20000, price: paid, now: price, value: 20000, openedAt: now() - 60000 }] });
  await told(held(paid)); // bought: far above the stop
  const near = await told(held(paid * 0.92 * 1.015));
  assert.match(near, /Heads-up: BTC is close to the sender's stop<\/b> · <b>REAL MONEY<\/b>/);
  assert.match(near, /1\.5% above the stop at Rp1\.518\.000\.000/);
  assert.equal(await told(held(paid * 0.92 * 1.012)), "", "told once");
  assert.equal(Object.keys((await storage().get("indodax")).stopTold).length, 1);
  assert.equal(await told(held(paid)), "", "well clear again");
  assert.deepEqual((await storage().get("indodax")).stopTold, {});
});

// ---------------------------------------------------------------- the other rules on practice money

const RUPIAH = ["https://api.coingecko.com/", () => reply({ tether: { idr: 16000 } })];
const candleCalls = (fetch, interval) => fetch.calls.filter((entry) => entry.url.startsWith(`https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=${interval}`)).length;

test("practice rules: they run next to the rules that trade, and are never a signal or a message", async () => {
  const { call, pair, round, now, scene, sent, storage, fetch } = await harness({ routes: [RUPIAH] });
  const { bridgeKey } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  const signals = async () => (await call("GET", "/v1/indodax/signals", { headers: { "X-Indodax-Key": bridgeKey } })).body;
  await pair();
  assert.equal((await call("GET", "/v1/status")).body.slow, null, "nothing before the first round");
  assert.match(await round(), /Bought BTC/);

  // The first round starts the three pots and judges the last finished day and candle.
  const first = await storage().get("slow");
  assert.equal(first.startedAt, now());
  assert.equal(first.judged, Date.UTC(2026, 0, 15));
  assert.equal(first.rule.wanted, 1, "a calm climb");
  assert.deepEqual([first.slow, first.live, first.noTrail].map((pot) => pot.trades.length), [1, 1, 1], "all three pots bought");
  assert.equal(first.price, (await storage().get("state")).marks.BTCUSDT.price * 16000, "in rupiah");
  assert.deepEqual((await call("GET", "/v1/status")).body.slow, {
    startedAt: now(),
    judgedAt: Date.UTC(2026, 0, 15),
    holding: true,
    trades: 1,
    endedAt: null,
    noTrail: { startedAt: now(), judgedAt: Date.UTC(2026, 0, 15, 4), holding: true, trades: 1 },
  });

  // Every round follows the price. The daily prices are asked for once a day, and the four-hour ones
  // once more than the agent does itself, only when a candle has closed.
  assert.deepEqual([candleCalls(fetch, "1d"), candleCalls(fetch, "4h")], [1, 2]);
  now.advance(TICK_MS);
  await round();
  assert.equal((await storage().get("slow")).at, now());
  assert.deepEqual([candleCalls(fetch, "1d"), candleCalls(fetch, "4h")], [1, 3]);
  now.advance(24 * 60 * 60 * 1000);
  await round();
  const nextDay = await storage().get("slow");
  assert.deepEqual([nextDay.judged, nextDay.noTrail.judged], [Date.UTC(2026, 0, 16), Date.UTC(2026, 0, 16, 4)]);
  assert.deepEqual([candleCalls(fetch, "1d"), candleCalls(fetch, "4h")], [2, 5]);

  // The sender is told what the practice account holds and nothing else, also when the pots differ.
  // A fall of 6% is under the trailing stop and above the sender's own stop.
  assert.deepEqual((await signals()).wanted.map((item) => item.symbol), ["BTCUSDT"]);
  scene.BTCUSDT.drop = 0.06;
  now.advance(TICK_MS);
  assert.match(await round(), /stop hit/);
  const apart = await storage().get("slow");
  assert.ok(apart.slow.btc > 0, "the slower rule still holds its pretend Bitcoin");
  assert.equal(apart.live.btc, 0, "the pot with the rules that trade sold with them");
  assert.ok(apart.noTrail.btc > 0, "the same rules without the trailing stop still hold");
  const told = await signals();
  assert.deepEqual(told.wanted, [], "and the sender is not told to hold any");
  assert.deepEqual(Object.keys(told).sort(), ["at", "fresh", "lastRoundAt", "ok", "paused", "wanted"]);
  assert.equal(/slower rule|three rules|without the trailing/i.test(JSON.stringify(sent)), false, "no message is about them");

  // The day the slower rule crossed its stop line is in the status too.
  apart.slow.ended = { at: now(), why: "dip" };
  await storage().put("slow", apart);
  assert.equal((await call("GET", "/v1/status")).body.slow.endedAt, now());
});

test("practice rules: without a rupiah rate they wait, and daily prices that cannot be read stop nothing", async () => {
  const without = await harness();
  await without.pair();
  await without.round();
  assert.equal(await without.storage().get("slow"), undefined, "no rate, no guessed rupiah");

  let broken = true;
  let late = 0;
  let clock = null;
  const daily = [
    "https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1d",
    () => (broken ? reply({ msg: "busy" }, { status: 503 }) : reply(binanceRows(makeCandles({ now: clock() - late, timeframeMs: TIMEFRAMES["1d"].ms, count: 110, trend: "down" })))),
  ];
  const { call, pair, round, now, storage } = await harness({ routes: [RUPIAH, daily] });
  clock = now;
  await pair();
  assert.match(await round(), /Bought BTC/, "the round itself is not touched");
  const waiting = await storage().get("slow");
  assert.deepEqual([waiting.judged, waiting.rule, waiting.slow.trades.length], [0, null, 0]);
  assert.deepEqual([waiting.live.trades.length, waiting.noTrail.trades.length], [1, 1], "the other pots do not wait for it");
  const status = (await call("GET", "/v1/status")).body;
  assert.equal(status.running, true, "the next round is set");
  assert.deepEqual([status.slow.judgedAt, status.slow.noTrail.judgedAt], [null, Date.UTC(2026, 0, 15, 4)]);

  // Prices that end two days ago miss the day that has just closed: that is no answer either.
  broken = false;
  late = 2 * TIMEFRAMES["1d"].ms;
  now.advance(TICK_MS);
  await round();
  assert.equal((await storage().get("slow")).judged, 0);

  late = 0;
  now.advance(TICK_MS);
  await round();
  const read = await storage().get("slow");
  assert.equal(read.judged, Date.UTC(2026, 0, 15), "the next round asked again");
  assert.deepEqual([read.rule.wanted, read.slow.trades.length], [0, 0], "a falling price: it stays in rupiah");
});

test("practice rules: candles that cannot be read stop neither the round nor the slower rule", async () => {
  // In a round the agent reads the four-hour candles first and these rules after it.
  let clock = null;
  let left = 1; // the reads that still work
  const candles = [
    "https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=4h",
    () => (left-- > 0 ? reply(binanceRows(makeCandles({ now: clock(), timeframeMs: TIMEFRAMES["4h"].ms, count: 300, trend: "up" }))) : reply({ msg: "busy" }, { status: 503 })),
  ];
  const { call, pair, round, now, storage } = await harness({ routes: [RUPIAH, candles] });
  clock = now;
  await pair();
  assert.match(await round(), /Bought BTC/, "the round itself is not touched");
  const waiting = await storage().get("slow");
  assert.deepEqual([waiting.noTrail.judged, waiting.noTrail.trades.length], [0, 0]);
  assert.deepEqual([waiting.judged, waiting.slow.trades.length, waiting.live.trades.length], [Date.UTC(2026, 0, 15), 1, 1], "the other two went on");
  assert.equal((await call("GET", "/v1/status")).body.slow.noTrail.judgedAt, null);

  left = 2;
  now.advance(TICK_MS);
  await round();
  const { noTrail } = await storage().get("slow");
  assert.deepEqual([noTrail.judged, noTrail.trades.length], [Date.UTC(2026, 0, 15, 4), 1], "the next round asked again");
});

test("practice rules: a record from before the pot without the trailing stop goes on, and that pot starts next to it", async () => {
  const { call, pair, round, now, storage } = await harness({ routes: [RUPIAH] });
  await pair();
  await round();
  const old = await storage().get("slow");
  delete old.noTrail;
  for (const pot of [old.slow, old.live]) {
    delete pot.startedAt;
    delete pot.peakAt;
  }
  await storage().put("slow", old);
  now.advance(TICK_MS);
  const { slow } = (await call("GET", "/v1/status")).body;
  assert.deepEqual([slow.startedAt, slow.trades, slow.noTrail], [old.startedAt, 1, { startedAt: now(), judgedAt: null, holding: false, trades: 0 }]);
  assert.deepEqual(await storage().get("slow"), old, "looking changes nothing");

  await round();
  const record = await storage().get("slow");
  assert.deepEqual([record.slow.trades, record.live.trades], [old.slow.trades, old.live.trades], "the older pots go on as they were");
  assert.deepEqual([record.startedAt, record.slow.startedAt, record.live.startedAt], [old.startedAt, old.startedAt, old.startedAt]);
  assert.deepEqual([record.noTrail.startedAt, record.noTrail.judged, record.noTrail.trades.length], [now(), Date.UTC(2026, 0, 15, 4), 1]);
});

test("practice rules: the phone page, its copy and the desktop app show the three pots; Telegram does not", async () => {
  const { call, page, pair, round, say } = await harness({ routes: [RUPIAH] });
  await pair();
  await round();
  const { bridgeKey } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  const key = { "X-Indodax-Key": bridgeKey };
  const real = indodaxReport({ mode: "real", keys: true, checked: true, orderIdr: 30000, maxOpen: 1, cash: 51000, market: [{ coin: "btc", bid: 830000000, ask: 831000000 }] });
  assert.equal((await call("POST", "/v1/indodax/report", { headers: key, body: real })).status, 200);

  const link = (await say("/phone")).match(/\/v1\/indodax\/phone\?k=[A-Za-z0-9_-]+/)[0];
  const card = /Three rules on practice money[\s\S]*Three pretend pots of Rp1\.000\.000[\s\S]*Slower rule: [\s\S]*all in Bitcoin · 1 buy, 0 sales[\s\S]*The rules that trade now: [\s\S]*The same without the trailing stop: [\s\S]*all in Bitcoin · 1 buy, 0 sales[\s\S]*Its stop line: /;
  assert.match((await page(link)).text, card);
  assert.match((await call("GET", "/v1/indodax/phone-copy", { headers: key })).body.page, card);
  assert.match((await call("GET", "/v1/indodax/view", { headers: key })).body.text, card);
  for (const question of ["/report", "/status", "/plan", "/learn"]) assert.equal(/slower rule|three rules|pretend/i.test(await say(question)), false, question);
});

// Gate, which is asked how much is traded in every coin of the choice: { BTC: rupiah-free turnover ... }.
// `down` lists the coins it cannot answer for just now, and a coin without a turnover is not listed there.
const gate = (clock, traded, down = []) => [
  "https://api.gateio.ws/api/v4/spot/candlesticks",
  (url) => {
    const query = new URL(url).searchParams;
    const name = query.get("currency_pair").replace("_USDT", "");
    if (down.includes(name)) return reply({ label: "TOO_BUSY", message: "busy" }, { status: 503 });
    if (!traded[name]) return reply({ label: "INVALID_CURRENCY_PAIR", message: "Invalid currency pair" }, { status: 400 });
    const candles = makeCandles({ now: clock(), timeframeMs: TIMEFRAMES[query.get("interval")].ms, count: Number(query.get("limit")), trend: "up" });
    return reply(candles.map((candle) => [String(candle.t / 1000), "0", String(candle.c), String(candle.h), String(candle.l), String(candle.o), String(traded[name])]));
  },
];

test("three coins: they run next to the other rules, and are never a signal or a message", async () => {
  let clock = null;
  const traded = { BTC: 900, ETH: 500, SOL: 300, XRP: 200, DOGE: 100 };
  const { call, page, pair, round, say, now, sent, storage, fetch } = await harness({ routes: [RUPIAH, gate(() => clock(), traded)] });
  clock = now;
  const asked = () => fetch.calls.filter((entry) => entry.url.startsWith("https://api.gateio.ws/") && entry.url.includes("interval=1d")).length;
  const { bridgeKey } = (await call("POST", "/v1/indodax/setup", INDODAX_SETUP)).body;
  const key = { "X-Indodax-Key": bridgeKey };
  await pair();
  await round();
  const first = await storage().get("coins");
  assert.deepEqual([first.startedAt, first.judged, first.month, first.list], [now(), Date.UTC(2026, 0, 15), "2026-01", ["BTC", "ETH", "SOL"]]);
  assert.equal(first.rate, 16000);
  assert.equal(first.rule.up, true, "a calm climb");
  const bought = Object.keys(first.held).length;
  assert.deepEqual((await call("GET", "/v1/status")).body.coins, { startedAt: now(), judgedAt: Date.UTC(2026, 0, 15), holding: bought, trades: first.trades.length });

  // The daily prices are read once a day, and the list is made once a month.
  const after = asked();
  now.advance(TICK_MS);
  await round();
  assert.equal(asked(), after, "nothing more is read that day");
  now.advance(24 * 60 * 60 * 1000);
  await round();
  assert.equal((await storage().get("coins")).judged, Date.UTC(2026, 0, 16));
  assert.ok(asked() - after <= 4, "the slower rule reads one, and this one the coins of its list only");
  now.advance(16 * 24 * 60 * 60 * 1000);
  traded.XRP = 5000;
  await round();
  assert.deepEqual([(await storage().get("coins")).month, (await storage().get("coins")).list], ["2026-02", ["XRP", "BTC", "ETH"]]);

  // Only the report pages have it: the sender is told what the practice account holds, and Telegram nothing.
  const wanted = (await call("GET", "/v1/indodax/signals", { headers: key })).body.wanted.map((item) => item.symbol);
  assert.deepEqual(wanted.sort(), Object.keys((await storage().get("state")).portfolio.positions).sort(), "the coins are no signal");
  assert.equal(wanted.includes("XRPUSDT"), false);
  assert.equal(/three coins|busiest/i.test(JSON.stringify(sent)), false, "no message is about them");
  const real = indodaxReport({ mode: "real", keys: true, checked: true, orderIdr: 30000, maxOpen: 1, cash: 51000, market: [{ coin: "btc", bid: 830000000, ask: 831000000 }] });
  assert.equal((await call("POST", "/v1/indodax/report", { headers: key, body: real })).status, 200);
  const link = (await say("/phone")).match(/\/v1\/indodax\/phone\?k=[A-Za-z0-9_-]+/)[0];
  assert.match((await page(link)).text, /Four rules on practice money[\s\S]*The three busiest coins[\s\S]*follows [\s\S]*XRP, BTC, ETH/);
  assert.equal(/three coins|busiest/i.test(await say("/report")), false);
});

test("three coins: what cannot be read stops nothing else, and the list of last month goes on", async () => {
  let clock = null;
  const traded = { BTC: 900, ETH: 500, SOL: 300 };
  const down = ["ETH"];
  const { call, pair, round, now, storage } = await harness({ routes: [RUPIAH, gate(() => clock(), traded, down)] });
  clock = now;
  await pair();
  assert.match(await round(), /Bought BTC/, "the round itself is not touched");
  assert.equal(await storage().get("coins"), undefined, "a list without one of the big coins would be wrong: no pot yet");
  assert.equal((await storage().get("slow")).slow.trades.length, 1, "the other rules went on");
  assert.equal((await call("GET", "/v1/status")).body.coins, null);

  down.length = 0;
  now.advance(TICK_MS);
  await round();
  const record = await storage().get("coins");
  assert.deepEqual([record.startedAt, record.list], [now(), ["BTC", "ETH", "SOL"]], "the next round asked again");

  // On the first day of the next month one coin cannot be read for the list, but the three can.
  traded.XRP = 9000;
  down.push("DOGE");
  now.advance(17 * 24 * 60 * 60 * 1000);
  await round();
  const next = await storage().get("coins");
  assert.deepEqual([next.month, next.list, next.judged], ["2026-01", ["BTC", "ETH", "SOL"], Date.UTC(2026, 1, 1)]);
  down.length = 0;
  now.advance(24 * 60 * 60 * 1000);
  await round();
  assert.deepEqual([(await storage().get("coins")).month, (await storage().get("coins")).list], ["2026-02", ["XRP", "BTC", "ETH"]]);

  // What it holds is followed every round, also for a coin the agent itself does not watch.
  const holding = await storage().get("coins");
  holding.held = { XRP: { amount: 10, spent: 1000, price: 100, stop: 1e9, goal: 2e9, day: Date.UTC(2026, 1, 1), last: 100 } };
  const trades = holding.trades.length;
  await storage().put("coins", holding);
  now.advance(TICK_MS);
  await round();
  const sold = await storage().get("coins");
  assert.deepEqual([sold.trades.length, sold.trades[trades].coin, sold.trades[trades].why, Object.keys(sold.held)], [trades + 1, "XRP", "stop", []]);
});
