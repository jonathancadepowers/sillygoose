import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";

// What each action on a persona chip does, now that the chip holds its
// persona's icon (BestMoments.tsx, PersonaIcons.tsx): every press, pointer move
// and key behaves as before, and the icon is part of its chip, with no action
// of its own. The chips' handlers in site.ts are run here on stand-ins for the
// chip row: three chips, each a button holding an icon (an svg with a path in
// it) and its name, with its note beside it.

const site = readFileSync(new URL("./site.ts", import.meta.url), "utf8");
const slice = (from: string, to: string) => {
  const a = site.indexOf(from);
  const b = site.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `site.ts still has ${from}`);
  return site.slice(a, b);
};
const handlers = transformSync(
  slice('document.addEventListener("click", (e) => {\n  const target = e.target instanceof Element ? e.target : null;\n  const chip = target?.closest(".who-chip")', "// Where a note hangs from its chip") +
    slice('document.addEventListener("keydown", (e) => {\n  if (e.key !== "Escape") return;\n  document.querySelectorAll(".tldr-who > li[data-open]")', "// On a phone:"),
  { loader: "ts" },
).code;

class Node {
  parent: El | null = null;
  contains(n: Node | null): boolean {
    for (let x: Node | null = n; x; x = x.parent) if (x === this) return true;
    return false;
  }
}
class El extends Node {
  attrs = new Map<string, string>();
  children: El[] = [];
  hovered = false;
  focused = false;
  constructor(public tag: string, public classes: string[] = []) {
    super();
  }
  add(...kids: El[]) {
    for (const k of kids) {
      k.parent = this;
      this.children.push(k);
    }
    return this;
  }
  get parentElement() {
    return this.parent;
  }
  is(sel: string): boolean {
    if (sel === ".tldr-who > li") return this.tag === "li" && !!this.parent?.classes.includes("tldr-who");
    if (sel.startsWith(".")) return this.classes.includes(sel.slice(1));
    return false;
  }
  closest(sel: string): El | null {
    for (let x: El | null = this; x; x = x.parent) if (x.is(sel)) return x;
    return null;
  }
  setAttribute(n: string, v: string) {
    this.attrs.set(n, v);
  }
  removeAttribute(n: string) {
    this.attrs.delete(n);
  }
  hasAttribute(n: string) {
    return this.attrs.has(n);
  }
  toggleAttribute(n: string) {
    if (this.attrs.has(n)) this.attrs.delete(n);
    else this.attrs.set(n, "");
  }
  within(): boolean {
    return this.focused || this.children.some((c) => c.within());
  }
  all(): El[] {
    return [this, ...this.children.flatMap((c) => c.all())];
  }
}

function page() {
  const body = new El("body");
  const row = new El("ul", ["tldr-who"]);
  const chips = ["Market watcher", "Business leader", "Long-view thinker"].map((name) => {
    const path = new El("path");
    const icon = new El("svg", ["chip-icon"]).add(path);
    const button = new El("button", ["chip", "chip-yellow", "who-chip"]).add(icon);
    const note = new El("span", ["who-note"]);
    const li = new El("li").add(button, note);
    return { name, li, button, icon, path, note };
  });
  row.add(...chips.map((c) => c.li));
  const elsewhere = new El("p", ["tldr-if"]);
  body.add(row, elsewhere);

  const listeners = new Map<string, ((e: unknown) => void)[]>();
  const document = {
    addEventListener: (type: string, fn: (e: unknown) => void) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
    querySelectorAll: (sel: string) => {
      const lis = body.all().filter((x) => x.is(".tldr-who > li"));
      if (sel === ".tldr-who > li[data-open]") return lis.filter((li) => li.hasAttribute("data-open"));
      if (sel === ".tldr-who > li:hover, .tldr-who > li:focus-within") return lis.filter((li) => li.hovered || li.within());
      throw new Error(`no stand-in for ${sel}`);
    },
  };
  new Function("document", "Element", "Node", handlers)(document, El, Node);
  const fire = (type: string, e: Record<string, unknown>) => (listeners.get(type) ?? []).forEach((fn) => fn(e));
  const open = () => chips.filter((c) => c.li.hasAttribute("data-open")).map((c) => c.name);
  return {
    chips,
    elsewhere,
    open,
    tap: (target: El) => fire("click", { target, detail: 1 }),
    key: (target: El, key: string) => (key === "Escape" ? fire("keydown", { key }) : fire("click", { target, detail: 0 })),
    leave: (type: "mouseout" | "focusout", target: El, to: El | null) => fire(type, { target, relatedTarget: to }),
    escape: () => fire("keydown", { key: "Escape" }),
  };
}

test("a tap or click on the chip opens its note; on the same chip again closes it", () => {
  const p = page();
  const [a] = p.chips;
  p.tap(a!.button);
  assert.deepEqual(p.open(), ["Market watcher"]);
  p.tap(a!.button);
  assert.deepEqual(p.open(), []);
});

test("a tap or click on the icon inside the chip does exactly what one anywhere on the chip does", () => {
  for (const part of ["icon", "path"] as const) {
    const p = page();
    const [a, b] = p.chips;
    p.tap(a![part]);
    assert.deepEqual(p.open(), ["Market watcher"], `${part}: opens its chip's note`);
    p.tap(a![part]);
    assert.deepEqual(p.open(), [], `${part}: a second press closes it`);
    p.tap(a!.button);
    p.tap(b![part]);
    assert.deepEqual(p.open(), ["Business leader"], `${part}: another chip's icon opens that one and closes the first`);
    p.tap(b!.button);
    assert.deepEqual(p.open(), [], `${part}: and the chip itself closes what its icon opened`);
  }
});

test("one note at a time: a tap on another chip closes the first and opens the other", () => {
  const p = page();
  const [a, b, c] = p.chips;
  p.tap(a!.button);
  p.tap(b!.button);
  assert.deepEqual(p.open(), ["Business leader"]);
  p.tap(c!.icon);
  assert.deepEqual(p.open(), ["Long-view thinker"]);
});

test("a tap anywhere else, or on the note itself, closes it", () => {
  const p = page();
  const [a] = p.chips;
  p.tap(a!.button);
  p.tap(p.elsewhere);
  assert.deepEqual(p.open(), []);
  p.tap(a!.button);
  p.tap(a!.note);
  assert.deepEqual(p.open(), [], "the note counts as elsewhere");
});

test("Enter or Space on a focused chip does nothing: focus already shows the note", () => {
  const p = page();
  const [a] = p.chips;
  p.key(a!.button, "Enter");
  assert.deepEqual(p.open(), []);
  p.tap(a!.button);
  p.key(a!.button, " ");
  assert.deepEqual(p.open(), ["Market watcher"], "and it does not close an opened one");
});

test("moving the pointer from the chip onto its own icon keeps the note; leaving the chip or tabbing on closes it", () => {
  const p = page();
  const [a, b] = p.chips;
  p.tap(a!.button);
  p.leave("mouseout", a!.button, a!.icon);
  p.leave("mouseout", a!.icon, a!.path);
  p.leave("mouseout", a!.path, a!.button);
  assert.deepEqual(p.open(), ["Market watcher"], "the icon is inside the chip");
  p.leave("mouseout", a!.icon, p.elsewhere);
  assert.deepEqual(p.open(), [], "off the chip from its icon, the note goes");
  p.tap(a!.button);
  p.leave("focusout", a!.button, b!.button);
  assert.deepEqual(p.open(), [], "Tab on closes it");
});

test("Escape closes the note and keeps the pointed-at or focused one shut until the pointer or focus leaves", () => {
  const p = page();
  const [a] = p.chips;
  p.tap(a!.icon);
  a!.li.hovered = true;
  p.escape();
  assert.deepEqual(p.open(), []);
  assert.ok(a!.li.hasAttribute("data-closed"), "kept shut while the pointer is on it");
  a!.li.hovered = false;
  p.leave("mouseout", a!.icon, p.elsewhere);
  assert.ok(!a!.li.hasAttribute("data-closed"), "free again once the pointer leaves");
  a!.button.focused = true;
  p.escape();
  assert.ok(a!.li.hasAttribute("data-closed"), "and while focus is on it");
  p.leave("focusout", a!.button, p.elsewhere);
  assert.ok(!a!.li.hasAttribute("data-closed"));
});

test("pointing at and tabbing to a chip, icon included, shows its note by the stylesheet as before", () => {
  const css = readFileSync(new URL("./best.css", import.meta.url), "utf8");
  // Pointing: an ink line, and the note after 0.25s. The icon is inside the button, so :hover covers it.
  assert.match(css, /\.who-chip:hover\s*\{[^}]*box-shadow:\s*inset 0 0 0 1\.5px var\(--ink\)/);
  assert.match(css, /\.who-chip:hover \+ \.who-note\s*\{[^}]*display:\s*block;[^}]*0\.25s/);
  // Tabbing: an outline round the whole chip and the note at once.
  assert.match(css, /\.who-chip:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--ink\)/);
  assert.match(css, /\.who-chip:focus-visible \+ \.who-note[^{]*\{[^}]*display:\s*block/);
  // The note lets the pointer through, and the icon takes no events or cursor of its own.
  assert.match(css, /\.who-note\s*\{[^}]*pointer-events:\s*none/);
  assert.ok(!/\.chip-icon[^{]*\{[^}]*(cursor|pointer-events)/.test(css), "no cursor or pointer rule for the icon");
});
