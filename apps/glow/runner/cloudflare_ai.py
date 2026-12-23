"""Cloudflare Workers AI for the scheduled missions, with a hard cap on what a run may use.

The free AIs that need no key refuse most questions since December 2026. Cloudflare gives every account
10,000 "neurons" (its unit of AI use) a day for free. The token stays in this Python process: the page in
the hidden browser only talks to a local address.
"""
import datetime as dt
import json
import os
import threading
import urllib.error
import urllib.request

# Asked in this order. Neurons per million input / output tokens:
# https://developers.cloudflare.com/workers-ai/platform/pricing/ (read on 23 December 2026)
MODELS = [
    ("@cf/google/gemma-4-26b-a4b-it", 9091, 27273),
    ("@cf/meta/llama-3.3-70b-instruct-fp8-fast", 26668, 204805),
]
MAX_NEURONS = 5000  # per run: half the free day, so the other half stays free for the other apps on the account
MAX_ANSWER_TOKENS = 3000
TIMEOUT_S = 35  # per model: both together stay under the 75 s the page waits for an answer


class CloudflareAI:
    def __init__(self, account, token, max_neurons=MAX_NEURONS):
        self.url = f"https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1/chat/completions"
        self.token = token
        self.max_neurons = max_neurons
        self.used = 0.0
        self.answers = 0
        self.lock = threading.Lock()

    @classmethod
    def from_env(cls, env=None):
        env = os.environ if env is None else env
        account = (env.get("CLOUDFLARE_ACCOUNT_ID") or "").strip()
        token = (env.get("CLOUDFLARE_API_TOKEN") or "").strip()
        return cls(account, token) if account and token else None

    def _ask(self, body):
        request = urllib.request.Request(self.url, data=json.dumps(body).encode(), method="POST", headers={
            "Authorization": f"Bearer {self.token}", "Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=TIMEOUT_S) as response:
            return json.load(response)

    def answer(self, question):
        """(HTTP status, reply) for an OpenAI-style question. Never raises for a failing AI."""
        messages = question.get("messages") or []
        reason, capped = "", 0
        for model, cost_in, cost_out in MODELS:
            # The most this question can cost is set aside first, so parallel questions cannot pass the cap.
            # Two characters per token is on the safe side for English and Indonesian.
            most = (len(json.dumps(messages, ensure_ascii=False)) / 2 * cost_in + MAX_ANSWER_TOKENS * cost_out) / 1e6
            with self.lock:
                if self.used + most > self.max_neurons:
                    capped += 1
                    continue
                self.used += most
            try:
                reply = self._ask({"model": model, "messages": messages, "max_tokens": MAX_ANSWER_TOKENS,
                                   "temperature": question.get("temperature", 0.4)})
                text = reply["choices"][0]["message"].get("content") or ""
            except (OSError, ValueError, KeyError, IndexError, TypeError, AttributeError) as error:
                # An unanswered question may still have been counted, so the amount set aside stays used.
                reason = f"{type(error).__name__} {getattr(error, 'code', '')}".strip()
                if getattr(error, "code", 0) in (401, 403):
                    reason += ": this API token may not use Workers AI, it needs the account permission 'Workers AI'"
                print(f"  [cloudflare] {model}: {reason}", flush=True)
                continue
            usage = reply.get("usage") or {}
            if usage.get("prompt_tokens") and usage.get("completion_tokens"):
                cost = (usage["prompt_tokens"] * cost_in + usage["completion_tokens"] * cost_out) / 1e6
                with self.lock:
                    self.used += cost - most
            if text.strip():
                self.answers += 1
                return 200, {"choices": [{"message": {"role": "assistant", "content": text}}]}
            reason = "empty answer"
        if capped == len(MODELS):
            now = dt.datetime.now(dt.timezone.utc)
            midnight = (now + dt.timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
            seconds = int((midnight - now).total_seconds())
            return 429, {"error": {"message": f"The Cloudflare AI budget of this run is used up. Retry in {seconds} s"}}
        return 502, {"error": {"message": f"Cloudflare AI did not answer ({reason})"}}
