import { test } from "node:test";
import assert from "node:assert/strict";
import { addressSpeaksOf, lookAlike, nameCorrected, siteIsExactly, siteIsNamedFor, speaksOf } from "./choose.js";

test("an address names a thing when every word of the name is in it", () => {
  assert.ok(addressSpeaksOf("https://github.com", "GitHub"));
  assert.ok(addressSpeaksOf("https://www.adobe.com/products/photoshop.html", "Photoshop"));
  assert.ok(addressSpeaksOf("https://code.claude.com/docs", "Claude Code"));
  assert.ok(!addressSpeaksOf("https://en.wikipedia.org/wiki/Ride_sharing", "Uber"));
  assert.ok(!addressSpeaksOf("https://x.com", "X"), "a one-letter name proves nothing");
  assert.ok(siteIsNamedFor("https://www.unrealengine.com/en-US", "Unreal Engine"));
  assert.ok(!siteIsNamedFor("https://en.wikipedia.org/wiki/Unreal_Engine", "Unreal Engine"));
  assert.ok(speaksOf("Figma: The Collaborative Interface Design Tool", "Figma"));
  assert.ok(siteIsExactly("https://x.com", "X") && !siteIsExactly("https://xbox.com", "X"));
});

test("a name is corrected only when the page bears the new one out and not the old", () => {
  const page = (link: string, pageNames: string) => ({ link, why: "", pageNames });
  assert.ok(nameCorrected("Desta", "Dessa", page("https://block.xyz/dessa", "Dessa by Block")));
  assert.ok(!nameCorrected("Photoshop", "Adobe Photoshop", page("https://www.adobe.com/products/photoshop.html", "Adobe Photoshop")), "a fuller form is not a correction");
  assert.ok(!nameCorrected("MCP", "Model Context Protocol", page("https://modelcontextprotocol.io", "Model Context Protocol")), "nor an abbreviation spelled out");
  assert.ok(!nameCorrected("Higurashi", "higurashi", page("https://www.higurashi.ai", "higurashi")), "nor dropped capitals");
  assert.ok(nameCorrected("Chat GPT", "ChatGPT", page("https://chatgpt.com", "ChatGPT")));
  assert.ok(!nameCorrected("Cursor", "Windsurf", page("https://windsurf.com", "Windsurf and Cursor compared")), "the old name is on the page: not a mishearing");
  assert.ok(!nameCorrected("Desta", "Dessa", page(null as unknown as string, "")));
  assert.ok(!nameCorrected("Kimi K1.5 Pro", "Kimi K3.1 Pro", page("https://kimi.ai/blog/kimi-k3-1-pro", "Kimi K3.1 Pro")), "a different version is a different thing");
  assert.ok(!nameCorrected("Kimi", "Moonshot AI", page("https://www.moonshot.cn/", "Moonshot AI")), "its maker is not its name");
  assert.ok(!nameCorrected("VoxelAir", "VoxelBench", page("https://voxelbench.ai/", "VoxelBench")), "nor is a name that only starts alike");
  assert.ok(!nameCorrected("Root access", "Superuser", page("https://en.wikipedia.org/wiki/Superuser", "Superuser")), "nor the article a term is filed under");
  assert.ok(!nameCorrected("speedrun", "Speedrun", page("https://en.wikipedia.org/wiki/Speedrun", "Speedrun")), "nor an encyclopedia's capital letter");
  assert.ok(nameCorrected("HighNomas", "Hy-Nomas", page("https://hy-nomas.ai", "Hy-Nomas")));
  assert.ok(nameCorrected("Grokpot", "Grok Bot", page("https://x.ai/bot", "Grok Bot | xAI")), "the search's own title for the page is evidence");
  assert.ok(nameCorrected("WhisperFlow", "Wispr Flow", page("https://wisprflow.ai", "Wispr Flow | Effortless Voice Dictation")));
  assert.ok(!nameCorrected("DeepSeek V4 Pro", "DeepSeek-V4-Pro", page("https://huggingface.co/deepseek-ai/DeepSeek-V4-Pro", "DeepSeek-V4-Pro")), "a repository's spelling of a version is not a better name");
  assert.ok(!nameCorrected("Qwen 3.8", "Qwen3.8", page("https://github.com/QwenLM/Qwen3.8", "Qwen3.8")));
  assert.ok(nameCorrected("Integrity Bench", "IntegrityBench", page("https://integrity-bench.com/", "IntegrityBench")));
  assert.ok(nameCorrected("Kimi k3.1 Pro", "Kimi K3.1 Pro", page("https://kimi.ai/blog/kimi-k3-1-pro", "Kimi K3.1 Pro")));
});

test("a site named for one version of a product is a look-alike", () => {
  assert.ok(lookAlike("https://kling3.io/", ["Kling 3.0"]));
  assert.ok(lookAlike("https://seedream55.org/", ["Seedream 5.5"]));
  assert.ok(!lookAlike("https://klingai.com/", ["Kling 3.0"]));
  assert.ok(!lookAlike("https://seed.bytedance.com/en/seedream5_5", ["Seedream 5.5"]));
  assert.ok(!lookAlike("https://web3.storage/", ["Storage"]));
});
