// The channels the first issue of the report (2026-11-20) was built from. The list the site
// follows now is kept at /admin, in the `channels` table (src/ingest/followed.ts); this one only
// seeded it (src/worker/channels-seed.ts), and issue 1's build script checks its names against it.
// The id is the channel's own on YouTube (it does not change when a channel renames itself); the
// handle is only for a person reading this list.

// `since`: the day it was first followed, when that is not the day the list began (FOLLOWED_FROM).
// A channel's videos from before that day are never taken, and are no part of a report.
export type Channel = { name: string; handle: string; id: string; group: "news" | "builders" | "practical" | "depth" | "interviews"; since?: string };
// The first day of the first report's window. (The site began following channels on
// 2026-11-16; the ten days before that were filled in afterwards: src/worker/backfill.ts.)
export const FOLLOWED_FROM = "2026-11-06";
export const followedFrom = (c: Channel): Date => new Date(`${c.since ?? FOLLOWED_FROM}T00:00:00Z`);

export const CHANNELS: Channel[] = [
  // News and roundups
  { name: "Matt Wolfe", handle: "mreflow", id: "UChpleBmo18P08aKCIgti38g", group: "news" },
  { name: "Matthew Berman", handle: "matthew_berman", id: "UCawZsQWqfGSbCI5yjkdVkTA", group: "news" },
  { name: "AI Search", handle: "theAIsearch", id: "UCIgnGlGkVRhd4qNFcEwLL4A", group: "news" },
  { name: "Wes Roth", handle: "WesRoth", id: "UCqcbQf6yw5KzRoDDcZ_wBSw", group: "news" },
  { name: "AI Explained", handle: "aiexplained-official", id: "UCNJ1Ymd5yFuUPtn21xtRbbw", group: "news" },
  { name: "TheAIGRID", handle: "TheAiGrid", id: "UCbY9xX3_jW5c2fjlZVBI4cg", group: "news" },
  { name: "The AI Daily Brief", handle: "AIDailyBrief", id: "UCKelCK4ZaO6HeEI1KQjqzWA", group: "news" },
  { name: "Two Minute Papers", handle: "TwoMinutePapers", id: "UCbfYPyITQ-7l4upoX8nvctg", group: "news" },
  // Builders and coding
  { name: "Fireship", handle: "Fireship", id: "UCsBjURrPoezykLs9EqgamOA", group: "builders" },
  { name: "Theo - t3.gg", handle: "t3dotgg", id: "UCbRP3c757lWg9M-U7TyEkXA", group: "builders" },
  { name: "Cole Medin", handle: "ColeMedin", id: "UCMwVTLZIRRUyyVrkjDpn4pA", group: "builders" },
  { name: "IndyDevDan", handle: "indydevdan", id: "UC_x36zCEGilGpB1m-V4gmjg", group: "builders" },
  { name: "AI Jason", handle: "AIJasonZ", id: "UCrXSVX9a1mj8l0CMLwKgMVw", group: "builders" },
  { name: "NetworkChuck", handle: "NetworkChuck", id: "UC9x0AN7BWHpCDHSm9NiJFJQ", group: "builders" },
  { name: "AI Engineer", handle: "aiDotEngineer", id: "UCLKPca3kwwd-B59HNr-_lvA", group: "builders" },
  { name: "Riley Brown", handle: "rileybrownai", id: "UCMcoud_ZW7cfxeIugBflSBw", group: "builders" },
  // Practical use and business
  { name: "The AI Advantage", handle: "aiadvantage", id: "UCHhYXsLBEVVnbvsq57n1MTQ", group: "practical" },
  { name: "Skill Leap AI", handle: "SkillLeapAI", id: "UCwSozl89jl2zUDzQ4jGJD3g", group: "practical" },
  { name: "Nick Saraev", handle: "nicksaraev", id: "UCbo-KbSjJDG6JWQ_MTZ_rNA", group: "practical" },
  { name: "Greg Isenberg", handle: "GregIsenberg", id: "UCPjNBjflYl0-HQtUvOx0Ibw", group: "practical" },
  { name: "Every", handle: "EveryInc", id: "UCjIMtrzxYc0lblGhmOgC_CA", group: "practical" },
  // Open models and technical depth
  { name: "bycloud", handle: "bycloudAI", id: "UCgfe2ooZD3VJPB6aJAnuQng", group: "depth" },
  { name: "Sam Witteveen", handle: "samwitteveenai", id: "UC55ODQSvARtgSyc8ThfiepQ", group: "depth" },
  // Long-form interviews
  { name: "Dwarkesh Patel", handle: "DwarkeshPatel", id: "UCXl4i9dYBrFOabk0xGmbkRA", group: "interviews" },
  { name: "Latent Space", handle: "LatentSpacePod", id: "UCxBcwypKK-W3GHd_RZ9FZrQ", group: "interviews" },
  { name: "Machine Learning Street Talk", handle: "MachineLearningStreetTalk", id: "UCMLtBahI5DMrt0NPvDSoIRQ", group: "interviews" },
];
