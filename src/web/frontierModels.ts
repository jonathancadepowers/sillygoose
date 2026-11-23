// The frontier labs' current models, kept by hand from each lab's own models
// page. A video's "tools" list names these again and again; this page is
// where they are set out once.

export type FlagshipModel = {
  name: string; // "GPT-6.2 Astra"
  tier: string; // the family name it is known by: "Astra"
  id: string; // the model id in the lab's API
  line: string; // the lab's own one-line description
  inputPrice: number; // US dollars per million input tokens
  outputPrice: number; // US dollars per million output tokens
  priceFrom?: boolean; // the lab gives these prices as "from"
  priceNote?: string; // a passing offer: "$2 / $10 until Nov 30"
  context: string; // "1.05M"
  maxOutput: string; // "128K"
  cutoff?: string; // knowledge cutoff, "May 2026", where the lab gives one
};
export type OtherModel = { name: string; line: string };
export type ModelGroup = { title: string; what: string; models: OtherModel[] };
export type Lab = {
  id: string;
  name: string;
  source: string; // the page this was read from
  checked: string; // ISO date it was last read
  flagship: FlagshipModel[]; // most capable first
  groups: ModelGroup[];
};

export const OPENAI: Lab = {
  id: "openai",
  name: "OpenAI",
  source: "https://developers.openai.com/api/docs/models",
  checked: "2026-11-22",
  flagship: [
    { name: "GPT-6.2 Astra", tier: "Astra", id: "gpt-6.2-astra", line: "The most capable model, for the hardest projects from start to finish.", inputPrice: 8, outputPrice: 40, context: "1.05M", maxOutput: "128K", cutoff: "May 2026" },
    { name: "GPT-6.2 Sol", tier: "Sol", id: "gpt-6.2-sol", line: "The go-to model for everyday work, from coding to agents at scale.", inputPrice: 2, outputPrice: 10, context: "1.05M", maxOutput: "128K", cutoff: "Jun 2026" },
    { name: "GPT-6.1 Terra", tier: "Terra", id: "gpt-6.1-terra", line: "Fast and efficient, for visual reasoning, computer use and clear writing.", inputPrice: 1, outputPrice: 5, context: "1.05M", maxOutput: "128K", cutoff: "Jun 2026" },
    { name: "GPT-6 Luna", tier: "Luna", id: "gpt-6-luna", line: "The most efficient model, for focused, high-volume tasks.", inputPrice: 0.1, outputPrice: 0.5, context: "1.05M", maxOutput: "128K", cutoff: "May 2026" },
  ],
  groups: [
    {
      title: "Image",
      what: "Making and editing pictures",
      models: [
        { name: "GPT-Image-2.6 Sunburst", line: "Detailed visual work" },
        { name: "GPT-Image-2.6 Flare", line: "Fast iteration" },
        { name: "GPT-Image-2.5 Sunburst", line: "The earlier detailed model" },
        { name: "GPT-Image-2.5 Flare", line: "The earlier fast model" },
      ],
    },
    {
      title: "Voice",
      what: "Live speech and translation",
      models: [
        { name: "GPT-Live-1.1", line: "Two-way voice conversation in many languages" },
        { name: "GPT-Realtime-2.1", line: "Reasoning voice model that can use tools" },
        { name: "GPT-Realtime-2.1 mini", line: "The smaller, cheaper version" },
        { name: "GPT-Realtime-Translate", line: "Speech translated as it is spoken" },
      ],
    },
    {
      title: "Transcription",
      what: "Speech into text",
      models: [
        { name: "GPT-Transcribe", line: "High-accuracy transcription of files and live audio" },
        { name: "GPT-Live-Transcribe", line: "Low-delay live transcription" },
        { name: "GPT-Realtime-Whisper", line: "Streaming live transcription" },
      ],
    },
    {
      title: "Security",
      what: "For defenders, by approval",
      models: [
        { name: "GPT-6 Cyber", line: "Investigate, reproduce and verify fixes for vulnerabilities" },
        { name: "GPT-5.6 Cyber", line: "Authorised vulnerability research and testing" },
      ],
    },
    {
      title: "Life sciences",
      what: "For approved research groups",
      models: [{ name: "GPT-Rosalind", line: "Reasoning for life sciences research" }],
    },
  ],
};

export const ANTHROPIC: Lab = {
  id: "anthropic",
  name: "Anthropic",
  source: "https://platform.claude.com/docs/en/models/overview",
  checked: "2026-11-22",
  flagship: [
    { name: "Claude Fable 5.2", tier: "Fable", id: "claude-fable-5-2", line: "For demanding reasoning and long-running agentic work.", inputPrice: 8, outputPrice: 40, context: "1M", maxOutput: "128K", cutoff: "Jun 2026" },
    { name: "Claude Opus 5.5", tier: "Opus", id: "claude-opus-5-5", line: "The default choice: long-running agentic coding and knowledge work.", inputPrice: 4, outputPrice: 20, context: "1M", maxOutput: "128K", cutoff: "Jun 2026" },
    { name: "Claude Sonnet 5.5", tier: "Sonnet", id: "claude-sonnet-5-5", line: "The best combination of speed and intelligence.", inputPrice: 2, outputPrice: 10, context: "1M", maxOutput: "128K", cutoff: "Jun 2026" },
    { name: "Claude Haiku 5.5", tier: "Haiku", id: "claude-haiku-5-5", line: "The fastest, for high-volume tasks such as sorting, extraction and routing.", inputPrice: 0.1, outputPrice: 0.5, priceFrom: true, context: "1M", maxOutput: "128K", cutoff: "Jun 2026" },
  ],
  groups: [
    {
      title: "By approval",
      what: "For approved organizations",
      models: [{ name: "Claude Mythos 5.2", line: "The same model as Fable 5.2, without its added safety measures" }],
    },
    {
      title: "Earlier, still offered",
      what: "The generation before each current model",
      models: [
        { name: "Claude Fable 5.1", line: "$10 in, $50 out" },
        { name: "Claude Opus 5", line: "$5 in, $25 out" },
        { name: "Claude Sonnet 5", line: "$2 in, $10 out" },
        { name: "Claude Haiku 4.5", line: "$1 in, $5 out" },
      ],
    },
  ],
};

export const GOOGLE: Lab = {
  id: "google",
  name: "Google",
  source: "https://ai.google.dev/gemini-api/docs/models",
  checked: "2026-11-22",
  flagship: [
    { name: "Gemini 4 Carbon", tier: "Carbon", id: "gemini-4-carbon", line: "The strongest reasoning model, for complex engineering, science and security work.", inputPrice: 4, outputPrice: 20, priceNote: "$2 / $10 until Nov 30", context: "1M", maxOutput: "1M" },
    { name: "Gemini 4 Argon", tier: "Argon", id: "gemini-4-argon", line: "Carbon's efficient sibling: faster answers and fewer tokens per turn.", inputPrice: 4, outputPrice: 20, priceNote: "$2 / $10 until Nov 30", context: "1M", maxOutput: "1M" },
    { name: "Gemini 4 Neon", tier: "Neon", id: "gemini-4-neon", line: "Frontier-level intelligence that finishes whole tasks quickly.", inputPrice: 3, outputPrice: 15, context: "1M", maxOutput: "1M" },
    { name: "Gemini 4 Hydrogen", tier: "Hydrogen", id: "gemini-4-hydrogen", line: "Fast and efficient, for everyday coding and agents. Has a free tier.", inputPrice: 1.5, outputPrice: 7.5, context: "1M", maxOutput: "1M" },
  ],
  groups: [
    {
      title: "Image",
      what: "Making and editing pictures",
      models: [
        { name: "Nano Banana 2.1", line: "Better quality, lettering and consistency across edits" },
        { name: "Nano Banana Pro", line: "The most capable, for pictures that depend on context" },
        { name: "Nano Banana 2", line: "Fast, for high volume" },
        { name: "Nano Banana 2 Lite", line: "The quickest and cheapest" },
      ],
    },
    {
      title: "Video and worlds",
      what: "Moving pictures and live scenes",
      models: [
        { name: "Gemini Omni Flash", line: "Makes and edits video up to 15 seconds, with sound" },
        { name: "Genie 4", line: "Live, steerable interactive worlds with sound" },
      ],
    },
    {
      title: "Voice",
      what: "Live speech, spoken text and translation",
      models: [
        { name: "Gemini 3.8 Live", line: "The default for low-delay voice agents" },
        { name: "Gemini 3.8 Live Extended Thinking", line: "Voice with deeper reasoning behind it" },
        { name: "Gemini 3.8 Flash TTS", line: "Studio-grade text to speech" },
        { name: "Gemini 3.8 Flash-Lite TTS", line: "Fast, low-cost text to speech" },
        { name: "Gemini 3.5 Live Translate", line: "Speech translated live, in 70+ languages" },
      ],
    },
    {
      title: "Transcription",
      what: "Speech into text",
      models: [{ name: "Gemini 3.5 Transcribe", line: "Low-delay transcription that tells speakers apart" }],
    },
    {
      title: "Earlier, still offered",
      what: "The Gemini 3 text models",
      models: [
        { name: "Gemini 3.8 Flash", line: "The previous Flash, for engineering and agents" },
        { name: "Gemini 3.6 Flash", line: "Balanced speed and ability for everyday tasks" },
        { name: "Gemini 3.5 Flash-Lite", line: "The fastest and cheapest of the 3.5 models" },
      ],
    },
  ],
};

export const LABS: Lab[] = [OPENAI, ANTHROPIC, GOOGLE];

// How tall a model's bar stands, 0 to 1: its output price on a log scale, so
// an eighty-fold spread of prices still reads as four steps. One scale for
// every lab, so a bar here can be compared with a bar there.
export function priceHeight(m: FlagshipModel): number {
  const prices = LABS.flatMap((lab) => lab.flagship.map((f) => f.outputPrice));
  const low = Math.log10(Math.min(...prices)) - 0.35;
  const high = Math.log10(Math.max(...prices));
  return high === low ? 1 : (Math.log10(m.outputPrice) - low) / (high - low);
}
export const dollars = (n: number): string => (n >= 1 ? `$${n}` : `$${n.toFixed(2).replace(/0$/, "")}`);

// Every model name a lab's entry here gives, for checking a name a video's captions gave.
const namesOf = (lab: Lab): string[] => [...lab.flagship.map((m) => m.name), ...lab.groups.flatMap((g) => g.models.map((m) => m.name))];
const lettersOf = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, "");
const numbersOf = (name: string): string => (name.match(/\d+/g) ?? []).join(".");
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}

// The catalogue's spelling of a model a video named, when the name is one of
// the lab's current models misheard or written loosely: "GPT 6.2 Soul" is
// "GPT-6.2 Sol". The version numbers must agree exactly, and the letters be
// within a slip or two. Anything else (an older model, a bare family name)
// comes back as it was given.
export function properModelName(labId: string, given: string): string {
  const lab = LABS.find((l) => l.id === labId);
  const mine = lettersOf(given);
  if (!lab || mine.length < 5) return given;
  let best: { name: string; d: number } | null = null;
  for (const name of namesOf(lab)) {
    if (numbersOf(name) !== numbersOf(given)) continue;
    // With the family's own word left off ("Opus 5.5" for "Claude Opus 5.5"), it is still that model.
    const short = lettersOf(name.replace(/^[A-Za-z]+[\s-]+/, ""));
    const d = Math.min(distance(mine, lettersOf(name)), short.length >= 5 ? distance(mine, short) : 9);
    if (d <= 2 && (!best || d < best.d)) best = { name, d };
  }
  if (best) return best.name;
  // Another version of a current line ("GPT 6.1 Soul"): the line's own word is set right, the rest kept.
  const tiers = lab.flagship.map((m) => m.tier);
  return given.replace(/[A-Za-z]{3,}$/, (word) => tiers.find((t) => t.toLowerCase() !== word.toLowerCase() && distance(t.toLowerCase(), word.toLowerCase()) === 1) ?? word);
}

// The current model names, lab by lab, as a spelling reference for the extraction.
export const modelNamesForSpelling = (): string => LABS.map((lab) => `${lab.name}: ${lab.flagship.map((m) => m.name).join(", ")}${lab.groups.length ? `, ${lab.groups.flatMap((g) => g.models.map((m) => m.name)).filter((n) => !/\$/.test(n)).join(", ")}` : ""}`).join("\n");

// Is this one of a lab's frontier models: its main, general-purpose line (GPT,
// Claude, Gemini), in any version, current or earlier? A lab also makes models
// for one job (an image model, a voice, a transcriber such as Whisper); those
// are models like anyone else's, and are not listed under Frontier models.
const wordsOf = (name: string): string[] => name.toLowerCase().match(/[a-z]{3,}/g) ?? [];
const SIZES = new Set(["pro", "mini", "lite", "flash", "preview", "max", "ultra", "nano", "plus", "turbo", "high", "low", "fast", "thinking"]);
const GENERAL = /earlier|approval/i; // the groups, beside the flagships, that hold general-purpose models
export function isFrontier(labId: string, name: string): boolean {
  const lab = LABS.find((l) => l.id === labId);
  if (!lab) return false;
  const general = new Set([...lab.flagship.map((m) => m.name), ...lab.groups.filter((g) => GENERAL.test(g.title)).flatMap((g) => g.models.map((m) => m.name))].flatMap(wordsOf));
  // Size and speed words say nothing of what a model is for: a "Pro" is as likely a main-line model as an image one.
  const special = new Set(lab.groups.filter((g) => !GENERAL.test(g.title)).flatMap((g) => g.models.map((m) => m.name)).flatMap(wordsOf).filter((w) => !general.has(w) && !SIZES.has(w)));
  const mine = wordsOf(name);
  // OpenAI's reasoning line goes by a letter and a number: o1, o3.
  if (labId === "openai" && /(^|\s)o\d/i.test(name) && !mine.some((w) => special.has(w))) return true;
  return mine.some((w) => general.has(w) && !SIZES.has(w)) && !mine.some((w) => special.has(w));
}
