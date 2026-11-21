// What to search the web for when a tool or term has no verified link.
// Its name alone is often a common word ("Inspect"), so the search also says
// what kind of thing it is, in the words of its own explanation: the phrase
// that explanation opens with ("An AI coding agent that runs remotely..."
// gives "AI coding agent"). Failing that, its tags.

const ARTICLE = /^(an?|the)\s+/i;
// Where the opening phrase ends: at punctuation, or at a word that starts
// saying what the thing does or where it comes from.
const END = /[.,;:()]|\s(?:that|which|who|whose|where|when|used|using|for|from|by|developed|made|built|created|designed|owned|run|running|trained|known|famous|best|widely|capable|able|focused|based|specializing|to|in|on|with|of|is|are|was)\s/i;
const MOST_WORDS = 6;

export function kindPhrase(novice: string): string {
  const opening = novice.trim().replace(ARTICLE, "");
  const cut = opening.search(END);
  const phrase = (cut === -1 ? opening : opening.slice(0, cut)).trim();
  const words = phrase.split(/\s+/).filter(Boolean);
  // One word says too little to be sure of ("platform"), a long run is a sentence.
  return words.length >= 2 && words.length <= MOST_WORDS ? words.join(" ") : "";
}

export function searchQuery(item: { name: string; novice: string; tags: string[] }): string {
  const name = item.name.trim();
  const said = name.toLowerCase();
  // Words the name already says are not said twice.
  const fresh = (text: string) =>
    text
      .split(/\s+/)
      .filter((w) => w && !said.includes(w.toLowerCase()))
      .join(" ");
  const about = fresh(kindPhrase(item.novice)) || fresh(item.tags.join(" "));
  return about ? `${name} ${about}` : name;
}

export const searchUrl = (item: { name: string; novice: string; tags: string[] }): string => `https://www.google.com/search?q=${encodeURIComponent(searchQuery(item))}`;
