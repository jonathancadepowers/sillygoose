// The version of the analysis pipeline: its prompts, its schema, and the rules
// code applies to what the model returns. Stored on every analysis. Bump it
// whenever a change would make a new analysis differ from an old one of the
// same video (a prompt reworded, a field added, a rule tightened), so a
// report can see whether its videos were all analysed the same way.
//   2026-11-22.1  key/mention/sponsor roles, product/model/company kinds, one-tag rule, fresh tags per video
//   2026-11-24.1  governments and their agencies, schools, charities, news outlets and people are never tools
//   2026-11-25.1  the Best Three Moments, chosen after tagging (best.ts)
//   2026-11-30.1  the whole description, its links followed to where they lead; things shown but not said are tools
//   2026-12-02.1  the tl;dr box's "Only watch this video if…" line (watchIf.ts)
//   2026-12-02.2  the tl;dr box's persona chips: who the video is for (personas.ts)
//   2026-12-02.3  chapters: the maker's YouTube chapters from the description, or else the model's (chapters.ts)
export const PIPELINE_VERSION = "2026-12-02.3";
