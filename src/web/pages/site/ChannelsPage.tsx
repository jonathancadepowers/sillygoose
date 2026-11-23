import type { FC } from "hono/jsx";
import { Subscribe } from "./Subscribe.js";
import { SiteLayout } from "./SiteLayout.js";
import type { Viewer } from "../../auth/session.js";
import type { ChannelList } from "../../channelList.js";

// The channels and the method: which YouTube channels the site follows, and
// how a video on one of them becomes a line in a report. The list is the
// editorial choice everything else rests on, so it is published. This page
// should stay true to the code: the list is src/ingest/channels.ts, the
// looking is src/ingest/run.ts and src/worker/index.ts, and what an edition
// says of its own making is in its file (content/editions/).
const day = (d: string): string => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export const ChannelsPage: FC<{ list: ChannelList; viewer?: Viewer | null }> = ({ list, viewer }) => (
  <SiteLayout title="Channels & Method" current="channels" viewer={viewer}>
    <article class="analysis prose">
      <div class="analysis-head">
        <h1 class="analysis-title">Channels &amp; Method</h1>
      </div>
      <p class="prose-date">
        {list.total} channels · {list.videos} videos analysed since {day(list.from)}
      </p>

      <p>
        <a href="/report">Silly Goose Field Notes</a> is written from every video published by the {list.total} YouTube channels below, and from nothing else. This page lists them and says how a video becomes a line in a report. Which channels are read decides what the
        report can say, so the list is published.
      </p>

      <h2>The channels</h2>
      <p>
        The list was chosen by hand by the person who runs the site. It is sorted into five groups by what a channel mostly does. The order inside a group means nothing. The number is how many of a channel's videos Silly Goose has analysed since it began
        following it.
      </p>
      {list.groups.map((g) => (
        <section class="ch-group">
          <h3 class="ch-label">
            {g.label} <span class="ch-dim">{g.channels.length}</span>
          </h3>
          <ul class="ch-list">
            {g.channels.map((c) => (
              <li>
                <a href={`https://www.youtube.com/@${c.handle}`} target="_blank" rel="noopener noreferrer">
                  {c.name}
                </a>
                <span class="ch-end">
                  <span class="ch-dim" title={`${c.videos} ${c.videos === 1 ? "video" : "videos"} analysed since ${day(c.since)}`}>
                    {c.videos}
                  </span>
                  <Subscribe id={c.id} name={c.name} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <h2>How a video gets in</h2>
      <ul>
        <li>Every three hours Silly Goose looks at each channel's public feed on YouTube and takes every video published since the channel was first followed that it does not already have.</li>
        <li>Shorts are passed over, and so are videos longer than three hours. Everything else is taken, whatever its subject: nobody picks which videos count.</li>
        <li>A video needs a transcript. If its captions are not ready, it is tried again for two days after it was published. A video that still cannot be read is named under the sources of the report it would have been in.</li>
        <li>YouTube's feed shows only a channel's 15 newest uploads. Looking every three hours is meant to stay ahead of that.</li>
        <li>A channel added later is followed from that day on. Its earlier videos are never taken and are no part of any report.</li>
      </ul>
      <p>
        These videos are also in the <a href="/library">Analysis Library</a> and counted on the <a href="/trends">Trends</a> page, alongside any video a visitor has pasted in.
      </p>

      <h2>How a video is read</h2>
      <p>
        A model (Google's Gemini) reads the transcript and breaks the video down into the tools it mentions, the terms it uses, and its tips and takes, each tied to the moment it comes up. The breakdown is made from what was said, and it is published as a page of
        its own, so anything a report says about a video can be checked against it and against the video.
      </p>

      <h2>How the report is written</h2>
      <ul>
        <li>A second model (Anthropic's Claude) writes each edition from the breakdowns of every video in the window. That model is the "I" in the text. It is AI aggregating AI, and it is meant to be read that way.</li>
        <li>It reports what people argued, not what happened. It is not a news digest.</li>
        <li>A topic's size is the number of different channels with a video behind it. Counting channels, not mentions, keeps one prolific creator from looking like a movement.</li>
        <li>Every video, count and moment cited is looked up in the data when the edition is built, so the model cannot cite a video that is not there.</li>
        <li>A line under "What was said" is the point as the breakdown records it, not a quotation. The time beside it opens the video at that moment.</li>
        <li>An edition is marked as a draft until a person has finished editing it.</li>
      </ul>

      <h2>The editor's notes</h2>
      <p>
        The person who runs the site does not rewrite the model's text. Where they disagree with a phrase, they mark it and say why, the model that wrote the edition answers, and the whole exchange stays on the page as a numbered note. The text under the note is left
        as it was written.
      </p>

      <h2>What to keep in mind</h2>
      <ul>
        <li>Models mishear and misread. If a line matters to you, check it at the source.</li>
        <li>Nobody, human or model, has tested the tools a report names.</li>
        <li>{list.total} channels in English are a view of the conversation about AI, not the whole of it.</li>
        <li>On the Trends page, a tool that is in a video because it paid to be is left out of the counts.</li>
        <li>Silly Goose carries no advertising.</li>
      </ul>

      <h2>Changes and contact</h2>
      <p>
        The list will change, and this page will change with it. To suggest a channel or point out a mistake, email <a href="mailto:jp@jpowers.io">jp@jpowers.io</a>.
      </p>
    </article>
  </SiteLayout>
);
