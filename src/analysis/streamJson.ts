// Picks finished items out of a JSON answer while it is still being written.
//
// The extraction answers have one shape: an object whose values are arrays
// of objects, e.g. {"tools":[{...},{...}],"terms":[{...}]}. Fed the text as
// it arrives, this hands back each inner object the moment its closing brace
// lands, with the key of the array it sits in, so an item can be saved and
// shown long before the whole answer is done. Anything else in the answer
// (a string value, say) is passed over.
export class ItemStream {
  private depth = 0; // how many { and [ are open
  private inString = false;
  private escaped = false;
  private stringStart = -1; // where the string being read began (after its quote)
  private lastString = ""; // the last complete string at depth 1: a key, until a ":" follows
  private key = ""; // the key whose value is being read
  private itemStart = -1; // where the item being read began
  private text = "";
  private at = 0; // how far the text has been read

  constructor(private readonly onItem: (key: string, item: unknown) => void) {}

  // Give it the next piece of the answer.
  push(piece: string): void {
    this.text += piece;
    for (; this.at < this.text.length; this.at++) {
      const ch = this.text[this.at]!;
      if (this.inString) {
        if (this.escaped) this.escaped = false;
        else if (ch === "\\") this.escaped = true;
        else if (ch === '"') {
          this.inString = false;
          if (this.depth === 1) this.lastString = this.text.slice(this.stringStart, this.at);
        }
        continue;
      }
      if (ch === '"') {
        this.inString = true;
        this.stringStart = this.at + 1;
      } else if (ch === ":" && this.depth === 1) {
        this.key = this.lastString;
      } else if (ch === "{" || ch === "[") {
        // An object opening directly inside a top-level array is an item.
        if (ch === "{" && this.depth === 2) this.itemStart = this.at;
        this.depth++;
      } else if (ch === "}" || ch === "]") {
        this.depth--;
        if (ch === "}" && this.depth === 2 && this.itemStart >= 0) {
          const raw = this.text.slice(this.itemStart, this.at + 1);
          this.itemStart = -1;
          try {
            this.onItem(this.key, JSON.parse(raw));
          } catch {
            // Not valid JSON after all: leave it for the caller's check of the whole answer.
          }
        }
      }
    }
  }
}
