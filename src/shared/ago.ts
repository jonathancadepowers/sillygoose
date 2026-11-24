// "just now", "1 min ago", "12 mins ago", "3 hours ago", "2 days ago": how
// long ago something happened, for the line under the homepage's headline.
export function ago(then: Date | number, now: Date | number = Date.now()): string {
  const mins = Math.floor((Number(now) - Number(then)) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min${mins === 1 ? "" : "s"} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
