<!-- HERO:START -->
<p align="center">
  <a href="https://juw12.github.io/projects/glow/"><img src="docs/media/banner.jpg" alt="Glow: Get things done with free AI." width="100%"></a>
</p>

<p align="center">
  <b>Get things done with free AI.</b><br>
  Seven AI apps on one free account, in 4 languages. No API keys, and it keeps working offline.
</p>

<p align="center">
  <a href="https://juw12.github.io/projects/glow/"><b>Try it live</b></a> ·
  <a href="https://juw12.github.io/projects/glow/download/"><b>Download</b></a> ·
  <a href="#see-it-in-action">See it in action</a> ·
  <a href="#highlights">Highlights</a> ·
  <a href="https://github.com/juw12">More by juw12</a>
</p>

<p align="center">
  <a href="https://github.com/juw12/projects/tree/main/apps/glow"><img src="https://img.shields.io/github/last-commit/juw12/projects?path=apps%2Fglow&label=updated&color=f0643c" alt="Last updated"></a>
  <a href="https://github.com/juw12/projects/releases/tag/glow-windows"><img src="https://img.shields.io/badge/download-Windows-f0643c" alt="Download for Windows"></a>
  <a href="https://github.com/juw12/projects/releases/tag/glow-mac"><img src="https://img.shields.io/badge/download-Mac-f0643c" alt="Download for Mac"></a>
  <a href="https://github.com/juw12/projects/releases/tag/glow-android"><img src="https://img.shields.io/badge/download-Android-f0643c" alt="Download for Android"></a>
  <a href="https://juw12.github.io/projects/glow/"><img src="https://img.shields.io/badge/demo-live-2ea44f" alt="Live demo"></a>
  <img src="https://img.shields.io/badge/Web-24292f" alt="Web">
  <img src="https://img.shields.io/badge/Windows-24292f" alt="Windows">
  <img src="https://img.shields.io/badge/Android-24292f" alt="Android">
  <img src="https://img.shields.io/badge/iPhone-24292f" alt="iPhone">
  <img src="https://img.shields.io/badge/macOS-24292f" alt="macOS">
  <img src="https://img.shields.io/badge/license-MIT-f0643c" alt="MIT license">
</p>

<a id="highlights"></a>
<table>
  <tr>
    <td width="33%" valign="top">
      <b>Seven apps, one account</b><br>
      GlowLead plans goals, GlowChat compares models, GlowRoom researches and codes, GlowNews brings AI news twice a day, GlowSpark is our own tiny AI that writes on your device, GlowHarness lets an AI use tools and shows every step, GlowFounder tests a business idea on simulated buyers.
    </td>
    <td width="33%" valign="top">
      <b>Free built-in AI</b><br>
      Nothing to paste, no card required: the AI is included.
    </td>
    <td width="33%" valign="top">
      <b>Installs everywhere</b><br>
      Windows, Android, iPhone and Mac, with offline support.
    </td>
  </tr>
</table>

## See it in action

<p align="center">
  <a href="https://juw12.github.io/projects/glow/"><img src="docs/media/demo.png" alt="Glow screenshot" width="820"></a><br>
  <sub>Open the interactive demo at <a href="https://juw12.github.io/projects/glow/">juw12.github.io/projects/glow/</a></sub>
</p>
<!-- HERO:END -->

## Download

| Device | Get Glow |
|---|---|
| **Windows 10/11** | [Glow-Setup.exe](https://github.com/juw12/projects/releases/download/glow-windows/Glow-Setup.exe): open it and press Install (no admin rights). If Windows warns, choose *More info → Run anyway*. |
| **Mac** (macOS 11+, Apple chip and Intel) | [Glow-mac.dmg](https://github.com/juw12/projects/releases/download/glow-mac/Glow-mac.dmg): drag the Glow folder onto Applications. First time: *System Settings → Privacy & Security → Open Anyway* (not notarized by Apple yet). |
| **Android** | [Glow-android.apk](https://github.com/juw12/projects/releases/download/glow-android/Glow-android.apk): open it on the phone and allow installing from your browser. |
| **iPhone / iPad** | Open https://juw12.github.io/projects/glow/ in Safari → Share → *Add to Home Screen* (full screen, offline, no App Store needed). |
| **Linux / Chromebook / any browser** | Open https://juw12.github.io/projects/glow/ and click *Install* in Chrome or Edge's address bar. |

The [download page](https://juw12.github.io/projects/glow/download/) picks the right one for your device. The Windows and Mac apps open Glow in its own window of Edge, Chrome or Brave with your usual browser profile, so every Glow app shares one account. Mac build: `apps/glow/mac/build-mac.sh` (CI: `.github/workflows/glow-mac.yml`).

## About

**Glow** is a small ecosystem of free browser AI apps that share one account:

| App | What it is | Link |
|---|---|---|
| **Glow** (home) | Start here: one box to ask or delegate, recent chats and missions, all apps | https://juw12.github.io/projects/glow/ |
| **GlowChat** | Chat, Council with a Judge, and Arena comparisons to explore ideas and review plans | https://juw12.github.io/projects/glow/chat/ |
| **GlowRoom** | A virtual office of AI agents (formerly Crewroom) that research, write code and make media for a mission | https://juw12.github.io/projects/glow/room/ |
| **Profile & settings** 👤 | Your name, avatar, Puter account, persona, usage and data, shared by every Glow app (avatar at the top right) | https://juw12.github.io/projects/glow/account/ |
| **GlowLead** 👑 | The AI lead (orchestrator) and owner of GlowRoom: plans a goal, delegates the steps to GlowChat and the GlowRoom crew, checks the work and reports | https://juw12.github.io/projects/glow/lead/ |
| **GlowNews** 📰 | The day's AI news, refreshed twice a day: one card per story with every source, a 5-point briefing, topics, *New for you*, and Ask Glow on any story | https://juw12.github.io/projects/glow/news/ |
| **GlowSpark** ✨ | A tiny language model built and trained from scratch for Glow (own tokenizer, transformer, training loop and browser engine). It writes old-style fairy tales on your device in plain JavaScript: no account, key or WebGPU, and it works offline. The page shows its measured numbers, wins and losses | https://juw12.github.io/projects/glow/spark/ |
| **GlowHarness** 🧰 | An agent harness built from scratch for Glow (own loop, tool-call parser, permission gate, limits and trace; no third-party code). It lets an AI use tools on your device, shows every step, asks before anything changes and can replay a run. It works offline with a built-in no-model brain. The page shows what was measured, and where Claude Code, Codex and OpenCode are better | https://juw12.github.io/projects/glow/harness/ |
| **GlowBot** 🤖 | Glow's AI team as a Telegram bot, for a private chat or a group. Give it a goal: GlowLead shows its plan, waits for your OK, hands the steps to agents, checks the work and reports back. It also does web research, the day's AI news and a short GlowSpark tale. It runs on a free Cloudflare Worker with free AI models and starts private (owner only). The page connects your bot, shows whether it is live and runs its self-test | https://juw12.github.io/projects/glow/bot/ |
| **GlowFounder** 🏪 | Test a business idea before you spend on it. Simulated buyers walk up to your stall in a 3D market square, read your pitch and decide; you see who buys, who passes and why, with pricing, unit economics, competitors and an A/B offer test. The numbers are worked out by Python running in your browser, your projects stay in your browser, and the page says plainly that simulated buyers are an upper bound, not customers | https://juw12.github.io/projects/glow/founder/ |

GlowChat installable app: `glow/chat/app.html`, mobile: `glow/chat/mobile.html`. GlowRoom: `glow/room/app.html`, `glow/room/mobile.html`.
AI-suggested resources in GlowChat are not automatically browsed or verified; GlowChat does no autonomous building or execution (that is GlowRoom's job, and its results should still be reviewed).

## What's new

- **1.37.0** – 🏪 **GlowFounder** (`glow/founder/`, on Glow home, in the Glow apps menu and as 🏪 *Test an idea* under the start box, `founder/?q=`): test a business idea on a **panel of simulated buyers** before you launch. Buyers walk up to your stall in a 3D market square, read your pitch and decide; you see who buys, who passes and why, plus pricing (Van Westendorp), unit economics, competitors, an A/B offer test and a reviewer loop. It is [Founder Studio](https://github.com/juw12/founder-studio) moved into Glow (it used to be a page in Cairn): the studio lives in `web/founder/studio/` and runs fully in the browser, with the numbers worked out by the founder skill's own Python scripts on **Pyodide** (vendored, about 13 MB, so nothing is loaded from another site). What changed for Glow: projects are kept in the browser (IndexedDB) instead of being lost on reload; **AI buyers** use Glow's free models through `shared/glow-harness-kit.js`, one after another when one is busy, with no key to paste; the studio follows Glow's light and dark theme; and the host page (`web/founder/founder.js`) follows the studio (idea loaded, panel running, result), turns the top reason buyers passed into **one next step**, keeps your last 6 results in this browser, and hands the result to **GlowChat** (rewrite the pitch) or **GlowLead** (plan a real launch test) in one tap. The page is in 4 languages; the studio itself is in English for now. Honest limits are on the page: simulated buyers are an upper bound and not customers, Quick sim is rules with a random draw and not an AI, and the first visit downloads about 14 MB. GlowBot's `/apps` lists it too. Checks: `tests/test_glow_founder.py` (static, plus a real panel run in a browser). Live: https://juw12.github.io/projects/glow/founder/
- **1.36.0** – 🤖 **GlowBot: `/calc` and the owner's desk.** `/calc` does sums with units (`/calc 1 in to mm`, `/calc 25 N * 0.4 m`); the bot works it out itself with a small parser in `bot/src/calc.js`, without an AI model and without `eval`, in any chat. The **owner's desk** (`bot/src/desk.js`) is a private notebook that came over from an older bot of the owner and answers only the owner, in the owner's private chat: `/note` and `/log` keep a note, `/notes` lists them, `/save` keeps a link with its page title, `/links` lists them, `/post` drafts a post and keeps it only after ✅ Approve, `/posts` lists the approved ones, `/brief` shows the last pushes on GitHub (public API, no key) and `/export` sends everything as one Markdown file. Before anything is kept **the Guard** checks it and refuses text that looks like a password, key or token, or that has a word from the owner's own list; `/scan` checks a text without keeping it and `/guard`, `/guard add`, `/guard clear` manage the list, which lives only in the owner's chat storage and never in this repository. The older bot's planner and team are not copied: GlowLead's missions and `/agents` already do that job. Not checked yet: the desk in the real Telegram app, and `/brief` against GitHub from Cloudflare's shared addresses.
- **1.35.0** – 🤖 **GlowBot: `/models` is ranked and grouped.** The free models are now shown in groups by what each one is best at: 🏆 hardest questions and long answers, 🧠 maths and logic step by step, 💻 code, 🌏 Indonesian and Southeast Asian languages, 💬 everyday chat and ⚡ fastest for short questions. Inside a group the bot's first pick is on top. The order is the bot's suggestion, from what each maker built the model for, then its size and age, with the host that has no daily allowance first when two hosts serve the same model; it is **not a benchmark**. The numbers of `/model <number>` follow the new list, a model you already chose stays chosen, and the order the bot asks the models in on its own is unchanged. The groups live in `STRENGTHS` in `bot/src/models.js`.
- **1.34.0** – 🤖 **GlowBot: more free models to pick from.** `/models` now also offers **Qwen3.8 27B** and **Qwen3.6 27B** (the newest Qwen), **QwQ 32B**, **Qwen2.5 Coder 32B**, **Gemma 4 26B**, **Nemotron 3 120B** and **SEA-LION v4 27B**, each one after it answered a live check on the free plan. `/model 3` picks a model by its number in the list. DeepSeek, Kimi and GLM were checked as well: Cloudflare Workers AI only serves them on its paid plan (error 5035), so they are not listed; the lines to bring them back are noted in `bot/src/models.js`. The bot's health check now counts its calls and stays inside the free plan's 50 a run.
- **1.33.0** – 🤖 **GlowBot is ready to share.** You can now **pick the model that answers**: `/models` shows the free models with a button for each, a tap makes that one answer first (the others still step in when it is busy), and `/model auto` lets the bot choose again. The bot's `/` menu lists **every command** in English, Indonesian and Chinese, and the owner's private chat also gets the owner commands. New commands: `/about` (version and links; `/version` is the same), `/privacy` (what the bot keeps and where your words go) and `/cancel` (the same as `/stop`). The bot now **sets its own Telegram profile** once per version: its name, the text on the empty chat, the short profile line and its picture; `GET /v1/profile` reads all of it back from Telegram and says which parts match. The health check sends one recorded **voice sample** through the speech model, and the GlowBot page shows it as a row.
- **1.32.0** – 🤖 **GlowBot** (`glow/bot/`, on Glow home, in the Glow apps menu and as 🤖 *Telegram* under the start box): Glow's AI team as a **Telegram bot**, so it works like a real app on a phone, in a private chat or a group. You send a goal; GlowLead shows its plan and waits for your OK (a one-step plan just runs), hands the steps to named agents, checks the work and reports back. A message from you before the OK changes the plan, a message while the team works is passed on as a note, and `/stop` ends the job. Commands: `/lead`, `/room` (the GlowRoom crew researches a topic on the live web), `/ask` (one agent, one job), `/agents`, `/chat`, `/agent` (GlowHarness with tools), `/news` and `/daily` (GlowNews, now or every day at a set time, UTC+7), `/spark` (a short GlowSpark tale), `/apps`, `/status`, `/stop`, `/lang` (four languages), `/help` and `/access`. The bot is a Cloudflare Worker (`apps/glow/bot/`, free plan, no runtime dependencies) with one Durable Object per chat, so long work runs in small steps in the background. GlowLead's planning rules and GlowRoom's crew are the web apps' own code, copied by `bot/tools/make_ports.py` and checked in CI, so a mission is planned the same way in Telegram. It asks free no-key models first and Cloudflare Workers AI as backup; research uses Bing (RSS) and Wikipedia search and reads pages directly. Limits: one job at a time per chat, and 20 jobs a day per chat for everyone except the owner. In a group it answers commands and replies to its own messages (Telegram's privacy mode); only the person who started a job, or the owner, can steer or stop it. The bot starts **private**: only its owner can use it until `/access public`, and a private bot that someone else adds to a group says so and leaves. Setup is one step on the GlowBot page: the owner opens a setup link, pastes the token from @BotFather and taps Connect; the token goes straight to the bot server and is kept in its storage on Cloudflare, never in this repository, and the first person to open the Telegram link the page returns becomes the owner. The page also shows whether the bot is live, the result of its logic self-test (whole conversations run through the real chat code with scripted models) and a reach check of every free model and web route, each tried from Cloudflare. Offline: the home service worker caches the page (`glowhome-v20`); the bot itself needs the internet. Glow home now has seven tiles. Tests: `tests/test_glow_bot.py` for the page, and the bot's own `node --test` suite in `bot/test/`, run by `.github/workflows/glow-bot-worker.yml`. Not checked yet: the round trip through the real Telegram app, which needs the owner's bot token.
- **1.31.0** – 🧰 **GlowHarness** (`glow/harness/`, on Glow home, in the Glow apps menu and as 🧰 *Agent* under the start box, `harness/?q=`): an agent harness that Glow built **from scratch**, with no third-party code. The engine (`shared/glow-harness.js`, one plain JavaScript file) runs the loop that lets a model use tools: it reads the model's reply, finds the tool call even when the format is slightly broken, asks you before anything that changes data, runs the tool with a time limit, and stops on step, repair and time limits or when the model repeats itself. Text that comes back from a tool is marked as untrusted: once a run has read it, every later action that changes data needs a fresh yes from you, even for a tool you set to always allow, so injected text cannot spend an old approval. Every run is a trace you can replay step by step, export or copy. Seven tools ship in the kit (`shared/glow-harness-kit.js`): calculator, text, clock, units, notes saved on your device, the Glow offline library and GlowSpark. Two brains: a built-in no-model brain that works offline, and a free model with no key. The page shows a task suite written for it, the same free model measured with and without the harness, and says plainly where Claude Code, Codex and OpenCode are better; every figure on it is rendered from `harness/bench.json`, which `apps/glow/harness/bench.js` writes. *Check it yourself* (`harness/?selftest=1`) re-runs the engine checks in your browser. Offline: the home service worker caches the page, engine and kit (`glowhome-v19`). Also on every Glow page: the floating assistant button now opens from the keyboard (Tab to it, then Enter or Space); before, only a tap or a click opened it. Glow home now has six tiles. Tests: `tests/test_glow_harness.py`.
- **1.30.0** – ✨ **GlowSpark** (`glow/spark/`, on Glow home, in the Glow apps menu and as ✨ *Tiny AI* under the start box, `spark/?q=`): a tiny language model that Glow built and trained **from scratch**. Nothing is pretrained: the byte-level BPE tokenizer, the transformer, the training loop and the browser engine (`spark/engine.js`, plain JavaScript in a Web Worker, int8 weights, no WebGPU and no library) are all in this repo's history, and the weights start from random numbers. It was trained on a laptop CPU on public-domain fairy-tale and children's books from Project Gutenberg (the list ships as `spark/books.json`; some books are held out whole for testing). It writes old-style English tales from your opening line, shows the other words it considered for any word and lets you branch from one, and hands the text to GlowChat in one tap. It is **not** a chat assistant and is not used to answer questions anywhere in Glow. Every figure on the page (download size, parameters, held-out bits per byte against gzip, bzip2 and xz, training time, measured speed) is rendered from `spark/bench.json`, which the benchmark scripts write, and the page says plainly where big models win. *Check it yourself* (`spark/?selftest=1`) re-runs the engine against reference outputs saved from PyTorch (`spark/parity.json`). Offline: the home service worker caches the page and engine at install and the weights on first use (`glowhome-v18`). Tests: `tests/test_glow_spark.py`.
- **1.29.0** – 📚 **Offline library**: reference packs saved on the device so offline answers can quote real sources (Settings → *Offline library*). Three packs built from Wikipedia by `tools/build_library.py` (stdlib only): **First aid & emergency medicine**, **Survival & outdoors** and **Disasters & preparedness** (`web/library/<id>.json`, listed in `web/library/index.json`, 1–2 MB each). Packs download from Glow's own site, so they also work on networks that block Hugging Face and ModelScope, and are kept in IndexedDB (`glow-library`), never in the service-worker caches. `shared/glow-offline-library.js` (`window.GlowLibrary`) searches them on the device (BM25 over ~900-character passages, title and section boosts, prefix matching such as *purify* → *purification*, and a relevance gate so everyday requests like *rewrite my email* get no passages). With no internet, **Glow Offline** and **Chrome's built-in AI** get the best passages in their prompt (sized for their small working memory: about 1,600 characters on phones, 3,200 on computers) and the answer ends with 📚 numbered sources linking to the articles. **No AI model on the device** (for example no WebGPU): GlowChat still answers offline with the closest passages and their sources (`library::search`, *Offline library* in the model picker), so the library works on any phone. A switch turns the library off. Packs are in English; the first-aid pack is labelled as reference text, not medical advice. Chat cache `glowchat-v24`. Tests: `python -X utf8 apps/glow/tools/build_library.py --selftest`, `tests/test_glow_library.py`.
- **1.28.1** – 📰 **GlowNews** is the new name of AI News, and it has its own tile on Glow home next to GlowChat, GlowRoom and GlowLead (the tiles are now a 2 × 2 grid). A 📰 *AI news* choice under the start box opens GlowNews searching for what you typed (`news/?q=`). Home cache `glowhome-v17`.
- **1.28.0** – 📰 **AI News** (now GlowNews; `glow/news/`, in the Glow apps menu and as *Today in AI* on Glow home): the day's AI stories in one place, **a new edition twice a day** (00:00 and 12:00 UTC = 07:00 and 19:00 WIB). `tools/ai_news.py` (stdlib only) reads official lab blogs (OpenAI, Google DeepMind, Google AI, Hugging Face, NVIDIA, AWS, Meta), tech outlets (TechCrunch, The Verge, Ars Technica, MIT Technology Review, Wired, VentureBeat, The Decoder, MarkTechPost), Simon Willison, Import AI, Latent Space, Hacker News (AI stories with 60+ points) and Hugging Face daily papers; a feed that fails is skipped. The same story from several outlets becomes **one card with every source**; stories are ranked by source quality, how many outlets cover them, community votes and freshness, and tagged Models / Research / Tools & apps / Business / Policy & safety / Open source. Glow's free no-sign-in AI (OVHcloud, then LLM7) writes a 2-sentence summary and a *why it matters* line for the top 30 stories that have real text, plus a 5-point briefing; every AI text is marked ✦ AI, always links to the publishers, and falls back to the feed's own text. The page has topic chips, search, ✨ *New for you* (since your last visit), 🔖 saved stories (kept after they leave the edition), share, and 💬 **Ask Glow** on any story or the whole briefing (opens GlowChat with the story and its sources, `?q=…&send=1`). How the twice-a-day schedule works: Pages rebuilds hourly and runs `ai_news.py --live <live news.json>`; it builds a new edition only when the live one is older than the latest half-day slot, otherwise it reuses it (AI summaries and *first seen* times carry over). If a refresh fails, the committed `web/news/news.json` is deployed. Offline: the home service worker caches the page and the last edition (`glowhome-v16`). Tests: `python apps/glow/tools/ai_news.py --selftest`, `tests/test_glow_news.py`.
- **1.27.3** – GlowRoom hides its bring-your-own providers too (OpenAI, Anthropic, Gemini, OpenRouter, Groq and Custom/Ollama; `OWN_PROVIDERS_SHOWN = false` in `room/crew-engine.js`): its AI settings show only Glow AI, web access and demo mode, and a saved own provider falls back to Glow AI (saved keys, models and addresses stay stored).
- **1.27.2** – Ollama and "Any OpenAI-compatible API" (incl. the China providers) are **hidden for now** too (`OWN_AI_SERVICES_SHOWN = false` in `chat/app.js`): no Settings fields, no Ollama/custom model requests, saved addresses and keys kept. With both switches off, the whole "Your own AI keys" section, the "Only my own API keys" service (a saved choice falls back to Auto), the "🔑 Use my own keys" menu button, the tour/welcome/account mentions and the China key tip (`OWN_KEY_TIP_SHOWN` in `shared/glow-locale.js`) are hidden as well.
- **1.27.1** – Your own free keys (OpenRouter, Gemini, Groq, Mistral) are **hidden for now**: their Settings fields are hidden, their models aren't listed or used as backups, and keys saved earlier stay stored but unused (`OWN_FREE_KEYS_SHOWN = false` in `chat/app.js`; set it to `true` to bring them back). The auto-switch chain is now Puter → OVHcloud → LLM7 → Glow Free → the AI on this device.
- **1.27.0** – 🆓 **More built-in free AI with no sign-in, and auto-switch.** Besides Puter and Glow Free (Pollinations), GlowChat now has free AI that needs no key or account: **OVHcloud AI Endpoints** (anonymous tier, 2 requests a minute for each model: Llama 3.3 70B, GPT-OSS 120B, Qwen 3.5 397B, Mistral Small 3.2) and **LLM7.io** (anonymous tier, about 10 requests a minute) (`KEYLESS_PROVIDERS` / `KEYLESS_MODELS` in `chat/app.js`; both checked to answer browsers directly). When the Puter allowance runs out or any free AI is busy or used up, the same message goes to the next one at once: your free keys, then OVHcloud (each model has its own limit), LLM7, Glow Free, and finally the AI on this device. No-sign-in services are asked once instead of waiting in line, and one that hit its limit is skipped for a minute (`restFreeModel`). Checked and left out: AI Horde (slow volunteer queue), DeepInfra, mlvoca, Hack Club AI (need a key now or don't answer browsers).
- **1.26.0** – 🆓 **More free AI.** A free **Mistral** key (no card, Experiment plan; Mistral Medium/Large/Small, Codestral) sits next to Gemini and Groq in Settings & models (`KEY_PROVIDERS` in `chat/app.js`; only the `-latest` model names are listed). **Free keys back each other up**: when the Puter allowance runs out, or a free key hits its own limit (rate limit, quota, key not accepted), the reply moves on through every free key in turn — Gemini Flash, Groq, Mistral, OpenRouter's free models — and then Glow Free, all in the same message (`allowanceBackupModels`, `FREE_KEY_LIMIT`). Checked and left out: Cerebras now needs a card and only gives a 30-day trial credit; GitHub Models, SambaNova and NVIDIA don't answer browsers directly (no CORS), so Glow can't call them without a server.
- **1.25.1** – ⬆ The version button fits every window: it never pushes a header off screen any more (GlowLead's top bar scrolled sideways at tablet widths with wider fonts). From 900 px down it shows just its icon (an update still reads **⬆ Update**), and if a header is still too wide (big fonts, zoom, a long account name) it shrinks to its icon and then steps aside for the orange dot on the Glow apps button (`fitVersionChip` in `shared/glow-apps.js`, re-run on resize, font load and header changes); when it only squeezes its neighbours (GlowRoom's status pill) a ready update stays as an orange icon. **GlowRoom shows the button at all now**: its one-bar layout moves the Glow apps button into the menu bar after Glow is ready, and the version button used to stay behind in the hidden old header; it now follows the apps button. GlowRoom's service worker now loads scripts and styles network-first like the other apps: it served `shared/glow-apps.js` cache-first and its cache name hadn't changed since 1.23.1, so GlowRoom could keep an old copy with the update button hidden in a menu (`glowroom-v17`; home, chat and lead caches bumped too).
- **1.25.0** – ↩ **Reopen where you left off**: opening Glow again (app icon, desktop shortcut, new window) goes straight back to the Glow app you were in, and GlowChat reopens the chat you had open with the message you hadn't sent (`shared/glow-resume.js` in Glow home's `<head>`; never when Glow home was chosen inside Glow, reloaded, or opened from a link with a question; turn it off in the Glow apps menu). ⬆ **Updates you can see**: a version button sits in the header of every Glow app ("✓ v1.25.0", click to check) and turns into an orange **Update to …** button when a new version is ready (on phones: an orange dot on the Glow apps button). **Install updates by itself** (on by default, switch in the Glow apps menu): a ready update installs when Glow opens or when you switch away, never while a reply streams or unsaved text is typed, then "✓ Glow updated" offers What's new; a stubborn cache can't cause a reload loop. The home service worker never answers `version.json` from its cache. **Used-up Puter allowance, for real this time**: the "resting" flag is also kept in memory (when the browser storage that every juw12.github.io app shares is full, saving it failed and the warning came back on every message), and requests already on their way when the allowance ran out (Arena, Council, a second window) are answered by the backup too. Pictures and videos say plainly when the monthly allowance is used up. GlowChat's self-test now runs in CI (`tests/test_glow_chat_selftest.py`).
- **1.24.1** – 🌸 Pollinations wallet sign-in uses Glow's own publishable App Key (`pk_vjebfB4FX1ZuzGoS`, owned by the juwpegatron Pollinations account): the approval screen shows Glow by name, and GlowChat always asks to come back to one of the registered addresses (`/glow/chat/`, `/glow/chat/app.html`, `/glow/chat/mobile.html`), also when it was opened as `/glow/chat/index.html`.
- **1.24.0** – 🔋 **Low power mode**: one tap next to the token counter (or Settings → AI service & power) caps replies (about 600 tokens, more for thinking models), asks for short answers without follow-ups and sends only the latest ~1,500 tokens of the chat, so every reply uses fewer tokens; replies made this way are marked 🔋. **Main AI service** switch: Auto (Puter → your free keys → Glow Free → this device), Puter, 🌸 **Pollinations** (connect your own Pollen wallet at enter.pollinations.ai: Claude Opus, GPT, Gemini, Kimi, Grok and more, paid with your Pollen, about 1 Pollen per US$1), only your own keys, or only this device. 🧩 **Chrome's built-in AI** (Gemini Nano, desktop Chrome 148+ on a capable PC) joins Glow Offline as free, unlimited, private AI on this device, and when a cloud service can't answer, the AI on this device answers instead. No free service offers top models without limits, so truly unlimited means on-device AI. Optional: set `POLLINATIONS_APP_KEY` in `web/chat/app.js` to a publishable `pk_` app key from enter.pollinations.ai so the sign-in page shows Glow's name.
- **1.23.1** – Puter's own "Low Balance" pop-up is hidden in every Glow app. When the Puter allowance runs out, GlowChat answers quietly with your Gemini/Groq key (or Glow Free) while your chosen model stays selected; the small label under each reply shows which model answered, and Puter is tried again by itself every 30 minutes.
- **1.23.0** – 📁 **Projects** (folders of chats with their own instructions and skills), 🧩 **Skills** (on everywhere or per project), 🎨 Image / 🎬 **Video** modes (Puter txt2vid), 🔑 free **Google Gemini** and **Groq** keys in Settings, and when the Puter allowance runs out GlowChat answers with your Gemini/Groq key or Glow Free instead of an error. A 👑 **GlowLead agent bubble** floats on every Glow page (drag it; turn it off in the Glow apps menu). Projects and skills sync across devices with your Puter account, like chats. Donation links: fill `DONATE_LINKS` in `web/shared/glow-apps.js`.
- **1.22.0** – **Glow everywhere, even offline.**
  - **Glow Offline (on-device AI)**: GlowChat → Settings → *Offline AI on this device* downloads a small open model once (Glow Offline Mini ≈ 0.3 GB, Standard ≈ 0.9 GB, Plus ≈ 1.7 GB; Qwen2.5 Instruct via WebLLM 0.2.86, vendored in `web/shared/vendor/`), then GlowChat keeps answering with no internet: with no connection a chat set to a cloud model is answered by Glow Offline and labelled as such, and the model can also be picked directly. Runs on the GPU in a worker (WebGPU: recent Chrome/Edge on PC and Android, Safari 26 on iPhone/iPad). The model comes from Hugging Face, or ModelScope when that is unreachable (mainland China tries ModelScope first), and is stored in the browser, never on a Glow server. Code: `web/shared/glow-offline-ai.js`, `glow-offline-engine.js`, `glow-offline-worker.js`.
  - **Free iPhone/iPad app**: Glow installs from Safari to the Home Screen with its own icon, launch screens and offline storage (no App Store, no fee); the Glow apps menu shows a step-by-step *Add to Home Screen* sheet on iOS.
  - **Every Glow app opens offline** after one visit (Glow, GlowChat, GlowRoom, GlowLead, Profile, Setup, Download); pages are network-first and fall back to the saved copy after 4 s on a slow connection. Caches: `glowhome-v6`, `glowchat-v12`, `glowroom-v14`, `glowlead-v22`.
  - **Download page** `glow/download/` picks the right install for the visitor's device (Windows `Glow-Setup.exe`, Android APK, iPhone/iPad, Mac, Linux) and explains offline use.
  - **Findable by search engines**: titles, descriptions, Open Graph image, `SoftwareApplication` structured data, `sitemap.xml`, and IndexNow pings (Bing, Yandex, Seznam, Naver…) after each Pages deploy (`tools/indexnow.py`, `.github/workflows/glow-indexnow.yml`). Google needs a one-time Search Console verification by the owner.
  - **Limits**: Glow Offline needs WebGPU and enough GPU memory (WebLLM's figures: Mini ≈ 1 GB, Standard ≈ 1.6–1.9 GB, Plus ≈ 2.5–2.9 GB); the first answer after opening can take a minute or more while the model loads onto the GPU (GlowChat starts loading it when you click the message box); small models are less capable than the cloud ones; the one-time download is blocked on networks that block Hugging Face and ModelScope; GlowRoom crews, web research and image generation still need the internet. Test: `tests/test_glow_offline.py` (static, offline browser checks, and an on-device GPU check with `GLOW_OFFLINE_MODEL_DIR`).
- **1.21.0** – **Language & region.** On first open every Glow app asks for your language (English, Bahasa Indonesia, 简体中文, 繁體中文) and where you are (suggested from the device's language and time zone; change it any time from 🌐 in the menus, Profile & settings or the home footer).
  - **Whole UI translated**: GlowChat, GlowRoom, GlowLead, Profile and Setup (846 phrases + number patterns). A small runtime translator swaps UI text and never touches chat messages, chat titles, mission results or what you type. Phrase lists: `tools/i18n/*.txt` (English || Indonesian || Simplified Chinese); `python apps/glow/tools/build_i18n.py` builds `web/shared/i18n/ui.<lang>.js` and generates Traditional Chinese (Taiwan wording) with OpenCC.
  - **Models per region**: mainland China shows only providers that serve China (DeepSeek, Qwen, GLM, Kimi, MiniMax, Seedream) plus open-weight GPT-OSS/Llama; Hong Kong & Macau hide OpenAI, Claude and Gemini; Taiwan, US, EU and Australia mark DeepSeek ⚠. **Work or government device** mode hides DeepSeek instead. Rules: `REGIONS` in `web/shared/glow-locale.js`.
  - **China**: PIPL cross-border consent before first use, Chinese privacy notice, DeepSeek/Qwen/Kimi/GLM key presets in GlowChat Settings (data stays with the Chinese provider), mainland naming for mainland readers, and a configurable China-reachable cloud endpoint. What still needs a company/lawyer (ICP, CAC filing, labelling) is in `docs/CHINA.md`.
  - **Also**: EU GDPR notice and confirmation, per-region privacy notes (`privacy.html#cn`, `#eu`, `#id`, `#tw`…), Glow Pro price in your currency (≈, rates of 28 Oct 2026), answers use your language and local context, voice input uses your language, flags hidden on Windows (it can't draw them). Test: `tests/test_glow_locale.py`.
- **1.20.2** – GlowChat shows a "Thinking…" indicator with an elapsed timer while a model works (also in Arena and fused answers), so slow models like Glow Free no longer look stuck.
- **1.20.1** – An expired Puter session now shows as signed out in every app (grey avatar, "Sign in again") instead of looking signed in; Profile & settings keeps your account name.
- **1.20.0** – **Profile & settings** for every Glow app: the avatar at the top right (GlowChat: sidebar) opens your name and avatar colour, Puter sign in/switch/out, persona, token usage and monthly allowance, settings, data export/delete and updates (`glow/account/`). GlowRoom got one Glow-style top bar and the warm **Glow Studio** office.
- **1.19.x** – Models ranked by category (Best, Quick, Code, Research, Writing, Images, Free & local), your own persona from a short quiz (Orbis AI Type), token usage meter (cached input counted), image generation, temporary chats, auto-delete and a privacy page.

## Versions and in-app updates

Every Glow app shows its version in the **Glow apps** menu (the grid button). `web/version.json` is the
published version; when it is newer than the version built into `web/shared/glow-apps.js`, the apps show
**Glow x.y.z is ready → Update now**, which clears the Glow caches, refreshes the page files and reloads.
The Android app shows **Download update** (the new APK). To release: bump `version` in `web/version.json`
and `GLOW_VERSION` in `web/shared/glow-apps.js` together (a test checks they match), plus `mobile/package.json`.

GlowRoom always opens inside the current app (a panel in GlowChat, GlowLead and the Glow menu) and keeps
working while the panel is closed; links between Glow apps stay in the same window.

## Install every Glow app (master installer and setup guide)

Guide with all platforms and a diagram of how the apps connect: https://juw12.github.io/projects/glow/setup/

- **Windows PC, one click:** download [Glow-Setup.exe](https://github.com/juw12/projects/releases/download/glow-windows/Glow-Setup.exe), open it and press **Install** (no admin). It adds every app to the Start menu and desktop, installs Glow Hands, and appears in Settings > Apps for uninstalling. Source: `windows/GlowSetup.cs` (built and published to the `glow-windows` release by `.github/workflows/glow-windows.yml`; it runs the latest `install-glow.ps1`).
- **Windows PC, one command** (Win+R, no admin): `powershell -ExecutionPolicy Bypass -c "irm https://raw.githubusercontent.com/juw12/projects/main/apps/glow/install-glow.ps1 | iex"`
  adds Glow, GlowLead, GlowChat and GlowRoom to the Start menu (folder "Glow") and the desktop as Edge/Chrome app
  windows on your normal browser profile (so they share one account, chats and missions), installs or updates
  Glow Hands (auto-starts at login, GlowLead pairs by itself) and opens the guide. Options: `GLOW_SKIP_HANDS=1`,
  `GLOW_NO_DESKTOP=1`, `GLOW_NO_BROWSER=1`, `GLOW_UNINSTALL=1` (removes shortcuts and Glow Hands; chats stay in the browser).
- **Android:** the Glow app APK (GlowLead with its own browser). **iPhone/iPad:** Add to Home Screen; browser missions
  through the instant cloud browser or your PC's Glow Hands (GlowLead -> Glow Hands -> Use from your phone).
- **Linux:** always-on Glow Hands with `hands/install-glow-hands-linux.sh`; apps install from the browser.
- How they connect: one site = one shared browser storage (account, chats, missions, plan); GlowLead delegates to
  GlowChat, the GlowRoom crew and browser control (Glow Hands on a PC at 127.0.0.1, the Android app's browser, or the
  instant cloud browser); phone to PC is a direct WebRTC link. Nothing syncs between different browsers or devices.

## v0.16.0 — Glow plans: Glow Free stays free, Glow Pro for bigger work

- **Glow Free (Rp 0)** keeps everything that worked before: GlowChat, GlowRoom, GlowLead, Glow Free AI, missions
  up to 4 steps, browser missions up to 15 actions, 10 automations, 12 playbooks.
- **Glow Pro** (monthly subscription, price set in Lemon Squeezy): missions up to 8 steps, browser missions up to 40
  actions, 50 automations, 60 playbooks. Open **✦ Plans** in GlowLead (or `glow/lead/#plans`, linked from Glow home).
- **Costs nothing to run.** Payments, tax and invoices: Lemon Squeezy (no monthly fee; it takes a share of each
  sale). License keys are checked by the existing free Cloudflare Worker (`cloud/src/license.js`, `POST /v1/license`)
  through Lemon Squeezy's License API, which needs no secret key. Nothing is stored on a server; the key stays in
  the buyer's browser, is re-checked once a day, and Pro keeps working for 7 days if the check can't be reached.
  The AI itself is free for Glow (Glow Free, or the user's own Puter account).
- **To start selling:** create the Glow Pro subscription in Lemon Squeezy with license keys on, then set
  `PRO_STORE_ID`, `PRO_PRODUCT_ID`, `PRO_CHECKOUT_URL` (and `PRO_PRICE_LABEL`) in `cloud/wrangler.toml`. Until then
  the plans card says "coming soon" and nothing else changes.
- **Fix:** GlowLead now closes the instant cloud browser as soon as a browser mission ends. Before, each mission
  left it open 5 more minutes, using up the shared 10 free browser-minutes a day after about two missions.
- Tests: `cloud/test/license.test.js` (5 checks, fake Lemon Squeezy, runs in the worker workflow); GlowLead
  self-test 26 checks. Cache: `glowlead-v18`.

## v0.15.6 — website goals use the browser, or say plainly that they can't

Found in a real GlowLead run on the live site with the instant cloud browser connected: "Use the browser to open
httpbin.org/forms/post, fill in my name and submit the order" started from Glow home ran without browser control
(only the GlowLead checkbox turns it on), so the GlowRoom crew **invented** the form's confirmation page and the
mission ended "done".
- A goal that must act on a website (use the browser, open/click/log in/fill in/submit/register/order on a site or
  URL; also Indonesian: *pakai browser*, *isi formulir*, *daftar*…) now **turns on browser control automatically when
  it is connected** (instant cloud browser, the Glow app's own browser, or Glow Hands on a PC). Submitting still needs
  your tap. Unattended automations and an explicit "off" are left alone. In GlowLead the checkbox ticks itself
  as you type such a goal.
- When browser control is not connected, the planner is told no worker can open websites and must not imitate a
  website result, and the mission shows how to connect it (Connect browser control → Start instant cloud browser).
- Self-test: 24 checks. Cache: `glowlead-v17`.

## v0.15.5 — prices and budgets are looked up, not guessed

Found in a real GlowLead run: for "used Honda Vario or new Yamaha Gear, budget Rp 18 juta" the planner used only
a Council debate, and the answer stated invented prices, warranty terms and a 4% loan rate that the check
passed as "up to date". Now a goal that mentions prices, budgets or money amounts (Rp, juta, USD…) or
latest/current facts always gets a **🏢 GlowRoom "Check current facts and prices" step first**, and the check
treats numbers without live sources as estimates (criteria that need current facts can't pass on guesses).
Self-test: 23 checks. Cache: `glowlead-v16`.

## v0.15.4 — finished work is never lost to a flaky connection

Found in real GlowLead runs on Glow Free:
- **The final check can fail without losing the mission.** If the last AI call (the check against your
  done-criteria) fails, GlowLead now delivers the team's finished work marked *Result (not fully checked)*
  with a note, instead of ending with "network error" and an empty report.
- **Dropped connections are retried** in the GlowRoom engine (used by GlowLead and GlowRoom): a request that
  fails with "Failed to fetch" is sent again, and a stream cut off mid-answer ("network error") is asked again.
- **No endless "writing…"**: a streamed answer that only sends keep-alive pings is dropped after 45 s without
  new text (4 minutes at most) and retried without streaming.
- **GlowChat no longer spins forever**: each reply has a 75 s answer limit, 45 s without new text while
  streaming, and 4 minutes in total; a stuck or dropped request is sent again once (a long partial answer is
  kept), then a clear "press ↻ Regenerate" message. ■ Stop still cancels at once.
- Self-test: 22 checks. Caches: `glowlead-v15`, `glowroom-v8`, `glowchat-v4`.

## v0.15.0 — Glow Android app and instant cloud browser

- **Glow for Android** (`mobile/`): GlowLead as an app with its own built-in browser, so browser missions run
  on the phone itself with no PC, no cloud and no setup. The browser opens as a panel over GlowLead
  (**Bigger** / **Hide**); you can watch, scroll and type passwords yourself. Same safety rules as Glow Hands:
  web pages only, no local-network addresses, password fields left to you, and a tap to approve before
  submitting, buying, sending, posting or deleting. Download: the `Glow-android.apk` asset of the
  [`glow-android` release](https://github.com/juw12/projects/releases/tag/glow-android). iPhone: not available
  (Apple requires a paid developer account); use the cloud browser instead.
- **Instant cloud browser** (`cloud/`): a hidden browser on Cloudflare's free plan that GlowLead starts with one
  tap, without a GitHub token or any setup. Shared free limit of 10 browser-minutes a day and 3 browsers at
  once; fresh browser every time (no saved logins). Live since 0.15.1, so iPhone users can run browser missions from Safari.
- Shared Glow Hands core (`web/shared/hands-core.js`) so the app, the cloud service and Glow Hands on a PC use
  the same page reading, actions and safety checks. The GitHub cloud browser moved under **Advanced**.
- Guide: [hands/CLOUD.md](hands/CLOUD.md).

## v0.14.0 — Glow Hands without your PC

- **Cloud browser:** on your phone, GlowLead → Connect browser control → **Start cloud browser**. A hidden
  Glow Hands starts on GitHub Actions (`.github/workflows/glow-cloud-hands.yml`) in about a minute and stops
  after 20 minutes, or 8 minutes without use. The private link is derived on both sides from the
  `GLOW_CLOUD_KEY` secret, so nothing secret appears in the public run. It needs a fine-grained GitHub
  token with Actions read/write (stored only on that phone).
- **Always-on server:** `apps/glow/hands/install-glow-hands-linux.sh` sets up Glow Hands on a free Oracle Cloud VM,
  a Raspberry Pi or any Ubuntu machine, starts it at boot and prints a phone QR code. Status shows
  **CONNECTED · SERVER**.
- Glow Hands 0.4.0: `--max-minutes`, `--idle-minutes`, `--quiet`, `--show-phone-link`; headless by default
  on Linux machines without a screen.
- Guide: [hands/CLOUD.md](hands/CLOUD.md).

## v0.13.0 — connect inside the app, and use Glow Hands from your phone

- **No Windows prompt:** Connect browser control connects in one click inside GlowLead, and the installer
  hand-off connects with no click. `--confirm-pairing` brings the Windows Yes/No prompt back.
- **Phone control:** GlowLead on the PC shows a QR code; the phone opens it once and stays linked. Browser steps
  from phone missions run in Glow Hands on the PC over an encrypted WebRTC link (PeerJS signalling and relay),
  after an HMAC challenge proves the phone knows the QR secret. Old links can be revoked in one click.
- Glow Hands 0.3: hidden phone-bridge page, `/phone-link`, `/phone-link/reset`, heartbeat; `--no-phone` option.
- Tests: a phone-sized browser linked from the PC's QR code ran a real browser mission on the PC through the
  public PeerJS service, with the submit approved on the phone; wrong and revoked links were refused.
- Trade-off: all apps on `juw12.github.io` share one origin and storage; see `hands/README.md`.

## v0.12.0 — one-step install and one-click connect for Glow Hands

- **Install on any Windows PC with one command** (Win+R): `hands/install-glow-hands.ps1` installs Python if
  needed, Glow Hands, auto-start at login, and opens GlowLead to connect. Re-running updates in place and keeps
  the pairing.
- **No code to type:** GlowLead finds Glow Hands on ports 8765-8770 and asks it to pair; Glow Hands shows a
  Windows "Allow this browser?" prompt and only shares its code after Yes. Declines cool down for 20 s.
  Discovery only runs after you click Connect (or arrive from the installer), so other visitors never get
  local-network prompts. An older Glow Hands is detected and you are told to update it.
- Fixed: Glow Hands crashed at startup on Windows consoles that cannot print the arrow character.
- Tests: 7 new pairing checks (approve, decline, wrong site/host, cooldown, installer hand-off, outdated
  companion) plus a real run of the installer upgrading an existing install on Windows.

## v0.11.0 — free scheduled missions on GitHub Actions

`runner/run_missions.py` and `.github/workflows/glow-scheduled.yml` run GlowLead missions every day
for free on this public repository: the real GlowLead page in a hidden browser, using Glow Free (no key).
Missions live in the private `GLOW_MISSIONS` secret; reports are a run artifact (kept 30 days) with an
optional issue comment for phone notifications. No browser control or code execution in scheduled runs.
Verified with a live Glow Free run (plan → GlowChat → AI review, about 1.2 minutes) and 5 runner tests.
Setup and privacy notes: `runner/README.md`.

## v0.10.0 — Glow Hands: browser control

GlowLead can now act on websites through **Glow Hands** (`hands/`), a small program on your PC:
open pages, click, type, choose options and fill forms in its own visible browser window.

- New **🖱 Glow Hands** worker, offered to the planner only when a mission ticks *Let Glow Hands use
  my browser* and the companion is connected. Off by default; never enabled by automations.
- One action per turn from a numbered list of the page's controls; up to 15 actions per step.
- **Approval gate enforced by the companion itself:** risky clicks (submit, buy, pay, send, post,
  delete, sign up...) and Enter in forms are refused until you press Approve in GlowLead. Decline
  and Stop work at any point. It never types passwords, card numbers or one-time codes.
- Pairing token, localhost-only listener, origin and Host checks, separate browser profile, and
  local-network pages blocked by default. See `hands/README.md`.
- Tests: 14 new checks with a real browser, including GlowLead's page driving the real companion
  to fill a real form, submitting only after the UI approval, a declined submit never being sent,
  refusal of passwords, Stop during approval, and token/origin/Host/scheme/private-network checks.
  Real websites and free-model reliability on multi-page tasks were not tested.

## v0.9.0 — memory, skills, automations and follow-ups

Closes the most practical gaps with always-on agents that a browser-first app can honestly close.

- **Memory:** tell GlowLead about yourself once (role, location, budget, tone, notes). It is
  snapshotted into each mission's plan and worker briefs when *Use my memory* is on, and shown as
  a badge and in exports. Stored only in this browser; it is sent to your AI provider when used.
- **Skills:** *Save as skill* on a finished mission stores its approved plan. Reusing the skill
  skips re-planning (no planner call) but still shows the plan for review by default.
- **Automations:** repeat any brief or skill daily, on weekdays, or weekly at a set time. Plan
  approval stays on by default and code execution stays off unless ticked. A Web Lock ensures a
  due run starts in only one tab. Missed runs catch up **once** when Glow is next open, never as
  a burst. Optional browser notifications for approvals, results and problems.
  **Limit:** automations run only while a Glow tab is open on that device; this is not a cloud
  scheduler, and nothing runs while the browser or PC is off.
- **Follow-ups:** ask a follow-up under any report; GlowLead plans a new mission with the earlier
  goal and result as context, linked back to it.
- Invalid stored memory or automation entries are ignored rather than breaking the page.

Checks: the hermetic Playwright suite grows to 31 tests (memory on/off reaching planner and
workers, follow-up context, skill reuse without re-planning, schedule maths across daily/weekday/
weekly, single catch-up with approval and notification, one-tab-only runs, create/pause/resume/
delete, invalid storage, mobile layout). Live provider behaviour remains untested.

## v0.8.0 — GlowLead mission control

GlowLead's existing orchestrator is upgraded, not replaced by a fork of Dots.
[invisible_dots](https://github.com/feder-cr/invisible_dots) informed the ideas of visible
work state, approvals and persistent work. No Dots source, branding or VM runtime is included.

- **Task-oriented UI:** responsive mission dashboard, progress counts, searchable/filterable
  history, active mission highlighting, light/dark themes, keyboard focus and reduced-motion styles.
- **Editable approval:** plan review is on by default, including goals handed over from Glow
  home. Edit step titles, instructions, worker assignments and done-criteria before approving.
  Planning itself still sends the brief to the configured AI provider.
- **Permission-aware delegation:** research/drafting mode excludes the crew's `coder` and
  `tester` workers. Generated code execution requires explicit opt-in for each new mission.
  Reusing a mission or playbook resets this permission to off. This is not a VM sandbox or
  per-tool approval system; allowed code still runs in the existing network-capable browser worker.
- **Recovery:** checkpoints at planning, delegation, retry, review and completion; interrupted
  runs offer an explicit resume. Completed steps are retained. Unfinished requests may repeat
  after recovery, so no exactly-once guarantee is claimed. Browser Web Locks prevent two
  GlowLead execution loops from running at once across same-origin tabs. Use HTTPS or localhost
  in a modern browser. Direct GlowChat/GlowRoom runs are separate from this lock.
- **Reusable work:** up to 12 locally saved playbooks, fresh planning on reuse, and full Markdown
  mission exports containing criteria, worker output, source records and an activity trail.
  The newest 50 missions and last 80 activity entries per mission are retained. Export important
  work before older history rotates out or clearing browser storage.
- **Honest results:** omitted, malformed or non-boolean review fields no longer pass criteria.
  Empty responses are failures. A successful unrelated crew step cannot hide failed research,
  including a failed researcher inside an otherwise completed crew mission. Source cards come
  from recorded tool artifacts, not URLs invented in a final report. Collected sources and AI
  review are not independent verification.
- **Storage transparency:** quota failures show a persistent warning and preserve in-memory
  work for export, rather than silently discarding most history. Browser-local storage is still
  not a cross-device sync service. Keep the tab open for execution; background scheduling,
  autonomous computer control and VM isolation are not provided.

### Upgrade checks

The optional Playwright suite (`tests/test_mission_control_browser.py`) blocks external requests
and uses deterministic provider stubs; it also runs the original 21 browser self-checks with the
real crew engine loaded. It covers approvals, edits, interruption/reload, duplicate tabs,
permission routing, malformed reviews, failed research, exports, playbooks, storage failures,
and responsive layouts. This verifies orchestration and UI behavior, not live provider quality,
free-tier availability, or real-world research accuracy.

```bash
python -m pip install playwright==1.55.0
python -m playwright install chromium
python -X utf8 apps/glow/tests/test_mission_control_browser.py
```

Glow itself still has no new runtime dependencies or build step. The scoped Glow workflow
runs static regressions, browser tests, and the existing Pages build/validation on changes.

## v0.7.2 — no made-up answers when research fails
Found in a real GlowLead run: Glow Free sent an empty reply while Nova was planning, the whole GlowRoom mission failed, GlowLead moved on, and GlowChat then invented products and review links that the check passed. Now:
- **GlowRoom keeps going**: an empty AI reply is retried after a short wait (12 s, then 30 s); if Nova's planner still can't answer, the crew uses its standard plan, and if Nova can't write the summary, you get the team's own work instead of an error.
- **GlowLead sends a failed crew mission again once** before giving up on that step.
- **No invented facts**: when live research failed, later steps are told so and must not make up names, prices, ratings or links; the check is told too, and its fix-up round redoes the research with the crew instead of asking GlowChat to guess.
- **Honest report**: if the research never succeeded, the report is marked *⚠ Not checked live* (also in GlowChat) and no criterion is shown as met.
- Self-test: 21 checks (4 new for failed research). Caches: `glowroom-v5`, `glowlead-v3`.

## v0.7.1 — no more endless waiting
Found in a real GlowLead run: a Glow Free request was accepted but never answered, so Nova (and GlowLead) waited forever. Every AI request from GlowRoom/GlowLead now has a 75 s answer timeout and a 45 s stall timeout while streaming; a stuck request is sent again (with a notice) and finally fails with a clear message instead of hanging. GlowLead also scrolls to its progress when a goal arrives from Glow home. Caches: `glowroom-v4`, `glowlead-v2`.

## v0.7.0 — GlowLead, the lead of the Glow apps
A "boss bot" orchestrator, like using one bot to direct Claude Code and Codex, but for the Glow apps (`web/lead/`):
- **Plan → delegate → check → report.** GlowLead turns one goal into 1–4 steps plus 2–4 concrete *done-criteria*, then hands each step to the right worker: **💬 GlowChat** (one model writes/explains), **⚖ GlowChat Council** (Builder, Critic, Judge) or the **🏢 GlowRoom crew** (live web research, code, sources). It never does the work itself.
- **It checks the work.** A review compares the team's output with the done-criteria (✓/✗ per criterion). If something is missing it runs one fix-up round, then checks again, and writes the final report.
- **You stay in charge**: tick *Show me the plan first* to approve the plan before anything runs; ■ Stop at any time; ↻ Try again for failed steps.
- **It controls GlowChat**: every lead becomes one 👑 chat in GlowChat (plan, each worker's output and the checked report), so you can keep asking there. GlowChat's sidebar has *👑 GlowLead: let it lead the job* (what you typed becomes the goal).
- **It owns GlowRoom**: crew missions it starts are saved in GlowRoom's own results with a 👑, GlowRoom shows *👑 Owner: GlowLead* in its header (desktop and phone), and the engine now merges missions saved by another page instead of overwriting them.
- Glow home has a third start button (*👑 Let GlowLead run it*) and a GlowLead card; the app switcher lists GlowLead.
- Works for guests on Glow Free (each AI call may wait ~30 s for the shared limit, so a 3-step lead takes a few minutes); signed-in Glow AI is much faster.
- Self-test: `web/lead/index.html#selftest` (17 checks at v0.7.0, 21 since v0.7.2, with a stubbed AI: planning, routing, Council, GlowRoom hand-off, fix-up round, approval, stop, GlowChat hand-off, escaping). Static tests: `tests/test_glowlead.py`.

## v0.6.1 — fixes from a real end-to-end run
Tested as a first-time visitor on the live site (portfolio → Glow home → GlowChat → GlowRoom → back) with the real free AI:
- **GlowRoom missions no longer fail on Glow Free.** The shared free AI allows about one reply every 30 s and answered the crew's back-to-back calls with "402 Free limit… Retry after N s", which ended the mission. GlowRoom now sends Glow Free calls one at a time and waits out the stated time (with a notice); GlowChat does the same, so Council and quick follow-ups work for guests too.
- **Asking from Glow home answers right away**: no sign-in wall or 15-step tour first; first-timers are answered as guests (sign in any time).
- **Hand-offs start by themselves**: "Give it to GlowRoom" and "🏢 Ask GlowRoom" start the crew immediately; the mission box shows the start of the question.
- **GlowRoom on phones accepts hand-offs** (it ignored `?goal=` and cut missions at 240 characters).
- **Short mission titles** (first line of the goal) in results, toasts, history and Glow home, instead of the whole pasted answer.
- Crew members that hit an error no longer stay "working".
- Portfolio card links are named Glow home / GlowChat / GlowRoom. Caches: `glowhome-v2`, `glowchat-v2`, `glowroom-v2`.

## v0.6.0 — the Glow ecosystem
- **Glow home** (`web/index.html`): a quick-start box (💬 *Ask GlowChat* or 🏢 *Give it to GlowRoom*, with a hint when the request sounds like a job for the crew), **Jump back in** (recent GlowChat chats and GlowRoom missions), app cards with Open / Mobile / Install, and your account.
- **GlowChat** (`web/chat/`) is the former Glow chat app. New launch links: `chat/?q=text` pre-fills the box, `chat/?open=<chat id>` reopens a chat.
- **GlowRoom** (`web/room/`) is Crewroom, **moved** here (not copied) from `apps/virtual-bots`. Its saved crews, missions and settings keep the same browser storage keys.
- **One switcher**: the ✦ Glow apps menu (`web/shared/glow-apps.js`) appears in GlowChat and GlowRoom on desktop and phone, and shows who is signed in.
- **One account**: the Glow AI (Puter) sign-in is shared; GlowChat ↔ GlowRoom hand-offs work as in v0.5.1.
- **Old links keep working**: `/virtual-bots/…` → `/glow/room/…`, `/glow/app.html` and `/glow/mobile.html` → GlowChat, `/mufakat/…` → GlowChat (query and hash kept).
- **Cache fix**: Crewroom's service worker used to delete *every* cache on the site when it updated (including other apps' offline caches). GlowRoom now only removes its own (`glowroom-`/`crewroom-`). Each Glow app has its own cache (`glowhome-v1`, `glowchat-v1`, `glowroom-v1`).

## What it does that single-model chat apps don't
| Mode | What happens |
|---|---|
| **Council** ⚖ | 2–3 agents with different roles (and different models) take turns building, critiquing and revising until they reach **consensus**. Then an impartial **Judge** writes the final answer with what was agreed, what's still open, and a confidence level. Presets: Builder + Critic, Expert panel (Engineer/Designer/Skeptic), Debate, Teacher + Student, Brainstorm. |
| **Arena** ⚔ | One prompt, 2–3 models answering **side by side in parallel**. Vote for the best; your personal **leaderboard** tracks which models actually win for *your* questions. |
| **Chat** | Streaming chat plus one-click **Second opinion** (a different model reviews the answer), regenerate, edit & resend, file attachments (text/code), visible reasoning. |

Plus: sign in or continue as guest, a guided tour, starter prompts, per-reply copy, chat rename
(double-click), chat search, Markdown export, full backup/restore, light/dark/system theme, keyboard
shortcuts (`Ctrl/⌘ K`, `Esc`, `/`, `?`), installable PWA, offline app shell.

## Free by design
Static site, no backend, so hosting is free (GitHub Pages). Everything runs in the browser:

| Provider | Cost | Setup |
|---|---|---|
| Glow Free (default for guests) | Free | None: works right away via Pollinations' anonymous tier (GPT-OSS 20B, shared, rate-limited). When that fails, GlowChat, GlowRoom and GlowLead carry on with OVHcloud's and LLM7's anonymous tiers, which have small allowances (seen in December 2026: two requests a minute for Qwen 3.8, one a year for each other OVHcloud model). Qwen 3.8 reads at most 1,000 characters a question there and stops an answer at 500 tokens (about 330 words): GlowChat shortens longer chats for it and says so on the reply, and an answer that is cut offers to continue; crews ask it only for short parts |
| Glow AI (sign in) | Free for you and for Glow | Click **Sign in**: a free [Puter](https://puter.com) account; GPT, Claude, Gemini, DeepSeek… with no key |
| Demo | Free | None: offline canned replies to show every mode |
| OpenRouter | Free models available | Paste a free key from openrouter.ai/keys in Settings |
| Ollama | Free, private | `OLLAMA_ORIGINS=https://juw12.github.io ollama serve` |
| Any OpenAI-compatible API | Varies | Base URL + key in Settings |

Chats, settings and votes are stored in browser localStorage. API keys are stored there too and sent to the selected provider to authenticate requests. Prompts and attached text are sent to that provider; there is no hosted app backend in this prototype.

## Layout
- `web/index.html`: Glow home; `web/shared/`: the app switcher used by every Glow app
- `web/chat/`: GlowChat, the free static chat app (deployed to Pages)
- `web/room/`: GlowRoom, the AI agent office (formerly Crewroom, `apps/virtual-bots`)
- `web/lead/`: GlowLead, the lead/orchestrator that plans, delegates to GlowChat and GlowRoom, and checks
- `server/`: optional hosted tier with accounts, Free/Pro plans, Stripe subscriptions,
  per-user cost budgets and synced chats (`python apps/glow/server/app.py`). Its
  front-end currently ships Chat + 2-agent Council; Arena and Judge are web-app features
  to port next. Deploy via `server/render.yaml`.
- `tests/test_static_integrity.py`: static checks for the web app
- `tests/verify_api.py`: end-to-end server test (mock LLM + signed Stripe webhooks, 36 checks)
- `docs/BRIEF.md`: product brief

## Test
```bash
python apps/glow/tests/test_static_integrity.py
python apps/glow/tests/verify_api.py
```
In-browser self-test: open `web/chat/index.html#selftest` (94 checks covering chat, council,
judge, arena, voting, export, search, the v0.2.1 fixes, v0.4 sign-in, guest mode, tour,
theme, sync and UI, and the v0.5 model picker, personas, checklists, Fuse, share links and Markdown, and the Crewroom link, using a Puter test double so no real account is touched). Demos: `#demo-council`, `#demo-arena`.

## v0.2.1 fixes
- Demo and self-test links (`#selftest`, `#demo-*`) run in a sandbox and never touch a visitor's saved chats or keys.
- Rate limits (HTTP 429/5xx) are retried automatically with backoff (honours `Retry-After`), which matters on free models.
- Long conversations are trimmed to the most recent ~24k characters so small models don't overflow.
- Consensus only counts when an agent *ends* with `CONSENSUS` (not "no consensus yet").
- Second opinion never falls back to the demo bot when a real model is connected.
- Default models prefer strong general chat models over alphabetical order.

## Honest limits
Glow doesn't train its own model, so answer quality comes from the models you connect.
Deliberation helps catch mistakes but costs more calls (and time) than a single answer.
Free OpenRouter models are rate-limited. Working prototype, not a production service.

## v0.3.0 — renamed Glow
- Formerly Mufakat. Existing browser storage and hosted databases are retained.
- Old web, installed-app and mobile links redirect to the matching Glow page.
- Demo/self-test links still use isolated storage.
- Glow cache cleanup is restricted to Glow, preserving other apps on the same origin.
- Glow is a prototype brand chosen by the owner, not a unique or trademark-cleared name.

## v0.5.1 — connected to Crewroom (now GlowRoom)
- **Glow → Crewroom**: the 🏢 Crewroom button in the sidebar hands whatever you typed to Crewroom's AI crew (web research, code, media) as their mission; **🏢 Ask the crew** under any reply sends the question plus Glow's answer so the crew can check and extend it.
- **Crewroom → Glow**: finished crew results arrive in Glow as a chat marked 🏢, so you can keep asking about them. Both apps share one Glow account and the same Glow AI models.
- Works because both apps live on the same site (shared browser storage); nothing goes through a server.

## v0.5.0 — choose your model, personas, checklists
- **Model picker**: searchable dropdown grouped by provider with badges (Free, Fast, Reasoning, Smart, Local), ★ favourites, keyboard navigation. Guests see Glow AI models with a 🔒; picking one opens sign-in and selects it afterwards. Signed-in users can show every Glow AI model.
- **Personas per chat**: Default, Planner, Tutor, Coder, Writer, Critic, Translator, plus your own **custom instructions** (Settings) applied to every mode.
- **Interactive checklists**: `- [ ]` tasks in replies become tickable checkboxes with a progress bar; ticks are saved and included in exports. The *Make a plan* starter uses the Planner.
- **Follow-up chips**: 2–3 suggested next questions under each reply (can be turned off).
- **Arena Fuse**: merge the side-by-side answers into one best answer.
- **Improve prompt** (with undo), **voice input** and **Listen** (read aloud) where the browser supports it.
- **Share by link**: a chat is compressed into the link itself; no server stores it. Imports are sanitized.
- **Fixes**: Markdown tables, safe links, nested/numbered lists, blockquotes; autoscroll no longer yanks you down while reading (↓ Latest button); pinned chats; character/token counter; print layout.

## v0.4.0 — sign in, guest mode, guided tour, themes
- **Welcome screen**: *Sign in* (free real AI) or *Continue as guest* (demo, own keys, Ollama). Existing chats and keys are kept; switch any time from the sidebar or Settings.
- **Glow AI**: signed-in users get curated models (GPT-5 mini, Gemini 2.5 Flash, Claude Haiku 4.5, DeepSeek, Grok and more), streamed through [Puter.js](https://docs.puter.com). Puter's User-Pays model runs them on each person's own free Puter allowance, so there is no API key and no bill for Glow. The model list is filtered against Puter's live catalogue.
- **Chat sync**: when signed in, chats, votes and deletions sync to the user's Puter key-value storage (split into parts under the 400 KB value limit). API keys are never synced. Can be turned off in Settings.
- **Guided tour**: 11 spotlight steps (model picker, composer, Council, Arena, search, export, theme, account, settings), Next/Back/Skip, arrow keys and Esc; replay with `?` or Settings. Works on mobile by opening the sidebar for sidebar steps.
- **Theme**: follows the device by default; toggle in the top bar, welcome screen or sidebar, or choose System/Light/Dark in Settings.
- **UI**: starter prompt cards, per-reply Copy, toast feedback, chat rename, glow accents, focus rings, message animations (reduced-motion respected). Chat error notices no longer disappear right after they appear.
- **Honest limits**: Puter is a third-party service and needs a person to sign in (a popup); its free allowance is limited and set by Puter. If Puter can't be reached, guest mode keeps working.

## v0.4.1 — real AI for guests, no sign-up
- Guests now get real answers immediately: **Glow Free** (GPT-OSS 20B via Pollinations' anonymous tier, no key, no account) is the default model, so typing and pressing Enter works like a normal AI chat. Demo stays available.
- Your own strong models (OpenRouter key, signed-in Glow AI, local Ollama) still take priority when connected.
- Friendly messages when the free service is busy (it's shared and rate-limited; requests are retried automatically) or the network is down.

## v0.4.2 — visible rate-limit notice
- When the free guest AI (or any provider) throttles a reply, a clear notice appears above the message box on desktop and mobile: why it's waiting, a live retry countdown and the attempt number. It disappears as soon as the reply starts.
- If retries run out, the notice stays (with a "Sign in for faster AI" shortcut for guests) until the user dismisses it or tries again. Throttling reported inside the stream is caught too.
