"""Glow Free keeps answering in GlowRoom and GlowLead when its main service fails, and research keeps to the question.

Runs the real crew engine in Node with a fake network and fast timers: no AI service is called.
"""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

ENGINE = Path(__file__).resolve().parents[1] / "web" / "room" / "crew-engine.js"

HARNESS = r"""
const fs = require("node:fs");
const vm = require("node:vm");
const input = JSON.parse(fs.readFileSync(0, "utf8"));
const MAIN = "text.pollinations.ai";
const calls = [];
const waits = [];
let clock = 1_800_000_000_000;

class FakeDate extends Date {
  static now() { return clock; }
}
// Waits of a second or more are skipped, but the fake clock moves. Request timers are never fired.
function fastTimeout(fn, ms = 0, ...args) {
  if (ms === 75000 || ms === 45000) return 0;
  if (ms >= 1000) waits.push(ms);
  clock += ms;
  return setTimeout(fn, 0, ...args);
}
const store = { getItem: () => null, setItem() {}, removeItem() {} };
const element = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, append() {}, appendChild() {}, querySelector: () => element() });
const json = (status, value, headers = {}) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json", ...headers } });
const answer = (text) => json(200, { choices: [{ message: { content: text } }] });

async function fakeFetch(url, options) {
  if (input.pages) {
    const address = decodeURIComponent(decodeURIComponent(url));
    const engine = Object.keys(input.pages).find((part) => address.includes(part));
    calls.push({ who: engine || url, address });
    const page = engine ? input.pages[engine] : "";
    return typeof page === "number" ? new Response("", { status: page }) : new Response(page, { status: 200 });
  }
  const body = JSON.parse(options.body);
  const host = new URL(url).host;
  const who = host === MAIN ? "main" : body.model;
  calls.push({ who, host, keys: Object.keys(body).sort(), system: body.messages[0].content });
  const asked = calls.filter((call) => call.who === who).length;
  const rule = input.rules[who] ?? input.rules.others;
  const step = Array.isArray(rule) ? rule[Math.min(asked, rule.length) - 1] : rule;
  if (step === "drop") throw new TypeError("Failed to fetch");
  if (step === "empty") return answer("");
  if (step === "limit") return json(429, { error: { message: "Rate limit exceeded" } });
  if (step === "limit main") return json(402, { error: { message: "Free limit reached. Retry after 20 s" } });
  if (step === "used up") return json(429, { message: "API rate limit exceeded" }, { "retry-after": "798638" });
  if (step === "no tokens") return json(429, { error: { message: "Your free token allowance has been reached. Please retry in 89437 seconds." } });
  if (typeof step === "number") return json(step, { error: { message: 'Invalid model or alias: "x"' } });
  return answer(step);
}
const window = { addEventListener() {}, GlowLocale: { modelAllowed: (value) => !(input.hidden || []).includes(value) } };
const context = {
  window, console, URL, Response, TextDecoder, AbortController, DOMException, EventTarget, Event, CustomEvent, Math, JSON,
  Date: FakeDate, setTimeout: fastTimeout, clearTimeout, performance, fetch: fakeFetch,
  localStorage: store, sessionStorage: store, navigator: { language: "en" },
  location: { hostname: "127.0.0.1", origin: "http://127.0.0.1", href: "http://127.0.0.1/", search: "", hash: "" },
  document: { addEventListener() {}, createElement: element, getElementById: () => null, querySelector: () => null, head: element(), body: element(), documentElement: element() },
};
window.window = window;
vm.createContext(context);
vm.runInContext(fs.readFileSync(input.engine, "utf8"), context);
(async () => {
  if (input.search) {
    const found = await context.window.CrewEngine.tools.webSearch(input.search, undefined, input.about);
    process.stdout.write(JSON.stringify({ found, calls }));
    process.exit(0);
  }
  if (input.mission) {
    const engine = context.window.CrewEngine;
    const finished = new Promise((resolve) => engine.on("finished", resolve));
    engine.start(input.mission.goal, { bots: input.mission.bots });
    const { status, error, final, steps } = await finished;
    process.stdout.write(JSON.stringify({ status, error, final, steps: steps.map((step) => step.status), calls, waits }));
    process.exit(0);
  }
  const replies = [];
  for (let i = 0; i < (input.asks || 1); i += 1) {
    if (i) clock += input.gapMs || 0;
    try {
      replies.push(await context.window.CrewEngine.tools.chat({ system: "s", messages: [{ role: "user", content: (input.texts || [])[i] || "q" + i }] }));
    } catch (error) {
      replies.push("ERROR " + error.message);
    }
  }
  process.stdout.write(JSON.stringify({ replies, calls, waits }));
  process.exit(0);
})();
"""


@unittest.skipUnless(shutil.which("node"), "Node.js is not installed")
class CrewFreeBackupTests(unittest.TestCase):
    def ask(self, rules, **extra):
        payload = json.dumps({"engine": str(ENGINE), "rules": rules, **extra})
        done = subprocess.run(["node", "-e", HARNESS], input=payload, capture_output=True, text=True,
                              encoding="utf-8", timeout=60)
        self.assertEqual(done.returncode, 0, done.stderr)
        result = json.loads(done.stdout)
        result["who"] = [call["who"] for call in result["calls"]]
        return result

    def test_main_service_is_still_asked_first(self):
        result = self.ask({"main": "hello"})
        self.assertEqual((result["replies"], result["who"]), (["hello"], ["main"]))
        self.assertIn("reasoning_effort", result["calls"][0]["keys"])

    def test_refused_question_goes_to_a_backup_and_stays_there(self):
        result = self.ask({"main": 400, "others": "backup"}, asks=2)
        self.assertEqual(result["replies"], ["backup", "backup"])
        self.assertEqual(result["who"], ["main"] + ["Qwen3.8-27B"] * 2)

    def test_each_backup_gets_its_own_settings(self):
        # Without an account Qwen 3.8 stops every answer at 500 tokens: no thinking, and it is asked to be short.
        result = self.ask({"main": 400, "Qwen3.8-27B": "limit", "others": "next"})
        self.assertEqual(result["replies"], ["next"])
        self.assertEqual(result["calls"][1]["keys"], ["messages", "model", "reasoning_effort", "stream", "temperature"])
        self.assertEqual(result["calls"][2]["keys"], ["messages", "model", "stream", "temperature"])
        self.assertEqual([call["system"] for call in result["calls"]], ["s", "s\nKeep the whole answer under 200 words.", "s"])

    def test_main_service_is_tried_again_after_its_rest(self):
        result = self.ask({"main": [400, "back"], "others": "backup"}, asks=2, gapMs=31 * 60000)
        self.assertEqual(result["replies"], ["backup", "back"])

    def test_busy_backup_hands_over_without_waiting(self):
        result = self.ask({"main": 400, "Qwen3.8-27B": "limit", "Meta-Llama-3_3-70B-Instruct": 404, "others": "third"})
        self.assertEqual(result["replies"], ["third"])
        self.assertEqual(result["who"][-1], "gpt-oss-120b")
        self.assertEqual(result["waits"], [])

    def test_all_busy_waits_then_carries_on(self):
        result = self.ask({"main": 400, "Qwen3.8-27B": ["limit", "later"], "others": "limit"})
        self.assertEqual(result["replies"], ["later"])
        self.assertEqual(result["waits"], [20000])

    def test_always_busy_gives_up_with_a_clear_message(self):
        result = self.ask({"main": 400, "others": "limit"})
        self.assertIn("free AIs are all busy", result["replies"][0])
        self.assertEqual(len(result["calls"]), 1 + 6 * 6)

    def test_used_up_services_are_left_alone_and_the_message_says_until_when(self):
        result = self.ask({"main": 400, "default": "no tokens", "others": "used up"}, asks=2)
        for reply in result["replies"]:
            self.assertIn("allowance is used up", reply)
            self.assertIn("about 25 hours", reply)
        self.assertEqual(result["who"].count("main"), 2)
        self.assertEqual(len(result["calls"]), 1 + 6 + 1)
        self.assertEqual(result["waits"], [])

    def test_a_used_up_service_is_asked_again_after_the_stated_time(self):
        result = self.ask({"main": 400, "default": ["no tokens", "back"], "others": "used up"}, asks=2, gapMs=90000 * 1000)
        self.assertEqual(result["replies"][1], "back")

    def test_only_services_with_allowance_left_are_waited_for(self):
        result = self.ask({"main": 400, "default": ["limit", "limit", "mine"], "others": "used up"})
        self.assertEqual(result["replies"], ["mine"])
        self.assertEqual(result["who"], ["main", "Qwen3.8-27B", "Meta-Llama-3_3-70B-Instruct", "gpt-oss-120b",
                                         "Qwen3.5-397B-A17B", "Mistral-Small-3.2-24B-Instruct-2506"] + ["default"] * 3)
        self.assertEqual(result["waits"], [20000, 20000])

    def test_a_long_request_skips_the_ai_that_reads_only_short_ones(self):
        # Without an account Qwen 3.8 reads 1,000 characters at most. The instructions take 40 of them here.
        result = self.ask({"main": 400, "others": "ok"}, asks=3, texts=["x" * 961, "x" * 960, "x" * 961])
        self.assertEqual(result["who"], ["main", "Meta-Llama-3_3-70B-Instruct", "Qwen3.8-27B", "Meta-Llama-3_3-70B-Instruct"])
        used_up = self.ask({"main": 400, "Qwen3.8-27B": "short ones only", "default": "no tokens", "others": "used up"},
                           asks=2, texts=["x" * 1000, "short"])
        self.assertIn("allowance is used up", used_up["replies"][0])
        self.assertEqual((used_up["replies"][1], used_up["waits"]), ("short ones only", []))

    PLAN = json.dumps({"steps": [{"bot": "media", "task": "Write the post"}, {"bot": "checker", "task": "Check it"},
                                 {"bot": "media", "task": "Shorten it"}]})

    def mission(self, llama):
        return self.ask({"main": 400, "Meta-Llama-3_3-70B-Instruct": llama, "default": "no tokens", "others": "used up"},
                        mission={"goal": "A post about our new printer", "bots": ["media", "checker"]})

    def test_a_mission_hands_over_the_finished_parts_when_the_free_ai_runs_out(self):
        result = self.mission([self.PLAN, "Here is the finished post.", "used up"])
        self.assertEqual((result["status"], result["steps"]), ("done", ["done", "error", "stopped"]))
        self.assertIn("Here is the finished post.", result["final"])
        self.assertIn("allowance is used up", result["final"])
        self.assertIn("ran out before these parts were done: Sentinel, Pixel.", result["final"])
        self.assertEqual(result["waits"], [])

    def test_a_mission_without_any_finished_part_still_fails_with_the_reason(self):
        result = self.mission([self.PLAN, "used up"])
        self.assertEqual((result["status"], result["final"]), ("error", ""))
        self.assertIn("allowance is used up", result["error"])

    def test_empty_backup_answer_moves_to_the_next(self):
        result = self.ask({"main": 400, "Qwen3.8-27B": "empty", "others": "full"})
        self.assertEqual(result["replies"], ["full"])

    def test_free_limit_of_the_main_service_is_still_waited_out(self):
        result = self.ask({"main": ["limit main", "mine"], "others": "backup"})
        self.assertEqual((result["replies"], result["who"]), (["mine"], ["main", "main"]))

    def test_offline_device_gets_its_error_soon(self):
        result = self.ask({"main": "drop", "others": "drop"})
        self.assertIn("Failed to fetch", result["replies"][0])
        self.assertLess(sum(result["waits"]), 60000)

    def test_region_rules_hide_a_backup(self):
        result = self.ask({"main": 400, "others": "ok"}, hidden=["ovh::Qwen3.8-27B"])
        self.assertEqual(result["who"], ["main", "Meta-Llama-3_3-70B-Instruct"])

    WIKI = json.dumps({"query": {"search": [
        {"title": "O-ring", "snippet": "An O-ring is a <b>seal</b> kept in a groove with some squeeze"},
        {"title": "Christmas television episodes", "snippet": "A list of static things"},
    ]}})
    ROBOT_CHECK = "Please complete the following challenge to confirm this search was made by a human."

    def search(self, query, pages, about=""):
        payload = json.dumps({"engine": str(ENGINE), "search": query, "about": about, "pages": pages})
        done = subprocess.run(["node", "-e", HARNESS], input=payload, capture_output=True, text=True,
                              encoding="utf-8", timeout=60)
        self.assertEqual(done.returncode, 0, done.stderr)
        result = json.loads(done.stdout)
        return result["found"], [call["who"] for call in result["calls"]]

    def test_news_questions_ask_bing_news_and_keep_the_age(self):
        page = "\n\n".join(f"{n}d\n\n## [Printer story number {n}](https://example.com/{n})\n\nWhat happened." for n in (1, 5))
        found, asked = self.search("3D printing stories today", {"bing.com/news": page}, about="Research today's maker news")
        self.assertEqual(asked, ["bing.com/news"])
        self.assertEqual([item["url"] for item in found], ["https://example.com/1", "https://example.com/5"])
        self.assertTrue(found[1]["snippet"].startswith("(5d ago)"))

    def test_blocked_bing_news_uses_the_news_feed_with_a_plainer_query(self):
        link = "https://news.google.com/rss/articles/{}?oc=5"
        feed = "Title: feed\n\nMarkdown Content:\n" + "\n\n".join(
            f"### [Printer story {n} - Paper {n}]({link.format(n)})\n\n[Printer story {n}]({link.format(n)})Paper {n}\n\n"
            f"[{link.format(n)}]({link.format(n)})  \nTue, 2{n} Dec 2026 13:11:21 GMT" for n in (1, 2))
        asked_for = "news.google.com/rss/search?q=3D printing market news when:7d"
        for first in ("No results found", 403):
            found, asked = self.search("top 3 3D printing market news today December 22 2026",
                                       {"bing.com/news": first, asked_for: feed})
            self.assertEqual(asked, ["bing.com/news", asked_for])
            self.assertEqual([item["title"] for item in found], ["Printer story 1 - Paper 1", "Printer story 2 - Paper 2"])
            self.assertEqual([item["url"] for item in found], [link.format(1), link.format(2)])
            self.assertEqual(found[1]["snippet"], "Headline only, the article was not read. Published 22 Dec 2026.")

    def test_results_for_one_word_of_the_query_are_dropped(self):
        junk = "\n\n".join(f"## [Seal, the animal {n}](https://example.com/{n})\n\nLives in the sea." for n in (1, 2, 3))
        found, asked = self.search("O-ring squeeze percentage static seal", {
            "duckduckgo.com": self.ROBOT_CHECK, "bing.com/search": junk, "wikipedia.org": self.WIKI})
        self.assertEqual([item["title"] for item in found], ["O-ring"])
        self.assertNotIn("bing.com/news", asked)

    def test_matching_web_results_are_kept(self):
        page = "\n\n".join(f"## [Static seal squeeze guide {n}](https://example.com/{n})\n\nO-ring data." for n in (1, 2))
        found, _ = self.search("O-ring squeeze percentage static seal", {"duckduckgo.com": self.ROBOT_CHECK, "bing.com/search": page})
        self.assertEqual(len(found), 2)


if __name__ == "__main__":
    unittest.main()
