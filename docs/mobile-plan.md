# Mobile Plan: Making Silly Goose Easy to Use on a Phone

*Written 2026-11-26. Based on a review of the whole front end by twelve agents and on my own check of the pages at phone sizes. Every claim was checked against the code. The full list of 165 findings, each with file:line evidence and a suggested fix, is in [mobile-review-findings.md](mobile-review-findings.md). The IDs in brackets below point to it.*

## Summary

The site was built at desktop width and then narrowed for phones. On a phone that shows up in four ways:

1. **The main action is never on screen.** On Shuffle, about 260–310px of navbar, sentence, filters and credit sit above the video. **Next** is around y=900–990, but a phone shows about 550–620px. You scroll down to press Next, then back up to watch the next clip, on every card [SL-1, SL-2, SI-3]. A swipe on the video does nothing, because the video blocks vertical drags [SL-3, SI-2].
2. **Touch users miss what mouse users get.**
   - Every explanation (the `[data-tip]` labels on chips, pins, hearts, Hide and the rail) appears only on hover, which phones don't have [FND-7].
   - Hiding an insight in Shuffle needs a right-click, so it can't be done on an iPhone [SL-15, SI-5].
   - Most controls are 17–34px tall, against the usual 44px minimum for a finger [FND-8].
3. **Foundation bugs make every page slightly wrong on iOS.**
   - Pages are sent with no `<!doctype html>`, so every browser renders them in quirks mode [CHROME-11].
   - Four text fields are under 16px, so iOS zooms the page when you tap one [FND-10].
   - Dialogs are sized with `100vh` and can't scroll, so on short screens their bottom is cut off [FND-1, FND-2].
   - **Confirmed in the browser:** at 375px wide, an analysis page is 437px wide. The hidden 200px chip tooltips stick out past the right edge, so the page zooms out or pans sideways [GLB-M1].
4. **Layout depends only on width, and the breakpoints are scattered.** There are 11 different widths (420 to 1140) and none of them looks at height. Two results:
   - The Duo's inner screen in portrait (669px) gets the desktop layout on some pages and a stretched phone layout on others.
   - Every landscape phone, and the Duo's inner screen in landscape (951×669), gets the full desktop layout on a screen about 330–600px tall [FND-18, SL-4].

The plan has six phases. Phase 0 is a day of site-wide fixes that make every later phase easier to test. Phase 1 rebuilds Shuffle for phones, since that matters most to you. Phases 2–4 go page by page. Phase 5 replaces the breakpoints with a small set that includes height.

## Status (2026-11-26)

All five phases shipped to sillygoose.tv the same day, one deploy per phase. Checked in the browser pane at all eight sizes (no page wider than the screen; on Shuffle the video and Next are always on screen together) and in Safari on the iPhone Duo simulator.

**Settled by testing:**
- The Duo's outer screen gives Safari a **382 × 580** viewport (screen 466 × 678), with a touch pointer. The Viewport Segments API is not on by default.
- In iOS Safari, turning sound on in Shuffle with `postMessage` works, and the sound carries over to the next card. So the single long-lived player in 1.4 was **not needed** and was not built.

**Decisions taken (the four open questions):** a sticky navbar that hides while scrolling down; Shuffle stays reachable from the Library sentence only (your earlier choice); the sentence shrinks to one line on Shuffle phones; profile links keep opening a new tab.

**Left out, on purpose:**
- Replacing the 11 existing breakpoints with four tiers (Phase 5.1). It would shift layouts at widths that work today, page by page, without a design review. New rules use the tiers instead.
- Splitting `site.js` per page (Phase 5.5): 33 kB gzipped, not worth the risk now.
- The scrub strip under Shuffle's video (1.4): the countdown jumps to the moment, and More has Back 10 seconds.
- Opening Field Notes moments in a docked player: they open in the same tab on a phone instead.

## Screens We Design For

| Screen | CSS size (portrait) | Notes |
|---|---|---|
| iPhone SE | 375 × 667 | Smallest common phone; about 550px visible under Safari's bars |
| iPhone 17 / 17 Pro | 393–402 × 852–874 | The typical phone |
| iPhone 17 Pro Max | 440 × 956 | |
| **iPhone Duo, outer screen** | 466 × 678 (screen) | Wider than a phone but short. *Unconfirmed:* reports of WebKit's Safari 27.1 post say Safari keeps pages out of a side-control strip, so the real web viewport is about **382 × 580–618**. Plan for both until checked in the simulator. |
| **iPhone Duo, inner screen** | 669 × 951 / 951 × 669 | From the simulator's display profile (2007×2853 at 3×). Opening or closing the phone switches screens, which reaches the page as a resize in the middle of a session. |
| Landscape phones | 667–956 × 375–440 | Wide but very short |

The Duo also supports a half-open "book" pose. Safari 27.1 is reported to have the Viewport Segments API, but only behind a flag, so it is optional polish (Phase 5). That claim is unconfirmed.

---

## Phase 0: Foundations (about 1 day, site-wide, low risk)

These are small, independent fixes. Each makes the site behave correctly on iOS, and together they make later phases testable in a way that matches production.

1. **Add `<!doctype html>`** to every page response, using Hono's `jsxRenderer({ docType: true })` or a small `page()` helper. Afterwards, re-check the home hero, chips, tables and inline SVG at 375, 466 and 669. [CHROME-11]
2. **Stop hidden tooltips widening the page.** Give `[data-tip]::after` `display: none` at rest and turn it on only when shown, and add `html, body { overflow-x: clip }` as a safety net. This fixes the 437px analysis page and any other page with chips near the right edge. [GLB-M1]
3. **No zoom on focus.** Every text field gets at least 16px: `.ask-input` (15px), `.prompt-text` (13.5px), `.nb-search` (14px), the profile comment box (14px) and the share start-time field. Add `enterkeyhint` and the right `inputmode`. [CHROME-1, FND-10, NB-2, PF-2, AN-PR-1, SH-3]
4. **Dialogs fit and scroll.**
   - Size dialogs with `dvh` and `svh` instead of `100vh`.
   - Let the body of every dialog scroll (`min-height: 0; overflow: auto`) while the header and buttons stay put.
   - Add `overscroll-behavior: contain`.
   - Lock the page behind an open dialog with `html:has(dialog[open]) { overflow: hidden }`.
   - On phones, show dialogs as bottom sheets (full width, rounded top) so buttons sit near the thumb and above the keyboard. Use `interactive-widget=resizes-content` in the viewport meta and `visualViewport` where the keyboard still covers them.
   [FND-1, FND-2, FND-12, CHROME-4, CHROME-17, DLG-1, AN-DLG-1, GLB-M3, KB-1, BROWSE-M4]
5. **Close buttons people can hit.** Give the dialog X and the player knobs a 44×44 hit area and full opacity, and make every dialog close on a backdrop tap. [FND-3, CHROME-5, DLG-2]
6. **Hover that doesn't stick.** Move every ungated `:hover` style into `@media (hover: hover)`, add `:active` press feedback, and set `-webkit-tap-highlight-color: transparent` and `touch-action: manipulation` on controls. [CHROME-18, POL-1, FND-16, FND-17, SL-17, SI-M2]
7. **Small iOS details.**
   - Add `-webkit-text-size-adjust: 100%`.
   - Add an `apple-touch-icon`, `theme-color` and a minimal manifest, so "Add to Home Screen" looks right.
   - Write every fixed offset as `max(16px, env(safe-area-inset-*))`. That is harmless today and ready for `viewport-fit=cover` later.
   - Make the navbar's home link cover only the logo, not the whole bar, so a near-miss on ☰ or the avatar doesn't send you home.
   Raise the smallest text (10–12px labels on cards and in the account menu) to at least 13px on phones, and give every keyboard-only flow a touch equivalent. [CHROME-20, FND-11, BROWSE-M2, CHROME-23, FND-19, FND-9, BROWSE-M1, CHROME-2, CHROME-19, FND-21]
8. **One bottom-corner manager.** Today the preview toast, heart toasts, progress pill, `.toast-stack` and corner TV each pick their own offset and z-index. They pile up and cover controls on a short screen.
   - Give them one stacking container in the bottom-left, with a shared `--bottom-inset` that pages such as Shuffle can raise.
   - On phones, make the "early research preview" toast a single slim line, and remember the dismissal for signed-out visitors across sessions.
   [FND-5, AN-MISS-1, GLB-M4, CHROME-7, RP-4, SL-14, SI-18, AN-PILL-1]

---

## Phase 1: Shuffle on Phones (about 3–4 days) — the priority

**Goal:** at 375×667, and on the Duo's outer screen (both 466×678 and the possible 382×580), the video, the insight's title, its first lines and **Next** are all on screen at once, without scrolling. You move on by tapping Next or swiping up on the video, like Shorts. Your rules for Shuffle all stay: it advances only when you act, there's variety, the video autoplays muted before the moment, and so on.

### 1.1 A one-screen layout (the core change)
*[SL-1, SI-1, SL-19, SL-M2, SI-M4]*

Below 760px (later the `--fold` tier), `.sf-page` becomes exactly one screen tall, `height: calc(100svh - var(--nav-h))`. It is a grid of five rows:

```
┌──────────────────────────────┐
│ ☰   SILLY 🪿 GOOSE      ?  N │  navbar (52px on short screens)
├──────────────────────────────┤
│ [All · Any time ▾]  Channel… │  one compact bar: filter button + credit
├──────────────────────────────┤
│                              │
│        YouTube video         │  16:9, full width
│   ◯ Comes up in 8            │
├──────────────────────────────┤
│ TOOL  OpenCode               │  card, flexible height,
│ An open-source terminal…     │  description clamped to 3 lines,
│ More ▾                       │  "More" expands it in place
├──────────────────────────────┤
│  ◀   📌   ♡   ⤴   ⋯   Next ▶ │  bottom bar, fixed in the grid,
└──────────────────────────────┘  above the safe area
```

- **The Library/Shuffle sentence** ("Show me full videos or one insight at a time") takes 59–86px on phones. Fold it into the menu, or shrink it to a single 32px line above the bar. *(Your call: see Decisions.)* [SL-7]
- **Filters** take two wrapped rows of 28px pills (76px) above the video on every card. Replace them with one 44px button such as "All · Any time ▾". It opens a bottom sheet holding both groups as 44px pills. Move the filters out of `.sf-col` so they stop sliding with each card. [SL-6, SI-12]
- **Card:** on phones, put the kind chip on its own line so long titles don't wrap into five lines. Clamp the description to about three lines with a **More** button, and make the link/search chip 32–44px tall. [SL-8, SL-M3, SI-14, SL-M4]
- **Video title:** today it is cut off, with the full title only in a hover tooltip. Let a tap on the credit line expand it. [SL-18, SI-26]
- **The orange "here it is" ring** is painted under the iframe on phones, so nobody sees it. Draw it on a layer above the iframe. [SL-9, SI-10]

### 1.2 Navigating between cards
*[SL-3, SI-2, SI-4, SL-12, SI-9, SI-23, SL-11, SI-13, SL-2, SI-3]*

- **A bottom bar holds Previous and Next together**, with Next the largest target, at the place your thumb rests. Today Previous is a 34px icon at the top and Next is at the bottom, far apart.
- **Swiping:**
  - A swipe up on the video means Next, and a swipe down means Previous. That works because the page no longer scrolls.
  - Drop `touch-action: pan-x` on the video's hit area in favour of a non-passive handler.
  - While dragging, turn off the transition so the card follows the finger, and use flick speed as well as distance.
  - Handle `touchcancel`.
  - Set `overscroll-behavior-y: contain` so a swipe down doesn't trigger pull-to-refresh.
  - Respect `prefers-reduced-motion`. [SI-M3]
- **Safety net:** if the page is somehow scrolled when a new card shows, scroll the video back into view.
- **A one-time hint** ("Swipe up for the next insight") on a person's first phone visit. [SI-27]
- **History:** use `replaceState` for each card instead of `pushState`, so Back leaves Shuffle instead of stepping back through 30 cards. Keep the card's URL shareable. [SI-24]

### 1.3 Actions on touch
*[SL-5, SI-11, SL-21, SL-15, SI-5, SL-10, SI-22]*

- The phone row has five buttons in a four-column grid, so **Analysis** wraps onto its own row. Replace the row with the bottom bar: ◀, Pin, Heart, Share, **⋯ More**, and **Next ▶**. Show a short word under each icon.
- **⋯ More** opens a bottom sheet with Hide this insight, Hide this tool everywhere, Open full analysis, and Copy link. This makes **Hide reachable on iPhone** for the first time.
- On touch screens wider than 760px (the Duo inner screen in landscape, iPads), the rail's icons get visible words, since hover tooltips never appear there. Remove the "(P)"-style keyboard hints when no keyboard is in use.
- **Share** opens the system share sheet with `navigator.share`, and **Analysis** opens in the same tab on phones. Today both open new tabs on iPhone. [SI-17]
- The rail's tooltips are clipped by `.sf { overflow: hidden }`. [SL-M5]
- Remove the dead `.sf-pin-word` code.

### 1.4 The video on iOS
*[SI-6, SI-7, SI-15, SI-16, SL-13, SI-M5]* — **needs testing on a real iPhone or the simulator first**

- **The suspected problem:** each card creates a new YouTube iframe and turns sound on with `postMessage`. WebKit only allows sound after a tap inside the frame that plays it. So with sound on, new cards may stall or pause, and the sound button itself may pause the video.
- **The fix:** keep **one long-lived player iframe** on iOS and swap cards with `loadVideoById({ videoId, startSeconds })`. Once the person taps for sound, the unlock lasts for the whole session.
- **Tapping the video:**
  - The first tap turns sound on (with a visible "Sound on" flash). Later taps pause or resume.
  - When autoplay is blocked (for example in Low Power Mode), show a big ▶ on the card instead of an endless "Loading the video…".
- **Seek:** add a thin scrub strip under the video, kept outside the swipe area, plus a "back 10s" button.
- **Countdown:** tapping "Comes up in 8" skips straight to the moment.
- If a queued video turns out not to be embeddable, skip it automatically instead of showing a dead card. [SI-M1]

### 1.5 Landscape and the Duo's inner screen
*[SL-4, SI-8, SL-M1, SL-16, SI-19, SI-M6]*

- **Short landscape screens:** add `@media (orientation: landscape) and (max-height: 720px)`. Show two columns: the video on the left, sized by height (`width: min(60vw, (100dvh − nav) × 16/9)`), and the card plus action bar on the right. This covers landscape phones and the Duo inner screen in landscape (951×669). Today these get a 640px video that doesn't fit the height.
- **Duo inner portrait (669×951):** use the same one-screen layout as phones, with a larger card and the description clamped at five lines instead of three.
- **Opening or closing the Duo** switches screens and resizes the page. Everything above is pure CSS, so it re-flows without any JavaScript re-measuring.

### 1.6 Performance
*[SL-20, SI-20, SI-25, SI-21, SI-28]*

- Load one player plus thumbnails for the queued cards, instead of three live iframes.
- Pause the 250ms timer when the tab is hidden.
- Show a pressed state on Next while the next card loads.
- Narrow the `aria-live` region to the card's title, so screen readers don't re-read the whole column every 250ms.

**Done when:** at 375×667, 466×678, 382×580, 669×951, 951×669 and 852×393, Next and the video are both visible without scrolling, a swipe moves between cards, and Hide works on iPhone. Sound behaviour also needs checking in the iOS simulator.

---

## Phase 2: The Analysis Page (about 2–3 days)

1. **Corner TV → a docked mini-player on phones.**
   - While playing, the TV grows to 232×162px on every screen, because its rule beats the phone rule. On a 375px phone it covers the right-hand buttons of every row.
   - On phones, replace it with a slim 64px bar docked at the bottom: thumbnail, title, play/pause, enlarge and close.
   - Minimizing pauses the video instead of muting it.
   - Pad the page by the bar's height.
   [AN-PIP-1, FND-4, AN-PIP-2, FND-13, AN-PIP-3]
2. **Best Three Moments viewer as a full-screen sheet on phones.**
   - Today the three moments stack under the video, so reading moment 2 scrolls the video out of view.
   - On phones, use a full-screen sheet with the video fixed at the top and the moments in a swipeable carousel (scroll-snap, one card per screen).
   - Clamp each description, put Previous/Next in a footer, and respect safe areas and landscape height.
   - The "▶ 1:35" chip becomes the whole card's tap target.
   [AN-BEST-1, AN-BEST-3, AN-BEST-4, AN-MISS-2, AN-MISS-4]
3. **Viewer sound and controls.** It is muted with no controls. Add Sound, Pause and Fullscreen buttons, using the same iOS player approach as Shuffle (1.4). [AN-BEST-2]
4. **Row action strips.**
   - Each strip is five unlabelled 32px icons: Context, Pin, Heart, Hide, Share. On touch, raise it to 44–48px and show a word under each icon.
   - Move **Hide** to the far end, away from Share.
   - After a hide, show a **toast with Undo**. Hide applies across every video, and today undoing it means finding the section's Hidden tab.
   [AN-ROW-1, AN-ROW-2, FND-6, FND-8]
5. **Section tabs** ("Tools / Frontier models / …") overflow at phone width. Make them a horizontal scroll row with fade edges, and keep the Hidden tab reachable. [AN-SEC-1, GLB-M2]
6. **Reading flow.**
   - About 1,300px sit above the first section on a phone, and every section starts closed.
   - On phones, start the summary clamped at four lines with "Read more".
   - Add a sticky jump bar (Tools 23 · Terms 9 · Tips 5) that opens and scrolls to each section.
   - Make the title chips at least 32px, with their explanations in a one-line legend instead of hover tooltips.
   [AN-FLOW-1, AN-CHIP-1, AN-MISS-3]
7. **Timeline arcs on touch.** A first tap arms an arc and a second plays it, which nobody would guess. Show a small "Tap again to play" label on the first tap, and enlarge the "+N" targets. [AN-TL-2]
8. **Housekeeping.**
   - Stop re-measuring every row on each Safari toolbar resize.
   - Remove the unused `.item-short` code.
   - Stop the live page piling up timeline listeners when it re-wires.
   [AN-PERF-1, FND-14, AN-TL-1]

---

## Phase 3: Home, Library, Trends and Navigation (about 2 days)

1. **Navigation you can reach with a thumb.** Today the only navigation is a top-left ☰ that scrolls away. Two options, *your call*:
   - **(a)** A sticky navbar that hides while you scroll down and comes back when you scroll up. This is cheap.
   - **(b)** A bottom tab bar on phones: Library, Shuffle, Trends, Field Notes, Me. It is more work, and Shuffle would hide it to keep its one-screen layout.

   Either way, make menu rows 44px tall. [CHROME-10, FND-22]
2. **Shuffle in the menu.** It is only reachable from the sentence at the top of the Library, which was your choice. One option is a sub-row under Library: "Library · One at a Time". *Your call.* [CHROME-10]
3. **Navbar corners.** Below 481px the "?" and the avatar overlap. Space them, and give each a 44px target. [CHROME-2]
4. **Home on a phone.**
   - The "Analyze any AI video" box sits about two screens down.
   - Move it, or a "Paste a YouTube link" button, into the first screen.
   - Shrink the hero's empty space on short screens.
   - Add a **Paste** button that reads the clipboard after a tap.
   [CHROME-6, BROWSE-M3]
5. **Link error contrast.** The error text is light orange on paper at 1.9:1, almost unreadable. Darken it. [CHROME-16]
6. **Library.**
   - It renders up to 400 cards with no search, channel filter or paging. Add a search box and channel filter, and load 60 at a time with "Show more".
   - The followed-channels list moves above the cards or into its own page.
   [CHROME-9, BROWSE-M5]
7. **Trends.**
   - Make each whole row tappable, not just its text, and make Watch buttons 44px.
   - On phones, move "Start here" and "Comes up with" above the long list of mentions.
   [CHROME-12, CHROME-13]
8. **Menus close on an outside tap on iOS**, which needs `cursor: pointer` or a pointerdown listener. **Sign-in and Settings controls** become 44px. [CHROME-3, CHROME-15, CHROME-22]

---

## Phase 4: Field Notes, Notebook, Profile and Share Pages (about 2 days)

1. **Notebook tables become cards on phones.**
   - On the Hidden tab at 375px, the name column is about 1px wide, so you can't read what you hid. On Pinned it is about 12 characters.
   - Below 700px, show each row as a card: name over two lines, a meta line underneath, and the button on the right.
   [NB-1, NB-3]
2. **Field Notes.**
   - Editor's-note bubbles are 17px, and moment and fact chips are 19–22px. Make the targets at least 32px.
   - Every moment opens a new tab and reloads a whole analysis page. On phones, open the moment in the docked mini-player from Phase 2.
   - Move the Editor's Review above the roughly 10,000px source list, which becomes collapsible.
   - Title notes can't be added on iPhone (right-click only). Add a "Note" button.
   [RP-1, RP-2, RP-9, RP-6, RP-3, RP-5, RP-7, RP-8, RP-10]
3. **Profile.**
   - The video grid jumps from three columns to one. Use `auto-fill` so the Duo screens get two.
   - Put proper space between Unshare and Edit comment, and make both 44px.
   - The "Mention" chip leaves for youtube.com. Keep it on the site.
   - Opening every link in a new tab is your recent request. Keep it on desktop, and ask whether phones should open in the same tab, since new tabs pile up on iOS.
   [PF-1, PF-3, PF-4, PF-5, PF-6, NB-4]
4. **Share pages.**
   - Autoplay is unmuted, so iOS needs a second tap. Start muted with "Tap for sound".
   - Fit the video in landscape.
   - The start-time field should give a keyboard that has a colon.
   [SH-1, SH-2, SH-3, SH-4]

---

## Phase 5: A Real Breakpoint System, and the Duo (about 1–2 days, done alongside the phases above)

1. **Width tiers**, replacing the 11 scattered widths:
   - `--phone` ≤ 480px: 375–440 phones, and the Duo outer screen at 382 or 466.
   - `--fold` ≤ 760px: the Duo inner screen in portrait at 669. Rows stack, but side boxes sit 3–4 across rather than one per line.
   - `--tablet` ≤ 960px: the Duo inner screen in landscape, and iPads.
   - `--wide` ≤ 1140px.
   - Build them with custom media, through lightningcss or postcss-custom-media in Vite, and use container queries for rows.
   [FND-18, CHROME-14, AN-ROW-3]
2. **Height tiers:**
   - `--short` ≤ 700px: iPhone SE, the Duo outer screen, and the Duo inner screen in landscape. Use a 52px navbar, tighter gaps and no sticky bars.
   - `--very-short` ≤ 480px: landscape phones.
3. **Resizes mid-session.** Never cache sizes from page load, and re-position floating menus and the big player on resize. That covers the Duo screen switch and rotation. [FND-15, FND-14]
4. **Optional book pose.** Behind `@media (horizontal-viewport-segments: 2)`, Shuffle puts the video on one half and the card on the other, and the analysis page puts the timeline and video on one half and the rows on the other. It's flag-only in Safari today, so it comes last. [FND-19]
5. **Lighter pages for phones.** Split `site.js` so each page loads only its own code, stop the navbar goose's endless wing animation, and load the YouTube player on the first press. [CHROME-21, FND-20]

---

## How Each Change Gets Checked

- **The browser pane at each listed size:** 375×667, 402×874, 440×956, 466×678, 382×580, 669×951, 951×669 and 852×393. Each change is checked at all of them, including a scripted check that no page is wider than the screen.
- **The iOS simulator, in Safari on an iPhone 17 and the iPhone Duo**, for what only iOS does: autoplay and sound, long-press, zoom on focus, the keyboard, safe areas, and the Duo's screen switch and half-open pose.
- **Your phone** for a final pass on Shuffle before it ships.

## Decisions for You

1. **Navigation:** a sticky navbar that hides on scroll (cheap), or a bottom tab bar on phones (more work)?
2. **Shuffle in the menu:** add "Library · One at a Time" as a sub-row, or keep it reachable only from the Library sentence?
3. **The Library/Shuffle sentence on phones:** shrink it to one line, or move it into the menu so Shuffle gets the full screen?
4. **Profile links on phones:** keep opening a new tab, or open in the same tab on phones only?

## Suggested Order

Phase 0 → Phase 1 (Shuffle) → Phase 2 (analysis page) → Phases 3 and 4 → Phase 5's book-pose polish. The tier system in Phase 5 gets set up at the start of Phase 1, because Shuffle's new layout is its first user. Each phase ships on its own.
