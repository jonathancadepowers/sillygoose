import type { FC } from "hono/jsx";

// Pin: the small mark a signed-in person gets on every insight. It says
// "come back to this", and is kept in their Notebook. src/client/site.ts
// sends a press to the server and keeps every copy of a mark on the page in
// step.
//
// It is drawn like a small sticker, with no box round it: a pushpin leaning
// to the right, with an ink outline and a glint. Not set, it is only a pale
// wash of yellow; set, it is filled with it.

// A pushpin: a head, a flared collar, and the point.
export const PIN_BODY = "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z";
export const PIN_POINT = "M12 17v5.4";
const PIN_GLINT = "M11.3 7.2v3.4";
// A heart: on the person's public profile.
export const HEART_PATH = "M12 20.5s-8-4.8-8-10.4A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 8 2.7c0 5.6-8 10.4-8 10.4z";

// An eye, struck through: hide. On an analysis page a third switch takes the
// thing an insight is about off the person's pages from then on, in every
// video and under every name (see src/web/notebook.ts).
const EYE = "M2.2 12c2.3-4.2 5.7-6.3 9.8-6.3s7.5 2.1 9.8 6.3c-2.3 4.2-5.7 6.3-9.8 6.3S4.5 16.2 2.2 12z";

// `hidden`: given (true or false) where the Hide switch belongs.
// `tips`: say what each does in the site's own small label over the button
// (see [data-tip] in site.css) in place of the browser's slower one.
// `noun`: what kind of thing Hide would hide ("tool", "term", "tip"), named in its label.
// `share`: a fourth switch that shares the insight on a page of its own (routes/shares.tsx).
// `hearted`: given (true or false) where the heart belongs, straight after the
// pin: it puts the insight on the person's public profile (src/web/profile.ts).
export const MarkButtons: FC<{ id: string; name: string; pinned: boolean; hidden?: boolean; tips?: boolean; noun?: string; share?: boolean; hearted?: boolean }> = ({ id, name, pinned, hidden, tips, noun, share, hearted }) => (
  <span class="marks">
    <button type="button" class="mark mark-pin" data-word="Pin" data-mark="pin" data-item={id} aria-pressed={pinned ? "true" : "false"} aria-label={`Pin: ${name}`} title={tips ? undefined : "Pin"} data-tip={tips ? "Pin for later" : undefined} data-tip-on={tips ? "Pinned" : undefined}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <g fill="none" stroke-linecap="round" stroke-linejoin="round" transform="rotate(32 12 12)">
          <path class="mark-point" d={PIN_POINT} stroke-width="2.1" />
          <path class="mark-shape" d={PIN_BODY} stroke-width="2.1" />
          <path class="mark-glint" d={PIN_GLINT} stroke-width="1.7" />
        </g>
      </svg>
    </button>
    {hearted != null && <HeartMark id={id} name={name} hearted={hearted} />}
    {share && (
      <button type="button" class="mark mark-share" data-word="Share" data-mark="share" data-item={id} aria-label={`Share: ${name}`} data-tip={`Share this ${noun ?? "insight"}`}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <g fill="none" stroke-linecap="round" stroke-linejoin="round">
            <path class="mark-shape" d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" stroke-width="2.1" />
            <path class="mark-point" d="M12 15V3.5M7.5 8l4.5-4.5L16.5 8" stroke-width="2.1" />
          </g>
        </svg>
      </button>
    )}
    {/* Hide last, at the far end, so it is not pressed by mistake for Share. */}
    {hidden != null && <HideMark id={id} name={name} hidden={hidden} tips={tips} noun={noun} />}
  </span>
);

// The heart by itself: it puts the insight on the person's public profile (src/web/profile.ts,
// pressed by src/client/profile.ts). It is a switch beside the pin on an analysis page, and on a
// report's Tools and Tips rows the only one (`class` places it there).
export const HeartMark: FC<{ id: string; name: string; hearted: boolean; class?: string }> = ({ id, name, hearted, class: place }) => (
  <button type="button" class={place ? `mark mark-heart ${place}` : "mark mark-heart"} data-word="Heart" data-mark="heart" data-item={id} aria-pressed={hearted ? "true" : "false"} aria-label={`Add to your profile: ${name}`} data-tip="Add to your profile" data-tip-on="On your profile">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path class="mark-shape" d={HEART_PATH} stroke-width="2.1" stroke-linejoin="round" />
    </svg>
  </button>
);

// The hide switch by itself: for a row that is a thing and not one insight (the Trends page).
// `id` is any insight about the thing; the server works out the thing from it.
export const HideMark: FC<{ id: string; name: string; hidden: boolean; tips?: boolean; noun?: string }> = ({ id, name, hidden, tips, noun }) => (
  <button type="button" class="mark mark-hide" data-word="Hide" data-mark="hide" data-item={id} aria-pressed={hidden ? "true" : "false"} aria-label={`Hide: ${name}`} title={tips ? undefined : "Hide"} data-tip={tips ? `Hide this ${noun ? `${noun} ` : ""}from future analyses` : undefined} data-tip-on={tips ? "Hidden. Press to show" : undefined}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path class="mark-shape" d={EYE} stroke-width="2.1" />
        <circle class="mark-point" cx="12" cy="12" r="2.6" stroke-width="2.1" />
        <path class="mark-point mark-strike" d="M4.6 19.6L19.4 4.4" stroke-width="2.1" />
      </g>
    </svg>
  </button>
);
