import type { FC } from "hono/jsx";

// The goose as inline vector shapes, traced from the logo artwork. It is
// inline (not an <img>) so CSS can move the wings: "goose-near" and
// "goose-far" are the two wings, "goose-body" is everything else.
// Generated from the traced polygons; the coordinates are not hand-tuned.
export const Goose: FC<{ class?: string }> = (props) => (
  <svg
    class={`goose ${props.class ?? ""}`}
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 1038 662"
    stroke-width="3"
    stroke-linejoin="round"
    role="img"
    aria-label="Silly Goose"
  >
    <g class="goose-far">
      <polygon points="256,17 287,172 297,182 372,218 494,203 481,188 270,15 262,12" fill="#fa710b" stroke="#fa710b" />
      <polygon points="375,219 522,361 550,363 556,359 499,205" fill="#e1590f" stroke="#e1590f" />
    </g>
    <g class="goose-body">
      <polygon points="329,511 79,635 219,648" fill="#213550" stroke="#213550" />
      <polygon points="393,532 343,500 227,639 226,655 231,656 237,646" fill="#e3e3e6" stroke="#e3e3e6" />
      <polygon points="542,589 397,532 234,652 236,655" fill="#c04f10" stroke="#c04f10" />
      <polygon points="556,422 402,532 545,589" fill="#e45a12" stroke="#e45a12" />
      <polygon points="724,386 557,418 549,585 726,392" fill="#fb7406" stroke="#fb7406" />
      <polygon points="507,365 557,417 714,385 583,367 557,359 550,364 511,361" fill="#faa04c" stroke="#faa04c" />
      <polygon points="936,238 905,220 853,220 807,243 671,331 632,347 574,362 730,386 796,333 822,323 852,319 836,258 842,244 853,241 864,247 921,301 928,303 938,269" fill="#223552" stroke="#223552" />
      <polygon points="840,247 837,258 853,318 921,314 929,309 864,248 853,242" fill="#e2e2e7" stroke="#e2e2e7" />
      <polygon points="938,244 939,269 930,293 930,307 1014,301 1029,296 1031,287 1027,281 970,260 942,242" fill="#f9730d" stroke="#f9730d" />
    </g>
    <g class="goose-near">
      <polygon points="75,246 162,371 391,529 297,323" fill="#414449" stroke="#414449" />
      <polygon points="6,64 64,186 304,329 323,332 533,409 549,411 361,231" fill="#223552" stroke="#223552" />
      <polygon points="304,330 394,532 402,531 556,420 550,412 539,412 323,333" fill="#14243b" stroke="#14243b" />
    </g>
  </svg>
);
