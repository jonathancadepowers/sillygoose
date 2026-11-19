// Synthetic timelines for the tests and for the /dev/timeline lab page. They
// cover what the three real videos do not: almost nothing, far too much, a
// pile-up at one second, and items hard against both ends.
import type { TimelineItem } from "./timeline.js";

export type TimelineCase = { key: string; title: string; note: string; durationSeconds: number | null; items: TimelineItem[] };

const KINDS = ["tool", "term", "argument", "tip"] as const;
const NAMES: Record<string, string[]> = {
  tool: ["Cursor", "Claude Code", "Vercel", "Supabase", "LangChain", "Ollama", "Weights & Biases", "Hugging Face", "Postgres", "pgvector"],
  term: ["Context window", "Retrieval-augmented generation", "Fine-tuning", "Quantization", "Embedding", "Tokenizer", "Temperature", "Top-p sampling"],
  argument: [
    "Most teams should not fine-tune before they have exhausted prompting and retrieval",
    "Agents will replace dashboards as the main interface to business software within three years, and most vendors are not ready",
    "Benchmarks tell you almost nothing about how a model behaves on your own data",
  ],
  tip: ["Pin your model version in production", "Log every prompt and response from day one", "Write the eval before you write the prompt"],
};

// A deterministic pseudo-random stream, so every run draws the same case.
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

function maker(prefix: string) {
  const items: TimelineItem[] = [];
  const add = (t: number, section: string = KINDS[items.length % 4]!) => {
    const pool = NAMES[section] ?? ["Item"];
    items.push({ id: `${prefix}${items.length}`, section, name: pool[items.length % pool.length]!, t });
  };
  return { items, add };
}

// 96 items over two and a half hours: three at the very start, six at one
// second, nine inside twenty seconds, four in the last half minute, and a
// long stretch with nothing.
export function denseCase(): TimelineCase {
  const { items, add } = maker("d");
  [0, 0, 5].forEach((t) => add(t));
  for (let i = 0; i < 6; i++) add(312);
  [1500, 1502, 1505, 1508, 1510, 1512, 1515, 1518, 1520].forEach((t) => add(t));
  [9035, 9040, 9052, 9058].forEach((t) => add(t));
  const rand = lcg(42);
  while (items.length < 96) {
    const t = Math.round((40 + rand() * 8950) / 25) * 25;
    if (t > 4200 && t < 5600) continue;
    add(t);
  }
  return { key: "dense", title: "Dense: 96 items in 2:31:00", note: "Six at one second, nine inside twenty seconds, items against both ends, a long empty stretch.", durationSeconds: 9060, items };
}

export function sparseCase(): TimelineCase {
  const { items, add } = maker("s");
  add(12, "tool");
  add(48, "term");
  add(51, "term");
  add(130, "tip");
  add(171, "tool");
  return { key: "sparse", title: "Sparse: 5 items in 3:05", note: "No arguments at all.", durationSeconds: 185, items };
}

export function pileCase(): TimelineCase {
  const { items, add } = maker("p");
  for (let i = 0; i < 40; i++) add(300);
  add(40, "term");
  add(560, "tip");
  return { key: "pile", title: "Pile-up: 40 items at one second", note: "More than a nest can show, so the rest fold into a +N at its heart.", durationSeconds: 600, items };
}

export function edgesCase(): TimelineCase {
  const { items, add } = maker("e");
  add(0, "argument");
  add(0, "tool");
  add(900, "argument");
  add(1800, "argument");
  add(1800, "tip");
  add(1800, "term");
  return { key: "edges", title: "Edges and long names", note: "Items at 0:00 and in the final second, with sentence-length names.", durationSeconds: 1800, items };
}

export function singleCase(): TimelineCase {
  const { items, add } = maker("o");
  add(75, "tool");
  return { key: "single", title: "One item, no known length", note: "The source's duration is missing.", durationSeconds: null, items };
}

export const TIMELINE_CASES = (): TimelineCase[] => [sparseCase(), denseCase(), pileCase(), edgesCase(), singleCase()];
