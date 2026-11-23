# Silly Goose backend plan (revised)

Revised 2026-11-22 after an independent adversarial review. The first version was accurate in its audit but about three times too big and in the wrong order. This version replaces it.

## What we are building toward

1. **The report.** Every two weeks: where AI was focused, drawn from every video the curated channels released in that window. Qualitative first. Time-bound, shows its sources, published on the site and on Substack. First draft by Claude inside a Claude Code session, finished by Jonathan.
2. **The personal tool.** Anyone can paste a video and get an analysis, with their own notebook and hide list. It already works. No new work on it until the report exists.

For the next few months the core user is the **report reader**: someone who wants to know where AI's attention is without watching hundreds of videos.

## The principle

**Write one real edition before designing for ten.** The project is four days old and the definitions of tag, sponsor and "key" each changed today. Every schema decision gets cheaper and better once one edition has actually been written. So: fix what loses data, add the three facts a report cannot do without, produce edition 0 with a simple export, then build only what that edition shows is missing.

## Step 1. Stop losing data (do first)

Two live bugs in the ingest, both confirmed in the code.

- **Take every new video, not the newest two.** Today each check takes a channel's two newest videos. A channel that posts three between checks loses one for good. Fix: take every video in the feed we have not seen, published since we began following the channel.
- **Retry failures.** A video whose captions are not ready when we first see it fails for good and is never tried again. Fix: retry a failed curated video for 48 hours.
- **Fail loudly.** If the Shorts check errors, the video is treated as a full video. If a channel's feed fails, it is one log line. Both should be visible: a channel with no videos in a window is flagged.
- **Followed-from date.** Each channel records when we started following it. Ingest never reaches back before that, so adding a channel does not pull in old videos.

## Step 2. Three facts a report cannot do without

- **Publish date** on every video, from YouTube's feed at ingest and from the video's details for pasted links. The report window is by publish date, in one stated time zone.
- **Channel id** on every video, with a small `channels` table seeded from today's list (name, id, group, followed-from date).
- **Pipeline version** on every analysis (the release it ran under), so an edition knows whether its data was produced under one set of rules.

**Curated or not is derived, never stored.** A video belongs to an edition if its channel is followed, it was published in the window, and that was after the followed-from date. This stays correct even when a visitor pastes a followed channel's video before the ingest sees it.

Not in this step: renaming tables, a ledger of every video seen, a "current analysis" pointer.

## Step 3. Edition 0, by hand

A read-only export script. It takes a window and writes a folder.

```
editions/2026-12-A/
  00-brief.md      what this is, the window, the method, the output formats, the rules
  10-corpus.md     the channels (with their group), every video in the window, and every failure with its reason
  20-things.md     tools, models, companies and terms, by how many different channels raised them, key or in passing
  30-videos/       one card per video: summary, key items, takes, each with timestamp, context and the transcript around it
  transcripts/     the full transcripts, for Claude to check anything against
  data.json        the same data, machine-readable
```

- **Quotes come from the transcript, by code.** Each item carries the transcript text around its timestamp. Nothing is asked of the model, so nothing can be invented. Claude quotes from that text.
- **Speakers.** Default to the channel's host. The interview channels are marked "speaker uncertain", because captions do not say who is talking.
- **Claude does the judgement.** Grouping similar takes, reading stance, and saying what a fortnight was about happen at draft time, where the strongest model sees everything at once. They are not baked into the pipeline.
- **Hidden things are included,** marked as hidden.
- **Where it runs.** The data is on production; Claude Code is on your machine. The export runs locally against production through a read-only connection, and writes to a folder that is **kept out of the GitHub repo**, because it holds transcripts.
- **Links use timestamps,** not row anchors, so they keep working after a rerun.

You hand the folder to Claude Code, it drafts, you edit, you publish to Substack by hand (Substack has no publishing API).

## Step 4. Make the edition a thing the site knows

Only after edition 0 exists.

- **An `editions` table:** slug, window, status, the `data.json` snapshot, the final text.
- **The snapshot is the freeze.** An edition stores its own copy of the data. Reruns and later fixes never change a published edition.
- **A plain page** on the site that renders it. Interactive features wait until we know what readers use.
- **A citation checker:** every video and timestamp cited resolves, and every quote is found in the transcript near that timestamp. Runs before publishing.
- **A review list:** tools with no verified link, things that appear once, names the captions likely misheard.
- **Backups.** Editions are the only data we cannot regenerate.

## Step 5. Targeted pipeline changes, only where edition 0 hurt

- Change extraction only for problems the first draft actually ran into.
- **A fixed check set first:** about 10 videos whose current output is saved. Before any prompt change ships, compare the new output against it. No hand labelling.
- **Corrections that stick:** when the same manual fix keeps recurring, add a small override on the thing (name lock, kind, tag) that a rerun cannot undo. Not before.

## Things to settle alongside (not schema)

- **Public transcripts.** The "AI prompt" link serves a video's full transcript to anyone. That is a copyright and scraping exposure that grows with audience. Decide: sign-in only, or the stretch around a moment only.
- **Creators.** The report stands in for watching 26 named people. Credit and link every video, publish the channel list and the method, and offer an opt-out. A "sponsor" label is a public claim about a creator and needs care.
- **Skew.** Eight of the 26 channels are news roundups covering the same releases, and daily channels dominate the count. The export carries each channel's group so the draft can weigh that, and the method says so.
- **Paid lookups on page views.** Each video page view can trigger a paid refresh of view counts, at most hourly. Fine now; a cost that scales with traffic and crawlers.
- **Dependencies.** The transcript provider is the binding one, not the model. The model's price is announced to double on 2027-01-01, to about 20 cents a video.

## Deferred until there are users or measurements

- The personal tool's ownership model: a user's own list, per-account limits, pins that survive reruns.
- Moving kind, tag and maker onto the thing; relations between things.
- A separate structure for takes.
- A ledger of every video seen; an ingest run log.
- A spend ledger and our own budget guard.
- A vector index for matching.
- Re-runnable "passes" in place of the one-off scripts.
- Token budgeting and a single-file export.

## Decisions

1. **Export shape:** a folder. No single-file version for now.
2. **Visitors' videos:** never in the report. **Unlisted** (reachable by link, absent from the library and Trends), not private. No ownership model yet.
3. **Reruns and published editions:** an edition is frozen by its snapshot.
4. **New channels mid-window:** a channel counts from its followed-from date, so in practice from the next edition.

## Cost

- Per edition at 50 videos: about $5 to $6 of analysis. At 75: about $8 to $9.
- Steps 1 to 4 add no per-video cost.
- The export, the draft and the edit cost nothing beyond your Claude usage.
