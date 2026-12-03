import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";

// A persona chip's note keeps within the screen at every width (acceptance
// criteria 2, 3 and 11): on a phone the note is pinned to the chip row by the
// stylesheet, and wider than that, where a note hangs from its own chip, the
// page moves it left just enough to keep 16px clear of the right edge when it
// would run off (a narrow window, the last of three chips). The moving is
// done by site.ts's fitNote, run here on stand-ins for the chip and its note.

const site = readFileSync(new URL("./site.ts", import.meta.url), "utf8");
const css = readFileSync(new URL("./best.css", import.meta.url), "utf8");

const from = site.indexOf("const wideNotes");
const to = site.indexOf('document.addEventListener("mouseover", fitNote)');
const fitSource = transformSync(site.slice(from, to), { loader: "ts" }).code;

type Note = { style: { left: string; display: string }; getBoundingClientRect(): { left: number; right: number } };

// The note as the page lays it out: starting at `left` (its chip's left edge,
// unless moved), `width` wide, in a window `screen` wide.
function fit(screen: number, left: number, width = 340): Note {
  const note: Note = {
    style: { left: "", display: "" },
    getBoundingClientRect() {
      const moved = this.style.left ? parseFloat(this.style.left) : 0;
      return { left: left + moved, right: left + moved + width };
    },
  };
  class FakeElement {
    closest() {
      return { querySelector: () => note };
    }
  }
  const window = { matchMedia: (q: string) => ({ matches: q === "(min-width: 761px)" && screen >= 761 }) };
  const document = { documentElement: { clientWidth: screen } };
  const make = new Function("window", "document", "Element", `${fitSource}\nreturn fitNote;`) as (...a: unknown[]) => (e: { target: unknown }) => void;
  make(window, document, FakeElement)({ target: new FakeElement() });
  return note;
}

test("the third chip's note at 820 wide (the window just wider than a phone) moves left to keep 16px clear", () => {
  const note = fit(820, 497);
  const at = note.getBoundingClientRect();
  assert.equal(at.right, 820 - 16);
  assert.equal(note.style.left, "-33px");
});

test("a note that already fits stays where its chip starts", () => {
  for (const [screen, left] of [[820, 57], [1280, 597], [1920, 917], [836, 480]] as const) {
    assert.equal(fit(screen, left).style.left, "", `${screen} wide, note at ${left}`);
  }
});

test("on a phone the script leaves the note alone: the stylesheet pins it to the chip row", () => {
  for (const screen of [320, 390, 760]) assert.equal(fit(screen, 200).style.left, "");
  assert.match(css, /@media \(max-width: 760px\)[\s\S]*?\.who-note \{ left: 0; right: 0; width: auto; max-width: none; \}/);
});

test("the phone rule and the script's wide rule meet exactly, so no width is left to neither", () => {
  assert.match(site, /matchMedia\("\(min-width: 761px\)"\)/);
  assert.match(css, /@media \(max-width: 760px\) \{[^}]*\.best-watch/);
});

test("at every width from 761 to 1400, wherever the chip starts, the note ends at least 16px inside the right edge and never passes 16px on the left", () => {
  for (let screen = 761; screen <= 1400; screen += 1) {
    for (let left = 17; left <= screen - 17; left += 23) {
      const note = fit(screen, left);
      const at = note.getBoundingClientRect();
      assert.ok(at.right <= screen - 16 || at.left <= 16, `${screen} wide, chip at ${left}: note ends at ${at.right}`);
      assert.ok(at.left >= Math.min(16, left), `${screen} wide, chip at ${left}: note starts at ${at.left}`);
      if (left + 340 <= screen - 16) assert.equal(note.style.left, "", `${screen} wide, chip at ${left}: moved though it fitted`);
    }
  }
});

test("measuring a hidden note does not leave it showing", () => {
  assert.equal(fit(820, 497).style.display, "");
});

test("the note is fitted when it is pointed at and when it is tabbed to", () => {
  assert.match(site, /document\.addEventListener\("mouseover", fitNote\)/);
  assert.match(site, /document\.addEventListener\("focusin", fitNote\)/);
});
