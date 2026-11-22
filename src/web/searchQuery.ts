// What to search the web for: for a term always, and for a tool when it has
// no verified link. (A tip or a take is offered no search.) Analyses now write the search
// themselves (analysis_items.search); what follows builds one for older rows.
// Its name alone is often a common word ("Inspect"), so the search also says
// what kind of thing it is, in the words of its own explanation: the phrase
// that explanation opens with ("An AI coding agent that runs remotely..."
// gives "AI coding agent"). Failing that, its tags.

const ARTICLE = /^(an?|the)\s+/i;
// Where the opening phrase ends: at punctuation, or at a word that starts
// saying what the thing does or where it comes from.
const END = /[.,;:()]|\s(?:or|and|that|which|who|whose|where|when|used|using|for|from|by|developed|made|built|created|designed|owned|run|running|trained|known|famous|best|widely|capable|able|focused|based|specializing|to|in|on|with|of|is|are|was)\s/i;
const MOST_WORDS = 6;

export function kindPhrase(novice: string): string {
  const opening = novice.trim().replace(ARTICLE, "");
  const cut = opening.search(END);
  const phrase = (cut === -1 ? opening : opening.slice(0, cut)).trim();
  const words = phrase.split(/\s+/).filter(Boolean);
  // One word says too little to be sure of ("platform"); of a long run, the
  // first words are kept.
  return words.length >= 2 ? words.slice(0, MOST_WORDS).join(" ") : "";
}

export function searchQuery(item: { name: string; novice: string; tags: string[]; search?: string | null }): string {
  // The analysis wrote a search for it: that, as it stands.
  if (item.search?.trim()) return item.search.trim();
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

export const searchUrl = (item: { name: string; novice: string; tags: string[]; search?: string | null }): string => `https://www.google.com/search?q=${encodeURIComponent(searchQuery(item))}`;
