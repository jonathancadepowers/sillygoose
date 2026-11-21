import type { FC } from "hono/jsx";

// Love and pin: the two small buttons a signed-in person gets on every
// insight. Love says "I like this one"; pin says "come back to this". Both
// are kept in their Notebook. src/client/site.ts sends a press to the server
// and keeps every copy of a button on the page in step.

export const HEART = "M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z";
// A pushpin: a head, a flared collar, and the point.
export const PIN_BODY = "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z";
export const PIN_POINT = "M12 17v5";

export const MarkButtons: FC<{ id: string; name: string; loved: boolean; pinned: boolean }> = ({ id, name, loved, pinned }) => (
  <span class="marks">
    <button type="button" class="mark mark-love" data-mark="love" data-item={id} aria-pressed={loved ? "true" : "false"} aria-label={`Love: ${name}`} title="Love">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={HEART} fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
    <button type="button" class="mark mark-pin" data-mark="pin" data-item={id} aria-pressed={pinned ? "true" : "false"} aria-label={`Pin: ${name}`} title="Pin">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" transform="rotate(35 12 12)">
          <path d={PIN_BODY} />
          <path d={PIN_POINT} />
        </g>
      </svg>
    </button>
  </span>
);
