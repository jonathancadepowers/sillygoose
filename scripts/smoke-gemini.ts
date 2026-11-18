import { GoogleGenAI } from "@google/genai";
import { config } from "../src/config.js";

// One cheap structured-output call to prove the key and model work.
// Run with: npx tsx scripts/smoke-gemini.ts
const ai = new GoogleGenAI({ apiKey: config.GEMINI_API_KEY });
const res = await ai.models.generateContent({
  model: config.GEMINI_MODEL,
  contents: "Name one bird and give a four-word fact about it.",
  config: {
    responseMimeType: "application/json",
    responseSchema: {
      type: "object",
      properties: { bird: { type: "string" }, fact: { type: "string" } },
      required: ["bird", "fact"],
    },
  },
});
console.log(config.GEMINI_MODEL, res.text, "tokens:", res.usageMetadata?.totalTokenCount);
