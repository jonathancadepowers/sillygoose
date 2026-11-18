import { GoogleGenAI } from "@google/genai";
import { config } from "../src/config.js";

// Lists the Gemini models this API key can call. Run with: npx tsx scripts/list-models.ts
const ai = new GoogleGenAI({ apiKey: config.GEMINI_API_KEY });
const pager = await ai.models.list({ config: { pageSize: 100 } });
const rows: string[] = [];
for await (const m of pager) {
  const actions = (m.supportedActions ?? []).join(",");
  rows.push(`${(m.name ?? "").replace("models/", "").padEnd(44)} in=${String(m.inputTokenLimit ?? "?").padStart(8)} out=${String(m.outputTokenLimit ?? "?").padStart(7)}  ${actions}`);
}
console.log(rows.sort().join("\n"));
