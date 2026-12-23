"""Tests for the scheduled GlowLead runner: mission loading and a full headless run with a stub AI."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

APP = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP / "runner"))
import cloudflare_ai  # noqa: E402
import run_missions  # noqa: E402

try:
    import playwright  # noqa: F401
    HAVE_PLAYWRIGHT = True
except ImportError:
    HAVE_PLAYWRIGHT = False

STUB_ENGINE = r"""
window.CrewEngine = {
  BOTS: {},
  tools: {
    chat: async (options) => {
      if (options.system.startsWith("You are GlowLead, the lead of a team")) {
        return JSON.stringify({ summary: "Tips", criteria: ["Three tips", "Each has an action"],
          steps: [{ worker: "chat", title: "Write tips", task: "Write three tips" }] });
      }
      if (options.system.includes("CHECK:")) return '## Three desk tips\n1. Coil cables.\nCHECK: {"met":[true,true],"missing":""}';
      return "1. Coil cables. 2. Use a bin. 3. Label filament.";
    }
  },
  start: () => ({ id: "x", status: "done", final: "", steps: [] }),
  getRun: () => null, stop: () => {}, on: () => {}, openSettings: () => {},
  glow: { status: () => ({ signedIn: false }), signIn: async () => {} }
};
"""


class MissionLoadingTests(unittest.TestCase):
    def test_goal_beats_secret_beats_file(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "missions.json"
            path.write_text(json.dumps({"missions": [{"name": "File", "goal": "from file"}]}), encoding="utf-8")
            self.assertEqual(run_missions.load_missions({}, path)[0]["goal"], "from file")
            secret = json.dumps({"missions": [{"goal": "from secret"}]})
            self.assertEqual(run_missions.load_missions({"GLOW_MISSIONS": secret}, path)[0]["goal"], "from secret")
            self.assertEqual(run_missions.load_missions({"GLOW_MISSIONS": secret, "GLOW_GOAL": " manual "}, path)[0]["goal"], "manual")

    def test_days_enabled_and_invalid_entries(self):
        raw = json.dumps({"missions": [
            {"goal": "every day"},
            {"goal": "mondays", "days": ["Monday"]},
            {"goal": "paused", "enabled": False},
            {"goal": "   "}, {"name": "no goal"}, "junk", {"goal": 5},
        ]})
        self.assertEqual([m["goal"] for m in run_missions.parse_missions(raw, today="mon")], ["every day", "mondays"])
        self.assertEqual([m["goal"] for m in run_missions.parse_missions(raw, today="tue")], ["every day"])

    def test_limits_and_bad_json(self):
        raw = json.dumps([{"goal": f"g{i}"} for i in range(20)])
        self.assertEqual(len(run_missions.parse_missions(raw, today="mon")), run_missions.MAX_MISSIONS)
        with self.assertRaises(SystemExit):
            run_missions.parse_missions("{not json", today="mon")

    def test_default_file_is_empty_and_list_mode(self):
        self.assertEqual(run_missions.load_missions({}, run_missions.HERE / "missions.json"), [])
        env = {key: value for key, value in os.environ.items() if not key.startswith("GLOW_")}
        result = subprocess.run([sys.executable, str(APP / "runner" / "run_missions.py"), "--list"],
                                capture_output=True, text=True, env=env, timeout=30)
        self.assertEqual(result.stdout.strip(), "0")


def reply(text, tokens_in=1000, tokens_out=500):
    return {"choices": [{"message": {"content": text}}], "usage": {"prompt_tokens": tokens_in, "completion_tokens": tokens_out}}


class CloudflareTests(unittest.TestCase):
    QUESTION = {"model": "openai", "stream": True, "messages": [{"role": "user", "content": "Three desk tips"}]}

    def make(self, answers, max_neurons=5000):
        ai = cloudflare_ai.CloudflareAI("account", "secret-token", max_neurons)
        self.asked = []

        def ask(body):
            self.asked.append(body)
            result = answers.pop(0)
            if isinstance(result, Exception):
                raise result
            return result
        ai._ask = ask
        return ai

    def test_needs_both_secrets(self):
        self.assertIsNone(cloudflare_ai.CloudflareAI.from_env({}))
        self.assertIsNone(cloudflare_ai.CloudflareAI.from_env({"CLOUDFLARE_API_TOKEN": "t", "CLOUDFLARE_ACCOUNT_ID": ""}))
        ai = cloudflare_ai.CloudflareAI.from_env({"CLOUDFLARE_API_TOKEN": "t", "CLOUDFLARE_ACCOUNT_ID": "a"})
        self.assertIn("/accounts/a/", ai.url)

    def test_answers_and_counts_the_real_cost(self):
        ai = self.make([reply("Coil cables.")])
        status, answer = ai.answer(self.QUESTION)
        self.assertEqual((status, answer["choices"][0]["message"]["content"]), (200, "Coil cables."))
        self.assertAlmostEqual(ai.used, (1000 * 9091 + 500 * 27273) / 1e6)
        self.assertNotIn("stream", self.asked[0])

    def test_next_model_after_a_failure_or_an_empty_answer(self):
        for first in (OSError("down"), reply("  "), {"unexpected": True}, {"choices": [{"message": {"content": None}}]}):
            ai = self.make([first, reply("Use a bin.")])
            self.assertEqual(ai.answer(self.QUESTION)[0], 200)
            self.assertEqual([body["model"] for body in self.asked], [model for model, _in, _out in cloudflare_ai.MODELS])
        ai = self.make([OSError("down"), OSError("down")])
        status, answer = ai.answer(self.QUESTION)
        self.assertEqual(status, 502)
        self.assertNotIn("secret-token", json.dumps(answer))

    def test_never_passes_the_cap(self):
        # Every answer costs the most it can: the run stops asking before the cap, and says when to come back.
        size = cloudflare_ai.MAX_ANSWER_TOKENS
        ai = self.make([reply("tip", 10, size) for _ in range(100)], max_neurons=1000)
        while ai.answer(self.QUESTION)[0] == 200:
            self.assertLessEqual(ai.used, 1000)
        status, answer = ai.answer(self.QUESTION)
        self.assertEqual(status, 429)
        self.assertRegex(answer["error"]["message"], r"Retry in \d+ s")
        self.assertLess(len(self.asked), 100)


@unittest.skipUnless(HAVE_PLAYWRIGHT, "Install the optional Playwright test dependency to run the headless runner")
class HeadlessRunTests(unittest.TestCase):
    def test_runs_real_glowlead_page_and_writes_report_and_summary(self):
        with tempfile.TemporaryDirectory() as folder:
            stub = Path(folder) / "stub.js"
            stub.write_text(STUB_ENGINE, encoding="utf-8")
            summary = Path(folder) / "summary.md"
            out = Path(folder) / "reports"
            env = {key: value for key, value in os.environ.items() if not key.startswith("GLOW_")}
            env.update({"GLOW_GOAL": "Write three desk tips", "GITHUB_STEP_SUMMARY": str(summary)})
            result = subprocess.run([sys.executable, "-X", "utf8", str(APP / "runner" / "run_missions.py"),
                                     "--out", str(out), "--engine-stub", str(stub), "--timeout-minutes", "2"],
                                    capture_output=True, text=True, env=env, timeout=120)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            reports = list(out.glob("*.md"))
            self.assertEqual(len(reports), 1)
            text = reports[0].read_text(encoding="utf-8")
            for expected in ("# Write three desk tips", "Three desk tips", "## Done-criteria", "- [x] Three tips",
                             "Browser control (Glow Hands): not allowed", "Crew code execution: not allowed", "## Activity"):
                self.assertIn(expected, text)
            table = summary.read_text(encoding="utf-8")
            self.assertIn("| Write three desk tips | done | all criteria met (AI review) |", table)

    def test_page_questions_reach_the_local_ai_without_the_token(self):
        class FakeAI:
            questions = []

            def answer(self, question):
                self.questions.append(question)
                system = question["messages"][0]["content"]
                if system.startswith("You are GlowLead, the lead of a team"):
                    text = json.dumps({"summary": "Tips", "criteria": ["Three tips"],
                                       "steps": [{"worker": "chat", "title": "Write tips", "task": "Write tips"}]})
                else:
                    text = '## Tips from the local AI\nCHECK: {"met":[true],"missing":""}' if "CHECK:" in system else "1. Coil cables."
                return 200, {"choices": [{"message": {"content": text}}]}

        chat = """chat: async (options) => {
          const res = await fetch("https://text.pollinations.ai/openai", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: [{ role: "system", content: options.system }] }) });
          return (await res.json()).choices[0].message.content;
        }
      }"""
        start, end = STUB_ENGINE.index("chat: async"), STUB_ENGINE.index("  start: () =>")
        with tempfile.TemporaryDirectory() as folder:
            stub = Path(folder) / "stub.js"
            stub.write_text(STUB_ENGINE[:start] + chat + ",\n" + STUB_ENGINE[end:], encoding="utf-8")
            results = run_missions.run_missions([{"name": "Tips", "goal": "Write desk tips"}], Path(folder) / "out", 2, stub, FakeAI())
        self.assertEqual(results[0]["status"], "done")
        self.assertIn("Tips from the local AI", results[0]["report"])
        self.assertGreaterEqual(len(FakeAI.questions), 3)


if __name__ == "__main__":
    unittest.main(verbosity=2)
