// Glow: free, browser-only AI chat where models deliberate to consensus.
// Modes: Chat · Council (2–3 agents + Judge) · Arena (side-by-side model vote).
// No Glow backend: chats live in local storage. Optional sign-in uses Puter (puter.com), whose
// User-Pays model runs AI on each visitor's own free Puter allowance and can sync chats to their account.
// Prompts and credentials are sent only to the provider the visitor chooses.
"use strict";

const $ = (id) => document.getElementById(id);
const byId = (id) => document.getElementById(id); // for elements that are created on the fly (persona studio, usage panel)
const TEST_HASHES = ["#selftest", "#demo", "#demo-council", "#demo-arena"];
const TEST_MODE = TEST_HASHES.includes(location.hash);
// Demos and self-tests use their own sandbox so they never touch a visitor's saved chats or keys.
// Keep the original production storage key so the rename preserves chats, keys and votes.
// GitHub Pages paths share the same origin; no copying or deletion is necessary.
const STORE_KEY = TEST_MODE ? "glow.sandbox" : "mufakat.v1";
const MAX_CONTEXT_CHARS = 24000;
const MAX_RETRIES = 3;
// 🔋 Low power mode: shorter answers and less chat history sent, so every reply costs fewer tokens.
const LOW_POWER_CONTEXT_CHARS = 6000; // about 1,500 tokens of recent chat instead of about 6,000
const LOW_POWER_MESSAGE_CHARS = 4000; // a long pasted text is shortened in the middle
const LOW_POWER_MAX_TOKENS = 600; // reply cap; reasoning models get more because their thinking counts too
const LOW_POWER_REASONING_MAX_TOKENS = 1600;
const LOW_POWER_INSTRUCTION = "\n\nLow power mode is on: use as few words as fully answer the question (usually 1 to 4 short sentences or a few bullets, under about 120 words). Think briefly. No greeting, no restating the question and no closing summary. Write more only when the user asks for detail.";
const LOW_POWER_KEY = "glow.lowPower"; // shared with the other Glow apps on this site
const OPENROUTER_URL = "https://openrouter.ai/api/v1";
// Free with your own key (no card): Google AI Studio (Gemini), Groq and Mistral. All are OpenAI-compatible and
// answer browsers directly (CORS). Each key has its own daily/monthly limit, so together they last much longer.
// (Checked 2026-10: Cerebras now needs a card and a 30-day trial credit; GitHub Models, SambaNova and NVIDIA
// don't answer browsers directly, so they can't be used without a server.)
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/openai";
const GROQ_URL = "https://api.groq.com/openai/v1";
const MISTRAL_URL = "https://api.mistral.ai/v1";
// Your own free keys (OpenRouter, Gemini, Groq, Mistral) are hidden for now: Settings doesn't show them, their
// models aren't listed or used as backups, and keys saved earlier stay stored (unused). true brings them back.
const OWN_FREE_KEYS_SHOWN = false;
// Ollama and "Any OpenAI-compatible API" (incl. the China providers) are hidden for now the same way: no Settings
// fields, no models from them, saved addresses and keys kept (unused). true brings them back.
const OWN_AI_SERVICES_SHOWN = false;
// With both hidden, the whole "Your own AI keys" section, the "Only my own API keys" service and the
// "🔑 Use my own keys" button are hidden too.
const OWN_AI_SETUP_SHOWN = OWN_FREE_KEYS_SHOWN || OWN_AI_SERVICES_SHOWN;
const KEY_PROVIDERS = [
  { id: "gemini", name: "Gemini", setting: "geminiKey", base: GEMINI_URL, group: "Google Gemini: free with your key", skip: /embed|imagen|veo|tts|aqa|learnlm|image|audio|live|robotics|computer-use/i },
  { id: "groq", name: "Groq", setting: "groqKey", base: GROQ_URL, group: "Groq: free with your key", skip: /whisper|tts|guard|playai|orpheus|prompt-guard|compound/i },
  // Mistral lists every model twice (dated and "-latest"); only the "-latest" names are shown.
  { id: "mistral", name: "Mistral", setting: "mistralKey", base: MISTRAL_URL, group: "Mistral: free with your key", only: /-latest$/, skip: /embed|moderation|ocr|voxtral|transcribe|audio/i },
];
// Free AI for guests with no key or sign-up: Pollinations' anonymous tier (shared and rate-limited).
const FREE_AI_URL = "https://text.pollinations.ai/openai";
const FREE_MODEL = { value: "free::openai-fast", label: "Glow Free: GPT-OSS 20B (no sign-in needed)", short: "Glow Free", group: "Free: works right away" };
// More free AI with no key and no sign-up, built in like Glow Free (checked 2026-10; both answer browsers directly):
// OVHcloud AI Endpoints' anonymous tier (a limit for each model, per network; in December 2026 Qwen 3.8 took 2 requests
// a minute and the others one a year) and LLM7.io's anonymous tier. Every service has its own limit too, so when
// one is busy or used up Glow switches to the next one by itself. (Checked and left out: AI Horde, a slow volunteer
// queue of mostly role-play models; DeepInfra, mlvoca and others that now need a key or don't answer browsers.)
const OVH_FREE_URL = "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1";
const LLM7_URL = "https://api.llm7.io/v1";
const KEYLESS_PROVIDERS = {
  ovh: { name: "OVHcloud", base: OVH_FREE_URL, limitPerModel: true },
  llm7: { name: "LLM7", base: LLM7_URL, limitPerModel: false },
};
// Best first: this is also the order in which they take over from each other. `settings` goes with every request.
// `maxPrompt`: the most it reads without an account, in characters, with Glow's instructions and the earlier messages
// counted in (one more and it answers error 400). Longer chats are shortened for it: see fitPrompt. Qwen 3.8 also stops
// every answer at 500 tokens there, whatever length is asked for, so it skips the thinking and is asked to be short.
const KEYLESS_MODELS = [
  { value: "ovh::Qwen3.8-27B", label: "Free: Qwen 3.8 27B (OVHcloud, no sign-in needed)", short: "Qwen 3.8 27B", group: FREE_MODEL.group, maxPrompt: 1000, settings: { reasoning_effort: "none" } },
  { value: "ovh::Meta-Llama-3_3-70B-Instruct", label: "Free: Llama 3.3 70B (OVHcloud, no sign-in needed)", short: "Llama 3.3 70B", group: FREE_MODEL.group },
  { value: "ovh::gpt-oss-120b", label: "Free: GPT-OSS 120B (OVHcloud, no sign-in needed)", short: "GPT-OSS 120B", group: FREE_MODEL.group },
  { value: "ovh::Qwen3.5-397B-A17B", label: "Free: Qwen 3.5 397B (OVHcloud, no sign-in needed)", short: "Qwen 3.5 397B", group: FREE_MODEL.group },
  { value: "ovh::Mistral-Small-3.2-24B-Instruct-2506", label: "Free: Mistral Small 3.2 (OVHcloud, no sign-in needed)", short: "Mistral Small 3.2", group: FREE_MODEL.group },
  { value: "llm7::default", label: "Free: LLM7 auto-pick (no sign-in needed)", short: "LLM7", group: FREE_MODEL.group },
];
// The free-key services whose keys are used (none while they are hidden).
function ownFreeKeyProviders() {
  return OWN_FREE_KEYS_SHOWN ? KEY_PROVIDERS : [];
}
function isKeylessProvider(provider) {
  return Object.prototype.hasOwnProperty.call(KEYLESS_PROVIDERS, provider);
}
// Pollinations (pollinations.ai): an alternative to Puter. Each person connects their own Pollinations wallet
// ("Bring Your Own Pollen"): they sign in with GitHub, approve a Pollen budget for Glow, and their own Pollen
// pays for replies. Glow never pays and never sees payment details.
const POLLINATIONS_URL = "https://gen.pollinations.ai/v1";
const POLLINATIONS_ACCOUNT_URL = "https://gen.pollinations.ai/account";
const POLLINATIONS_AUTHORIZE_URL = "https://enter.pollinations.ai/authorize";
// Glow's App Key from enter.pollinations.ai → Keys → Apps. It is a publishable key (pk_…, safe to publish);
// its registered return addresses are …/chat/, …/chat/app.html and …/chat/mobile.html, and the approval
// screen shows Glow's name.
const POLLINATIONS_APP_KEY = "pk_vjebfB4FX1ZuzGoS";
const POLLINATIONS_STATE_KEY = "glow.pollinationsState";
// Chrome's built-in AI (Gemini Nano through the Prompt API): free, unlimited and private on supported desktops.
const CHROME_AI_MODEL = { value: "chrome::gemini-nano", label: "Chrome built-in AI: Gemini Nano (on this device, unlimited)", short: "Chrome AI", group: "On this device: works offline" };
// Main AI service (Settings → AI service & power). Every choice except "On this device" keeps Glow Free and the
// AI on this device as a last resort, so answers don't stop when a service runs out.
const AI_SERVICES = {
  auto: { providers: null, note: `Glow uses Puter while your free allowance lasts, then ${OWN_FREE_KEYS_SHOWN ? "your own free keys, then " : ""}free AI that needs no sign-in (OVHcloud, LLM7 and Glow Free), and finally the AI on this device, so answers never stop.` },
  puter: { providers: ["puter", "puterimg", "putervid"], note: "Top models (Claude, GPT, Gemini and more) on your free monthly Puter allowance. When it runs out, Glow Free and the AI on this device take over." },
  pollinations: { providers: ["pollen"], note: "Top models paid with your own Pollen. Connect your Pollinations wallet below; Glow Free and the AI on this device answer if it runs out." },
  keys: { providers: ["gemini", "groq", "mistral", "openrouter", "custom", "ollama"], note: `Only your own keys (${OWN_FREE_KEYS_SHOWN ? "Gemini, Groq, Mistral, OpenRouter, " : ""}Ollama or another API), with Glow Free and the AI on this device as backup.` },
  device: { providers: [], note: "Free, unlimited and private: only the AI on this device answers (Glow Offline or Chrome's built-in AI) and nothing you type leaves the device. These models are smaller than cloud AI." },
};
const ALWAYS_AVAILABLE_PROVIDERS = ["demo", "local", "chrome", "library"];
// Chrome's first availability check can take seconds, so the model list waits at most this long for it.
const CHROME_AI_WAIT_MS = 1500;
const CHROME_AI_TEXT = {
  available: "✓ Chrome's built-in AI (Gemini Nano) is ready on this device: free, unlimited and private.",
  downloadable: "Chrome can download its built-in AI (Gemini Nano) once for free, unlimited and private answers on this device.",
  downloading: "Chrome is downloading its built-in AI…",
  unavailable: "Chrome's built-in AI isn't available here (it needs desktop Chrome 148 or newer on a capable computer). Glow Offline, further down in Settings, works on more devices.",
};
const SYSTEM_PROMPT = "You are a helpful, accurate and thoughtful assistant. Format answers with Markdown.";
const MAX_ATTACHMENT_CHARS = 100000;
const PERSONAS = {
  default: { icon: "✨", name: "Default", prompt: SYSTEM_PROMPT },
  planner: { icon: "🗺", name: "Planner", prompt: "You are a practical planner. Turn the user's idea or goal into a clear, doable plan. Start with a one-line **Goal**. Then list the steps as Markdown task lists using '- [ ]' checkboxes, grouped under short milestone headings; each task must be concrete and small, with a rough time estimate in brackets. Finish with '**Do this first:**' and the single next action. Use Markdown." },
  tutor: { icon: "🎓", name: "Tutor", prompt: "You are a patient tutor. Explain step by step in simple words with one concrete everyday example, then ask one short question to check understanding. Use Markdown." },
  coder: { icon: "💻", name: "Coder", prompt: "You are a senior software engineer. Give correct, complete, runnable code in fenced code blocks with language tags, then a short explanation of how it works and how to run it. Point out edge cases. Use Markdown." },
  writer: { icon: "✍", name: "Writer", prompt: "You are a skilled editor and writer. Improve clarity, flow and tone while keeping the author's meaning. When the user gives text, return the improved version first, then 2-3 bullet notes on what you changed. Use Markdown." },
  critic: { icon: "🔍", name: "Critic", prompt: "You are a constructive critic and risk analyst. Find the weaknesses, hidden assumptions, risks and counter-arguments in the user's idea, ranked by importance, and suggest a fix for each. Be direct but fair. Use Markdown." },
  translator: { icon: "🌐", name: "Translator", prompt: "You are a professional translator. Detect the language of the user's text. If it is Indonesian, translate it into natural English; otherwise translate it into natural Indonesian, unless the user names another target language. Keep the meaning, tone and formatting. Reply with the translation, then one short note about any tricky phrase." },
};
// Personal personas follow Orbis's "AI Type" (apps/orbis): five ways people work with AI. A persona is
// created by the person themselves: never inferred from their messages, stored privately in this browser
// (and their own synced account, if they turn sync on), and it should never hold sensitive data.
const AI_TYPES = {
  professor: { icon: "🦉", name: "The Professor", nickname: "The Scholar (Owl)", oneliner: "Understands how AI works before trusting it", strengths: ["Analytical and deep", "Wants the concepts", "Verifies sources"], watchout: "Can over-analyse before acting", help: "explain the why briefly, then end with a clear good-enough next step", color: "#4F46E5", archetype: "Indigo",
    prompt: "They like to understand how things work before trusting them: explain the reasoning and the key concepts briefly, say how to verify important facts and flag uncertainty. Then help them act: end with one clear, good-enough next step so they don't over-analyse." },
  builder: { icon: "🐝", name: "The Builder", nickname: "The Assembler (Bee)", oneliner: "Learns by making real things", strengths: ["Practical and results-oriented", "Quick with new tools", "Focused on real use"], watchout: "May skip the deeper understanding", help: "lead with something usable right away, plus one line on why it works", color: "#16A34A", archetype: "Jade",
    prompt: "They learn by making real things: lead with something concrete they can use right away (steps, code, a template or a draft), keep theory short, and add one line on why it works so they don't skip the understanding." },
  detective: { icon: "🦌", name: "The Detective", nickname: "The Investigator (Mouse Deer)", oneliner: "Verifies, cross-checks and hunts hallucinations", strengths: ["Detailed and meticulous", "Healthy scepticism", "Spots inconsistencies"], watchout: "Can be so sceptical it slows them down", help: "separate facts from guesses and say clearly when something is well established", color: "#0284C7", archetype: "Cerulean",
    prompt: "They verify and cross-check: be precise, separate facts from guesses, point out what could be wrong and how to check it, and never invent sources or numbers. Say plainly when something is well established so they can trust it and move on." },
  guardian: { icon: "🦎", name: "The Guardian", nickname: "The Keeper (Komodo)", oneliner: "Guards data, ethics and safe use", strengths: ["Ethical and responsible", "Aware of privacy and risk", "Protects others"], watchout: "Can be too cautious to act", help: "flag real risks, then always give a safe way forward", color: "#64748B", archetype: "Stone",
    prompt: "They care about data, ethics and safe use: point out privacy, security and fairness risks when they matter, suggest the safe option, and never ask for sensitive personal data. Balance caution with a practical way forward so they can still act." },
  allrounder: { icon: "🐒", name: "The All-Rounder", nickname: "The Versatile (Monkey)", oneliner: "Uses AI for everything, balancing speed and care", strengths: ["Flexible and adaptive", "Works in many contexts", "Natural collaborator"], watchout: "May lack depth in one area", help: "give the quick answer first and offer to go deeper", color: "#0D9488", archetype: "Teal",
    prompt: "They use AI for many kinds of tasks and balance speed and care: match the depth to the question, give the quick answer first and offer to go deeper when it would help." },
};
// Five everyday situations adapted from the Orbis AI Type test; each answer points to one type.
const PERSONA_QUIZ = [
  { q: "You get a new AI tool at work. What do you do first?", a: [
    ["professor", "Read how it works and where its limits are"],
    ["builder", "Try it right away on a real task"],
    ["detective", "Test it with questions I already know the answers to"],
    ["guardian", "Check what it does with my data"],
    ["allrounder", "Try a bit of everything and see where it helps"],
  ] },
  { q: "The AI gives you a confident answer with a statistic. You…", a: [
    ["detective", "Look up the source before using it"],
    ["professor", "Ask it to explain where the number comes from"],
    ["builder", "Use it if it looks right and keep going"],
    ["guardian", "Think about who could be harmed if it's wrong"],
    ["allrounder", "Depends on how important the task is"],
  ] },
  { q: "What makes an AI answer perfect for you?", a: [
    ["builder", "Something I can use immediately: steps, code, a template"],
    ["professor", "A clear explanation of why, not just what"],
    ["detective", "Facts separated from guesses, with how to check them"],
    ["guardian", "Safe advice that respects privacy and people"],
    ["allrounder", "Short first, more detail when I ask"],
  ] },
  { q: "A friend starts an AI project and asks for your help. Your role?", a: [
    ["builder", "I build the first working version"],
    ["professor", "I explain the concepts behind it"],
    ["detective", "I test it and find the bugs"],
    ["guardian", "I make sure it's safe and fair"],
    ["allrounder", "Whatever the team needs that day"],
  ] },
  { q: "When the AI gets something wrong, you…", a: [
    ["detective", "Expected it: that's why I double-check"],
    ["professor", "Want to understand why it happened"],
    ["builder", "Rephrase and try again quickly"],
    ["guardian", "Ask whether AI should be used for this at all"],
    ["allrounder", "Shrug, fix it and keep going"],
  ] },
];
const PERSONA_TONES = {
  warm: ["😊 Warm & friendly", "Be warm, encouraging and friendly, like a supportive friend who knows a lot."],
  direct: ["🎯 Direct", "Be direct and to the point: no filler, no flattery, plain words."],
  playful: ["😄 Playful", "Be light and playful with a bit of humour, while staying accurate and useful."],
  professional: ["👔 Professional", "Be calm, polished and professional, like a trusted consultant."],
};
const PERSONA_LENGTHS = {
  short: ["Short", "Keep answers short: a few sentences or bullets, unless they ask for more."],
  balanced: ["Balanced", "Keep answers focused: as long as needed and no longer."],
  detailed: ["Detailed", "Give thorough, well-structured answers with examples."],
};
const PERSONA_LANGUAGES = {
  auto: ["Match my language", "Reply in the language the user writes in."],
  en: ["English", "Reply in English unless the user asks otherwise."],
  id: ["Bahasa Indonesia", "Reply in natural Bahasa Indonesia unless the user asks otherwise."],
  "zh-CN": ["简体中文", "Reply in natural Simplified Chinese (简体中文) unless the user asks otherwise."],
  "zh-TW": ["繁體中文", "Reply in natural Traditional Chinese (繁體中文) unless the user asks otherwise."],
};
const FOLLOW_UP_INSTRUCTION = "\n\nAfter your answer, add a final section exactly in this form:\nFollow-ups:\n- <short question>\n- <short question>\nwith 2 or 3 natural next questions the user might ask. Write the follow-ups in exactly the same language as the user's last message (for example English if they wrote English, Indonesian if they wrote Indonesian). Keep the heading \"Follow-ups:\" in English.";
const FOLLOW_UPS = /\n+[*_]{0,2}Follow[- ]?ups?[*_]{0,2}:?[*_]{0,2}:?[ \t]*\n((?:[ \t]*(?:[-*•]|\d+[.)])[ \t]+.+(?:\n|$)){1,4})\s*$/i;
const IMPROVE_PROMPT = "You rewrite prompts so an AI assistant can answer them well. Keep the user's language, intent and every detail they gave. Make it specific: state the goal, the context worth including, the desired format and length, and any constraints. If key information is missing, add short [placeholders] for the user to fill in. Reply with the improved prompt only: no preamble, no quotes.";
const FUSE_PROMPT = "You are an expert editor. You receive several AI answers to the same question. Merge them into ONE answer that is better than each of them: keep the correct, useful and specific parts, fix mistakes, remove repetition, resolve disagreements by choosing what is best supported (briefly note any real disagreement), and keep a clear structure. Do not refer to 'Answer A/B' unless it genuinely helps. Use Markdown.";
const MAX_SHARE_CHARS = 60000;
const AGENT_COLORS = ["a", "b", "c"];
const PUTER_SDK_URL = "https://js.puter.com/v2/";
// Curated Glow AI models served through Puter: dependable picks used before the live catalogue loads,
// as 🔒 previews for guests and as fallbacks. Retired ids are filtered out against Puter's live catalogue.
const PUTER_MODELS = [
  ["gpt-5-mini", "GPT-5 mini"],
  ["claude-haiku-5-5", "Claude Haiku 5.5"],
  ["gemini-3.8-flash", "Gemini 3.8 Flash"],
  ["deepseek-flash", "DeepSeek Flash"],
  ["claude-haiku-4-5", "Claude Haiku 4.5"],
  ["gemini-2.5-flash", "Gemini 2.5 Flash"],
  ["gpt-5-nano", "GPT-5 nano (fastest, lightest)"],
  ["gemini-2.5-flash-lite", "Gemini 2.5 Flash-Lite (light)"],
  ["claude-sonnet-5-5", "Claude Sonnet 5.5"],
  ["gpt-6.1-sol", "GPT-6.1 Sol"],
  ["gemini-3.1-pro-preview", "Gemini 3.1 Pro"],
  ["claude-opus-5-5", "Claude Opus 5.5"],
  ["kimi-k2.7-code", "Kimi K2.7 Code"],
  ["grok-4-1-fast-non-reasoning", "Grok 4.1 Fast"],
  ["gpt-4o-mini", "GPT-4o mini"],
];
// Image models (Puter txt2img), best first. "quality" keeps each picture cheap on the free allowance.
const IMAGE_MODELS = [
  { id: "gpt-image-2", name: "GPT Image 2", quality: "low" },
  { id: "gemini-3.1-flash-image", name: "Nano Banana (Gemini 3.1 Flash Image)" },
  { id: "gemini-3-pro-image", name: "Nano Banana Pro (Gemini 3 Pro Image)", premium: true },
  { id: "black-forest-labs/flux-2-pro", name: "FLUX.2 Pro" },
  { id: "bytedance/seedream-4.5", name: "Seedream 4.5" },
  { id: "black-forest-labs/flux-schnell", name: "FLUX.1 Schnell (fastest, lightest)", light: true },
];
// Video models (Puter txt2vid), cheapest first. Ids from docs.puter.com/AI/txt2vid. Videos cost far more than chat.
const VIDEO_MODELS = [
  { id: "kling-2.5-turbo", name: "Kling 2.5 Turbo (cheapest)", light: true },
  { id: "wan2.7-t2v", name: "Wan 2.7 (with sound)" },
  { id: "seedance-2-0-fast", name: "Seedance 2.0 Fast" },
  { id: "kling-3.0-turbo", name: "Kling 3.0 Turbo (with sound)" },
  { id: "seedance-2-5", name: "Seedance 2.5", premium: true },
];
const VIDEO_SECONDS = 5;
function isMediaModel(value) {
  return /^puter(img|vid)::/.test(String(value || ""));
}
// The model menu is organised by what people want to do; each list is ranked best first.
const MODEL_CATEGORIES = [
  { key: "best", icon: "⭐", label: "Best", hint: "The strongest all-round models, best first. Premium ones use more of your free allowance." },
  { key: "quick", icon: "⚡", label: "Quick", hint: "Fast and light: great answers that save your allowance. Glow's default." },
  { key: "code", icon: "💻", label: "Code", hint: "Best for writing, fixing and explaining code." },
  { key: "research", icon: "🔎", label: "Research", hint: "Deep reasoning and long documents. Slower, and uses more allowance." },
  { key: "writing", icon: "✍", label: "Writing", hint: "Natural, polished writing, editing and translation." },
  { key: "media", icon: "🎨", label: "Image", hint: "Image mode: describe a picture and Glow draws it. Pictures are saved in this browser." },
  { key: "video", icon: "🎬", label: "Video", hint: "Video mode: describe a 5-second clip (subject, motion, camera). One clip uses as much allowance as hundreds of chat replies; Kling 2.5 Turbo is the cheapest." },
  { key: "free", icon: "🆓", label: "Free & local", hint: "Works without signing in: Glow Free, your own keys and models on your own computer." },
];
// Model families per category, best first. Within a family the newest release wins, so new versions
// (for example a future claude-opus-6) rank automatically without code changes.
const CATEGORY_FAMILIES = {
  best: [/^claude-opus-\d/, /^gpt-\d+(\.\d+)?-sol\b/, /^gemini-\d+(\.\d+)?-pro\b|^gemini-4/, /^claude-sonnet-\d/, /^grok-\d+(\.\d+)?$/, /^kimi-k\d+(\.\d+)?(-pro)?$/, /^deepseek-v\d+(\.\d+)?-pro\b/, /^qwen\d+(\.\d+)?-max\b/, /^glm-\d+(\.\d+)?$/, /^mistral-large-/],
  quick: [/^claude-haiku-\d/, /^gpt-\d+(\.\d+)?-luna\b/, /^gemini-\d+(\.\d+)?-flash(?!-lite|-image)/, /^gpt-5-mini\b/, /^deepseek-flash\b/, /^glm-\d+(\.\d+)?-flash$/, /^qwen\d+(\.\d+)?-flash$/, /^gemini-\d+(\.\d+)?-flash-lite(?!-image)/, /^gpt-5-nano\b/, /^mistral-small-/, /^grok-4-1-fast/, /^gpt-4o-mini\b/],
  code: [/^claude-opus-\d/, /^gpt-\d+(\.\d+)?-codex\b/, /^claude-sonnet-\d/, /^gpt-\d+(\.\d+)?-sol\b/, /^kimi-k\d+(\.\d+)?-code$/, /^gemini-\d+(\.\d+)?-pro\b|^gemini-4/, /^grok-build/, /^qwen\d+(\.\d+)?-coder/, /^deepseek-v\d+(\.\d+)?-pro\b/, /^glm-\d+(\.\d+)?$/, /^codestral-/, /^minimax-m\d+(\.\d+)?$/, /^claude-haiku-\d/],
  research: [/^gpt-\d+(\.\d+)?-pro\b/, /^gemini-\d+(\.\d+)?-pro\b|^gemini-4/, /^claude-opus-\d/, /^gpt-\d+(\.\d+)?-astra\b/, /^grok-\d+(\.\d+)?$/, /^kimi-k\d+(\.\d+)?-pro$/, /^deepseek-v\d+(\.\d+)?-pro\b/, /^qwen\d+(\.\d+)?-max\b/, /^claude-sonnet-\d/],
  writing: [/^claude-sonnet-\d/, /^claude-opus-\d/, /^gpt-\d+(\.\d+)?-terra\b/, /^gpt-\d+(\.\d+)?-sol\b/, /^gemini-\d+(\.\d+)?-pro\b|^gemini-4/, /^kimi-k\d+(\.\d+)?$/, /^mistral-(medium|large)-/, /^claude-haiku-\d/, /^gpt-5-mini\b/],
};
// Catalogue entries that are not chat models (or only work through special APIs).
const CATALOGUE_SKIP = /embed|tts|whisper|transcri|image|video|moderation|rerank|ocr|speech|audio|realtime|robotics|customtools|livetranslate|decision-model/i;
// Output price (US cents per million tokens) above which a model is marked Premium, and below which Light.
const PREMIUM_CENTS = 1200;
const LIGHT_CENTS = 150;
const CLOUD_PREFIX = "glow.sync.";
const CLOUD_CHUNK_CHARS = 120000; // ≤ 360 KB per value even for 3-byte UTF-8 text (Puter limit 400 KB)
const CLOUD_MAX_PARTS = 40;
const CLOUD_PUSH_DELAY_MS = 4000;

const state = loadState();
let models = [];
let regionHiddenModels = 0; // models left out because their provider doesn't serve the chosen region
let current = null;
let pendingFiles = [];
const controllers = new Set();
let councilRunning = false;
let puterSignedIn = false;
let puterCatalogue = null;
let puterCatalogueList = null;
let puterAllowance = null; // { remaining, total, checked } from puter.auth.getMonthlyUsage()
let puterPromise = null;
let cloudTimer = null;
let lastCloudPayload = "";
let cloudBusy = false;

/* ================= persistence ================= */
function loadState() {
  const defaults = {
    settings: {
      openrouterKey: "",
      geminiKey: "",
      groqKey: "",
      mistralKey: "",
      showPaid: false,
      ollamaUrl: "http://localhost:11434",
      customUrl: "",
      customKey: "",
      lastModel: "demo::demo",
      theme: "system",
      account: "",
      accountName: "",
      cloudSync: true,
      tourDone: false,
      customInstructions: "",
      followUps: true,
      favoriteModels: [],
      modelCategory: "",
      customPersonas: [],
      defaultPersona: "default",
      personaOnboarded: false,
      displayName: "",
      accountTemp: false,
      retentionDays: 0,
      offlineModel: "",
      libraryOff: false,
      lowPower: false,
      aiService: "auto",
      pollinationsKey: "",
    },
    conversations: [],
    arenaStats: {},
    deleted: {},
    usage: { days: {} },
    projects: [],
    skills: [],
  };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved) {
      return {
        settings: { ...defaults.settings, ...saved.settings },
        conversations: saved.conversations || [],
        arenaStats: saved.arenaStats || {},
        deleted: saved.deleted || {},
        usage: saved.usage && saved.usage.days ? saved.usage : { days: {} },
        projects: Array.isArray(saved.projects) ? saved.projects : [],
        skills: Array.isArray(saved.skills) ? saved.skills : [],
      };
    }
  } catch (error) {
    console.warn("Could not read saved data", error);
  }
  return defaults;
}
function saveState() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn("Could not save", error);
  }
  scheduleCloudPush();
}

/* ================= markdown (escaped, safe) ================= */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function inlineMarkdown(text) {
  // Input is already HTML-escaped. Protect code spans and links before applying emphasis.
  const held = [];
  const hold = (html) => `\u0000${held.push(html) - 1}\u0000`;
  let out = text.replace(/`([^`]+)`/g, (_, code) => hold(`<code>${code}</code>`));
  // Pictures made with 🎨 Images are stored inline as data URLs (only data:image is ever rendered).
  out = out.replace(/!\[([^\]\n]*)\]\((data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+)\)/g, (_, alt, url) =>
    hold(`<img class="gen-image" src="${url}" alt="${alt}" loading="lazy">`));
  // Clips made with 🎬 Video are stored as ![video: …](https://…) and shown as a player.
  out = out.replace(/!\[video:([^\]\n]*)\]\((https:\/\/[^\s)"'<>]+)\)/g, (_, alt, url) =>
    hold(`<video class="gen-video" src="${url}" controls preload="metadata" playsinline title="${alt.trim()}"></video>`));
  out = out.replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, (_, label, url) =>
    hold(`<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`));
  out = out.replace(/(^|[\s(])((?:https?:\/\/)[^\s<)]+[^\s<).,;:!?'"])/g, (_, lead, url) =>
    lead + hold(`<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`));
  out = out
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => held[Number(i)]);
}
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
function tableCells(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => inlineMarkdown(cell.trim()));
}
function renderList(lines) {
  const stack = [];
  let html = "";
  for (const raw of lines) {
    const match = raw.match(LIST_ITEM);
    if (!match) {
      html += "<br>" + inlineMarkdown(raw.trim());
      continue;
    }
    const indent = match[1].replace(/\t/g, "    ").length;
    const ordered = /\d/.test(match[2]);
    const task = match[3].match(/^\[( |x|X)\]\s+(.*)$/);
    const liOpen = task ? '<li class="task">' : "<li>";
    const body = task
      ? `<input type="checkbox" class="task-box" disabled${task[1].trim() ? " checked" : ""}> <span>${inlineMarkdown(task[2])}</span>`
      : inlineMarkdown(match[3]);
    const top = stack[stack.length - 1];
    if (!top || indent > top.indent + 1) {
      const start = ordered ? parseInt(match[2], 10) : 1;
      stack.push({ indent, ordered });
      html += (ordered ? `<ol${start > 1 ? ` start="${start}"` : ""}>` : "<ul>") + liOpen;
    } else {
      while (stack.length > 1 && indent < stack[stack.length - 1].indent - 1) {
        html += `</li></${stack.pop().ordered ? "ol" : "ul"}>`;
      }
      html += "</li>" + liOpen;
    }
    html += body;
  }
  while (stack.length) html += `</li></${stack.pop().ordered ? "ol" : "ul"}>`;
  return html;
}
function renderBlocks(text) {
  const lines = text.split("\n");
  let html = "";
  let paragraph = [];
  const flush = () => {
    if (paragraph.length) html += `<p>${inlineMarkdown(paragraph.join("\n")).replace(/\n/g, "<br>")}</p>`;
    paragraph = [];
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    let match;
    if (!line.trim()) {
      flush();
      i++;
    } else if ((match = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/))) {
      flush();
      const level = Math.min(match[1].length + 2, 6);
      html += `<h${level}>${inlineMarkdown(match[2])}</h${level}>`;
      i++;
    } else if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      html += "<hr>";
      i++;
    } else if (/^\s*&gt;\s?/.test(line)) {
      flush();
      const quote = [];
      while (i < lines.length && /^\s*&gt;\s?/.test(lines[i])) quote.push(lines[i++].replace(/^\s*&gt;\s?/, ""));
      html += `<blockquote>${renderBlocks(quote.join("\n"))}</blockquote>`;
    } else if (TABLE_ROW.test(line) && i + 1 < lines.length && TABLE_RULE.test(lines[i + 1]) && lines[i + 1].includes("-")) {
      flush();
      const head = tableCells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && TABLE_ROW.test(lines[i])) rows.push(tableCells(lines[i++]));
      html += `<div class="table-wrap"><table><thead><tr>${head.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>`
        + rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("") + "</tbody></table></div>";
    } else if (LIST_ITEM.test(line)) {
      flush();
      const items = [];
      while (i < lines.length && (LIST_ITEM.test(lines[i]) || (items.length && /^\s{2,}\S/.test(lines[i])))) items.push(lines[i++]);
      html += renderList(items);
    } else {
      paragraph.push(line);
      i++;
    }
  }
  flush();
  return html;
}
function renderMarkdown(source) {
  let html = "";
  String(source).split(/```/).forEach((part, index) => {
    if (index % 2 === 1) {
      const lang = (part.match(/^([\w+#.-]*)\n/) || [, ""])[1];
      const code = part.replace(/^[\w+#.-]*\n/, "");
      html += `<pre${lang ? ` data-lang="${escapeHtml(lang)}"` : ""}><button class="copy-btn" type="button">Copy</button><code>${escapeHtml(code)}</code></pre>`;
      return;
    }
    html += renderBlocks(escapeHtml(part));
  });
  return html;
}
function stripThinking(text) {
  return String(text).replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();
}
function renderReply(text) {
  const match = text.match(/^<think>([\s\S]*?)(<\/think>|$)/);
  if (!match) return renderMarkdown(text);
  const finished = match[2] === "</think>";
  return `<details class="thinking" ${finished ? "" : "open"}><summary>${finished ? "Reasoning" : "Thinking…"}</summary>${escapeHtml(match[1].trim())}</details>`
    + renderMarkdown(text.slice(match[0].length));
}

/* ================= providers ================= */
function splitModel(value) {
  const index = (value || "").indexOf("::");
  return { provider: value.slice(0, index), model: value.slice(index + 2) };
}
function modelLabel(value) {
  const found = models.find((m) => m.value === value);
  if (found) return found.short;
  return splitModel(value).model.split("/").pop();
}
function providerConfig(provider) {
  const s = state.settings;
  if (provider === "openrouter") return { base: OPENROUTER_URL, key: s.openrouterKey };
  if (provider === "free") return { base: FREE_AI_URL, key: "" };
  if (isKeylessProvider(provider)) return { base: KEYLESS_PROVIDERS[provider].base, key: "" };
  if (provider === "pollen") return { base: POLLINATIONS_URL, key: s.pollinationsKey };
  if (provider === "ollama") return { base: s.ollamaUrl.replace(/\/$/, "") + "/v1", key: "" };
  if (provider === "custom") return { base: s.customUrl.replace(/\/$/, ""), key: s.customKey };
  const keyed = KEY_PROVIDERS.find((p) => p.id === provider);
  if (keyed) return { base: keyed.base, key: s[keyed.setting] };
  return null;
}

/* ================= Glow Offline: AI on this device (../shared/glow-offline-ai.js) ================= */
// Providers that need the internet. Without it, a downloaded Glow Offline model answers instead.
const NETWORK_PROVIDERS = new Set(["puter", "puterimg", "putervid", "free", "ovh", "llm7", "pollen", "openrouter", "custom", "gemini", "groq", "mistral"]);
function offlineModelOptions() {
  if (!window.GlowOfflineAI) return [];
  return window.GlowOfflineAI.downloaded().map((m) => ({
    value: `local::${m.key}`,
    label: `${m.name} (on this device, works offline)`,
    short: m.name,
    group: "On this device: works offline",
  }));
}
// The model to use with no internet: the one last used offline, else the biggest one downloaded.
function offlineFallbackModel() {
  const ready = offlineModelOptions();
  if (!ready.length) return "";
  const last = ready.find((m) => m.value === state.settings.offlineModel);
  return (last || ready[ready.length - 1]).value;
}
// The model that really answers: with no internet a downloaded Glow Offline model stands in for cloud ones.
// With no model on the device, the offline library (if downloaded) shows the matching passages instead.
// `prompt` (what is about to be sent) lets a backup that can read all of it go first.
function effectiveModel(value, prompt = null) {
  const { provider } = splitModel(value || "");
  if (!navigator.onLine && NETWORK_PROVIDERS.has(provider)) return offlineFallbackModel() || (libraryReady() ? LIBRARY_MODEL.value : value);
  // Puter allowance used up: answer quietly with the backup; the chosen model stays selected.
  if (provider === "puter" && puterAllowanceResting()) return allowanceBackupModel(prompt).value;
  return value;
}
// After Puter says the allowance is used up, skip it for a while (no failed request, no Puter pop-up),
// then try it again by itself, e.g. after the monthly reset.
// The rest is also kept in memory: when the browser storage is full (every juw12.github.io app shares one
// small quota) or private, saving it fails, and Puter would otherwise be asked and fail on every message.
const PUTER_REST_KEY = "glow.puterRestUntil";
const PUTER_REST_MS = 30 * 60 * 1000;
let puterRestUntil = 0;
function puterAllowanceResting() {
  let saved = 0;
  try {
    saved = Number(localStorage.getItem(PUTER_REST_KEY) || 0);
  } catch {
    saved = 0;
  }
  return Math.max(puterRestUntil, saved) > Date.now();
}
function restPuterAllowance(on = true) {
  puterRestUntil = on ? Date.now() + PUTER_REST_MS : 0;
  try {
    if (on) localStorage.setItem(PUTER_REST_KEY, String(puterRestUntil));
    else localStorage.removeItem(PUTER_REST_KEY);
  } catch {
    // Storage full or private mode: the rest still holds while Glow stays open.
  }
}
// A Puter chat model said the free allowance is used up.
function puterAllowanceError(modelValue, error) {
  return String(modelValue).startsWith("puter::") && ALLOWANCE_GONE.test(errorText(error));
}
/* ================= 🔋 low power, main AI service, Pollinations wallet, Chrome's built-in AI ================= */
function lowPowerOn() {
  return !!state.settings.lowPower;
}
function setLowPower(on) {
  state.settings.lowPower = !!on;
  saveState();
  try {
    localStorage.setItem(LOW_POWER_KEY, on ? "1" : "0");
  } catch {
    // Private mode: the setting still applies in this app.
  }
  renderPowerButton();
}
function renderPowerButton() {
  const button = $("power-btn");
  if (!button) return;
  const on = lowPowerOn();
  button.classList.toggle("on", on);
  button.setAttribute("aria-pressed", String(on));
  button.querySelector(".power-icon").textContent = on ? "🔋" : "⚡";
  button.querySelector(".power-text").textContent = on ? "Low power" : "Full power";
  button.title = on
    ? "Low power is on: shorter answers and less chat history sent, so replies use fewer tokens. Click for full answers."
    : "Full power: complete answers. Click for low power (shorter answers, fewer tokens).";
}
// Reasoning models spend part of the reply budget on thinking, so they get a bigger cap.
function lowPowerMaxTokens(model) {
  return /gpt-oss|deepseek-r1|reason|think|qwq|\bo[34]\b|-pro\b|opus|astra|gpt-[56]|kimi-k|grok-4/i.test(String(model)) ? LOW_POWER_REASONING_MAX_TOKENS : LOW_POWER_MAX_TOKENS;
}
// Shorten one long message in the middle (the start and the end usually matter most).
function shortenForLowPower(text) {
  if (text.length <= LOW_POWER_MESSAGE_CHARS) return text;
  const head = Math.round(LOW_POWER_MESSAGE_CHARS * 0.7);
  const tail = LOW_POWER_MESSAGE_CHARS - head;
  return `${text.slice(0, head)}\n…[shortened by low power mode]…\n${text.slice(-tail)}`;
}
// What is sent to the AI: in low power mode only the latest messages, each one shortened.
function historyForRequest(messages) {
  if (!lowPowerOn()) return trimHistory(messages);
  return trimHistory(messages.map((m) => ({ ...m, content: shortenForLowPower(m.content) })), LOW_POWER_CONTEXT_CHARS);
}
function puterChatOptions(model, signal) {
  const options = { model, stream: true, signal };
  if (lowPowerOn()) options.max_tokens = lowPowerMaxTokens(model);
  return options;
}

function mainService() {
  const chosen = state.settings.aiService;
  if (chosen === "keys" && !OWN_AI_SETUP_SHOWN) return "auto"; // "Only my own API keys" is hidden for now
  return Object.prototype.hasOwnProperty.call(AI_SERVICES, chosen) ? chosen : "auto";
}
// Whether a provider's models may be used with the chosen main AI service.
function serviceAllows(provider) {
  const service = mainService();
  if (ALWAYS_AVAILABLE_PROVIDERS.includes(provider) || service === "auto") return true;
  if (service === "device") return false;
  if (provider === "free" || isKeylessProvider(provider)) return true; // Glow Free and the other no-sign-in AI stay as a free safety net
  return AI_SERVICES[service].providers.includes(provider);
}
function applyServiceRules(list) {
  return list.filter((m) => serviceAllows(splitModel(m.value).provider));
}
// The AI on this device that can answer right now: Chrome's built-in AI, else a downloaded Glow Offline model.
function onDeviceModel() {
  if (models.some((m) => m.value === CHROME_AI_MODEL.value)) return CHROME_AI_MODEL.value;
  return offlineFallbackModel();
}
// When a cloud AI is busy, out of allowance or unreachable, the AI on this device answers instead.
const RESCUE_ERRORS = /busy|rate.?limit|too many|couldn't reach|didn't answer in time|connection to the ai dropped|allowance|pollen|credit|quota|unreachable|network|offline/i;
function rescueModelFor(modelValue, error) {
  const { provider } = splitModel(modelValue || "");
  if (!NETWORK_PROVIDERS.has(provider) || (error && error.name === "AbortError")) return "";
  if (!RESCUE_ERRORS.test(errorText(error))) return "";
  const device = onDeviceModel();
  return device && device !== modelValue ? device : "";
}

// Pollinations wallet ("Bring Your Own Pollen")
function pollinationsConnected() {
  return !!state.settings.pollinationsKey;
}
// Where Pollinations sends the approved key back to: this page, with a trailing "index.html" dropped so it
// matches the return addresses registered with Glow's App Key (…/chat/, …/chat/app.html, …/chat/mobile.html).
function pollinationsReturnUrl() {
  return `${location.origin}${location.pathname.replace(/\/index\.html$/, "/")}`;
}
function pollinationsAuthorizeUrl(stateToken) {
  const params = new URLSearchParams({ redirect_uri: pollinationsReturnUrl(), models: "text", expiry: "30", scope: "usage", state: stateToken });
  if (POLLINATIONS_APP_KEY) params.set("client_id", POLLINATIONS_APP_KEY);
  return `${POLLINATIONS_AUTHORIZE_URL}?${params}`;
}
function connectPollinations() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const stateToken = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  try {
    sessionStorage.setItem(POLLINATIONS_STATE_KEY, stateToken);
  } catch {
    // Without session storage the returned key can't be checked, so it will be refused.
  }
  location.href = pollinationsAuthorizeUrl(stateToken);
}
// Back from Pollinations: the approved key arrives in the address fragment (never sent to a server). It must
// carry the random check made when Connect was pressed; it is saved like your other keys (never synced) and
// removed from the address bar at once.
function takePollinationsKey() {
  const hash = location.hash || "";
  if (!/[#&](api_key|error)=/.test(hash)) return "";
  const fragment = new URLSearchParams(hash.slice(1));
  let expected = "";
  try {
    expected = sessionStorage.getItem(POLLINATIONS_STATE_KEY) || "";
    sessionStorage.removeItem(POLLINATIONS_STATE_KEY);
  } catch {
    expected = "";
  }
  history.replaceState(null, "", `${location.pathname}${location.search}`);
  if (fragment.get("error")) return "denied";
  const key = fragment.get("api_key") || "";
  if (!/^sk_[A-Za-z0-9_-]{8,}$/.test(key) || !expected || fragment.get("state") !== expected) return "invalid";
  state.settings.pollinationsKey = key;
  state.settings.aiService = "pollinations";
  saveState();
  return "connected";
}
function disconnectPollinations() {
  state.settings.pollinationsKey = "";
  if (mainService() === "pollinations") state.settings.aiService = "auto";
  saveState();
}
// Text models the connected key may use (Pollinations hides paid-only models when there is no paid Pollen).
function pollinationsModelOptions(catalog) {
  const list = (catalog && (Array.isArray(catalog) ? catalog : catalog.data)) || [];
  return list
    .filter((m) => m && m.category === "text" && !m.community && !String(m.id).startsWith("community/")
      && (!m.health || m.health.status !== "down")
      && (!m.supported_endpoints || m.supported_endpoints.includes("/v1/chat/completions")))
    .map((m) => {
      const out = Math.round(Number((m.pricing || {}).completionTextTokens || 0) * 1e8); // Pollen ≈ US$ per token → cents per million
      const title = m.title || String(m.id).split("/").pop();
      return {
        value: `pollen::${m.id}`,
        label: `${title}${out ? ` (${(out / 100).toFixed(2)} Pollen per million tokens out)` : ""}`,
        short: title,
        group: m.paid_only ? "Pollinations: paid Pollen" : "Pollinations: your Pollen",
        meta: { out },
      };
    });
}
async function pollinationsBalance() {
  if (!pollinationsConnected()) return null;
  try {
    const data = await fetchJson(`${POLLINATIONS_ACCOUNT_URL}/balance`, { Authorization: `Bearer ${state.settings.pollinationsKey}` });
    const value = Number(data.balance ?? data.total ?? data.pollen ?? Number(data.quest || 0) + Number(data.paid || 0));
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

// Chrome's built-in AI (Prompt API): "available", "downloadable", "downloading" or "unavailable".
async function chromeAIStatus() {
  const api = window.LanguageModel;
  if (!api || typeof api.availability !== "function") return "unavailable";
  try {
    return String(await api.availability());
  } catch {
    return "unavailable";
  }
}
async function streamChromeAI(system, messages, onText, signal, usage) {
  const api = window.LanguageModel;
  if (!api) throw new Error("Chrome's built-in AI isn't available in this browser.");
  const library = await libraryContext(messages, 2400);
  // Gemini Nano has a small working memory: keep the latest messages that fit.
  const history = mergeRoles(trimHistory(messages, (lowPowerOn() ? LOW_POWER_CONTEXT_CHARS : 9000) - (library ? library.prompt.length : 0)));
  let lastUser = history.length - 1;
  while (lastUser >= 0 && history[lastUser].role !== "user") lastUser -= 1;
  if (lastUser < 0) throw new Error("There's no question to answer yet.");
  const initialPrompts = [
    { role: "system", content: withLibrary(system, library) },
    ...history.slice(0, lastUser).map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content })),
  ];
  const session = await api.create({ initialPrompts, signal });
  const limit = lowPowerOn() ? LOW_POWER_MAX_TOKENS * 4 : Infinity; // about 4 characters per token
  let full = "";
  try {
    const stream = session.promptStreaming(history[lastUser].content, { signal });
    const reader = typeof stream[Symbol.asyncIterator] === "function" ? null : stream.getReader();
    const iterator = reader ? null : stream[Symbol.asyncIterator]();
    while (true) {
      const step = reader ? await reader.read() : await iterator.next();
      if (step.done) break;
      const chunk = String(step.value);
      full = full && chunk.startsWith(full) ? chunk : full + chunk; // older Chrome sent the whole text each time
      onText(full);
      if (full.length >= limit) break;
    }
  } finally {
    if (typeof session.destroy === "function") session.destroy();
  }
  if (library && full) {
    full += library.footer;
    onText(full);
  }
  if (usage) usage.out = estimateTokens(full);
  return full;
}
async function streamLocal(key, system, messages, onText, signal, usage) {
  if (!window.GlowOfflineAI) throw new Error("Glow Offline isn't available in this app.");
  const phone = window.GlowOfflineAI.isPhone;
  // Matching passages from the offline library, sized for the model's small working memory.
  const library = await libraryContext(messages, phone ? 1600 : 3200);
  // On-device models have a small working memory: keep the latest messages that fit.
  const history = trimHistory(messages, (phone ? 5000 : 11000) - (library ? library.prompt.length + 400 : 0));
  const prompt = withLibrary(system, library);
  const before = $("status").textContent;
  const showStatus = (text) => {
    $("status").textContent = text || before;
  };
  let result;
  try {
    result = await window.GlowOfflineAI.chat({
      key,
      messages: [{ role: "system", content: prompt }, ...mergeRoles(history)],
      onText,
      onStatus: showStatus,
      signal,
      maxTokens: lowPowerOn() ? LOW_POWER_MAX_TOKENS : undefined,
    });
  } finally {
    if (/^Starting the AI on this device/.test($("status").textContent)) showStatus("");
  }
  if (result.usage) applyProviderUsage(usage, result.usage);
  if (state.settings.offlineModel !== `local::${key}`) {
    state.settings.offlineModel = `local::${key}`;
    saveState();
  }
  if (library && result.text) {
    const withSources = result.text + library.footer;
    onText(withSources);
    return withSources;
  }
  return result.text;
}
function offlineStatusText() {
  if (navigator.onLine) return "";
  if (offlineFallbackModel()) {
    return libraryReady()
      ? "You're offline: Glow Offline answers on this device, using your offline library."
      : "You're offline: Glow Offline answers on this device.";
  }
  return libraryReady()
    ? "You're offline: your offline library answers with matching passages (download Glow Offline for written answers)."
    : "You're offline. Your chats are saved here; download Glow Offline in Settings to chat without internet.";
}
// Starting an on-device model takes a while, so begin as soon as someone starts writing to it.
function warmOfflineModel() {
  if (!$("chat-model")) return;
  const { provider, model } = splitModel(effectiveModel($("chat-model").value) || "");
  if (["local", "chrome", "library"].includes(provider) && libraryReady()) window.GlowLibrary.warm();
  if (provider === "local" && window.GlowOfflineAI) window.GlowOfflineAI.prepare(model);
}

/* ================= Glow Library: reference packs on this device (../shared/glow-offline-library.js) ================= */
// Used by the AI on this device (Glow Offline, Chrome's built-in AI): it reads the matching passages before
// answering and the answer lists them as sources. With no model at all, the passages are shown directly.
const LIBRARY_MODEL = { value: "library::search", label: "Offline library (passages, no AI)", short: "Offline library", group: "On this device: works offline" };
function libraryReady() {
  return !!(window.GlowLibrary && !state.settings.libraryOff && window.GlowLibrary.hasPacks());
}
// What to look up: the latest question, plus the one before it when the latest is a short follow-up.
function libraryQuery(messages) {
  const asked = messages.filter((m) => m.role === "user").map((m) => stripImages(String(m.content || "")));
  const last = asked[asked.length - 1] || "";
  if (asked.length > 1 && window.GlowLibrary.tokenize(last).length < 3) return `${asked[asked.length - 2]} ${last}`;
  return last;
}
async function libraryContext(messages, maxChars) {
  if (!libraryReady()) return null;
  try {
    return await window.GlowLibrary.contextFor(libraryQuery(messages), { maxChars });
  } catch {
    return null; // a library that can't be read never stops the answer
  }
}
// The system prompt for a small on-device model: shortened to make room for the library passages.
function withLibrary(system, library) {
  if (!library) return system.length > 2400 ? system.slice(0, 2400) : system;
  return `${system.slice(0, 1200)}\n\n${library.prompt}`;
}
async function streamLibrary(messages, onText, usage) {
  if (!window.GlowLibrary) throw new Error("The offline library isn't available in this app.");
  const text = await window.GlowLibrary.answerFromLibrary(libraryQuery(messages));
  onText(text);
  if (usage) usage.out = estimateTokens(text);
  return text;
}
let libraryBusy = false;
async function renderLibraryPanel() {
  const panel = $("offline-library-panel");
  if (!panel) return;
  if (!window.GlowLibrary) {
    panel.innerHTML = `<p class="note">The offline library isn't available in this app.</p>`;
    return;
  }
  const lib = window.GlowLibrary;
  const packs = await lib.catalog();
  const toggle = `<label class="row library-toggle"><input type="checkbox" id="library-on"${state.settings.libraryOff ? "" : " checked"}> Use the library in offline answers</label>`;
  if (!packs.length) {
    panel.innerHTML = `${toggle}<p class="note">${navigator.onLine ? "The library list couldn't be loaded. Try again later." : "Connect to the internet once to download library packs."}</p>`;
    return;
  }
  panel.innerHTML = toggle + packs.map((p) => {
    const size = lib.sizeLabel(p.bytes || 0);
    const actions = p.installed
      ? `<span class="offline-ready">✓ On this device</span><button class="secondary small" type="button" data-library-remove="${escapeHtml(p.id)}">Delete</button>`
      : `<button class="secondary small" type="button" data-library-get="${escapeHtml(p.id)}">⬇ Download · ${escapeHtml(size)}</button>`;
    return `<div class="offline-model" data-library-id="${escapeHtml(p.id)}">
      <div class="offline-head"><b>${escapeHtml(p.name)}</b> <span class="offline-tag">${Number(p.articles || 0)} articles</span></div>
      <p class="note">${escapeHtml(p.about || "")}</p>
      <div class="row offline-actions">${actions}</div>
      <div class="offline-progress hidden"><div class="offline-bar"><span></span></div><small class="note"></small></div>
    </div>`;
  }).join("") + `<p class="note">Text from Wikipedia (CC BY-SA 4.0), in English. Reference only, not professional advice.</p>`;
}
async function libraryDownload(id, row) {
  if (libraryBusy) return;
  libraryBusy = true;
  const box = row.querySelector(".offline-progress");
  const bar = row.querySelector(".offline-bar span");
  const label = box.querySelector("small");
  row.querySelectorAll("button").forEach((b) => (b.disabled = true));
  box.classList.remove("hidden");
  label.textContent = "Downloading…";
  try {
    const pack = await window.GlowLibrary.install(id, (progress) => {
      const percent = Math.round(progress * 100);
      bar.style.width = `${percent}%`;
      label.textContent = `Downloading… ${percent}%`;
    });
    toast(`${pack.name} is saved on this device. It works with no internet.`);
  } catch (error) {
    label.textContent = error.message;
    label.classList.add("offline-warn");
    row.querySelectorAll("button").forEach((b) => (b.disabled = false));
    libraryBusy = false;
    return;
  }
  libraryBusy = false;
  await loadModels();
  renderLibraryPanel();
}
function wireLibraryPanel() {
  const panel = $("offline-library-panel");
  if (!panel) return;
  panel.addEventListener("change", (event) => {
    if (event.target.id !== "library-on") return;
    state.settings.libraryOff = !event.target.checked;
    saveState();
    loadModels();
  });
  panel.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const row = button.closest(".offline-model");
    if (button.dataset.libraryGet) {
      libraryDownload(button.dataset.libraryGet, row);
    } else if (button.dataset.libraryRemove) {
      if (!confirm("Delete this library pack from this device? You can download it again later.")) return;
      button.disabled = true;
      try {
        await window.GlowLibrary.remove(button.dataset.libraryRemove);
      } catch (error) {
        toast(error.message);
      }
      await loadModels();
      renderLibraryPanel();
    }
  });
}
function showConnectivity() {
  const note = offlineStatusText();
  if (note) $("status").textContent = note;
  else if (/^You're offline/.test($("status").textContent)) loadModels();
}
let offlineBusy = false;
async function renderOfflinePanel() {
  const panel = $("offline-ai-panel");
  if (!panel) return;
  if (!window.GlowOfflineAI) {
    panel.innerHTML = `<p class="note">Offline AI isn't available in this app.</p>`;
    return;
  }
  const ai = window.GlowOfflineAI;
  const device = await ai.support();
  if (!device.ok) {
    panel.innerHTML = `<p class="note offline-warn">⚠ ${escapeHtml(device.reason)}</p>`;
    return;
  }
  const ready = new Set(ai.downloaded().map((m) => m.key));
  panel.innerHTML = ai.models.map((m) => {
    const recommended = m.key === device.recommended ? ` <span class="offline-tag">Recommended for this device</span>` : "";
    const actions = ready.has(m.key)
      ? `<span class="offline-ready">✓ Ready offline</span><button class="secondary small" type="button" data-offline-use="${m.key}">Use in this chat</button><button class="secondary small" type="button" data-offline-remove="${m.key}">Delete</button>`
      : `<button class="secondary small" type="button" data-offline-get="${m.key}">⬇ Download · ${escapeHtml(ai.sizeLabel(m.bytes))}</button>`;
    return `<div class="offline-model" data-offline-key="${m.key}">
      <div class="offline-head"><b>${escapeHtml(m.name)}</b>${recommended}</div>
      <p class="note">${escapeHtml(m.about)}</p>
      <div class="row offline-actions">${actions}</div>
      <div class="offline-progress hidden"><div class="offline-bar"><span></span></div><small class="note"></small></div>
    </div>`;
  }).join("") + `<p class="note">Models are kept in this browser's storage${device.phone ? "; on iPhone, add Glow to your Home Screen first so it can keep them" : ""}. Wi-Fi recommended for the download.</p>`;
}
async function offlineDownload(key, row) {
  if (offlineBusy) return;
  offlineBusy = true;
  const ai = window.GlowOfflineAI;
  const model = ai.modelByKey(key);
  const box = row.querySelector(".offline-progress");
  const bar = row.querySelector(".offline-bar span");
  const label = box.querySelector("small");
  row.querySelectorAll("button").forEach((b) => (b.disabled = true));
  box.classList.remove("hidden");
  label.textContent = "Checking the download servers…";
  try {
    await ai.download(key, (report) => {
      const percent = Math.max(0, Math.min(100, Math.round((report.progress || 0) * 100)));
      bar.style.width = `${percent}%`;
      label.textContent = /fetch|download|param|cache/i.test(report.text || "") && percent < 100
        ? `Downloading ${model.name}… ${percent}%`
        : "Starting the AI on this device…";
    });
    bar.style.width = "100%";
    toast(`${model.name} is ready. It works with no internet.`);
    await loadModels();
    if (current && current.type === "chat" && !current.messages.length) {
      current.model = `local::${key}`;
      fillSelect($("chat-model"), current.model);
    }
  } catch (error) {
    label.textContent = error.message;
    label.classList.add("offline-warn");
    offlineBusy = false;
    row.querySelectorAll("button").forEach((b) => (b.disabled = false));
    return;
  }
  offlineBusy = false;
  renderOfflinePanel();
}
function wireOfflinePanel() {
  const panel = $("offline-ai-panel");
  if (!panel) return;
  panel.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const row = button.closest(".offline-model");
    if (button.dataset.offlineGet) {
      offlineDownload(button.dataset.offlineGet, row);
    } else if (button.dataset.offlineUse) {
      const value = `local::${button.dataset.offlineUse}`;
      await loadModels();
      if (current && current.type === "chat") {
        current.model = value;
        fillSelect($("chat-model"), value);
      }
      state.settings.lastModel = value;
      saveState();
      toast(`${window.GlowOfflineAI.modelByKey(button.dataset.offlineUse).name} answers this chat`);
    } else if (button.dataset.offlineRemove) {
      const model = window.GlowOfflineAI.modelByKey(button.dataset.offlineRemove);
      if (!confirm(`Delete ${model.name} from this device? You can download it again later.`)) return;
      button.disabled = true;
      try {
        await window.GlowOfflineAI.remove(button.dataset.offlineRemove);
      } catch (error) {
        toast(error.message);
      }
      await loadModels();
      renderOfflinePanel();
    }
  });
  window.addEventListener("online", showConnectivity);
  window.addEventListener("offline", showConnectivity);
  $("input").addEventListener("focus", warmOfflineModel);
}
async function fetchJson(url, headers = {}) {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`${response.status}`);
  return response.json();
}

// Language & region (../shared/glow-locale.js): keep only models offered in the chosen region.
function regionAllowed(value) {
  return !window.GlowLocale || window.GlowLocale.modelAllowed(value);
}
function applyRegionRules(list) {
  const kept = list.filter((m) => regionAllowed(m.value));
  regionHiddenModels = list.length - kept.length;
  return kept;
}
async function loadModels() {
  const s = state.settings;
  const list = [{ value: "demo::demo", label: "Demo agent (offline, canned replies)", short: "Demo", group: "Demo: no setup" }];
  list.push(...offlineModelOptions());
  if (libraryReady()) list.push(LIBRARY_MODEL);
  const onDeviceEnd = list.length; // Chrome's built-in AI joins the on-device group here
  const chromeCheck = chromeAIStatus();
  const chromeSoon = Promise.race([chromeCheck, new Promise((resolve) => setTimeout(resolve, CHROME_AI_WAIT_MS, "pending"))]);
  if (puterSignedIn) list.push(...(await puterModelOptions()));
  if (TEST_MODE) {
    const chromeNow = await chromeSoon;
    if (chromeNow === "available") list.splice(onDeviceEnd, 0, CHROME_AI_MODEL);
    models = applyServiceRules(applyRegionRules(list));
    $("status").textContent = puterSignedIn ? "Glow AI (test double)" : "Demo mode — no provider connected";
    $("banner-text").textContent = "This is a sandboxed demo. Your own chats and keys are untouched.";
    $("banner-settings").textContent = "Open Glow";
    $("banner-signin").classList.add("hidden");
    $("setup-banner").classList.toggle("hidden", models.length > 1);
    upgradeFromDemo();
    refreshModelSelects();
    if (chromeNow === "pending") chromeCheck.then(addChromeAIModel);
    return;
  }
  list.push(FREE_MODEL);
  const status = puterSignedIn ? [`Glow AI · ${list.length - 2} models`] : ["Free AI ready"];
  list.push(...KEYLESS_MODELS);
  const jobs = [];

  if (s.pollinationsKey) {
    jobs.push(fetchJson(`${POLLINATIONS_URL}/models`, { Authorization: `Bearer ${s.pollinationsKey}` }).then((data) => {
      const options = pollinationsModelOptions(data);
      list.push(...options);
      status.push(`Pollinations · ${options.length} models`);
    }).catch((error) => status.push(/^40[13]$/.test(String(error.message)) ? "Pollinations key expired: connect again in Settings" : "Pollinations unreachable")));
  }

  if (OWN_FREE_KEYS_SHOWN && s.openrouterKey) {
    jobs.push(fetchJson(`${OPENROUTER_URL}/models`).then((data) => {
      const entries = data.data
        .map((m) => {
          const prompt = Number((m.pricing || {}).prompt || 0);
          const completion = Number((m.pricing || {}).completion || 0);
          return { id: m.id, name: m.name || m.id, free: m.id.endsWith(":free") || (prompt === 0 && completion === 0), price: completion * 1e6 };
        })
        .filter((m) => m.free || (s.showPaid && m.price >= 0))
        .sort((a, b) => (a.free === b.free ? a.name.localeCompare(b.name) : a.free ? -1 : 1));
      for (const m of entries) {
        list.push({
          value: `openrouter::${m.id}`,
          label: m.free ? m.name : `${m.name} ($${m.price.toFixed(2)}/M out)`,
          short: m.name.replace(/\s*\(free\)\s*/i, ""),
          group: m.free ? "OpenRouter: free models" : "OpenRouter: paid (uses your credit)",
        });
      }
      status.push(`${entries.filter((m) => m.free).length} free models`);
    }).catch(() => status.push("OpenRouter unreachable")));
  }

  if (OWN_AI_SERVICES_SHOWN) jobs.push(fetchJson(`${s.ollamaUrl.replace(/\/$/, "")}/api/tags`).then((data) => {
    for (const m of data.models || []) {
      list.push({ value: `ollama::${m.name}`, label: `${m.name} (local)`, short: m.name, group: "Ollama on this computer" });
    }
    if ((data.models || []).length) status.push(`${data.models.length} local`);
  }).catch(() => {}));

  for (const keyed of ownFreeKeyProviders()) {
    if (!s[keyed.setting]) continue;
    jobs.push(fetchJson(`${keyed.base}/models`, { Authorization: `Bearer ${s[keyed.setting]}` }).then((data) => {
      let ids = (data.data || []).map((m) => String(m.id || "").replace(/^models\//, "")).filter((id) => id && !keyed.skip.test(id));
      if (keyed.only && ids.some((id) => keyed.only.test(id))) ids = ids.filter((id) => keyed.only.test(id));
      ids = [...new Set(ids)].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const id of ids) list.push({ value: `${keyed.id}::${id}`, label: id, short: id, group: keyed.group });
      status.push(`${ids.length} ${keyed.name}`);
    }).catch(() => status.push(`${keyed.name} key not accepted`)));
  }

  if (OWN_AI_SERVICES_SHOWN && s.customUrl) {
    const config = providerConfig("custom");
    jobs.push(fetchJson(`${config.base}/models`, config.key ? { Authorization: `Bearer ${config.key}` } : {}).then((data) => {
      for (const m of data.data || []) {
        list.push({ value: `custom::${m.id}`, label: m.id, short: m.id, group: "Custom API" });
      }
    }).catch(() => status.push("Custom API unreachable")));
  }

  await Promise.all(jobs);
  const chromeNow = await chromeSoon;
  if (chromeNow === "available") list.splice(onDeviceEnd, 0, CHROME_AI_MODEL);
  models = applyServiceRules(applyRegionRules(list));
  $("status").textContent = offlineStatusText() || (status.length ? status.join(" · ") : "Demo mode");
  $("setup-banner").classList.toggle("hidden", models.length > 1);
  upgradeFromDemo();
  refreshModelSelects();
  if (chromeNow === "pending") chromeCheck.then(addChromeAIModel);
}
// Chrome finished its slow first check after the model list was ready: add Gemini Nano to the on-device group.
function addChromeAIModel(status) {
  if (status !== "available" || models.some((m) => m.value === CHROME_AI_MODEL.value)) return;
  if (!regionAllowed(CHROME_AI_MODEL.value) || !serviceAllows("chrome")) return;
  const lastOnDevice = models.map((m) => m.group).lastIndexOf(CHROME_AI_MODEL.group);
  models.splice(lastOnDevice === -1 ? Math.min(1, models.length) : lastOnDevice + 1, 0, CHROME_AI_MODEL);
  refreshModelSelects();
}
// When real models become available, stop defaulting new or empty chats to the demo bot.
function upgradeFromDemo() {
  if (models.length < 2) return;
  if (!models.some((m) => m.value === state.settings.lastModel) || state.settings.lastModel === "demo::demo") {
    state.settings.lastModel = defaultModel();
  }
  if (current && current.type === "chat" && !current.messages.length && !models.some((m) => m.value === current.model && m.value !== "demo::demo")) {
    current.model = state.settings.lastModel;
  }
}
const PREFERRED_MODEL_PATTERNS = [/llama-3\.3-70b/i, /deepseek-(chat|v3|r1)/i, /gemini/i, /qwen.*(72b|235b|32b)/i, /mistral-(small|medium|large)/i, /gpt-oss/i, /llama/i, /qwen/i];
function modelRank(value) {
  if (isMediaModel(value)) return 1000; // image and video models never become the default chat model
  if (value.startsWith("puter::")) {
    // Glow AI: the ⚡ Quick list first (great answers on a light allowance), then the curated picks.
    const quick = rankedCategory("quick").findIndex((entry) => entry.value === value);
    if (quick !== -1) return -2 + quick / 100;
    const curated = PUTER_MODELS.findIndex(([id]) => `puter::${id}` === value);
    return curated === -1 ? -0.5 : -1 + curated / 100;
  }
  if (value.startsWith("pollen::")) {
    // Pollinations as the main service: its ⚡ Quick list first. Otherwise last, because it costs Pollen.
    if (mainService() !== "pollinations") return PREFERRED_MODEL_PATTERNS.length + 2;
    const quick = rankedCategory("quick").findIndex((entry) => entry.value === value);
    return quick === -1 ? -0.5 : -2 + quick / 100;
  }
  if (value.startsWith("chrome::")) return PREFERRED_MODEL_PATTERNS.length + 0.7; // unlimited on this device
  if (value.startsWith("ollama::")) return 0; // local models the user chose to install come first
  if (value.startsWith("free::")) return PREFERRED_MODEL_PATTERNS.length + 0.5; // after strong models from the user's own keys
  if (isKeylessProvider(splitModel(value).provider)) return PREFERRED_MODEL_PATTERNS.length + 0.6; // more no-sign-in AI, after Glow Free
  if (value.startsWith("local::")) return PREFERRED_MODEL_PATTERNS.length + 0.75; // on-device: smaller, so cloud models come first while online
  const index = PREFERRED_MODEL_PATTERNS.findIndex((pattern) => pattern.test(value));
  return index === -1 ? PREFERRED_MODEL_PATTERNS.length + 1 : index + 1;
}
function defaultModel(offset = 0) {
  const ranks = new Map(models.map((m) => [m.value, modelRank(m.value)]));
  const real = models.slice(1).filter((m) => !isMediaModel(m.value)).sort((a, b) => ranks.get(a.value) - ranks.get(b.value));
  if (!real.length) return models[0].value;
  return real[offset % real.length].value;
}
function fillSelect(select, selected) {
  select.innerHTML = "";
  const groups = {};
  for (const option of models) {
    if (isMediaModel(option.value) && select.id !== "chat-model") continue; // Council and Arena need text models
    if (!groups[option.group]) {
      groups[option.group] = document.createElement("optgroup");
      groups[option.group].label = option.group;
      select.appendChild(groups[option.group]);
    }
    const el = document.createElement("option");
    el.value = option.value;
    el.textContent = option.label;
    groups[option.group].appendChild(el);
  }
  select.value = models.some((m) => m.value === selected) ? selected : defaultModel();
  if (select.id === "chat-model") updatePickerLabel();
}
function refreshModelSelects() {
  fillSelect($("chat-model"), (current && current.model) || state.settings.lastModel);
  document.querySelectorAll("select[data-model-select]").forEach((select) => fillSelect(select, select.dataset.value));
}

/* ================= streaming ================= */
function trimHistory(messages, maxChars = MAX_CONTEXT_CHARS) {
  const kept = [];
  let total = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    total += messages[i].content.length;
    if (total > maxChars && kept.length) break;
    kept.unshift(messages[i]);
  }
  return kept;
}
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    }, { once: true });
  });
}
// Glow Free (shared, anonymous) answers HTTP 402 "Free limit reached … Retry after N s" when replies come too fast.
async function freeLimitWaitMs(response) {
  if (response.status !== 402) return 0;
  const text = await response.clone().text().catch(() => "");
  const stated = /retry after\s+(\d+)\s*s/i.exec(text);
  if (stated) return (Math.min(Number(stated[1]), 60) + 1) * 1000;
  return /free limit/i.test(text) ? 16000 : 0;
}
async function fetchWithRetry(doFetch, signal, onWait = () => {}, patient = true) {
  // Not patient: one try only (the no-sign-in free AI hands a busy request to the next service instead of waiting).
  if (!patient) return doFetch();
  let limitWaits = 0;
  for (let attempt = 0; ; attempt++) {
    const response = await doFetch();
    const limitMs = await freeLimitWaitMs(response);
    if (limitMs && limitWaits < 5) {
      limitWaits += 1;
      attempt -= 1; // the shared free limit doesn't use up the normal retries
      onWait(Math.round(limitMs / 1000), limitWaits);
      await sleep(limitMs, signal);
      continue;
    }
    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt >= MAX_RETRIES) return response;
    const header = Number(response.headers.get("retry-after"));
    const waitMs = Number.isFinite(header) && header > 0 ? Math.min(header, 30) * 1000 : 2000 * 2 ** attempt;
    onWait(Math.round(waitMs / 1000), attempt + 1);
    await sleep(waitMs, signal);
  }
}
// Every AI call goes through here so token usage is counted once, for today and (when given) the chat.
// The model that really answered the latest reply (a backup or the AI on this device may stand in).
let lastAnswerModel = "";
let lastAnswerCut = false; // that AI could read only part of the chat (see fitPrompt), which the reply mentions
let lastAnswerStopped = false; // the answer ends at the AI's length limit, so the reply offers to go on
async function streamReply(modelValue, system, messages, onText, conv = null) {
  // Only a chat may be shortened for an AI that reads little: a council, its judge and the arena need every word.
  const usage = { in: 0, out: 0, exact: false, images: 0, mayCut: Boolean(conv && conv.type === "chat"), cut: false, stopped: false };
  const prompt = { system, turns: cleanHistory(messages) };
  let reply;
  let answeredBy = modelValue;
  lastAnswerModel = "";
  lastAnswerCut = false;
  lastAnswerStopped = false;
  try {
    reply = await streamProvider(modelValue, system, messages, onText, usage);
    answeredBy = effectiveModel(modelValue, prompt);
  } catch (error) {
    let failure = error;
    let failedModel = effectiveModel(modelValue, prompt);
    // Used-up Puter allowance: rest Puter and let the backup answer this same message, with no warning.
    // This also covers a request that was already on its way when another one found the allowance empty
    // (Arena, Council, a second Glow window), so the backup is asked directly instead of Puter again.
    // A free key that ran into its own limit hands over to your next free key the same way.
    const allowanceGone = puterAllowanceError(modelValue, error);
    // The no-sign-in free AI (Glow Free, OVHcloud, LLM7) hands over on any failure: those services change and fill up often.
    const freeKeyTired = !allowanceGone && freeModelTired(failedModel, error);
    if (allowanceGone || freeKeyTired) {
      if (allowanceGone) restPuterAllowance();
      if (freeKeyTired && !error.tooLong) restFreeModel(failedModel);
      // (While Puter rests, the failed model already reads as the first backup, so nothing is skipped then.)
      const tried = new Set(freeKeyTired ? [failedModel] : []);
      const tiredProviders = new Set(freeKeyTired ? [limitedTogether(failedModel)].filter(Boolean) : []);
      for (const backupModel of allowanceBackupModels(prompt)) {
        const backup = backupModel.value;
        if (tried.has(backup) || tiredProviders.has(splitModel(backup).provider) || freeModelResting(backup)) continue;
        tried.add(backup);
        failedModel = backup;
        try {
          onText("");
          reply = await streamProvider(backup, system, messages, onText, usage);
          answeredBy = backup;
          failure = null;
          break;
        } catch (retryError) {
          // A question that was too long for the chosen AI stays the reason shown: a shorter one can help.
          if (!failure.tooLong || (retryError && retryError.name === "AbortError")) failure = retryError;
          if (retryError && retryError.name === "AbortError") break; // ■ Stop
          if (freeModelTired(backup, retryError) && !retryError.tooLong) {
            restFreeModel(backup);
            const together = limitedTogether(backup);
            if (together) tiredProviders.add(together);
          }
        }
      }
    }
    if (failure) {
      const rescue = rescueModelFor(failedModel, failure);
      if (!rescue) throw failure;
      $("status").textContent = `${modelLabel(failedModel)} couldn't answer, so the AI on this device answered.`;
      onText("");
      reply = await streamProvider(rescue, system, messages, onText, usage);
      answeredBy = rescue;
    }
  }
  lastAnswerModel = answeredBy;
  lastAnswerCut = usage.cut;
  lastAnswerStopped = usage.stopped;
  recordUsage(usage, reply, conv, modelValue);
  return reply;
}
async function streamProvider(modelValue, system, messages, onText, usage) {
  if (!regionAllowed(modelValue)) {
    const where = window.GlowLocale.regionName(window.GlowLocale.get().region);
    throw new Error(`${modelLabel(modelValue)} isn't offered in ${where}. Pick another model, or change your region in Language & region.`);
  }
  let { provider, model } = splitModel(modelValue);
  usage.cut = false;
  usage.stopped = false;
  const clean = cleanHistory(messages);
  if (provider === "puter" && navigator.onLine && puterAllowanceResting()) ({ provider, model } = splitModel(allowanceBackupModel({ system, turns: clean }).value));
  // No internet: a downloaded Glow Offline model answers instead of the cloud model.
  if (!navigator.onLine && NETWORK_PROVIDERS.has(provider)) {
    const fallback = effectiveModel(modelValue);
    if (fallback === modelValue) {
      throw new Error("You're offline. Your chats are saved on this device. To keep chatting with no internet, download Glow Offline (Settings → Offline AI on this device) the next time you're online.");
    }
    ({ provider, model } = splitModel(fallback));
    $("status").textContent = provider === "library"
      ? "You're offline: your offline library answers on this device."
      : "You're offline: Glow Offline answers on this device.";
  }
  if (lowPowerOn() && !isMediaModel(modelValue)) system += LOW_POWER_INSTRUCTION;
  usage.in = estimateTokens(system) + clean.reduce((sum, m) => sum + estimateTokens(m.content), 0);
  const controller = new AbortController();
  controllers.add(controller);
  try {
    if (provider === "demo") return await streamDemo(system, clean, onText, controller.signal);
    if (provider === "local") return await streamLocal(model, system, clean, onText, controller.signal, usage);
    if (provider === "chrome") return await streamChromeAI(system, clean, onText, controller.signal, usage);
    if (provider === "library") return await streamLibrary(clean, onText, usage);
    if (provider === "puter") return await streamPuter(model, system, clean, onText, controller.signal, usage);
    if (provider === "puterimg") return await generateImage(model, clean, onText, controller.signal, usage);
    if (provider === "putervid") return await generateVideo(model, clean, onText, controller.signal, usage);
    const config = providerConfig(provider);
    const headers = { "Content-Type": "application/json" };
    if (config.key) headers.Authorization = `Bearer ${config.key}`;
    if (provider === "openrouter") {
      headers["HTTP-Referer"] = location.origin;
      headers["X-Title"] = "Glow";
    }
    const listed = KEYLESS_MODELS.find((m) => m.value === `${provider}::${model}`);
    let sent = [{ role: "system", content: system }, ...mergeRoles(clean)];
    if (listed?.maxPrompt) {
      const fitted = fitPrompt(system, clean, listed.maxPrompt);
      if (!fitted.messages || (fitted.cut && !usage.mayCut)) {
        const error = new Error(`The free AI that can read this much is busy right now. Wait a minute, ask something shorter (under ${listed.maxPrompt - INSTRUCTIONS_ROOM} characters), or sign in for Glow AI models.`);
        throw Object.assign(error, { tooLong: true });
      }
      sent = fitted.messages;
      usage.cut = fitted.cut;
      usage.in = sent.reduce((sum, m) => sum + estimateTokens(m.content), 0);
    }
    const payload = { model, stream: true, messages: sent, ...listed?.settings };
    if (lowPowerOn()) payload.max_tokens = lowPowerMaxTokens(model);
    const body = JSON.stringify(payload);
    // Shared free endpoints sometimes accept a request and never answer, stall mid-stream (or send only
    // keep-alive pings), or drop the connection. Each try gets a watchdog; a stuck or dropped try is sent
    // again once instead of leaving the reply spinning forever. ■ Stop still aborts everything at once.
    const limits = chatTimeouts();
    // No-sign-in free AI (OVHcloud, LLM7): a busy or failed request goes straight to the next free AI.
    const handsOver = isKeylessProvider(provider);
    for (let tryNo = 0; ; tryNo++) {
      const watchdog = replyWatchdog(controller.signal);
      let latest = "";
      try {
        return await sendOnce(watchdog, limits, (full) => {
          latest = full;
          onText(full);
        });
      } catch (error) {
        if (controller.signal.aborted) throw error; // the user pressed Stop
        const stuck = watchdog.timedOut;
        const dropped = !stuck && error && error.name === "TypeError";
        if (!stuck && !dropped) throw error;
        if (latest.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim().length > 200) return latest; // keep a long partial answer
        if (tryNo >= 1 || handsOver) {
          throw new Error(stuck
            ? "The AI didn't answer in time. Press ↻ Regenerate or try again in a minute; signing in gives faster models."
            : "The connection to the AI dropped. Press ↻ Regenerate or try again.");
        }
        $("status").textContent = stuck ? "The AI is slow to answer, so it is being asked again…" : "The connection dropped, so the request is being sent again…";
        onText("");
        await sleep(2000, controller.signal);
      } finally {
        watchdog.done();
      }
    }

    async function sendOnce(watchdog, timeouts, onFull) {
      let waiting = false;
      let response;
      try {
        response = await fetchWithRetry(
          async () => {
            watchdog.arm(timeouts.request); // waiting out the free limit between tries is not counted
            try {
              return await fetch(`${config.base}/chat/completions`, { method: "POST", headers, signal: watchdog.signal, body });
            } finally {
              watchdog.pause();
            }
          },
          watchdog.signal,
          (seconds, attempt) => {
            if (!waiting) {
              waiting = true;
              rateNotice.waiting += 1;
            }
            showRateWait(provider, seconds, attempt);
          },
          !handsOver,
        );
      } finally {
        if (waiting) rateNotice.waiting -= 1;
      }
      if (response.status === 429 && !handsOver) {
        showRateLimited(provider);
      } else if (waiting) {
        settleRateNotice();
      }
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(friendlyError(response.status, detail, provider));
      }
      const startedAt = Date.now();
      let length = 0;
      watchdog.arm(timeouts.stall);
      try {
        return await readSse(response, (full) => {
          if (full.length > length) {
            length = full.length;
            // New text arrived: re-arm the stall timer, but never past the total limit for one answer.
            watchdog.arm(Math.max(1, Math.min(timeouts.stall, timeouts.total - (Date.now() - startedAt))));
          }
          onFull(full);
        }, usage);
      } catch (error) {
        if (error.name !== "AbortError" && RATE_LIMIT_TEXT.test(error.message || "")) {
          showRateLimited(provider);
          throw new Error(friendlyError(429, error.message, provider));
        }
        throw error;
      }
    }
  } finally {
    controllers.delete(controller);
  }
}
// Time limits for one AI reply (tests can shrink them with window.GLOW_CHAT_TIMEOUTS).
function chatTimeouts() {
  return Object.assign({ request: 75000, stall: 45000, total: 240000 }, window.GLOW_CHAT_TIMEOUTS || {});
}
// An abort signal for one try that fires when the outer signal does (■ Stop) or when the timer runs out.
function replyWatchdog(outer) {
  const inner = new AbortController();
  let timer = null;
  let timedOut = false;
  const onOuter = () => inner.abort();
  if (outer.aborted) inner.abort();
  else outer.addEventListener("abort", onOuter, { once: true });
  return {
    signal: inner.signal,
    get timedOut() {
      return timedOut;
    },
    arm(ms) {
      clearTimeout(timer);
      timer = setTimeout(() => {
        timedOut = true;
        inner.abort();
      }, ms);
    },
    pause() {
      clearTimeout(timer);
    },
    done() {
      clearTimeout(timer);
      outer.removeEventListener("abort", onOuter);
    },
  };
}

/* ================= visible rate-limit notice ================= */
const RATE_LIMIT_TEXT = /rate.?limit|too many requests|queue (is )?full|throttl|slow down/i;
const rateNotice = { waiting: 0, timer: null, failed: false };
function rateLabel(provider) {
  return provider === "free" ? "Glow Free (shared free AI)" : "The AI provider";
}
function showRateWait(provider, seconds, attempt) {
  clearInterval(rateNotice.timer);
  rateNotice.failed = false;
  let remaining = Math.max(1, seconds);
  const paint = () => {
    $("rate-text").textContent = `${rateLabel(provider)} is busy right now, so your reply is waiting in line. Retrying in ${remaining}s (try ${attempt} of ${MAX_RETRIES})…`;
  };
  paint();
  openRateNotice(provider, "waiting");
  rateNotice.timer = setInterval(() => {
    remaining = Math.max(0, remaining - 1);
    paint();
  }, 1000);
  $("status").textContent = `Rate limited, retrying in ${seconds}s (${attempt}/${MAX_RETRIES})…`;
}
function showRateLimited(provider) {
  clearInterval(rateNotice.timer);
  rateNotice.failed = true;
  $("rate-text").textContent = provider === "free"
    ? "Glow Free is still too busy after several tries (it's shared by everyone and rate-limited). Wait about a minute, then press ↻ Regenerate or send again. Signing in gives you faster Glow AI models."
    : "The AI provider is still rate-limiting requests. Wait a moment and try again, or pick another model.";
  openRateNotice(provider, "failed");
  $("status").textContent = "Rate limited";
}
function openRateNotice(provider, mode) {
  const box = $("rate-notice");
  box.classList.remove("hidden");
  box.classList.toggle("failed", mode === "failed");
  $("rate-signin").classList.toggle("hidden", provider !== "free" || puterSignedIn || TEST_MODE);
}
function settleRateNotice() {
  if (rateNotice.waiting > 0 || rateNotice.failed) return; // another reply is still waiting, or a failure needs reading
  closeRateNotice();
}
function closeRateNotice() {
  clearInterval(rateNotice.timer);
  rateNotice.failed = false;
  $("rate-notice").classList.add("hidden");
  if (/^Rate limited/.test($("status").textContent)) $("status").textContent = "";
}
async function readSse(response, onText, usage = null) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  let thinking = false;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") continue;
      let event;
      try {
        event = JSON.parse(data);
      } catch {
        continue;
      }
      if (event.error) throw new Error(event.error.message || "Model error");
      if (usage && event.usage) applyProviderUsage(usage, event.usage); // OpenAI-style final chunk
      const choice = (event.choices || [])[0] || {};
      if (usage && choice.finish_reason === "length") usage.stopped = true;
      const delta = choice.delta || {};
      const reasoning = delta.reasoning || delta.reasoning_content;
      if (reasoning) {
        if (!thinking) {
          full += "<think>";
          thinking = true;
        }
        full += reasoning;
      }
      if (delta.content) {
        if (thinking) {
          full += "</think>\n\n";
          thinking = false;
        }
        full += delta.content;
      }
      onText(full);
    }
  }
  if (thinking) full += "</think>";
  return full;
}
function mergeRoles(messages) {
  const merged = [];
  for (const m of messages) {
    if (merged.length && merged[merged.length - 1].role === m.role) {
      merged[merged.length - 1].content += "\n\n" + m.content;
    } else {
      merged.push({ ...m });
    }
  }
  if (merged.length && merged[0].role !== "user") merged.unshift({ role: "user", content: CHAT_BEGIN });
  return merged;
}
// The chat as an AI gets it: without pictures or the thinking of earlier answers, and not longer than Glow sends.
function cleanHistory(messages) {
  return historyForRequest(messages.map((m) => ({ role: m.role, content: stripImages(stripThinking(m.content)) })));
}
const CHAT_BEGIN = "(begin)";
const GAP_NOTE = "\n(Only part of this chat is shown; … marks the gaps. Ask if you need a missing part.)";
const SHORT_ANSWER = "\nKeep the whole answer under 200 words."; // a longer one would end in the middle of a sentence
const INSTRUCTIONS_ROOM = 200; // what a question has to leave free for the instructions and the two notes above
// A chat made to fit an AI that reads only `room` characters. Glow's own extras go first. If that is not enough, the
// question still goes whole, with the start of the instructions and the latest messages, shortened in the middle.
// `cut`: the AI misses part of what was written. `messages` is null when even the question is too long.
function fitPrompt(system, turns, room) {
  let instructions = system;
  for (const extra of ["", FOLLOW_UP_INSTRUCTION, window.GlowLocale ? window.GlowLocale.aiContext() : "", LOW_POWER_INSTRUCTION]) {
    instructions = instructions.replace(extra, "");
    const whole = [{ role: "system", content: instructions + SHORT_ANSWER }, ...mergeRoles(turns)];
    if (whole.reduce((sum, m) => sum + m.content.length, 0) <= room) return { messages: whole, cut: false };
  }
  const earlier = turns.slice(0, -1);
  const question = turns[turns.length - 1];
  let left = room - question.content.length;
  if (left < INSTRUCTIONS_ROOM) return { messages: null, cut: true };
  const note = SHORT_ANSWER + (earlier.length ? GAP_NOTE : "");
  left -= note.length + CHAT_BEGIN.length;
  instructions = firstSentences(instructions, earlier.length ? Math.min(left, 300) : left);
  left -= instructions.length;
  const kept = [question];
  while (earlier.length) {
    let { role, content } = earlier.pop();
    left -= 2; // the empty line mergeRoles puts between two messages of the same side
    if (content.length > left) {
      if (left < 100) break;
      // Up to a third stays free for what was said before that.
      const before = earlier.reduce((sum, m) => sum + m.content.length + 2, 0);
      content = keepEnds(content, left - Math.min(before, Math.round(left / 3)));
    }
    kept.unshift({ role, content });
    left -= content.length;
  }
  return { messages: [{ role: "system", content: instructions + note }, ...mergeRoles(kept)], cut: true };
}
// A piece of a text, without half an emoji at either end.
function cutText(text, start, end) {
  return text.slice(start, end).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, "");
}
function firstSentences(text, room) {
  if (text.length <= room) return text;
  const start = cutText(text, 0, room);
  const end = Math.max(start.lastIndexOf(". "), start.lastIndexOf("。"), start.lastIndexOf("\n"));
  return end > 0 ? start.slice(0, end + 1).trimEnd() : start;
}
// The start and the end of a long text (they usually matter most), with … for the middle.
function keepEnds(text, room) {
  const head = Math.round((room - 3) * 0.7);
  return `${cutText(text, 0, head)} … ${cutText(text, text.length - (room - 3 - head))}`;
}
function withInstructions(prompt) {
  const extra = (state.settings.customInstructions || "").trim();
  return extra ? `${prompt}\n\nAbout the user and how to answer (follow unless the user asks otherwise):\n${extra.slice(0, 1500)}` : prompt;
}
function personaFor(key) {
  if (Object.prototype.hasOwnProperty.call(PERSONAS, key)) return PERSONAS[key];
  return (state.settings.customPersonas || []).find((p) => p.id === key) || null;
}
function systemPromptFor(conv) {
  const personaKey = personaFor(conv.persona) ? conv.persona : "default";
  let prompt = withInstructions(personaFor(personaKey).prompt) + projectContext(conv);
  if (personaKey !== "translator" && window.GlowLocale) prompt += window.GlowLocale.aiContext();
  if (conv.type === "chat" && state.settings.followUps && !lowPowerOn() && personaKey !== "translator" && !isMediaModel(conv.model)) prompt += FOLLOW_UP_INSTRUCTION;
  return prompt;
}
function splitFollowUps(text) {
  const source = String(text || "");
  const match = source.match(FOLLOW_UPS);
  if (!match) return { body: source, questions: [] };
  const questions = match[1].split("\n")
    .map((line) => line.replace(/^[ \t]*(?:[-*•]|\d+[.)])[ \t]+/, "").replace(/\*\*/g, "").trim())
    .filter(Boolean)
    .slice(0, 3);
  return { body: source.slice(0, match.index).trimEnd(), questions };
}
function friendlyError(status, detail, provider = "") {
  if (provider === "free") {
    if (status === 402 || status === 429 || status >= 500) return "The free guest AI is busy right now. Wait a few seconds and press ↻ Regenerate, or sign in for faster Glow AI models.";
    return `The free guest AI couldn't answer (error ${status}). Try again, or sign in for Glow AI models.`;
  }
  if (isKeylessProvider(provider) && (status === 402 || status === 429 || status >= 500)) {
    return `The free ${KEYLESS_PROVIDERS[provider].name} AI is busy right now. Wait a minute and press ↻ Regenerate, or pick another free model.`;
  }
  if (provider === "pollen") {
    if (status === 401 || status === 403) return "Your Pollinations key expired or was turned off. Connect Pollinations again in Settings.";
    if (status === 402) return "Not enough Pollen for this model. Top up or earn free Pollen at enter.pollinations.ai, or pick a cheaper model.";
  }
  if (status === 401) return "The API key was rejected. Check it in Settings.";
  if (status === 402) return "This model needs credit on your account. Pick a free model.";
  if (status === 429) return "Rate limited by the provider. Wait a moment or pick another free model.";
  return `Provider error ${status}. ${detail.slice(0, 160)}`;
}

/* ================= demo agent (offline) ================= */
function demoText(system, messages) {
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const prompt = lastUser ? lastUser.content.replace(/^[^:\n]{1,40}:\s*/, "") : "";
  if (system.includes("impartial judge")) {
    return "## Verdict\n**Final answer:** Define the goal, score three options on cost, time and risk, build the winner, then test it against the goal.\n\n**Agreed:** the plan needs measurable criteria and a final check.\n\n**Still open:** none.\n\n**Confidence:** high (demo).";
  }
  if (system.includes("You rewrite prompts")) {
    return `Goal: ${prompt}\nContext: [who it is for, budget, deadline]\nFormat: a numbered step-by-step answer with a one-line summary first\nLength: under 300 words`;
  }
  if (system.includes("Merge them into ONE answer")) {
    return "## Fused answer (demo)\nThe strongest points from every answer, combined: lead with the **short direct answer**, add the **structured detail** where it helps, and finish with **one concrete example**.";
  }
  if (system.includes("practical planner")) {
    return `**Goal:** ${prompt.slice(0, 80)}\n\n### Get ready\n- [ ] Write down what “done” looks like (15 min)\n- [ ] List what you already have (15 min)\n\n### Do it\n- [ ] Pick the simplest first version (30 min)\n- [ ] Build it and test it with one person (2 h)\n\n**Do this first:** write the one-sentence goal.`;
  }
  if (system.includes("second-opinion reviewer")) {
    return "*(Second opinion, demo)* The answer is reasonable, but it skips **how to verify** the result. Add one concrete check before trusting it.";
  }
  const council = system.match(/You are "([^"]+)" in a (\d)-agent council/);
  if (council) {
    const name = council[1];
    const task = (system.match(/"""([\s\S]*?)"""/) || [, "the task"])[1].trim().slice(0, 120);
    const step = Math.max(0, messages.length - 1);
    const scripts = [
      `Here's a first draft for **${task}**:\n\n1. Define the goal in one sentence\n2. List three concrete options\n3. Pick the simplest one that works\n\nWhat would you change?`,
      `Good start. Two issues:\n- Step 2 needs criteria for comparing the options\n- There's no check that the result actually works`,
      `Agreed with both points. Revised plan:\n1. One-sentence goal\n2. Three options, scored on cost, time and risk\n3. Build the winner\n4. Test it against the goal`,
      `That covers it. The plan is clear, comparable and verifiable. CONSENSUS`,
    ];
    return `*(${name}, demo)* ` + scripts[Math.min(step, scripts.length - 1)];
  }
  if (system.includes("[arena:")) {
    const slot = system.match(/\[arena:(\d)\]/)[1];
    return `*(Demo answer ${"ABC"[slot]})* ${["Short and direct", "Detailed and structured", "Example-driven"][slot]} take on: *${prompt.slice(0, 120)}*`;
  }
  return `**Demo mode:** no AI model is connected, so this is a canned reply.\n\nYou wrote: *${prompt.slice(0, 200)}*\n\nFor real answers at no cost, pick **Glow Free** in the model menu at the top (works right away), or click **Sign in** in the sidebar for more Glow AI models.${system.includes("Follow-ups:") ? "\n\nFollow-ups:\n- How do I pick a real AI model?\n- What does the Council do?" : ""}`;
}
function streamDemo(system, messages, onText, signal) {
  const text = demoText(system, messages);
  return new Promise((resolve, reject) => {
    let index = 0;
    const tick = () => {
      if (signal.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      index = Math.min(text.length, index + 6);
      onText(text.slice(0, index));
      if (index >= text.length) resolve(text);
      else setTimeout(tick, 16);
    };
    tick();
  });
}

/* ================= conversations ================= */
function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
function persist(conv) {
  conv.updated = Date.now();
  if (conv.temporary) {
    // 👻 Temporary chats are never saved or synced; they disappear when you leave them.
    renderHistory();
    renderUsage();
    return;
  }
  if (!state.conversations.includes(conv)) state.conversations.unshift(conv);
  saveState();
  renderHistory();
}
const MODE_ICONS = { chat: "", council: "⚖ ", arena: "⚔ " };
function conversationText(conv) {
  const parts = [conv.title, conv.topic || ""];
  for (const m of conv.messages || []) parts.push(m.display || m.content);
  for (const r of Array.isArray(conv.rounds) ? conv.rounds : []) {
    parts.push(r.prompt);
    for (const reply of r.replies) parts.push(reply.content);
  }
  return parts.join(" ").toLowerCase();
}
function renderHistory() {
  const query = ($("search").value || "").trim().toLowerCase();
  const history = $("history");
  history.innerHTML = "";
  const ordered = [...state.conversations.filter((c) => c.pinned), ...state.conversations.filter((c) => !c.pinned)];
  const projects = sortedProjects();
  const known = new Set(projects.map((p) => p.id));
  const collapsed = state.settings.collapsedProjects || {};
  for (const project of projects) {
    const chats = ordered.filter((c) => c.projectId === project.id && (!query || conversationText(c).includes(query)));
    if (query && !chats.length && !project.name.toLowerCase().includes(query)) continue;
    history.appendChild(projectHeader(project, chats.length, !!collapsed[project.id] && !query));
    if (collapsed[project.id] && !query) continue;
    for (const conv of chats) history.appendChild(historyItem(conv, true));
  }
  const loose = ordered.filter((c) => !c.projectId || !known.has(c.projectId));
  if (projects.length && loose.length) {
    const label = document.createElement("div");
    label.className = "history-label";
    label.textContent = "Chats";
    history.appendChild(label);
  }
  for (const conv of loose) {
    if (query && !conversationText(conv).includes(query)) continue;
    history.appendChild(historyItem(conv, false));
  }
}
function historyItem(conv, inProject) {
  {
    const item = document.createElement("div");
    item.className = "history-item" + (conv === current ? " active" : "") + (conv.pinned ? " pinned" : "") + (inProject ? " in-project" : "");
    const title = document.createElement("span");
    title.className = "title";
    title.textContent = (conv.pinned ? "📌 " : "") + (conv.source === "crewroom" ? "🏢 " : "") + (MODE_ICONS[conv.type] || "") + conv.title;
    title.title = "Double-click to rename";
    title.addEventListener("click", () => {
      stopAll();
      openConversation(conv);
      closeSidebar();
    });
    title.addEventListener("dblclick", () => {
      const name = prompt("Rename this chat", conv.title);
      if (name !== null) renameConversation(conv, name);
    });
    const del = document.createElement("button");
    del.className = "del";
    del.type = "button";
    del.title = "Delete";
    del.textContent = "✕";
    del.addEventListener("click", () => {
      state.conversations = state.conversations.filter((c) => c !== conv);
      state.deleted[conv.id] = Date.now(); // so cloud sync doesn't bring it back
      saveState();
      if (current === conv) newChat();
      else renderHistory();
    });
    const pin = document.createElement("button");
    pin.className = "del pin";
    pin.type = "button";
    pin.title = conv.pinned ? "Unpin" : "Pin to top";
    pin.textContent = conv.pinned ? "📍" : "📌";
    pin.addEventListener("click", () => togglePin(conv));
    const move = document.createElement("button");
    move.className = "del move";
    move.type = "button";
    move.title = "Move to a project";
    move.textContent = "📁";
    move.addEventListener("click", (event) => {
      event.stopPropagation();
      openMoveMenu(conv, move);
    });
    item.append(title, move, pin, del);
    return item;
  }
}
function togglePin(conv) {
  conv.pinned = !conv.pinned;
  saveState();
  renderHistory();
  toast(conv.pinned ? "Pinned to the top" : "Unpinned");
}
function openConversation(conv) {
  current = conv;
  const labels = { chat: "Chat", council: "Council", arena: "Arena" };
  $("mode-label").textContent = conv.temporary ? "👻 Temporary" : labels[conv.type];
  $("temp-btn").classList.toggle("on", !!conv.temporary);
  $("temp-btn").setAttribute("aria-pressed", String(!!conv.temporary));
  $("model-picker").classList.toggle("hidden", conv.type !== "chat");
  closeModelMenu();
  if (conv.type === "chat") fillSelect($("chat-model"), conv.model);
  $("input").placeholder = {
    chat: "Message Glow…",
    council: conv.started ? "Interject in the council (optional)…" : "Set up the council above…",
    arena: conv.started ? "Ask all models the same thing…" : "Pick models above, then ask…",
  }[conv.type];
  $("council-controls").classList.toggle("hidden", !(conv.type === "council" && conv.started));
  $("attach-btn").classList.toggle("hidden", conv.type === "council" && !conv.started);
  if (conv.type === "council" && !conv.started) renderCouncilSetup(conv);
  else if (conv.type === "arena" && !conv.started) renderArenaSetup(conv);
  else renderConversation(true);
  renderHistory();
  syncComposerTools();
  rememberOpenChat(conv);
}
function renderConversation(force = false) {
  if (current.type === "arena") renderArena();
  else renderMessages(force);
}

/* ================= message rendering ================= */
function messageElement(who, cssClass, meta) {
  const wrap = document.createElement("div");
  wrap.className = `msg ${cssClass}`;
  const label = document.createElement("div");
  label.className = "who";
  label.textContent = who;
  if (meta) {
    const small = document.createElement("span");
    small.className = "meta";
    small.textContent = meta;
    label.appendChild(small);
  }
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  wrap.append(label, bubble);
  $("messages").appendChild(wrap);
  return bubble;
}
function renderUserBubble(message) {
  const bubble = messageElement("You", "user");
  bubble.textContent = message.display || message.content;
  for (const name of message.files || []) {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = "📄 " + name;
    bubble.appendChild(chip);
  }
  return bubble;
}
function agentDisplay(conv, message) {
  if (message.agent === "judge") return { name: "Judge", css: "judge", meta: modelLabel(conv.judge.model) };
  if (message.agent === "critic") return { name: "Second opinion", css: "critic", meta: modelLabel(message.model) };
  if (typeof message.agent === "number") {
    const agent = conv.agents[message.agent];
    return { name: agent.name, css: `agent-${AGENT_COLORS[message.agent]}`, meta: modelLabel(agent.model) };
  }
  if (message.source === "crewroom") return { name: "🏢 GlowRoom", css: "assistant crewroom", meta: "AI crew" };
  if (message.source === "glowlead") return { name: "👑 GlowLead", css: "assistant crewroom glowlead", meta: "AI lead" };
  let meta = message.model ? `${modelLabel(message.model)}${message.lowPower ? " · 🔋" : ""}` : "";
  if (meta && message.cut) meta += ` · ${uiText(CUT_LABEL)}`;
  return { name: "Glow", css: "assistant", meta };
}
// Chats are not translated by themselves, so Glow's own words in them are.
const CUT_LABEL = "read only part of this chat"; // this free AI reads only short texts (fitPrompt)
const GO_ON_LABEL = "Continue where you stopped"; // sent as the next question when it is pressed
function uiText(text) {
  return (window.GlowLocale && window.GlowLocale.translateUi(text)) || text;
}
function renderMessages(force = false) {
  const box = $("messages");
  const keepBottom = force || nearBottom();
  const previousTop = box.scrollTop;
  box.innerHTML = "";
  if (current.type === "chat" && current.messages.length === 0) {
    const starters = STARTERS.map((s, i) => `<button class="starter" type="button" data-starter="${i}">
        <span class="starter-icon">${s.icon}</span><b>${escapeHtml(s.title)}</b><span>${escapeHtml(s.prompt)}</span></button>`).join("");
    box.innerHTML = `<div class="welcome"><div class="welcome-glow" aria-hidden="true"></div>
      <h2>From a spark to <span class="accent-text">something real.</span></h2>
      <p>Explore an idea, shape a plan, and get another perspective. Chat with a model, gather a <b>Council</b>, or compare answers in the <b>Arena</b>.</p>
      <div class="starters">${starters}</div>
      <div class="welcome-actions"><button class="secondary" type="button" data-start="council">⚖ Start a council</button>
      <button class="secondary" type="button" data-start="arena">⚔ Open the arena</button></div></div>`;
    return;
  }
  current.messages.forEach((m, index) => {
    if (m.role === "user") {
      renderUserBubble(m);
    } else {
      const who = agentDisplay(current, m);
      const bubble = messageElement(who.name, who.css, who.meta);
      bubble.innerHTML = renderReply(m.content);
      bindTasks(bubble, m);
      const header = bubble.parentElement.querySelector(".who");
      if ("speechSynthesis" in window) {
        const listen = document.createElement("button");
        listen.type = "button";
        listen.className = "msg-copy";
        listen.title = "Read this reply aloud";
        listen.textContent = "🔊 Listen";
        listen.dataset.speakIndex = String(index);
        header.appendChild(listen);
      }
      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "msg-copy";
      copy.title = "Copy this reply";
      copy.textContent = "⧉ Copy";
      copy.dataset.copyIndex = String(index);
      header.appendChild(copy);
    }
    if (current.type === "chat" && index === current.messages.length - 1) {
      addChatActions();
      if (m.role === "assistant" && (m.followUps || []).length) addFollowUps(m.followUps);
    }
  });
  if (keepBottom) scrollDown(true);
  else box.scrollTop = previousTop;
  updateJumpButton();
}
function addFollowUps(questions) {
  const row = document.createElement("div");
  row.className = "followups";
  for (const question of questions) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "followup";
    chip.textContent = question;
    chip.dataset.followup = question;
    row.appendChild(chip);
  }
  $("messages").lastElementChild.appendChild(row);
}
function bindTasks(bubble, message) {
  const boxes = [...bubble.querySelectorAll("input.task-box")];
  if (!boxes.length) return;
  message.checks = message.checks || {};
  const progress = document.createElement("div");
  progress.className = "task-progress";
  bubble.prepend(progress);
  boxes.forEach((box, i) => {
    box.disabled = false;
    if (i in message.checks) box.checked = !!message.checks[i];
    box.dataset.taskIndex = String(i);
    box.addEventListener("change", () => {
      message.checks[i] = box.checked;
      persist(current);
      updateTaskProgress(bubble, boxes);
      if (boxes.every((b) => b.checked)) toast("🎉 Plan complete!");
    });
  });
  updateTaskProgress(bubble, boxes);
}
function updateTaskProgress(bubble, boxes) {
  const done = boxes.filter((b) => b.checked).length;
  boxes.forEach((b) => b.closest("li").classList.toggle("done", b.checked));
  const percent = Math.round((done / boxes.length) * 100);
  const progress = bubble.querySelector(".task-progress");
  progress.classList.toggle("complete", done === boxes.length);
  progress.innerHTML = `<span>✅ ${done} of ${boxes.length} done</span><span class="track"><span class="fill" style="width:${percent}%"></span></span>`;
}
function applyChecks(content, checks) {
  if (!checks || !Object.keys(checks).length) return content;
  let counter = 0;
  return String(content).split(/```/).map((part, index) => {
    if (index % 2 === 1) return part;
    return part.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[( |x|X)\]/gm, (whole, lead, mark) => {
      const i = counter++;
      if (!(i in checks)) return whole;
      return `${lead}[${checks[i] ? "x" : " "}]`;
    });
  }).join("```");
}
function addChatActions() {
  const last = current.messages[current.messages.length - 1];
  if (!last) return;
  const bar = document.createElement("div");
  bar.className = "msg-actions";
  const actions = last.role === "assistant"
    ? [["Copy", copyLast], ["↻ Regenerate", regenerate], ["Second opinion", secondOpinion], ["🏢 Ask GlowRoom", askCrew], ["✎ Edit question", editLast]]
    : [["✎ Edit", editLast]];
  for (const [label, handler] of actions) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "link-btn";
    button.textContent = label;
    button.addEventListener("click", handler);
    bar.appendChild(button);
  }
  $("messages").lastElementChild.appendChild(bar);
}
function showNotice(message) {
  messageElement("Notice", "notice").textContent = message;
  scrollDown();
}
function nearBottom() {
  const box = $("messages");
  return box.scrollHeight - box.scrollTop - box.clientHeight < 140;
}
function scrollDown(force = false) {
  const box = $("messages");
  if (force || nearBottom()) box.scrollTop = box.scrollHeight;
  updateJumpButton();
}
function updateJumpButton() {
  const box = $("messages");
  $("jump-btn").classList.toggle("hidden", nearBottom() || box.scrollHeight <= box.clientHeight + 10);
}
function setBusy(busy) {
  $("send-btn").disabled = busy;
  $("stop-btn").classList.toggle("hidden", !busy);
}
function errorText(error) {
  if (error instanceof TypeError) return "Couldn't reach the AI service. Check your internet connection and try again.";
  return error.message || "Network error. Is the provider reachable?";
}

/* ================= chat ================= */
function newChat(persona = null, temporary = false, projectId = "") {
  const chosen = persona || (personaFor(state.settings.defaultPersona) ? state.settings.defaultPersona : "default");
  current = { id: newId(), type: "chat", title: "New chat", messages: [], persona: chosen, model: $("chat-model").value || state.settings.lastModel };
  if (temporary) current.temporary = true;
  if (projectId && projectById(projectId)) current.projectId = projectId;
  openConversation(current);
}
function takeAttachments(text) {
  if (!pendingFiles.length) return { content: text, display: text, files: [] };
  const blocks = pendingFiles.map((f) => `\n\n[Attached file: ${f.name}]\n\`\`\`\n${f.text}\n\`\`\``).join("");
  const files = pendingFiles.map((f) => f.name);
  pendingFiles = [];
  renderPendingFiles();
  return { content: text + blocks, display: text, files };
}
/* "Thinking…" placeholder while a model works before its first word arrives.
   Slow free/reasoning models can stay silent for a minute; show that Glow is still working. */
function startWaiting(bubble) {
  const started = Date.now();
  bubble.innerHTML = '<div class="waiting" role="status" aria-live="polite">'
    + '<span class="waiting-dots" aria-hidden="true"><i></i><i></i><i></i></span>'
    + '<span class="waiting-text">Thinking…</span><span class="waiting-time"></span></div>';
  const timer = setInterval(() => {
    const box = bubble.querySelector(".waiting");
    if (!box) {
      clearInterval(timer);
      return;
    }
    const seconds = Math.round((Date.now() - started) / 1000);
    box.querySelector(".waiting-time").textContent = seconds >= 3 ? ` · ${seconds}s` : "";
    if (seconds >= 15) {
      box.querySelector(".waiting-text").textContent = "Still thinking… some models take up to a minute. Press Stop to cancel.";
    }
  }, 1000);
  return () => clearInterval(timer);
}
function isWaiting(bubble) {
  return Boolean(bubble.querySelector(".waiting"));
}
function partialReply(bubble) {
  return isWaiting(bubble) ? "" : bubble.textContent;
}
async function streamAssistant(model, system, history, who, css, view = (text) => text) {
  const bubble = messageElement(who, css, `${modelLabel(effectiveModel(model))}${lowPowerOn() ? " · 🔋" : ""}`);
  bubble.classList.add("cursor");
  const stopWaiting = startWaiting(bubble);
  const conv = current;
  try {
    const reply = await streamReply(model, system, history, (full) => {
      if (!full) return;
      bubble.innerHTML = renderReply(view(full));
      scrollDown();
    }, conv);
    stopWaiting();
    bubble.classList.remove("cursor");
    return reply;
  } catch (error) {
    stopWaiting();
    bubble.classList.remove("cursor");
    if (error.name === "AbortError") {
      const partial = partialReply(bubble);
      if (!partial) bubble.innerHTML = "";
      return partial;
    }
    bubble.parentElement.remove();
    const message = errorText(error);
    showNotice(message);
    return "";
  }
}
const ALLOWANCE_GONE = /allowance is used up/i;
// Models that need no Puter allowance, best first: one from each of your free keys (Gemini, Groq, Mistral,
// OpenRouter's free models; each has its own daily limit, so together they last much longer), then Glow Free.
const BACKUP_PREFERENCES = [
  [/^gemini::gemini-[\d.]+-flash(?!-lite)/, /^gemini::gemini-[\d.]+-flash-lite/],
  [/^groq::(openai\/gpt-oss-120b|moonshotai\/kimi|llama-3\.3-70b)/, /^groq::/],
  [/^mistral::mistral-medium-latest$/, /^mistral::mistral-large-latest$/, /^mistral::mistral-small-latest$/, /^mistral::/],
];
// With `prompt` (what is about to be sent), an AI that could read only part of it goes last.
function allowanceBackupModels(prompt = null) {
  const chain = [];
  for (const patterns of BACKUP_PREFERENCES) {
    for (const pattern of patterns) {
      const match = models.find((m) => pattern.test(m.value));
      if (match) {
        chain.push(match);
        break;
      }
    }
  }
  const openrouterFree = models.find((m) => m.group === "OpenRouter: free models");
  if (openrouterFree) chain.push(openrouterFree);
  // Then the free AI that needs no key or sign-in, each with its own limit, and Glow Free last.
  chain.push(...KEYLESS_MODELS.filter((m) => serviceAllows(splitModel(m.value).provider) && regionAllowed(m.value)));
  chain.push(FREE_MODEL);
  const readsAll = (m) => !prompt || !m.maxPrompt || !fitPrompt(prompt.system, prompt.turns, m.maxPrompt).cut;
  return [...chain.filter(readsAll), ...chain.filter((m) => !readsAll(m))];
}
function allowanceBackupModel(prompt = null) {
  const chain = allowanceBackupModels(prompt);
  return chain.find((m) => !freeModelResting(m.value)) || chain[0];
}
// A free key that hit its own limit (or isn't accepted any more): the next free key answers instead.
const FREE_KEY_LIMIT = /rate.?limit|too many|quota|exceeded|limit reached|capacity|overloaded|busy|429|401|403|unauthori[sz]ed|invalid.*key|key not/i;
function isFreeKeyModel(modelValue) {
  const { provider } = splitModel(modelValue || "");
  return KEY_PROVIDERS.some((p) => p.id === provider) || isKeylessProvider(provider) || modelValue === FREE_MODEL.value || /^openrouter::.*:free$/.test(modelValue || "");
}
// Whether a failed free model should hand over to the next free AI. Those with no sign-in do so on any failure
// (in December 2026 Glow Free's service answered 400 to every new question).
function freeModelTired(modelValue, error) {
  if (!error || error.name === "AbortError" || !isFreeKeyModel(modelValue)) return false;
  return modelValue === FREE_MODEL.value || isKeylessProvider(splitModel(modelValue).provider) || FREE_KEY_LIMIT.test(errorText(error));
}
// The provider whose other models share the same limit ("" when each model has its own, like OVHcloud).
function limitedTogether(modelValue) {
  const { provider } = splitModel(modelValue || "");
  if (isKeylessProvider(provider) && KEYLESS_PROVIDERS[provider].limitPerModel) return "";
  return provider;
}
// A no-sign-in model that just hit its limit is skipped for a minute (their limits are per minute), so the next
// replies go straight to one that has room. Glow Free and your own keys are always asked again.
const FREE_MODEL_REST_MS = 60000;
const restingFreeModels = new Map();
function restFreeModel(modelValue, rest = true) {
  if (!isKeylessProvider(splitModel(modelValue || "").provider)) return;
  if (rest) restingFreeModels.set(modelValue, Date.now() + FREE_MODEL_REST_MS);
  else restingFreeModels.delete(modelValue);
}
function freeModelResting(modelValue) {
  const until = restingFreeModels.get(modelValue);
  if (!until) return false;
  if (Date.now() < until) return true;
  restingFreeModels.delete(modelValue);
  return false;
}
async function sendChat(text) {
  current.model = $("chat-model").value;
  state.settings.lastModel = current.model;
  const message = { role: "user", ...takeAttachments(text) };
  if (current.messages.length === 0) current.title = text.slice(0, 40) || (message.files[0] || "Chat");
  current.messages.push(message);
  renderMessages(true);
  return replyToChat();
}
async function replyToChat() {
  setBusy(true);
  const askedModel = current.model;
  const answeredBy = effectiveModel(current.model);
  const reply = await streamAssistant(current.model, systemPromptFor(current), current.messages, "Glow", "assistant", (text) => splitFollowUps(text).body);
  if (reply) {
    const { body, questions } = splitFollowUps(reply);
    // A backup (quiet allowance fallback) or the AI on this device may have answered instead.
    const usedModel = lastAnswerModel || (effectiveModel(askedModel) !== answeredBy ? effectiveModel(askedModel) : answeredBy);
    const message = { role: "assistant", content: body, model: usedModel, followUps: questions };
    // (The translator would translate this request instead of going on.)
    if (lastAnswerStopped && current.persona !== "translator") message.followUps = [...questions.slice(0, -1), uiText(GO_ON_LABEL)];
    if (lowPowerOn()) message.lowPower = true;
    if (lastAnswerCut) message.cut = true;
    current.messages.push(message);
    state.settings.lastModel = current.model;
  }
  persist(current);
  setBusy(false);
  if (reply) renderMessages(); // on failure keep the error notice on screen
  return reply;
}
function copyLast() {
  const last = current.messages[current.messages.length - 1];
  copyText(stripThinking(last.content));
}
function copyText(text, message = "Copied to clipboard") {
  const done = () => toast(message);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
  } else {
    fallbackCopy(text, done);
  }
}
function fallbackCopy(text, done) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  try {
    document.execCommand("copy");
    done();
  } catch {
    toast("Couldn't copy. Select the text and copy it manually.");
  }
  area.remove();
}
let toastTimer = null;
function toast(message) {
  const box = $("toast");
  box.textContent = message;
  box.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove("show"), 2200);
}
const STARTERS = [
  { icon: "💡", title: "Brainstorm", prompt: "Give me 10 fresh ideas for a weekend side project I could finish in two days." },
  { icon: "🗺", title: "Make a plan", prompt: "Turn this goal into a step-by-step plan with milestones: launch a small online shop in 30 days.", persona: "planner" },
  { icon: "🔍", title: "Get a review", prompt: "Act as a tough but fair reviewer. What are the biggest risks in starting a food delivery app in my city?" },
  { icon: "✍", title: "Explain simply", prompt: "Explain how large language models work, like I'm 12, with one everyday example." },
];
function useStarter(index) {
  const starter = STARTERS[index];
  if (!starter || !current || current.type !== "chat") return null;
  if (starter.persona) setPersona(starter.persona, false);
  $("input").value = starter.prompt;
  autoSize();
  return onSend();
}
function renameConversation(conv, name) {
  const title = String(name || "").trim().slice(0, 60);
  if (!title) return false;
  conv.title = title;
  persist(conv);
  toast("Chat renamed");
  return true;
}
function regenerate() {
  if ($("send-btn").disabled) return null;
  if (rateNotice.failed) closeRateNotice();
  while (current.messages.length && current.messages[current.messages.length - 1].role !== "user") current.messages.pop();
  current.model = $("chat-model").value;
  renderMessages();
  return replyToChat();
}
function editLast() {
  if ($("send-btn").disabled) return;
  let index = current.messages.length - 1;
  while (index >= 0 && current.messages[index].role !== "user") index--;
  if (index < 0) return;
  const message = current.messages[index];
  current.messages = current.messages.slice(0, index);
  $("input").value = message.display || message.content;
  autoSize();
  $("input").focus();
  persist(current);
  renderMessages();
}
async function secondOpinion() {
  if ($("send-btn").disabled) return "";
  const last = current.messages[current.messages.length - 1];
  const question = [...current.messages].reverse().find((m) => m.role === "user");
  const realModels = models.filter((m) => m.value !== "demo::demo" && !isMediaModel(m.value));
  const reviewer = realModels.find((m) => m.value !== last.model)
    || realModels.find((m) => m.value === last.model)
    || models[0];
  const system = "You are a sharp, fair second-opinion reviewer. Check the answer below for errors, gaps and risks. Say what is right, what is wrong, and give a corrected or improved answer if needed. Be concise.";
  const history = [{ role: "user", content: `Question:\n${question ? question.content : ""}\n\nAnswer to review:\n${stripThinking(last.content)}` }];
  setBusy(true);
  const reply = await streamAssistant(reviewer.value, system, history, "Second opinion", "critic");
  if (reply) current.messages.push({ role: "assistant", agent: "critic", model: reviewer.value, content: reply });
  persist(current);
  setBusy(false);
  if (reply) renderMessages();
  return reply;
}

/* ================= council ================= */
const COUNCIL_PRESETS = {
  "Builder + Critic": [
    { name: "Builder", persona: "You are a creative, practical builder. Propose concrete solutions, write code or plans, and improve them based on feedback." },
    { name: "Critic", persona: "You are a sharp, constructive reviewer. Find flaws, edge cases and risks and suggest specific fixes. Approve when it is genuinely good." },
  ],
  "Expert panel (3)": [
    { name: "Engineer", persona: "You are a pragmatic engineer. Focus on how it works, feasibility, cost and failure modes." },
    { name: "Designer", persona: "You are a user-focused designer. Focus on clarity, usability and what the person actually needs." },
    { name: "Skeptic", persona: "You are a rigorous skeptic. Challenge assumptions, ask for evidence and flag anything that could be wrong." },
  ],
  "Debate": [
    { name: "Pro", persona: "You argue FOR the proposition with strong evidence and reasoning. Respond directly to the other side." },
    { name: "Con", persona: "You argue AGAINST the proposition with strong evidence and reasoning. Respond directly to the other side." },
  ],
  "Teacher + Student": [
    { name: "Teacher", persona: "You are a patient expert teacher. Explain step by step and check understanding." },
    { name: "Student", persona: "You are a curious student. Ask good follow-up questions and summarize what you learned." },
  ],
  "Brainstorm": [
    { name: "Visionary", persona: "You generate bold, unconventional ideas and push them further." },
    { name: "Realist", persona: "You ground ideas in feasibility, cost and execution, then pick and refine the best ones." },
  ],
};
function newCouncil(presetName = "Builder + Critic") {
  const preset = COUNCIL_PRESETS[presetName];
  current = {
    id: newId(),
    type: "council",
    title: "New council",
    started: false,
    preset: presetName,
    topic: "",
    roundCount: 2,
    stopOnConsensus: true,
    agents: preset.map((p, i) => ({ ...p, model: defaultModel(i) })),
    judge: { enabled: true, model: defaultModel(preset.length) },
    messages: [],
  };
  openConversation(current);
}
function modelSelectHtml(id, value) {
  return `<select id="${id}" data-model-select data-value="${escapeHtml(value)}"></select>`;
}
function renderCouncilSetup(conv) {
  const setup = document.createElement("div");
  setup.className = "setup";
  setup.innerHTML = `
    <h2>⚖ Council</h2>
    <p class="hint">Agents take turns until they reach <b>consensus</b> , then an impartial Judge writes the final answer. Give each agent a different model for real diversity of thought.</p>
    <div class="row"><label for="council-preset">Preset</label><select id="council-preset"></select></div>
    <div class="agents" id="council-agents"></div>
    <div class="row">
      <label class="check"><input type="checkbox" id="judge-enabled"> Judge writes a final verdict</label>
      ${modelSelectHtml("judge-model", conv.judge.model)}
    </div>
    <div class="field">
      <label for="council-topic">Task / question</label>
      <textarea id="council-topic" rows="3" placeholder="e.g. Should a 3-person startup build its app with React Native or Flutter?"></textarea>
    </div>
    <div class="row">
      <label for="council-rounds">Rounds</label>
      <input type="number" id="council-rounds" min="1" max="6">
      <label class="check"><input type="checkbox" id="council-stop"> Stop early on consensus</label>
      <span class="spacer"></span>
      <button class="primary" id="council-start" type="button">Convene ▶</button>
    </div>`;
  $("messages").innerHTML = "";
  $("messages").appendChild(setup);

  for (const name of Object.keys(COUNCIL_PRESETS)) {
    const option = document.createElement("option");
    option.textContent = name;
    $("council-preset").appendChild(option);
  }
  $("council-preset").value = conv.preset;
  const drawAgents = () => {
    const box = $("council-agents");
    box.innerHTML = "";
    box.style.gridTemplateColumns = `repeat(${conv.agents.length}, 1fr)`;
    conv.agents.forEach((agent, i) => {
      const card = document.createElement("div");
      card.className = `agent-card ${AGENT_COLORS[i]}`;
      card.innerHTML = `
        <label for="agent-${i}-name">Agent ${i + 1}</label><input type="text" id="agent-${i}-name" maxlength="40">
        <label for="agent-${i}-model">Model</label>${modelSelectHtml(`agent-${i}-model`, agent.model)}
        <label for="agent-${i}-persona">Role</label><textarea id="agent-${i}-persona" rows="3"></textarea>`;
      box.appendChild(card);
      $(`agent-${i}-name`).value = agent.name;
      $(`agent-${i}-persona`).value = agent.persona;
    });
    refreshModelSelects();
  };
  drawAgents();
  $("judge-enabled").checked = conv.judge.enabled;
  $("council-topic").value = conv.topic;
  $("council-rounds").value = conv.roundCount;
  $("council-stop").checked = conv.stopOnConsensus;
  $("council-preset").addEventListener("change", () => {
    conv.preset = $("council-preset").value;
    conv.agents = COUNCIL_PRESETS[conv.preset].map((p, i) => ({ ...p, model: defaultModel(i) }));
    drawAgents();
  });
  $("council-start").addEventListener("click", () => startCouncil(conv));
}
function startCouncil(conv) {
  conv.agents = conv.agents.map((agent, i) => ({
    name: $(`agent-${i}-name`).value.trim().slice(0, 40) || `Agent ${i + 1}`,
    model: $(`agent-${i}-model`).value,
    persona: $(`agent-${i}-persona`).value.slice(0, 2000),
  }));
  conv.judge = { enabled: $("judge-enabled").checked, model: $("judge-model").value };
  conv.topic = $("council-topic").value.trim();
  if (!conv.topic) {
    $("council-topic").focus();
    return null;
  }
  conv.roundCount = Math.min(6, Math.max(1, parseInt($("council-rounds").value, 10) || 2));
  conv.stopOnConsensus = $("council-stop").checked;
  conv.title = conv.topic.slice(0, 40);
  conv.started = true;
  conv.messages = [{ role: "user", content: conv.topic }];
  persist(conv);
  openConversation(conv);
  return runCouncil(conv, conv.roundCount);
}
function councilSystemPrompt(conv, index) {
  const self = conv.agents[index];
  const others = conv.agents.filter((_, i) => i !== index).map((a) => `"${a.name}"`).join(" and ");
  return withInstructions(`${self.persona}

You are "${self.name}" in a ${conv.agents.length}-agent council with ${others}. The human set this task:
"""${conv.topic}"""
Other agents' and the human's messages appear as user messages prefixed with the speaker's name.
Build on, refine, or challenge the latest points. Be concise and substantive; never repeat what was already said. Do not speak for other agents.
When the group has reached a correct, complete answer and you agree with it, end your message with: CONSENSUS`);
}
function signalsConsensus(reply) {
  return /\bCONSENSUS[\s.!*_)]*$/.test(stripThinking(reply));
}
function councilHistoryFor(conv, index) {
  return conv.messages
    .filter((m) => m.agent !== "judge")
    .map((m) => {
      if (m.agent === index) return { role: "assistant", content: m.content };
      const speaker = typeof m.agent === "number" ? conv.agents[m.agent].name : "Human";
      return { role: "user", content: `${speaker}: ${m.content}` };
    });
}
async function runCouncil(conv, rounds) {
  councilRunning = true;
  setBusy(true);
  $("council-controls").classList.remove("hidden");
  const agentTurns = conv.messages.filter((m) => typeof m.agent === "number");
  let index = agentTurns.length ? (agentTurns[agentTurns.length - 1].agent + 1) % conv.agents.length : 0;
  const total = rounds * conv.agents.length;
  let consensusStreak = 0;
  try {
    for (let turn = 0; turn < total && councilRunning && current === conv; turn++) {
      const agent = conv.agents[index];
      $("status").textContent = `${agent.name} is thinking… (${turn + 1}/${total})`;
      const reply = await streamAssistant(agent.model, councilSystemPrompt(conv, index), councilHistoryFor(conv, index), agent.name, `agent-${AGENT_COLORS[index]}`);
      if (!reply.trim()) break;
      conv.messages.push({ role: "assistant", agent: index, content: reply.trim() });
      persist(conv);
      consensusStreak = signalsConsensus(reply) ? consensusStreak + 1 : 0;
      if (conv.stopOnConsensus && consensusStreak >= Math.max(1, conv.agents.length - 1)) break;
      index = (index + 1) % conv.agents.length;
    }
    if (councilRunning && current === conv && conv.judge.enabled) await runJudge(conv);
  } finally {
    councilRunning = false;
    setBusy(false);
    $("status").textContent = "Council paused. Interject, continue, or ask the Judge.";
  }
}
async function runJudge(conv) {
  $("status").textContent = "Judge is writing the verdict…";
  const transcript = conv.messages
    .filter((m) => m.agent !== "judge")
    .map((m) => `${typeof m.agent === "number" ? conv.agents[m.agent].name : "Human"}: ${stripThinking(m.content)}`)
    .join("\n\n");
  const system = "You are an impartial judge reviewing a council of AI agents. Write the best final answer to the human's task using the strongest points, correcting any errors. Use this format:\n## Verdict\n**Final answer:** ...\n\n**Agreed:** ...\n\n**Still open:** ...\n\n**Confidence:** low / medium / high, with one reason.";
  const reply = await streamAssistant(conv.judge.model, system, [{ role: "user", content: `Task: ${conv.topic}\n\nCouncil transcript:\n${transcript}` }], "Judge", "judge");
  if (reply.trim()) {
    conv.messages.push({ role: "assistant", agent: "judge", content: reply.trim() });
    persist(conv);
  }
  return reply;
}

/* ================= arena ================= */
function newArena() {
  current = {
    id: newId(),
    type: "arena",
    title: "New arena",
    started: false,
    models: [defaultModel(0), defaultModel(1)],
    rounds: [],
  };
  openConversation(current);
}
function renderArenaSetup(conv) {
  const setup = document.createElement("div");
  setup.className = "setup";
  setup.innerHTML = `
    <h2>⚔ Arena</h2>
    <p class="hint">Ask once and watch 2–3 models answer side by side. Vote for the best answer to build your own leaderboard of which models actually work for <i>you</i>.</p>
    <div class="agents" id="arena-models" style="grid-template-columns:repeat(3,1fr)"></div>
    <div class="row">
      <label class="check"><input type="checkbox" id="arena-third"> Add a third model</label>
      <span class="spacer"></span>
      <button class="primary" id="arena-start" type="button">Enter the arena ▶</button>
    </div>
    <div id="leaderboard"></div>`;
  $("messages").innerHTML = "";
  $("messages").appendChild(setup);
  ["A", "B", "C"].forEach((letter, i) => {
    const card = document.createElement("div");
    card.className = `agent-card ${AGENT_COLORS[i]}`;
    card.id = `arena-card-${i}`;
    card.innerHTML = `<label for="arena-model-${i}">Model ${letter}</label>${modelSelectHtml(`arena-model-${i}`, conv.models[i] || defaultModel(i))}`;
    $("arena-models").appendChild(card);
  });
  refreshModelSelects();
  const syncThird = () => $("arena-card-2").classList.toggle("hidden", !$("arena-third").checked);
  $("arena-third").checked = conv.models.length > 2;
  syncThird();
  $("arena-third").addEventListener("change", syncThird);
  $("arena-start").addEventListener("click", () => {
    const count = $("arena-third").checked ? 3 : 2;
    conv.models = [0, 1, 2].slice(0, count).map((i) => $(`arena-model-${i}`).value);
    conv.started = true;
    conv.title = "Arena: " + conv.models.map(modelLabel).join(" vs ");
    persist(conv);
    openConversation(conv);
    $("input").focus();
  });
  renderLeaderboard($("leaderboard"));
}
function renderLeaderboard(container) {
  const rows = Object.entries(state.arenaStats)
    .map(([model, s]) => ({ model, ...s, rate: s.games ? s.wins / s.games : 0 }))
    .sort((a, b) => b.rate - a.rate || b.wins - a.wins);
  if (!rows.length) {
    container.innerHTML = `<p class="hint">Your leaderboard appears here after your first vote.</p>`;
    return;
  }
  container.innerHTML = `<h3>Your leaderboard</h3><table class="board"><tr><th>Model</th><th>Wins</th><th>Games</th><th>Win rate</th></tr>${rows
    .map((r) => `<tr><td>${escapeHtml(modelLabel(r.model))}</td><td>${r.wins}</td><td>${r.games}</td><td>${Math.round(r.rate * 100)}%</td></tr>`)
    .join("")}</table>`;
}
function renderArena() {
  const box = $("messages");
  box.innerHTML = "";
  if (!current.rounds.length) {
    box.innerHTML = `<div class="welcome"><h2>${escapeHtml(current.models.map(modelLabel).join(" vs "))}</h2><p>Type a prompt below. Every model answers at the same time.</p></div>`;
    return;
  }
  current.rounds.forEach((round, roundIndex) => renderArenaRound(round, roundIndex));
  scrollDown();
}
function renderArenaRound(round, roundIndex) {
  renderUserBubble({ display: round.prompt, files: round.files });
  const grid = document.createElement("div");
  grid.className = "arena-grid";
  grid.style.gridTemplateColumns = `repeat(${round.replies.length}, minmax(0, 1fr))`;
  const bubbles = round.replies.map((reply, i) => {
    const column = document.createElement("div");
    column.className = `arena-col ${AGENT_COLORS[i]}` + (round.winner === i ? " winner" : "");
    const head = document.createElement("div");
    head.className = "who";
    head.textContent = `${"ABC"[i]} · ${modelLabel(reply.model)}` + (round.winner === i ? "  🏆" : "");
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.innerHTML = renderReply(reply.content || "");
    column.append(head, bubble);
    grid.appendChild(column);
    return bubble;
  });
  const wrap = document.createElement("div");
  wrap.className = "msg arena-round";
  wrap.appendChild(grid);
  const votes = document.createElement("div");
  votes.className = "msg-actions votes";
  if (round.winner === undefined || round.winner === null) {
    round.replies.forEach((_, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary";
      button.textContent = `${"ABC"[i]} is better`;
      button.addEventListener("click", () => vote(roundIndex, i));
      votes.appendChild(button);
    });
    const tie = document.createElement("button");
    tie.type = "button";
    tie.className = "secondary";
    tie.textContent = "Tie";
    tie.addEventListener("click", () => vote(roundIndex, -1));
    votes.appendChild(tie);
  } else {
    const verdict = document.createElement("span");
    verdict.textContent = round.winner === -1 ? "You called it a tie." : `You picked ${"ABC"[round.winner]}.`;
    votes.appendChild(verdict);
  }
  if (!round.fused) {
    const fuse = document.createElement("button");
    fuse.type = "button";
    fuse.className = "secondary fuse-btn";
    fuse.textContent = "✨ Fuse into one best answer";
    fuse.title = "Merge the best parts of every answer into one (like big-AGI's Beam)";
    fuse.addEventListener("click", () => fuseRound(roundIndex));
    votes.appendChild(fuse);
  }
  wrap.appendChild(votes);
  if (round.fused) {
    const fused = document.createElement("div");
    fused.className = "fused";
    fused.innerHTML = `<div class="who">✨ Fused answer <span class="meta">${escapeHtml(modelLabel(round.fused.model))}</span></div>`;
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.id = `fused-${roundIndex}`;
    bubble.innerHTML = renderReply(round.fused.content || "");
    fused.appendChild(bubble);
    wrap.appendChild(fused);
  }
  $("messages").appendChild(wrap);
  return { bubbles, votes };
}
async function fuseRound(roundIndex) {
  if ($("send-btn").disabled || !current || current.type !== "arena") return null;
  const round = current.rounds[roundIndex];
  if (!round || round.fused) return null;
  const model = round.replies.map((r) => r.model).find((value) => !value.startsWith("demo::")) || round.replies[0].model;
  const answers = round.replies
    .map((r, i) => `Answer ${"ABC"[i]} (${modelLabel(r.model)}):\n${stripThinking(r.content)}`)
    .join("\n\n---\n\n");
  const history = [{ role: "user", content: `Question:\n${round.prompt}\n\n${answers}` }];
  round.fused = { model, content: "" };
  renderArena();
  const bubble = $(`fused-${roundIndex}`);
  bubble.classList.add("cursor");
  const stopWaiting = startWaiting(bubble);
  bubble.scrollIntoView({ block: "nearest" });
  setBusy(true);
  try {
    round.fused.content = await streamReply(model, withInstructions(FUSE_PROMPT), history, (full) => {
      if (full) bubble.innerHTML = renderReply(full);
    }, current);
  } catch (error) {
    round.fused.content = error.name === "AbortError" ? partialReply(bubble) : `⚠️ ${errorText(error)}`;
  }
  stopWaiting();
  persist(current);
  setBusy(false);
  renderArena();
  return round.fused.content;
}
async function sendArena(text) {
  const message = takeAttachments(text);
  const round = { prompt: text, files: message.files, replies: current.models.map((model) => ({ model, content: "" })), winner: null };
  current.rounds.push(round);
  if (current.rounds.length === 1) $("messages").innerHTML = "";
  const { bubbles, votes } = renderArenaRound(round, current.rounds.length - 1);
  votes.classList.add("hidden");
  setBusy(true);
  const history = (slot) => [
    ...current.rounds.slice(0, -1).flatMap((r) => [
      { role: "user", content: r.prompt },
      { role: "assistant", content: r.replies[slot] ? r.replies[slot].content : "" },
    ]),
    { role: "user", content: message.content },
  ];
  await Promise.all(round.replies.map(async (reply, slot) => {
    bubbles[slot].classList.add("cursor");
    const stopWaiting = startWaiting(bubbles[slot]);
    try {
      const isDemo = splitModel(reply.model).provider === "demo";
      const system = isDemo ? `${SYSTEM_PROMPT} [arena:${slot}]` : withInstructions(SYSTEM_PROMPT);
      reply.content = await streamReply(reply.model, system, history(slot), (full) => {
        if (full) bubbles[slot].innerHTML = renderReply(full);
      }, current);
    } catch (error) {
      reply.content = error.name === "AbortError" ? partialReply(bubbles[slot]) : `⚠️ ${errorText(error)}`;
      bubbles[slot].innerHTML = renderReply(reply.content);
    }
    stopWaiting();
    bubbles[slot].classList.remove("cursor");
  }));
  persist(current);
  setBusy(false);
  renderArena();
  return round;
}
function vote(roundIndex, winner) {
  const round = current.rounds[roundIndex];
  if (round.winner !== null && round.winner !== undefined) return;
  round.winner = winner;
  round.replies.forEach((reply, i) => {
    const stats = state.arenaStats[reply.model] || { wins: 0, games: 0 };
    stats.games += 1;
    if (i === winner) stats.wins += 1;
    state.arenaStats[reply.model] = stats;
  });
  persist(current);
  renderArena();
}

/* ================= export ================= */
function conversationMarkdown(conv) {
  const lines = [`# ${conv.title}`, "", `*Exported from Glow · ${new Date().toISOString().slice(0, 10)}*`, ""];
  if (conv.type === "arena") {
    conv.rounds.forEach((round) => {
      lines.push(`## Prompt`, "", round.prompt, "");
      round.replies.forEach((reply, i) => {
        lines.push(`### ${"ABC"[i]} · ${modelLabel(reply.model)}${round.winner === i ? " 🏆" : ""}`, "", stripThinking(reply.content), "");
      });
      if (round.fused && round.fused.content) lines.push(`### ✨ Fused answer (${modelLabel(round.fused.model)})`, "", stripThinking(round.fused.content), "");
    });
  } else {
    for (const m of conv.messages) {
      const who = m.role === "user" ? { name: "You" } : agentDisplay(conv, m);
      lines.push(`## ${who.name}${who.meta ? ` (${who.meta})` : ""}`, "", applyChecks(stripThinking(m.display || m.content), m.checks), "");
    }
  }
  return lines.join("\n");
}
function download(filename, text, type) {
  const blob = new Blob([text], { type });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}
function exportCurrent() {
  const slug = current.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "chat";
  download(`glow-${slug}.md`, conversationMarkdown(current), "text/markdown");
}

/* ================= attachments ================= */
function addFiles(fileList) {
  for (const file of fileList) {
    if (file.size > 2_000_000) {
      showNotice(`${file.name} is too large (max 2 MB of text).`);
      continue;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result);
      if (/\u0000/.test(text.slice(0, 2000))) {
        showNotice(`${file.name} doesn't look like a text file.`);
        return;
      }
      pendingFiles.push({ name: file.name, text: text.slice(0, MAX_ATTACHMENT_CHARS) });
      renderPendingFiles();
    };
    reader.readAsText(file);
  }
}
function renderPendingFiles() {
  const box = $("pending-files");
  box.innerHTML = "";
  pendingFiles.forEach((file, i) => {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = "📄 " + file.name + " ";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "✕";
    remove.addEventListener("click", () => {
      pendingFiles.splice(i, 1);
      renderPendingFiles();
    });
    chip.appendChild(remove);
    box.appendChild(chip);
  });
  box.classList.toggle("hidden", !pendingFiles.length);
}

/* ================= settings ================= */
// China AI providers (DeepSeek, Qwen, Kimi, GLM): picking one fills the OpenAI-compatible address.
function fillChinaProviders() {
  const select = $("set-china-provider");
  if (!select || select.dataset.filled || !window.GlowLocale) return;
  select.dataset.filled = "1";
  for (const provider of window.GlowLocale.chinaProviders) {
    const option = document.createElement("option");
    option.value = provider.id;
    option.textContent = provider.name;
    select.appendChild(option);
  }
  select.addEventListener("change", () => {
    const provider = window.GlowLocale.chinaProviders.find((p) => p.id === select.value);
    $("china-provider-note").classList.toggle("hidden", !provider);
    if (!provider) return;
    $("set-custom-url").value = provider.url;
    $("set-custom-key").focus();
    window.open(provider.keys, "_blank", "noopener");
  });
}
function openSettings() {
  const s = state.settings;
  fillChinaProviders();
  const preset = window.GlowLocale && window.GlowLocale.chinaProviders.find((p) => p.url === s.customUrl);
  if ($("set-china-provider")) $("set-china-provider").value = preset ? preset.id : "";
  $("own-free-keys").hidden = !OWN_FREE_KEYS_SHOWN;
  $("own-ai-services").hidden = !OWN_AI_SERVICES_SHOWN;
  $("own-ai-setup").hidden = !OWN_AI_SETUP_SHOWN;
  $("set-openrouter").value = s.openrouterKey;
  $("set-gemini").value = s.geminiKey || "";
  $("set-groq").value = s.groqKey || "";
  $("set-mistral").value = s.mistralKey || "";
  $("set-paid").checked = s.showPaid;
  $("set-ollama").value = s.ollamaUrl;
  $("set-custom-url").value = s.customUrl;
  $("set-custom-key").value = s.customKey;
  $("set-theme").value = s.theme;
  $("set-sync").checked = s.cloudSync;
  $("set-instructions").value = s.customInstructions || "";
  $("set-followups").checked = s.followUps !== false;
  $("set-display-name").value = s.displayName || "";
  $("set-retention").value = String(s.retentionDays || 0);
  $("set-ai-service").value = mainService();
  $("set-lowpower").checked = lowPowerOn();
  renderServicePanel();
  $("data-summary").textContent = dataSummary();
  renderAccount();
  renderOfflinePanel();
  renderLibraryPanel();
  if (window.GlowOfflineAI && window.GlowOfflineAI.downloaded().length) {
    window.GlowOfflineAI.verify().then(() => renderOfflinePanel()).catch(() => {});
  }
  $("settings-modal").classList.add("open");
}
async function saveSettings() {
  Object.assign(state.settings, {
    openrouterKey: $("set-openrouter").value.trim(),
    geminiKey: $("set-gemini").value.trim(),
    groqKey: $("set-groq").value.trim(),
    mistralKey: $("set-mistral").value.trim(),
    showPaid: $("set-paid").checked,
    ollamaUrl: $("set-ollama").value.trim() || "http://localhost:11434",
    customUrl: $("set-custom-url").value.trim(),
    customKey: $("set-custom-key").value.trim(),
    cloudSync: $("set-sync").checked,
    customInstructions: $("set-instructions").value.trim().slice(0, 1500),
    followUps: $("set-followups").checked,
    displayName: $("set-display-name").value.trim().slice(0, 40),
    retentionDays: Number($("set-retention").value) || 0,
    aiService: AI_SERVICES[$("set-ai-service").value] ? $("set-ai-service").value : "auto",
  });
  setLowPower($("set-lowpower").checked);
  saveState();
  const removed = applyRetention();
  if (removed) toast(`Auto-delete removed ${removed} old chat${removed > 1 ? "s" : ""}`);
  renderAccount();
  $("settings-modal").classList.remove("open");
  await loadModels();
}
// Settings → AI service & power: what the chosen service does, the Pollinations wallet and Chrome's built-in AI.
async function renderServicePanel() {
  const select = $("set-ai-service");
  if (!select) return;
  const service = AI_SERVICES[select.value] ? select.value : "auto";
  $("ai-service-note").textContent = AI_SERVICES[service].note;
  const connected = pollinationsConnected();
  $("pollinations-status").textContent = connected ? "Connected: your Pollen pays for Pollinations models." : "Not connected.";
  $("pollinations-connect").classList.toggle("hidden", connected);
  $("pollinations-disconnect").classList.toggle("hidden", !connected);
  const chrome = await chromeAIStatus();
  $("chrome-ai-status").textContent = CHROME_AI_TEXT[chrome] || CHROME_AI_TEXT.unavailable;
  $("chrome-ai-get").classList.toggle("hidden", chrome !== "downloadable");
  if (connected) {
    const balance = await pollinationsBalance();
    if (balance !== null && pollinationsConnected()) $("pollinations-status").textContent = `Connected: ${balance.toFixed(2)} Pollen left.`;
  }
}
// Chrome downloads Gemini Nano once; it needs a click (user activation) to start.
async function downloadChromeAI() {
  const button = $("chrome-ai-get");
  button.disabled = true;
  try {
    const session = await window.LanguageModel.create({
      monitor(monitor) {
        monitor.addEventListener("downloadprogress", (event) => {
          $("chrome-ai-status").textContent = `Chrome is downloading its built-in AI… ${Math.round((event.loaded || 0) * 100)}%`;
        });
      },
    });
    if (typeof session.destroy === "function") session.destroy();
    toast("Chrome's built-in AI is ready: free, unlimited and private");
    await loadModels();
  } catch (error) {
    toast(error.message || "Chrome couldn't download its built-in AI.");
  }
  button.disabled = false;
  renderServicePanel();
}
function exportAll() {
  download(`glow-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ conversations: state.conversations, arenaStats: state.arenaStats, projects: state.projects, skills: state.skills }, null, 2), "application/json");
}
function importAll(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      const list = Array.isArray(data) ? data : data.conversations;
      if (!Array.isArray(list)) throw new Error("bad file");
      const known = new Set(state.conversations.map((c) => c.id));
      for (const conv of list) {
        if (conv && conv.id && conv.type && !known.has(conv.id)) state.conversations.push(conv);
      }
      if (!Array.isArray(data)) {
        state.projects = mergeById(state.projects, data.projects, state.deleted);
        state.skills = mergeById(state.skills, data.skills, state.deleted);
      }
      saveState();
      renderHistory();
    } catch {
      alert("That file isn't a Glow backup.");
    }
  };
  reader.readAsText(file);
}
async function clearAll() {
  const synced = cloudReady();
  const question = synced
    ? "Delete all chats, votes and keys from this browser AND the synced copy in your account?"
    : "Delete all chats, votes and keys from this browser?";
  if (!confirm(question)) return;
  clearTimeout(cloudTimer);
  if (synced) await window.puter.kv.del(CLOUD_PREFIX + "meta").catch(() => {});
  localStorage.removeItem(STORE_KEY);
  location.reload();
}

/* ================= theme ================= */
const systemLight = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : { matches: false };
function effectiveTheme() {
  const choice = state.settings.theme;
  if (choice === "light" || choice === "dark") return choice;
  return systemLight.matches ? "light" : "dark";
}
function applyTheme() {
  const theme = effectiveTheme();
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === "light" ? "#faf9f5" : "#262624";
  const next = theme === "dark" ? "light" : "dark";
  for (const id of ["theme-toggle", "welcome-theme"]) {
    $(id).textContent = theme === "dark" ? "☀" : "☾";
    $(id).title = `Switch to ${next} theme`;
  }
  $("theme-btn").textContent = theme === "dark" ? "☀ Light" : "☾ Dark";
  $("set-theme").value = state.settings.theme;
}
function setTheme(choice) {
  state.settings.theme = choice;
  saveState();
  applyTheme();
}
function toggleTheme() {
  setTheme(effectiveTheme() === "dark" ? "light" : "dark");
  toast(effectiveTheme() === "dark" ? "Dark theme on" : "Light theme on");
}


/* ================= Glow AI via Puter (sign-in) ================= */
function ensurePuter() {
  if (window.puter) return Promise.resolve(window.puter);
  if (TEST_MODE) return Promise.reject(new Error("Puter is disabled in sandboxed demos."));
  if (!puterPromise) {
    puterPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = PUTER_SDK_URL;
      script.async = true;
      script.onload = () => (window.puter ? resolve(window.puter) : reject(new Error("Puter did not start.")));
      script.onerror = () => {
        puterPromise = null;
        script.remove();
        reject(new Error("Couldn't reach Puter. Check your connection or ad-blocker, then try again."));
      };
      document.head.appendChild(script);
    });
  }
  return puterPromise;
}
function withTimeout(promise, ms, message) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(message)), ms))]);
}
function puterErrorText(error) {
  if (!error) return "Glow AI (Puter) error.";
  const inner = error.error && typeof error.error === "object" ? error.error : error;
  const message = String(inner.message || inner.msg || (typeof error.error === "string" ? error.error : "") || error.message || error.msg || "");
  const code = String(inner.code || error.code || "");
  const both = `${code} ${message}`;
  if (/insufficient|funds|quota|allowance|usage.?limit|credits|exceeded/i.test(both)) {
    return OWN_FREE_KEYS_SHOWN
      ? "Your free Puter AI allowance is used up for now. Glow Free keeps working without it; for premium models add your own OpenRouter key in Settings, or wait for the monthly reset."
      : "Your free Puter AI allowance is used up for now. The free AI that needs no sign-in keeps answering; premium models come back after the monthly reset.";
  }
  if (/auth|unauthori[sz]ed|401|token/i.test(both)) return "Your sign-in has expired. Sign in again from the sidebar.";
  if (/model.*(not|unavailable|unknown)|not.?found/i.test(both)) return "This Glow AI model isn't available right now. Pick another model.";
  return `Glow AI (Puter) error: ${(message || code || "unknown problem").slice(0, 200)}`;
}
function catalogueMeta(m) {
  const costs = (m && m.costs) || {};
  const out = Number(costs.completion_tokens ?? costs.output_tokens ?? costs.output ?? NaN);
  return { date: String((m && m.release_date) || ""), out: Number.isFinite(out) ? out : null };
}
async function puterModelOptions() {
  const sdk = window.puter;
  if (!puterCatalogue && sdk && sdk.ai && typeof sdk.ai.listModels === "function") {
    try {
      const list = await withTimeout(sdk.ai.listModels(), 5000, "catalogue timeout");
      puterCatalogueList = (Array.isArray(list) ? list : []).filter((m) => m && m.id
        && (!m.modalities || !m.modalities.output || m.modalities.output.includes("text"))
        && !CATALOGUE_SKIP.test(m.id));
      const ids = new Set();
      for (const m of Array.isArray(list) ? list : []) {
        if (m && m.id) ids.add(m.id);
        for (const alias of (m && m.aliases) || []) ids.add(alias);
      }
      if (ids.size) puterCatalogue = ids;
    } catch {
      // Catalogue unavailable: offer the curated list as-is.
    }
  }
  // Curated picks keep their friendly names; every other chat model in Puter's catalogue follows, so the
  // category lists and search cover all of them (no "show every model" switch needed).
  const byId = new Map();
  for (const m of puterCatalogueList || []) {
    byId.set(m.id, m);
    for (const alias of m.aliases || []) if (!byId.has(alias)) byId.set(alias, m);
  }
  const available = PUTER_MODELS.filter(([id]) => !puterCatalogue || puterCatalogue.has(id));
  const covered = new Set();
  const entries = (available.length ? available : PUTER_MODELS).map(([id, name]) => {
    const info = byId.get(id);
    if (info) covered.add(info);
    return { value: `puter::${id}`, label: name, short: name.replace(/\s*\(.*\)$/, ""), group: "Glow AI: free with your account", meta: catalogueMeta(info) };
  });
  for (const m of puterCatalogueList || []) {
    if (covered.has(m)) continue;
    const name = m.name || m.id;
    entries.push({
      value: `puter::${m.id}`,
      label: name,
      short: name.replace(/\s*\(.*\)$/, ""),
      group: `Glow AI · ${m.provider || "more models"}`,
      meta: catalogueMeta(m),
    });
  }
  for (const image of IMAGE_MODELS) {
    entries.push({ value: `puterimg::${image.id}`, label: image.name, short: image.name.replace(/\s*\(.*\)$/, ""), group: "Glow AI: images", meta: { date: "", out: image.premium ? PREMIUM_CENTS + 1 : image.light ? 0 : null } });
  }
  for (const video of VIDEO_MODELS) {
    entries.push({ value: `putervid::${video.id}`, label: video.name, short: video.name.replace(/\s*\(.*\)$/, ""), group: "Glow AI: video", meta: { date: "", out: video.premium || !video.light ? PREMIUM_CENTS + 1 : null } });
  }
  return entries;
}
async function streamPuter(model, system, messages, onText, signal, usage = null) {
  let sdk;
  try {
    sdk = await ensurePuter();
  } catch (error) {
    throw new Error(error.message);
  }
  if (!sdk.auth.isSignedIn()) {
    puterSignedIn = false;
    renderAccount();
    throw new Error("Sign in to use Glow AI models: click “Sign in” in the sidebar, or pick another model.");
  }
  const aborted = new Promise((_, reject) => {
    if (signal.aborted) reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  });
  aborted.catch(() => {});
  let response;
  try {
    response = await Promise.race([
      sdk.ai.chat([{ role: "system", content: system }, ...mergeRoles(messages)], puterChatOptions(model, signal)),
      aborted,
    ]);
  } catch (error) {
    if (error && error.name === "AbortError") throw error;
    throw new Error(puterErrorText(error));
  }
  if (!response || typeof response[Symbol.asyncIterator] !== "function") {
    const text = String((response && response.message && response.message.content) || response || "");
    if (usage && response && response.usage) applyProviderUsage(usage, response.usage);
    onText(text);
    return text;
  }
  const iterator = response[Symbol.asyncIterator]();
  let full = "";
  let thinking = false;
  try {
    while (true) {
      let step;
      try {
        step = await Promise.race([iterator.next(), aborted]);
      } catch (error) {
        if (error && error.name === "AbortError") throw error;
        throw new Error(puterErrorText(error));
      }
      if (step.done) break;
      const part = step.value || {};
      if (part.error) throw new Error(puterErrorText(part.error));
      const type = part.type || "text";
      if (type === "usage" || (part.usage && typeof part.text !== "string")) {
        if (usage) applyProviderUsage(usage, part.usage || part.usageDetails || part);
        continue;
      }
      const reasoning = typeof part.reasoning === "string" ? part.reasoning
        : type === "reasoning" && typeof part.text === "string" ? part.text : "";
      if (reasoning) {
        if (!thinking) {
          full += "<think>";
          thinking = true;
        }
        full += reasoning;
      } else if (type === "text" && typeof part.text === "string" && part.text) {
        if (thinking) {
          full += "</think>\n\n";
          thinking = false;
        }
        full += part.text;
      } else {
        continue;
      }
      onText(full);
    }
  } finally {
    if (signal.aborted && typeof iterator.return === "function") Promise.resolve(iterator.return()).catch(() => {});
  }
  if (thinking) full += "</think>";
  return full;
}

/* ================= account: sign in, guest, sign out ================= */
function renderAccount() {
  const s = state.settings;
  const box = $("account-box");
  box.classList.toggle("signed-in", puterSignedIn);
  let label;
  let action;
  let status;
  if (puterSignedIn) {
    label = s.accountTemp ? `⚠ ${s.displayName || "Temporary account"}` : s.displayName || s.accountName || "Signed in";
    action = "Sign out";
    status = s.accountTemp
      ? `Puter signed you in with a temporary account (“${s.accountName}”). Glow AI works, but a temporary account lives only in this browser and can be lost. Save it free on puter.com, or switch to your own Puter account.`
      : `Signed in as ${s.accountName || "your Puter account"}. Glow AI models are ready.`;
  } else if (s.account === "puter") {
    label = "Signed out";
    action = "Sign in";
    status = "You're signed out. Sign in again to use Glow AI models and sync.";
  } else {
    label = "👤 Guest";
    action = "Sign in";
    status = "You're using Glow as a guest: demo replies or your own keys below.";
  }
  $("account-label").textContent = label;
  $("account-label").title = puterSignedIn ? `Puter account: ${s.accountName || label}${s.accountTemp ? " (temporary: save it on puter.com)" : ""}` : label;
  $("account-save").classList.toggle("hidden", !(puterSignedIn && s.accountTemp));
  $("set-account-temp").classList.toggle("hidden", !(puterSignedIn && s.accountTemp));
  $("account-btn").textContent = action;
  $("set-account-status").textContent = status;
  $("set-account-btn").textContent = action;
  $("set-sync").disabled = !puterSignedIn;
  $("banner-signin").classList.toggle("hidden", TEST_MODE || puterSignedIn);
}
function setSigninError(message) {
  $("signin-error").textContent = message;
  $("signin-error").classList.toggle("hidden", !message);
}
function signinFailureText(error) {
  const code = error && (error.error || error.code);
  if (code === "auth_window_closed") return "The sign-in window was closed. Try again, or continue as guest.";
  if (code === "unsupported_origin") return "Sign-in needs Glow to be opened from its website, not a local file.";
  return `Sign-in didn't finish: ${(error && (error.message || error.msg)) || "please try again"}.`;
}
async function signIn() {
  setSigninError("");
  $("signin-btn").disabled = true;
  try {
    const sdk = window.puter || (await ensurePuter());
    // Called straight from the click so the Puter sign-in popup isn't blocked.
    if (!sdk.auth.isSignedIn()) await sdk.auth.signIn();
    const user = await Promise.resolve(sdk.auth.getUser()).catch(() => null);
    puterSignedIn = true;
    Object.assign(state.settings, { account: "puter", accountName: (user && user.username) || "Puter user", accountTemp: !!(user && user.is_temp), puterSession: true });
    saveState();
  } catch (error) {
    setSigninError(signinFailureText(error));
    if (!$("welcome-screen").classList.contains("hidden")) $("signin-btn").focus();
    else showNoticeSafe(signinFailureText(error));
    return false;
  } finally {
    $("signin-btn").disabled = false;
  }
  hideWelcome();
  renderAccount();
  toast(state.settings.accountTemp
    ? "Signed in with a temporary Puter account. Save it in Settings so it isn't lost."
    : `Signed in as ${state.settings.displayName || state.settings.accountName}`);
  await loadModels();
  if (current && current.type === "chat") fillSelect($("chat-model"), current.model);
  if (pendingModel && current && current.type === "chat") selectChatModel(pendingModel);
  pendingModel = null;
  await pullCloud();
  refreshAllowance(true);
  maybeStartOnboarding();
  return true;
}
function continueAsGuest() {
  Object.assign(state.settings, { account: "guest", accountName: "", accountTemp: false, puterSession: undefined });
  saveState();
  hideWelcome();
  renderAccount();
  maybeStartOnboarding();
}
async function switchPuterAccount() {
  $("settings-modal").classList.remove("open");
  await signOut();
  toast("Signed out. Sign in again and choose Log in or Create account in Puter's window.");
}
async function signOut() {
  clearTimeout(cloudTimer);
  if (cloudReady()) await pushCloud().catch(() => {});
  try {
    if (window.puter) await Promise.resolve(window.puter.auth.signOut());
  } catch (error) {
    console.warn("Puter sign-out failed", error);
  }
  puterSignedIn = false;
  puterAllowance = null;
  Object.assign(state.settings, { account: "guest", accountName: "", accountTemp: false, puterSession: undefined });
  saveState();
  renderAccount();
  renderUsage();
  await loadModels();
  if (current && current.type === "chat") fillSelect($("chat-model"), current.model);
  showWelcome();
}
function onAccountButton() {
  closeSidebar();
  $("settings-modal").classList.remove("open");
  if (puterSignedIn) signOut();
  else showWelcome();
}
// Share the real Puter session state with the other Glow apps (their avatars read it).
function recordPuterSession(live) {
  if (state.settings.account !== "puter" || state.settings.puterSession === live) return;
  state.settings.puterSession = live;
  saveState();
  if (window.GlowApps && window.GlowApps.refreshProfiles) window.GlowApps.refreshProfiles();
}
async function restorePuterSession() {
  try {
    const sdk = await withTimeout(ensurePuter(), 10000, "Puter is taking too long to load.");
    puterSignedIn = !!sdk.auth.isSignedIn();
    recordPuterSession(puterSignedIn);
    if (puterSignedIn) {
      const user = await Promise.resolve(sdk.auth.getUser()).catch(() => null);
      if (user && user.username) {
        state.settings.accountName = user.username;
        state.settings.accountTemp = !!user.is_temp;
      }
      refreshAllowance(true);
    }
  } catch (error) {
    puterSignedIn = false;
    console.warn(error);
  }
  renderAccount();
  return puterSignedIn;
}
function showNoticeSafe(message) {
  if (current && !(current.type !== "chat" && !current.started)) showNotice(message);
  else alert(message);
}

/* ================= cloud sync (Puter key-value storage) ================= */
function cloudReady() {
  return puterSignedIn && state.settings.cloudSync && !!(window.puter && window.puter.kv);
}
function scheduleCloudPush() {
  if (!cloudReady()) return;
  clearTimeout(cloudTimer);
  cloudTimer = setTimeout(() => pushCloud().catch((error) => console.warn("Sync failed", error)), CLOUD_PUSH_DELAY_MS);
}
function cloudBody(conversations) {
  return JSON.stringify({ v: 2, conversations, arenaStats: state.arenaStats, deleted: state.deleted, projects: state.projects, skills: state.skills });
}
async function pushCloud() {
  if (!cloudReady() || cloudBusy) return false;
  let conversations = state.conversations.slice().sort((a, b) => (b.updated || 0) - (a.updated || 0));
  let body = cloudBody(conversations);
  while (Math.ceil(body.length / CLOUD_CHUNK_CHARS) > CLOUD_MAX_PARTS && conversations.length > 1) {
    conversations = conversations.slice(0, Math.floor(conversations.length * 0.8));
    body = cloudBody(conversations);
  }
  if (body === lastCloudPayload) return true;
  cloudBusy = true;
  try {
    const parts = [];
    for (let i = 0; i < body.length; i += CLOUD_CHUNK_CHARS) parts.push(body.slice(i, i + CLOUD_CHUNK_CHARS));
    for (let i = 0; i < parts.length; i++) await window.puter.kv.set(`${CLOUD_PREFIX}${i}`, parts[i]);
    await window.puter.kv.set(`${CLOUD_PREFIX}meta`, JSON.stringify({ parts: parts.length, updated: Date.now(), kept: conversations.length, total: state.conversations.length }));
    lastCloudPayload = body;
    $("status").textContent = conversations.length < state.conversations.length
      ? `Synced your ${conversations.length} most recent chats (account storage limit)`
      : "Chats synced to your account";
    return true;
  } finally {
    cloudBusy = false;
  }
}
async function pullCloud() {
  if (!cloudReady()) return false;
  try {
    const metaText = await window.puter.kv.get(`${CLOUD_PREFIX}meta`);
    if (metaText) {
      const meta = typeof metaText === "string" ? JSON.parse(metaText) : metaText;
      const parts = [];
      for (let i = 0; i < meta.parts; i++) parts.push(await window.puter.kv.get(`${CLOUD_PREFIX}${i}`));
      if (parts.every((p) => typeof p === "string")) mergeCloud(JSON.parse(parts.join("")));
    }
    await pushCloud();
    return true;
  } catch (error) {
    console.warn("Could not sync", error);
    $("status").textContent = "Couldn't sync chats right now; they're safe in this browser.";
    return false;
  }
}
function mergeCloud(data) {
  const deleted = { ...(data.deleted || {}), ...state.deleted };
  const byId = new Map();
  for (const conv of [...state.conversations, ...(data.conversations || [])]) {
    if (!conv || !conv.id || !conv.type || deleted[conv.id]) continue;
    const existing = byId.get(conv.id);
    if (!existing || (conv.updated || 0) > (existing.updated || 0)) byId.set(conv.id, conv);
  }
  const busy = councilRunning || $("send-btn").disabled;
  if (current && busy && byId.has(current.id)) byId.set(current.id, current); // never swap a conversation mid-reply
  state.conversations = [...byId.values()].sort((a, b) => (b.updated || 0) - (a.updated || 0));
  state.projects = mergeById(state.projects, data.projects, deleted);
  state.skills = mergeById(state.skills, data.skills, deleted);
  state.deleted = Object.fromEntries(Object.entries(deleted).sort((a, b) => b[1] - a[1]).slice(0, 500));
  for (const [model, stats] of Object.entries(data.arenaStats || {})) {
    const mine = state.arenaStats[model];
    if (!mine || (stats.games || 0) > (mine.games || 0)) state.arenaStats[model] = stats;
  }
  localStorage.setItem(STORE_KEY, JSON.stringify(state));
  if (current) {
    const fresh = state.conversations.find((c) => c.id === current.id);
    if (fresh && fresh !== current && !busy) openConversation(fresh);
  }
  renderHistory();
}

/* ================= 📁 projects (folders) and 🧩 skills ================= */
// A project is a folder of chats with its own instructions and skills; every chat inside follows them.
// A skill is a reusable instruction pack. Skills turned on in a project apply to its chats;
// skills marked "everywhere" apply to every chat. Both sync with your account like chats do.
const BUILTIN_SKILLS = [
  { id: "sk-cite", icon: "🔗", name: "Cite sources", prompt: "When you state facts, say where they come from, and say plainly when you are unsure. Never invent links, numbers or quotes." },
  { id: "sk-indo", icon: "🇮🇩", name: "Bahasa Indonesia", prompt: "Always answer in natural, friendly Bahasa Indonesia unless the user asks for another language." },
  { id: "sk-short", icon: "✂", name: "Short answers", prompt: "Keep answers short: lead with the answer, at most 5 bullet points, no filler or repetition." },
  { id: "sk-steps", icon: "🪜", name: "Step by step", prompt: "Explain in numbered steps a beginner can follow, with one concrete example." },
  { id: "sk-social", icon: "📣", name: "Social media copy", prompt: "Write ready-to-post social media copy: a strong hook in the first line, short lines, 3–5 relevant hashtags and a clear call to action." },
  { id: "sk-code", icon: "🧪", name: "Code with tests", prompt: "When you write code, make it complete and runnable, add a small test or usage example, and point out edge cases." },
  { id: "sk-sell", icon: "🛒", name: "Product listing", prompt: "Write marketplace product listings (Tokopedia/Shopee style): a searchable title, key benefits as bullets, specifications, and an honest description without invented claims." },
];
const PROJECT_ICONS = ["📁", "💼", "📚", "🎨", "🎬", "🛒", "💻", "🧪", "✈", "🏠", "💡", "⭐"];
const MAX_SKILL_CHARS = 2000;
const MAX_PROJECT_CHARS = 4000;

function projectById(id) {
  return state.projects.find((p) => p.id === id) || null;
}
function sortedProjects() {
  return state.projects.slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
}
function allSkills() {
  const custom = state.skills.filter((s) => !s.builtin);
  const overrides = new Map(state.skills.filter((s) => s.builtin).map((s) => [s.id, s]));
  return [...BUILTIN_SKILLS.map((s) => ({ ...s, builtin: true, always: !!(overrides.get(s.id) || {}).always })), ...custom];
}
function skillById(id) {
  return allSkills().find((s) => s.id === id) || null;
}
function activeSkills(conv) {
  const project = conv && conv.projectId ? projectById(conv.projectId) : null;
  const ids = new Set(project ? project.skills || [] : []);
  return allSkills().filter((s) => s.always || ids.has(s.id));
}
function projectContext(conv) {
  if (!conv || conv.type !== "chat") return "";
  const parts = [];
  const project = conv.projectId ? projectById(conv.projectId) : null;
  if (project && (project.instructions || "").trim()) {
    parts.push(`Project "${project.name}" (follow these project instructions):\n${project.instructions.trim().slice(0, MAX_PROJECT_CHARS)}`);
  }
  for (const skill of activeSkills(conv)) {
    parts.push(`Skill "${skill.name}":\n${String(skill.prompt || "").trim().slice(0, MAX_SKILL_CHARS)}`);
  }
  return parts.length ? `\n\n${parts.join("\n\n")}` : "";
}
function mergeById(mine, theirs, deleted) {
  const byId = new Map();
  for (const item of [...(mine || []), ...(Array.isArray(theirs) ? theirs : [])]) {
    if (!item || !item.id || (deleted && deleted[item.id])) continue;
    const existing = byId.get(item.id);
    if (!existing || (item.updated || 0) > (existing.updated || 0)) byId.set(item.id, item);
  }
  return [...byId.values()];
}
function projectHeader(project, count, isCollapsed) {
  const row = document.createElement("div");
  row.className = "project-row" + (current && current.projectId === project.id ? " active" : "");
  row.dataset.projectId = project.id;
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "project-name";
  toggle.title = isCollapsed ? "Show chats" : "Hide chats";
  toggle.textContent = `${isCollapsed ? "▸" : "▾"} ${project.icon || "📁"} ${project.name}`;
  const badge = document.createElement("span");
  badge.className = "project-count";
  badge.textContent = String(count);
  toggle.appendChild(badge);
  toggle.addEventListener("click", () => {
    const collapsed = state.settings.collapsedProjects || (state.settings.collapsedProjects = {});
    if (collapsed[project.id]) delete collapsed[project.id];
    else collapsed[project.id] = true;
    saveState();
    renderHistory();
  });
  const add = document.createElement("button");
  add.type = "button";
  add.className = "del project-add";
  add.title = `New chat in ${project.name}`;
  add.textContent = "＋";
  add.addEventListener("click", () => {
    stopAll();
    newChat(null, false, project.id);
    closeSidebar();
  });
  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "del project-edit";
  edit.title = "Project instructions and skills";
  edit.textContent = "⚙";
  edit.addEventListener("click", () => openProjectEditor(project.id));
  row.append(toggle, add, edit);
  return row;
}
function closeMoveMenu() {
  const menu = byId("move-menu");
  if (menu) menu.remove();
}
function openMoveMenu(conv, anchor) {
  closeMoveMenu();
  const menu = document.createElement("div");
  menu.id = "move-menu";
  menu.className = "move-menu";
  menu.setAttribute("role", "menu");
  const options = [{ id: "", label: "No project" }, ...sortedProjects().map((p) => ({ id: p.id, label: `${p.icon || "📁"} ${p.name}` })), { id: "__new", label: "＋ New project…" }];
  for (const option of options) {
    const item = document.createElement("button");
    item.type = "button";
    item.setAttribute("role", "menuitem");
    item.textContent = (option.id === (conv.projectId || "") ? "✓ " : "") + option.label;
    item.addEventListener("click", () => {
      closeMoveMenu();
      if (option.id === "__new") {
        const project = createProject();
        if (project) moveToProject(conv, project.id);
        return;
      }
      moveToProject(conv, option.id);
    });
    menu.appendChild(item);
  }
  document.body.appendChild(menu);
  const rect = anchor.getBoundingClientRect();
  menu.style.left = `${Math.min(rect.left, window.innerWidth - menu.offsetWidth - 8)}px`;
  menu.style.top = `${Math.min(rect.bottom + 4, window.innerHeight - menu.offsetHeight - 8)}px`;
  setTimeout(() => document.addEventListener("click", closeMoveMenu, { once: true }), 0);
}
function moveToProject(conv, projectId) {
  if (projectId) conv.projectId = projectId;
  else delete conv.projectId;
  conv.updated = Date.now();
  if (conv.temporary) {
    renderHistory();
    return;
  }
  saveState();
  renderHistory();
  const project = projectById(projectId);
  toast(project ? `Moved to ${project.name}` : "Moved out of the project");
}
function createProject(name = null) {
  const chosen = name === null ? prompt("Name your project (a folder for related chats)", "") : name;
  if (chosen === null || !String(chosen).trim()) return null;
  const project = {
    id: "pj-" + newId(),
    name: String(chosen).trim().slice(0, 60),
    icon: "📁",
    instructions: "",
    skills: [],
    updated: Date.now(),
  };
  state.projects.push(project);
  saveState();
  renderHistory();
  return project;
}
function deleteProject(id) {
  const project = projectById(id);
  if (!project) return;
  for (const conv of state.conversations) {
    if (conv.projectId === id) {
      delete conv.projectId;
      conv.updated = Date.now();
    }
  }
  state.projects = state.projects.filter((p) => p.id !== id);
  state.deleted[id] = Date.now();
  saveState();
  renderHistory();
  toast(`Deleted ${project.name}; its chats are kept`);
}
function openProjectEditor(projectId = "") {
  const modal = byId("project-modal") || buildProjectModal();
  modal.dataset.projectId = projectId;
  renderProjectEditor();
  modal.classList.add("open");
}
function closeProjectEditor() {
  const modal = byId("project-modal");
  if (modal) modal.classList.remove("open");
}
function buildProjectModal() {
  const modal = document.createElement("div");
  modal.className = "modal-bg";
  modal.id = "project-modal";
  modal.innerHTML = '<div class="modal" role="dialog" aria-labelledby="project-title" style="position:relative"><div id="project-body"></div></div>';
  modal.addEventListener("click", onProjectModalClick);
  modal.addEventListener("change", onProjectModalChange);
  document.body.appendChild(modal);
  return modal;
}
function renderProjectEditor() {
  const modal = byId("project-modal");
  const project = projectById(modal.dataset.projectId);
  const skills = allSkills();
  const skillRows = (checkedIds, mode) => skills.map((s) => `
    <label class="skill-row">
      <input type="checkbox" data-skill-${mode}="${escapeHtml(s.id)}"${checkedIds.has(s.id) ? " checked" : ""}>
      <span class="skill-name">${escapeHtml(s.icon || "🧩")} ${escapeHtml(s.name)}</span>
      <span class="skill-prompt">${escapeHtml(String(s.prompt || "").slice(0, 110))}</span>
      ${s.builtin ? "" : `<button class="link-btn" type="button" data-skill-delete="${escapeHtml(s.id)}">Delete</button>`}
    </label>`).join("");
  const projectPart = project ? `
    <h3 id="project-title">${escapeHtml(project.icon || "📁")} ${escapeHtml(project.name)}</h3>
    <p class="note">Every chat in this project follows these instructions and skills.</p>
    <h4>Name and icon</h4>
    <div class="row"><input type="text" id="project-name" maxlength="60" value="${escapeHtml(project.name)}">
      <select id="project-icon">${PROJECT_ICONS.map((i) => `<option${i === project.icon ? " selected" : ""}>${i}</option>`).join("")}</select></div>
    <h4>Project instructions</h4>
    <textarea id="project-instructions" rows="5" maxlength="${MAX_PROJECT_CHARS}" placeholder="What is this project about? Background, goals, tone, facts Glow should remember…" style="width:100%">${escapeHtml(project.instructions || "")}</textarea>
    <h4>Skills for this project</h4>
    <div class="skill-list">${skillRows(new Set(project.skills || []), "project")}</div>
    <div class="row" style="margin-top:14px">
      <button class="secondary small danger" type="button" data-project-delete>Delete project</button>
      <span class="spacer"></span>
      <button class="secondary" type="button" data-project-close>Cancel</button>
      <button class="primary" type="button" data-project-save>Save</button>
    </div>` : `
    <h3 id="project-title">🧩 Skills</h3>
    <p class="note">Skills are reusable instructions. Tick <b>Everywhere</b> to use a skill in every chat, or turn skills on per project (⚙ next to a project).</p>
    <div class="skill-list">${skillRows(new Set(skills.filter((s) => s.always).map((s) => s.id)), "always")}</div>
    <div class="row" style="margin-top:14px"><span class="spacer"></span><button class="primary" type="button" data-project-close>Done</button></div>`;
  byId("project-body").innerHTML = `${projectPart}
    <h4>＋ New skill</h4>
    <div class="row"><input type="text" id="skill-new-name" maxlength="40" placeholder="Skill name, e.g. Brand voice"></div>
    <textarea id="skill-new-prompt" rows="3" maxlength="${MAX_SKILL_CHARS}" placeholder="Instructions Glow should follow when this skill is on" style="width:100%;margin-top:6px"></textarea>
    <div class="row"><span class="spacer"></span><button class="secondary small" type="button" data-skill-add>Add skill</button></div>`;
}
function onProjectModalClick(event) {
  const target = event.target;
  const modal = byId("project-modal");
  if (target === modal || target.closest("[data-project-close]")) {
    closeProjectEditor();
    return;
  }
  const project = projectById(modal.dataset.projectId);
  if (target.closest("[data-project-save]") && project) {
    project.name = (byId("project-name").value || project.name).trim().slice(0, 60) || project.name;
    project.icon = byId("project-icon").value || "📁";
    project.instructions = byId("project-instructions").value.slice(0, MAX_PROJECT_CHARS);
    project.skills = [...modal.querySelectorAll("[data-skill-project]:checked")].map((box) => box.dataset.skillProject);
    project.updated = Date.now();
    saveState();
    renderHistory();
    closeProjectEditor();
    toast(`Saved ${project.name}`);
    return;
  }
  if (target.closest("[data-project-delete]") && project) {
    if (confirm(`Delete the project "${project.name}"? Its chats are kept and move to Chats.`)) {
      deleteProject(project.id);
      closeProjectEditor();
    }
    return;
  }
  if (target.closest("[data-skill-add]")) {
    const name = byId("skill-new-name").value.trim().slice(0, 40);
    const text = byId("skill-new-prompt").value.trim().slice(0, MAX_SKILL_CHARS);
    if (!name || !text) {
      toast("Give the skill a name and instructions");
      return;
    }
    const skill = { id: "sk-" + newId(), icon: "🧩", name, prompt: text, updated: Date.now() };
    state.skills.push(skill);
    if (project) {
      project.skills = [...new Set([...(project.skills || []), skill.id])];
      project.updated = Date.now();
    }
    saveState();
    renderProjectEditor();
    toast(`Added skill: ${name}`);
    return;
  }
  const remove = target.closest("[data-skill-delete]");
  if (remove) {
    event.preventDefault();
    const id = remove.dataset.skillDelete;
    state.skills = state.skills.filter((s) => s.id !== id);
    state.deleted[id] = Date.now();
    for (const p of state.projects) p.skills = (p.skills || []).filter((s) => s !== id);
    saveState();
    renderProjectEditor();
  }
}
function onProjectModalChange(event) {
  const box = event.target.closest("[data-skill-always]");
  if (!box) return;
  const id = box.dataset.skillAlways;
  const builtin = BUILTIN_SKILLS.some((s) => s.id === id);
  let record = state.skills.find((s) => s.id === id);
  if (!record && builtin) {
    record = { id, builtin: true };
    state.skills.push(record);
  }
  if (!record) return;
  record.always = box.checked;
  record.updated = Date.now();
  saveState();
  toast(box.checked ? "Skill on in every chat" : "Skill off in every chat");
}

/* ================= welcome screen ================= */
function showWelcome() {
  endTour(false);
  setSigninError("");
  $("welcome-screen").classList.remove("hidden");
  ensurePuter().catch(() => {}); // preload so the sign-in popup opens instantly on click
  $("signin-btn").focus();
}
function hideWelcome() {
  $("welcome-screen").classList.add("hidden");
}

/* ================= guided tour ================= */
const TOUR_STEPS = [
  { title: "Welcome to GlowChat ✨", text: "A quick tour of the main controls. Use Next or the → key, Back or ←, and Esc to skip." },
  { target: "#model-picker-btn", title: "Pick a model", text: "Models are sorted by what you want to do (⭐ Best, ⚡ Quick, 💻 Code, 🔎 Research, ✍ Writing, 🎨 Images) and ranked best first. Search finds any model; 🔒 ones unlock with a free sign-in." },
  { target: "#composer", title: "Ask anything", text: "Type here and press Enter to send. Shift+Enter adds a new line; 📎 or paste attaches files, ✨ improves your prompt and 🎤 lets you speak." },
  { target: "#composer-tools", title: "Personas & tokens", text: "Switch how Glow answers (🗺 Planner, 🎓 Tutor, 💻 Coder…) or pick ＋ New persona to make one that fits you. ◔ on the right shows the tokens you've used and your Glow AI allowance." },
  { target: "#new-council-btn", sidebar: true, title: "Council ⚖", text: "2–3 agents with different roles debate until they agree, then a Judge writes the final answer." },
  { target: "#new-arena-btn", sidebar: true, title: "Arena ⚔", text: "Ask several models the same question side by side, vote for the best and build your own leaderboard." },
  { target: "#crewroom-link", sidebar: true, title: "GlowRoom 🏢", text: "Hand bigger jobs to GlowRoom, the Glow app where an AI crew searches the web and runs code. What you type becomes their mission (or press 🏢 Ask GlowRoom under a reply), and their result comes back here as a chat." },
  { target: "#glow-apps-btn", sidebar: true, title: "Glow apps", text: "GlowChat is part of Glow. Use this button to jump to Glow home or GlowRoom; one Glow account works in every app." },
  { target: "#search", sidebar: true, title: "Your chats", text: "Every chat is saved and searchable here. When you're signed in they sync to your account too." },
  { target: "#share-btn", title: "Share", text: "Copy a link that opens a copy of this chat for anyone, with no account and no server in between." },
  { target: "#export-btn", title: "Export", text: "Download the current conversation as a Markdown file." },
  { target: "#theme-toggle", title: "Light or dark", text: "Switch the theme any time. Glow follows your device until you pick one." },
  { target: "#account-box", sidebar: true, title: "Your account", text: "See who's signed in, sign in to get free Glow AI, or sign out." },
  { target: "#settings-btn", sidebar: true, title: "Settings & models", text: OWN_AI_SETUP_SHOWN ? "Add your own OpenRouter, Ollama or OpenAI-compatible keys, change the theme and back up your data." : "Choose your AI service, change the theme and back up your data." },
  { target: "#help-btn", title: "That's it!", text: "Press ? any time to replay this tour. Now go turn a spark into something real." },
];
const tour = { active: false, index: 0, steps: [] };
function tourTarget(step) {
  if (!step.target) return null;
  const element = document.querySelector(step.target);
  if (!element || element.classList.contains("hidden")) return null;
  return element;
}
function isMobileLayout() {
  return window.matchMedia ? window.matchMedia("(max-width: 760px)").matches : window.innerWidth <= 760;
}
function startTour() {
  closeSidebar();
  $("settings-modal").classList.remove("open");
  hideWelcome();
  tour.steps = TOUR_STEPS.filter((step) => {
    if (!step.target) return true;
    const element = tourTarget(step);
    if (!element) return false;
    if (step.sidebar && isMobileLayout()) return true; // shown by opening the sidebar
    return element.getClientRects().length > 0 && getComputedStyle(element).display !== "none";
  });
  tour.active = true;
  tour.index = 0;
  $("tour").classList.remove("hidden");
  renderTourStep();
}
function maybeStartTour() {
  if (!state.settings.tourDone) startTour();
}
function endTour(markDone = true) {
  if (!tour.active) return;
  tour.active = false;
  $("tour").classList.add("hidden");
  closeSidebar();
  if (markDone) {
    state.settings.tourDone = true;
    saveState();
  }
}
function moveTour(delta) {
  if (!tour.active) return;
  const next = tour.index + delta;
  if (next >= tour.steps.length) {
    endTour();
    return;
  }
  tour.index = Math.max(0, next);
  renderTourStep();
}
function renderTourStep() {
  const step = tour.steps[tour.index];
  $("tour-step").textContent = `Step ${tour.index + 1} of ${tour.steps.length}`;
  $("tour-title").textContent = step.title;
  $("tour-text").textContent = step.text;
  $("tour-back").disabled = tour.index === 0;
  $("tour-next").textContent = tour.index === tour.steps.length - 1 ? "Finish" : "Next";
  const needsSidebar = !!step.sidebar && isMobileLayout();
  document.body.classList.toggle("sidebar-open", needsSidebar);
  positionTour();
  if (needsSidebar) setTimeout(positionTour, 230); // after the sidebar slides in
  $("tour-next").focus();
}
function positionTour() {
  if (!tour.active) return;
  const step = tour.steps[tour.index];
  const spot = $("tour-spot");
  const card = $("tour-card");
  const target = tourTarget(step);
  const viewW = window.innerWidth;
  const viewH = window.innerHeight;
  const cardW = Math.min(340, viewW - 24);
  const cardH = card.offsetHeight || 170;
  if (!target) {
    spot.classList.add("centered");
    Object.assign(spot.style, { left: `${viewW / 2}px`, top: `${viewH / 2}px`, width: "0px", height: "0px" });
    card.style.left = `${Math.max(12, (viewW - cardW) / 2)}px`;
    card.style.top = `${Math.max(12, (viewH - cardH) / 2)}px`;
    return;
  }
  spot.classList.remove("centered");
  const rect = target.getBoundingClientRect();
  const pad = 6;
  const gap = 14;
  Object.assign(spot.style, {
    left: `${rect.left - pad}px`,
    top: `${rect.top - pad}px`,
    width: `${rect.width + pad * 2}px`,
    height: `${rect.height + pad * 2}px`,
  });
  let left;
  let top;
  const fitsBeside = rect.right + pad + gap + cardW <= viewW - 12;
  if (step.sidebar && !isMobileLayout() && fitsBeside) {
    left = rect.right + pad + gap; // sidebar controls: card to the right
    top = rect.top + rect.height / 2 - cardH / 2;
  } else {
    left = rect.left + rect.width / 2 - cardW / 2;
    top = rect.bottom + pad + gap;
    if (top + cardH > viewH - 12) top = rect.top - pad - gap - cardH;
  }
  card.style.left = `${Math.min(viewW - cardW - 12, Math.max(12, left))}px`;
  card.style.top = `${Math.min(viewH - cardH - 12, Math.max(12, top))}px`;
}


/* ================= model picker (searchable, favorites, badges, locked upgrades) ================= */
let pendingModel = null;
let pickerActive = -1;
function modelBadges(option) {
  const value = option.value.toLowerCase();
  const badges = [];
  const out = option.meta ? option.meta.out : null;
  if (value.startsWith("demo::")) badges.push("Offline");
  if (value.startsWith("local::") || value.startsWith("chrome::")) badges.push("Offline", "Local");
  if (value.startsWith("pollen::")) badges.push("Pollen");
  if (value.startsWith("free::") || /:free$/.test(value)) badges.push("Free");
  if (value.startsWith("ollama::")) badges.push("Local");
  if (value.startsWith("puterimg::")) badges.push("Image");
  else if (value.startsWith("putervid::")) badges.push("Video");
  else if (value.startsWith("puter::")) badges.push("Glow AI");
  if (out !== null && out !== undefined && out > PREMIUM_CENTS) badges.push("Premium");
  else if ((out !== null && out !== undefined && out <= LIGHT_CENTS) || /nano|mini|flash|lite|fast|haiku|luna|\b[1-9]b\b/.test(value)) badges.push("Light");
  if (/gpt-oss|deepseek-r1|reason|think|qwq|\bo[34]\b|-pro\b|opus|astra/.test(value)) badges.push("Reasoning");
  return badges.slice(0, 3);
}
let regionHiddenPreviews = 0;
function pickerEntries() {
  const entries = models.map((m) => ({ ...m, locked: false }));
  regionHiddenPreviews = 0;
  if (!puterSignedIn && serviceAllows("puter") && !entries.some((e) => e.value.startsWith("puter::"))) {
    for (const [id, name] of PUTER_MODELS) {
      if (!regionAllowed(`puter::${id}`)) {
        regionHiddenPreviews += 1;
        continue;
      }
      entries.push({ value: `puter::${id}`, label: name, short: name.replace(/\s*\(.*\)$/, ""), group: "🔒 Free with sign-in", locked: true });
    }
    for (const image of IMAGE_MODELS) {
      if (!regionAllowed(`puterimg::${image.id}`)) {
        regionHiddenPreviews += 1;
        continue;
      }
      entries.push({ value: `puterimg::${image.id}`, label: image.name, short: image.name, group: "🔒 Free with sign-in", locked: true });
    }
    for (const video of VIDEO_MODELS) {
      entries.push({ value: `putervid::${video.id}`, label: video.name, short: video.name, group: "🔒 Free with sign-in", locked: true });
    }
  }
  return entries;
}
// Ranked lists are cached per model list, because the ranking runs on every menu render and default pick.
let rankCache = { source: null, signedIn: null, lists: {} };
function versionNumbers(id) {
  return (id.match(/\d+/g) || []).map(Number).filter((n) => n < 1000); // ignore date suffixes
}
function newerFirst(a, b) {
  const da = (a.meta && a.meta.date) || "";
  const db = (b.meta && b.meta.date) || "";
  if (da && db && da !== db) return da > db ? -1 : 1;
  const va = versionNumbers(splitModel(a.value).model);
  const vb = versionNumbers(splitModel(b.value).model);
  for (let i = 0; i < Math.max(va.length, vb.length); i++) {
    const diff = (vb[i] ?? -1) - (va[i] ?? -1);
    if (diff) return diff;
  }
  return 0;
}
function rankedCategory(key) {
  if (rankCache.source !== models || rankCache.signedIn !== puterSignedIn) rankCache = { source: models, signedIn: puterSignedIn, lists: {} };
  if (rankCache.lists[key]) return rankCache.lists[key];
  const entries = pickerEntries();
  let ranked;
  if (key === "free") {
    const order = (value) => (value.startsWith("free::") ? 0 : value.startsWith("local::") ? 0.5 : value.startsWith("ollama::") ? 1 : value.startsWith("openrouter::") ? 2 : value.startsWith("custom::") ? 3 : 4);
    ranked = entries.filter((e) => !e.value.startsWith("puter")).sort((a, b) => order(a.value) - order(b.value));
  } else if (key === "media") {
    ranked = entries.filter((e) => e.value.startsWith("puterimg::"));
  } else if (key === "video") {
    ranked = entries.filter((e) => e.value.startsWith("putervid::"));
  } else {
    // Native models of the main service: Glow AI (Puter), or your Pollinations wallet when it is the main
    // service or Puter isn't signed in (aggregator duplicates such as "openrouter:…" stay searchable).
    const usePollen = entries.some((e) => e.value.startsWith("pollen::"))
      && (mainService() === "pollinations" || !entries.some((e) => e.value.startsWith("puter::") && !e.locked));
    const native = usePollen
      ? entries.filter((e) => e.value.startsWith("pollen::") && !splitModel(e.value).model.includes(":"))
      : entries.filter((e) => e.value.startsWith("puter::") && !/[:/]/.test(splitModel(e.value).model));
    const familyId = (value) => splitModel(value).model.split("/").pop();
    // Prefer the plain id over a dated snapshot of the same model (deepseek-v4-pro over deepseek-v4-pro-0813).
    const nativeIds = new Set(native.map((e) => familyId(e.value)));
    const pool = native.filter((e) => {
      const id = familyId(e.value);
      const base = id.replace(/-(\d{4}-\d{2}-\d{2}|\d{4,8})$/, "");
      return base === id || !nativeIds.has(base);
    });
    ranked = [];
    const used = new Set();
    for (const family of CATEGORY_FAMILIES[key] || []) {
      const best = pool.filter((e) => !used.has(e.value) && family.test(familyId(e.value))).sort(newerFirst)[0];
      if (best) {
        ranked.push(best);
        used.add(best.value);
      }
      if (ranked.length >= 10) break;
    }
    // Your own keys still show up where they fit best.
    if (key === "quick") ranked.push(...entries.filter((e) => e.value.startsWith("free::")));
    if (key === "code") ranked.push(...entries.filter((e) => /coder|codestral|devstral/i.test(e.value) && !e.value.startsWith("puter")).slice(0, 3));
  }
  rankCache.lists[key] = ranked;
  return ranked;
}
function currentPickerCategory() {
  const saved = state.settings.modelCategory;
  if (MODEL_CATEGORIES.some((c) => c.key === saved)) return saved;
  const premium = (puterSignedIn && serviceAllows("puter")) || (pollinationsConnected() && serviceAllows("pollen"));
  return premium ? "best" : "free";
}
function updatePickerLabel() {
  const value = $("chat-model").value;
  $("model-picker-label").textContent = value ? modelLabel(value) : "Choose a model";
}
function openModelMenu() {
  $("model-menu").classList.remove("hidden");
  $("model-picker-btn").setAttribute("aria-expanded", "true");
  $("model-search").value = "";
  renderModelMenu();
  $("model-search").focus();
}
function closeModelMenu() {
  $("model-menu").classList.add("hidden");
  $("model-picker-btn").setAttribute("aria-expanded", "false");
}
function modelMenuOpen() {
  return !$("model-menu").classList.contains("hidden");
}
function modelRow(entry, selected, favorites, rank = 0) {
  const row = document.createElement("div");
  row.className = "model-row" + (entry.value === selected && !entry.locked ? " selected" : "") + (entry.locked ? " locked" : "");
  row.setAttribute("role", "option");
  row.setAttribute("aria-selected", String(entry.value === selected && !entry.locked));
  row.dataset.value = entry.value;
  row.dataset.locked = entry.locked ? "1" : "";
  if (rank) {
    const place = document.createElement("span");
    place.className = "model-rank";
    place.textContent = String(rank);
    row.appendChild(place);
  }
  const name = document.createElement("span");
  name.className = "model-name";
  name.textContent = (entry.locked ? "🔒 " : "") + entry.label;
  const badges = document.createElement("span");
  badges.className = "model-badges";
  for (const badge of modelBadges(entry)) {
    const tag = document.createElement("span");
    tag.className = `badge badge-${badge.toLowerCase().replace(/\s+/g, "-")}`;
    tag.textContent = badge;
    if (badge === "Premium") tag.title = "Uses more of your free Glow AI allowance per message";
    if (badge === "Light") tag.title = "Fast and light on your allowance";
    badges.appendChild(tag);
  }
  const caution = window.GlowLocale ? window.GlowLocale.modelPolicy(entry.value).caution : "";
  if (caution) {
    const tag = document.createElement("span");
    tag.className = "badge badge-caution";
    tag.textContent = "⚠";
    tag.title = caution;
    tag.setAttribute("aria-label", caution);
    badges.appendChild(tag);
  }
  row.append(name, badges);
  if (!entry.locked) {
    const star = document.createElement("button");
    star.type = "button";
    star.className = "model-star" + (favorites.has(entry.value) ? " on" : "");
    star.textContent = favorites.has(entry.value) ? "★" : "☆";
    star.title = favorites.has(entry.value) ? "Remove from favorites" : "Add to favorites";
    star.dataset.star = entry.value;
    row.appendChild(star);
  }
  return row;
}
function groupHead(text) {
  const head = document.createElement("div");
  head.className = "model-group";
  head.textContent = text;
  return head;
}
function renderModelMenu() {
  const query = $("model-search").value.trim().toLowerCase();
  const selected = $("chat-model").value;
  const favorites = new Set(state.settings.favoriteModels || []);
  const category = currentPickerCategory();
  const tabs = $("model-tabs");
  tabs.innerHTML = "";
  for (const item of MODEL_CATEGORIES) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "model-tab" + (item.key === category && !query ? " on" : "");
    tab.dataset.category = item.key;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", String(item.key === category && !query));
    tab.title = item.hint;
    tab.textContent = `${item.icon} ${item.label}`;
    tabs.appendChild(tab);
  }
  const list = $("model-list");
  list.innerHTML = "";
  const all = pickerEntries();
  const favoriteEntries = all.filter((e) => favorites.has(e.value) && !e.locked);
  let shown = 0;
  if (query) {
    // Search covers every model, grouped by provider.
    const matches = all.filter((e) => `${e.label} ${e.value} ${e.group}`.toLowerCase().includes(query));
    const groups = new Map();
    for (const entry of matches) {
      if (!groups.has(entry.group)) groups.set(entry.group, []);
      groups.get(entry.group).push(entry);
    }
    for (const [group, items] of groups) {
      if (shown >= 300) break;
      list.appendChild(groupHead(group));
      for (const entry of items) {
        if (shown >= 300) break;
        shown += 1;
        list.appendChild(modelRow(entry, selected, favorites));
      }
    }
    if (!matches.length) {
      const empty = document.createElement("div");
      empty.className = "model-empty";
      empty.textContent = `No models match “${query}”.`;
      list.appendChild(empty);
    } else if (shown >= 300) {
      const more = document.createElement("div");
      more.className = "model-empty";
      more.textContent = "Showing the first 300. Keep typing to narrow it down.";
      list.appendChild(more);
    }
  } else {
    if (favoriteEntries.length) {
      list.appendChild(groupHead("★ Favorites"));
      for (const entry of favoriteEntries) list.appendChild(modelRow(entry, selected, favorites));
    }
    const info = MODEL_CATEGORIES.find((c) => c.key === category);
    list.appendChild(groupHead(`${info.icon} ${info.label}: ranked best first`));
    const hint = document.createElement("div");
    hint.className = "model-hint";
    hint.textContent = info.hint;
    list.appendChild(hint);
    const ranked = rankedCategory(category);
    ranked.forEach((entry, index) => list.appendChild(modelRow(entry, selected, favorites, index + 1)));
    if (!ranked.length) {
      const empty = document.createElement("div");
      empty.className = "model-empty";
      empty.textContent = category === "free"
        ? (OWN_FREE_KEYS_SHOWN ? "Add your own OpenRouter key or Ollama in Settings to see more here." : OWN_AI_SERVICES_SHOWN ? "Add Ollama or another AI service in Settings to see more here." : "Sign in (free) to unlock these models.")
        : "Sign in (free) to unlock these models.";
      list.appendChild(empty);
    }
    const regionHidden = regionHiddenModels + regionHiddenPreviews;
    if (regionHidden && window.GlowLocale) {
      const now = window.GlowLocale.get();
      const hidden = document.createElement("button");
      hidden.type = "button";
      hidden.className = "model-empty model-region-note";
      hidden.textContent = window.GlowLocale.t("models.hidden", { count: regionHidden, region: window.GlowLocale.regionName(now.region) });
      hidden.addEventListener("click", () => window.GlowLocale.openPicker());
      list.appendChild(hidden);
    }
    const total = all.filter((e) => !e.locked).length;
    if (total > ranked.length + favoriteEntries.length) {
      const more = document.createElement("div");
      more.className = "model-empty";
      more.textContent = `${total.toLocaleString()} models available: type a name to search them all.`;
      list.appendChild(more);
    }
  }
  pickerActive = -1;
  const foot = $("model-menu-foot");
  foot.innerHTML = "";
  if (!puterSignedIn && !TEST_MODE) {
    const unlock = document.createElement("button");
    unlock.type = "button";
    unlock.className = "link-btn unlock";
    unlock.dataset.menuAction = "signin";
    unlock.textContent = "🔓 Sign in free to unlock GPT, Claude, Gemini, images…";
    foot.appendChild(unlock);
  }
  if (!OWN_AI_SETUP_SHOWN) return; // "Use my own keys" is hidden for now
  const keys = document.createElement("button");
  keys.type = "button";
  keys.className = "link-btn";
  keys.dataset.menuAction = "keys";
  keys.textContent = "🔑 Use my own keys";
  foot.appendChild(keys);
}
function onModelTabClick(event) {
  const tab = event.target.closest("[data-category]");
  if (!tab) return;
  event.stopPropagation(); // the tab is re-rendered, so the outside-click check must not see it
  state.settings.modelCategory = tab.dataset.category;
  saveState();
  $("model-search").value = "";
  renderModelMenu();
  $("model-search").focus();
}
function selectChatModel(value, announce = true) {
  if (!models.some((m) => m.value === value)) return false;
  $("chat-model").value = value;
  $("chat-model").dispatchEvent(new Event("change"));
  updatePickerLabel();
  closeModelMenu();
  if (announce) {
    toast(value.startsWith("puterimg::") ? `Image mode: describe a picture and ${modelLabel(value)} draws it`
      : value.startsWith("putervid::") ? `Video mode: describe a ${VIDEO_SECONDS}-second clip for ${modelLabel(value)}`
      : `Model: ${modelLabel(value)}`);
  }
  return true;
}
function toggleFavorite(value) {
  const favorites = new Set(state.settings.favoriteModels || []);
  if (favorites.has(value)) favorites.delete(value);
  else favorites.add(value);
  state.settings.favoriteModels = [...favorites];
  saveState();
  renderModelMenu();
}
function onModelListClick(event) {
  const star = event.target.closest("[data-star]");
  if (star) {
    event.stopPropagation();
    toggleFavorite(star.dataset.star);
    return;
  }
  const row = event.target.closest(".model-row");
  if (!row) return;
  if (row.dataset.locked) {
    pendingModel = row.dataset.value;
    closeModelMenu();
    toast(`Sign in (free) to use ${row.querySelector(".model-name").textContent.replace(/^🔒 /, "")}`);
    showWelcome();
    return;
  }
  selectChatModel(row.dataset.value);
}
async function onModelFootClick(event) {
  const action = event.target.dataset.menuAction;
  if (action === "signin") {
    closeModelMenu();
    showWelcome();
  } else if (action === "keys") {
    closeModelMenu();
    openSettings();
  }
}
function onModelSearchKey(event) {
  const rows = [...$("model-list").querySelectorAll(".model-row")];
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    if (!rows.length) return;
    pickerActive = (pickerActive + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
    rows.forEach((row, i) => row.classList.toggle("active", i === pickerActive));
    rows[pickerActive].scrollIntoView({ block: "nearest" });
  } else if (event.key === "Enter") {
    event.preventDefault();
    const row = rows[pickerActive >= 0 ? pickerActive : 0];
    if (row) row.click();
  }
}

/* ================= personas (built-in + your own), character count ================= */
function fillPersonaSelect() {
  const select = $("persona-select");
  select.innerHTML = "";
  const custom = state.settings.customPersonas || [];
  const addOption = (parent, value, text) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    parent.appendChild(option);
  };
  if (custom.length) {
    const yours = document.createElement("optgroup");
    yours.label = "Yours";
    for (const persona of custom) addOption(yours, persona.id, `${persona.icon} ${persona.name}`);
    select.appendChild(yours);
  }
  const builtIn = document.createElement("optgroup");
  builtIn.label = "Built-in";
  for (const [key, persona] of Object.entries(PERSONAS)) addOption(builtIn, key, `${persona.icon} ${persona.name}`);
  select.appendChild(builtIn);
  const more = document.createElement("optgroup");
  more.label = "Make it yours";
  addOption(more, "__new", "＋ New persona…");
  if (custom.length) addOption(more, "__manage", "✎ Edit my personas…");
  select.appendChild(more);
}
function setPersona(key, announce = true) {
  if (!current || current.type !== "chat") return;
  if (key === "__new" || key === "__manage") {
    $("persona-select").value = personaFor(current.persona) ? current.persona : "default";
    openPersonaStudio({ mode: key === "__new" ? "quiz" : "list" });
    return;
  }
  const persona = personaFor(key);
  if (!persona) return;
  current.persona = key;
  $("persona-select").value = key;
  if (current.messages.length) persist(current);
  if (announce) toast(`Persona: ${persona.icon} ${persona.name}`);
}
function syncComposerTools() {
  const isChat = current && current.type === "chat";
  $("persona-select").classList.toggle("hidden", !isChat);
  document.querySelector(".persona-label").classList.toggle("hidden", !isChat);
  if (isChat) $("persona-select").value = personaFor(current.persona) ? current.persona : "default";
  updateCharCount();
  renderUsage();
}

/* ================= persona studio: make a Glow that fits you ================= */
const SENSITIVE_TEXT = /\b\d[\d -]{10,}\d\b|password|passwd|kata ?sandi|\bpin\b|\bnik\b|\bktp\b|credit card|kartu kredit|cvv|\biban\b/i;
const studio = { open: false, mode: "quiz", step: 0, answers: [], draft: null, editingId: null, onboarding: false };
function blankDraft(aiType = "allrounder") {
  const type = AI_TYPES[aiType] || AI_TYPES.allrounder;
  return { name: "My Glow", icon: type.icon, aiType, tone: "warm", length: "balanced", language: "auto", callMe: state.settings.displayName || "", about: "", extra: "", prompt: "", promptEdited: false };
}
function buildPersonaPrompt(draft) {
  const type = AI_TYPES[draft.aiType] || AI_TYPES.allrounder;
  const language = PERSONA_LANGUAGES[draft.language]
    ? PERSONA_LANGUAGES[draft.language][1]
    : `Reply in ${String(draft.language).slice(0, 40)} unless the user asks otherwise.`;
  const parts = [
    `You are ${draft.name || "Glow"}, a personal AI assistant in Glow.`,
    type.prompt,
    (PERSONA_TONES[draft.tone] || PERSONA_TONES.warm)[1],
    (PERSONA_LENGTHS[draft.length] || PERSONA_LENGTHS.balanced)[1],
    language,
  ];
  if (draft.callMe) parts.push(`Call the user ${draft.callMe.slice(0, 40)} now and then, naturally.`);
  if (draft.about) parts.push(`What they chose to tell you about themselves (use it to tailor examples; don't repeat it back unprompted): ${draft.about.slice(0, 400)}`);
  if (draft.extra) parts.push(`Their extra wishes: ${draft.extra.slice(0, 400)}`);
  parts.push("Be accurate, say when you're unsure, and format answers with Markdown.");
  return parts.join(" ");
}
function quizResult(answers) {
  const score = {};
  for (const type of answers) score[type] = (score[type] || 0) + 1;
  let best = "allrounder";
  for (const type of Object.keys(AI_TYPES)) if ((score[type] || 0) > (score[best] || 0)) best = type;
  return best;
}
function openPersonaStudio({ mode = "quiz", editId = null, onboarding = false } = {}) {
  closeSidebar();
  $("settings-modal").classList.remove("open");
  Object.assign(studio, { open: true, mode, step: 0, answers: [], draft: null, editingId: null, onboarding });
  if (editId) {
    const persona = (state.settings.customPersonas || []).find((p) => p.id === editId);
    if (persona) {
      studio.mode = "form";
      studio.editingId = persona.id;
      studio.draft = { ...blankDraft(), ...persona.profile, name: persona.name, icon: persona.icon, prompt: persona.prompt };
    }
  }
  if (studio.mode === "form" && !studio.draft) studio.draft = blankDraft();
  $("persona-modal").classList.add("open");
  renderStudio();
}
function closePersonaStudio(finished = false) {
  $("persona-modal").classList.remove("open");
  const wasOnboarding = studio.onboarding;
  studio.open = false;
  if (wasOnboarding) {
    state.settings.personaOnboarded = true;
    saveState();
    if (!finished) toast("No problem. Make your persona any time with 🎭 in the sidebar.");
    maybeStartTour();
  }
}
function studioOptions(name, options, selected) {
  return Object.entries(options).map(([value, [label]]) =>
    `<label class="chip-option${value === selected ? " on" : ""}"><input type="radio" name="${name}" value="${value}"${value === selected ? " checked" : ""}> ${escapeHtml(label)}</label>`).join("");
}
function renderStudio() {
  const body = $("persona-body");
  const title = $("persona-title");
  if (studio.mode === "list") {
    title.textContent = "🎭 Your personas";
    const custom = state.settings.customPersonas || [];
    const rows = custom.map((p) => `
      <div class="persona-row">
        <span class="persona-row-name">${escapeHtml(p.icon)} ${escapeHtml(p.name)}${state.settings.defaultPersona === p.id ? ' <span class="badge">Default</span>' : ""}</span>
        <button class="link-btn" type="button" data-studio="use" data-id="${escapeHtml(p.id)}">Use</button>
        <button class="link-btn" type="button" data-studio="default" data-id="${escapeHtml(p.id)}">Make default</button>
        <button class="link-btn" type="button" data-studio="edit" data-id="${escapeHtml(p.id)}">Edit</button>
        <button class="link-btn danger" type="button" data-studio="delete" data-id="${escapeHtml(p.id)}">Delete</button>
      </div>`).join("");
    body.innerHTML = `
      <p class="note">Personas you make are private: they live in this browser (and your own account if sync is on) and are never shared in chat links.</p>
      ${rows || '<p class="note">You have no personas yet.</p>'}
      <div class="row studio-actions">
        <button class="secondary" type="button" data-studio="blank">Start from scratch</button>
        <span class="spacer"></span>
        <button class="primary" type="button" data-studio="quiz">＋ New persona (60-second quiz)</button>
      </div>`;
    return;
  }
  if (studio.mode === "quiz") {
    const item = PERSONA_QUIZ[studio.step];
    title.textContent = studio.onboarding ? "✨ First, let's make Glow fit you" : "🎭 Make a persona";
    body.innerHTML = `
      ${studio.step === 0 ? `<p class="note">Five quick situations (from the Orbis AI Type test) so your Glow answers the way <b>you</b> like. It's based only on what you choose here, never on your chats.</p>` : ""}
      <div class="quiz-progress"><span style="width:${(studio.step / PERSONA_QUIZ.length) * 100}%"></span></div>
      <p class="quiz-step">Situation ${studio.step + 1} of ${PERSONA_QUIZ.length}</p>
      <h4 class="quiz-q">${escapeHtml(item.q)}</h4>
      <div class="quiz-answers">${item.a.map(([type, text]) => `<button class="quiz-answer" type="button" data-studio="answer" data-type="${type}">${escapeHtml(text)}</button>`).join("")}</div>
      <div class="row studio-actions">
        ${studio.step > 0 ? '<button class="link-btn" type="button" data-studio="back">← Back</button>' : ""}
        <span class="spacer"></span>
        <button class="link-btn" type="button" data-studio="${studio.onboarding ? "skip" : "blank"}">${studio.onboarding ? "Skip for now" : "Skip the quiz"}</button>
      </div>`;
    return;
  }
  if (studio.mode === "result") {
    const key = quizResult(studio.answers);
    const type = AI_TYPES[key];
    title.textContent = "Your AI type";
    body.innerHTML = `
      <div class="type-card" style="--type:${type.color}">
        <div class="type-icon">${type.icon}</div>
        <div><h3>${escapeHtml(type.name)}</h3><p class="note">${escapeHtml(type.nickname)} · ${escapeHtml(type.oneliner)}</p></div>
      </div>
      <p><b>Strengths:</b> ${type.strengths.map(escapeHtml).join(" · ")}</p>
      <p><b>Watch-out:</b> ${escapeHtml(type.watchout)}</p>
      <p><b>So your Glow will</b> ${escapeHtml(type.help)}.</p>
      <div class="row studio-actions">
        <button class="link-btn" type="button" data-studio="retake">Retake</button>
        <span class="spacer"></span>
        <button class="primary" type="button" data-studio="tostyle">Next: how Glow talks to you →</button>
      </div>`;
    return;
  }
  // form
  const d = studio.draft;
  const customLanguage = !PERSONA_LANGUAGES[d.language];
  const preview = d.promptEdited && d.prompt ? d.prompt : buildPersonaPrompt(d);
  title.textContent = studio.editingId ? "✎ Edit persona" : "🎨 How should Glow talk to you?";
  body.innerHTML = `
    <div class="studio-grid">
      <label class="field"><span>Name</span><input id="ps-name" maxlength="30" value="${escapeHtml(d.name)}"></label>
      <label class="field small"><span>Icon</span><input id="ps-icon" maxlength="4" value="${escapeHtml(d.icon)}"></label>
    </div>
    <div class="field"><span>Your AI type</span><select id="ps-type">${Object.entries(AI_TYPES).map(([key, t]) => `<option value="${key}"${key === d.aiType ? " selected" : ""}>${t.icon} ${escapeHtml(t.name)}: ${escapeHtml(t.oneliner)}</option>`).join("")}</select></div>
    <div class="field"><span>Tone</span><div class="chip-row">${studioOptions("ps-tone", PERSONA_TONES, d.tone)}</div></div>
    <div class="field"><span>Answer length</span><div class="chip-row">${studioOptions("ps-length", PERSONA_LENGTHS, d.length)}</div></div>
    <div class="studio-grid">
      <label class="field"><span>Language</span><select id="ps-language">${Object.entries(PERSONA_LANGUAGES).map(([key, [label]]) => `<option value="${key}"${key === d.language ? " selected" : ""}>${label}</option>`).join("")}<option value="__other"${customLanguage ? " selected" : ""}>Other…</option></select></label>
      <label class="field${customLanguage ? "" : " hidden"}" id="ps-language-other-wrap"><span>Which language?</span><input id="ps-language-other" maxlength="40" value="${customLanguage ? escapeHtml(d.language) : ""}"></label>
      <label class="field"><span>What should Glow call you? (optional)</span><input id="ps-callme" maxlength="40" value="${escapeHtml(d.callMe)}"></label>
    </div>
    <label class="field"><span>About you (optional): work, interests, what you're learning</span><textarea id="ps-about" rows="2" maxlength="400" placeholder="e.g. Mechanical engineer in Batam, learning Python. I like real examples.">${escapeHtml(d.about)}</textarea></label>
    <label class="field"><span>Anything else? (optional)</span><input id="ps-extra" maxlength="400" value="${escapeHtml(d.extra)}" placeholder="e.g. Use metric units. Give me a summary first."></label>
    <p class="note warn hidden" id="ps-warning">🔒 That looks like private data (a long number, a password or an ID). Please leave it out: a persona never needs it.</p>
    <details class="field"><summary>Advanced: see or edit the exact instructions</summary><textarea id="ps-prompt" rows="5">${escapeHtml(preview)}</textarea><p class="note">Editing this switches off automatic updates from the choices above.</p></details>
    <div class="row studio-actions">
      ${studio.editingId ? "" : '<button class="link-btn" type="button" data-studio="retake">← Retake quiz</button>'}
      <span class="spacer"></span>
      ${studio.onboarding ? '<button class="link-btn" type="button" data-studio="skip">Skip</button>' : '<button class="secondary" type="button" data-studio="cancel">Cancel</button>'}
      <button class="primary" type="button" data-studio="save" id="ps-save">${studio.editingId ? "Save changes" : "Save & use my persona"}</button>
    </div>`;
}
function readStudioForm() {
  const d = studio.draft;
  const value = (id) => ($(id) ? $(id).value.trim() : "");
  const checked = (name) => (document.querySelector(`#persona-body input[name="${name}"]:checked`) || {}).value;
  d.name = value("ps-name") || "My Glow";
  d.icon = value("ps-icon") || (AI_TYPES[d.aiType] || AI_TYPES.allrounder).icon;
  d.aiType = value("ps-type") || d.aiType;
  d.tone = checked("ps-tone") || d.tone;
  d.length = checked("ps-length") || d.length;
  const language = value("ps-language");
  d.language = language === "__other" ? value("ps-language-other") || "auto" : language || "auto";
  d.callMe = value("ps-callme");
  d.about = value("ps-about");
  d.extra = value("ps-extra");
  const promptBox = byId("ps-prompt");
  if (promptBox && promptBox.value.trim() && promptBox.value.trim() !== buildPersonaPrompt(d) && d.promptEdited) d.prompt = promptBox.value.trim();
  return d;
}
function savePersonaFromStudio() {
  const d = readStudioForm();
  if (SENSITIVE_TEXT.test(`${d.about} ${d.extra} ${d.callMe}`)) {
    byId("ps-warning").classList.remove("hidden");
    return false;
  }
  const prompt = d.promptEdited && d.prompt ? d.prompt.slice(0, 3000) : buildPersonaPrompt(d);
  const profile = { aiType: d.aiType, tone: d.tone, length: d.length, language: d.language, callMe: d.callMe, about: d.about, extra: d.extra, promptEdited: !!d.promptEdited };
  const list = state.settings.customPersonas || (state.settings.customPersonas = []);
  let persona = studio.editingId ? list.find((p) => p.id === studio.editingId) : null;
  if (persona) {
    Object.assign(persona, { name: d.name, icon: d.icon, prompt, profile, updated: Date.now() });
  } else {
    persona = { id: `p-${newId()}`, name: d.name, icon: d.icon, prompt, profile, created: Date.now() };
    list.push(persona);
    state.settings.defaultPersona = persona.id; // a persona you just made becomes your default
  }
  if (d.callMe && !state.settings.displayName) state.settings.displayName = d.callMe;
  saveState();
  fillPersonaSelect();
  if (current && current.type === "chat") setPersona(persona.id, false);
  renderAccount();
  toast(`${persona.icon} ${persona.name} is ready. New chats use it.`);
  closePersonaStudio(true);
  return persona;
}
function onStudioClick(event) {
  const button = event.target.closest("[data-studio]");
  if (!button) return;
  const action = button.dataset.studio;
  const id = button.dataset.id;
  const list = state.settings.customPersonas || [];
  if (action === "answer") {
    studio.answers[studio.step] = button.dataset.type;
    studio.step += 1;
    if (studio.step >= PERSONA_QUIZ.length) studio.mode = "result";
  } else if (action === "back") {
    studio.step = Math.max(0, studio.step - 1);
  } else if (action === "retake" || action === "quiz") {
    Object.assign(studio, { mode: "quiz", step: 0, answers: [] });
  } else if (action === "tostyle") {
    const keep = studio.draft;
    studio.draft = { ...blankDraft(quizResult(studio.answers)), ...(keep ? { name: keep.name, callMe: keep.callMe, about: keep.about } : {}) };
    studio.mode = "form";
  } else if (action === "blank") {
    studio.draft = blankDraft();
    studio.mode = "form";
  } else if (action === "skip" || action === "cancel") {
    closePersonaStudio(false);
    return;
  } else if (action === "save") {
    savePersonaFromStudio();
    return;
  } else if (action === "use" || action === "default") {
    if (action === "default") {
      state.settings.defaultPersona = id;
      saveState();
      toast("New chats will use this persona");
    }
    if (current && current.type === "chat") setPersona(id, action === "use");
    if (action === "use") {
      closePersonaStudio(true);
      return;
    }
  } else if (action === "edit") {
    openPersonaStudio({ editId: id });
    return;
  } else if (action === "delete") {
    const persona = list.find((p) => p.id === id);
    if (!persona || !confirm(`Delete the persona “${persona.name}”?`)) return;
    state.settings.customPersonas = list.filter((p) => p.id !== id);
    if (state.settings.defaultPersona === id) state.settings.defaultPersona = "default";
    for (const conv of state.conversations) if (conv.persona === id) conv.persona = "default";
    if (current && current.persona === id) current.persona = "default";
    saveState();
    fillPersonaSelect();
    syncComposerTools();
  }
  renderStudio();
}
function onStudioInput(event) {
  if (!studio.draft || studio.mode !== "form") return;
  if (event.target.id === "ps-prompt") {
    studio.draft.promptEdited = true;
    studio.draft.prompt = event.target.value;
    return;
  }
  if (event.target.id === "ps-language") byId("ps-language-other-wrap").classList.toggle("hidden", event.target.value !== "__other");
  if (event.target.name === "ps-tone" || event.target.name === "ps-length") {
    for (const label of document.querySelectorAll(`#persona-body input[name="${event.target.name}"]`)) label.parentElement.classList.toggle("on", label.checked);
  }
  const d = readStudioForm();
  byId("ps-warning").classList.toggle("hidden", !SENSITIVE_TEXT.test(`${d.about} ${d.extra} ${d.callMe}`));
  if (!d.promptEdited && byId("ps-prompt")) byId("ps-prompt").value = buildPersonaPrompt(d);
}
function maybeStartOnboarding() {
  // New people are asked to shape their Glow first; returning people and demos go straight on.
  if (TEST_MODE || state.settings.personaOnboarded || (state.settings.customPersonas || []).length) {
    maybeStartTour();
    return;
  }
  openPersonaStudio({ mode: "quiz", onboarding: true });
}
function onPersonaButton() {
  const hasOwn = (state.settings.customPersonas || []).length > 0;
  openPersonaStudio({ mode: hasOwn ? "list" : "quiz" });
}

/* ================= token usage ================= */
function estimateTokens(text) {
  return Math.ceil(String(text || "").length / 4); // about 4 characters per token for English and Indonesian
}
function applyProviderUsage(usage, raw) {
  if (!raw || typeof raw !== "object") return;
  let input = null;
  let output = null;
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const kind = String((item && (item.type || item.name || item.usageType)) || "").toLowerCase();
      const amount = Number(item && (item.amount ?? item.tokens ?? item.value));
      if (!Number.isFinite(amount)) continue;
      if (/prompt|input/.test(kind)) input = (input || 0) + amount;
      else if (/completion|output/.test(kind)) output = (output || 0) + amount;
    }
  } else {
    input = raw.input_tokens ?? raw.prompt_tokens ?? raw.inputTokens ?? raw.promptTokens ?? null;
    output = raw.output_tokens ?? raw.completion_tokens ?? raw.outputTokens ?? raw.completionTokens ?? null;
    // Puter's usage line lists cached input apart from the rest: `cached_tokens` for OpenAI-style
    // models, `cache_read_input_tokens` / `ephemeral_*_input_tokens` for Claude. Anthropic's own API
    // does the same with `cache_creation_input_tokens`. They still count as tokens you sent.
    const cachedKeys = ["cached_tokens", "cache_read_input_tokens", "cache_creation_input_tokens",
      "ephemeral_5m_input_tokens", "ephemeral_1h_input_tokens", "cacheReadTokens", "cacheWriteTokens"];
    let cached = 0;
    for (const key of cachedKeys) {
      if (Number.isFinite(Number(raw[key]))) cached += Number(raw[key]);
    }
    if (cached && input !== null) input = Number(input) + cached;
  }
  if (input !== null && Number.isFinite(Number(input))) {
    usage.in = Number(input);
    usage.exact = true;
  }
  if (output !== null && Number.isFinite(Number(output))) {
    usage.out = Number(output);
    usage.exactOut = true;
  }
}
function dayKey(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function recordUsage(usage, reply, conv, modelValue = "") {
  if (!usage.exactOut) usage.out = estimateTokens(reply);
  if (!usage.in && !usage.out && !usage.images) return;
  const days = state.usage.days || (state.usage.days = {});
  const key = dayKey();
  const day = days[key] || (days[key] = { in: 0, out: 0, replies: 0, images: 0 });
  day.in += usage.in;
  day.out += usage.out;
  day.replies += 1;
  day.images += usage.images || 0;
  const keys = Object.keys(days).sort();
  while (keys.length > 90) delete days[keys.shift()];
  if (conv) {
    conv.usage = conv.usage || { in: 0, out: 0 };
    conv.usage.in += usage.in;
    conv.usage.out += usage.out;
    if (!usage.exact) conv.usage.estimated = true;
  } else {
    saveState();
  }
  renderUsage();
  if (modelValue.startsWith("puter")) refreshAllowance();
}
function formatTokens(n) {
  const value = Math.max(0, Math.round(n || 0));
  if (value < 1000) return String(value);
  if (value < 1e6) return `${(value / 1000).toFixed(value < 10000 ? 1 : 0)}k`;
  return `${(value / 1e6).toFixed(1)}M`;
}
function usageTotals() {
  const days = state.usage.days || {};
  const todayKey = dayKey();
  const today = days[todayKey] || { in: 0, out: 0, replies: 0, images: 0 };
  let week = 0;
  let month = 0;
  const weekAgo = dayKey(new Date(Date.now() - 6 * 86400000));
  for (const [key, day] of Object.entries(days)) {
    if (key >= weekAgo) week += day.in + day.out;
    if (key.slice(0, 7) === todayKey.slice(0, 7)) month += day.in + day.out;
  }
  return { today, week, month };
}
function allowancePercent() {
  if (!puterAllowance || !puterAllowance.total) return null;
  return Math.max(0, Math.min(100, Math.round((puterAllowance.remaining / puterAllowance.total) * 100)));
}
let allowanceCheckedAt = 0;
async function refreshAllowance(force = false) {
  const sdk = window.puter;
  if (!puterSignedIn || !sdk || !sdk.auth || typeof sdk.auth.getMonthlyUsage !== "function") return;
  if (!force && Date.now() - allowanceCheckedAt < 60000) return;
  allowanceCheckedAt = Date.now();
  try {
    const data = await withTimeout(Promise.resolve(sdk.auth.getMonthlyUsage()), 8000, "usage timeout");
    const info = (data && (data.allowanceInfo || data.allowance_info)) || data || {};
    const total = Number(info.monthUsageAllowance ?? info.month_usage_allowance ?? info.allowance);
    const remaining = Number(info.remaining);
    if (Number.isFinite(total) && total > 0 && Number.isFinite(remaining)) puterAllowance = { total, remaining: Math.max(0, remaining) };
  } catch (error) {
    console.warn("Couldn't read the Glow AI allowance", error);
  }
  renderUsage();
}
function renderUsage() {
  if (!$("usage-btn")) return;
  const totals = usageTotals();
  const todayTotal = totals.today.in + totals.today.out;
  const chatTotal = current && current.usage ? current.usage.in + current.usage.out : 0;
  const percent = allowancePercent();
  const parts = [];
  if (current && current.type !== "arena" || chatTotal) parts.push(`${formatTokens(chatTotal)} this chat`);
  parts.push(`${formatTokens(todayTotal)} today`);
  if (percent !== null) parts.push(`${percent}% left`);
  $("usage-btn").textContent = `◔ ${parts.join(" · ")}`;
  $("usage-btn").classList.toggle("low", percent !== null && percent < 15);
  $("side-usage-text").textContent = `Today ${formatTokens(todayTotal)} tokens${percent !== null ? ` · ${percent}% allowance left` : ""}`;
  $("side-usage-bar").style.width = `${percent === null ? 0 : percent}%`;
  $("side-usage-meter").classList.toggle("hidden", percent === null);
  if (!$("usage-pop").classList.contains("hidden")) renderUsagePop();
}
function renderUsagePop() {
  const totals = usageTotals();
  const usage = (current && current.usage) || { in: 0, out: 0 };
  const percent = allowancePercent();
  const approx = usage.estimated || !usage.in ? "≈ " : "";
  $("usage-pop-body").innerHTML = `
    <div class="usage-line"><span>This chat</span><b>${approx}${formatTokens(usage.in)} in · ${formatTokens(usage.out)} out</b></div>
    <div class="usage-line"><span>Today</span><b>${formatTokens(totals.today.in + totals.today.out)} tokens · ${totals.today.replies} replies${totals.today.images ? ` · ${totals.today.images} image${totals.today.images > 1 ? "s" : ""}` : ""}</b></div>
    <div class="usage-line"><span>Last 7 days</span><b>${formatTokens(totals.week)}</b></div>
    <div class="usage-line"><span>This month</span><b>${formatTokens(totals.month)}</b></div>
    ${percent !== null
      ? `<div class="usage-line"><span>Glow AI allowance</span><b>${percent}% left this month</b></div><div class="usage-bar"><span style="width:${percent}%"></span></div>`
      : `<p class="note">${puterSignedIn ? "Your monthly Glow AI allowance appears here after your first Glow AI reply." : "Sign in to see your free monthly Glow AI allowance."}</p>`}
    ${lowPowerOn() ? `<p class="note">🔋 Low power is on: replies are capped at about ${LOW_POWER_MAX_TOKENS} tokens and only the latest ~1,500 tokens of the chat are sent.</p>` : ""}
    <p class="note">≈ means estimated (about 4 characters per token); exact numbers are used when the AI provider reports them. To save allowance, Glow sends only the latest ~6,000 tokens of a long chat, and ⚡ Quick models often cost 10× less than ⭐ premium ones.</p>
    <div class="row"><button class="link-btn" type="button" id="usage-reset">Reset these counters</button></div>`;
  byId("usage-reset").addEventListener("click", () => {
    if (!confirm("Reset your token counters? Chats are not affected.")) return;
    state.usage = { days: {} };
    for (const conv of state.conversations) delete conv.usage;
    if (current) delete current.usage;
    saveState();
    renderUsage();
  });
}
function toggleUsagePop(force) {
  const pop = $("usage-pop");
  const open = force === undefined ? pop.classList.contains("hidden") : force;
  pop.classList.toggle("hidden", !open);
  if (open) {
    renderUsagePop();
    refreshAllowance();
  }
}

/* ================= 🎨 images (Puter txt2img) ================= */
const VIDEO_MARKDOWN = /!\[video:[^\]\n]*\]\(https:\/\/[^\s)]+\)/g;
const IMAGE_MARKDOWN = /!\[[^\]\n]*\]\(data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+\)/g;
function stripImages(text) {
  // Never resend pictures as text: a single image would cost tens of thousands of tokens.
  return String(text || "").replace(IMAGE_MARKDOWN, "[image]").replace(VIDEO_MARKDOWN, "[video]");
}
function waitForImage(element) {
  return new Promise((resolve, reject) => {
    if (element.complete && element.naturalWidth) {
      resolve();
      return;
    }
    element.onload = () => resolve();
    element.onerror = () => reject(new Error("The picture couldn't be loaded. Try again or pick another image model."));
  });
}
async function imageToDataUrl(image) {
  const source = typeof image === "string" ? image : image && image.src;
  if (!source) throw new Error("The image service returned nothing. Try another image model.");
  let element;
  if (/^data:image\//.test(source)) {
    element = image instanceof HTMLImageElement ? image : new Image();
    if (element.src !== source) element.src = source;
  } else {
    // Remote picture: download it so it can be kept (and so the page's security rules allow showing it).
    let blob;
    try {
      blob = await (await fetch(source)).blob();
    } catch {
      throw new Error("Couldn't download the picture. Try again or pick another image model.");
    }
    element = new Image();
    element.src = URL.createObjectURL(blob);
  }
  await waitForImage(element);
  try {
    const scale = Math.min(1, 1024 / Math.max(element.naturalWidth || 1, element.naturalHeight || 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((element.naturalWidth || 512) * scale));
    canvas.height = Math.max(1, Math.round((element.naturalHeight || 512) * scale));
    canvas.getContext("2d").drawImage(element, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.86); // ~100–200 KB, small enough to keep in the chat
  } catch {
    if (/^data:image\//.test(source)) return source;
    throw new Error("Couldn't save the picture. Try another image model.");
  }
}
// Pictures and videos have no free backup model, so a used-up allowance gets its own plain message
// (chats keep working: their backup answers) instead of the chat advice about keys.
function mediaErrorText(error, kind) {
  const text = puterErrorText(error);
  const label = kind === "video" ? "Video" : "Image";
  if (ALLOWANCE_GONE.test(text)) {
    restPuterAllowance();
    const what = kind === "video" ? "🎬 Videos" : "🎨 Pictures";
    return `${what} use your free Puter allowance, and it's used up for this month. Your chats keep working (a free backup model answers them). ${label}s come back when the allowance resets.`;
  }
  return text.replace("Glow AI (Puter) error", `${label} error`).replace("This Glow AI model", `This ${label.toLowerCase()} model`);
}
async function generateImage(model, messages, onText, signal, usage) {
  const sdk = await ensurePuter();
  if (!sdk.auth.isSignedIn()) {
    puterSignedIn = false;
    renderAccount();
    throw new Error("Sign in (free) to make pictures with Glow AI.");
  }
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const prompt = String(lastUser ? lastUser.content : "").replace(/\n\n\[Attached file:[\s\S]*$/, "").trim().slice(0, 2000);
  if (!prompt) throw new Error("Describe the picture you want, then send.");
  const info = IMAGE_MODELS.find((m) => m.id === model) || { name: model };
  usage.in = estimateTokens(prompt);
  onText("🎨 Drawing your picture… this usually takes 10–30 seconds.");
  const aborted = new Promise((_, reject) => {
    if (signal.aborted) reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  });
  aborted.catch(() => {});
  let image;
  try {
    const options = { model };
    if (info.quality) options.quality = info.quality;
    image = await Promise.race([sdk.ai.txt2img(prompt, options), aborted]);
  } catch (error) {
    if (error && error.name === "AbortError") throw error;
    throw new Error(mediaErrorText(error, "image"));
  }
  const dataUrl = await imageToDataUrl(image);
  Object.assign(usage, { images: 1, out: 0, exactOut: true });
  const alt = prompt.replace(/[[\]\n]/g, " ").slice(0, 120);
  const text = `![${alt}](${dataUrl})\n\n*${info.name} · saved in this browser*`;
  onText(text);
  return text;
}

async function generateVideo(model, messages, onText, signal, usage) {
  const sdk = await ensurePuter();
  if (!sdk.auth.isSignedIn()) {
    puterSignedIn = false;
    renderAccount();
    throw new Error("Sign in (free) to make videos with Glow AI.");
  }
  if (!sdk.ai || typeof sdk.ai.txt2vid !== "function") throw new Error("Video isn't available in this version of Puter. Reload the page and try again.");
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const prompt = String(lastUser ? lastUser.content : "").replace(/\n\n\[Attached file:[\s\S]*$/, "").trim().slice(0, 2000);
  if (!prompt) throw new Error("Describe the clip you want (subject, motion, camera), then send.");
  const info = VIDEO_MODELS.find((m) => m.id === model) || { name: model };
  usage.in = estimateTokens(prompt);
  onText(`🎬 Making your ${VIDEO_SECONDS}-second clip with ${info.name}… this usually takes 1–3 minutes.`);
  const aborted = new Promise((_, reject) => {
    if (signal.aborted) reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  });
  aborted.catch(() => {});
  const fileName = `Glow/videos/glow-${new Date().toISOString().replace(/[:.]/g, "-")}.mp4`;
  let video;
  try {
    video = await Promise.race([sdk.ai.txt2vid(prompt, { model, seconds: VIDEO_SECONDS, puter_output_path: fileName }), aborted]);
  } catch (error) {
    if (error && error.name === "AbortError") throw error;
    throw new Error(mediaErrorText(error, "video"));
  }
  const url = String((video && (video.src || video.getAttribute && video.getAttribute("data-source"))) || video || "");
  Object.assign(usage, { images: 1, out: 0, exactOut: true });
  const alt = prompt.replace(/[[\]\n()]/g, " ").slice(0, 120);
  const saved = `*${info.name} · a copy is saved in your Puter files: ${fileName}*`;
  // Provider links expire after a while; the copy in your Puter files stays.
  const text = /^https:\/\//.test(url)
    ? `![video: ${alt}](${url})\n\n${saved}`
    : `🎬 Your clip is ready.\n\n${saved}`;
  onText(text);
  return text;
}

/* ================= your data: temporary chats, auto-delete ================= */
function applyRetention() {
  const days = Number(state.settings.retentionDays) || 0;
  if (!days) return 0;
  const cutoff = Date.now() - days * 86400000;
  const old = state.conversations.filter((c) => !c.pinned && (c.updated || 0) < cutoff && c !== current);
  if (!old.length) return 0;
  for (const conv of old) state.deleted[conv.id] = Date.now(); // so cloud sync doesn't bring them back
  state.conversations = state.conversations.filter((c) => !old.includes(c));
  saveState();
  renderHistory();
  return old.length;
}
function dataSummary() {
  let bytes = 0;
  try {
    bytes = (localStorage.getItem(STORE_KEY) || "").length * 2;
  } catch {
    bytes = 0;
  }
  const size = bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
  const synced = cloudReady() ? "also synced to your own Puter account" : "not synced anywhere";
  return `${state.conversations.length} chats (${size}) stored in this browser, ${synced}. Glow has no server of its own: it never receives or keeps your chats. Your messages go only to the AI provider you pick.`;
}
function toggleTemporaryChat() {
  if (!current || current.type !== "chat") {
    newChat(null, true);
  } else if (!current.messages.length) {
    current.temporary = !current.temporary;
    openConversation(current);
  } else {
    newChat(null, true);
  }
  toast(current.temporary ? "👻 Temporary chat: not saved, not synced, gone when you leave" : "Back to a normal chat (saved to your history)");
}
function updateCharCount() {
  const length = $("input").value.length;
  const counter = $("char-count");
  counter.textContent = length > 200 ? `${length.toLocaleString()} chars ≈ ${Math.ceil(length / 4).toLocaleString()} tokens` : "";
  counter.classList.toggle("warn", length > MAX_CONTEXT_CHARS / 2);
}

/* ================= ✨ improve my prompt ================= */
let improveUndo = null;
async function improvePrompt() {
  const text = $("input").value.trim();
  if (!text) {
    toast("Type a prompt first, then press ✨");
    $("input").focus();
    return null;
  }
  if ($("send-btn").disabled || $("improve-btn").disabled) return null;
  const chosen = current && current.type === "chat" ? $("chat-model").value : "";
  const model = chosen && !isMediaModel(chosen) ? chosen : defaultModel();
  $("improve-btn").disabled = true;
  $("improve-btn").classList.add("working");
  try {
    const raw = await streamReply(model, IMPROVE_PROMPT, [{ role: "user", content: text }], () => {});
    const improved = stripThinking(raw).replace(/^["“'`]+|["”'`]+$/g, "").trim();
    if (!improved) throw new Error("No suggestion came back. Try again.");
    improveUndo = text;
    $("input").value = improved;
    autoSize();
    updateCharCount();
    $("improve-bar").classList.remove("hidden");
    $("input").focus();
    return improved;
  } catch (error) {
    if (error.name !== "AbortError") toast(errorText(error));
    return null;
  } finally {
    $("improve-btn").disabled = false;
    $("improve-btn").classList.remove("working");
  }
}
function undoImprove() {
  if (improveUndo !== null) $("input").value = improveUndo;
  improveUndo = null;
  $("improve-bar").classList.add("hidden");
  autoSize();
  updateCharCount();
  $("input").focus();
}

/* ================= 🎤 voice input and 🔊 read aloud ================= */
const SpeechRecognitionApi = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
function toggleDictation() {
  if (!SpeechRecognitionApi) return;
  if (recognition) {
    recognition.stop();
    return;
  }
  recognition = new SpeechRecognitionApi();
  recognition.lang = window.GlowLocale ? window.GlowLocale.speechLanguage() : (navigator.language || "en-US");
  recognition.interimResults = true;
  const base = $("input").value ? $("input").value.replace(/\s*$/, " ") : "";
  recognition.onresult = (event) => {
    let heard = "";
    for (const result of event.results) heard += result[0].transcript;
    $("input").value = base + heard;
    autoSize();
    updateCharCount();
  };
  recognition.onerror = (event) => {
    toast(event.error === "not-allowed" ? "Microphone access was blocked. Allow it in the browser to use voice input." : `Voice input stopped (${event.error}).`);
  };
  recognition.onend = () => {
    recognition = null;
    $("mic-btn").classList.remove("listening");
  };
  $("mic-btn").classList.add("listening");
  recognition.start();
  toast("Listening… speak now");
}
function plainSpeech(text) {
  return stripThinking(text)
    .replace(/```[\s\S]*?```/g, " (code block) ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#*_>`|~]+/g, " ")
    .replace(/^\s*[-+]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}
function speechLanguage(text) {
  const indonesianWords = (text.match(/\b(yang|dan|tidak|ini|itu|dengan|untuk|adalah|kamu|saya|bisa)\b/gi) || []).length;
  if (/[\u4e00-\u9fff]/.test(text) && window.GlowLocale && /^zh/.test(window.GlowLocale.speechLanguage())) return window.GlowLocale.speechLanguage();
  return indonesianWords >= 3 ? "id-ID" : (window.GlowLocale ? window.GlowLocale.speechLanguage() : (navigator.language || "en-US"));
}
function speakMessage(index) {
  if (!("speechSynthesis" in window) || !current) return false;
  if (speechSynthesis.speaking) {
    speechSynthesis.cancel();
    return false;
  }
  const message = current.messages[index];
  if (!message) return false;
  const text = plainSpeech(message.content);
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = speechLanguage(text);
  speechSynthesis.speak(utterance);
  toast("🔊 Reading aloud. Press 🔊 again to stop.");
  return true;
}

/* ================= 🔗 share a chat by link (no server, no account) ================= */
function toBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromBase64Url(text) {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
function sharePayload(conv) {
  const clean = (text) => stripThinking(String(text || "")).slice(0, 100000);
  const payload = { v: 1, type: conv.type, title: String(conv.title || "Shared chat").slice(0, 80) };
  if (conv.type === "arena") {
    payload.models = conv.models;
    payload.rounds = (conv.rounds || []).map((r) => ({
      prompt: clean(r.prompt),
      replies: r.replies.map((reply) => ({ model: reply.model, content: clean(reply.content) })),
      winner: r.winner,
      fused: r.fused ? { model: r.fused.model, content: clean(r.fused.content) } : undefined,
    }));
  } else {
    payload.persona = conv.persona;
    payload.messages = conv.messages.map((m) => ({
      role: m.role,
      content: m.role === "user" ? clean(m.display || m.content) : clean(m.content),
      agent: m.agent,
      model: m.model,
      checks: m.checks,
    }));
    if (conv.type === "council") {
      payload.topic = clean(conv.topic);
      payload.agents = conv.agents.map((a) => ({ name: a.name, model: a.model, persona: String(a.persona || "").slice(0, 2000) }));
      payload.judge = conv.judge;
    }
  }
  return payload;
}
async function encodeShare(conv) {
  const json = JSON.stringify(sharePayload(conv));
  if (window.CompressionStream) {
    const stream = new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return "z." + toBase64Url(new Uint8Array(await new Response(stream).arrayBuffer()));
  }
  return "j." + toBase64Url(new TextEncoder().encode(json));
}
async function decodeShare(token) {
  const [kind, data] = [token.slice(0, 2), token.slice(2)];
  const bytes = fromBase64Url(data);
  let json;
  if (kind === "z.") {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    json = await new Response(stream).text();
  } else if (kind === "j.") {
    json = new TextDecoder().decode(bytes);
  } else {
    throw new Error("Unknown share format");
  }
  return JSON.parse(json);
}
function sanitizeShared(data) {
  const text = (value) => String(value == null ? "" : value).slice(0, 100000);
  const model = (value) => (typeof value === "string" && value.includes("::") ? value.slice(0, 200) : FREE_MODEL.value);
  if (!data || data.v !== 1 || !["chat", "council", "arena"].includes(data.type)) throw new Error("Not a Glow share link");
  const conv = { id: newId(), type: data.type, title: `🔗 ${text(data.title).slice(0, 60)}`, shared: true, started: true, updated: Date.now() };
  if (data.type === "arena") {
    conv.models = (Array.isArray(data.models) ? data.models : []).slice(0, 3).map(model);
    conv.rounds = (Array.isArray(data.rounds) ? data.rounds : []).slice(0, 50).map((r) => ({
      prompt: text(r.prompt),
      files: [],
      replies: (Array.isArray(r.replies) ? r.replies : []).slice(0, 3).map((reply) => ({ model: model(reply.model), content: text(reply.content) })),
      winner: Number.isInteger(r.winner) ? r.winner : null,
      fused: r.fused ? { model: model(r.fused.model), content: text(r.fused.content) } : undefined,
    }));
    if (conv.models.length < 2) throw new Error("Incomplete arena");
    return conv;
  }
  conv.persona = Object.prototype.hasOwnProperty.call(PERSONAS, data.persona) ? data.persona : "default"; // personal personas stay private
  conv.model = state.settings.lastModel;
  conv.messages = (Array.isArray(data.messages) ? data.messages : []).slice(0, 400).map((m) => {
    const message = { role: m.role === "user" ? "user" : "assistant", content: text(m.content) };
    if (Number.isInteger(m.agent) || m.agent === "judge" || m.agent === "critic") message.agent = m.agent;
    if (m.model) message.model = model(m.model);
    if (m.checks && typeof m.checks === "object") message.checks = Object.fromEntries(Object.entries(m.checks).slice(0, 200).map(([k, v]) => [String(parseInt(k, 10)), !!v]));
    return message;
  });
  if (data.type === "council") {
    conv.topic = text(data.topic);
    conv.agents = (Array.isArray(data.agents) ? data.agents : []).slice(0, 3).map((a, i) => ({ name: text(a.name).slice(0, 40) || `Agent ${i + 1}`, model: model(a.model), persona: text(a.persona).slice(0, 2000) }));
    conv.judge = { enabled: !!(data.judge && data.judge.enabled), model: model(data.judge && data.judge.model) };
    conv.roundCount = 2;
    conv.stopOnConsensus = true;
    if (conv.agents.length < 2) throw new Error("Incomplete council");
  }
  return conv;
}
function hasShareableContent(conv) {
  return conv && ((conv.messages && conv.messages.length) || (conv.rounds && conv.rounds.length));
}
async function shareCurrent() {
  if (!hasShareableContent(current)) {
    toast("Nothing to share yet. Send a message first.");
    return null;
  }
  const token = await encodeShare(current);
  if (token.length > MAX_SHARE_CHARS) {
    toast("This chat is too long for a link. Use ⤓ Export instead.");
    return null;
  }
  const url = `${location.origin}${location.pathname}#share=${token}`;
  copyText(url, "🔗 Link copied. Anyone who opens it gets their own copy of this chat.");
  return url;
}
async function importSharedFromHash() {
  const match = location.hash.match(/^#share=([A-Za-z0-9_.-]+)$/);
  if (!match) return false;
  history.replaceState(null, "", location.pathname + location.search);
  try {
    const conv = sanitizeShared(await decodeShare(match[1]));
    state.conversations.unshift(conv);
    saveState();
    openConversation(conv);
    toast("Shared chat opened. It's saved in your chats.");
    return true;
  } catch (error) {
    console.warn(error);
    toast("That share link is broken or incomplete.");
    return false;
  }
}

/* ================= wiring ================= */
function stopAll() {
  councilRunning = false;
  for (const controller of controllers) controller.abort();
}
function autoSize() {
  const input = $("input");
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 220) + "px";
}
function onSend() {
  if ($("send-btn").disabled) return null;
  if (rateNotice.failed) closeRateNotice();
  $("improve-bar").classList.add("hidden");
  improveUndo = null;
  setTimeout(updateCharCount, 0);
  const text = $("input").value.trim();
  if (!text && !pendingFiles.length) {
    if (current.type === "council" && current.started) return runCouncil(current, 1);
    return null;
  }
  if (current.type === "council") {
    if (!current.started) return null;
    const message = { role: "user", ...takeAttachments(text) };
    current.messages.push(message);
    renderUserBubble(message);
    $("input").value = "";
    clearDraft();
    autoSize();
    return runCouncil(current, 1);
  }
  if (current.type === "arena" && !current.started) return null;
  $("input").value = "";
  clearDraft();
  autoSize();
  return current.type === "arena" ? sendArena(text) : sendChat(text);
}
function closeSidebar() {
  document.body.classList.remove("sidebar-open");
}

function wire() {
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (target.classList.contains("copy-btn")) {
      copyText(target.nextElementSibling.textContent, "Code copied");
      target.textContent = "Copied";
      setTimeout(() => (target.textContent = "Copy"), 1200);
    }
    if (target.dataset.copyIndex && current) {
      const message = current.messages[Number(target.dataset.copyIndex)];
      if (message) copyText(stripThinking(message.content));
    }
    const starter = target.closest && target.closest("[data-starter]");
    if (starter) useStarter(Number(starter.dataset.starter));
    if (target.dataset.speakIndex && current) speakMessage(Number(target.dataset.speakIndex));
    if (target.dataset.followup && !$("send-btn").disabled) {
      $("input").value = target.dataset.followup;
      onSend();
    }
    if (modelMenuOpen() && !(target.closest && target.closest("#model-picker"))) closeModelMenu();
    if (!$("usage-pop").classList.contains("hidden") && !(target.closest && target.closest("#usage-pop, #usage-btn, #side-usage"))) toggleUsagePop(false);
    if (target.dataset.start === "council") newCouncil();
    if (target.dataset.start === "arena") newArena();
  });
  document.addEventListener("keydown", (e) => {
    if (tour.active) {
      if (e.key === "Escape") endTour();
      else if (e.key === "ArrowRight") moveTour(1);
      else if (e.key === "ArrowLeft") moveTour(-1);
      else return;
      e.preventDefault();
      return;
    }
    if (e.key === "Escape" && modelMenuOpen()) {
      e.preventDefault();
      closeModelMenu();
      $("model-picker-btn").focus();
      return;
    }
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || "");
    if (e.key === "?" && !typing && !e.metaKey && !e.ctrlKey && $("welcome-screen").classList.contains("hidden")) {
      e.preventDefault();
      startTour();
      return;
    }
    if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && $("welcome-screen").classList.contains("hidden")) {
      e.preventDefault();
      $("input").focus();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      stopAll();
      newChat();
      $("input").focus();
    }
    if (e.key === "Escape") {
      if (studio.open) {
        closePersonaStudio(false);
        return;
      }
      stopAll();
      $("settings-modal").classList.remove("open");
      toggleUsagePop(false);
    }
  });
  $("send-btn").addEventListener("click", onSend);
  $("stop-btn").addEventListener("click", stopAll);
  $("council-stop-btn").addEventListener("click", stopAll);
  $("council-continue-btn").addEventListener("click", () => {
    if (!councilRunning) runCouncil(current, 1);
  });
  $("council-judge-btn").addEventListener("click", async () => {
    if (councilRunning || $("send-btn").disabled) return;
    setBusy(true);
    await runJudge(current);
    setBusy(false);
  });
  $("input").addEventListener("input", autoSize);
  $("input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      onSend();
    }
  });
  $("input").addEventListener("paste", (e) => {
    if (e.clipboardData && e.clipboardData.files.length) addFiles(e.clipboardData.files);
  });
  $("attach-btn").addEventListener("click", () => $("file-input").click());
  $("file-input").addEventListener("change", (e) => {
    addFiles(e.target.files);
    e.target.value = "";
  });
  $("new-chat-btn").addEventListener("click", () => {
    stopAll();
    newChat();
    closeSidebar();
  });
  $("new-project-btn").addEventListener("click", () => {
    const project = createProject();
    if (project) openProjectEditor(project.id);
  });
  $("skills-btn").addEventListener("click", () => openProjectEditor(""));
  $("new-council-btn").addEventListener("click", () => {
    stopAll();
    newCouncil();
    closeSidebar();
  });
  $("new-arena-btn").addEventListener("click", () => {
    stopAll();
    newArena();
    closeSidebar();
  });
  $("search").addEventListener("input", renderHistory);
  $("chat-model").addEventListener("change", () => {
    if (current && current.type === "chat") current.model = $("chat-model").value;
    state.settings.lastModel = $("chat-model").value;
    saveState();
  });
  $("export-btn").addEventListener("click", exportCurrent);
  $("menu-btn").addEventListener("click", () => document.body.classList.toggle("sidebar-open"));
  $("settings-btn").addEventListener("click", openSettings);
  $("banner-settings").addEventListener("click", () => {
    if (TEST_MODE) {
      const normalPage = new URL(location.href);
      normalPage.hash = "";
      location.replace(normalPage.href);
    } else {
      openSettings();
    }
  });
  $("settings-close").addEventListener("click", () => $("settings-modal").classList.remove("open"));
  $("settings-save").addEventListener("click", saveSettings);
  $("model-tabs").addEventListener("click", onModelTabClick);
  $("persona-body").addEventListener("click", onStudioClick);
  $("persona-body").addEventListener("input", onStudioInput);
  $("persona-body").addEventListener("change", onStudioInput);
  $("persona-close").addEventListener("click", () => closePersonaStudio(false));
  $("persona-btn").addEventListener("click", onPersonaButton);
  $("set-persona-btn").addEventListener("click", onPersonaButton);
  $("usage-btn").addEventListener("click", () => toggleUsagePop());
  $("power-btn").addEventListener("click", () => {
    setLowPower(!lowPowerOn());
    toast(lowPowerOn() ? "🔋 Low power on: shorter answers, fewer tokens" : "⚡ Full power: complete answers");
    if (!$("usage-pop").classList.contains("hidden")) renderUsagePop();
  });
  if (!OWN_AI_SETUP_SHOWN) {
    const keysOption = $("set-ai-service").querySelector('option[value="keys"]');
    if (keysOption) keysOption.remove(); // "Only my own API keys" is hidden for now
  }
  $("set-ai-service").addEventListener("change", renderServicePanel);
  $("pollinations-connect").addEventListener("click", connectPollinations);
  $("pollinations-disconnect").addEventListener("click", async () => {
    disconnectPollinations();
    $("set-ai-service").value = mainService();
    renderServicePanel();
    await loadModels();
    toast("Pollinations disconnected. You can also turn the key off at enter.pollinations.ai.");
  });
  $("chrome-ai-get").addEventListener("click", downloadChromeAI);
  $("side-usage").addEventListener("click", () => {
    closeSidebar();
    toggleUsagePop(true);
  });
  $("temp-btn").addEventListener("click", () => {
    stopAll();
    toggleTemporaryChat();
  });
  $("switch-account-btn").addEventListener("click", switchPuterAccount);
  $("backup-btn").addEventListener("click", exportAll);
  $("import-input").addEventListener("change", (e) => {
    if (e.target.files[0]) importAll(e.target.files[0]);
  });
  $("clear-btn").addEventListener("click", clearAll);
  $("theme-btn").addEventListener("click", toggleTheme);
  $("theme-toggle").addEventListener("click", toggleTheme);
  $("welcome-theme").addEventListener("click", toggleTheme);
  $("set-theme").addEventListener("change", () => setTheme($("set-theme").value));
  if (systemLight.addEventListener) systemLight.addEventListener("change", applyTheme);
  $("help-btn").addEventListener("click", startTour);
  $("tour-replay-btn").addEventListener("click", startTour);
  $("tour-next").addEventListener("click", () => moveTour(1));
  $("tour-back").addEventListener("click", () => moveTour(-1));
  $("tour-skip").addEventListener("click", () => endTour());
  window.addEventListener("resize", positionTour);
  $("signin-btn").addEventListener("click", signIn);
  $("signin-btn").addEventListener("pointerenter", () => ensurePuter().catch(() => {}));
  $("guest-btn").addEventListener("click", continueAsGuest);
  $("account-btn").addEventListener("click", onAccountButton);
  $("set-account-btn").addEventListener("click", onAccountButton);
  $("banner-signin").addEventListener("click", showWelcome);
  $("rate-close").addEventListener("click", closeRateNotice);
  $("model-picker-btn").addEventListener("click", () => (modelMenuOpen() ? closeModelMenu() : openModelMenu()));
  $("model-search").addEventListener("input", renderModelMenu);
  $("model-search").addEventListener("keydown", onModelSearchKey);
  $("model-list").addEventListener("click", onModelListClick);
  $("model-menu-foot").addEventListener("click", onModelFootClick);
  $("model-menu-foot").addEventListener("change", onModelFootClick);
  $("persona-select").addEventListener("change", () => setPersona($("persona-select").value));
  $("improve-btn").addEventListener("click", improvePrompt);
  $("improve-undo").addEventListener("click", undoImprove);
  $("mic-btn").classList.toggle("hidden", !SpeechRecognitionApi);
  $("mic-btn").addEventListener("click", toggleDictation);
  $("share-btn").addEventListener("click", shareCurrent);
  $("jump-btn").addEventListener("click", () => scrollDown(true));
  $("messages").addEventListener("scroll", updateJumpButton, { passive: true });
  $("input").addEventListener("input", updateCharCount);
  $("rate-signin").addEventListener("click", () => {
    closeRateNotice();
    showWelcome();
  });
  $("set-sync").addEventListener("change", () => {
    state.settings.cloudSync = $("set-sync").checked;
    saveState();
    if (state.settings.cloudSync) pullCloud();
  });
}


/* ================= links from Profile & settings (glow/account/) ================= */
// The shared account page links here with #settings, #personas or #persona-quiz.
function openFromHash(hash) {
  const actions = {
    "#settings": () => openSettings(),
    "#personas": () => openPersonaStudio({ mode: "list" }),
    "#persona-quiz": () => openPersonaStudio({ mode: "quiz" }),
  };
  if (!actions[hash]) return false;
  history.replaceState(null, "", location.pathname + location.search);
  actions[hash]();
  return true;
}
// Profile & settings edits the same store in another tab: take its shared fields without
// overwriting this tab's chats.
const SHARED_SETTING_KEYS = ["displayName", "avatarColor", "defaultPersona", "theme", "followUps", "cloudSync", "retentionDays", "account", "accountName", "accountTemp", "puterSession"];
function mergeSharedSettings(raw) {
  let saved;
  try {
    saved = JSON.parse(raw || "null");
  } catch (error) {
    return false;
  }
  if (!saved || !saved.settings) return false;
  let changed = false;
  for (const key of SHARED_SETTING_KEYS) {
    if (key in saved.settings && JSON.stringify(saved.settings[key]) !== JSON.stringify(state.settings[key])) {
      state.settings[key] = saved.settings[key];
      changed = true;
    }
  }
  if (Array.isArray(saved.settings.customPersonas) && saved.settings.customPersonas.length >= (state.settings.customPersonas || []).length) {
    state.settings.customPersonas = saved.settings.customPersonas;
  }
  if (changed) {
    applyTheme();
    renderAccount();
    fillPersonaSelect();
  }
  return changed;
}
if (!TEST_MODE) {
  window.addEventListener("storage", (event) => {
    if (event.key !== STORE_KEY) return;
    if (event.newValue === null) {
      location.reload(); // everything was deleted from Profile & settings
      return;
    }
    mergeSharedSettings(event.newValue);
  });
}

/* ================= self-test (open with #selftest) ================= */
async function selfTest() {
  const results = [];
  const expect = (name, ok) => results.push(`${ok ? "PASS" : "FAIL"} ${name}`);
  models = models.slice(0, 1); // hermetic: demo model only

  newChat();
  fillSelect($("chat-model"), "demo::demo");
  const reply = await sendChat("hello");
  expect("chat: demo replies", reply.includes("Demo mode"));
  expect("chat: saved", state.conversations.length >= 1 && current.messages.length === 2);
  const again = await regenerate();
  expect("chat: regenerate replaces reply", again && current.messages.length === 2);
  const second = await secondOpinion();
  expect("chat: second opinion added", second.includes("Second opinion") && current.messages[2].agent === "critic");
  expect("chat: action bar shown", document.querySelectorAll(".msg-actions .link-btn").length >= 3);
  expect("security: markdown escapes html", !renderMarkdown("<img src=x onerror=alert(1)>").includes("<img"));
  expect("markdown: heading followed by text", /<h4>Verdict<\/h4><p><strong>Final/.test(renderMarkdown("## Verdict\n**Final** answer")));

  newCouncil("Expert panel (3)");
  for (let i = 0; i < 3; i++) $(`agent-${i}-model`).value = "demo::demo";
  $("judge-model").value = "demo::demo";
  $("council-topic").value = "Plan a picnic";
  $("council-rounds").value = "2";
  await startCouncil(current);
  const turns = current.messages.filter((m) => typeof m.agent === "number");
  expect("council: three agents rotate", turns.length >= 3 && turns[0].agent === 0 && turns[1].agent === 1 && turns[2].agent === 2);
  expect("council: builder drafts, next agent critiques", turns[0].content.includes("first draft") && turns[1].content.includes("issues"));
  expect("council: stops on consensus", turns.length < 6 && turns.some((m) => m.content.includes("CONSENSUS")));
  const verdict = current.messages[current.messages.length - 1];
  expect("council: judge verdict last", verdict.agent === "judge" && verdict.content.includes("Final answer"));
  expect("council: 3 colours rendered", document.querySelectorAll(".msg.agent-c").length > 0 && document.querySelectorAll(".msg.judge").length === 1);

  newArena();
  $("arena-model-0").value = "demo::demo";
  $("arena-model-1").value = "demo::demo";
  $("arena-start").click();
  const round = await sendArena("Explain gravity");
  expect("arena: both models answered in parallel", round.replies.length === 2 && round.replies.every((r) => r.content.length > 10) && round.replies[0].content !== round.replies[1].content);
  vote(0, 1);
  expect("arena: vote recorded on leaderboard", state.arenaStats["demo::demo"] && state.arenaStats["demo::demo"].games === 2 && state.arenaStats["demo::demo"].wins === 1);
  const fusedText = await fuseRound(current.rounds.length - 1);
  expect("arena: ✨ fuse merges the answers into one", (fusedText || "").includes("Fused answer") && document.querySelector(".fused .bubble").textContent.includes("strongest points"));
  expect("persona: selector hidden outside chat", $("persona-select").classList.contains("hidden"));

  expect("fix: self-test uses a sandbox, never the visitor's data", STORE_KEY === "glow.sandbox");
  expect("fix: consensus only counts as a sign-off", signalsConsensus("Looks right. CONSENSUS") && signalsConsensus("Agreed.\n\n**CONSENSUS**") && !signalsConsensus("We have no CONSENSUS yet, keep going.") && !signalsConsensus("no consensus"));
  const long = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "x".repeat(1000) + i }));
  const trimmed = trimHistory(long);
  expect("fix: long history trimmed to recent context", trimmed.length < long.length && trimmed[trimmed.length - 1] === long[long.length - 1]);
  let calls = 0;
  const waits = [];
  const fakeResponse = (status) => ({ status, headers: { get: () => "0.01" } });
  const retried = await fetchWithRetry(async () => fakeResponse(++calls < 3 ? 429 : 200), new AbortController().signal, (s) => waits.push(s));
  expect("fix: rate limits retried with backoff", retried.status === 200 && calls === 3 && waits.length === 2);
  // Glow Free's shared limit answers 402 "Retry after N s": wait it out; a real 402 (no credit) is returned at once.
  const limited = (body) => ({ status: 402, headers: { get: () => null }, clone: () => ({ text: async () => body }) });
  let freeCalls = 0;
  const freeWaits = [];
  const waitedOut = await fetchWithRetry(async () => (++freeCalls < 2 ? limited('{"error":"Free limit reached: 1 reply every 30 seconds per IP. Retry after 0s"}') : fakeResponse(200)), new AbortController().signal, (s) => freeWaits.push(s));
  let creditCalls = 0;
  const noCredit = await fetchWithRetry(async () => { creditCalls += 1; return limited('{"error":"Insufficient credits"}'); }, new AbortController().signal, () => {});
  expect("free limit: 402 'Retry after' is waited out, other 402s are not retried",
    waitedOut.status === 200 && freeCalls === 2 && freeWaits.length === 1 && noCredit.status === 402 && creditCalls === 1);
  const savedModels = models;
  models = [models[0], { value: "openrouter::z/odd-model:free", label: "odd" }, { value: "openrouter::meta-llama/llama-3.3-70b-instruct:free", label: "llama" }];
  expect("fix: defaults prefer strong chat models", defaultModel(0) === "openrouter::meta-llama/llama-3.3-70b-instruct:free");
  models = savedModels;

  const md = conversationMarkdown(state.conversations.find((c) => c.type === "council"));
  expect("export: markdown has judge + agents", md.includes("## Judge") && md.includes("## Engineer"));
  $("search").value = "picnic";
  renderHistory();
  expect("search: filters history", document.querySelectorAll("#history .history-item").length === 1);
  $("search").value = "";
  renderHistory();

  const realFetch = window.fetch;
  let freeRequest = null;
  window.fetch = async (url, options) => {
    freeRequest = { url, options };
    const sse = 'data: {"choices":[{"delta":{"reasoning":"hmm"}}]}\n\ndata: {"choices":[{"delta":{"content":"Free hello"}}]}\n\ndata: [DONE]\n\n';
    return new Response(new Blob([sse]).stream(), { status: 200, headers: { "Content-Type": "text/event-stream" } });
  };
  let freeText = "";
  try {
    freeText = await streamReply(FREE_MODEL.value, "Be brief.", [{ role: "user", content: "hi" }], () => {});
  } finally {
    window.fetch = realFetch;
  }
  const freeBody = JSON.parse(freeRequest.options.body);
  expect("guest: free AI answers with no key or sign-in", freeText.endsWith("Free hello") && freeRequest.url === `${FREE_AI_URL}/chat/completions`
    && !freeRequest.options.headers.Authorization && freeBody.model === "openai-fast" && freeBody.stream === true);
  const sentTo = async (modelValue, messages = [{ role: "user", content: "hi" }], system = "Be brief.", conv = null, finish = "stop") => {
    let body = null;
    window.fetch = async (url, options) => {
      body = JSON.parse(options.body);
      return new Response(new Blob([`data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"${finish}"}]}\n\ndata: [DONE]\n\n`]).stream(), { status: 200 });
    };
    try {
      if (conv && conv === current) await replyToChat();
      else await streamReply(modelValue, system, messages, () => {}, conv);
    } finally {
      window.fetch = realFetch;
    }
    return body;
  };
  const qwenBody = await sentTo("ovh::Qwen3.8-27B");
  const llamaBody = await sentTo("ovh::Meta-Llama-3_3-70B-Instruct");
  expect("no sign-in: Qwen 3.8 is asked for a short answer without the thinking, the others get no extra settings",
    qwenBody.reasoning_effort === "none" && qwenBody.messages[0].content === "Be brief." + SHORT_ANSWER
      && llamaBody.messages[0].content === "Be brief." && Object.keys(llamaBody).sort().join(" ") === "messages model stream");
  // Qwen 3.8 reads 1,000 characters at most without an account, so longer chats are shortened for it.
  const lengthOf = (body) => body.messages.reduce((sum, m) => sum + m.content.length, 0);
  const longQuestion = await sentTo("ovh::Qwen3.8-27B", [{ role: "user", content: "x".repeat(800) }], SYSTEM_PROMPT + FOLLOW_UP_INSTRUCTION, { type: "chat" });
  expect("short reader: Glow's own extras are left out first, and then nothing of yours is missing",
    longQuestion.messages[0].content === SYSTEM_PROMPT + SHORT_ANSWER && longQuestion.messages[1].content.length === 800 && !lastAnswerCut);
  const longChat = [
    { role: "user", content: "How do I grow chillies on a balcony?" },
    { role: "assistant", model: FREE_MODEL.value, content: `Start of the answer. ${"🌶️ Middle part. ".repeat(300)}End of the answer.` },
    { role: "user", content: "Which pot size should I buy for that?" },
  ];
  const instructions = "You are a patient gardener. " + "Explain every step in simple words. ".repeat(30) + FOLLOW_UP_INSTRUCTION;
  const shortened = await sentTo("ovh::Qwen3.8-27B", longChat, instructions, { type: "chat" });
  const [shortSystem, shortFirst, shortAnswer, shortQuestion] = shortened.messages.map((m) => m.content);
  expect(`short reader: a long chat fits (${lengthOf(shortened)} of 1000 characters) with the question whole and the last answer's start and end`,
    lengthOf(shortened) <= 1000 && lengthOf(shortened) > 700 && lastAnswerCut && shortQuestion === longChat[2].content && shortFirst === longChat[0].content
      && shortAnswer.startsWith("Start of the answer.") && shortAnswer.includes(" … ") && shortAnswer.endsWith("End of the answer.")
      && shortSystem.startsWith("You are a patient gardener.") && shortSystem.endsWith(SHORT_ANSWER + GAP_NOTE) && !!encodeURIComponent(shortAnswer));
  const wholeChat = await sentTo("ovh::Meta-Llama-3_3-70B-Instruct", longChat, instructions, { type: "chat" });
  expect("short reader: AI that can read it all get the whole chat and are asked before the short reader",
    wholeChat.messages[2].content === longChat[1].content && !lastAnswerCut
      && allowanceBackupModels({ system: instructions, turns: longChat }).pop().value === "ovh::Qwen3.8-27B" && allowanceBackupModels({ system: "", turns: [longChat[0]] })[0].value === "ovh::Qwen3.8-27B");
  const councilBody = await sentTo("ovh::Qwen3.8-27B", longChat, instructions, { type: "council" });
  expect("short reader: a council never gets half a discussion, another AI answers", councilBody.model === "Meta-Llama-3_3-70B-Instruct" && lengthOf(councilBody) > 4000 && !lastAnswerCut);
  const lastModelBefore = state.settings.lastModel;
  newChat(null, true);
  current.model = "ovh::Qwen3.8-27B";
  current.messages = longChat.slice();
  await sentTo(current.model, null, null, current);
  const cutMeta = [...document.querySelectorAll("#messages .msg.assistant .meta")].map((meta) => meta.textContent);
  const chipsWhenComplete = document.querySelectorAll("#messages .followup").length;
  current.messages.push({ role: "user", content: "And then?" });
  await sentTo(current.model, null, null, current, "length");
  state.settings.lastModel = lastModelBefore;
  expect("an answer that ends at the AI's length limit offers to go on, a complete one does not",
    chipsWhenComplete === 0 && [...document.querySelectorAll("#messages .followup")].map((chip) => chip.dataset.followup).join() === GO_ON_LABEL);
  expect("short reader: the reply says that the AI read only part of the chat", cutMeta.length === 2 && !/only part/.test(cutMeta[0]) && /Qwen ?3\.8.* · read only part of this chat$/.test(cutMeta[1]));
  const askedModels = [];
  let tooLongError = "";
  window.fetch = async (url, options) => {
    askedModels.push(JSON.parse(options.body).model);
    return new Response("Too Many Requests", { status: 429, headers: { "retry-after": "0.01" } });
  };
  try {
    await streamReply("ovh::Qwen3.8-27B", instructions, [{ role: "user", content: "x".repeat(900) }], () => {}, { type: "chat" });
  } catch (error) {
    tooLongError = error.message;
  } finally {
    window.fetch = realFetch;
  }
  expect("short reader: a question that is too long for it goes to the others; when they are busy, a shorter one is suggested",
    askedModels.length > 5 && !askedModels.includes("Qwen3.8-27B") && !freeModelResting("ovh::Qwen3.8-27B") && /busy/.test(tooLongError) && /under 800 characters/.test(tooLongError));
  restingFreeModels.clear();
  closeRateNotice();
  const sseOk = 'data: {"choices":[{"delta":{"content":"After the wait"}}]}\n\ndata: [DONE]\n\n';
  let noticeDuringWait = null;
  let throttleCalls = 0;
  window.fetch = async () => {
    throttleCalls += 1;
    if (throttleCalls === 1) return new Response("Too Many Requests", { status: 429, headers: { "retry-after": "0.3" } });
    noticeDuringWait = { shown: !$("rate-notice").classList.contains("hidden"), text: $("rate-text").textContent };
    return new Response(new Blob([sseOk]).stream(), { status: 200 });
  };
  let recovered = "";
  try {
    recovered = await streamReply(FREE_MODEL.value, "Be brief.", [{ role: "user", content: "hi" }], () => {});
  } finally {
    window.fetch = realFetch;
  }
  expect("rate limit: visible notice with countdown while a guest reply waits", !!noticeDuringWait && noticeDuringWait.shown
    && /busy/.test(noticeDuringWait.text) && /Retrying in \d+s \(try 1 of 3\)/.test(noticeDuringWait.text));
  expect("rate limit: notice clears once the reply arrives", recovered === "After the wait" && $("rate-notice").classList.contains("hidden"));

  window.fetch = async () => new Response("Too Many Requests", { status: 429, headers: { "retry-after": "0.01" } });
  let finalError = "";
  try {
    await streamReply(FREE_MODEL.value, "Be brief.", [{ role: "user", content: "hi" }], () => {});
  } catch (error) {
    finalError = error.message;
  } finally {
    window.fetch = realFetch;
  }
  const noticeBox = $("rate-notice");
  const noticeRect = noticeBox.getBoundingClientRect();
  expect("rate limit: stays visible after retries run out", !noticeBox.classList.contains("hidden") && noticeBox.classList.contains("failed")
    && /still too busy/.test($("rate-text").textContent) && finalError.includes("busy") && noticeRect.height > 0 && noticeRect.bottom <= innerHeight);
  expect("rate limit: a busy Glow Free hands over to the no-sign-in free AI first (each was asked once and now rests)",
    KEYLESS_MODELS.every((m) => freeModelResting(m.value)));
  $("rate-close").click();
  expect("rate limit: notice can be dismissed", noticeBox.classList.contains("hidden"));

  window.fetch = async () => new Response(new Blob(['data: {"error":{"message":"Rate limit exceeded: queue full for anonymous tier"}}\n\n']).stream(), { status: 200 });
  let streamError = "";
  try {
    await streamReply(FREE_MODEL.value, "Be brief.", [{ role: "user", content: "hi" }], () => {});
  } catch (error) {
    streamError = error.message;
  } finally {
    window.fetch = realFetch;
  }
  expect("rate limit: throttling reported inside the stream is shown too", !noticeBox.classList.contains("hidden") && streamError.includes("busy"));
  closeRateNotice();

  const modelsBeforeRank = models;
  models = [modelsBeforeRank[0], FREE_MODEL];
  const guestDefault = defaultModel();
  models = [modelsBeforeRank[0], FREE_MODEL, { value: "openrouter::meta-llama/llama-3.3-70b-instruct:free", label: "llama" }];
  const keyDefault = defaultModel();
  models = modelsBeforeRank;
  expect("guest: new chats default to free AI, own strong keys win", guestDefault === FREE_MODEL.value && keyDefault.startsWith("openrouter::"));
  expect("guest: busy free AI explained in plain words", friendlyError(429, "", "free").includes("busy"));

  newChat();
  expect("ui: starter prompts on the empty chat", document.querySelectorAll(".starter").length === STARTERS.length);
  await useStarter(0);
  expect("ui: starter prompt sends a real chat", current.messages.length === 2 && current.messages[0].content === STARTERS[0].prompt);
  expect("ui: every reply has its own Copy button", document.querySelectorAll("[data-copy-index]").length === current.messages.filter((m) => m.role === "assistant").length);
  expect("ui: rename a chat", renameConversation(current, "  My renamed chat  ") && current.title === "My renamed chat" && !renameConversation(current, "   "));
  toast("Hello");
  expect("ui: toast feedback appears", $("toast").classList.contains("show") && $("toast").textContent === "Hello");

  // ---- v0.5: model picker, personas, checklists, follow-ups, improve, share, scroll, pin, voice, markdown ----
  const waitUntil = async (check, ms = 5000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (check()) return true;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return false;
  };
  const mdRender = renderMarkdown;
  expect("markdown: tables render as real tables", /<table>.*<th>Plan<\/th>.*<td>Free<\/td>/s.test(mdRender("| Plan | Price |\n|---|---|\n| Free | $0 |")));
  expect("markdown: links are clickable and open in a new tab", mdRender("See [docs](https://example.com/a?b=1&c=2).").includes('<a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">docs</a>')
    && mdRender("Visit https://glow.app/x.").includes('href="https://glow.app/x"'));
  expect("markdown: unsafe links are never linked", !mdRender("[x](javascript:alert(1))").includes("<a ") && !mdRender('[x](https://a.com/" onmouseover="alert(1))').includes('" onmouseover'));
  expect("markdown: numbered lists keep counting across gaps", mdRender("1. one\n\n2. two").includes('<ol start="2">'));
  expect("markdown: nested lists", mdRender("- a\n  - b").includes("<ul><li>a<ul><li>b</li></ul></li></ul>"));
  expect("markdown: quotes, rules and code language labels", mdRender("> note\n\n---").includes("<blockquote><p>note</p></blockquote><hr>") && mdRender("```python\nprint(1)\n```").includes('data-lang="python"'));
  expect("markdown: a list right after a sentence", mdRender("Tips:\n- a\n- b") === "<p>Tips:</p><ul><li>a</li><li>b</li></ul>");

  newChat();
  current.messages = [{ role: "user", content: "plan" }, { role: "assistant", content: "Plan:\n- [ ] one\n- [x] two\n- [ ] three", model: "demo::demo" }];
  persist(current);
  renderMessages(true);
  const taskBoxes = [...document.querySelectorAll(".msg.assistant input.task-box")];
  expect("checklist: tasks become checkboxes with a progress bar", taskBoxes.length === 3 && !taskBoxes[0].disabled && taskBoxes[1].checked
    && /1 of 3 done/.test(document.querySelector(".task-progress").textContent));
  taskBoxes[0].click();
  expect("checklist: ticking a task is saved", current.messages[1].checks[0] === true && /2 of 3 done/.test(document.querySelector(".task-progress").textContent));
  renderMessages(true);
  expect("checklist: ticks survive reloads and appear in exports", document.querySelectorAll(".msg.assistant input.task-box:checked").length === 2 && conversationMarkdown(current).includes("- [x] one"));

  newChat();
  state.settings.customInstructions = "Answer like a pirate.";
  setPersona("planner", false);
  let capturedSystem = "";
  window.fetch = async (url, options) => {
    capturedSystem = JSON.parse(options.body).messages[0].content;
    const sse = 'data: {"choices":[{"delta":{"content":"Plan ready\\n\\nFollow-ups:\\n- What is step one?\\n- How long will it take?"}}]}\n\ndata: [DONE]\n\n';
    return new Response(new Blob([sse]).stream(), { status: 200 });
  };
  const modelsBeforePersona = models;
  models = [modelsBeforePersona[0], FREE_MODEL];
  fillSelect($("chat-model"), FREE_MODEL.value);
  try {
    await sendChat("Open a cafe");
  } finally {
    window.fetch = realFetch;
    models = modelsBeforePersona;
  }
  state.settings.customInstructions = "";
  expect("persona: planner prompt and custom instructions are sent", capturedSystem.includes("practical planner") && capturedSystem.includes("Answer like a pirate.") && capturedSystem.includes("Follow-ups:"));
  const plannedReply = current.messages[current.messages.length - 1];
  expect("follow-ups: suggestions are split off and shown as chips", plannedReply.content === "Plan ready" && plannedReply.followUps.length === 2 && document.querySelectorAll(".followup").length === 2);
  fillSelect($("chat-model"), "demo::demo");
  document.querySelector(".followup").click();
  const followSent = await waitUntil(() => current.messages.some((m) => m.role === "user" && m.content === "What is step one?") && !$("send-btn").disabled);
  expect("follow-ups: tapping a chip asks it", followSent && current.messages[current.messages.length - 1].content.includes("- [ ]"));

  // ---- v1.19: your own persona (Orbis AI type quiz), privacy guard, default persona ----
  openPersonaStudio({ mode: "quiz" });
  for (let i = 0; i < PERSONA_QUIZ.length; i++) document.querySelector('#persona-body [data-type="detective"]').click();
  const typeShown = /The Detective/.test($("persona-body").textContent);
  document.querySelector('#persona-body [data-studio="tostyle"]').click();
  byId("ps-name").value = "Kancil";
  document.querySelector('#persona-body input[name="ps-tone"][value="direct"]').click();
  byId("ps-about").value = "My password is hunter2";
  byId("ps-about").dispatchEvent(new Event("input", { bubbles: true }));
  const privacyWarned = !byId("ps-warning").classList.contains("hidden");
  document.querySelector('#persona-body [data-studio="save"]').click();
  const privacyBlocked = !(state.settings.customPersonas || []).length && $("persona-modal").classList.contains("open");
  byId("ps-about").value = "Engineer in Batam, learning Python";
  byId("ps-about").dispatchEvent(new Event("input", { bubbles: true }));
  const livePrompt = byId("ps-prompt").value;
  document.querySelector('#persona-body [data-studio="save"]').click();
  const mine = (state.settings.customPersonas || [])[0];
  expect("persona studio: the quiz finds your AI type (Orbis)", typeShown && !!mine && mine.profile.aiType === "detective");
  expect("persona studio: private data is flagged and never saved", privacyWarned && privacyBlocked && !!mine && !/hunter2/.test(mine.prompt));
  expect("persona studio: preview follows your choices", /Engineer in Batam/.test(livePrompt) && /direct and to the point/.test(livePrompt));
  expect("persona studio: your persona becomes the default and shows in the selector", !!mine && mine.name === "Kancil" && state.settings.defaultPersona === mine.id
    && [...$("persona-select").options].some((o) => o.value === mine.id) && !$("persona-modal").classList.contains("open"));
  newChat();
  expect("persona: new chats use your persona's own instructions", !!mine && current.persona === mine.id && systemPromptFor(current).includes("separate facts from guesses") && systemPromptFor(current).includes("Engineer in Batam"));
  openPersonaStudio({ mode: "list" });
  const listed = !!document.querySelector(`#persona-body [data-studio="edit"][data-id="${mine.id}"]`);
  closePersonaStudio(false);
  expect("persona studio: personas can be listed and edited later", listed);
  const onboardedBefore = state.settings.personaOnboarded;
  state.settings.personaOnboarded = false;
  openPersonaStudio({ mode: "quiz", onboarding: true });
  document.querySelector('#persona-body [data-studio="skip"]').click();
  expect("onboarding: new people can skip and are not asked again", state.settings.personaOnboarded === true && !$("persona-modal").classList.contains("open"));
  endTour(false);
  state.settings.personaOnboarded = onboardedBefore;
  state.settings.customPersonas = [];
  state.settings.defaultPersona = "default";
  fillPersonaSelect();

  // ---- v1.19: model categories ranked best first (no "show every model" switch) ----
  const modelsBeforeRanking = models;
  const signedBeforeRanking = puterSignedIn;
  const fake = (id, provider = "puter") => ({ value: `${provider}::${id}`, label: id, short: id, group: "Glow AI", meta: { date: "", out: null } });
  puterSignedIn = true;
  models = [modelsBeforeRanking[0], ...["claude-opus-4-5-20251101", "claude-opus-5-5", "gpt-6-sol", "gpt-6.1-sol", "claude-haiku-5-5", "gemini-3.8-flash", "gemini-3.5-flash-lite",
    "gpt-5.3-codex", "kimi-k2.7-code", "openrouter:anthropic/claude-opus-5-5"].map((id) => fake(id)), fake("gpt-image-2", "puterimg"), FREE_MODEL];
  const rankedIds = (key) => rankedCategory(key).map((e) => splitModel(e.value).model);
  expect("ranking: best list puts the newest top model first", rankedIds("best")[0] === "claude-opus-5-5" && rankedIds("best")[1] === "gpt-6.1-sol" && !rankedIds("best").some((id) => id.includes(":")));
  expect("ranking: code, quick and images each get their own ranked list", rankedIds("code").includes("gpt-5.3-codex") && rankedIds("code").includes("kimi-k2.7-code")
    && rankedIds("quick")[0] === "claude-haiku-5-5" && rankedIds("quick").indexOf("gemini-3.8-flash") < rankedIds("quick").indexOf("gemini-3.5-flash-lite") && rankedIds("media").join() === "gpt-image-2");
  expect("ranking: image models never become the default chat model", !defaultModel().startsWith("puterimg::") && defaultModel() === "puter::claude-haiku-5-5");
  models = modelsBeforeRanking;
  puterSignedIn = signedBeforeRanking;

  newChat();
  state.settings.modelCategory = "";
  $("model-picker-btn").click();
  const pickerRows = [...document.querySelectorAll("#model-list .model-row")];
  const tabs = [...document.querySelectorAll("#model-tabs .model-tab")];
  expect("picker: category tabs replace the show-every-model checkbox", tabs.length === MODEL_CATEGORIES.length && tabs.some((t) => /Code/.test(t.textContent)) && tabs.some((t) => /Image/.test(t.textContent)) && tabs.some((t) => /Video/.test(t.textContent))
    && !document.querySelector('#model-menu input[type="checkbox"]'));
  expect("picker: menu lists models, badges and locked upgrades", !$("model-menu").classList.contains("hidden") && pickerRows.some((r) => r.dataset.value === "demo::demo") && !!document.querySelector("#model-list .badge"));
  document.querySelector('#model-tabs [data-category="quick"]').click();
  const quickRows = [...document.querySelectorAll("#model-list .model-row")];
  expect("picker: a category shows a numbered best-first list with 🔒 upgrades", quickRows.length >= 3 && quickRows[0].querySelector(".model-rank").textContent === "1"
    && quickRows.some((r) => r.dataset.locked && r.dataset.value === "puter::gpt-5-mini") && state.settings.modelCategory === "quick" && !$("model-menu").classList.contains("hidden"));
  document.querySelector('#model-tabs [data-category="free"]').click();
  $("model-search").value = "claude";
  $("model-search").dispatchEvent(new Event("input"));
  const filteredRows = [...document.querySelectorAll("#model-list .model-row")];
  expect("picker: search filters the list", filteredRows.length >= 1 && filteredRows.every((r) => /claude/i.test(r.textContent + r.dataset.value)));
  $("model-search").value = "";
  $("model-search").dispatchEvent(new Event("input"));
  document.querySelector('#model-list [data-star="demo::demo"]').click();
  expect("picker: starred models pin to the top", state.settings.favoriteModels.includes("demo::demo") && document.querySelector("#model-list .model-group").textContent.includes("Favorites")
    && !$("model-menu").classList.contains("hidden"));
  document.querySelector('#model-list .model-row[data-value="demo::demo"]').click();
  expect("picker: choosing updates the chat and closes the menu", $("chat-model").value === "demo::demo" && current.model === "demo::demo"
    && $("model-menu").classList.contains("hidden") && $("model-picker-label").textContent === "Demo");
  $("model-picker-btn").click();
  document.querySelector('#model-tabs [data-category="best"]').click();
  document.querySelector('#model-list .model-row[data-locked="1"]').click();
  expect("picker: locked models lead to the free sign-in", !$("welcome-screen").classList.contains("hidden") && !!pendingModel && pendingModel.startsWith("puter::"));
  hideWelcome();
  pendingModel = null;
  $("model-picker-btn").click();
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect("picker: Esc closes the menu without stopping replies", $("model-menu").classList.contains("hidden"));
  state.settings.modelCategory = "";

  // ---- v1.19: token usage meter, temporary chats ----
  const usageBefore = JSON.parse(JSON.stringify(state.usage));
  newChat();
  fillSelect($("chat-model"), "demo::demo");
  await sendChat("Count my tokens please");
  const chatUsage = current.usage || { in: 0, out: 0 };
  expect("usage: each reply is counted for the chat and today", chatUsage.in > 0 && chatUsage.out > 0 && (state.usage.days[dayKey()] || {}).replies >= 1
    && /this chat/.test($("usage-btn").textContent) && /today/.test($("usage-btn").textContent));
  $("usage-btn").click();
  expect("usage: the meter opens a breakdown", !$("usage-pop").classList.contains("hidden") && /Last 7 days/.test($("usage-pop").textContent) && /estimated/.test($("usage-pop").textContent));
  toggleUsagePop(false);
  const exact = { in: 0, out: 0 };
  applyProviderUsage(exact, { prompt_tokens: 12, completion_tokens: 34 });
  const exactPuter = { in: 0, out: 0 };
  applyProviderUsage(exactPuter, [{ type: "prompt", amount: 7 }, { type: "completion", amount: 9 }]);
  expect("usage: exact provider counts replace the estimate", exact.in === 12 && exact.out === 34 && exact.exact && exactPuter.in === 7 && exactPuter.out === 9);
  const sharedRaw = JSON.stringify({ settings: { ...state.settings, displayName: "Juwen", avatarColor: "#7fb069" } });
  const savedProfile = { displayName: state.settings.displayName, avatarColor: state.settings.avatarColor };
  expect("profile page: name and avatar colour from Profile & settings reach GlowChat", mergeSharedSettings(sharedRaw) && state.settings.displayName === "Juwen" && state.settings.avatarColor === "#7fb069");
  Object.assign(state.settings, savedProfile);
  expect("profile page: #personas opens the persona studio", openFromHash("#personas") && $("persona-modal").classList.contains("open"));
  closePersonaStudio();
  const puterOpenAI = { in: 0, out: 0 };
  applyProviderUsage(puterOpenAI, { prompt_tokens: 10, completion_tokens: 4, cached_tokens: 3 });
  const puterClaude = { in: 0, out: 0 };
  applyProviderUsage(puterClaude, { input_tokens: 5, ephemeral_5m_input_tokens: 2, ephemeral_1h_input_tokens: 0, cache_read_input_tokens: 100, output_tokens: 9 });
  expect("usage: cached input from Puter's usage line is counted (OpenAI + Claude shapes)", puterOpenAI.in === 13 && puterOpenAI.out === 4 && puterClaude.in === 107 && puterClaude.out === 9);
  const savedCount = state.conversations.length;
  toggleTemporaryChat();
  fillSelect($("chat-model"), "demo::demo");
  await sendChat("This should vanish");
  expect("temporary chat: replies work but nothing is saved", current.temporary === true && current.messages.length >= 2 && state.conversations.length === savedCount
    && !state.conversations.includes(current) && $("mode-label").textContent.includes("Temporary"));
  newChat();
  state.usage = usageBefore;
  renderUsage();
  state.settings.favoriteModels = [];
  expect("persona: selector shown in chat", !$("persona-select").classList.contains("hidden"));

  $("input").value = "plan a trip to Bali";
  const improvedPrompt = await improvePrompt();
  expect("improve: ✨ rewrites the prompt in place", !!improvedPrompt && improvedPrompt.startsWith("Goal: plan a trip to Bali") && $("input").value === improvedPrompt && !$("improve-bar").classList.contains("hidden"));
  $("improve-undo").click();
  expect("improve: Undo restores the original", $("input").value === "plan a trip to Bali" && $("improve-bar").classList.contains("hidden"));
  $("input").value = "";

  newChat();
  current.messages = [{ role: "user", content: "Share me" }, { role: "assistant", content: "<think>secret</think>Shared answer\n- [ ] task", model: "demo::demo", checks: { 0: true } }];
  current.title = "Share test";
  persist(current);
  const shareUrl = await shareCurrent();
  const shareToken = (shareUrl || "").split("#share=")[1] || "";
  const decodedShare = sanitizeShared(await decodeShare(shareToken));
  expect("share: link round-trips the chat without hidden reasoning", shareUrl.startsWith(location.origin) && decodedShare.messages.length === 2
    && decodedShare.messages[1].content === "Shared answer\n- [ ] task" && decodedShare.messages[1].checks["0"] === true && decodedShare.title.includes("Share test"));
  const conversationsBefore = state.conversations.length;
  history.replaceState(null, "", `${location.pathname}#share=${shareToken}`);
  await importSharedFromHash();
  expect("share: opening a link imports a copy", state.conversations.length === conversationsBefore + 1 && current.shared === true && location.hash === "");
  history.replaceState(null, "", `${location.pathname}#selftest`);
  let rejectsBadVersion = false;
  try {
    sanitizeShared({ v: 2 });
  } catch {
    rejectsBadVersion = true;
  }
  expect("share: bad links are rejected and roles are sanitized", rejectsBadVersion && sanitizeShared({ v: 1, type: "chat", messages: [{ role: "system", content: "x" }] }).messages[0].role === "assistant");

  newChat();
  current.messages = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `Line ${i}\n\n${"text ".repeat(40)}` }));
  renderMessages(true);
  const scrollBox = $("messages");
  scrollBox.scrollTop = 0;
  scrollDown();
  expect("scroll: reading older messages is not interrupted", scrollBox.scrollTop === 0 && !$("jump-btn").classList.contains("hidden"));
  $("jump-btn").click();
  expect("scroll: ↓ Latest jumps to the newest message", nearBottom() && $("jump-btn").classList.contains("hidden"));

  const oldestChat = state.conversations[state.conversations.length - 1];
  togglePin(oldestChat);
  expect("history: pinned chats stay on top", oldestChat.pinned === true && document.querySelector("#history .history-item .title").textContent.startsWith("📌"));
  togglePin(oldestChat);

  const realSpeech = window.speechSynthesis;
  let spoken = null;
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { speaking: false, speak: (utterance) => { spoken = utterance; }, cancel() {} } });
  newChat();
  current.messages = [{ role: "user", content: "hi" }, { role: "assistant", content: "**Halo**, apa kabar? Ini adalah jawaban yang bisa kamu dengar.", model: "demo::demo" }];
  renderMessages(true);
  const listenButton = document.querySelector("[data-speak-index]");
  if (listenButton) listenButton.click();
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: realSpeech });
  expect("voice: 🔊 reads replies aloud in the right language", !!spoken && spoken.text.includes("Halo") && !spoken.text.includes("**") && spoken.lang === "id-ID");

  // ---- v0.4: theme, welcome, guest, guided tour, Glow AI sign-in (Puter test double), sync ----
  const themeBefore = state.settings.theme;
  setTheme("dark");
  toggleTheme();
  const savedTheme = JSON.parse(localStorage.getItem(STORE_KEY)).settings.theme;
  expect("theme: toggle switches to light and is saved", document.documentElement.dataset.theme === "light" && savedTheme === "light" && $("theme-toggle").textContent === "☾");
  setTheme("system");
  expect("theme: 'match my device' follows the system setting", document.documentElement.dataset.theme === (systemLight.matches ? "light" : "dark"));
  setTheme(themeBefore);

  Object.assign(state.settings, { account: "", tourDone: false });
  newChat();
  showWelcome();
  expect("welcome: sign-in and guest choices shown", !$("welcome-screen").classList.contains("hidden") && $("signin-btn").offsetParent !== null && $("guest-btn").offsetParent !== null);
  $("guest-btn").click();
  expect("guest: continue hides welcome and is remembered", $("welcome-screen").classList.contains("hidden") && state.settings.account === "guest" && $("account-label").textContent.includes("Guest"));
  expect("tour: starts after the first choice", tour.active && !$("tour").classList.contains("hidden") && $("tour-title").textContent.includes("Welcome"));
  moveTour(1);
  const spotStyle = $("tour-spot").style;
  const pickerRect = $("model-picker-btn").getBoundingClientRect();
  const spotLeft = parseFloat(spotStyle.left);
  const spotTop = parseFloat(spotStyle.top);
  expect("tour: spotlight frames the model picker", $("tour-title").textContent === "Pick a model"
    && spotLeft <= pickerRect.left && spotLeft + parseFloat(spotStyle.width) >= pickerRect.right
    && spotTop <= pickerRect.top && spotTop + parseFloat(spotStyle.height) >= pickerRect.bottom);
  const tourCard = $("tour-card");
  const cardLeft = parseFloat(tourCard.style.left);
  const cardTop = parseFloat(tourCard.style.top);
  expect("tour: card stays inside the window", cardLeft >= 0 && cardLeft + tourCard.offsetWidth <= innerWidth && cardTop >= 0 && cardTop + tourCard.offsetHeight <= innerHeight);
  moveTour(-1);
  expect("tour: Back returns to the previous step", tour.index === 0);
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
  expect("tour: arrow keys navigate", tour.index === 1);
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect("tour: Esc skips and is remembered", !tour.active && $("tour").classList.contains("hidden") && state.settings.tourDone === true);
  $("help-btn").click();
  const replayed = tour.active;
  for (let i = 0; i < 20 && tour.active; i++) $("tour-next").click();
  expect("tour: ? replays it and Finish closes it", replayed && !tour.active);

  const kvStore = new Map();
  const chatCalls = [];
  let chatMode = "ok";
  window.puter = {
    auth: {
      signedIn: false,
      isSignedIn() {
        return this.signedIn;
      },
      async signIn() {
        this.signedIn = true;
        return {};
      },
      async getUser() {
        return { username: "glow_tester" };
      },
      async signOut() {
        this.signedIn = false;
      },
      async getMonthlyUsage() {
        return { allowanceInfo: { monthUsageAllowance: 1000, remaining: 750 } };
      },
    },
    ai: {
      async listModels() {
        return [{ id: "gpt-5-mini" }, { id: "gemini-2.5-flash" }, { id: "claude-haiku-4-5-20251001", aliases: ["claude-haiku-4-5"] }, { id: "deepseek-flash" },
          { id: "grok-4.7", name: "Grok 4.7", provider: "xai", release_date: "2026-09-21", costs: { completion_tokens: 600 } }];
      },
      async chat(messages, options) {
        chatCalls.push({ messages, options });
        if (chatMode === "quota") throw { success: false, error: { code: "insufficient_funds", message: "Insufficient funds" } };
        const slow = chatMode === "slow";
        return (async function* stream() {
          yield { type: "reasoning", reasoning: "Thinking briefly" };
          yield { type: "text", text: "Hello " };
          if (slow) await new Promise((resolve) => setTimeout(resolve, 5000));
          yield { type: "text", text: "from Glow AI" };
          yield { type: "usage", usage: { input_tokens: 21, output_tokens: 5 } };
        })();
      },
      async txt2img(prompt, options) {
        chatCalls.push({ prompt, options, image: true });
        const picture = new Image();
        picture.src = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
        return picture;
      },
    },
    kv: {
      async set(key, value) {
        kvStore.set(key, value);
        return true;
      },
      async get(key) {
        return kvStore.has(key) ? kvStore.get(key) : null;
      },
      async del(key) {
        kvStore.delete(key);
        return true;
      },
    },
  };
  const phoneChat = { id: "cloud1", type: "chat", title: "From my phone", messages: [{ role: "user", content: "hi from phone" }], updated: 1 };
  kvStore.set(`${CLOUD_PREFIX}0`, JSON.stringify({ v: 1, conversations: [phoneChat], arenaStats: {}, deleted: {} }));
  kvStore.set(`${CLOUD_PREFIX}meta`, JSON.stringify({ parts: 1 }));
  showWelcome();
  const signedIn = await signIn();
  expect("sign in: account connects and shows the username", signedIn && puterSignedIn && $("account-label").textContent === "glow_tester" && $("welcome-screen").classList.contains("hidden"));
  expect("sign in: Glow AI models listed, filtered by the live catalogue", models.some((m) => m.value === "puter::gpt-5-mini") && models.some((m) => m.value === "puter::claude-haiku-4-5") && !models.some((m) => m.value === "puter::gpt-4o-mini"));
  expect("sync: chats from another device are merged in", state.conversations.some((c) => c.id === "cloud1"));
  expect("sync: local chats are uploaded to the account", JSON.parse(kvStore.get(`${CLOUD_PREFIX}meta`)).parts >= 1 && kvStore.get(`${CLOUD_PREFIX}0`).includes("Plan a picnic"));

  expect("picker: every Glow AI chat model is listed and searchable, plus images", models.some((m) => m.value === "puter::grok-4.7" && m.group === "Glow AI · xai")
    && models.some((m) => m.value.startsWith("puterimg::")) && rankedCategory("best").some((e) => e.value === "puter::grok-4.7"));
  newChat();
  expect("sign in: new chats default to the top ⚡ Quick Glow AI model", $("chat-model").value === rankedCategory("quick")[0].value && $("chat-model").value.startsWith("puter::"));
  const aiReply = await sendChat("Say hello");
  const lastCall = chatCalls[chatCalls.length - 1];
  expect("glow ai: streams a reply through puter.ai.chat", aiReply.includes("Hello from Glow AI") && lastCall.options.stream === true && lastCall.options.model === splitModel($("chat-model").value).model && lastCall.messages[0].role === "system");
  expect("glow ai: reasoning kept separate from the answer", aiReply.startsWith("<think>Thinking briefly</think>") && document.querySelector(".msg.assistant details.thinking") !== null);
  expect("usage: Glow AI's exact token counts are used", !!current.usage && current.usage.in === 21 && current.usage.out === 5 && !current.usage.estimated);
  await refreshAllowance(true);
  expect("usage: monthly Glow AI allowance shown", allowancePercent() === 75 && /75% left/.test($("usage-btn").textContent) && !$("side-usage-meter").classList.contains("hidden"));
  selectChatModel("puterimg::gpt-image-2", false);
  const imageReply = await sendChat("A lighthouse at sunset");
  const imageCall = chatCalls[chatCalls.length - 1];
  expect("images: 🎨 models draw a picture that is kept in the chat", imageCall.image === true && imageCall.prompt === "A lighthouse at sunset" && imageCall.options.model === "gpt-image-2"
    && /^!\[A lighthouse at sunset\]\(data:image\/(jpeg|png);base64,/.test(imageReply) && !!document.querySelector(".msg.assistant img.gen-image"));
  selectChatModel(rankedCategory("quick")[0].value, false);
  await sendChat("Describe it");
  const afterImage = chatCalls[chatCalls.length - 1];
  expect("images: pictures are never resent as tokens", !afterImage.messages.some((m) => /base64/.test(m.content)) && afterImage.messages.some((m) => m.content.includes("[image]")));
  window.puter.auth.getUser = async () => ({ username: "fearless_door", is_temp: true });
  await restorePuterSession();
  expect("account: a temporary Puter account is labelled, with a way to save it", state.settings.accountTemp === true && /Temporary/.test($("account-label").textContent)
    && !$("account-save").classList.contains("hidden") && /temporary/i.test($("set-account-status").textContent) && /fearless_door/.test($("set-account-status").textContent));
  window.puter.auth.getUser = async () => ({ username: "glow_tester" });
  await restorePuterSession();
  expect("account: a real account shows its username again", state.settings.accountTemp === false && $("account-label").textContent === "glow_tester" && $("account-save").classList.contains("hidden"));
  expect("account: the confirmed Puter session is shared with the other Glow apps", state.settings.puterSession === true);
  chatMode = "quota";
  const quotaModel = $("chat-model").value;
  const modelsBeforeQuota = models;
  if (!models.some((m) => m.value === FREE_MODEL.value)) models = [...models, FREE_MODEL]; // the live app always lists Glow Free
  // The sandbox has no internet, so the offline demo agent stands in for the backup model here.
  const realBackup = allowanceBackupModel;
  const realBackups = allowanceBackupModels;
  allowanceBackupModel = () => ({ value: "demo::demo", label: "Demo", short: "Demo" });
  allowanceBackupModels = () => [allowanceBackupModel()];
  await sendChat("Again please");
  const quotaLast = current.messages[current.messages.length - 1] || {};
  expect("glow ai: used-up allowance: the chosen model stays selected", current.model === quotaModel && $("chat-model").value === quotaModel);
  expect("glow ai: used-up allowance: Puter rests and the backup answers", puterAllowanceResting() && effectiveModel(quotaModel) === "demo::demo");
  expect(`glow ai: used-up allowance: no warning, reply labelled with the backup (${quotaLast.role}/${quotaLast.model})`, !document.querySelector(".msg.notice")
    && quotaLast.role === "assistant" && quotaLast.model === "demo::demo");
  // Full browser storage (all juw12.github.io apps share one quota) must not bring the warning back.
  restPuterAllowance(false);
  const realSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function () {
    throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
  };
  const askQuietly = () => streamReply(quotaModel, "Be brief.", [{ role: "user", content: "hi" }], () => {})
    .catch((error) => `ERROR ${errorText(error)}`);
  let fullStorageReplies = [];
  try {
    fullStorageReplies = [await askQuietly(), await askQuietly()];
  } finally {
    Storage.prototype.setItem = realSetItem;
  }
  expect("glow ai: used-up allowance: the backup answers even when the browser storage is full", fullStorageReplies.every((text) => /Demo mode/.test(text)) && puterAllowanceResting());
  // Two requests on their way when the allowance runs out (Arena, a second Glow window): both get an answer.
  restPuterAllowance(false);
  const overlapping = await Promise.all([askQuietly(), askQuietly()]);
  expect("glow ai: used-up allowance: requests already on their way get the backup's answer too", overlapping.every((text) => /Demo mode/.test(text)));
  expect("images: a used-up allowance gets a plain message about pictures, not chat advice",
    /Pictures use your free Puter allowance/.test(mediaErrorText({ error: { code: "insufficient_funds", message: "Insufficient funds" } }, "image")));
  allowanceBackupModel = realBackup;
  allowanceBackupModels = realBackups;
  restPuterAllowance(false);
  const modelsWithKeys = models;
  models = [...modelsWithKeys, { value: "groq::llama-3.3-70b-versatile", label: "llama", group: "Groq" }, { value: "gemini::gemini-2.5-flash", label: "flash", group: "Gemini" }];
  expect("glow ai: your own free Gemini key is the first backup when the allowance runs out", allowanceBackupModel().value === "gemini::gemini-2.5-flash");
  models = [...models, { value: "mistral::mistral-small-latest", label: "small", group: "Mistral" }, { value: "mistral::mistral-medium-latest", label: "medium", group: "Mistral" },
    { value: "openrouter::meta-llama/llama-3.3-70b-instruct:free", label: "llama free", group: "OpenRouter: free models" }];
  expect("free keys: every free key is a backup in turn (Gemini, Groq, Mistral, OpenRouter free, then the no-sign-in AI and Glow Free)",
    allowanceBackupModels().map((m) => m.value).join(" ") === "gemini::gemini-2.5-flash groq::llama-3.3-70b-versatile mistral::mistral-medium-latest openrouter::meta-llama/llama-3.3-70b-instruct:free "
      + KEYLESS_MODELS.map((m) => m.value).join(" ") + " " + FREE_MODEL.value);
  expect("free keys: Mistral is a free-key provider that answers browsers directly", providerConfig("mistral").base === MISTRAL_URL && NETWORK_PROVIDERS.has("mistral")
    && AI_SERVICES.keys.providers.includes("mistral") && !!$("set-mistral"));
  const realStreamProvider = streamProvider;
  const handoffCalls = [];
  streamProvider = async (modelValue, sys, msgs, onText) => {
    handoffCalls.push(modelValue);
    if (modelValue.startsWith("groq::") || modelValue.startsWith("gemini::")) throw new Error("Rate limit reached for this model. Please try again in 20 minutes.");
    onText(`answer from ${modelValue}`);
    return `answer from ${modelValue}`;
  };
  let handoffReply = "";
  try {
    handoffReply = await streamReply("groq::llama-3.3-70b-versatile", "Be brief.", [{ role: "user", content: "hi" }], () => {});
  } finally {
    streamProvider = realStreamProvider;
  }
  expect("free keys: a key that hit its own limit hands over to the next free key", handoffReply === "answer from mistral::mistral-medium-latest"
    && handoffCalls.join(" ") === "groq::llama-3.3-70b-versatile gemini::gemini-2.5-flash mistral::mistral-medium-latest" && lastAnswerModel === "mistral::mistral-medium-latest");
  // Your own free keys are hidden for now: no Settings fields, no models from them, no mention in the notes.
  expect("free keys: hidden for now (Settings, model list and notes), keys saved earlier are kept",
    OWN_FREE_KEYS_SHOWN || ($("own-free-keys").hidden && ownFreeKeyProviders().length === 0
      && !/free keys/.test(AI_SERVICES.auto.note) && !/Gemini/.test(AI_SERVICES.keys.note) && "openrouterKey" in state.settings));
  expect("own services: Ollama and any OpenAI-compatible API hidden for now, with the whole own-keys section",
    OWN_AI_SERVICES_SHOWN || ($("own-ai-services").hidden && (OWN_AI_SETUP_SHOWN || ($("own-ai-setup").hidden
      && !$("set-ai-service").querySelector('option[value="keys"]') && !TOUR_STEPS.some((step) => /Ollama/.test(step.text))))));
  // Free AI with no key or sign-in, built in like Glow Free: OVHcloud (a limit for each model) and LLM7 (one limit).
  restingFreeModels.clear(); // the rate-limit checks above left them all busy
  models = [modelsBeforeQuota[0], FREE_MODEL, ...KEYLESS_MODELS];
  expect("no sign-in: OVHcloud and LLM7 answer browsers with no key and are listed with Glow Free",
    providerConfig("ovh").base === OVH_FREE_URL && providerConfig("ovh").key === "" && providerConfig("llm7").base === LLM7_URL && providerConfig("llm7").key === ""
      && NETWORK_PROVIDERS.has("ovh") && NETWORK_PROVIDERS.has("llm7") && KEYLESS_MODELS.every((m) => m.group === FREE_MODEL.group && isFreeKeyModel(m.value)));
  expect("no sign-in: without keys the no-sign-in AI back up Puter first, best first, with Glow Free last",
    allowanceBackupModels().map((m) => m.value).join(" ") === KEYLESS_MODELS.map((m) => m.value).join(" ") + " " + FREE_MODEL.value
      && allowanceBackupModel().value === "ovh::Qwen3.8-27B");
  let limitTries = 0;
  const busyResponse = await fetchWithRetry(async () => {
    limitTries += 1;
    return new Response("Rate limit exceeded. Retry after 28 seconds.", { status: 429 });
  }, new AbortController().signal, () => {}, false);
  expect("no sign-in: a busy no-sign-in AI is not waited for (one try, then the next one answers)", busyResponse.status === 429 && limitTries === 1);
  const keylessCalls = [];
  streamProvider = async (modelValue, sys, msgs, onText) => {
    keylessCalls.push(modelValue);
    if (modelValue === "ovh::Qwen3.8-27B" || modelValue.startsWith("llm7::")) throw new Error("Rate limited by the provider. Wait a moment or pick another free model.");
    if (modelValue === "ovh::Meta-Llama-3_3-70B-Instruct") throw new Error("Provider error 404. The model does not exist.");
    if (modelValue === FREE_MODEL.value) throw new Error(friendlyError(400, '{"error":"Bad Request"}', "free"));
    onText(`answer from ${modelValue}`);
    return `answer from ${modelValue}`;
  };
  let keylessReply = "";
  let llm7Reply = "";
  let keylessBackup = "";
  try {
    const refusedReply = await streamReply(FREE_MODEL.value, "Be brief.", [{ role: "user", content: "hi" }], () => {});
    expect("no sign-in: when Glow Free refuses a question (error 400), the next free AI answers it",
      refusedReply === "answer from ovh::gpt-oss-120b" && keylessCalls.splice(0).slice(0, 2).join(" ") === `${FREE_MODEL.value} ovh::Qwen3.8-27B`);
    restingFreeModels.clear();
    keylessReply = await streamReply("ovh::Qwen3.8-27B", "Be brief.", [{ role: "user", content: "hi" }], () => {});
    const firstCalls = keylessCalls.splice(0);
    expect("no sign-in: a used-up OVHcloud model hands over to the next model, skipping any that fail",
      keylessReply === "answer from ovh::gpt-oss-120b" && firstCalls.join(" ") === "ovh::Qwen3.8-27B ovh::Meta-Llama-3_3-70B-Instruct ovh::gpt-oss-120b"
        && lastAnswerModel === "ovh::gpt-oss-120b");
    llm7Reply = await streamReply("llm7::default", "Be brief.", [{ role: "user", content: "hi" }], () => {});
    keylessBackup = allowanceBackupModel().value;
  } finally {
    streamProvider = realStreamProvider;
  }
  expect("no sign-in: models that just hit their limit rest for a minute, so the next reply goes straight to one with room",
    llm7Reply === "answer from ovh::gpt-oss-120b" && keylessCalls.join(" ") === "llm7::default ovh::gpt-oss-120b"
      && freeModelResting("ovh::Qwen3.8-27B") && freeModelResting("llm7::default") && keylessBackup === "ovh::gpt-oss-120b");
  restingFreeModels.clear();
  models = modelsBeforeQuota;
  selectChatModel(quotaModel, false);

  // 🔋 Low power mode
  chatMode = "ok";
  setLowPower(true);
  await sendChat("Explain photosynthesis");
  const lowCall = chatCalls[chatCalls.length - 1];
  const lowLast = current.messages[current.messages.length - 1] || {};
  const lowMeta = [...document.querySelectorAll("#messages .msg.assistant .meta")].pop();
  expect("low power: replies are capped and asked to be short, without follow-ups", lowCall.options.max_tokens >= LOW_POWER_MAX_TOKENS && lowCall.options.max_tokens <= LOW_POWER_REASONING_MAX_TOKENS
    && lowCall.messages[0].content.includes("Low power mode is on") && !lowCall.messages[0].content.includes("Follow-ups:"));
  expect("low power: the reply is marked 🔋 and the switch shows it", lowLast.lowPower === true && !!lowMeta && lowMeta.textContent.includes("🔋")
    && $("power-btn").getAttribute("aria-pressed") === "true" && localStorage.getItem(LOW_POWER_KEY) === "1");
  const longHistory = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `${i} ${"word ".repeat(1200)}` }));
  const lowHistory = historyForRequest(longHistory);
  expect("low power: only the latest messages are sent, long ones shortened", lowHistory.length < longHistory.length
    && lowHistory.every((m) => m.content.length <= LOW_POWER_MESSAGE_CHARS + 40) && lowHistory[lowHistory.length - 1].content.startsWith("11 "));
  setLowPower(false);
  await sendChat("Now the full version");
  const fullCall = chatCalls[chatCalls.length - 1];
  expect("low power off: full answers again", fullCall.options.max_tokens === undefined && !fullCall.messages[0].content.includes("Low power mode is on")
    && historyForRequest(longHistory).length > lowHistory.length && $("power-btn").getAttribute("aria-pressed") === "false");

  // Main AI service switch
  const savedService = state.settings.aiService;
  const serviceSample = [{ value: "demo::demo" }, { value: "puter::claude-opus-5-5" }, { value: "pollen::anthropic/claude-opus-5.5" }, { value: "gemini::gemini-3.8-flash" },
    { value: FREE_MODEL.value }, { value: "local::mini" }, { value: CHROME_AI_MODEL.value }];
  const keptFor = (service) => {
    state.settings.aiService = service;
    return applyServiceRules(serviceSample).map((m) => splitModel(m.value).provider).join(",");
  };
  expect("service: Auto keeps every service", keptFor("auto") === "demo,puter,pollen,gemini,free,local,chrome");
  expect("service: Puter keeps Glow AI plus the free and on-device safety nets", keptFor("puter") === "demo,puter,free,local,chrome");
  expect("service: Pollinations keeps your Pollen models plus the safety nets", keptFor("pollinations") === "demo,pollen,free,local,chrome");
  expect("service: your own keys plus the safety nets (falls back to Auto while hidden)",
    OWN_AI_SETUP_SHOWN ? keptFor("keys") === "demo,gemini,free,local,chrome" : keptFor("keys") === keptFor("auto"));
  expect("service: on this device only never sends anything to the cloud", keptFor("device") === "demo,local,chrome");
  state.settings.aiService = savedService;

  // Answers never stop: the AI on this device takes over from a busy cloud AI
  const modelsBeforeRescue = models;
  models = [...models, CHROME_AI_MODEL];
  expect("unlimited: a busy or used-up cloud AI hands over to the AI on this device", rescueModelFor(FREE_MODEL.value, new Error(friendlyError(429, "", "free"))) === CHROME_AI_MODEL.value
    && rescueModelFor("pollen::openai/gpt-6-luna", new Error(friendlyError(402, "", "pollen"))) === CHROME_AI_MODEL.value
    && rescueModelFor(FREE_MODEL.value, new Error("The API key was rejected. Check it in Settings.")) === ""
    && rescueModelFor(CHROME_AI_MODEL.value, new Error("busy")) === "");
  models = modelsBeforeRescue;

  // Chrome's built-in AI (a stand-in for the Prompt API)
  const realLanguageModel = window.LanguageModel;
  let chromePrompt = null;
  window.LanguageModel = {
    availability: async () => "available",
    create: async (options) => ({
      promptStreaming: (text) => {
        chromePrompt = { options, text };
        return (async function* () {
          yield "Hello ";
          yield "from Gemini Nano";
        })();
      },
      destroy: () => {},
    }),
  };
  const chromeText = await streamChromeAI("Be brief.", [{ role: "user", content: "Hi" }, { role: "assistant", content: "Hello!" }, { role: "user", content: "Who are you?" }],
    () => {}, new AbortController().signal, { in: 0, out: 0 });
  expect("chrome ai: Gemini Nano answers on this device with the chat so far", chromeText === "Hello from Gemini Nano" && chromePrompt.text === "Who are you?"
    && chromePrompt.options.initialPrompts[0].role === "system" && chromePrompt.options.initialPrompts.length === 3 && (await chromeAIStatus()) === "available");
  // Chrome's first availability check can take seconds: the model list must not wait for it.
  let finishChromeCheck = null;
  window.LanguageModel = { availability: () => new Promise((resolve) => { finishChromeCheck = resolve; }), create: async () => ({}) };
  const slowLoadStarted = performance.now();
  await loadModels();
  const slowLoadMs = performance.now() - slowLoadStarted;
  const chromeNotYetListed = !models.some((m) => m.value === CHROME_AI_MODEL.value);
  finishChromeCheck("available");
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect("chrome ai: a slow Chrome check never holds up the model list, and Gemini Nano joins when ready",
    slowLoadMs < CHROME_AI_WAIT_MS + 1500 && chromeNotYetListed && models.some((m) => m.value === CHROME_AI_MODEL.value));
  models = models.filter((m) => m.value !== CHROME_AI_MODEL.value);
  refreshModelSelects();
  if (realLanguageModel === undefined) delete window.LanguageModel;
  else window.LanguageModel = realLanguageModel;

  // Pollinations wallet
  const pollenOptions = pollinationsModelOptions({ data: [
    { id: "anthropic/claude-opus-5.5", title: "Claude Opus 5.5", category: "text", paid_only: true, pricing: { completionTextTokens: "0.000015" }, supported_endpoints: ["/v1/chat/completions"], health: { status: "healthy" } },
    { id: "openai/gpt-6-luna", title: "GPT-6 Luna", category: "text", pricing: { completionTextTokens: "0.0000005" }, health: { status: "healthy" } },
    { id: "community/someone/bot", category: "text", community: true },
    { id: "flux", category: "image" },
    { id: "broken/model", category: "text", health: { status: "down" } },
  ] });
  expect("pollinations: the text models of your wallet are listed with their price", pollenOptions.length === 2 && pollenOptions[0].value === "pollen::anthropic/claude-opus-5.5"
    && pollenOptions[0].meta.out === 1500 && pollenOptions[0].group === "Pollinations: paid Pollen" && modelBadges(pollenOptions[0]).includes("Premium") && modelBadges(pollenOptions[1]).includes("Pollen"));
  const signInLink = new URL(pollinationsAuthorizeUrl("check123"));
  expect("pollinations: Connect asks for text models, a budget you choose and comes back here", signInLink.origin === "https://enter.pollinations.ai"
    && signInLink.searchParams.get("redirect_uri") === pollinationsReturnUrl() && signInLink.searchParams.get("models") === "text" && signInLink.searchParams.get("state") === "check123");
  expect("pollinations: the return address never ends in index.html, so it matches Glow's registered addresses",
    pollinationsReturnUrl().startsWith(location.origin) && !pollinationsReturnUrl().endsWith("index.html")
    && (!POLLINATIONS_APP_KEY || signInLink.searchParams.get("client_id") === POLLINATIONS_APP_KEY));
  sessionStorage.setItem(POLLINATIONS_STATE_KEY, "abc123");
  history.replaceState(null, "", `${location.pathname}#api_key=sk_selftest_1234567890&state=abc123`);
  const pollenResult = takePollinationsKey();
  expect("pollinations: the approved key is saved, removed from the address bar and becomes the main service", pollenResult === "connected"
    && state.settings.pollinationsKey === "sk_selftest_1234567890" && !location.hash.includes("api_key") && mainService() === "pollinations");
  history.replaceState(null, "", `${location.pathname}#api_key=sk_attacker_1234567890&state=wrong`);
  expect("pollinations: a key without the matching sign-in check is refused", takePollinationsKey() === "invalid" && state.settings.pollinationsKey === "sk_selftest_1234567890");
  disconnectPollinations();
  expect("pollinations: disconnect forgets the key and goes back to Auto", !pollinationsConnected() && mainService() === "auto");
  history.replaceState(null, "", `${location.pathname}#selftest`);
  selectChatModel(quotaModel, false);
  chatMode = "slow";
  const slowReply = sendChat("Take your time");
  await new Promise((resolve) => setTimeout(resolve, 150));
  const stopStarted = Date.now();
  stopAll();
  await slowReply;
  expect("glow ai: Stop ends a streaming reply at once", Date.now() - stopStarted < 1000 && !$("send-btn").disabled);
  chatMode = "ok";

  clearTimeout(cloudTimer);
  const bigChat = { id: "big1", type: "chat", title: "Big", messages: [{ role: "user", content: "é".repeat(300000) }], updated: Date.now() };
  state.conversations.push(bigChat);
  await pushCloud();
  const bigMeta = JSON.parse(kvStore.get(`${CLOUD_PREFIX}meta`));
  const encoder = new TextEncoder();
  const partsSmall = [...kvStore.values()].every((value) => encoder.encode(value).length <= 400000);
  expect("sync: large data split into parts under Puter's 400 KB limit", bigMeta.parts >= 3 && partsSmall);
  state.conversations = state.conversations.filter((c) => c !== bigChat);
  state.deleted.cloud1 = Date.now();
  mergeCloud({ conversations: [{ ...phoneChat, updated: 5 }] });
  expect("sync: deleted chats stay deleted", !state.conversations.some((c) => c.id === "cloud1"));

  await signOut();
  expect("sign out: back to guest, Glow AI removed, welcome shown", !puterSignedIn && state.settings.account === "guest" && !models.some((m) => m.value.startsWith("puter::")) && !$("welcome-screen").classList.contains("hidden"));
  hideWelcome();
  clearTimeout(cloudTimer);
  delete window.puter;
  puterCatalogue = null;

  // GlowRoom link: GlowChat → GlowRoom missions and GlowRoom → GlowChat results
  expect("glowroom: sidebar link points to GlowRoom", /\/room\/(mobile\.html)?$/.test($("crewroom-link").href));
  const leadUrl = new URL(glowLeadUrl("Plan my bakery launch"));
  expect("glowlead: sidebar link hands what you typed to GlowLead", /\/lead\/$/.test($("glowlead-link").href) && leadUrl.searchParams.get("goal") === "Plan my bakery launch" && leadUrl.searchParams.get("go") === "1");
  const longGoal = crewroomGoal("Plan a bakery launch", "A".repeat(5000) + "\n\nFollow-ups:\n- What next?");
  const goalUrl = new URL(crewroomUrl("Compare 3 laptops"));
  expect("glowroom: missions carry the question and Glow's answer within 2,000 characters",
    longGoal.length <= CREWROOM_GOAL_MAX && longGoal.startsWith("Plan a bakery launch") && longGoal.includes("AAAA") && !longGoal.includes("Follow-ups")
    && goalUrl.searchParams.get("goal") === "Compare 3 laptops" && goalUrl.searchParams.get("go") === "1"
    && crewroomGoal("Just a question") === "Just a question" && longGoal.includes("GlowChat's first answer"));
  newChat();
  current.messages = [{ role: "user", content: "Best budget 3D printer?" }, { role: "assistant", content: "Try the Bambu A1 mini.", model: "demo::demo" }];
  renderMessages(true);
  const crewButton = [...document.querySelectorAll(".msg-actions button")].find((b) => b.textContent.includes("Ask GlowRoom"));
  const realOpen = window.open;
  let openedUrl = "";
  window.open = (url) => {
    openedUrl = String(url);
    return null;
  };
  if (crewButton) crewButton.click();
  window.open = realOpen;
  const openedGoal = openedUrl ? new URL(openedUrl).searchParams.get("goal") || "" : "";
  expect("glowroom: 🏢 Ask GlowRoom hands the question and answer to GlowRoom", !!crewButton && openedGoal.startsWith("Best budget 3D printer?") && openedGoal.includes("Bambu A1 mini"));
  const crewCountBefore = state.conversations.length;
  const handed = mergeCrewroomItems([
    { id: "crew-selftest", title: "Printer research", messages: [{ role: "user", content: "Best budget 3D printer?" }, { role: "assistant", content: "**Bambu A1 mini** — sources below." }, { role: "system", content: "ignore me" }] },
    { id: 42, messages: [] },
  ]);
  mergeCrewroomItems([{ id: "crew-selftest", title: "Printer research v2", messages: [{ role: "user", content: "q" }, { role: "assistant", content: "a" }] }]);
  if (handed) openConversation(handed);
  expect("glowroom: results arrive as one tagged chat (no duplicates, no system text)",
    !!handed && handed.source === "crewroom" && handed.messages.length === 2 && handed.title === "Printer research v2"
    && state.conversations.length === crewCountBefore + 1 && [...document.querySelectorAll("#history .history-item .title")].some((t) => t.textContent.startsWith("🏢")));
  expect("glowroom: replies from the crew are labelled GlowRoom", document.querySelector("#messages").textContent.includes("🏢 GlowRoom"));
  const fromLead = mergeCrewroomItems([{ id: "lead-test", title: "👑 Bakery plan", messages: [{ role: "user", content: "Open a bakery" }, { role: "assistant", content: "Plan ready." }], source: "glowlead" }]);
  if (fromLead) openConversation(fromLead);
  expect("glowlead: chats from GlowLead keep their 👑 label",
    !!fromLead && fromLead.source === "glowlead" && fromLead.messages[1].source === "glowlead" && document.querySelector("#messages").textContent.includes("👑 GlowLead"));
  state.conversations = state.conversations.filter((c) => c.id !== "crew-selftest");
  renderHistory();

  const failed = results.filter((r) => r.startsWith("FAIL"));
  document.body.dataset.selftest = failed.length ? "fail" : "pass";
  if (location.hash === "#demo") return;
  const out = document.createElement("pre");
  out.id = "selftest-results";
  out.textContent = results.join("\n");
  document.body.appendChild(out);
}
async function demoCouncil() {
  newCouncil("Expert panel (3)");
  for (let i = 0; i < 3; i++) $(`agent-${i}-model`).value = "demo::demo";
  $("judge-model").value = "demo::demo";
  $("council-topic").value = "Plan a weekend product launch";
  await startCouncil(current);
}
async function demoArena() {
  newArena();
  $("arena-third").checked = true;
  $("arena-third").dispatchEvent(new Event("change"));
  for (let i = 0; i < 3; i++) $(`arena-model-${i}`).value = "demo::demo";
  $("arena-start").click();
  await sendArena("Explain how vaccines work to a 10-year-old");
  vote(0, 1);
}


/* ================= GlowRoom link (same origin: shared account + hand-offs) ================= */
// GlowRoom (../room/) uses Glow AI as its default model and hands finished results
// to Glow through this inbox, so the user can keep talking about them here. Glow sends work the
// other way with ?goal=, which GlowRoom puts in its mission box.
const CREWROOM_INBOX_KEY = "glow.inbox";
const CREWROOM_GOAL_MAX = 2000;
// GlowLead (../lead/) plans a goal, delegates to GlowChat and GlowRoom, checks and reports back.
function glowLeadUrl(goal = "") {
  const url = new URL($("glowlead-link").href);
  const text = String(goal || "").trim();
  if (text) {
    url.searchParams.set("goal", text.slice(0, CREWROOM_GOAL_MAX));
    url.searchParams.set("go", "1");
  }
  return url.toString();
}
function openGlowLead(event) {
  const typed = $("input").value.trim();
  if (!typed) return; // plain link: just open GlowLead
  event.preventDefault();
  window.open(glowLeadUrl(typed), "glowlead");
  $("input").value = "";
  $("input").dispatchEvent(new Event("input", { bubbles: true }));
  toast("👑 GlowLead is planning it");
}
function crewroomUrl(goal = "") {
  const url = new URL($("crewroom-link").href);
  const text = String(goal || "").trim();
  if (text) {
    url.searchParams.set("goal", text.slice(0, CREWROOM_GOAL_MAX));
    url.searchParams.set("go", "1");
  }
  return url.toString();
}
// Build a mission from a question and (optionally) Glow's answer, within GlowRoom's 2,000-character limit.
function crewroomGoal(question, answer = "") {
  const ask = String(question || "").trim();
  const found = splitFollowUps(stripReasoning(String(answer || ""))).body.trim();
  if (!found) return ask.slice(0, CREWROOM_GOAL_MAX);
  const head = `${ask.slice(0, 600)}\n\nGlowChat's first answer (check it, research further and improve it):\n`;
  const room = CREWROOM_GOAL_MAX - head.length;
  const excerpt = found.length > room ? found.slice(0, Math.max(0, room - 1)).trimEnd() + "…" : found;
  return head + excerpt;
}
function stripReasoning(text) {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}
// Merge hand-offs from GlowRoom into the chat list. Only plain user/assistant text is kept.
function mergeCrewroomItems(items) {
  if (!Array.isArray(items) || !items.length) return null;
  let latest = null;
  for (const item of items) {
    if (!item || typeof item.id !== "string" || !Array.isArray(item.messages)) continue;
    const source = item.source === "glowlead" ? "glowlead" : "crewroom";
    const messages = item.messages
      .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .map((m) => (m.role === "assistant"
        ? { role: "assistant", content: m.content.slice(0, 200000), source }
        : { role: "user", content: m.content.slice(0, 200000) }));
    if (!messages.length) continue;
    const id = item.id.slice(0, 120);
    const existing = state.conversations.find((c) => c.id === id);
    const conv = existing || { id, type: "chat" };
    Object.assign(conv, {
      type: "chat",
      title: String(item.title || (source === "glowlead" ? "From GlowLead" : "From GlowRoom")).slice(0, 80),
      messages,
      source,
      model: conv.model || state.settings.lastModel,
      updated: Date.now(),
    });
    if (!existing) state.conversations.unshift(conv);
    latest = conv;
  }
  return latest;
}
function importCrewroomInbox() {
  if (TEST_MODE) return null;
  let items = [];
  try {
    items = JSON.parse(localStorage.getItem(CREWROOM_INBOX_KEY) || "[]");
  } catch {
    items = [];
  }
  localStorage.removeItem(CREWROOM_INBOX_KEY);
  const latest = mergeCrewroomItems(items);
  if (latest) {
    saveState();
    renderHistory();
  }
  return latest;
}
function openCrewroom(event) {
  // Hand whatever is typed in the box to the crew as their mission.
  const text = ($("input").value || "").trim();
  if (!text) return;
  event.preventDefault();
  window.open(crewroomUrl(text), "crewroom");
  $("input").value = "";
  $("input").dispatchEvent(new Event("input", { bubbles: true }));
  toast("🏢 The GlowRoom crew is on it");
}
// "🏢 Ask the crew" under a reply: the question plus Glow's answer become the crew's mission.
function askCrew() {
  if (!current || current.type !== "chat") return;
  const messages = current.messages;
  let answerIndex = messages.length - 1;
  while (answerIndex >= 0 && messages[answerIndex].role !== "assistant") answerIndex--;
  if (answerIndex < 0) return;
  let questionIndex = answerIndex - 1;
  while (questionIndex >= 0 && messages[questionIndex].role !== "user") questionIndex--;
  const question = questionIndex >= 0 ? messages[questionIndex].content : current.title;
  window.open(crewroomUrl(crewroomGoal(question, messages[answerIndex].content)), "crewroom");
  toast("Opened GlowRoom with this as the crew's mission");
}

// ↩ Reopen where you left off: GlowChat remembers the chat that was open and the message you hadn't sent,
// and opens them again next time. They live in small keys of their own (never synced to the cloud), so they
// still save when the big chat store is close to the browser's storage limit.
const LAST_CHAT_KEY = "glow.chat.last";
const DRAFT_KEY = "glow.chat.draft";
let draftTimer = null;
function rememberOpenChat(conv) {
  if (TEST_MODE || !conv || conv.temporary) return;
  try {
    localStorage.setItem(LAST_CHAT_KEY, conv.id);
  } catch {
    // Storage full: Glow simply starts with a new chat next time.
  }
}
function lastOpenChat() {
  let id = "";
  try {
    id = localStorage.getItem(LAST_CHAT_KEY) || "";
  } catch {
    id = "";
  }
  return (id && state.conversations.find((c) => c.id === id)) || null;
}
// Opening GlowChat again: the chat you had open (if it still exists), unless a link asks for something else.
function resumeLastChat() {
  if (TEST_MODE) return false;
  const params = new URLSearchParams(location.search);
  if (params.get("open") || params.get("q")) return false;
  const conv = lastOpenChat();
  if (!conv) return false;
  openConversation(conv);
  return true;
}
function saveDraft() {
  if (TEST_MODE || !current) return;
  clearTimeout(draftTimer);
  const chatId = current.id;
  draftTimer = setTimeout(() => {
    const text = $("input").value;
    try {
      if (text.trim()) localStorage.setItem(DRAFT_KEY, JSON.stringify({ id: chatId, text: text.slice(0, 8000), at: Date.now() }));
      else localStorage.removeItem(DRAFT_KEY);
    } catch {
      // Storage full: the unsent message just isn't kept.
    }
  }, 400);
}
function clearDraft() {
  clearTimeout(draftTimer);
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing saved.
  }
}
// The unsent message comes back into the box for the chat it was typed in (or a new chat that was never sent).
function restoreDraft() {
  if (TEST_MODE || !current || $("input").value) return false;
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
  } catch {
    saved = null;
  }
  if (!saved || typeof saved.text !== "string" || !saved.text.trim()) return false;
  const savedChatExists = state.conversations.some((c) => c.id === saved.id);
  if (savedChatExists && saved.id !== current.id) return false;
  $("input").value = saved.text;
  $("input").dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

// Glow home can open GlowChat with a question ready (?q=) or jump back into a chat (?open=<id>).
function launchSendsQuestion() {
  const params = new URLSearchParams(location.search);
  return params.get("send") === "1" && !!(params.get("q") || "").trim();
}
function applyLaunchParams() {
  const params = new URLSearchParams(location.search);
  const openId = params.get("open");
  const question = params.get("q");
  if (!openId && !question) return;
  const sendNow = launchSendsQuestion();
  if (openId) {
    const conv = state.conversations.find((c) => c.id === openId);
    if (conv) openConversation(conv);
  }
  if (question) {
    if (!current || current.messages.length) newChat();
    $("input").value = question.slice(0, 4000);
    $("input").dispatchEvent(new Event("input", { bubbles: true }));
    $("input").focus();
  }
  history.replaceState(null, "", location.pathname + location.hash);
  if (question && sendNow) {
    if (!state.settings.account) {
      // They already asked from Glow home: answer first as a guest; the tour can wait for another visit.
      Object.assign(state.settings, { account: "guest", accountName: "" });
      saveState();
      hideWelcome();
      renderAccount();
      toast("Answering as a guest with free AI. Sign in any time for more models.");
    }
    setTimeout(() => onSend(), 0);
  }
}

async function boot() {
  const pollinationsReturn = TEST_MODE ? "" : takePollinationsKey();
  applyTheme();
  fillPersonaSelect();
  wire();
  wireOfflinePanel();
  wireLibraryPanel();
  if (!TEST_MODE) applyRetention();
  renderAccount();
  renderUsage();
  renderPowerButton();
  await loadModels();
  if (!resumeLastChat()) newChat();
  if (pollinationsReturn === "connected") toast("Pollinations connected: your own Pollen now pays for replies");
  else if (pollinationsReturn === "denied") toast("Pollinations wasn't connected");
  else if (pollinationsReturn === "invalid") toast("That Pollinations sign-in couldn't be checked. Press Connect again.");
  const handedOff = importCrewroomInbox();
  if (handedOff) {
    openConversation(handedOff);
    if (location.hash === "#from-crewroom") history.replaceState(null, "", location.pathname);
    toast("Result from GlowRoom added to your chats");
  }
  window.addEventListener("storage", (event) => {
    if (event.key !== CREWROOM_INBOX_KEY || !event.newValue) return;
    const conv = importCrewroomInbox();
    if (conv) toast("New result from GlowRoom is in your chats");
  });
  $("crewroom-link").addEventListener("click", openCrewroom);
  $("glowlead-link").addEventListener("click", openGlowLead);
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  const hash = location.hash;
  if (!TEST_MODE) {
    await importSharedFromHash();
    if (!state.settings.account && !launchSendsQuestion()) showWelcome();
    if (state.settings.account === "puter" && (await restorePuterSession())) {
      await loadModels();
      if (current && current.type === "chat") fillSelect($("chat-model"), current.model);
      await pullCloud();
    }
    applyLaunchParams();
    openFromHash(hash);
    restoreDraft();
    $("input").addEventListener("input", saveDraft);
    $("input").dataset.glowDraft = "saved"; // an update may reload the page: this box keeps its text anyway
    // Glow updates itself only when that can't lose anything: never mid-reply (the draft is saved anyway).
    if (window.GlowApps && window.GlowApps.registerBusyCheck) {
      window.GlowApps.registerBusyCheck(() => $("send-btn").disabled || councilRunning || controllers.size > 0);
    }
  }
  if (TEST_MODE) {
    localStorage.removeItem(STORE_KEY); // sandbox key only
    state.conversations = [];
    state.arenaStats = {};
    models = models.slice(0, 1);
    try {
      if (hash === "#demo-council") await demoCouncil();
      else if (hash === "#demo-arena") await demoArena();
      else await selfTest();
    } catch (error) {
      document.body.dataset.selftest = "error";
      const out = document.createElement("pre");
      out.id = "selftest-results";
      out.textContent = `ERROR ${error.message}\n${error.stack}`;
      document.body.appendChild(out);
    }
  }
}
boot();
