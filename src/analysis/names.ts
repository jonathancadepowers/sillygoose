// "Claude Code", "claude code", "Claude-Code" all come out the same. Used to
// match a tool or term to its shared entity, and to tell whether two
// extracted items name the same thing.
export function entityKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[‘’'"`]/g, "")
    .replace(/[\s_\-]+/g, " ")
    .replace(/[^\p{L}\p{N} .+#/]/gu, "")
    .trim();
}
