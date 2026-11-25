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

// "today", "yesterday", "4 days ago", "3 weeks ago", "2 months ago", "1 year ago":
// when a video came out, by calendar day in the reader's own time.
export function postedAgo(then: Date | number, now: Date | number = Date.now()): string {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((day(new Date(now)) - day(new Date(then))) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? "" : "s"} ago`;
}
