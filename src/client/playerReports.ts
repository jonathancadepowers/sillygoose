// What the video page does with YouTube's player saying it cannot play
// (site.ts, "The floating video"). The player sends that report in some
// browsers for a video that plays perfectly well, so one report is not taken
// as final. Reports are counted for the whole visit, not per player.

// The codes that mean "cannot play": 100 and 101 and 150 (the video), 153 (the page did not identify itself).
export const CANNOT_PLAY = [100, 101, 150, 153];

export type Verdict =
  | "forget" //  the first report, from a player out of sight: throw it away, change nothing visible
  | "reload" //  the first report, from a player in view: load it afresh at the same moment
  | "giveUp"; // the second report: the panel and television go, timestamps open YouTube

// `reports` counts this one. `inView`: the player is in the panel (forward, small or docked), not warmed out of sight.
export const verdictFor = (reports: number, inView: boolean): Verdict => (reports > 1 ? "giveUp" : inView ? "reload" : "forget");

// How the report is named in the server's log.
export const attemptOf = (reports: number): "first" | "second" => (reports > 1 ? "second" : "first");
