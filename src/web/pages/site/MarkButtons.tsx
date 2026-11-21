import type { FC } from "hono/jsx";

// Love and pin: the two small marks a signed-in person gets on every
// insight. Love says "I like this one"; pin says "come back to this". Both
// are kept in their Notebook. src/client/site.ts sends a press to the server
// and keeps every copy of a mark on the page in step.
//
// They are drawn like two small stickers, with no box round them: a plump
// heart leaning a little to the left and a pushpin leaning to the right, each
// with an ink outline and a glint. Not set, a mark is only a pale wash of its
// colour; set, it is filled with it (pink for love, yellow for a pin).

// A plump heart.
export const HEART = "M12 20.6C5.6 15.8 2.6 12.5 2.6 8.7 2.6 5.8 4.8 3.6 7.6 3.6c1.8 0 3.3.9 4.4 2.4 1.1-1.5 2.6-2.4 4.4-2.4 2.8 0 5 2.2 5 5.1 0 3.8-3 7.1-9.4 11.9z";
const HEART_GLINT = "M6.5 8.9c0-1.2.8-2.2 1.9-2.4";
// A pushpin: a head, a flared collar, and the point.
export const PIN_BODY = "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z";
export const PIN_POINT = "M12 17v5.4";
const PIN_GLINT = "M11.3 7.2v3.4";

// An eye, struck through: hide. On an analysis page a third switch takes the
// thing an insight is about off the person's pages from then on, in every
// video and under every name (see src/web/notebook.ts).
const EYE = "M2.2 12c2.3-4.2 5.7-6.3 9.8-6.3s7.5 2.1 9.8 6.3c-2.3 4.2-5.7 6.3-9.8 6.3S4.5 16.2 2.2 12z";

// `hidden`: given (true or false) where the Hide switch belongs.
// `tips`: say what each does in the site's own small label over the button
// (see [data-tip] in site.css) in place of the browser's slower one.
export const MarkButtons: FC<{ id: string; name: string; loved: boolean; pinned: boolean; hidden?: boolean; tips?: boolean }> = ({ id, name, loved, pinned, hidden, tips }) => (
  <span class="marks">
    <button type="button" class="mark mark-love" data-mark="love" data-item={id} aria-pressed={loved ? "true" : "false"} aria-label={`Love: ${name}`} title={tips ? undefined : "Love"} data-tip={tips ? "Love this" : undefined} data-tip-on={tips ? "Loved" : undefined}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <g fill="none" stroke-linecap="round" stroke-linejoin="round" transform="rotate(-9 12 12)">
          <path class="mark-shape" d={HEART} stroke-width="2.1" />
          <path class="mark-glint" d={HEART_GLINT} stroke-width="1.7" />
        </g>
      </svg>
    </button>
    <button type="button" class="mark mark-pin" data-mark="pin" data-item={id} aria-pressed={pinned ? "true" : "false"} aria-label={`Pin: ${name}`} title={tips ? undefined : "Pin"} data-tip={tips ? "Pin for later" : undefined} data-tip-on={tips ? "Pinned" : undefined}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <g fill="none" stroke-linecap="round" stroke-linejoin="round" transform="rotate(32 12 12)">
          <path class="mark-point" d={PIN_POINT} stroke-width="2.1" />
          <path class="mark-shape" d={PIN_BODY} stroke-width="2.1" />
          <path class="mark-glint" d={PIN_GLINT} stroke-width="1.7" />
        </g>
      </svg>
    </button>
    {hidden != null && (
      <button type="button" class="mark mark-hide" data-mark="hide" data-item={id} aria-pressed={hidden ? "true" : "false"} aria-label={`Hide: ${name}`} title={tips ? undefined : "Hide"} data-tip={tips ? "Hide this from now on" : undefined} data-tip-on={tips ? "Hidden. Press to show" : undefined}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <g fill="none" stroke-linecap="round" stroke-linejoin="round">
            <path class="mark-shape" d={EYE} stroke-width="2.1" />
            <circle class="mark-point" cx="12" cy="12" r="2.6" stroke-width="2.1" />
            <path class="mark-point mark-strike" d="M4.6 19.6L19.4 4.4" stroke-width="2.1" />
          </g>
        </svg>
      </button>
    )}
  </span>
);
