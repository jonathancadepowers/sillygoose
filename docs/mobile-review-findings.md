# Mobile Review: Every Finding

Generated from the multi-agent review of 2026-11-26. Each area had one reviewer and one skeptical verifier who checked every finding against the code. **Verifier** notes corrections; findings the verifier rejected are marked. Severity is the verifier's. IDs are referenced from [mobile-plan.md](mobile-plan.md).

## Shuffle: layout

On every target phone (375x667 up to 440x956) and on the iPhone Duo outer screen (466x678), Shuffle stacks the navbar, the Library sentence, two wrapped rows of filters and the credit row (about 250-285px) above the video. Next is therefore around y=900-990 with the video near the top, and since Next never scrolls the new card back into view, each card needs a scroll up and a scroll down. Touch handling makes it worse: a swipe up on the video is a dead zone on a scrollable page (touch-action: pan-x plus the canScroll test), the drag lags because of the column transition, it can stick with no touchcancel handler, and swipe-down Previous starts where pull-to-refresh does. Layout switches only on width (760px), so landscape phones and the Duo inner screen in landscape (951x669) get the desktop column, with a 640x360 video that does not fit the height and an icon-only rail labelled only on hover. Smaller grounded bugs: the five-button phone row is in a four-column grid (Analysis wraps), the orange moment ring is hidden under the iframe on phones, toasts cover the bottom controls, and Hide is unreachable on iPhone. The core fix is a one-screen, height-aware layout: a compact filter and switch bar, the video, a clamped card and a bottom bar with Prev and Next.

### SL-1: Next and most of the card sit below the fold on every phone

*high · effort L · phones, duo-outer, duo-inner*

**Problem.** On phones the column stacks, top to bottom: navbar 68px, the Library sentence (59-86px), two wrapped rows of filters (76px), the credit row (38px), the video, the card, a two-row action grid and only then Next. Estimated positions from the CSS: at 375x667 the video runs from about y=284 to 495 and Next is at about 907-961, against roughly 550px of visible Safari viewport. At 393-402x852 the video ends near 505 and Next is near 965. At 440x956 Next is near 945. On the Duo outer screen (466x678) the video runs from 257 to 519 and Next is near 990, so a person sees the video and perhaps the kind chip, and has to scroll about 430px on every card. On the Duo inner portrait screen (669x951) Next is near 1000 against about 820 visible. The main action is never on screen together with the video.

**Evidence.** src/web/pages/site/ShufflePage.tsx:55-179 (order: LibrarySwitch, .sf-filters, .sf-top, .sf-video, .sf-card, .sf-row, .sf-next); src/client/site.css:21 (--nav-h 68px) and 40-46 (nav is not sticky); src/client/shuffle.css:11 (sentence padding 16px), 25 and 168 (filters wrap), 166-190 (phone stack: card margin 4px 16px, row padding 6px 16px 2px, Next 54px plus 4px margin, stage padding-bottom 16px), 10 (min-height only; nothing limits the height)

**Fix.** Build a one-screen phone layout like Shorts. Below 760px (or on pointer: coarse), make .sf-page `height: calc(100svh - var(--nav-h))` with a 100dvh fallback, and make .sf-col a grid: `grid-template-rows: auto auto auto minmax(0,1fr) auto` (compact filter/switch bar, credit, video, card, bottom bar). Clamp the card description to about 3-4 lines, with a More button that expands it in place. Put Prev, the actions and Next in a bottom bar that is part of the grid (or `position: sticky; bottom: 0`), with `padding-bottom: env(safe-area-inset-bottom)` once viewport-fit=cover is added. Target: video plus title plus Next visible without scrolling at 375x667 and at 466x678.

**Verifier.** The numbers check out. At 375 the order is nav 68, sentence 86 (two lines, because 'one insight at a time' is nowrap), filters 76 (two groups of about 212px and 257px cannot share 343px), then 8 + credit 38 + 8, so the video runs from 284 to 495. `.lib-switch-at + .sf .sf-stage { padding-top: 0 }` (site.css:2323) wins over the phone padding of 4px. The fix leaves out one thing. The 68px navbar is never reduced on phones (site.css:22 and 43; --nav-h is never overridden), and it takes 10% of an SE screen. In the one-screen layout, use a smaller navbar on Shuffle at phone widths (for example `body:has(.sf-page) { --nav-h: 52px }`) and fold the LibrarySwitch and filters into one 44px bar. Budget at 375x667: svh is about 550, minus the 52px nav, leaves about 500. The video takes 211, which leaves about 290 for the bar (44), credit (30), card and bottom bar (60). So the card must clamp to the title plus about 2 lines, with More.

### SL-2: Next does not bring the new video back into view

*high · effort S · phones, duo-outer, duo-inner, landscape*

**Problem.** Because Next is below the fold (SHUF-1), a phone user has scrolled down to press it. show() swaps the card in place and never touches the scroll position. At 375x667, after scrolling to Next (scrollTop about 420), the next video sits at roughly y=-136 to 75, so the countdown and most of the clip play off screen. The person scrolls up to watch, then down to press Next, on every card. A swipe-up Next at the bottom of the page has the same problem.

**Evidence.** src/client/shuffle.ts:300-315 (show: fill, tick, no scroll), 353-357 (go only sets data-go), 359-390 (next), 392-397 (prev); none of them call scrollTo or scrollIntoView

**Fix.** In show(), when the top of .sf-video is above the viewport (or the video is not fully visible), call `window.scrollTo({ top: video.getBoundingClientRect().top + scrollY - 8, behavior: 'instant' })` before the slide-in animation runs. With the one-screen layout (SHUF-1) this becomes a no-op safety net.

**Verifier.** Confirmed: show(), go(), next() and prev() never touch the scroll position (shuffle.ts:300-397). Card heights also differ, so the page gets shorter or longer under the user. Scroll before the data-go animation starts (scrollTo with behavior 'instant'), and only when the top of .sf-video is above 0.

### SL-3: Swiping up on the video does nothing on a scrollable page

*high · effort S · phones, duo-outer, duo-inner, landscape*

**Problem.** The video area (211-376px tall, the biggest target on the page) is covered by the .sf-hit button, which has touch-action: pan-x, so the browser will not scroll the page from a vertical drag there. The swipe handler then ignores any vertical drag in a direction the page can still scroll. On phones the page is always taller than the screen, so a Shorts-style swipe up on the video neither scrolls nor goes to the next card: it is a dead zone. A swipe down on the video only works at the very top of the page.

**Evidence.** src/client/shuffle.css:64 (.sf-hit touch-action: pan-x, inset 0 over the player); src/client/shuffle.ts:596 (touchstart accepted on .sf-hit), 608-611 (returns when the page can scroll), 625-626 (70px thresholds)

**Fix.** When the touch started on .sf-hit, skip the canScroll test and always treat a vertical drag as a card swipe (the video cannot scroll anyway). Better still, pair this with the one-screen layout so the page never scrolls and every vertical swipe on the column is a card change. Consider `touch-action: none` on .sf-hit with a non-passive touchmove.

**Verifier.** Confirmed. touch-action: pan-x on .sf-hit (shuffle.css:64) stops vertical page panning from the video (iOS 13+ honours pan-x). The handler then bails out at shuffle.ts:610-611 whenever the document can scroll, so neither a scroll nor a swipe happens. The fix is right: when the touch started on .sf-hit, skip the canScroll test (the browser is not scrolling anyway). Making touchmove non-passive is not needed for the video, because pan-x already blocks the vertical pan.

### SL-4: Landscape phones and the Duo inner landscape get the desktop layout

*high · effort M · landscape, duo-inner*

**Problem.** The only layout switch is max-width: 760px. Phones in landscape (667x375, 852x393, 874x402, 956x440) and the Duo inner screen in landscape (951x669) are all wider than 760, so they get the desktop column: a fixed 640px-wide, 360px-tall video under the navbar, the sentence, the filters and the credit (about 225px of chrome), plus the 52px icon rail. On an 852x393 phone (about 330px visible) the video starts at about y=225 and runs to 585, so it cannot be seen whole, and Next is near y=870. On the Duo at 951x669 (about 560-600px visible) the video ends near 585 and Next near 870, so every card needs a scroll. Nothing in shuffle.css looks at height or orientation.

**Evidence.** src/client/shuffle.css:12 (stage padding 24px 40px), 13 (.sf-col width 640px), 53 (video aspect 16/9 from width only), 115 (rail padding-top 92px), 166 (the single max-width: 760px query); grep of shuffle.css finds no max-height or orientation query

**Fix.** Add `@media (orientation: landscape) and (max-height: 720px)`: hide or shrink the LibrarySwitch, put the filters behind one button, and lay out .sf-stage as two columns, with the video on the left sized by height: `width: min(60vw, calc((100dvh - var(--nav-h) - 24px) * 16 / 9))`. Put the card, the action row and Next on the right, scrolling on their own if needed. On landscape phones also respect `env(safe-area-inset-left/right)` once viewport-fit=cover is set.

**Verifier.** One error in the list: 667x375 (iPhone SE landscape) is narrower than 760, so it gets the phone layout, not the desktop one. That case is worse: a full-bleed 667px-wide video is 375px tall, the whole viewport, and it starts about 221px down. 852, 874, 956 and the Duo's 951 do get the desktop column, with about 225px of chrome above a 360px video, as stated. Key the fix on height, not width, and put it after the width query so it wins in both ranges: `@media (orientation: landscape) and (max-height: 500px)` for phones, plus `(min-width: 900px) and (max-height: 720px)` for the Duo inner landscape. Size the video with `width: min(100%, calc((100svh - var(--nav-h) - 16px) * 16 / 9))`. Without viewport-fit=cover, Safari already letterboxes the notch side in landscape, so env() insets only matter after cover is added.

### SL-5: Phone action row: 5 buttons in a 4-column grid

*medium · effort S · phones, duo-outer, duo-inner*

**Problem.** The phone row was built for four actions; the Heart button (commit 496ca3e) made it five. Analysis now wraps onto a second row on its own, a quarter-width pill under Moment. That costs another 52px of height on a page that is already too tall, and it looks broken.

**Evidence.** src/client/shuffle.css:185 (grid-template-columns: repeat(4, minmax(0, 1fr))); src/web/pages/site/ShufflePage.tsx:157-173 (Moment, Pin, Heart, Share, Analysis = 5 children)

**Fix.** Use `repeat(5, minmax(0, 1fr))`. At 375 that gives each button about 62px; that is enough for an icon plus an 11px label under it (reuse the rail's PATHS icons), but not for 13px words like 'Analysis'. Or move Moment onto the video as an overlay pill next to the sound pill, and keep four in the row.

**Verifier.** The fix is too pessimistic. At 375, `repeat(5, minmax(0,1fr))` with an 8px gap gives (343-32)/5 = 62px per button. 'Analysis' at 13px bold Archivo is about 56px, so the text labels already fit; with `gap: 6px` there is about 64px. Icons are optional, not required.

### SL-6: Filters take two rows above the video, with 28px targets

*medium · effort M · phones, duo-outer, all-touch*

**Problem.** The two filter groups together need about 480px. Below about 520px wide (every phone, and the Duo outer at 466) they wrap into two rows of 34px plus an 8px gap, all above the video. Each pill is 28px tall with 12px text, under the 44pt touch minimum, and the pills touch each other (2px gaps). The filters are a setting changed rarely, yet they push the video down 76px on every card. They also sit inside .sf-col, so they replay the slide-in on every Next and move with the finger during a swipe.

**Evidence.** src/client/shuffle.css:25 (flex-wrap), 26 (.sf-range height 28px, 12px), 38-39 (.sf-kinds padding 3px gap 2px; .sf-kind height 28px, 12px), 168 (phone: justify flex-start); src/web/pages/site/ShufflePage.tsx:62-88 (inside article.sf-col); src/client/shuffle.ts:355 and 612 (the column animates and translates)

**Fix.** On phones, swap the two groups for one 40-44px button that reads, for example, 'All · Any time ▾' and opens a bottom sheet (or a native <dialog>) holding the two groups as 44px pills. Or make one horizontal scrolling chip row (`overflow-x: auto; scroll-snap-type: x`) 36-40px tall. Move .sf-filters out of .sf-col so the slide and swipe move only the video and the card.

**Verifier.** Confirmed: the filters wrap below about 480px wide (375, 393-440 and the Duo outer 466) and sit on one row at 669. They are inside .sf-col (ShufflePage.tsx:62), so they slide on every Next and move during a swipe. Fix as proposed.

### SL-7: 'Show me full videos or one insight at a time' costs 59-86px on phones

*medium · effort S · phones, duo-outer, duo-inner*

**Problem.** On Shuffle the sentence keeps 16px padding all round. At 18px with line-height 1.5, it breaks into two lines at 375 (and probably at 393), because 'one insight at a time' will not wrap: 86px. At 466 it is one line: 59px. At 669, where the size goes back to 22px, it is 65px. Its links are inline text with about 27px of tap height. It is the first thing under the navbar, ahead of the video.

**Evidence.** src/client/site.css:2313 (padding 40px 16px), 2317 (22px, line-height 1.5), 2318 (links white-space: nowrap), 2324-2327 (max-width 600: 18px); src/client/shuffle.css:11 (.sf-page > .lib-switch-at padding 16px overrides); src/web/pages/site/LibrarySwitch.tsx:8-21

**Fix.** On phones, show the switch in Shuffle as a compact two-part toggle ('Full videos \| One at a time', 36-40px tall, 44px tap area) on the same line as the Filters button from SHUF-6. Or drop it to 15px on one line with `padding: 8px 16px` and give the links `padding-block: 8px` so they reach 44px. Keep the sentence wording on wider screens.

**Verifier.** Confirmed: `.sf-page > .lib-switch-at` padding 16px (shuffle.css:11) overrides the 24px phone rule. At 440 the line (about 400px of text plus 18px of highlight padding in 408px) is also on the edge of wrapping. Fix as proposed.

### SL-8: Long titles take up to 5 lines on a phone because of the chip beside them

*medium · effort S · phones, duo-outer*

**Problem.** The title is 23px weight 900, and the kind chip sits beside it in the same flex row, taking about 48px off every line. A real card from the dev server, 'Distribute raw data across team members with distinct responsibilities rather than using a single default prompt.' (110 characters), gets about 267px of line width at 375: roughly 24 characters a line, 5 lines, about 138px. The description (15px) and 'Why it came up' add more, with no clamp.

**Evidence.** src/client/shuffle.css:84-85 (.sf-title display flex with gap, the text beside the chip), 179 (phone 23px, line-height 1.2), 180 (only .sf-head stacks, not the title row), 183-184; src/web/pages/site/ShufflePage.tsx:131-134; sample card from curl localhost:3000/shuffle

**Fix.** On phones, set `.sf-title { flex-direction: column; gap: 6px }` so the chip sits on its own line above the title, and use `font-size: clamp(18px, 5.2vw, 23px)`. In fill(), set `data-long` on .sf-card when the title is over about 70 characters and drop it to 19-20px. Clamp .sf-desc with `-webkit-line-clamp: 4` behind a More button, and fold 'Why it came up' into that expansion on phones.

**Verifier.** The chip beside the title is deliberate (comment at shuffle.css:81, 'wrapped lines start under its first word'). Stacking it on phones is a design change the owner should agree to. The cheaper equivalent is to keep the chip inline (inside the text flow rather than a flex sibling), so only the first line loses its width. At 375 the title gets about 260px, roughly 22 characters a line at 23px weight 900, so a 110-character title takes 5 lines, as stated.

### SL-9: The orange 'here it is' ring is invisible on phones

*medium · effort S · phones, duo-outer, duo-inner*

**Problem.** On phones the video's moment cue is `box-shadow: inset 0 0 0 3px orange` on .sf-video. An inset shadow is painted with the element's own background, under positioned children, and the absolutely positioned .sf-frames iframe fills the box. So the ring never shows on a phone. The only cues left are the countdown pill fading out and the card's 1px border turning orange. Desktop uses an outer shadow, so it works there.

**Evidence.** src/client/shuffle.css:53 (.sf-video overflow hidden), 55-56 (.sf-frames and iframe absolute inset 0), 173 (phone: inset box-shadow), 54 (desktop: outer shadow)

**Fix.** Draw the ring on a pseudo-element above the player: `.sf-video::after { content: ''; position: absolute; inset: 0; z-index: 2; pointer-events: none; border-radius: inherit; box-shadow: inset 0 0 0 3px transparent; transition: box-shadow .25s }` and `.sf[data-moment='after'] .sf-video::after { box-shadow: inset 0 0 0 3px var(--orange) }`. Keep the count and sound pills above it.

**Verifier.** Confirmed. The inset shadow is painted under the absolutely positioned .sf-frames iframe and the .sf-loading cover (shuffle.css:55-59 and 173). At the moment the countdown pill also fades out (line 70), so on a phone the only cue left is the card's 1px border. The ::after fix works without a z-index: a positioned pseudo-element that comes last paints over the earlier positioned siblings. If z-index: 2 is used, the pills need z-index 3.

### SL-10: Touch screens over 760px get an icon-only rail with hover-only labels

*medium · effort S · duo-inner, landscape, all-touch*

**Problem.** Above 760px (the Duo inner screen in landscape, tablets, phones in landscape) the six actions are 52px discs with icons only. Their names appear only in ::after tooltips, on hover (inside hover: hover) or on keyboard focus, and the tooltips spell out keyboard letters ('Pin (P)'). On touch the crosshair 'moment' icon and the open-in-new icon have no visible meaning. Prev is a 34px circle, and the filter pills are 28px.

**Evidence.** src/client/shuffle.css:115-123 (rail, 52px discs), 125-150 (tooltip shown only on :focus-visible and inside @media (hover: hover) at 150), 36 (.sf-prev 34x34), 26 and 39 (28px pills); src/web/pages/site/ShufflePage.tsx:181-213 (data-tip text with key letters)

**Fix.** Add `@media (hover: none)`: show a small always-visible label under each disc (as Shorts does: 'Sound', 'Moment', 'Pin', 'Heart', 'Share', 'Analysis'), rendered from a span rather than data-tip, without the key letters. Raise .sf-prev and the pills to 40-44px there. Or switch to the phone row when `(pointer: coarse)` matches, whatever the width.

**Verifier.** Also the tooltips are clipped: .sf has overflow: hidden (shuffle.css:7) and the tips open to the right of the rail (line 130). At 951 the rail ends near x=835, so 'ADD TO YOUR PROFILE (H)' (about 190px) is cut off when it does show, from keyboard focus on the Duo with a keyboard. Visible labels under the discs avoid this.

### SL-11: Previous is a 34px icon at the top, far from Next at the bottom

*medium · effort S · phones, duo-outer, duo-inner*

**Problem.** On phones the only on-screen Previous is a 34x34 chevron at the right end of the credit row, above the video, while Next is a 54px bar at the very bottom, hundreds of pixels away. It is below the 44pt minimum, and its only label is a title attribute, 'Previous (K)', which touch users never see. Thumb users have to reach to the top of the screen to go back.

**Evidence.** src/client/shuffle.css:36 (.sf-prev 34x34), 167 (only padding changes on phones); src/web/pages/site/ShufflePage.tsx:94-99 (in .sf-top above the video), 174-179 (Next at the bottom)

**Fix.** On phones, move Prev into the bottom bar: `[‹ 54x54 Prev] [Next Insight ———]`. Hide the top .sf-prev below 760 so the credit chip gets the whole row. Keep the swipe as a shortcut, not the only easy way back.

### SL-12: The swipe lags behind the finger, can get stuck, and fights pull-to-refresh

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** Three problems with the drag. First, .sf-col always has a 0.24s transition on transform and opacity, so the inline translateY set on each touchmove eases behind the finger instead of tracking it. Second, there is no touchcancel handler: if iOS cancels the touch (a system gesture, an alert, a scroll takeover), `from` stays set and the column stays shifted and faded. Third, the listeners are passive, and swipe-down for Previous only runs when scrollTop is 2 or less. That is exactly where iOS 15+ Safari and Android Chrome start pull-to-refresh and the rubber-band bounce, so a swipe down on the card can reload the page and throw away the cards seen in this session.

**Evidence.** src/client/shuffle.css:13 (transition on .sf-col); src/client/shuffle.ts:593-627 (touchstart/touchmove passive at 599 and 615, no touchcancel, 610 scrollTop > 2 test, 612-613 inline transform and opacity)

**Fix.** On the first touchmove that claims the gesture, set `col.style.transition = 'none'`; clear it on touchend. Add a touchcancel listener that resets from, transform and opacity. Add `html:has(.sf-page) { overscroll-behavior-y: none }` (Safari 16+ and Chrome respect it) to stop pull-to-refresh and the bounce on Shuffle. Make touchmove non-passive and preventDefault once a vertical swipe is claimed.

**Verifier.** All three parts hold (shuffle.css:13, shuffle.ts:593-627). Set transition 'none' only while dragging, then restore it on touchend before clearing the transform, so the snap-back still animates. iOS Safari 16+ honours overscroll-behavior for the rubber band, but whether it suppresses Safari's pull-to-refresh needs a device check. Android Chrome does honour it.

### SL-13: 'Tap the video to play it' taps the overlay, not YouTube's player

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** When a player has not started after 6s (iOS Low Power Mode blocks even muted autoplay, and a sound-on card is started by postMessage with no user gesture inside the YouTube frame), the loading screen says 'Tap the video to play it'. But the whole video is covered by the page's own .sf-hit button. The tap runs toggle(), which posts playVideo into the cross-origin frame. That tap does not count as a user gesture inside the frame, so WebKit can keep refusing playback, and YouTube's own play button underneath can never be reached. Likely on iPhone; this needs checking on a device.

**Evidence.** src/client/shuffle.ts:239 (the 6s message), 545 (.sf-hit click calls toggle), 154-156 (toggle posts playVideo), 134-141 (begin unmutes and plays by postMessage); src/web/pages/site/ShufflePage.tsx:108 (.sf-hit over the player); src/client/shuffle.css:64 (inset 0, covers the iframe)

**Fix.** In tick(), once `!p.started && Date.now() - shownAt > 6000`, set `root.dataset.tap = '1'`, and add `.sf[data-tap='1'] .sf-hit, .sf[data-tap='1'] .sf-loading { pointer-events: none }` so the tap reaches YouTube's own player and gives it a real gesture. Hide the loading cover once started and clear data-tap. Test in Low Power Mode on an iPhone, and with sound on across a Next.

**Verifier.** Plausible, and it needs a device check. The same gesture problem probably affects Sound on as well. setSound calls unMute and setVolume through postMessage (shuffle.ts:143-146) from a tap on the page's own pill, not inside the YouTube frame. WebKit pauses a muted autoplaying video that script unmutes without a gesture in that document, so on an iPhone turning the sound on may pause the clip. Test both together.

### SL-14: Toasts cover the card, the action row or Next on phones

*medium · effort S · phones, duo-outer*

**Problem.** The toast stack is fixed at bottom-left, width min(360px, 100vw - 32px), so on a phone it is effectively full width. The 'early research preview' toast shows for every signed-out visitor until it is dismissed, and it is about 90px tall. Heart and pin toasts appear in the same bottom corner, right where the phone action row and Next end up once scrolled to (and where a sticky bottom bar would go).

**Evidence.** src/client/site.css:2115 (.toast-stack fixed left 16px bottom 16px, z-index 47), 2118 (.pv-toast), 2149 (.rp-toasts fixed bottom 16px); src/web/pages/site/SiteLayout.tsx:36-51 (the preview toast on every page)

**Fix.** On Shuffle at phone widths, lift the stack above the bottom bar: `body:has(.sf-page) .toast-stack { bottom: calc(var(--sf-bar-h, 70px) + 12px + env(safe-area-inset-bottom)) }`. Or show toasts at the top under the navbar. Make the preview toast a one-line, 44px-tall strip there.

**Verifier.** The preview toast shows for every visitor until it is dismissed, signed in too (SiteLayout.tsx:37: `!viewer?.previewShut`), not only signed-out ones. At 375 it is about 120px tall, not 90: a 2-line heading and a 3-line body in 343px. At first load on 375x667 it sits about y=414-537, over the bottom of the video and over the 40px sound button (video bottom 495, pill 443-483 at x 325-365), the only sound control on a phone. Lift it as proposed, or make it one line at the top on phones.

### SL-15: Hide an insight is unreachable on iPhone

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** Hiding an insight in Shuffle exists only as a menu opened by right-click (contextmenu) on the video. iOS Safari does not fire contextmenu on a long press. Neither the phone row nor the rail has a Hide or More button, so iPhone users cannot hide an insight from Shuffle at all.

**Evidence.** src/client/shuffle.ts:462-514 (the menu is built only in the contextmenu handler at 470); src/web/pages/site/ShufflePage.tsx:157-173 and 181-213 (no hide or more control)

**Fix.** Add a '…' (More) button to the phone row and the rail that opens the same .sf-menu, anchored to the button rather than the pointer, and as a bottom sheet on phones with 44px rows. Or add a 500ms long-press timer on .sf-hit that calls the same builder (cancelled by touchmove).

**Verifier.** iOS Safari does not fire contextmenu on a long press on non-link elements, so this is right. Android Chrome does fire it, but its menu rows are about 34px (shuffle.css:197), so give them 44px in the fix.

### SL-M1 (found by verifier): SE landscape: the phone video is the whole screen tall

*medium · effort M · landscape*

**Problem.** At 667x375 (and any landscape phone under 761px wide) the phone layout applies: a full-bleed 16:9 video 667px wide is 375px tall, equal to the entire viewport, and it starts about 221px down, below the 68px nav, the 22px sentence (65px, since 667 > 600), one filter row and the credit. The whole clip can never be seen at once, even after scrolling, because Safari's own toolbars take part of the 375px.

**Evidence.** src/client/shuffle.css:166 (width-only phone query), 169-172 (stage block, full-bleed video), 53 (aspect-ratio 16/9 from width); src/client/site.css:2324 (the 18px sentence only below 600)

**Fix.** Add a height-keyed query after the 760 block: `@media (orientation: landscape) and (max-height: 500px) { .sf-video { width: min(100%, calc((100svh - 16px) * 16 / 9)); margin-inline: auto; border-radius: 10px } .sf-page > .lib-switch-at { display: none } }`. Put the card and actions beside the video in two columns, as in SHUF-4.

### SL-M2 (found by verifier): Next moves under the thumb from card to card

*medium · effort M · phones, duo-outer, duo-inner*

**Problem.** The card has no fixed or minimum height, and Next follows it in the normal flow. A short card ('verifier', a 2-line description) and a long one (a 5-line title plus 'Why it came up') differ by 150px or more. A phone user who has scrolled down to Next and taps it repeatedly finds it in a different place after every card, or off screen, because the scroll position is kept (SHUF-2) while the document height changes.

**Evidence.** src/client/shuffle.css:82 and 178 (.sf-card sized by content), 185 (row), 189 (.sf-next margin only); src/web/pages/site/ShufflePage.tsx:128-179 (card, row and Next in normal flow); src/client/shuffle.ts:260-297 (fill() changes the text lengths)

**Fix.** Pin Prev, the actions and Next in a bottom bar: `position: sticky; bottom: 0` inside .sf-col, or the last row of the one-screen grid from SHUF-1, with the card in a minmax(0,1fr) row and its text clamped. Next then sits at the same y on every card.

### SL-M3 (found by verifier): The insight's link and tags are 22px chips

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** For a tool card, the most useful action is the link to the tool's site (or a web search). On phones it is a 22px-tall chip with 11px uppercase text, sitting beside or under the title alongside the tag chips, which look the same but cannot be tapped. That is half the 44pt minimum, and the link is hard to tell apart from the tags apart from its dark fill.

**Evidence.** src/client/shuffle.css:93 (.sf .sf-c height 22px, 11px), 101-102 (link chip colours), 182 (phone: .sf-side wraps, no size change); src/web/pages/site/ShufflePage.tsx:135-145

**Fix.** Under `(hover: none)` or max-width 760, give .sf-link `height: 32px; padding: 0 12px; font-size: 12px` and expand its hit area to 44px with `position: relative` plus `::before { content: ''; position: absolute; inset: -6px -4px }`. Or move the link into the action row as a labelled 'Open site' or 'Search' button.

### SL-16: Duo inner portrait (669px) gets the stretched phone layout

*low · effort S · duo-inner*

**Problem.** At 669x951 (and on any screen from 601 to 760 wide) Shuffle uses the phone layout. The video is full-bleed and square-cornered at 669x376, the card has 16px margins, the four action pills stretch to about 150px each with Analysis wrapping below, and the sentence goes back to 22px. The stack is still about 1000px tall against roughly 820px visible, so Next is below the fold even on this large screen. When the device switches between the outer screen (466) and the inner one (669, or 951 in landscape) mid-session, the layout jumps between the phone and desktop designs, with the rail and the row swapping places.

**Evidence.** src/client/shuffle.css:166 (one 760px breakpoint), 169-172 (stage block, column auto, video square), 185 (row stretched to full width); src/client/site.css:2324 (the 18px sentence stops at 600)

**Fix.** Add a middle range (601-899px, or pointer: coarse and min-width 600): `.sf-col { max-width: 600px; margin: 0 auto }`, keep the rounded video, show the action row as icon-and-label buttons of fixed width, centred, and apply the same one-screen grid as SHUF-1 so video, title and Next fit 951px of height.

**Verifier.** Wording: 466 and 669 both get the phone layout, so switching between the Duo's outer screen and its inner portrait screen does not swap designs. Only the inner screen in landscape (951) jumps to the desktop rail layout. The rest holds: the row stretches to about 153px per pill, and the page is about 1000px tall against roughly 820px visible.

### SL-17: Sticky :hover after a tap; no press feedback

*low · effort S · all-touch*

**Problem.** Several :hover rules sit outside (hover: hover), so iOS keeps them after a tap. After a pill is tapped off, its text stays ink-dark instead of #55514a and looks half-selected. Next and Prev keep their darker hover backgrounds after a press. There are no :active states on .sf-next, .sf-act or the pills, so a tap gives no feedback beyond iOS's grey tap flash. Quick repeated taps on Next can also trigger double-tap zoom, because touch-action: manipulation is not set.

**Evidence.** src/client/shuffle.css:27 (.sf-range:hover), 40 (.sf-kind:hover), 47 (.sf-prev:hover), 103 (.sf-link:hover), 110 (.sf-next:hover), 119 (.sf-rail-btn:hover .sf-disc); src/client/site.css:2319 (.lib-say a:hover)

**Fix.** Wrap those hover rules in `@media (hover: hover)`. Add `:active` states (for example `.sf-next:active { transform: scale(.98); background:#3a3833 }`, and a darker fill on `.sf .sf-act:active`). Add `.sf button, .sf a { touch-action: manipulation; -webkit-tap-highlight-color: transparent }`.

### SL-18: Credit chip: the full video title is only in a hover tooltip

*low · effort S · phones, duo-outer*

**Problem.** The credit chip is 34px tall with 12px text and a single line, and the video title is cut with an ellipsis. At 375 the title gets roughly 160px once the channel and 'posted' text take their share. The comments say it shows whole on hover, but that is a title attribute, which touch users cannot see, and the chip is not tappable.

**Evidence.** src/client/shuffle.css:30-35 (nowrap, ellipsis, 12px); src/web/pages/site/ShufflePage.tsx:90-93 (title attribute)

**Fix.** On phones, let the chip wrap to two lines (`white-space: normal; -webkit-line-clamp: 2; height: auto; padding-block: 6px; border-radius: 12px`), or show the full title on tap. Make the channel name link to the video's analysis page.

**Verifier.** At 375 the title gets about 130-160px, depending on the channel name. Correct as stated.

### SL-19: measure() is redundant; the height model ignores short screens

*low · effort S · phones, duo-outer, duo-inner, landscape*

**Problem.** measure() writes --sf-top as the page's top. That is always the 68px navbar, because the nav is not sticky and nothing comes before .sf-page in <main>. The JS and the resize listener therefore duplicate --nav-h. More importantly, .sf-page sets only a min-height with space-evenly, which spreads spare space on tall desktops but never limits height. On phones and short screens the content simply grows past the window. Nothing else in Shuffle is measured once and left stale, so changing between the Duo's screens re-flows correctly through CSS.

**Evidence.** src/client/shuffle.ts:187-191 (measure on load and resize); src/client/shuffle.css:10 (min-height calc(100vh/100dvh - var(--sf-top, 68px)), justify-content: space-evenly); src/client/site.css:21 (--nav-h: 68px), 40-46 (.nav position: relative)

**Fix.** Replace it with `min-height: calc(100svh - var(--nav-h))` (svh, so the layout does not jump when Safari's toolbars collapse) and delete measure(). In the one-screen phone and landscape layouts (SHUF-1, SHUF-4), use a fixed `height` and a grid with a minmax(0,1fr) card row, so content fits instead of overflowing.

**Verifier.** Confirmed: nothing sits between the navbar and .sf-page in <main> (the dialogs are closed). The comments at shuffle.css:3-6 still describe centring, so update them when measure() goes.

### SL-20: Three YouTube players at once, and a 250ms timer that never stops

*low · effort S · phones, duo-outer, duo-inner*

**Problem.** The current card plus two preloaded cards (AHEAD = 2) are each a full YouTube iframe with its own player script, three in all on a phone, plus the 250ms ticker. The ticker rewrites dataset and textContent on .sf forever, even with the tab hidden or on the end screen. That costs memory, battery and data on phones, and makes the first Next slower on weak connections.

**Evidence.** src/client/shuffle.ts:200 (AHEAD = 2), 337-339 (each queued card makes a Player iframe), 258 (setInterval(tick, 250), never cleared), 238-256 (DOM writes on every tick)

**Fix.** Use AHEAD = 1 when `matchMedia('(pointer: coarse)')` matches or navigator.connection.saveData is set. Skip tick() when document.hidden or root.dataset.state is 'end', and write dataset or text only when the value changes.

**Verifier.** The queued players are not played (begin() runs only on show), so the cost is mostly memory and the player JS, not video data. Low is right. The 250ms dataset writes on .sf also restyle the whole subtree, because the selectors key off .sf[data-moment] and .sf[data-loading]. Write them only when they change.

### SL-21: Phone row: text-only buttons, a vague 'Moment' label, and dead 'Pinned' code

*low · effort S · phones, duo-outer, duo-inner*

**Problem.** The phone row is five 13px text pills with no icons: 'Moment', 'Pin', 'Heart', 'Share', 'Analysis'. 'Moment' does not say what it does; the rail's label is 'Go to the moment'. The script still updates `.sf-pin-word` to read 'Pinned', but no such element exists any more, so a pinned card is shown only by the yellow fill.

**Evidence.** src/web/pages/site/ShufflePage.tsx:157-173; src/client/shuffle.css:186-188; src/client/shuffle.ts:293 and 557 (.sf-pin-word lookups that match nothing)

**Fix.** Give each row button the rail's icon plus a short label ('Jump to it', 'Pin' or 'Pinned', 'Heart', 'Share', 'Analysis'), and update the Pin label from aria-pressed in fill() and in the sg:mark handler. Remove the dead .sf-pin-word code.

**Verifier.** Confirmed: .sf-pin-word exists only in shuffle.ts:293 and 557; nothing in the markup has that class.

### SL-M4 (found by verifier): Small text throughout the phone card and chrome

*low · effort S · phones, duo-outer*

**Problem.** On phones, 'Why it came up' drops to 13px, the credit chip and the filter pills are 12px, and the kind, tag and link chips are 11px uppercase, all in mid-grey (#55514a) on beige. At arm's length on a 375px phone, the credit and the 'why' text are hard to read. The design shrinks text at phone widths rather than enlarging it.

**Evidence.** src/client/shuffle.css:184 (.sf-why 13px on phones), 31 (.sf-credit 12px), 26 and 39 (pills 12px), 93 (chips 11px)

**Fix.** Keep .sf-why at 14px on phones, with the credit and pills at 13px. If space is the concern, fold 'Why it came up' into the card's More expansion (SHUF-8) instead of shrinking it.

### SL-M5 (found by verifier): .sf overflow: hidden clips the rail's tooltips

*low · effort S · duo-inner, landscape*

**Problem.** The rail's tooltips open to the right of the rail, but .sf clips its overflow. At 951 wide (the Duo inner screen in landscape) and in any window under about 1100px, the stage is centred, so the rail ends about 115px from the right edge. Tips such as 'ADD TO YOUR PROFILE (H)' (about 190px) are cut off when keyboard focus or hover shows them.

**Evidence.** src/client/shuffle.css:7 (.sf overflow: hidden), 12-13 (stage padding 40px, column 640px), 126-131 (tooltip at left: calc(100% + 10px))

**Fix.** Open the tooltips to the left of the rail (`right: calc(100% + 10px)`) when the window is under about 1100px, or show visible labels under the discs (SHUF-10). Or remove overflow: hidden from .sf, if it is not needed for the swipe translate.

## Shuffle: interaction

On a phone, Shuffle doesn't behave like a Shorts-style feed. The phone layout (anything under 760px wide, which includes the Duo outer and inner portrait screens) stacks the navbar, the Library sentence, two rows of filters and the credit above the video, and the card, the action row and Next below it. That makes each card roughly 950-1000px tall, so on every screen the user scrolls down to reach Next. After Next the page stays scrolled down, so the new video plays out of view. Swipe is in the code but rarely works: it only fires at the very top or bottom of the page, the video area blocks vertical drags (touch-action: pan-x), the card lags the finger, and swiping down at the top probably triggers pull-to-refresh. Several features don't reach iPhones properly: Hide is only on a right-click (contextmenu) menu, the 'Tap the video to play it' tap lands on an overlay instead of the YouTube frame, and cards with sound on likely won't start, which needs checking on a device. Landscape phones and the Duo inner landscape screen (951x669) get the desktop layout with a 360px-tall video and no height-based rules. The fix with the most impact is a fixed-height phone stage (100svh) sized to the visible screen, with a swipe gesture Shuffle handles itself; most other findings are small CSS or JS changes.

### SI-1: Phone card is about 1.5 screens tall; Next is always below the fold

*high · effort L · phones, duo-outer, duo-inner (portrait)*

**Problem.** Under 760px everything sits in one tall column. Above the video: the 68px navbar, the 'Show me full videos or one insight at a time' sentence (18px, probably two lines at 375-402 wide, about 86px with padding), the filters (kinds plus range groups, which wrap to two 28px rows at 375 and at the Duo outer 466), and the 34px credit chip. Roughly 250px of a 667px iPhone SE screen is used before the video starts. Below the video: the card (title, tags, description, 'Why it came up'), the action row (two rows, see SHUF-11) and the 54px Next button. That adds up to about 950-1000px per card on an SE and about 1000px on the Duo inner portrait screen (where the visible area is about 810px). A phone user scrolls down for Next and back up for the video on every card.

**Evidence.** ShufflePage.tsx:55-100 (sf-page, LibrarySwitch, sf-filters, sf-top above the video); shuffle.css:166-193 phone block (.sf-stage display:block, .sf-filters wrap at :25 and :168, .sf-next at :189); shuffle.css:10 only sets min-height, never a height cap; site.css:2317/2325 lib-say 18px; shuffle.css:11 padding 16px; site.css:22 --nav-h 68px

**Fix.** Make the phone layout a fixed-height stage. In @media (max-width:760px), give .sf-page `height: calc(100svh - var(--sf-top)); overflow: hidden`, and make .sf-col a flex column: video (flex:none), card (flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain), then a bottom bar with Prev, Next and the actions (flex:none). Move the credit onto the video as an overlay at its foot. Collapse the filters into a single 'Filters: All' chip that opens a small sheet. Shrink the Library sentence on Shuffle to one line, or move it into the end screen or the navbar menu. Optionally clamp the description to about 4 lines with a 'More' toggle. Video and Next then fit on one screen at 375x667 and 466x678.

**Verifier.** Holds. Small fixes to the numbers: on Shuffle the sentence's padding is 16px, not 24px (.sf-page > .lib-switch-at at shuffle.css:11 beats the 600px rule at site.css:2324-2326), and the stage's top padding is 0 (site.css:2322). The filters wrap below about 483px. The navbar is not sticky (site.css:40), so it only costs height at the top of the page. One caution for the fix: a fixed 100svh stage with overflow hidden stops iOS Safari's toolbars from collapsing. That is fine, but the card body must be the only element that scrolls, and it needs overscroll-behavior: contain.

### SI-2: Swipe up/down rarely works, and the video blocks vertical drags

*high · effort M · phones, duo-outer, duo-inner, all-touch*

**Problem.** Swipe only moves the card when the page can't scroll in that direction. Because the phone page is always taller than the screen (SHUF-1), swipe up for Next only works once the user has scrolled to the very bottom, and swipe down for Previous only at the very top. The video's hit button also has `touch-action: pan-x`, so a vertical drag that starts on the video neither scrolls the page (the browser won't pan vertically there) nor swipes (canScroll is true, so the handler returns). The largest element on screen is a dead zone for vertical gestures, and a user trying to scroll down from the video gets stuck. Swipes that start on any other button or link are ignored too.

**Evidence.** shuffle.css:64 `.sf-hit { ... touch-action: pan-x; }`; shuffle.ts:596 touchstart allows .sf-hit; shuffle.ts:607-611 `const canScroll = dy < 0 ? page.scrollTop + innerHeight < page.scrollHeight - 2 : page.scrollTop > 2; if (canScroll) return;`; shuffle.ts:625-626 thresholds

**Fix.** Once the stage is fixed-height (SHUF-1), drop the canScroll check and handle vertical swipes yourself on the video and the bottom bar: `touch-action: none` on .sf-video, .sf-hit and the bar, and `touch-action: pan-y` only on the scrolling card body. In that body, start a swipe only when it is scrolled to the top or bottom. Use pointer events (pointerdown/move/up/cancel with setPointerCapture) instead of touch events. Until SHUF-1 ships, at least change .sf-hit to `touch-action: pan-y` (or remove it) so the page can be scrolled from the video.

**Verifier.** Confirmed. touch-action: pan-x on .sf-hit (shuffle.css:64) stops the browser panning vertically from the video, and the passive handler returns whenever canScroll is true (shuffle.ts:610-611). The interim fix should be `touch-action: manipulation` (or removing the property), not pan-y. Do not put touch-action: none on .sf-video until the fixed-height stage exists, or the page can no longer be scrolled from the video at all.

### SI-3: After Next the page stays scrolled down, so the new video is off screen

*high · effort S · phones, duo-outer, duo-inner, landscape*

**Problem.** show() swaps the card in place but never scrolls. On a phone the user has scrolled down to tap Next, so the next video, the countdown and the 'Comes up in N' pill all play above the visible area. The user scrolls up again on every card, then back down. Previous and the browser's back/forward (popstate) behave the same way.

**Evidence.** shuffle.ts:300-315 show() has no scrollTo or scrollIntoView; shuffle.ts:359-397 next() and prev(); shuffle.ts:409-419 popstate

**Fix.** At the end of show(), when the video's top is off screen: `const r = $('.sf-video').getBoundingClientRect(); if (r.top < 0 \|\| r.bottom > innerHeight) $('.sf-video').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })`, with a scroll-margin-top so the credit stays visible. SHUF-1 makes this unnecessary.

**Verifier.** Confirmed (show() at shuffle.ts:300-315 never scrolls; popstate at :413/:417 does the same). One more effect, inferred from WebKit's rule that muted videos started without a gesture pause when off screen: while the user is scrolled down reading the card, iOS may pause the video, so the countdown can stall. Scroll with scroll-margin-top so the credit row stays visible.

### SI-6: 'Tap the video to play it' tap hits the overlay, not the YouTube frame

*high · effort S · phones, duo-outer, duo-inner, all-touch (mainly iOS)*

**Problem.** When a phone won't autoplay (iOS Low Power Mode, Android Data Saver, or a blocked autoplay), the loading screen changes after 6s to 'Tap the video to play it'. The tap lands on .sf-hit, a transparent button that covers the iframe, and toggle() sends playVideo by postMessage. That message carries no user gesture inside YouTube's cross-origin frame, so the browser blocks it again. YouTube's own play button sits under an opaque overlay and can't be reached. The user sees a dead loading screen.

**Evidence.** shuffle.ts:237-239 (the 'Tap the video to play it' text); shuffle.ts:545 `$('.sf-hit').addEventListener('click', () => player?.toggle())`; shuffle.ts:154-156 toggle() via postMessage; shuffle.css:59-60 .sf-loading is opaque (#1c1b19) over the frame; shuffle.css:64 .sf-hit covers inset:0; ShufflePage.tsx:108

**Fix.** While the player hasn't started (`root.dataset.loading === '1'`), get out of the way: `.sf[data-loading='1'] .sf-hit { pointer-events: none; }`. After the 6s timeout, make .sf-loading translucent or hide it (`.sf[data-stalled='1'] .sf-loading { opacity: 0; }`) so YouTube's own play button can be seen and tapped directly. Set data-stalled in tick() when more than 6000ms have passed. Turn .sf-hit back on once p.started is true.

**Verifier.** Confirmed. In Low Power Mode, muted autoplay is blocked on every card, so this affects the whole session, not one card. With controls=0, YouTube still draws its large play button before the first play, so hiding .sf-loading and setting pointer-events: none on .sf-hit while stalled does let the tap reach the frame. Note that taps inside the iframe don't reach the column's touch handlers, so swipes from the video won't work in that state.

### SI-7: With sound on, the next cards likely won't start on iOS (check on a device)

*high · effort M · phones, duo-outer, duo-inner (iOS)*

**Problem.** Each card gets a new YouTube iframe. When sound is on, begin() sends unMute, setVolume and playVideo by postMessage into that new frame. WebKit only allows unmuted playback after a user gesture in the frame that owns the media element, and a tap in the parent page isn't one. So with sound on, each new card on iOS is likely to stay stuck on 'Loading the video…' or to pause itself. Turning sound on mid-card (unMute while playing muted) may also pause the video on iOS. This is inferred from WebKit's autoplay rules, not seen on a device.

**Evidence.** shuffle.ts:134-141 begin(): `this.cmd(sound ? 'unMute' : 'mute'); ... this.cmd('playVideo')`; shuffle.ts:143-146 sound(); shuffle.ts:300-309 every show() uses a new or preloaded iframe; shuffle.ts:337 preloaded players are separate iframes

**Fix.** Test on an iPhone first. If confirmed, either (a) always start the next card muted, then try unMute once state === 1, and if the video drops back to paused within about 300ms, re-mute, play and show a 'Tap for sound' chip on the video; or (b) on iOS use one long-lived player iframe and swap cards with loadVideoById({videoId, startSeconds}). The media element then keeps its unlock after the first tap, and preloading moves to thumbnails or cueVideoById.

**Verifier.** Plausible; needs a device test. The most likely failure is the sound toggle itself, not only the next cards. WebKit pauses a video that was autoplaying muted when it is unmuted without a gesture in its own frame, and setSound -> player.sound() (shuffle.ts:143-146, 223) sends unMute by postMessage. So tapping the 40px sound pill may pause the video instead of turning sound on. Fix (b), one long-lived iframe using loadVideoById, is the stronger option. Otherwise, while sound is wanted on iOS, let the user's tap land in YouTube's own frame (pointer-events: none on .sf-hit) so the gesture counts there.

### SI-4: Swipe down for Previous at the top probably triggers pull-to-refresh or rubber-banding

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** Swipe down for Previous only fires when scrollTop is 2px or less, which is exactly where Safari on iOS 15+ and Chrome on Android start pull-to-refresh. The touch listeners are passive and the page sets no overscroll-behavior, so the browser also bounces or reloads while the card is being dragged. A reload drops the seen stack, the sound setting and the preloaded cards. At the bottom, a swipe up for Next rubber-bands the whole page at the same time as the card moves.

**Evidence.** shuffle.ts:593-616 passive touchstart/touchmove listeners, no preventDefault; shuffle.ts:610 swipe only at the scroll extremes; no overscroll-behavior anywhere in shuffle.css (grep shows it only at site.css:2069 .rp-note-body)

**Fix.** Only on the Shuffle page, set `html:has(.sf), body:has(.sf) { overscroll-behavior-y: none; }` (supported in iOS 16+ Safari and Chrome). Together with the fixed stage and touch-action: none from SHUF-2, the gesture belongs to Shuffle alone.

**Verifier.** Overstated. A swipe that starts on the video can't start pull-to-refresh, because pan-x blocks vertical panning there. Elsewhere, iOS needs a long pull to refresh, longer than the 70px threshold. A reload also keeps the current card (the URL is /shuffle/<id>); only the seen stack and the sound setting are lost. The rubber-band at both ends is real. Whether overscroll-behavior-y: none on the root actually stops pull-to-refresh in iOS Safari needs checking on a device. The fixed stage from SHUF-1 is the reliable fix.

### SI-5: Hide can't be reached on iPhone (right-click menu only)

*medium · effort M · phones, duo-outer, duo-inner, all-touch*

**Problem.** The only way to hide an insight from Shuffle is the contextmenu event on the video. Long-press doesn't fire contextmenu in iOS Safari, so iPhone users can't hide anything from Shuffle. The phone action row has Moment, Pin, Heart, Share and Analysis but no Hide. On Android a long-press opens the menu, but its items are about 34px tall (13.5px text, 8px padding) and the menu closes on any scroll.

**Evidence.** shuffle.ts:470-514 `$('.sf-hit').addEventListener('contextmenu', ...)` is the only entry point; ShufflePage.tsx:157-173 the phone .sf-row has no Hide; shuffle.css:197 `.sf-menu button { padding: 8px 10px; font-size: 13.5px; line-height: 18px }`; shuffle.ts:527 closes on scroll

**Fix.** Add a visible 'More' (three-dot) button to the phone action row, and to the rail on touch screens. It opens a bottom sheet with Hide (and, for administrators, 'just for me' / 'for everyone'). Its items should be at least 48px tall, with a Cancel button and a full-width backdrop. Keep contextmenu for desktop and add a 500ms long-press timer on .sf-hit as an extra way in. Reuse the same .mark[data-mark=hide] button so site.ts keeps the signed-out sign-up box.

**Verifier.** Confirmed. iOS Safari doesn't fire contextmenu on long-press, and the phone row (ShufflePage.tsx:157-173) has no Hide. Medium rather than high, because hiding is a secondary task, not part of the main browse loop. The fix is right; give the bottom sheet's items at least 48px of height, and keep the signed-out path on the same .mark[data-mark=hide] button.

### SI-8: Landscape phones and the Duo inner landscape screen get the desktop layout with a 360px video

*medium · effort M · landscape, duo-inner (landscape)*

**Problem.** The only breakpoint is max-width:760px, and nothing looks at height. At 852x393, 874x402, 956x440 (phones in landscape) and 951x669 (Duo inner landscape), Shuffle uses the desktop layout: a 640px column with a 640x360 video under the navbar (68px), the Library sentence and the filter rows. In 393px of height the video alone is taller than the visible screen. At 951x669, Next ends up around y≈860, below a visible area of about 570px. fs=0 also means the user can't go full screen.

**Evidence.** shuffle.css:12-13 `.sf-stage { padding: 24px 40px }`, `.sf-col { width: 640px }`; shuffle.css:53 aspect-ratio 16/9 at full column width; shuffle.css:166 only `@media (max-width: 760px)`; shuffle.ts:74 `fs: '0'`, shuffle.ts:80 allow has no fullscreen

**Fix.** Add `@media (orientation: landscape) and (max-height: 700px)`: a two-column grid with the video on the left, sized by height (`height: calc(100svh - var(--sf-top) - 24px); width: auto; aspect-ratio: 16/9; max-width: 60vw`), and on the right the credit, the card (scrolling inside) and Next pinned to its bottom. Show the actions as a compact icon row with labels instead of the 92px-offset rail. Hide or shrink the Library sentence in this mode. Optionally allow fullscreen (drop fs=0, add 'fullscreen' to allow) for landscape phones.

**Verifier.** Real, but medium: the page still scrolls, so the user can bring the video into view. The fullscreen part of the fix is wrong. With controls=0 YouTube shows no fullscreen button, and iPhone Safari has no Element.requestFullscreen for a container. Dropping fs=0 does nothing unless controls are shown. Size the video by height instead, as the rest of the fix says.

### SI-9: Dragged card lags behind the finger and ignores flick speed

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** .sf-col always has `transition: transform 0.24s ease, opacity 0.24s ease`, so each inline transform set during touchmove animates over 240ms instead of tracking the finger. The drag feels rubbery. The decision is a fixed 70px of distance with no velocity, so a quick short flick (the normal Shorts/TikTok gesture) snaps back. The card moves at 0.6x the finger but the threshold is measured on the raw distance.

**Evidence.** shuffle.css:13 transition on .sf-col; shuffle.ts:612-613 inline transform/opacity on every touchmove; shuffle.ts:617-627 `if (dy < -70) ... else if (dy > 70)` with no timing

**Fix.** In touchstart, set `col.style.transition = 'none'`; in touchend, restore it. Record a timestamp at start and treat `\|dy\| > 70 \|\| (\|dy\| > 24 && \|dy\|/dt > 0.5px/ms)` as a swipe. Batch transform writes with requestAnimationFrame. Consider sliding the old card fully off (translateY(-100%)) before the new one comes in, for a proper feed transition.

### SI-10: On phones the 'here it is' signal can't be seen

*medium · effort S · phones, duo-outer, duo-inner*

**Problem.** On phones the moment's arrival is shown by an inset box-shadow on .sf-video. Inset shadows paint under an element's children, and the iframe covers .sf-video (inset:0), so the orange ring never shows. The countdown pill fades out the instant the moment arrives, so its 'Here it is · m:ss' text is never really read. All that's left is the card's 1px border turning orange, often below the fold. On a phone, users can't tell when the moment has arrived.

**Evidence.** shuffle.css:173 `.sf[data-moment='after'] .sf-video { box-shadow: inset 0 0 0 3px var(--orange); }`; shuffle.css:55-56 frames/iframe absolute inset:0 over it; shuffle.css:70 `.sf[data-moment='after'] .sf-count { opacity: 0; visibility: hidden; ... }`; shuffle.ts:248-250 sets 'Here it is' text; shuffle.css:83 card border

**Fix.** Draw the ring on an overlay above the frames: `.sf-video::after { content:''; position:absolute; inset:0; pointer-events:none; border-radius:inherit; box-shadow: inset 0 0 0 3px var(--orange); opacity:0; transition: opacity .25s; z-index: 1 } .sf[data-moment='after'] .sf-video::after { opacity:1 }`. Keep the pill visible for about 2.5s after the moment arrives (a data-moment='now' state set in tick), so 'Here it is' is actually read, then fade it.

**Verifier.** Confirmed for phones only. The desktop rule (shuffle.css:54) is an outer shadow, which shows; the phone override at :173 is the inset one hidden under the iframe.

### SI-11: Phone action row: five buttons in a four-column grid, and unclear labels

*medium · effort S · phones, duo-outer, duo-inner*

**Problem.** The phone row has five controls (Moment, Pin, Heart, Share, Analysis) in a `repeat(4, …)` grid, so Analysis wraps alone onto a second row. That adds about 52px and looks broken. The labels are vague on a phone: 'Moment' doesn't say it jumps to the moment, and 'Heart' doesn't say it adds the insight to the public profile (the rail says that, but the rail is hidden on phones). The Pin label never changes to 'Pinned', because fill() and the sg:mark handler write to `.sf-pin-word`, which doesn't exist in the markup. The buttons are text only, with no icons.

**Evidence.** shuffle.css:185 `.sf-row { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); ... }`; ShufflePage.tsx:157-173 five children; ShufflePage.tsx:158-166 labels; shuffle.ts:293 and :557 target .sf-pin-word (no such element; rail pin at ShufflePage.tsx:192 has no word element)

**Fix.** Use `repeat(5, minmax(0,1fr))`, or put the actions in a bottom bar with an icon plus a short label in each cell (reuse the rail's PATHS icons): 'Replay moment', 'Pin', 'Profile', 'Share', 'Analysis', plus 'More' for Hide (SHUF-5). Add `<span class='sf-pin-word'>Pin</span>` inside the row's Pin button so the existing code shows 'Pinned', and do the same for the heart ('On profile').

**Verifier.** Confirmed. .sf-pin-word appears only in shuffle.ts:293 and :557 and nowhere in the markup, so it is dead code for the rail too, which uses data-tip-on instead. The pressed state is still shown by the yellow fill (shuffle.css:187), so only the label is wrong.

### SI-12: Filter buttons are 28px tall with 2px gaps and take two rows on phones

*medium · effort M · phones, duo-outer, all-touch*

**Problem.** The All/Tools/Terms/Tips and Past Day/Week/Month buttons are 28px tall, with 2px between them inside a pill track. That is well under 44px and easy to mis-tap. Below 483px wide (every phone and the Duo outer at 466) the two groups wrap onto two rows above the video, pushing it down about 42px more. The groups are filters people set once and rarely change, yet they take premium space above the video.

**Evidence.** shuffle.css:26 `.sf-range { height: 28px; ... font-size: 12px }`; shuffle.css:38-39 `.sf-kinds { padding: 3px; gap: 2px }`, `.sf-kind { height: 28px }`; shuffle.css:25 flex-wrap; shuffle.css:168 phone override keeps the size; ShufflePage.tsx:62-88

**Fix.** On (pointer: coarse) or max-width:760px, replace the rows with one 'Filters · All' chip next to the credit. It opens a bottom sheet with 44px segmented controls and gaps of at least 8px. If the rows stay, give them `min-height: 40px` (or keep the 28px look and add a ::before hit-area extension) and keep them on one horizontally scrollable row (`flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none`).

### SI-13: Previous is a 34px icon in the top corner, far from Next

*medium · effort S · phones, duo-outer, duo-inner*

**Problem.** On phones, the only Previous control is a 34x34 up-chevron at the right end of the credit row, above the video. Next is at the bottom of the page, a screen or more away. The chevron has no visible label and no hover tooltip (its title 'Previous (K)' is hover-only). In thumb reach, the pair is badly split.

**Evidence.** ShufflePage.tsx:94-99 .sf-prev in .sf-top; shuffle.css:36 `width: 34px; height: 34px`; shuffle.css:37 hides the word; shuffle.css:189 Next at the bottom

**Fix.** In the phone bottom bar, put a 44x54 'Back' button next to Next (for example grid-template-columns: 54px 1fr). Hide the top chevron under 760px. The swipe-down gesture still covers it.

### SI-14: The insight's link (tool site or search) is a 22px chip

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** The link to the tool's site, or a web search for it, is probably the most useful action for a 'tool' card. It is drawn as an 11px uppercase chip 22px tall, inside a row of non-interactive tag chips that look the same. On a phone it is a small target, easily confused with the tags. Its hint is only in a hover `title`.

**Evidence.** shuffle.css:93 `.sf .sf-c { height: 22px; padding: 0 7px; font-size: 11px }` shared by tags and link; ShufflePage.tsx:139-144 link chip with title={hint}; shuffle.ts:287 link.title

**Fix.** On phones, show the link as its own full-width or inline button under the description ('Open toolname.com ↗' / 'Search the web for it'), at least 44px tall, with the hint as visible secondary text. Or at least extend the chip's hit area with `position: relative` and a `::after { inset: -11px 0 }` while keeping the visual size.

### SI-15: Tapping the video pauses it instead of turning sound on, with no feedback

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** Videos start muted. Phone users expect a tap on a muted feed video to turn sound on (Shorts, Instagram). Here a tap pauses the video silently: there's no play/pause icon, and with controls=0 there's no YouTube chrome either, so it just freezes. The only sound control on phones is a 40x40 icon-only pill in the video's bottom corner (the rail with the labelled Sound button is hidden).

**Evidence.** shuffle.ts:545 sf-hit click → toggle(); shuffle.ts:154-156; shuffle.ts:68 controls=0; shuffle.css:176 `.sf-sound-pill { width: 40px; height: 40px }` with .sf-sound-word hidden (:177); shuffle.css:171 rail hidden

**Fix.** On the first tap while muted, turn sound on (setSound(true)) and flash an 'Sound on' chip. After that a tap toggles play/pause, and each change shows a centred play/pause glyph for about 600ms (set root.dataset.paused from player.state in tick and style it). Make the pill 44px and show the 'Sound off' word for the first few seconds of each session.

**Verifier.** The 'first tap turns sound on' part of the fix runs into SHUF-7: on iOS, a postMessage unMute from the parent page's tap may pause the video. Ship the play/pause glyph feedback on its own. Only make tap-to-unmute the default once unmuting has been tested on an iPhone.

### SI-16: No way to seek or rewind on touch

*medium · effort M · phones, duo-outer, duo-inner, landscape, all-touch*

**Problem.** With controls=0 and disablekb=1 the YouTube UI is gone. The progress bar has pointer-events:none, and the overlay catches every tap. A phone user who missed part of the moment can only press 'Moment' (jump to the moment). There's no scrubbing, no back-10s, and no way to watch the build-up again.

**Evidence.** shuffle.ts:68 `controls: '0'`, :73 `disablekb: '1'`; shuffle.css:77 `.sf-bar { height: 4px; ... pointer-events: none; }`; shuffle.ts:149-152 moment() is the only seek

**Fix.** Make the bar a 24px-tall touch strip (visual line stays 4px) with pointer events that call `player.cmd('seekTo', fraction*duration, true)` on pointerup, previewing while dragging. Add double-tap on the left or right third of the video for -10s/+10s, with a brief '−10' badge. Distinguish single taps from double taps with a 250ms timer.

**Verifier.** The fix is sound (seekTo by postMessage needs no gesture). Keep the scrub strip outside the swipe start area, or call stopPropagation on it, so a drag along the bar doesn't swipe to the next card.

### SI-17: Analysis and Share open new tabs on iPhone; no system share sheet

*medium · effort M · phones, duo-outer, duo-inner, all-touch*

**Problem.** Analysis (`target=_blank`) and Share (window.open to a new tab) take an iPhone user out of Shuffle into a new Safari tab. Getting back means the tab switcher, and the new tab's Back button doesn't return. iOS pauses Shuffle's video in the background tab, and on return nothing resumes it (see SHUF-25). Share opens a blank tab first, then fills it after a fetch. On a phone the expected Share is the system share sheet (navigator.share), which Shuffle never uses.

**Evidence.** ShufflePage.tsx:170 and :207 `<a class='sf-act sf-open' ... target='_blank'>`; site.ts:1160-1164 `shareInsight(item, button, shuffle ? { newTab: true, ... } : {})`; share.ts:102 `window.open('', '_blank')`, share.ts:108-111

**Fix.** On (pointer: coarse): open Analysis in the same tab and keep Shuffle's stack by saving the seen ids and the current index in sessionStorage, restoring them on load or pageshow. For Share, create the share first, then show a small sheet with 'Share…' (navigator.share({url, title}) from that tap, so it has a fresh gesture), 'Copy link' and 'Open share page'. Or pre-create the share URL when the card is shown so navigator.share can run in the first tap.

**Verifier.** One more case. When a share name has to be asked for first, window.open runs after an await (share.ts:102, 112). iOS blocks it, so the code falls back to location.assign(path) and Shuffle's own tab leaves for the share page, losing the seen stack. So on iPhone, Share either opens a blank tab first or navigates away. Using navigator.share is the right direction.

### SI-18: Fixed bottom-left toasts cover Next and the action row on phones

*medium · effort S · phones, duo-outer, duo-inner*

**Problem.** The research-preview toast is fixed at bottom:16px, up to 100vw−32px wide and about 100px tall. It sits over the bottom of the phone screen, exactly where Next and the action row are once scrolled down (or in the proposed bottom bar). It stays until its 30x30 cross is tapped. The heart toast (z-index 60, 5s, bottom-left) and the sg-flash messages land in the same spot. The heart toast pauses its timer on pointerenter, which doesn't happen on touch.

**Evidence.** SiteLayout.tsx:36-50 pv-toast in .toast-stack; site.css:2115 `.toast-stack { position: fixed; left: 16px; bottom: 16px; width: min(360px, calc(100vw - 32px)) }`; site.css:2146 `.pv-toast-shut { width: 30px; height: 30px }`; profile.css:37 .hz-toast fixed bottom; profile.ts:57-60 pointerenter/leave timer; share.ts:20-28 flash

**Fix.** On Shuffle at max-width:760px, show toasts at the top under the navbar, or above the bottom bar (`bottom: calc(var(--sf-bar-h) + 12px)`), at most 1-2 lines. Don't show the preview toast on Shuffle on phones (show it on the end screen or Library instead), or auto-collapse it to a small pill. Make its close button 44x44.

**Verifier.** Two details are off. The heart toast already lifts itself above the toast-stack items (profile.ts:51-54), so it doesn't overlap the preview toast. And pointerenter does fire on touch (on touch-down), but pointerleave follows on lift, so the pause lasts only as long as the finger is down. Once dismissed, the preview toast stays shut for the account, or for the browser session when signed out (SiteLayout.tsx:33-37). Until then, at the bottom of the page it covers most of the full-width Next button (site.css:2115).

### SI-20: Three YouTube iframes loaded at once on phones; Previous always reloads from scratch

*medium · effort M · phones, duo-outer, duo-inner*

**Problem.** AHEAD = 2, so besides the playing card two more full YouTube embed documents (player JS, thumbnails, a message poll every 250ms for up to 10s each) load in hidden iframes. On cellular and on older iPhones that means data, battery and memory pressure, which can make Safari reload the tab. Going back, show() drops the current player and builds a new iframe for the previous card, so every Previous shows 'Loading the video…' again.

**Evidence.** shuffle.ts:200 `const AHEAD = 2`; shuffle.ts:337-339 new Player for each queued card; shuffle.ts:84-91 per-frame 250ms 'listening' interval; shuffle.ts:303-304 `player?.drop(); player = given ?? new Player(c, false);`

**Fix.** Use AHEAD = 1 when `matchMedia('(pointer: coarse)').matches \|\| navigator.connection?.saveData` or effectiveType isn't '4g'. Create the queued iframe only after the current player reports state 1, and prefetch the second card's data and thumbnail only. Keep the previous card's player paused and hidden (one slot) instead of dropping it, so Back is instant.

### SI-M1 (found by verifier): A queued video that can't be embedded leaves a dead card

*medium · effort S · phones, duo-outer, duo-inner, landscape, all-touch*

**Problem.** onFail is only attached when a card is shown. A preloaded player whose video fails (embedding disabled, removed, region-blocked) gets onError while it is still queued. It sets failed=true and calls onFail, which is still null. When that card is shown later, show() attaches onFail, but the error has already fired, so next() never runs. The phone user sees 'Loading the video…', then 'Tap the video to play it', on a video that will never play. A second problem: when the shown player fails and auto-advances, next() pushes a new history entry. Going Back to the failed card (popstate -> show) fails again and pushes forward again, so Back gets stuck.

**Evidence.** shuffle.ts:107-110 (onError sets failed and calls onFail?.()); shuffle.ts:337-339 (queued Player made with no onFail); shuffle.ts:307 (onFail attached only in show()); shuffle.ts:383-384 (show, then pushState); shuffle.ts:413 (popstate shows the same failed card)

**Fix.** In fetchOne, set `p.onFail = () => { const i = queue.findIndex(q => q.player === p); if (i >= 0) { queue.splice(i, 1)[0].player.drop(); void topUp(); } }`. In show(), check `if (player.failed) { queueMicrotask(() => void next()); }` after attaching onFail. Remove failed cards from `seen`, and use replaceState instead of pushState when auto-advancing past a failure, so Back skips them.

### SI-19: Duo inner portrait (669px) gets a stretched phone layout

*low · effort M · duo-inner (portrait), small tablets*

**Problem.** At 669x951 the phone rules apply: a full-bleed 669x376 video, a card spread across about 637px, and four action pills each about 150px wide with Analysis orphaned below. The 640px desktop column plus rail doesn't fit (needs about 800px), so 669 falls between the two layouts and gets neither a centred column nor a compact control row. The Duo flips between this and the 466px outer screen mid-session, so both should look deliberate.

**Evidence.** shuffle.css:166 single 760px breakpoint; shuffle.css:169-172 (block layout, rail hidden, video square-cornered full width); shuffle.css:185 4-column row

**Fix.** Add a 600-900px tier: `.sf-col { width: min(600px, 100%) ; margin: 0 auto }`, a rounded video, and the actions as a compact icon-and-label row (or the rail placed under the video horizontally). Combine with SHUF-1's fixed-height stage, which fits easily in 951px of height. The switch is pure CSS (the resize listener at shuffle.ts:191 already re-measures --sf-top), so screen switches need no JS.

**Verifier.** At 669px the phone layout works, and the full-width video is fine. The real cost at 669x951 is height, which SHUF-1 already covers. Low polish unless it's combined with the fixed stage.

### SI-21: Next gives no feedback while waiting for a card

*low · effort S · phones, duo-outer, duo-inner*

**Problem.** If no card is queued yet (the first seconds, or a slow mobile network), next() sets busy and awaits the server, with no change on the button or the card. Repeated taps are dropped silently (`if (busy) return`). On a phone this feels like the button is broken.

**Evidence.** shuffle.ts:359-390 (busy flag, awaited topUp, no UI state); shuffle.ts:542 click handler

**Fix.** While busy, set `root.dataset.busy = '1'` and style .sf-next with a spinner and aria-busy='true'. Optionally show the new card's text first and a loading state on the video, so the tap visibly does something at once.

**Verifier.** The wait only happens while no card is queued yet. topUp() runs right after the first card (shuffle.ts:637), and the fetch is a small JSON, so this is the first second or so, or a stalled network. Low.

### SI-22: Rail icons are unlabelled on touch screens 760px and wider (tooltips are hover-only)

*low · effort S · duo-inner (landscape), all-touch (>=760px)*

**Problem.** From 760px up (Duo inner landscape 951, iPads, touch laptops) the actions are 52px icon-only discs. Their names are in data-tip tooltips shown only on hover (hover: hover) or keyboard focus. Touch users see an unlabelled crosshair (moment) and an arrow-out-of-box (analysis) with no way to learn what they do. The tooltips also sit to the rail's right and can be clipped by `.sf { overflow: hidden }` at about 951px.

**Evidence.** ShufflePage.tsx:181-213 rail with aria-label and data-tip only; shuffle.css:125-150 tooltip ::after, shown at :149 (focus-visible) and :150 `@media (hover: hover)`; shuffle.css:7 overflow hidden

**Fix.** In `@media (hover: none)`, show a small label under each disc (like TikTok's counts): `.sf-rail-btn::after { position: static; visibility: visible; opacity: 1; content: attr(data-label) }` with short words ('Sound', 'Moment', 'Pin', 'Profile', 'Share', 'Analysis') and no key letters.

### SI-23: touchcancel isn't handled, so the card can stay shifted and faded

*low · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** The swipe resets the card's inline transform and opacity only in touchend. If the system cancels the touch (an incoming call banner, a notification-centre pull, the browser taking over the scroll, a Duo screen switch mid-drag), `from` stays set and the column stays translated and semi-transparent until the next touch ends.

**Evidence.** shuffle.ts:591-627 touchstart/touchmove/touchend listeners, no touchcancel listener; shuffle.ts:612-613 inline styles

**Fix.** Add `col.addEventListener('touchcancel', reset)`, where reset clears `from`, the transform and the opacity. Do the same on window 'resize' and 'blur'. Moving to pointer events with pointercancel (SHUF-2) covers this.

### SI-24: Every card adds a history entry, so leaving takes many back swipes

*low · effort S · phones, duo-outer, duo-inner*

**Problem.** Next, Previous and the walk through seen cards all call history.pushState. After 40 cards, the iOS back gesture or Android back button has to go back 40 times to leave Shuffle. Previous also pushes a new entry rather than going back, so history grows even when walking backwards. This is deliberate (the file's header says back and forward walk the cards), but on a phone back is the main way out.

**Evidence.** shuffle.ts:5-6 design comment; shuffle.ts:365, :384, :396 pushState in next() and prev(); shuffle.ts:409-419 popstate

**Fix.** If the owner agrees: replaceState for Previous and for forward re-walks, and pushState only for genuinely new cards. Or keep at most N (say 10) entries by switching to replaceState past that. Either way, update the URL so the card stays shareable.

### SI-25: 250ms timer runs forever; nothing pauses when hidden or resumes on return

*low · effort S · phones, duo-outer, duo-inner*

**Problem.** tick() runs every 250ms for the life of the page, even in the end state or a background tab, and writes textContent and style each time. There's no visibilitychange or pageshow handling. After a trip to Analysis or Share (new tab), or the app switcher, iOS has paused the video; Shuffle doesn't resume it or show a paused state, so the card sits frozen.

**Evidence.** shuffle.ts:258 `window.setInterval(tick, 250)`; shuffle.ts:232-257 DOM writes every tick; no visibilitychange/pageshow in shuffle.ts (grep: only home.ts, live.ts, site.ts:825)

**Fix.** Skip tick when document.hidden, and only write when the values change. On visibilitychange to visible, and on pageshow with persisted, call player?.cmd('playVideo') if the card was playing before (muted, so it's allowed), or show the paused glyph from SHUF-15.

**Verifier.** In the end state, player is null and tick returns at once (shuffle.ts:234), so that part is negligible. The missing visibilitychange/pageshow resume is the real point.

### SI-26: Video title cut short; the full title is only in a hover tooltip

*low · effort S · phones, duo-outer*

**Problem.** The credit chip is a single nowrap line (12px), so on a 375px screen the video title is cut to a few words. The full 'From channel · title' is only in a `title` attribute, which touch can't show. The chip isn't a link either, so a phone user can't see the full title or reach the video.

**Evidence.** shuffle.css:31 `.sf-credit { ... white-space: nowrap; font-size: 12px }`, :34 ellipsis; ShufflePage.tsx:90 title attribute; shuffle.ts:262

**Fix.** On phones, let the title wrap to two lines (`-webkit-line-clamp: 2`), or make the chip a button that expands it, or link it to the analysis page. Overlaying it on the video's foot (SHUF-1) also frees a row.

### SI-27: Nothing tells phone users they can swipe

*low · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** Swipe only gets a code comment. There's no on-screen hint that swiping up or down moves between insights, and the keyboard shortcuts are only in the hover tooltips. Touch users never learn the gesture (which, per SHUF-2, mostly doesn't fire anyway).

**Evidence.** shuffle.ts:8-9 (comment only); no hint markup in ShufflePage.tsx

**Fix.** Once swipe works reliably, on (pointer: coarse) show a one-time 'Swipe up for the next insight' hint above Next with a small animated chevron. Dismiss it after the first successful swipe and remember that in localStorage (wrapped in try/catch).

### SI-28: aria-live on the whole column re-reads everything on each card

*low · effort S · phones, all-touch (VoiceOver/TalkBack)*

**Problem.** The entire article, including the filters, the credit, the loading text, the card and the buttons, is aria-live='polite'. For VoiceOver users on iPhone, each card change re-announces a long run of text including the filter buttons, and the loading text has its own live region inside that one.

**Evidence.** ShufflePage.tsx:60 `<article class='sf-col' aria-live='polite'>`; ShufflePage.tsx:103 nested aria-live on .sf-loading

**Fix.** Remove aria-live from .sf-col. Add a visually hidden live region that shows.ts fills with `${kind}: ${title}` on each show(), and move focus to the card heading (tabindex=-1) after Next.

**Verifier.** Also, tick() rewrites the loading text every 250ms (shuffle.ts:239) inside a polite live region (ShufflePage.tsx:103), which is nested in another polite region. That can make VoiceOver repeat 'Loading the video…'. Write it only when the text changes.

### SI-M2 (found by verifier): Every tap on the video flashes a grey box on iOS

*low · effort S · phones, duo-outer, duo-inner (iOS)*

**Problem.** .sf-hit is a full-size transparent <button> over the video. iOS Safari draws its default tap highlight over clickable elements, so every tap to pause or play flashes a grey rectangle across the whole video. Nothing in the stylesheets turns it off for Shuffle (it's only set in timeline.css).

**Evidence.** shuffle.css:64 .sf-hit (no -webkit-tap-highlight-color); ShufflePage.tsx:108; grep: tap-highlight only at timeline.css:44

**Fix.** Add `-webkit-tap-highlight-color: transparent;` to .sf-hit, and to .sf-act, .sf-rail-btn, .sf-next and .sf-kind. Show a play/pause glyph on tap instead (see SHUF-15).

### SI-M3 (found by verifier): Card slides and drags ignore reduced motion

*low · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** Every Next and Previous slides and fades the whole column (sf-in-up/sf-in-down), and the drag moves it with a transition. The only reduced-motion rule slows the spinner. On a phone, where the column fills the screen, that's a full-screen motion on every card for users who asked for less motion.

**Evidence.** shuffle.css:13-17 (transition and keyframes on .sf-col); shuffle.css:63 (the only prefers-reduced-motion rule, spinner only); shuffle.ts:353-357 go()

**Fix.** `@media (prefers-reduced-motion: reduce) { .sf-col { transition: opacity .15s; } .sf-col[data-go] { animation: none; } }`. In touchmove, use opacity only (no translate) when matchMedia reports reduced motion.

### SI-M4 (found by verifier): Filters and credit slide and drag with every card

*low · effort S · phones, duo-outer, duo-inner*

**Problem.** The filter rows and the credit/Previous row sit inside .sf-col, which is both the slide-animation target and the swipe target. On every card change the controls slide away and back, and during a drag the filters move with the finger and fade to 40% opacity. On a phone this reads as the whole page jumping, not one card moving like a feed.

**Evidence.** ShufflePage.tsx:60-100 (.sf-filters and .sf-top inside article.sf-col); shuffle.css:14-15 animation on .sf-col; shuffle.ts:612-613 transform/opacity on col

**Fix.** Move .sf-filters (and Previous) out of .sf-col into .sf-stage above it, or wrap the video, card and actions in a new .sf-slide element. Animate and drag only that element.

### SI-M5 (found by verifier): Countdown pill can't be tapped to skip ahead to the moment

*low · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** Every card starts ten seconds before the moment. On a phone the only way to skip ahead is the 'Moment' button below the card, often below the fold. The 'Comes up in N' pill is the obvious thing to tap on the video, but it has pointer-events: none, so a tap on it pauses the video instead.

**Evidence.** shuffle.css:66 .sf-count { pointer-events: none }; ShufflePage.tsx:109-118; shuffle.ts:149-152 moment(); shuffle.ts:545 sf-hit click toggles

**Fix.** Make .sf-count a <button> (pointer-events: auto, padding giving at least 44px height) that calls player.moment(), with the label 'Comes up in 7 · Skip ahead'. Keep it out of the swipe start check, which already ignores buttons (shuffle.ts:596).

### SI-M6 (found by verifier): Between 760 and about 900px the title row can be squeezed and clipped

*low · effort S · all-touch (tablets 768-900 wide)*

**Problem.** Above 760px the tags and link sit beside the title in a row that doesn't wrap and doesn't shrink (.sf-side flex: none; nowrap). On tablet-sized touch screens (768, 820) the column shrinks to about 608px, because stage padding, gap and rail take 160px. A card with several tags plus a link chip squeezes the title into a narrow column. Any overflow is cut off by .sf { overflow: hidden } with no scroll.

**Evidence.** shuffle.css:89-90 .sf-head flex; shuffle.css:96 .sf-side { flex: none; flex-wrap: nowrap }; shuffle.css:12-13 stage padding 40px, column 640px with max-width 100%; shuffle.css:7 .sf overflow hidden; shuffle.css:166 phone rules only below 760px

**Fix.** Allow `.sf-side { flex-wrap: wrap; flex-shrink: 1; max-width: 45%; justify-content: flex-end }`, or use the stacked head (.sf-head { flex-direction: column }) up to 900px.

## Analysis page

On a phone, the analysis page's biggest problems are the video and the Best Three Moments viewer. Once a video is playing, the corner TV grows to 232px (about 62% of a 375px screen) and keeps playing muted over the rows' buttons. The large player is sized with 100vh and a fixed 216px allowance, so it shrinks to about 314px wide in phone landscape. In the viewer, the video scrolls out of sight as soon as you read moment 2 or 3, and there is no sound, pause or fullscreen control. Each insight row's actions are five unlabeled 32px icon cells whose only explanations are hover tooltips, the chips are about 22px tall, and the sections' tab bar can overflow or hide every tag filter at phone widths. At 669px (iPhone Duo inner, portrait) the page still uses the desktop two-column row layout, which leaves a text column of roughly 300px.

### AN-PIP-1: Playing corner TV covers ~60% of a phone's width and keeps playing

*high · effort M · phones (375-440), duo-outer 466; less so duo-inner*

**Problem.** While a video plays in the corner, the TV grows to 232x162px on every screen size. The phone rule only shrinks the resting set, because .tv.tv-on is more specific than the phone media query's .tv rule. On a 375px phone this covers the bottom-right 244x172px, right over each row's right-hand buttons (Ask My AI, Search, the last action cells) as you scroll. After Minimize the video keeps playing muted in the corner, which costs data and battery. Its two controls are 26px knobs, and there is no way to put the TV away completely.

**Evidence.** site.css:1210 `.tv.tv-on { width: 232px }`, which beats site.css:1259 `.tv { width: 84px }` (phone media query, lower specificity). site.css:1258 pins .pip at right 72 / bottom 36 to match the 232px set. site.css:1168-1187 sets the 26x26 .pip-knob. site.ts:452-466 minimize() only mutes and keeps playing. site.ts:558-569 .pip-close pauses but brings the TV back. site.css:1190 adds padding-bottom only at the page's end.

**Fix.** Under (max-width: 760px) or (pointer: coarse): (1) Size the playing set by width, e.g. `.tv.tv-on { width: 150px }` with .pip at width ~103px, keeping the 160/232 screen ratio, and recompute .pip right/bottom from the same variables. Or drop the TV drawing on phones and dock a slim 64px mini-player bar along the bottom (thumbnail, title, play/pause, enlarge, X). (2) On touch, Minimize should pause, not mute, so nothing plays unseen. (3) Make the knobs 44x44 hit areas (visual ring inside, padding outside). (4) Add a real Close that hides .tv and .pip until the next Mention press. (5) Set .analysis padding-bottom to the docked height so rows never sit under it.

**Verifier.** Mostly right. `.tv.tv-on` (site.css:1210) is (0,2,0) and beats the phone rule `.tv { width: 84px }` (site.css:1259), so the playing set is 232px wide at right 12px. That covers x 131-363 on a 375 phone. Two corrections. First, `.tv.tv-on` has `pointer-events: none`, so taps on the drawing pass through to the rows. Only the 160x90 `.pip` box and its two 26px knobs block taps; the problem is mostly that it hides content, not taps. Second, there is already a stop: the lower knob `.pip-close` ('Shrink', site.ts:558-569) pauses and goes back to the 84px resting set. The real gaps are: Minimize (site.ts:435-448) only mutes and leaves it playing, the knobs are 26px, and the resting TV can never be dismissed. Fix: keep (1)-(3) and (5) of the proposal. Make Minimize pause on (pointer: coarse). Make the playing set scale with width on phones, e.g. `.tv.tv-on { width: min(232px, 44vw) }`, with `.pip` width/right/bottom from the same `calc()` so the screen stays registered.

### AN-BEST-1: Viewer on phones: video scrolls away; moments stack below it

*high · effort M · phones, duo-outer, duo-inner landscape, phone landscape*

**Problem.** Below 760px the viewer stacks all three moments in one column under the video. The descriptions are not clamped, and each card has 58px of bottom padding for the marks. On 375x667 the dialog is about 1000px tall against roughly 635px of room, so reading moment 2 or 3, or reaching Previous/Next, scrolls the video out of view: you hear it but cannot see it. In phone landscape (393px tall) the player is capped at 56vh (220px) under an ~80px header, and the cards and nav are off screen. On the Duo inner landscape (951x669) the 3-column layout plus a 375px player plus nav is about 750px against 637px, so the nav is cut off. There is no swipe; only the buttons and the arrow keys move between moments.

**Evidence.** best.css:26 `.best-view { max-height: calc(100dvh - 32px); overflow: auto }` (the whole dialog scrolls, video included). best.css:33 `.bv-player { max-height: 56vh }` (not sticky). best.css:62 `.bv-why` unclamped. best.css:50 `.bv-col { padding-bottom: 58px }`. best.css:69-75 is the only phone rule (single column). best.ts:74-79 handles ArrowLeft/ArrowRight keys only.

**Fix.** Make the dialog a fixed full-screen sheet on phones: `@media (max-width: 760px) { .best-view { width: 100vw; max-width: none; height: 100dvh; max-height: none; margin: 0; border-radius: 0; display: flex; flex-direction: column; overflow: hidden } }`. Keep .bv-player `flex: none` (or `position: sticky; top: 0`) so the video never scrolls away. Show the moments as a horizontal scroll-snap carousel (`.bv-cols { display: flex; overflow-x: auto; scroll-snap-type: x mandatory } .bv-cols > li { flex: 0 0 100%; scroll-snap-align: center }`), with an IntersectionObserver or scrollend that calls go(i), so a swipe moves to the next moment. Clamp .bv-why to 3-4 lines. Put .bv-nav in a sticky footer, padded with env(safe-area-inset-bottom) once viewport-fit=cover is set. For `(orientation: landscape) and (max-height: 500px)` and for the Duo inner landscape, use a two-pane grid with the video at `height: calc(100dvh - 24px)` on the left and the current moment plus nav on the right.

**Verifier.** Confirmed (best.css:26, 33, 39-50, 61, 69-75). On 375x667 the dialog is about 1,000-1,100px tall: about 100px of header, a 343x193 player, three unclamped cards of about 200-220px each with 58px bottom padding, and a 72px nav. A small adjustment for phone landscape (852x393): it is above the 760 breakpoint, so it keeps the desktop margins and three columns. The player box is 780 wide but capped at 220px tall, so the video letterboxes to about 390px wide. The proposed fix is sound. For the swipe carousel, call go(i) only on `scrollend` (or debounce IntersectionObserver), or each swipe will seek several times.

### AN-BEST-2: Viewer has no sound, pause or fullscreen control

*high · effort M · all-touch, especially iOS*

**Problem.** The viewer reuses Shuffle's Player, which starts muted with YouTube's controls off and fullscreen disabled, but it leaves out Shuffle's sound pill and tap target. best.ts sends unMute right after creating the iframe. Player.cmd queues it until the player first reports back, which is long after the opening press. If the browser refuses sound from a queued, late unMute (likely on iOS Safari, where unmuting is tied to the moment of a press), the video plays silently and nothing on screen turns the sound on. On touch there is also no way to pause it or go fullscreen.

**Evidence.** shuffle.ts:64-76 builds the iframe with `mute: '1', controls: '0', fs: '0', disablekb: '1'`. best.ts:62-65 does `new Player(card, true)`, then `player.cmd('unMute')` (queued, shuffle.ts:105). BestMoments.tsx:120-130 renders only .bv-frames and the countdown, with no sound or pause button, unlike shuffle.css:73 .sf-sound-pill and shuffle.css:64 .sf-hit.

**Fix.** Add Shuffle's sound pill (.sf-sound-pill, 40x40 on phones) and a full-frame .sf-hit tap target to BestViewer. Wire them in best.ts so a tap toggles play/pause and the pill calls player.sound(on) inside the press. Show 'Tap for sound' until the player reports muted === false. Optionally pass fs=1 (or add a fullscreen button calling frame.requestFullscreen / webkitEnterFullscreen) for phones. Verify on an iPhone and the Duo simulator.

**Verifier.** The sound part holds: Player builds the frame with `mute=1&controls=0&fs=0` (shuffle.ts:64-76). best.ts:65 queues `unMute` until the player first answers (shuffle.ts:102-105, 127-130), which is well after the press, and the viewer has no sound control (BestMoments.tsx:120-130). Shuffle has its own sound pill (shuffle.css:73, 176) precisely because this gets refused. The pause part is weaker. The viewer's iframe has no overlay and no `pointer-events: none` (best.css:38), so taps go straight to YouTube's embed, and YouTube usually toggles play/pause on a tap even with controls=0. Fullscreen really is disabled (fs=0, and the allow list has no 'fullscreen'). Fix as proposed. Calling `player.sound(true)` from the pill's own click is what makes it work; a 'Tap for sound' state should show until an infoDelivery reports muted === false. Also add `fullscreen` to f.allow if fs=1 is used.

### AN-ROW-1: Row actions: five unlabeled 32px icons; hover-only labels

*medium · effort M · phones, duo-outer, all-touch*

**Problem.** On a phone each row ends with one 32px-tall strip of up to five equal icon cells: Context (three dots), Pin, Heart, Hide (eye) and Share. Each is about 60x32px at 375. The only words saying what each does are the data-tip labels, which appear on hover or keyboard focus, so a touch user never sees them. Context's word appears only when it is the strip's only child, which never happens because MarkButtons is always drawn (signed out too). Hide is consequential (it removes the thing from all future analyses, AnalysisPage.tsx:358 with MarkButtons.tsx:66), yet it is a bare eye icon next to the Pin, Heart and Share cells.

**Evidence.** site.css:759-767 `.item-acts { height: 32px }`. site.css:789 sets equal-flex .mark cells. site.css:785-788 shows .act-word only on `.tip:only-child`. site.css:749 and 752-754 show the tips only on :focus-visible and within (hover: hover). MarkButtons.tsx:33-58 renders the four buttons for every row. AnalysisPage.tsx:341-359 builds the strip.

**Fix.** Under `(hover: none), (max-width: 640px)`, raise the strip to 44px. Give each cell a visible 10px uppercase word under or beside its icon (Why, Pin, Profile, Hide, Share), taken from aria-label or a new data-word, and drop the ::after tooltips there. If five cells do not fit, put Context on its own full-width row ('Why it came up') and keep the four marks in a 4-cell strip. Also show a toast after Hide ('Hidden from future analyses. Undo') through the existing toast-stack.

**Verifier.** Confirmed: a 32px strip (site.css:759-767) with up to five equal cells. That is about 60px each at 375, since the strip spans the row's 303px. Labels come only from hover or focus-visible (site.css:749, 752-754), and Context's word shows only as an only child (786-788). Hide gives no feedback beyond the row leaving on the next live refresh (site.ts:1166-1181). Downgraded to medium: the cells are wide enough to hit, and pin, heart and share icons are fairly familiar. The issues are discoverability and the 32px height, not blocking. The fix is good. Note that the toast-stack already exists (site.css:2115), so a Hide toast with Undo is cheap.

### AN-ROW-2: Side boxes 32px tall; phone grid leaves an empty cell

*medium · effort S · phones, duo-outer*

**Problem.** Mention, Ask My AI and Site/Search are 32px-tall boxes with 8px gaps, under the 44px touch minimum. On phones the side column becomes a 2-column grid, but tools and terms have three boxes before the strip (Mention, Ask, Site). Site sits alone on the second line with an empty cell beside it, so every row spends about 126px on controls (32+8+32+8+32+14) plus the empty space.

**Evidence.** site.css:682-701 `.side-box { height: 32px }`. site.css:909 `.item-side { display: grid; grid-template-columns: 1fr 1fr }` on phones. AnalysisPage.tsx:312-340 renders chip-time, chip-ask and chip-site/chip-search as siblings.

**Fix.** On phones use `grid-template-columns: repeat(3, minmax(0,1fr))` when a row has three boxes (`.item-side:has(.chip-site, .chip-search, .chip-wait)`), or make Mention span the full width as the main action (it plays the video) with Ask and Site side by side under it. Set `min-height: 44px` on .side-box and .item-acts under (pointer: coarse). Shorten 'Search Google' to 'Search' on phones so it does not ellipsize.

**Verifier.** Correct, but only for finished tool and term rows, where Ask My AI exists because askable needs status complete (AnalysisPage.tsx:321). Tips have only Mention and Ask, which fill the 2-column grid. During a live analysis, tools have Mention and Site, which also fill it. Simplest fix: on phones, give the third box `grid-column: 1 / -1`, or use a 3-up grid, plus `min-height: 44px` on (pointer: coarse).

### AN-SEC-1: Section tab bar overflows or hides every tag on phones

*medium · effort S · phones, duo-outer*

**Problem.** The views bar is one non-wrapping flex row with 22px gaps. Its tabs (Tools N, Frontier models N, Hidden N) are flex:none and white-space:nowrap, and the tag filters get only the leftover width. At 375 the bar's inner width is about 301px. Tools with frontier models takes about 67+22+167 = 256px, so no tag fits: the second line is clipped by `height: 24px; overflow: hidden`. If the reader also has hidden items, the tabs need about 380px and overflow the box, giving the page a horizontal scroll. Even when tags fit, they are 24px tall at 10px text.

**Evidence.** site.css:1794 `.views-bar { display: flex; gap: 22px; padding: 0 16px }`. site.css:1796 `.views-tab { flex: none; white-space: nowrap }`. site.css:1800 `.views-tags { flex: 1 1 0; min-width: 0; height: 24px; overflow: hidden }`. site.css:1801 `.views-tag { height: 24px; font-size: 10px }`. site.ts:196-205 fitTags drops the hidden tags from the tab order. There is no phone rule for .views-bar. AnalysisPage.tsx:394-423 builds the bar.

**Fix.** At max-width 640: `.views-bar { flex-wrap: wrap; gap: 0 18px }`, and make `.views-tags { flex: 1 0 100%; order: 9; height: auto; overflow-x: auto; flex-wrap: nowrap; padding: 8px 0; scroll-snap-type: x proximity; -webkit-overflow-scrolling: touch }` so every tag scrolls on its own line. Remove the fitTags tabIndex trimming in that mode. Shorten 'Frontier models' to 'Models' under 420px. Make tags `min-height: 32px` (and add 6px of padding to the hit area) on (pointer: coarse).

**Verifier.** Confirmed (site.css:1794-1801; no phone rule). Inner width at 375 is about 303px; Tools (about 66) + gap 22 + Frontier models (about 170) + gap 22 leaves about 20px. The first tag still lands on line one because flex-wrap never wraps the first item, and it is clipped by `overflow: hidden`, so the reader sees a sliver of a tag. With a Hidden tab as well, the row exceeds 303px. Neither .block nor body has overflow-x clipping (site.css:556-561, 583 says the box does not clip), so the page gets a horizontal scroll. Fix as proposed.

### AN-PIP-2: Large player uses 100vh and a 216px allowance; tiny in landscape

*medium · effort M · phone landscape, phones, duo-outer*

**Problem.** When a Mention is pressed, the player's width is `(100vh - 216px) * 16/9`, and it is placed 88px from the top. In phone landscape (852x393) that gives a 314px-wide video on an 852px screen. In portrait it gives up 48px of width (327px on a 375 phone). 100vh in Mobile Safari is the tallest viewport (toolbars hidden), so with the toolbars showing, the centring is off and the bottom can sit under the toolbar. The page behind is not scroll-locked, so a drag on the dimmed area scrolls the page underneath. The Minimize X is 28x28 at 50% opacity.

**Evidence.** site.css:1065-1070 `.pip.pip-open { inset: 88px 0 0; width: min(960px, calc(100vw - 48px), calc((100vh - 216px) * 16 / 9)) }`. site.css:1096-1111 puts the band above the video. site.css:1142-1158 `.pip-min { width: 28px; height: 28px; opacity: 0.5 }`. site.ts:578-583 minimizes on a press on the dimmed area. There is no `overflow: hidden` rule on html while .pip-open is set.

**Fix.** Use dvh: `calc((100dvh - 216px) * 16/9)`, keeping the vh line as a fallback. Under max-width 640, go edge to edge: `width: 100vw; inset: auto 0; top: 50%; transform` is not allowed here (the comment at site.css:1062 explains why), so use `inset: 0; margin: auto; height: fit-content`. Under `(orientation: landscape) and (max-height: 500px)`, move .pip-bar into an overlay over the top of the video, or drop it, and use `width: min(100vw - 24px, (100dvh - 24px) * 16/9)`. Add `html:has(.pip-open) { overflow: hidden }` (and the same for dialog[open]) to stop the page behind from scrolling. Give .pip-min a 44x44 hit area and full opacity on (hover: none).

**Verifier.** Confirmed: site.css:1065-1070 uses 100vh. Landscape 852x393 gives a 314px-wide video, and there is no scroll lock. One correction to the fix: `inset: 0; margin: auto; height: fit-content` would drop the 88px top inset, which leaves room for `.pip-bar` (it hangs above the video via `bottom: 100%`, site.css:1100). Keep a top inset at least as tall as the band, or move the band inside the panel on phones. Also note `.pip-at` (22px chip) and `.pip-site` (24px, 0.55 opacity) in the band are small too.

### AN-CHIP-1: Title chips: 22px targets with hover-only explanations

*medium · effort S · phones, duo, all-touch*

**Problem.** The chips (channel, Subscribe, the tool/term/tip counts that jump to sections, AI prompt, Share) are about 22px tall (11px text with 5px/4px padding) and 8px apart, well under 44px. Each one's explanation is a data-tip note shown only on hover or keyboard focus. On touch, nothing explains that 'Share' means 'add this video to your public profile', unlike the row Share icon, which makes a share page. Nothing says what 'AI prompt' does or that the counts are links. In the timeline legend wiring, the chips' pointerenter/leave also ignores touch, so the legend highlight never happens on a phone.

**Evidence.** site.css:115-126 `.chip { padding: 5px 9px 4px; font-size: 11px; line-height: 1.2 }`. site.css:128 .chip-link has the same padding. site.css:151-175 shows the tips only on :has(:focus-visible) and (hover: hover). AnalysisPage.tsx:186-233 sets the data-tip texts. timeline.ts:179-184 skips pointerType 'touch'.

**Fix.** Under (pointer: coarse): `.chip-link, .chip-prompt { min-height: 36px; display: flex; align-items: center; padding: 0 12px }` and `.chips { gap: 10px }`. Add a transparent ::before to extend the hit area to 44px. Rename the video heart chip to 'Add to Profile' / 'On Profile' so it needs no tooltip. Since the tips cannot show on touch, make every chip's label self-explanatory and drop data-tip under (hover: none) to avoid sticky :hover on iOS.

**Verifier.** The sizes are right: 11px x 1.2 + 9px padding is about 22px (site.css:115-128), and the legend skips touch (timeline.ts:179-184). One part of the fix is moot: the chip tips are already gated by `@media (hover: hover)` (site.css:175), with the only other trigger being `:has(:focus-visible)` (174). There is no sticky-hover problem to solve by dropping data-tip. The real fix is self-explanatory labels: 'Share' means 'add to my public profile' (AnalysisPage.tsx:227-233), while the row Share icon makes a share page. Also 44px hit areas on coarse pointers.

### AN-FLOW-1: ~1,300px before the first section on a phone; all closed

*medium · effort M · phones, duo-outer*

**Problem.** On a 375x667 phone the reader scrolls past the 68px nav, 32px of padding, a 2-3 line title, 2-3 lines of chips, a summary of about 9 lines at 17px, the timeline panel (about 170px), and the Best Three Moments box, which starts open and has three stacked cards of about 180px each. That is roughly 1,300px, or two full screens, before the Tools header. Then every section starts closed, so reading means tapping a header, scrolling a long list, scrolling back up to the next header, and so on. Nothing on screen jumps between sections once the chips have scrolled away.

**Evidence.** AnalysisPage.tsx:522-533 sets the order head, chips, summary, timeline, BestMoments, then sections. AnalysisPage.tsx:368 `<details class="block-fold">` starts closed. BestMoments.tsx:32 `<details class="block-fold" open>`. best.css:22 has one column under 760. site.css:518-522 sets the summary at 17px/1.5. The nav is not sticky (site.css:39-46).

**Fix.** On phones: (1) Clamp the summary to 4 lines with a 'More' toggle (`-webkit-line-clamp: 4` on .analysis-summary plus a small button). (2) On phones, show the Best Three Moments as a horizontal snap row of compact cards (`.best-list { display: flex; overflow-x: auto; scroll-snap-type: x mandatory } .best-one { flex: 0 0 84% }`) instead of three stacked cards. (3) Add a sticky section bar (`position: sticky; top: 0`) that appears once the chips scroll out of view: Best · Tools N · Terms N · Tips N. Each item sets location.hash to the section id, which openForHash already opens. (4) Collapse an open section when another is opened from that bar, so the page does not grow without bound.

**Verifier.** The order (AnalysisPage.tsx:522-533), the closed sections (368), the Best box starting open (BestMoments.tsx:32) and the non-sticky nav (site.css:40-46) are confirmed. The 1,300px figure is an estimate that depends on summary length, but it is plausible. A caveat on the sticky section bar: openForHash uses `scroll-margin-top: 16px` (site.css:607), so a sticky bar needs scroll-margin-top raised to its height, or rows land under it.

### AN-BEST-3: Best card: only a 22px '▶ 4:36' chip plays the moment

*medium · effort S · phones, duo-outer, all-touch*

**Problem.** Each Best Moment card on the page plays its moment only through a 22px-tall timestamp chip at its top-right; the rest of the card does nothing. In the header, the 36px 'Watch All 3' button shares the summary with an uppercase, letter-spaced title. At 375 the title wraps to two lines, and a near-miss tap on the summary toggles the whole box shut.

**Evidence.** BestMoments.tsx:55-74 makes .best-at the only link, and its .chip height is 22px (best.css:15). best.css:7 `.best-watch { height: 36px }`. BestMoments.tsx:33-54 puts the button inside <summary>. best.ts:53-55 calls preventDefault on that button only.

**Fix.** Make the whole .best-one card a tap target that plays the moment: move the data-t link to wrap the title, or add a stretched ::after on .best-at with `position: absolute; inset: 0` and `position: relative` on .best-one. Give .best-at a min 36px height with a 44px hit area. On phones, put 'Watch All 3' in the card area (a full-width 44px button at the top of .best-body) instead of the summary, or shorten the heading to 'Best Moments' under 420px.

**Verifier.** Confirmed (BestMoments.tsx:59-78; best.css:15). There is also a related bug (see AN-MISS-2): pressing `.best-at` opens the big player with an empty band, because playFrom reads the name from `.item`.

### AN-PR-1: Prompt dialog: iOS zooms on tap; 100vh; keyboard hides buttons

*medium · effort S · phones, duo-outer, all-touch (iOS)*

**Problem.** The prompt textarea is set at 13.5px, so iOS Safari zooms the page when it is tapped to edit, and the dialog then sits partly off screen. The dialog's max-height uses 100vh, which in Mobile Safari is taller than the visible area while the toolbars show. The textarea's fixed 440px height plus head and foot means that with the keyboard up, the Copy and Open in Claude buttons sit under the keyboard. The close X (.pip-min style) is 28x28 at 50% opacity, the Copy buttons are 38px tall, and the same 28px X is used on every .prompt-family dialog (About, Join, Name, Settings).

**Evidence.** site.css:468 `.prompt-text { font: 13.5px/1.55 }`. site.css:463 `height: 440px`. site.css:415 `max-height: calc(100vh - 48px)`. site.css:476-492 `.prompt-copy { height: 38px }`. AnalysisPage.tsx:549 `class="pip-min prompt-close"` with site.css:1142-1158 sizing it 28px. site.ts:647-649 calls showModal.

**Fix.** Use `font-size: 16px` for .prompt-text under (pointer: coarse) (or `max(16px, 13.5px)`) to stop the zoom. Add `max-height: calc(100dvh - 48px)` after the vh line. On phones, make .prompt a full-screen sheet (`width: 100vw; height: 100dvh; max-height: none; margin: 0; border-radius: 0`) with .prompt-text `flex: 1 1 0; height: auto` and the foot made `position: sticky; bottom: 0` so it rides above the keyboard (or listen to visualViewport resize and set a --kb CSS var). Make .prompt-close 44x44 at full opacity on touch, and .prompt-copy 44px tall.

**Verifier.** Confirmed: textarea at 13.5px (site.css:468), so iOS zooms on focus; 100vh max-height (415); 440px height (461); 28px X at 0.5 opacity (1142-1158). One thing to know: `position: sticky` on the foot does not keep it above the iOS keyboard, because the layout viewport does not shrink. Use the visualViewport resize route (set the dialog's max-height to visualViewport.height), or `interactive-widget=resizes-content` in the viewport meta, which Safari ignores. On phones, simplest is to make the textarea `flex: 1 1 0; height: auto`, so it gives up its height to the buttons.

### AN-MISS-1 (found by verifier): Toast, progress pill and TV pile up at the bottom

*medium · effort M · phones, duo-outer*

**Problem.** Three fixed layers share the bottom of a phone screen, and nothing coordinates them across the width. The preview toast is 343px wide at 375 (min(360px, 100vw-32px)) and about 120px tall, because its text wraps to five lines. Signed-out visitors see it every session until they close it. The resting TV (84px, z-index 50) sits on top of the toast's lower-right corner, so a tap there starts the video instead. While an analysis is live, the toast is lifted above the roughly 90px pill, and together they cover about y 431-657 on a 667px screen. If a video then plays in the corner, the 232px TV covers the right side as well. About a third of the screen is covered while the reader is trying to read the rows that are arriving. The page's bottom padding (150px with the TV, site.css:1256) ignores the toast entirely.

**Evidence.** site.css:2115 `.toast-stack { position: fixed; left: 16px; bottom: 16px; z-index: 47; width: min(360px, calc(100vw - 32px)) }`. site.css:2118 .pv-toast. SiteLayout.tsx:36-50 renders the toast until it is shut. site.ts:1806-1822 lifts the stack to the pill's height + 26px. site.css:1196-1199 and 1259 TV at z-index 50, right 12, width 84. site.css:1210 playing TV 232px. site.css:404 pill.

**Fix.** On (max-width: 640px), give the bottom edge one owner. (1) Show the preview toast as a one-line 44px bar ('Early preview. Feedback' plus X) docked at the top of the page under the nav, or full-width at the bottom with the TV hidden while it shows. (2) Lay out the toast-stack, pill and TV with one CSS variable, e.g. --dock-h, set from a single ResizeObserver, so the TV sits above the toast instead of over it. Add the same variable to .analysis padding-bottom. (3) Auto-dismiss the preview toast for the session after the first scroll on touch devices.

### AN-MISS-4 (found by verifier): Viewer ignores the safe areas and phone landscape height

*medium · effort M · phone landscape, duo-inner landscape*

**Problem.** The viewer is centred with max-height calc(100dvh - 32px) and a 56vh player cap. Phone landscape (852x393) is above the 760px breakpoint, so it gets the desktop layout: 20px margins, three columns, a 24px title, and a player capped at about 220px. Because viewport-fit=cover is not set, the notch and home-indicator areas are letterboxed, which leaves even less height. The viewer's only layout switch is a width breakpoint, so the Duo inner landscape (951x669) and phone landscape are both treated as desktop.

**Evidence.** best.css:26 (max-height dvh, overflow auto). best.css:33 `.bv-player { max-height: 56vh }`. best.css:69-75 is the only breakpoint, max-width 760. SiteLayout.tsx:14 viewport meta without viewport-fit=cover.

**Fix.** Add `@media (max-height: 520px) and (orientation: landscape)`: make the dialog full screen (`width: 100vw; height: 100dvh; max-height: none; margin: 0; border-radius: 0`). Use a two-pane grid: `grid-template-columns: minmax(0, 1fr) 280px`, with the video filling the left pane at `height: 100dvh`, and the current moment, the marks and Prev/Next in the right pane. Hide .bv-top's channel line. Once viewport-fit=cover is added site-wide, pad with env(safe-area-inset-left/right).

### AN-ROW-3: Duo inner (669px) gets the desktop two-column row layout

*low · effort M · duo-inner portrait, small tablets, 641-760 windows*

**Problem.** Stacking switches only at 640px. At the Duo inner portrait width of 669px, and on any window from 641 to about 760px, rows keep the desktop layout: a 201px side column plus 24px padding and a hairline, beside a text column of only about 300px. The page keeps the desktop padding (56px top, 40px sides), and the timeline uses the wide layout. On the Duo, opening the device (outer 466 to inner 669) flips the page from the phone layout to this cramped desktop one in the middle of reading.

**Evidence.** site.css:904-911 is the stacking rule at max-width 640. site.css:671-681 `.item-side { width: 201px; padding-left: 24px }`. site.css:614 `.item-main { padding-right: 24px }`. site.css:89-93 `.analysis { padding: 56px 40px 96px }`, with only site.css:1272-1274 narrowing it at 640. shared/timeline.ts:80 NARROW_QUERY '(max-width: 640px)'.

**Fix.** Drive row stacking off the row's own width instead of the viewport: `.items { container-type: inline-size }` and `@container (max-width: 620px) { .item { flex-wrap: wrap } ... }`, or move the 640 breakpoint to 760 to match best.css and shuffle.css. Between 641 and 900, use `.item-side { width: 168px }` with the Context strip below. Change the .analysis padding to `clamp(16px, 4vw, 40px)` sides and `clamp(24px, 5vw, 56px)` top so it scales instead of jumping at 640.

**Verifier.** The behaviour is real: stacking only at 640 (site.css:904), with a fixed 201px side column (671-681) and 40px padding (89-93). The numbers are off. At 669, content is 589, the row inner width is 557, and the text column is about 557-201-24 = 332px, not about 300. That is roughly phone width and still readable, so this is low, not medium. The jump from phone to desktop layout when the Duo opens is the main cost. Container queries or a 760 breakpoint plus clamp() padding are fine fixes. NARROW_QUERY in shared/timeline.ts:80 and timeline.css:53/224/315 must move with it.

### AN-PERF-1: Every resize re-measures every row, for a class no CSS uses

*low · effort S · all phones (iOS toolbar resize), duo screen switch*

**Problem.** markShortRows runs on every window resize. On iOS Safari that includes the toolbar collapsing and expanding while scrolling, and the Duo screen switch. It also runs on every live update and every section toggle. For each of the page's rows (45-86 on real pages) it makes a Range, reads getClientRects (forcing layout), then toggles a class (invalidating layout), so reads and writes alternate and layout is forced up to N times per event. The class it sets, .item-short, is not referenced in any stylesheet, so all of that work has no effect.

**Evidence.** site.ts:105-118 markShortRows (createRange, getClientRects, then classList.toggle in the same loop). site.ts:230-233 runs it on window resize. site.ts:209-215 on toggle. site.ts:1026 on live rowsChanged. `grep -rn item-short src/` finds it only in site.ts:113 and no CSS.

**Fix.** Delete markShortRows and its three call sites (or, if the stacked-tags idea is ever revived, batch it: read all rects first, then write, and only on width changes, using a stored lastWidth and comparing innerWidth). Likewise, fitTags (site.ts:196-205) should run only when the width actually changes.

**Verifier.** The dead code is real: `.item-short` appears only at site.ts:113, with no CSS. It runs on resize via rAF (230-233), on every toggle (209-215) and on live updates (1026). But the cost is overstated. It is rAF-debounced; after the first read, layout is clean, so each getClientRects is cheap; and adding a class that no selector uses barely invalidates style in WebKit or Blink. Low, not medium. Delete it. fitTags (196-205) reads offsetTop per chip on every resize, including iOS toolbar resizes; gate it on a change in innerWidth.

### AN-TL-1: Live re-wiring piles up timeline listeners and timers

*low · effort S · all, felt most on phones*

**Problem.** While an analysis is being made, live.ts replaces the chips each time a count changes and the timeline each time a ring is added, then calls enhanceTimeline again on the new or cloned strip. Each call adds a document-level pointerdown listener, a matchMedia change listener, a ResizeObserver, and a breathe() setTimeout loop that re-arms itself every 350-1250ms forever. None is removed when the old strip is detached. A 60-insight run leaves about 60 live timer loops and 60 document listeners for the rest of the visit, which is constant wake-ups on a phone's CPU and battery.

**Evidence.** timeline.ts:131-133 document.addEventListener('pointerdown') is never removed. timeline.ts:261-280 breathe() re-schedules itself unconditionally. timeline.ts:237-243 creates a ResizeObserver per call. timeline.ts:288 adds an mq listener. live.ts:52-68 rewire() clones the strip and calls enhanceTimeline. live.ts:187 runs it on every chips or timeline swap.

**Fix.** Have enhanceTimeline return a dispose() built on one AbortController: pass `{ signal }` to every addEventListener, disconnect the ResizeObserver, and have breathe() stop when `!root.isConnected \|\| signal.aborted`. Keep a WeakMap from root to dispose in live.ts and call it before swapping. At minimum, add `if (!root.isConnected) return;` at the top of breathe and of the document pointerdown handler.

**Verifier.** Confirmed: each enhanceTimeline call adds a document pointerdown listener (timeline.ts:131), a ResizeObserver (237-242), an mq listener (288) and an endless breathe loop (261-280), and none of them is removed. live.ts rewire (52-68) calls it on every chips or timeline swap (live.ts:187). Detached loops keep running because atRest() stays true for a detached root. The `isConnected` guard is the minimal fix.

### AN-TL-2: Two-tap ring navigation on touch is unexplained; '+N' targets tiny

*low · effort S · phones, duo, all-touch*

**Problem.** On touch, the first tap on a ring only shows its caption (13px, clamped to two lines). A second tap on the same ring, or a tap on the caption, jumps to the entry. Nothing tells a phone user this: the strip's label is an 11px uppercase line saying how many insights there are. Folded nests become 24x16px '+N' targets (9px text), and each tap steps through only one folded item. At the Duo inner width the wide layout is refit to about 587px, so busy videos fold more.

**Evidence.** timeline.ts:87-99 (touch: first tap arms, second follows). timeline.ts:109-112 preventDefault unless armed. timeline.ts:116-123 '+N' steps through mates. timeline.css:308-321 folded ring 24x16. timeline.css:292-306 .rp-more at 9px. timeline.css:29-36 .rp-title 11px. Timeline.tsx:90-98 label text.

**Fix.** Under (hover: none), add a one-line hint under the strip ('Tap a ring to see it, tap again to open'), and hide it after the first successful open (localStorage, wrapped in try/catch). Make the revealed caption a visible 36px pill ('Open ›') so the second tap has an obvious target. Grow the folded '+N' hit area to 36x28 with a transparent ::before, and on touch let a tap on '+N' open a small list of its folded items instead of cycling one at a time.

**Verifier.** Confirmed: tap-to-arm (timeline.ts:87-99, 109-112), +N cycling (116-123), 24x16 folded targets (timeline.css:315-322) and a 9px +N (292-306). Touch pick reach is already 26px (timeline.ts:95), which helps. Fix is fine.

### AN-PILL-1: Progress pill takes the bottom-left of the phone for minutes

*low · effort S · phones, duo-outer*

**Problem.** While an analysis is being made (a minute or two), the progress pill is fixed at the bottom left. At 375 it is up to 255px wide and about 90px tall (an opening sentence, then the status line), over the left half of whatever row is being read, including its Mention box. Its 'i' button is 26x26. If the reader starts a video meanwhile, the 232px playing TV overlaps it from the right (z-index 49 over 48).

**Evidence.** site.css:358-370 `.pill { position: fixed; left: 20px; bottom: 16px; width: 344px }`. site.css:403-408 phone rule `max-width: calc(100vw - 120px)`. site.css:392-402 the lede. site.css:396 `.pill-info { width: 26px; height: 26px }`. AnalysisPage.tsx:465-499 markup. site.css:1210 tv-on z-index 49.

**Fix.** On phones, collapse the pill to the single status line (hide .pill-lede until 'i' is tapped). Make it a full-width 44px bar docked at the bottom (`left: 12px; right: 12px; max-width: none`) that the mini-player from AN-PIP-1 stacks above. Give .pill-info a 44px hit area. Add the pill's height to .analysis padding-bottom while it is live.

**Verifier.** Confirmed (site.css:358-408). It is worse than described in combination: while the pill is live, site.ts:1806-1822 lifts the preview toast to sit above it. On a phone, the pill, toast and TV together cover the bottom 35% or so of the screen (see AN-MISS-1).

### AN-BEST-4: Viewer nav and per-moment marks cramped on a 375 phone

*low · effort S · phones (375-402)*

**Problem.** The nav row is '← Previous Moment', 'Moment 1 of 3' and 'Next Moment →' in one non-wrapping flex row. At 375 its contents need about 380px but get about 315px, so the button labels wrap to two lines inside 44px-tall buttons. Each moment's pin and heart are 38x30px buttons absolutely positioned over the foot of a card that is itself one big button. A slightly low tap on the card hits a mark, and a slightly high tap on a mark switches moments.

**Evidence.** best.css:63-68 `.bv-nav { display: flex; justify-content: space-between }` with `.bv-prev, .bv-next { padding: 0 18px; font-size: 14px }`. best.css:74 only drops the padding to 12px. best.css:44-50 `.bv-marks { position: absolute; left: 16px; bottom: 14px }` and `.bv-marks .mark { width: 38px; height: 30px }`. BestMoments.tsx:153-161.

**Fix.** Under 480px, show just '← Prev' and 'Next →' (wrap 'Moment' in a span hidden on phones) and turn .bv-where into dots. Move .bv-marks out of the absolute overlay into a normal 44px row under the card's text (`position: static; margin-top: 8px`), and make `.bv-marks .mark` 44x44.

**Verifier.** Confirmed: the nav contents need about 400px against about 315px, and the buttons can shrink, so the labels wrap inside the 44px height (best.css:61-62, 74). The marks are 38x30 (best.css:44-47) inside the card's 58px bottom padding (50). The marks are siblings of the .bv-col button, not inside it, so a tap on a mark does not also switch moments. The risk is only a near miss.

### AN-PIP-3: Player loads on any section open, costing phone data

*low · effort S · all-touch, cellular phones*

**Problem.** Opening any section (or touching the TV) loads YouTube's full embed into a hidden frame ahead of time, even if the reader never plays anything. On a phone that is several hundred KB to over 1MB of player scripts and a video preload per page view, just for opening Tools. The fallback for refused sound ('Sound is off. Turn it on') sends unMute by postMessage from a press on the parent page. Whether iOS Safari accepts that for a cross-origin player is unverified; if it does not, the note does nothing and the only way to get sound is YouTube's own unmute button inside the frame.

**Evidence.** site.ts:286-291 warm() boots the iframe hidden. site.ts:586-594 warms on any .block-fold toggle open and on TV pointerenter/focus. site.ts:379-384 quietNote click sends tell('unMute') by postMessage. AnalysisPage.tsx:641-647 iframe data-src.

**Fix.** On (pointer: coarse), or when navigator.connection?.saveData is set, skip warm() on section toggles. Add `<link rel=preconnect href=https://www.youtube-nocookie.com>` and `https://i.ytimg.com` instead, and warm only on the first touchstart of a .chip-time or .tv. Test the quietNote path on an iPhone and the Duo simulator. If it fails there, change its text on iOS to 'Tap the video's speaker to turn the sound on' and lift .pip-frame pointer-events while it shows.

**Verifier.** Confirmed (site.ts:286-291, 586-594). One more thing to check: the Best box is `<details open>` (BestMoments.tsx:32). Browsers fire a `toggle` event for details that are open when parsed, so if that event arrives after site.js attaches its capture listener, warm() runs on page load for every page with Best Moments, not only when a section is opened. Verify with a log, and if so exclude `#best .block-fold` from the warm trigger on coarse pointers.

### AN-DLG-1: Page behind dialogs scrolls on touch; long scrolls bleed through

*low · effort S · all-touch*

**Problem.** None of the page's modal dialogs (Best viewer, AI prompt, Join, Name) locks the page behind it. On iOS, a scroll that reaches the end of a scrolling dialog (the Best viewer is overflow:auto, the prompt textarea scrolls) carries on into the page underneath, and dragging on the backdrop scrolls the page. When the dialog closes, the reader is somewhere else in the page.

**Evidence.** best.css:26 `.best-view { overflow: auto }` without overscroll-behavior. site.css:413-422 .prompt. The only overscroll-behavior in the CSS is site.css:2069 (.rp-note-body). There is no `html:has(dialog[open])` or body overflow rule anywhere (grep).

**Fix.** Add `html:has(dialog[open]), html:has(.pip.pip-open) { overflow: hidden; }` and `overscroll-behavior: contain` on .best-view, .prompt-text and .about-body.

**Verifier.** Confirmed: no `html:has(dialog[open])` rule and no overscroll-behavior on .best-view or .prompt. Fix as proposed. On iOS Safari older than 16, `overflow: hidden` on html does not fully stop touch scrolling, so overscroll-behavior: contain on the scroll containers matters more.

### AN-MISS-2 (found by verifier): Best card's play chip opens the player with no title

*low · effort S · all, most noticeable on phones*

**Problem.** Pressing a Best Moment card's '▶ 4:36' chip goes through the same handler as a row's Mention box. That handler fills the band over the large player from `from.closest('.item')`. A Best card is `.best-one`, not `.item`, so the band's name and description are blank, the site link is hidden, and only the 'Mentioned in N' chip and the X show. On a phone, the big player then has nothing saying what is playing or why.

**Evidence.** BestMoments.tsx:65-72 makes .best-at a `.chip-time` with data-t. site.ts:596-603 sends every `.chip-time[data-t]` to playFrom. site.ts:517-520 `const row = from.closest('.item'); barName.textContent = row?.querySelector('.item-title, .models-name')?.textContent ?? ''`.

**Fix.** In playFrom, fall back to the Best card: `const row = from.closest('.item, .best-one')`, and read `.best-title` / `.best-why` when the row is a .best-one. Better still, look up the row by `data-item` (`document.getElementById(itemAnchor(id))`), so the band shows the insight's own name, description and site link.

### AN-MISS-3 (found by verifier): Frontier-model time chips are ~26px; no phone sizing

*low · effort S · phones, duo-outer, all-touch*

**Problem.** In a section's Frontier models view, each model row's only action is the `.models-at` time chip. It is 13px text with 5px/4px padding, about 26px tall. The phone rule only changes the grid columns. Rows are 11px/10px padded with a hairline between them, so on a phone the chips form a column of small targets close together.

**Evidence.** site.css:1826 `.models-at { padding: 5px 10px 4px; font-size: 13px }`. site.css:1820 `.models-row { padding: 11px 16px 10px }`. site.css:1829-1830 is the only phone rule. AnalysisPage.tsx:435-439.

**Fix.** Under (pointer: coarse): `.models-at { min-height: 40px; padding: 0 12px }`, with a transparent ::before extending the hit area to 44px. Alternatively, make the whole .models-row a tap target, with a stretched link from .models-at.

## Home, Library, Trends and navigation

The biggest phone problems in the browsing pages and site chrome are these. The homepage's paste-a-link field is 15px in its resting state, so iOS zooms the page when it is tapped, and the field sits about two screens down on a phone. The navbar's corner controls are 39px, and below 481px the "?" and account buttons overlap by 2px. The only navigation is a top-left hamburger that does not list Shuffle and scrolls away with the page. The menus' tap-outside-to-close relies on document click events, which iOS Safari often does not fire. The About dialog cannot scroll and is clipped on short screens such as the SE and the Duo outer. The preview toast covers about a fifth of a small screen on every page. The Library drops to one huge card per row at the Duo outer width (466), and the Duo inner portrait width (669) gets stacked phone layouts with wide empty gutters. Pages are also served without a doctype, so every browser renders them in quirks mode.

### CHROME-1: Paste-a-link field is 15px, so iOS zooms the page on focus

*high · effort S · phones, duo-outer, duo-inner, landscape*

**Problem.** At rest the homepage's link input is set to 15px. iOS Safari zooms the page on focus for any input under 16px. The page then stays zoomed while the box turns into the working status line and through the view-transition hand-off to the analysis page, so the user has to pinch back out. This is the site's main call to action.

**Evidence.** src/client/home.css:100 `.home[data-state="idle"] .hb-own .ask-input { padding-left: 18px; font-size: 15px; }`. It overrides the 16px base at home.css:157, and the 520px media block (home.css:108-117) never resets it. home.ts:203-223 keeps the page in place after submit and morphs it.

**Fix.** Set the idle `.ask-input` font-size to 16px (or `max(16px, 1em)`) at every width. If 15px is wanted on desktop, scope it to `@media (hover: hover) and (pointer: fine)`. Also add `enterkeyhint="go"` and `autocorrect="off"` to the input in HomePage.tsx:112.

**Verifier.** Confirmed. home.css:100 sets the idle input to 15px, and the 520px block (home.css:108-117) never resets it. The fix is right. home.ts:191 disables the input on submit, so the keyboard closes but the zoom stays. Also add enterkeyhint="go" (HomePage.tsx:112).

### CHROME-2: Navbar "?" and account buttons overlap below 481px; all corner targets are 39px

*medium · effort S · phones, duo-outer*

**Problem.** Each corner control is 39x39. Below 481px the account button spans 8-47px from the right edge and the help button spans 45-84px, so their hit areas overlap by 2px with no gap between them. Tapping one often triggers the other: the About dialog opens instead of sign-in, or the reverse. All three corner targets are also under 44px.

**Evidence.** src/client/site.css:1284 `.nav-corner { height: 39px; padding: 3px }`; 1345-1346 `.nav-menu { height: 39px }`, `.nav-menu-btn { height: 39px; padding: 3px }`; 1420-1421 inside `@media (max-width: 480px)`: `.nav-menu.nav-account { right: 8px; } .nav-help { right: 45px; }` (above 480: right 15 and 62, an 8px gap).

**Fix.** Below 480px, remove the "?" from the bar and add an "About Silly Goose" entry to the hamburger menu, which also frees room for the wordmark. Then give every corner control a 44x44 hit area (for example `min-width: 44px; height: 44px; display: grid; place-items: center`, keeping the 33px glyph) with at least 8px between targets. If the "?" must stay, use right: 4px for the account and right: 56px for help, and shrink `.nav-word` to 17px below 400px.

**Verifier.** The widths are right: each control is 33px of glyph plus 3px padding a side, so 39px. Below 481px help covers 45-84px from the right edge and account 8-47px, so the overlap is only 2px. "Tapping one often triggers the other" overstates it. The real problem is two 39px targets touching with no gap. Also, .nav-brand (site.css:48-56) is a full-width grid link under the corners, so a near miss goes to the homepage. Give the corners 44px hit areas with 8px between them, or move "?" into the hamburger menu below 480px.

### CHROME-3: Tap-outside-to-close on the nav menus likely fails on iOS

*medium · effort S · all-touch*

**Problem.** The hamburger menu and the account menu close on a press elsewhere through a `click` listener on `document`. iOS Safari does not send click events for taps on non-interactive elements (plain text, padding, the page background) unless the element is clickable (cursor: pointer or its own handler). On iPhone the open menu therefore stays up when the user taps the page beside it. The only other ways to close it are Escape, which phones lack, or tapping the button again.

**Evidence.** src/client/site.ts:783-785 `document.addEventListener("click", (e) => { for (const menu of navMenus) if (menu.open && ... !menu.contains(e.target)) menu.open = false; });`. The menus are <details> elements (Navbar.tsx:59, 93).

**Fix.** Listen for `pointerdown` on document (capture: true) instead of `click`, as site.ts:1112 already does for popMenu. Alternatively, while a menu is open, set `html:has(.nav-menu[open]) body { cursor: pointer }`. Confirm on a device before and after the change.

**Verifier.** The code is as described: a document click listener at site.ts:783-785. The WebKit quirk where taps on non-clickable elements do not send click to document is well known, but check it on a device. Taps on the bar itself land on the full-width .nav-brand link and go home, which is worse. A pointerdown capture listener (as popMenu uses at site.ts:1112) fixes both. Ignore pointerdowns inside the open menu, and accept that starting a scroll will also close it.

### CHROME-4: About dialog cannot scroll and is clipped on short screens; dialogs size to 100vh

*medium · effort S · phones, duo-outer, landscape*

**Problem.** `.prompt` uses `overflow: hidden` and `max-height: calc(100vh - 48px)`. The About body (five paragraphs) has no overflow-y. On an iPhone SE or the Duo outer screen (678 tall, roughly 560 visible with Safari's toolbars), the About text runs about 600-690px. The last paragraph, the feedback email that the preview toast's "Got feedback?" button leads to, gets cut off and cannot be reached. 100vh on iOS is the viewport with toolbars collapsed, so every dialog can also run under the bottom toolbar. Channels and Hidden use 70vh and 72vh caps, which have the same issue.

**Evidence.** src/client/site.css:413-423 (`.prompt { max-height: calc(100vh - 48px); overflow: hidden }`, `.prompt[open] { display:flex; flex-direction:column }`); site.css:438 `.about-body` (no overflow); Navbar.tsx:192-206 (the About copy, ending with the email); home.css:280 `max-height: min(70vh, 640px)`; share.css:128 `min(72vh, 680px)`; site.ts:1792 (Got feedback? opens About).

**Fix.** Add `max-height: calc(100dvh - 32px)` after the vh line, give `.prompt .about-body` `flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain`, and drop the per-dialog vh caps in favour of that. Below 640px, consider showing dialogs as bottom sheets: `margin: auto 0 0; width: 100%; border-radius: 14px 14px 0 0; max-height: 92dvh`.

**Verifier.** Confirmed: site.css:413-423 sets overflow hidden, max-height 100vh-48px and flex column, and .about-body (site.css:438) has no overflow. The About copy (Navbar.tsx:192-206) runs about 600px+ at 295px wide. .channels-box already scrolls its body (home.css:280). The same .about/.about-body classes are used by the Join, name and Settings dialogs, so apply the fix as `.prompt > .about-body { flex:1 1 auto; min-height:0; overflow-y:auto; overscroll-behavior:contain }` plus a 100dvh max-height.

### CHROME-5: Dialog close X is 28px at 50% opacity, the only visible close control on touch

*medium · effort S · all-touch*

**Problem.** Every site dialog closes with a 28x28 X drawn 12px wide at 0.5 opacity. On phones there is no Escape key, and tapping the backdrop is not discoverable, so this faint, small X is the way out.

**Evidence.** src/client/site.css:1142-1158 `.pip-min { width: 28px; height: 28px; opacity: 0.5 }`, 1159 `svg { width: 12px }`; used as `.prompt-close` in Navbar.tsx:186, 219, 265, 308, HomePage.tsx:154 and TrendsPage.tsx:344.

**Fix.** Add `@media (pointer: coarse) { .prompt-close { width: 44px; height: 44px; margin: -10px -12px 0 0; opacity: 0.85 } .prompt-close svg { width: 14px; height: 14px } }`.

**Verifier.** Confirmed (site.css:1142-1160). A backdrop tap does close some dialogs (for example site.ts:896-898 for Settings), but nothing shows that. The fix is fine. Keep the visible glyph small and grow only the hit area, with negative margins, so the header layout does not shift.

### CHROME-6: On a phone the link box sits about two screens down, under the goose, a long paragraph and three stacked folders

*medium · effort M · phones, duo-outer, duo-inner*

**Problem.** Below 760px the hero stacks in this order: the goose (about 120px tall), the headline, a 9-line sub paragraph at 17px, then the status card. Below 900px the three folder cards stack with 52px gaps, and the "Analyze any AI video" box only follows them. At 375px wide the box starts roughly 1,150px down, about two screens on an SE. The Duo outer screen (466x678) and the Duo inner portrait screen (669 wide, folders still one column) are similar. Phone visitors may never find it.

**Evidence.** src/web/pages/site/HomePage.tsx:28-136 (hero, then .hg-cards, then .hb-own); src/client/home.css:46-56 (`.hero-art { order: -1 }`, goose 190px, single column); home.css:104-105 (folders one column, `gap: 52px` below 900px); home.css:26 (hero-sub 17-19px); home.css:318-330 (status card stacks).

**Fix.** Below 760px, move `.hb-own` directly under the headline (CSS `order` on a flex wrapper, or render it in the hero). Shrink the goose to about 110px or set it inline beside the headline. Clamp `.hero-sub` to 3 lines with a "More" toggle, or cut its copy for phones. Turn the three folders into a compact 3-up row, or a horizontal scroll-snap strip with each folder about 70% wide, at 400-900px. Reduce the folder gap from 52 to 40px, which still clears the tabs.

**Verifier.** The order is confirmed (HomePage.tsx:28-136; home.css:46-56, 104-105). The goose is capped at 190px wide, not 120px tall. The ~1,150px estimate is plausible and may be low once the status card (home.css:318-331) is counted. Moving .hb-own up means changing the DOM or wrapping .hero and .home-boxes in one flex container. CSS order cannot reorder across the two siblings as they are nested now.

### CHROME-7: Preview toast covers about 20% of a small screen on every page for signed-out visitors

*medium · effort S · phones, duo-outer, landscape*

**Problem.** The "early research preview" toast is fixed at the bottom-left, as wide as the screen on a phone (100vw minus 32px), and about 100-120px tall at 375 wide. It stays on every page until dismissed, the dismissal cookie lasts only for the browser session, and nothing pads the page under it. It covers Library card titles and chips, Trends rows and the paste box when that box is scrolled to the bottom. On the Duo outer screen (678 tall) it takes a large share of the visible height.

**Evidence.** src/web/pages/site/SiteLayout.tsx:36-51; src/client/site.css:2115 `.toast-stack { position: fixed; left: 16px; bottom: 16px; width: min(360px, calc(100vw - 32px)) }`; 2118, 2142-2143 (two-part text); site.ts:1795 cookie set with no Max-Age.

**Fix.** Below 640px, show a one-line compact bar ("Early research preview · Feedback" plus the X) about 44px tall. Give the cookie `Max-Age=2592000` so it does not come back each session. While the toast is shown, add `main { padding-bottom: <toast height> }` via `html:not(.preview-shut) main`. Add `bottom: calc(16px + env(safe-area-inset-bottom))` now so it is ready for viewport-fit=cover.

**Verifier.** Confirmed (SiteLayout.tsx:36-51, site.css:2115-2145, site.ts:1795). It is also shown to signed-in visitors until they dismiss it, and for them the dismissal is stored on the account. The 30px close X (site.css:2145) is also under 44px. The "Got feedback?" button opens the About dialog, whose email line is clipped on short screens (CHROME-4), so fix the two together.

### CHROME-9: Library renders up to 400 videos with no search, channel filter or paging

*medium · effort M · phones, duo-outer, duo-inner*

**Problem.** The page renders every analysed video (up to 400) grouped by day, with no search, no channel or kind filter, no "jump to date" and no paging. The navbar is not sticky and has no back-to-top control. On a phone, finding a given creator's video means long scrolling, and getting back to the menu means scrolling all the way up. site.ts also moves every card into new day groups after load, a full re-layout of the whole list.

**Evidence.** src/web/server.tsx:103 `loadLibrary(400)`; src/web/pages/site/LibraryPage.tsx:49-63 (all days and cards, no controls); src/client/site.ts:903-941 (`libDays.replaceChildren(...)` of every card); site.css:40-46 `.nav { position: relative }`.

**Fix.** Add a sticky filter row under the LibrarySwitch: a 16px search input plus a horizontally scrolling chip row of channels. It can filter client-side on data attributes added to `.lib-card` (data-channel, title). Render the first 60 cards and load more on scroll, or add `content-visibility: auto; contain-intrinsic-size: auto 260px` on `.lib-day`. Add a small "Top" button once the user has scrolled far.

**Verifier.** Confirmed: server.tsx:103 calls loadLibrary(400), LibraryPage.tsx has no controls, and site.ts:903-941 regroups every card. Full re-layout is a one-time cost on load and minor. The more useful perf fix is content-visibility on .lib-day. The followed-channels list (LibraryPage.tsx:65-83) sits below all 400 cards and cannot be reached on a phone. Link to it from the top, or move it.

### CHROME-10: Navigation is a top-left hamburger that scrolls away, and Shuffle is not in it

*medium · effort M · phones, duo-outer, duo-inner*

**Problem.** The only site navigation is a dropdown under the top-left bars, the hardest spot to reach one-handed on 402-440px phones and on the Duo inner screen. The bar is not sticky, so on long pages the menu is a full scroll-up away. The menu lists Report, Library, Trends and Notebook but not Shuffle, the one-insight-at-a-time page the owner cares most about, even though SitePage includes "shuffle". Shuffle can only be found through the underlined sentence at the top of the Library. The menu rows are about 35px tall, set in 12px uppercase.

**Evidence.** src/web/pages/site/Navbar.tsx:27 (SitePage includes "shuffle"), 30-36 (MENU without Shuffle), 59-76; src/client/site.css:40-46 (nav not sticky), 1361-1375 (`.nav-drop a { padding: 11px 12px 10px; font-size: 12px }`); LibrarySwitch.tsx:8-21.

**Fix.** Add Shuffle to MENU now, as "Shuffle" or "One at a Time". On `(max-width: 760px) and (pointer: coarse)`, add a fixed bottom tab bar (Library, Shuffle, Trends, Field Notes, Me) with 56px tabs plus `env(safe-area-inset-bottom)`, and pad main by the bar's height. Shuffle has its own full-height layout, so either hide the bar there or set its height into --sf-top. Otherwise, make `.nav` `position: sticky; top: 0` and hide it while scrolling down. Raise menu rows to `min-height: 44px; font-size: 13px`.

**Verifier.** Confirmed that MENU (Navbar.tsx:30-36) has no Shuffle and that menu rows are about 35px. But LibrarySwitch.tsx:3-7 says on purpose that the Library is "one menu entry" with two views, so adding Shuffle as a separate entry reverses an owner decision. Offer it as a choice, for example "Library · One at a Time" as a sub-row. A fixed bottom tab bar is effort L, not M: it needs safe areas, per-page bottom padding and a Shuffle exception. A sticky nav that hides on scroll down is the cheaper first step.

### CHROME-11: No doctype: every page renders in quirks mode

*medium · effort S · phones, duo-outer, duo-inner, landscape*

**Problem.** The server returns `<html lang="en">` with no `<!doctype html>`, so every browser, Mobile Safari included, renders in quirks mode. Quirks mode changes how tables inherit font size (the channels and hidden tables), how inline boxes size their line height, and which element scrolls the page (body instead of html). Layout that is tuned on desktop can then behave differently on iOS. Testing any mobile fix in standards mode will also not match production until this is fixed.

**Evidence.** src/web/pages/site/SiteLayout.tsx:11 (starts at `<html>`); src/web/server.tsx:89, 100, 103 `c.html(<Page/>)` (Hono adds no doctype). `curl -s localhost:3000/ \| head -c 30` returns `<html lang="en"><head>`. Only src/web/auth/emailLink.ts:105 writes a doctype.

**Fix.** Prepend `<!doctype html>` to every site response, for example in a small helper `const page = (c, el) => c.html('<!doctype html>' + el.toString())` or Hono's jsxRenderer with `docType: true`. Then re-check the home hero, chips and tables at 375, 466 and 669.

**Verifier.** Confirmed: curl of / and /library starts at `<html lang="en">`, and the only doctype in src is emailLink.ts:105. It affects every device, not only mobile. After the fix, re-check that body/html background, line-height on inline SVG and images, and table font sizes still look right.

### CHROME-12: Trends rows are tappable only on their text, and Watch buttons are 28px tall

*medium · effort S · all-touch*

**Problem.** In the Trends lists (Tools picking up, New tools, Words to know), only the inline name link can be tapped. A short name like "Codex" is about 45x22px, though the row itself is about 48px tall. The dark "▶ 12:34" moment buttons in Ideas going around and in What the videos said are 28px tall. The range pills are about 36px, and about 33px below 521px. The video-title links in a trend's source lines are 12px text.

**Evidence.** src/web/pages/site/TrendsPage.tsx:84-89 (`<li><a>{name}</a><span class=ts-n>`); src/client/site.css:2361-2362 (`.ts-list li { padding: 13px 0 }`, link inline); site.css:216 `.tr-moment { height: 28px }`; 2338 and 2384 range pills `padding: 9px 16px` / `8px 6px; font-size: 13px`; 222 `.tr-from { font-size: 12px }` with TrendsPage.tsx:255 links.

**Fix.** Make the whole row the link: move `.ts-n` inside the <a> and give `.ts-list a { display: flex; justify-content: space-between; flex: 1; padding: 13px 0 }`, moving the padding from the li to the a. Under `(pointer: coarse)`, use `.tr-moment { height: 36px; min-width: 72px }` and `.ts-top .tr-range-opts a { min-height: 40px }`. Set `.tr-from` to 13-14px and give its links vertical padding.

**Verifier.** Confirmed (TrendsPage.tsx:84-89; site.css:2361-2364, 216, 222). The pills are .ts-top .tr-range-opts a with padding 9px 16px at 15px (site.css:2338), about 37px, and 8px 6px at 13px below 521px (site.css:2384), about 31px. The fix is fine.

### CHROME-13: On phones, "Start here" and "Comes up with" sit below the full list of mentions

*medium · effort S · phones, duo-outer, duo-inner*

**Problem.** Below 861px the two columns stack in source order. The full "What the videos said" list, which can be long, comes first, and "Start here", the single video to watch, plus "Comes up with" only appear after it. A phone user has to scroll past every mention to reach the recommended starting point. The range bar is also sticky at about 55px tall, which takes a noticeable share of the Duo outer screen's height.

**Evidence.** src/web/pages/site/TrendsPage.tsx:245-293 (section .tr-thing-said, then aside .tr-thing-side); src/client/site.css:294 (two columns), 302 (one column below 860px); site.css:184 `.tr-range { position: sticky; top: 0 }`.

**Fix.** Below 860px, set `.tr-thing-side { order: -1 }` with the cols as flex or grid, or render "Start here" right after `.tr-stats`. Show the first 5 mentions with a "Show all N" button. Below 520px, make the range bar non-sticky (`position: static`) or shrink it to about 44px with the "Showing" label hidden.

**Verifier.** Confirmed (TrendsPage.tsx:245-293; site.css:294, 302, 184). .tr-thing-cols is already a grid, so `.tr-thing-side { order: -1 }` works below 860px as is. Moving only "Start here" up is probably better than moving the whole aside.

### CHROME-16: Link error message is low-contrast light orange on paper

*medium · effort S · phones, duo-outer, duo-inner, landscape*

**Problem.** Errors under the paste box (no captions, the daily cap reached, no connection) are styled for the dark working band, but they are always shown in the idle state, where the box is transparent on the paper background. #f6a27c on #f3f0ea is about 3:1 at 14px, which is hard to read on a phone outdoors.

**Evidence.** src/client/home.css:181 `.ask-error { color: #f6a27c }`; home.css:95 (idle `.hb-own { background: transparent }`); home.ts:103-121 and 217-221 (errors shown with data-state idle).

**Fix.** Add `.home[data-state="idle"] .ask-error { color: #a9431c; font-weight: 600 }` (about 5.5:1 on paper). Keep the light orange only for the dark band.

**Verifier.** Worse than stated: #f6a27c on #f3f0ea is about 1.9:1, not 3:1. The text is close to unreadable, and it is the only explanation for a refused link, such as the daily cap or no captions. Raise to medium. The fix is right.

### CHROME-8: Library grid drops to one huge card per row on the Duo outer screen — **rejected by verifier**

*low · effort S · duo-outer, duo-inner, phones*

**Problem.** The phone rule (minmax 150px, two columns) only applies below 561px, and `.analysis` padding is 40px above 640px. At 466 wide (Duo outer) the 150px rule does apply, so this needs verifying: if the outer screen reports a width above 560 or the rule fails to apply, the grid falls back to minmax(232px) and leaves 426px for one card per row. That card's thumbnail is about 240px tall, so about 1.5 videos fit per screen. Separately, from 561 to about 600px, for example a 600 or 640 portrait window, one card fills the width while a 375px phone shows two. Card density is inconsistent across nearby widths.

**Evidence.** src/client/site.css:329 `.lib-grid { grid-template-columns: repeat(auto-fill, minmax(232px, 1fr)); gap: 28px 22px }`; 347-351 `@media (max-width: 560px) { minmax(150px, 1fr) }`; 1272-1273 `.analysis { padding: 32px 20px }` only at max-width 640px.

**Fix.** Size the grid by the container, not the viewport: `grid-template-columns: repeat(auto-fill, minmax(min(100%, clamp(150px, 30vw, 232px)), 1fr))`. Or set minmax(150px) up to 760px and minmax(200px) up to 900px, so 466 gets two columns, 669 gets three and 951 gets four. Also consider a compact list row below 480px: a 120px thumbnail on the left, title and chips on the right.

**Verifier.** The column maths does not hold. At 466 the 560px rule applies and .analysis padding is 20px (site.css:1272), so 426px of content fits 2 columns of at least 150px. From 561 to 640 the content is 521-600px, enough for 2 columns at 232px (486px needed). At 669 it is 589px, so 2 columns. At 951 it is 3 columns. One-column cards never happen at these widths. The only quirk is around 506-560px, where minmax(150px) gives 3 narrow columns that drop to 2 at 561. That is polish at most.

### CHROME-14: Duo inner portrait (669) gets stacked phone layouts with wide gutters

*low · effort M · duo-inner*

**Problem.** The 669px inner screen falls between the 640 and 760-900 breakpoints. On the homepage the three folders stay in one column (up to 900px) capped at 560px, and the hero is a single column with a 190px goose. On Trends the three five-row lists stay in one column (up to 820px). Library gets 40px side padding (above 640px). The screen is wide enough for 2-3 columns, so it shows a lot of empty space and needs extra scrolling. Unfolding the Duo resizes the viewport mid-session straight into this band.

**Evidence.** src/client/home.css:46-56 (max-width 760), 104-105 (max-width 900: `.hg-cards { grid-template-columns: minmax(0,1fr); max-width: 560px }`); src/client/site.css:2372-2376 (max-width 820: `.ts-cols { grid-template-columns: minmax(0,1fr) }`); site.css:1272-1273 (phone padding only up to 640).

**Fix.** Add a 600-900px band: `.hg-cards { grid-template-columns: repeat(3, minmax(0,1fr)); max-width: none; gap: 20px }` with a smaller `.fd-title` (18px). Use `.ts-cols { grid-template-columns: repeat(2, minmax(0,1fr)) }` with the third list spanning both columns or in a row of its own. Use `.analysis { padding-inline: 28px }`. Prefer container queries on `.home-boxes` and `.ts-cols` so a mid-session resize just re-flows.

**Verifier.** The home and Trends points are confirmed (home.css:104-105, site.css:2372-2376). The Library part is wrong: at 669 the Library shows 2 columns with 40px padding, which is fine.

### CHROME-15: Sign-in and account controls are 36-40px tall; Settings radios are 16px

*low · effort S · all-touch*

**Problem.** In the account menu the Continue with Google, Apple and email buttons and the "Email me a sign-in link" button are 40px tall, Settings and Log out are 36px, and the Settings radio rows are about 20px tall with 16px radios and 8px gaps. Each is a little under the 44px touch target, which is easy to miss on a phone. The Join dialog already uses 44px for the same buttons.

**Evidence.** src/client/site.css:1320 `.acct-with { height: 40px }`; 1325 `.acct-input { height: 40px }`; 1327 `.acct-send { height: 40px; font-size: 12px }`; 1339 `.acct-out { height: 36px }`; 1781-1782 `.set-one label {...} .set-one input { width: 16px; height: 16px }`; compare 429 `.join .acct-with { height: 44px }`.

**Fix.** Use 44px heights for `.acct-with`, `.acct-input`, `.acct-send` and `.acct-out` everywhere, matching the Join dialog. Give `.set-one label { min-height: 44px }` and set the radios to 20px.

### CHROME-17: No background scroll lock while a dialog is open

*low · effort S · all-touch*

**Problem.** The About, Join, Settings, Channels and Hidden dialogs open with showModal(), but nothing stops the page behind them from scrolling. On iOS, dragging on the backdrop, or reaching the end of a scrolling dialog body, scrolls the page underneath. Content shifts behind the backdrop, and closing the dialog leaves the user somewhere else on the page.

**Evidence.** src/client/site.ts:888, 986, 997, 1006, 1126 (showModal calls); no `html:has(dialog[open])` or `overscroll-behavior` rule in site.css, home.css or share.css (grep: overscroll appears only at site.css:2069 for the report note box).

**Fix.** Add `html:has(dialog.prompt[open]) { overflow: hidden; }` and `overscroll-behavior: contain` on scrolling dialog bodies (`.about-body` once CHROME-4 makes it scroll).

### CHROME-18: Hover styles not wrapped in (hover: hover) stay stuck on touch

*low · effort S · all-touch*

**Problem.** Several :hover rules are outside the (hover: hover) guard used elsewhere, so on iOS they stay applied after a tap until the user taps elsewhere. The hamburger and "?" stay scaled to 1.08, Library-switch and Trends links stay underlined, the "26 AI channels" button turns rust, and Visit buttons stay dark. The send arrow's hover nudge on the paste box has the same issue.

**Evidence.** src/client/site.css:1385-1386 (`.nav-menu-btn:hover, .nav-help:hover { transform: scale(1.08) }`); 2319 `.lib-say a:hover`; 2363 `.ts-list a:hover`; 2345 and 2355 `.ts .ts-spot-name a:hover`, `.ts-spot-go:hover`; 286 `.tr-visit:hover`; 430 `.join .acct-with:hover`; 2131, 2145, 2147; home.css:175 `.ask-go:hover .ask-arrow`, 277 `.hero-channels:hover`, 288 `.ch-name:hover`.

**Fix.** Wrap each of these in `@media (hover: hover) { ... }`, as the rest of the stylesheet does. Give the touch equivalents an `:active` state instead (for example `.nav-menu-btn:active { transform: scale(0.96) }`, which already exists).

### CHROME-19: Small text in cards, labels and account notes

*low · effort S · phones, duo-outer*

**Problem.** Several labels phone users need to read are 10-12px: Library chips drop to 10px below 561px, channel names under Library cards are 11px uppercase, "ANALYZED 12 MINS AGO" on the home status card is 10px, Trends source lines are 12px, the account note and Privacy link are 12px, and the Subscribe button on the report is 10px text on a target about 17px tall.

**Evidence.** src/client/site.css:350 (`.lib-counts .chip { font-size: 10px }` below 560px); 337 `.lib-chan { font-size: 11px }`; home.css:328 `.hs-when { font-size: 10px }`; site.css:222 `.tr-from { font-size: 12px }`; 1315 `.acct-note { font-size: 12px }`; 2305 `.yt-sub { font-size: 10px; padding: 4px 8px 3px }` (Subscribe.tsx:7, used at ReportPage.tsx:574).

**Fix.** Set 11px as the floor for chips and 12-13px for meta lines below 640px. Keep the Library chips at 11px and let them wrap. Make `.yt-sub` at least 28px tall, with `padding: 8px 10px` and a `::before` inset of -8px to enlarge the hit area. Raise `.acct-note` to 13px.

**Verifier.** The .yt-sub part is in the report area (site.css:2305, 2259). Everything else is confirmed.

### CHROME-20: No -webkit-text-size-adjust, so iOS may inflate text in landscape

*low · effort S · landscape, duo-inner, phones*

**Problem.** The root sets no `-webkit-text-size-adjust` (or `text-size-adjust`). iOS Safari can enlarge text when a phone turns to landscape, or when the Duo changes screens. Layouts tuned with nowrap would then break: the wordmark, the "actionable notes." highlight, the range pills and `.hs-text`.

**Evidence.** src/client/site.css:29-35 (html/body rule without it); no occurrence of `text-size-adjust` in src/client/*.css; nowrap layouts at home.css:55, 315 and site.css:195.

**Fix.** Add `html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }`.

### CHROME-21: Navbar goose flaps forever on every page; one bundle carries every page's code

*low · effort M · phones, duo-outer, duo-inner*

**Problem.** The navbar goose's wings run an endless SVG transform animation on every page, and the homepage adds the bobbing goose and the pulsing dot. WebKit does not composite transforms on SVG <g> elements, so these keep the main thread repainting and drain phone batteries, with no pause when the user is idle or the tab is in the background. site.ts also imports every page's JS and CSS (shuffle, best, report editor, notebook, profile and three font sets) on every page; the dev build is about 170KB of CSS and 100KB of JS.

**Evidence.** src/client/site.css:1398-1399 (`.goose-near/.goose-far { animation: ... infinite alternate }`), Goose used in Navbar.tsx:79; home.css:31 (hero-bob infinite), 27 (hero-dot infinite); src/client/site.ts:3-18 (all page modules and CSS imported); `curl` of /assets/site.css is 170185 bytes and /assets/site.js 100326 bytes (dev).

**Fix.** Flap the nav goose a few times on load and again on hover or tap (`animation-iteration-count: 6`), or animate the wings with an HTML/CSS layer that can be composited. Pause the hero animations when `document.hidden` is true. Check the production bundle size, then split the page modules with dynamic `import()` keyed on which page root is present, as is already done for `.home`.

**Verifier.** The imports are confirmed at site.ts:3-18, and site.css:1398-1399 has the infinite wing animation. The byte counts were not re-checked. Check the production bundle before splitting it.

### CHROME-22: Channels table bell buttons are 32px; three columns are tight at 375

*low · effort S · phones, duo-outer*

**Problem.** The "26 AI channels" dialog shows a three-column table: Channel, "VIDEOS ANALYZED" (nowrap) and Subscribe. At 375 wide the text area is about 311px, which leaves about 100px for channel names, so they wrap. The Subscribe bells are 32x32 and sit in rows about 40px apart.

**Evidence.** src/web/pages/site/HomePage.tsx:162-194; src/client/home.css:284-286 (nowrap number and sub columns), 289 `.ch-bell { width: 32px; height: 32px }`, 294 (only the padding changes below 520px).

**Fix.** Below 520px, shorten the header to "Videos", make the bell 44x44, and make the whole name cell a link with padding (`display:block; padding: 10px 0`).

### CHROME-23: Viewport meta has no viewport-fit=cover, and nothing reads safe-area insets

*low · effort S · landscape, phones, duo-inner*

**Problem.** The viewport meta is just width=device-width, initial-scale=1, and no stylesheet uses env(safe-area-inset-*). Today Safari letterboxes the page in landscape, which is acceptable. A full-bleed Shuffle, a bottom tab bar (CHROME-10) or a compact toast (CHROME-7) will need viewport-fit=cover. Once it is set, the fixed toast stack, the nav corners at 8-15px from the edges and any bottom bar would sit under the home indicator and the landscape notch unless insets are added.

**Evidence.** src/web/pages/site/SiteLayout.tsx:14 `<meta name="viewport" content="width=device-width, initial-scale=1" />`; site.css:2115 (`.toast-stack { left: 16px; bottom: 16px }`), 1345 and 1420 (nav corners at fixed px); grep: no `env(` or `safe-area` in src/client/*.css.

**Fix.** When adding viewport-fit=cover, also set `.nav { padding-inline: env(safe-area-inset-left) env(safe-area-inset-right) }` and offset the corners by `max(8px, env(safe-area-inset-left/right))`. Use `.toast-stack { bottom: calc(16px + env(safe-area-inset-bottom)); left: calc(16px + env(safe-area-inset-left)) }`, and give any bottom bar `padding-bottom: env(safe-area-inset-bottom)`.

### BROWSE-M1 (found by verifier): Whole navbar is a home link; near-misses on the corner buttons navigate away

*low · effort S · phones, duo-outer, all-touch*

**Problem.** The centred brand link is a block-level grid that fills the full width and height of the bar. The menu, "?" and account buttons are absolutely positioned on top of it. Any tap on the bar that misses a 39px corner control by a few pixels, or lands in the gaps, navigates to the homepage. On a Library or Trends page deep in a scroll that means losing your place, and it makes the hamburger and account buttons feel unreliable on phones.

**Evidence.** src/client/site.css:48-56 (`.nav-brand { display: grid; grid-template-columns: 1fr auto 1fr; height: 100% }`, no width limit); src/web/pages/site/Navbar.tsx:77-84 (the brand <a> wraps the grid); site.css:1278-1291 and 1345 (corners absolute over it).

**Fix.** Shrink the link to its content: `.nav-brand { width: max-content; margin: 0 auto; }`, or keep the grid on a wrapper div and make only the words-plus-goose the <a>. Together with 44px corner hit areas (CHROME-2), this leaves a dead zone instead of a hidden link.

### BROWSE-M2 (found by verifier): No apple-touch-icon, favicon, manifest or theme-color

*low · effort S · phones, duo-outer, duo-inner*

**Problem.** The <head> holds only the viewport, title and one stylesheet. Add to Home Screen on iPhone then uses a page screenshot as the icon, the tab shows a blank favicon, and Safari's toolbar is not tinted to the paper colour. For a site meant to be reopened often (Shuffle, Field Notes), this is the cheapest way to make it feel app-like on a phone.

**Evidence.** src/web/pages/site/SiteLayout.tsx:12-29 (only charset, viewport, script, title and the stylesheet link); `curl -s localhost:3000/ \| grep -o '<link[^>]*>'` returns only site.css; public/img holds no icon files; no theme-color or manifest anywhere in src/web.

**Fix.** Add a 180x180 apple-touch-icon PNG of the goose, a favicon (goose.svg already exists in public/img), `<meta name="theme-color" content="#f3f0ea">` and, optionally, a small manifest.webmanifest with name, icons and display: browser.

### BROWSE-M3 (found by verifier): No paste button on the link box; phones need a long-press, Paste dance

*low · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** Phone visitors get a YouTube link from the YouTube app's Share, Copy link. They then have to long-press the small box and choose Paste. There is no one-tap Paste control, and the empty box gives no hint that a link is waiting on the clipboard. Since this is the homepage's main action, one tap should be enough.

**Evidence.** src/web/pages/site/HomePage.tsx:108-127 (the form: an input and a submit button, nothing else); src/client/home.ts:203-223 (submit only reads input.value).

**Fix.** While the input is empty on `(pointer: coarse)`, show a "Paste" pill inside the box that calls `navigator.clipboard.readText()` on tap. iOS then shows its own Paste confirmation, which keeps this a user action. Fill the input, and submit if the text looks like a YouTube URL. Hide the pill when readText is missing or fails.

### BROWSE-M4 (found by verifier): Centred dialogs with text fields can put their buttons under the iOS keyboard

*low · effort M · phones, duo-outer, landscape*

**Problem.** Every .prompt dialog is centred in the layout viewport. When a field inside one gets focus, the email field in the Join box (after Continue with email), the share-name box or Settings, the keyboard covers the lower ~45% of an iPhone SE or the Duo outer screen. iOS scrolls only the focused input into view, so the Email me a link, Share as and Save buttons below it can sit under the keyboard, and the dialog body cannot scroll (CHROME-4).

**Evidence.** src/client/site.css:413-423 (`.prompt` centred, max-height 100vh, overflow hidden); src/client/site.ts:1139-1143 (the Join box moves the email form in and focuses the input); Navbar.tsx:271-298 (name form: input, then two buttons under it), 316-322 (Settings name field).

**Fix.** Below 640px, show these dialogs as bottom sheets with their body scrolling (see CHROME-4). On focusin inside a dialog, listen to `visualViewport` resize and set `dialog.style.maxHeight = visualViewport.height - 16 + 'px'`, then scroll the dialog's submit button into view. Confirm on a device.

### BROWSE-M5 (found by verifier): Followed-channels list sits under up to 400 cards

*low · effort S · phones, duo-outer, duo-inner*

**Problem.** The Library ends with "The Channels We Follow", the only place on the page to see and open the followed channels. It comes after every day group, up to 400 cards, so on a phone it means thousands of pixels of scrolling, and nothing near the top links down to it. The id="channels" anchor exists, but nothing on the page uses it.

**Evidence.** src/web/pages/site/LibraryPage.tsx:49-83 (the days, then .lib-channels id="channels"); src/web/server.tsx:103 (`loadLibrary(400)`); site.css:320-321.

**Fix.** Add a small "26 channels" link in the LibrarySwitch row, or under it, pointing at #channels, or open the existing home Channels dialog. Better, make the channel names a filter row at the top (see CHROME-9).

## Field Notes, Notebook, Profile and Share

The worst phone problem in this area is the Notebook. Its fixed-width tables leave the name column with about 1px on the Hidden tab and about 19px on the Shared tab at 375 wide, and Pinned names get cut off after roughly 12 characters. Next come the dialogs. Every .prompt box is sized with 100vh/86vh/16vh instead of dvh, nothing locks the page scroll behind it, and on-screen keyboard space is never accounted for, so the bottom of the Huh box, the notebook panel, the profile edit form and the editor's note box can end up hidden behind Safari's toolbar or the keyboard. Many touch targets on the long-read pages are 17-30px: note bubbles, moment chips, chip links, dialog close and step buttons, Unpin, Unshare. Several inputs are under 16px (Notebook search, profile comment, share start time), so iOS zooms in when they get focus. On Share, the video plays from an unmuted autoplay iframe, which iOS will not start without a second tap, and it outgrows short landscape screens. Several layouts switch to their phone form only at 640 or 760, so the Duo inner screen (669) and outer screen (466) get awkward middle layouts: a one-column profile video grid, a three-column nameplate, and Notebook column widths sized for desktop.

### NB-1: Table name column collapses to nothing on phones (Hidden, Shared) or about 12 characters (Pinned)

*high · effort M · phones, duo-outer*

**Problem.** The three Notebook tables use table-layout: fixed with fixed pixel columns. The Insight/Hidden name column only gets whatever is left over, and every cell is a single line with nowrap and an ellipsis. Below 640px Kind is 116px, Date 104px (hidden only on the Pinned table), Opens 70px, Unhide 112px and Unpin 84px. At 375 wide the panel is about 333px, so on Hidden the name column gets about 1px (332px of fixed columns) and the name cannot be seen. On Shared it gets about 43px minus 24px of padding. On Pinned it gets about 109px, which is roughly 12 characters before the ellipsis. On the Duo outer screen (466) Hidden still has only about 68px for text.

**Evidence.** src/client/site.css:1561-1570 (.note-table td nowrap/ellipsis, 40px rows); site.css:1577 (.note-table td .chip) and 1578 (.note-col-kind 136px); site.css:1582 (.note-col-d 104px); site.css:1520 (.note-col-n 70px); site.css:1666 (.note-col-unhide 112px); site.css:1759-1761 (.note-col-unmark 96/84px); site.css:1602-1604 (date hidden only for .nb-insights); site.css:1605-1611 (phone: kind 116px, 12px padding); site.css:1273 (.analysis 20px side padding); src/web/pages/site/NotebookPage.tsx:85-138 (three tables).

**Fix.** At max-width 700px (so Duo outer and all phones are covered), show each row as a card instead of a table row: `.note-table, .note-table tbody { display:block } .note-table thead { display:none } .note-table tr { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:4px 12px; padding:12px; min-height:56px } .note-table td { height:auto; padding:0; white-space:normal } .note-name { grid-column:1; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden } .note-col-kind, .note-col-d, .note-col-n { grid-column:1; display:inline } ` so the kind chip, date and open count sit on one small meta line under the name, with the Unpin/Unhide button in column 2 spanning both rows. Sorting is lost with the hidden header, so add a small <select class="nb-sort-pick"> (Newest, A-Z, Kind, Most opened) next to the search that sets the same `sorts[...]` state in notebook.ts.

**Verifier.** Confirmed. `* { box-sizing: border-box }` (site.css:27) means the widths include padding. At 375 the panel is 333px. On Hidden, Kind 116 + Since 104 (the date is hidden only on .nb-insights, site.css:1602-1604) + Unhide 112 = 332, so the fixed-layout table ends up wider than 100%. .nb-panel has overflow:hidden (site.css:1527), so the Unhide button's right edge can be clipped as well as the name squeezed to nothing. Hidden rows also put .note-aka on the same nowrap line (site.css:1665), which makes it worse. The card fix is right. If a sort select is added, it must write the same sorts[tab] object that notebook.ts:96-104 uses.

### NB-2: Search zooms the page on iOS; tabs and search are 30px targets

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** The search field is set at 14px, so iOS Safari zooms the page in when it gets focus and leaves it zoomed, and the table is then wider than the screen. The search field and the Pinned/Hidden/Shared tabs are 30px tall with 12px text, below the 44px touch minimum.

**Evidence.** src/client/site.css:1493-1510 (.nb-search height 30px, font-size 14px at line 1503); site.css:1470-1486 (.nb-tab height 30px, font-size 12px); src/web/pages/site/NotebookPage.tsx:55-67, 82.

**Fix.** Set `.nb-search { font-size:16px; height:40px }`. Under `@media (pointer: coarse)` give `.nb-tab` `height:44px; padding-top:14px`. Below 640px give the search its own full-width row (`flex:1 1 100%; margin-left:0`) so it does not sit under the description text.

**Verifier.** Confirmed: .nb-search is 14px (site.css:1503), so iOS zooms on focus. Tabs are 30px. Fix is fine; enterkeyhint="search" is a nice extra.

### DLG-1: Dialogs sized with 100vh/86vh/16vh get cut off under Safari's toolbars; no scroll lock

*medium · effort S · phones, duo-outer, landscape*

**Problem.** Every .prompt dialog caps its height with 100vh, which in iOS Safari is the tall viewport with the toolbars hidden. With the toolbars showing, a tall box (the Huh? box at 375 wide, or a long note exchange) runs past the visible bottom, and .prompt has overflow:hidden, so its last lines or its footer (Previous/Next, 'Open in analysis') sit under the toolbar. The worst cases are the Duo outer screen (678 tall) and landscape phones. The Notebook panel also hangs from margin-top: 16vh, which wastes space on short screens. None of these dialogs locks the page behind it, and apart from .rp-note-body none sets overscroll-behavior, so a swipe that reaches the end of the dialog scrolls the page underneath. best.css already uses the dvh fallback.

**Evidence.** src/client/site.css:413-421 (.prompt max-height: calc(100vh - 48px), overflow hidden); site.css:2068 (.rp-note-box max-height: min(86vh, 760px)); site.css:1618 (.note-box margin-top max(40px,16vh), max-height calc(100vh - ...)); site.css:1918 (.rp-huh-body scrolls with no overscroll-behavior); site.css:2069 (only .rp-note-body has overscroll-behavior: contain); src/client/best.css:26 (already uses 100dvh); no html:has(dialog[open]) rule anywhere in src/client/*.css.

**Fix.** After each vh rule, add a dvh line: `.prompt { max-height: calc(100dvh - 32px) }`, `.rp-note-box { max-height: min(calc(100dvh - 32px), 760px) }`, `.note-box { margin-top: max(16px, 8dvh); max-height: calc(100dvh - max(16px, 8dvh) - 16px) }`. Below 640px, let dialogs fill the screen: `.prompt { width: 100vw; max-width: none; max-height: 100dvh; border-radius: 14px 14px 0 0; margin-bottom: 0 }`. Lock scrolling with `html:has(dialog[open]) { overflow: hidden }` and add `overscroll-behavior: contain` to .rp-huh-body and .note-box .about-body.

**Verifier.** Confirmed: .prompt max-height is calc(100vh - 48px) with overflow:hidden (site.css:413-421), .note-box is capped with 100vh (site.css:1618), .rp-note-box with 86vh (2068), and no dvh, scroll lock or overscroll-behavior exists outside .rp-note-body. Adding dvh lines and overscroll-behavior: contain is the essential fix. Treat the bottom sheet below 640px as optional design work, not part of the S-effort fix. html:has(dialog[open]){overflow:hidden} works on iOS 16+, though rubber-banding at the edges can remain.

### DLG-2: Dialog close, previous/next and footer controls are 22-30px; stepping is keyboard-only besides tiny buttons

*medium · effort M · phones, duo-outer, duo-inner, all-touch*

**Problem.** Each close X is a 28x28 .pip-min, and outside the report it is drawn at 50% opacity. The Notebook panel puts Previous, Next and Close side by side at 28px each with a 2px gap, so a phone tap easily lands on the wrong one. Its footer 'Mention 1:23' chip is 22px tall and the pin is 26x22. The report note box's Previous/Next buttons are about 30px tall with 11px text. Both panels also step with the arrow keys, but there is no swipe.

**Evidence.** src/client/site.css:1142-1158 (.pip-min 28x28, opacity 0.5); site.css:1627-1629 (.note-nav gap 2px); src/web/pages/site/NotebookPage.tsx:254-271 (three 28px buttons together); site.css:1631-1636 (.note-box .chip-time height 22px); site.css:1430-1436 (.mark 26x22); site.css:2074 (.rp-note-step padding 7px 12px 6px, 11px); src/client/notebook.ts:210-213 and src/client/site.ts:1617-1621 (arrow keys only); ReportPage.tsx:431, 516; ProfilePage.tsx:258.

**Fix.** Under `@media (pointer: coarse)`: `.prompt-close, .note-nav .pip-min { width:44px; height:44px; opacity:1 }` and `.note-nav { gap:4px }`. Below 640px, take Previous/Next out of the Notebook header and put them in the footer as two half-width 44px buttons ('‹ Previous', 'Next ›'), next to the moment chip and the pin, which become `height:40px`. Make `.rp-note-step` `min-height:40px; padding:0 16px`. Add horizontal swipe on .rp-note-body and .note-box .about-body: track pointerdown/pointerup and call step(±1) when dx > 60px and \|dy\| < 40px.

**Verifier.** Mostly confirmed: .pip-min is 28x28 at opacity 0.5 (site.css:1142-1158), the Notebook's prev/next/close have a 2px gap (1627), the moment chip is 22px and .mark is 26x22. One correction: the report's two boxes already force the close X to opacity 1 (site.css:1926), so the 50% applies only to the Notebook panel and the Profile edit dialog. Swipe is a nice extra; the 44px targets and moving the arrows away from Close are the core fix.

### RP-1: Editor's-note bubbles are 17x17px

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** The numbered yellow bubble that opens an editor's note is a 17px circle with 10px text placed inline in body copy. On a phone it is hard to hit, and taps land on the surrounding words. When the noted phrase is itself a link, the bubble is the only way to open the note, because tapping the phrase follows the link. The bubbles on titles are the same size.

**Evidence.** src/client/site.css:2054 (.rp-mark-n min-width 17px, height 17px, font-size 10px); src/web/pages/site/ReportPage.tsx:96, 112 (bubble buttons); src/client/site.ts:1593 (a noted phrase inside a link does not open the note).

**Fix.** `@media (pointer: coarse) { .rp-mark-n { position:relative; min-width:22px; height:22px; font-size:12px; border-radius:11px } .rp-mark-n::after { content:''; position:absolute; inset:-11px } }` gives a 44px hit area with almost no visual change. Keep the existing `vertical-align` so the line height does not jump.

**Verifier.** Confirmed: 17px bubble with 10px text (site.css:2054). The notes are shown to every reader, not only the editor, and a noted phrase inside a link opens only through the bubble (site.ts:1593). The ::after hit-area fix is good. Keep the bubble's own vertical-align and give the pseudo-element pointer-events so it does not steal taps from the neighbouring words more than needed.

### RP-2: Moment chips, fact-chip links and Subscribe buttons are 19-22px tall

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** The report's main action, 'watch this moment', is a 61-instance .rp-moment chip about 19px tall (11px text, 3px/2px padding). The contents chips under the lede (tools, tips, hot take, notes, survey) are 22px links with 8px between rows. Each of the 25 source headings has a Subscribe button about 20px tall. On a phone these are easy to miss or hit by accident.

**Evidence.** src/client/site.css:2042-2045 (.rp-who 11px, .report .rp-moment padding 3px 7px 2px); site.css:128 (.chip-link padding 5px 9px 4px, 11px chips); site.css:1966-1968 (.rp-facts gap 8px 7px); site.css:2259 and 2305 (.yt-sub 10px text, padding 5px 8px); ReportPage.tsx:302, 342, 378, 186-221, 574.

**Fix.** Under `@media (pointer: coarse)`: `.report .rp-moment { min-height:32px; padding:6px 10px; font-size:12px; gap:6px } .rp-moment svg { width:9px; height:9px }`, `.rp-facts { gap:10px 8px } .rp-facts .chip-link { padding:9px 10px 8px }`, `.rp-source h3 .yt-sub { padding:8px 10px }`. The `.rp-who` row already uses space-between, so the bigger chip does not crowd the channel link.

**Verifier.** Confirmed: .rp-moment padding 3px 7px 2px with 11px text (site.css:2042-2043), and .yt-sub in source headings is trimmed with text-box: trim-both cap plus 5px padding (site.css:2259), so it is about 17-20px tall. 61 moment chips render in the current edition (curl). Fix is fine.

### RP-4: Toasts stack full-width over the reading column on phones

*medium · effort M · phones, duo-outer*

**Problem.** On a phone, everything in the bottom-left toast corner becomes almost full width (min(360px, 100vw - 32px)). The preview toast wraps to 3-4 lines. For the editor, each discussion sent in the last hour adds another rp-toast, kept in localStorage and redrawn on every visit, so on a 375x553 visible area two waiting toasts plus the preview cover about 230px of the article until dismissed. The heart/unshare toast is a nowrap pill that cuts most of its message off with an ellipsis at 375 ('Removed “…” from your profile.'). Its height above the other toasts is measured once, and only for elements with left < 400.

**Evidence.** src/client/site.css:2115 (.toast-stack fixed bottom-left, width min(360px, calc(100vw - 32px))); site.css:2149 (.rp-toasts); src/web/pages/site/SiteLayout.tsx:36-50 (preview toast on every page); src/client/site.ts:1396-1470 (one toast per sent discussion, kept in localStorage); src/client/profile.css:37-41 (.hz-toast pill, .hz-toast-text nowrap ellipsis); src/client/profile.ts:51-54 (lift measured once, r.left < 400).

**Fix.** Below 640px: collapse .rp-toasts into one line ('2 discussions waiting · 1 replied') that expands the list when tapped. Shrink the preview toast to a single line with the description hidden behind its 'Got feedback?' link. Anchor the stack with `left:12px; right:12px; bottom:calc(12px + env(safe-area-inset-bottom))`. Let .hz-toast wrap (`white-space:normal; border-radius:14px`) so the message is readable. Add swipe-down to dismiss, and remeasure the lift in a ResizeObserver instead of once.

**Verifier.** Scope correction: the preview toast is rendered by SiteLayout.tsx:36-50 on every page for every visitor until dismissed, so this is site-wide, not Report/Profile. The .rp-toasts stack is editor-only (it is created only when `form` exists, site.ts:1412). The preview toast's dismiss X is only 30x30 (site.css .pv-toast-shut). The ResizeObserver remeasure for .hz-toast is overkill, because that toast lives 5 seconds (profile.ts:57). Letting .hz-toast wrap is the useful part. Making the preview toast one line on phones plus a 44px dismiss is the highest-value change here.

### RP-9: Every moment opens a new browser tab and reloads a full analysis page

*medium · effort L · phones, duo-outer, duo-inner*

**Problem.** All 61 moment links, the tool/tip/radar titles and every source link use target=_blank. On a phone each tap opens a new Safari tab, loads the whole analysis page and seeks there, and getting back to the article means switching tabs. After a few taps, tabs pile up and the reading position is easy to lose. This is the core loop of the report on a phone.

**Evidence.** src/web/pages/site/ReportPage.tsx:302, 342, 378 (rp-moment target=_blank to /a/<id>#t=); ReportPage.tsx:281, 413, 581 (more target=_blank links).

**Fix.** On `(pointer: coarse)`, intercept clicks on .rp-moment and play the moment in an in-page bottom sheet: reuse the Best Three Moments viewer or Shuffle's player class (mute=1 autoplay, then unMute from the tap, as shuffle.ts:134-139 does), with an 'Open full analysis' link. Keep target=_blank for desktop. At minimum, drop target=_blank on internal /a/ links for touch devices so Back returns to the article at the same scroll position.

**Verifier.** Confirmed (ReportPage.tsx:302, 342, 378 and more; 635 target=_blank in the rendered page). The Profile page has the same pattern (see the missed findings). Simply dropping target=_blank on internal /a/ links is the S-effort first step; the in-page player is the L step.

### PF-2: Comment box is 14px, so iOS zooms in when it opens; its buttons are 32px

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** Pressing 'Add a public comment' inserts a textarea and focuses it immediately. At 14px, iOS Safari zooms the page in when it gets focus and leaves it zoomed, so the profile becomes wider than the screen. The Cancel and 'Save comment' buttons are 32px tall.

**Evidence.** src/client/profile.css:117 (.pf-writer textarea font-size 14px); profile.css:121-122 (writer buttons height 32px); src/client/profile.ts:257 (writer markup), 273 (area.focus()).

**Fix.** `.pf-writer textarea { font-size:16px }`. Under (pointer: coarse), `.pf-writer-foot button { height:40px }`. Add `enterkeyhint="done"` to the textarea, and call `writer.scrollIntoView({block:'nearest'})` after focus so Save stays above the keyboard.

**Verifier.** Confirmed: the 14px textarea (profile.css:117) is focused immediately (profile.ts:273), so iOS zooms.

### PF-3: Unshare sits 4px from 'Edit comment' at 30px tall and takes effect at once

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** Under every item, the owner's 'Edit comment' and 'Unshare' buttons are 30px tall with only 4px between them. Unshare removes the item immediately with no confirmation (by design). A slightly-off tap on a phone removes something from the public profile when the owner meant to edit the comment.

**Evidence.** src/client/profile.css:112-113 (.pf-own gap 4px; buttons height 30px); src/client/profile.ts:244-246 (unshare on click); profile.ts:297-312 (row removed at once); ProfilePage.tsx:55-68.

**Fix.** This keeps the no-Undo decision and only reduces mis-taps. Under (pointer: coarse): `.pf-own { gap:12px } .pf-own button { height:40px; padding:0 12px }`, and move Unshare away with `.pf-unshare { margin-left:auto }` (or give it a quieter outline style) so the two are never next to each other.

**Verifier.** Confirmed: 4px gap and 30px buttons (profile.css:112-113); Unshare removes at once (profile.ts:244-246, 297-312). Owner-only. Fix is fine.

### SH-1: On iOS the video needs a second tap: autoplay is unmuted

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** Pressing our play button swaps in a YouTube iframe with autoplay=1 and no mute. iOS Safari (and the X/Bluesky in-app browsers, which use WebKit) will not start sound in a new cross-origin iframe from a tap on the parent page. So the visitor sees YouTube's own poster and has to tap a second time, and some will assume it is broken. Share links are opened mostly on phones from social apps, so this is the first thing many visitors see. Shuffle already avoids this with mute=1 and then sends unMute.

**Evidence.** src/client/shareVideo.ts:14-24 (iframe src with autoplay=1, no mute); compare src/client/shuffle.ts:64-71 (mute: '1', playsinline) and shuffle.ts:134-139 (unMute / setVolume commands).

**Fix.** Load with `autoplay=1&mute=1`. In the existing message listener, once the first onStateChange/infoDelivery shows playback has started, send `{event:'command', func:'unMute'}` and `setVolume 100`. If iOS keeps it muted, show a 'Tap for sound' overlay that sends unMute from a parent-page tap. Do the same in the embed card (same module).

**Verifier.** Confirmed: the iframe src has autoplay=1 with no mute (shareVideo.ts:18). The message listener already parses infoDelivery (shareVideo.ts:43), so an unMute after playback starts drops in there. Keep the 'Tap for sound' fallback, because an unMute sent by postMessage is not a user gesture.

### SH-3: Start-time field brings up a number pad with no colon and zooms the page

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** The 'Starts at' field uses inputmode="numeric", so iOS shows a digits-only pad with no ':'. parseTime only accepts colon-separated values, so a sharer typing '436' for 4:36 gets 436 seconds (7:16), silently. The field is also 15px, so iOS zooms in when it gets focus. The ±1s nudge buttons are 32px, and they are the only other way to change the time by hand (moving a minute takes 60 taps).

**Evidence.** src/web/pages/site/SharePage.tsx:190 (inputmode="numeric"); src/client/share.ts:240-244 (parseTime splits on ':'); share.ts:284-290 (change handler); src/client/share.css:51 (.sh-start-in font-size 15px, height 32px); share.css:49 (.sh-nudge 32x32).

**Fix.** In parseTime, read a value with no colon as digits, with the last two being seconds (`/^\d{3,6}$/` → m:ss or h:mm:ss), so '436' becomes 4:36. Alternatively use `inputmode="decimal"` and accept '.' as the separator. Set `.sh-start-in { font-size:16px; height:40px }`, make the nudges 40px under (pointer: coarse), and add ±10s buttons.

**Verifier.** Real, but parseTime's comment (share.ts:239) says a bare '276' is seconds by design, so reading digits as m:ss changes the documented meaning. Safer: drop inputmode="numeric" (the standard keyboard's 123 layer has ':'), or accept '.' and ' ' as separators with inputmode="decimal", and show the parsed time back immediately. The 15px zoom and 32px nudges are confirmed (share.css:49, 51). Owner-only.

### NB-4 (found by verifier): 'Mention' chip leaves the site for youtube.com

*medium · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** The Notebook panel's moment chip links to youtube.com/watch?...&t=Ns in a new tab. On an iPhone with the YouTube app installed, the universal link opens the app, so the reader leaves Silly Goose and loses the panel. Report and Profile moments instead go to the site's own /a/<id>#t= player.

**Evidence.** src/web/pages/site/NotebookPage.tsx:286 (note-moment target=_blank); NotebookPage.tsx:174 (data-moment={momentUrl(...)}); src/web/pages/site/Timeline.tsx:28-31 (momentUrl returns https://www.youtube.com/watch?v=...&t=); src/client/notebook.ts:184-185 (href set from data-moment); compare ReportPage.tsx:136 and ProfilePage.tsx:37 (/a/<id>#t=).

**Fix.** Give the row a data-here="/a/<publicId>#t=<seconds>" and use it for .note-moment (no target=_blank on touch). Keep the YouTube URL only as a secondary 'Open on YouTube' link. Alternatively, play the moment inside the panel with the Shuffle/Best Three player.

### PF-5 (found by verifier): Every profile link opens a new tab

*medium · effort S · phones, duo-outer, duo-inner*

**Problem.** The thumbnail, title, play chip and source title of every shared video and insight use target=_blank. On a phone each tap opens a new Safari tab, and getting back to the profile means switching tabs. This is the same problem as RP-9, on the page people reach from shared links.

**Evidence.** src/web/pages/site/ProfilePage.tsx:75, 80 (video thumb and title), 94, 98, 104, 113 (insight thumb, title, play chip, from-title), all target=_blank.

**Fix.** Drop target=_blank on internal /a/ links (at least under pointer: coarse, by stripping the attribute in profile.ts on load), so Back returns to the same scroll position on the profile.

### NB-3: Unpin is a small button inside a tappable row and takes effect at once

*low · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** Tapping anywhere on a row opens its panel. The only exception is Unpin, which is about 27px tall (13px text with 4px vertical padding) in the row's last cell. A tap just past it opens the panel; a tap on it sends the unpin and the row disappears immediately. This also goes against the file's own rule that a slip can be undone on the spot: the sg:mark path keeps the row in place, but the row button splices it out.

**Evidence.** src/web/pages/site/NotebookPage.tsx:192-195 (Unpin button in the row); src/client/site.css:1667 (.nb-unhide padding 4px 10px, 13px); src/client/notebook.ts:108-123 (POST then splice + redraw at once); notebook.ts:133-136 (row tap opens the panel); notebook.ts:145-147 (comment: the row stays so a slip can be undone).

**Fix.** Under (pointer: coarse) make the action cell's button at least 40x40 (`min-height:40px; padding:0 14px`) and give it an invisible larger hit area (`position:relative` plus `::before{inset:-8px}`). After an unpin, keep the row but dimmed with the button changed to "Pin again", and only remove it on the next draw (tab change or search), the same way the sg:mark handler already works. Add `touch-action: manipulation` on rows so taps are not delayed.

**Verifier.** Real, but lower than stated. The button is at the far right of the row, a mis-tap only opens the panel (harmless), and a pin can be put back from the analysis page. Unhide (site.ts:1213-1225, then the sg:unhide splice at notebook.ts:156-160) also removes its row at once, so apply the same keep-the-row-dimmed treatment to both. Drop the `touch-action: manipulation` part: with width=device-width there is no 300ms tap delay on iOS.

### KB-1: With the keyboard up, Save/Send end up under the keyboard in a box that cannot scroll

*low · effort M · phones, duo-outer, landscape*

**Problem.** The profile 'Edit name and bio' dialog is centred and set to overflow:hidden, and its form does not scroll. On a 375x667 phone the keyboard leaves about 330px visible, while the dialog is about 420px tall, so Save and Cancel sit under the keyboard. The editor's note box has the same problem with the textarea, error line and Send. iOS does not shrink the layout viewport, so the dialog stays centred on the full height. Neither form uses enterkeyhint.

**Evidence.** src/web/pages/site/ProfilePage.tsx:251-291 (dialog + form); src/client/profile.css:132 (.pf-edit-form flex column, no overflow); src/client/site.css:413-421 (.prompt overflow hidden); src/web/pages/site/ReportPage.tsx:528-539 (note form at the bottom of the box); site.css:2166-2169 (.rp-note-say, textarea max-height 30vh, foot below).

**Fix.** Add a small shared helper in site.ts. While any dialog[open] contains the focused element, listen to `visualViewport` resize/scroll and set `--vvh: ${visualViewport.height}px` on the dialog, then use `.prompt:focus-within { max-height: calc(var(--vvh, 100dvh) - 16px); margin-top: 8px; margin-bottom: auto }`. Make `.pf-edit-form` `overflow-y:auto; min-height:0`. On focus, call `field.scrollIntoView({block:'nearest'})` and scroll the action row into view. Add `enterkeyhint="next"` on name and handle, `enterkeyhint="done"` on bio, and `enterkeyhint="send"` on the note textarea.

**Verifier.** Overstated. The profile fields are 16px .name-input, so there is no zoom. iOS pans the visual viewport within the layout viewport when the keyboard is up, so Save can be reached by dragging. Return in any of the three text inputs submits the form implicitly, because there is a submit button (ProfilePage.tsx:281). Bio is an <input>, not a textarea. The real friction is the editor-only note box, where Return adds a newline and sending needs Cmd/Ctrl+Enter (site.ts:1614-1616), so on a phone Send must be found below the textarea. The cheap fixes are enterkeyhint plus scrollIntoView of the action row on focus. The --vvh helper is optional.

### RP-3: Title notes cannot be added on an iPhone; the selection 'Add a note' button collides with iOS selection UI

*low · effort M · phones, duo-outer, duo-inner, all-touch*

**Problem.** Notes on whole titles (topics, tools, tips, the hot take) are made only from a custom contextmenu. The code comment says a touch hold opens it, but iOS Safari never fires contextmenu on a long-press, and on a linked tool or tip title the long-press opens the link preview. So the editor cannot add title notes on an iPhone. The selection-based 'Add a note' button is placed 8px under the selection, which is where iOS draws the end handle and the magnifier, and it is about 24px tall with 11px text.

**Evidence.** src/client/site.ts:1669-1673 (comment claims a hold works on touch); site.ts:1680-1716 (contextmenu only); site.ts:1762-1770 (button at box.bottom + 8); src/client/site.css:2178 (.rp-copy-note padding 6px 10px 5px, 11px).

**Fix.** For the editor on `(pointer: coarse)`, give every h2/h3[data-where] with no note a small visible '+ note' button after the title (styled like .rp-mark-n), which calls begin(where, quote). Show the selection offer as a fixed bar at the bottom of the screen: `position:fixed; left:12px; right:12px; bottom:calc(12px + env(safe-area-inset-bottom)); min-height:44px`, with the text 'Add a note on “…”'. Keep the floating button for fine pointers.

**Verifier.** Real: iOS Safari does not fire contextmenu on a long-press, so title notes cannot be made on an iPhone (Android Chrome does fire it). Lowered to low because this is an editor-only tool used by one person. Fix is fine.

### RP-5: 'Loudest topics' rows squeeze the title into about 130px on phones

*low · effort S · phones, duo-outer*

**Problem.** Below 640px the bar is hidden, but the count ('18 OF 26 FOLLOWED', 11px uppercase with tracking, about 140px) stays on the same nowrap row as the number and the title. At 375 the 17px topic title gets about 130px and wraps to 4-5 lines, with the count floating to its right.

**Evidence.** src/client/site.css:1975 (.report .rp-brief-row flex, gap 18px); site.css:1980 (.rp-brief-count flex none, 11px, 0.09em tracking); site.css:2282-2284 (phone: bar hidden, count width auto); ReportPage.tsx:231-239.

**Fix.** Below 640px: `.report .rp-brief-row { flex-wrap:wrap; row-gap:4px } .rp-brief-count { flex-basis:100%; padding-left:48px; text-align:left }` so the count sits under the title. Alternatively, show the thin bar there as a 4px line under the title instead of hiding it.

**Verifier.** Confirmed (site.css:1975-1980, 2282-2284).

### RP-6: Sources list is a wall of about 10,000px on phones, and the Editor's Review comes after it

*low · effort S · phones, duo-outer*

**Problem.** The Sources section lists every video under each channel. The 2026-11-20 edition renders 311 video rows across 25 channels. Its 'columns: 3 260px' layout drops to one column on phones, so a reader has to scroll past roughly 10,000px of links to reach the Editor's Review, which is placed after it (the '1 survey' chip jumps there, but scrolling readers never get to it).

**Evidence.** src/web/pages/site/ReportPage.tsx:555-588 (every corpus video per channel); ReportPage.tsx:613-698 (review after sources); src/client/site.css:2251 (.rp-source-cols columns 3 260px); site.css:2264 (.rp-source li rows); curl /report/2026-11-20: 25 .rp-source, 311 video links.

**Fix.** Wrap each channel in `<details class="rp-source">` whose summary is the current h3 (name, count, Subscribe). Open them by default on wide screens, either with a small script that sets `open` when matchMedia('(min-width: 900px)') matches, or by rendering them open and closing them on phones. Or show the first 3 videos per channel with a 'Show all N' toggle. Optionally move The Editor's Review above The Sources.

**Verifier.** 25 .rp-source blocks render (curl). The single column below about 620px is confirmed by columns: 3 260px. The <details> fix is fine; render it open server-side and close it on phones in JS, so non-JS readers keep the full list.

### RP-7: Sticky rail taller than the screen hides its last voices on short landscape screens

*low · effort S · landscape, duo-inner*

**Problem.** Above 900px the 'What was said' rail is sticky at top:24px. A thread with 7-8 voices makes the card taller than a 669px-high Duo inner screen in landscape (951x669), and even taller once Safari's toolbars take their space. The lower voices stay off screen until the reader reaches the end of that thread's prose.

**Evidence.** src/client/site.css:2023 (.rp-side position: sticky; top: 24px); site.css:2270-2273 (only unsticks at max-width 900px); ReportPage.tsx:292-314 (voices card; 37 claims across 5 threads in the current edition).

**Fix.** `@media (max-height: 820px) { .rp-side { position: static } }`, or keep it sticky with `max-height: calc(100dvh - 48px); overflow-y: auto; overscroll-behavior: contain`.

**Verifier.** Confirmed: sticky at top:24px above 900px (site.css:2023, 2270-2273); 951 landscape is above 900. The max-height plus overflow-y:auto option is better than unsticking.

### RP-8: Phone nameplate layout stops at 640, so the Duo inner screen (669) gets a cramped three-column plate

*low · effort S · duo-inner*

**Problem.** The nameplate is a three-column grid (name, issue, dates) on one line, and only below 640px does it move the dates to a second line. At 669 the dates text is about 360px wide but gets a 1fr column of about 238px, so it wraps to two right-aligned lines while the name and issue stay on one line. The other phone rules at the same breakpoint (brief rows, tighter padding) also miss the Duo inner screen.

**Evidence.** src/client/site.css:1887 (.rp-plate grid-template-columns: 1fr auto 1fr); site.css:1891 (.rp-dates justify-self: end); site.css:2275-2280 (phone plate only at max-width 640px).

**Fix.** Move the plate rule (and the brief-row rule from RP-5) into `@media (max-width: 760px)`. Leave the 640px block for padding and type sizes.

**Verifier.** Confirmed. The dates text 'Covers videos from Nov 6 – 19, 2026' at 13px with 0.16em tracking is about 350px, and at 669 it gets a 1fr column of about 236px (site.css:1887-1891), so it wraps.

### PF-1: Video grid goes from 3 columns straight to 1 at 760px, so the Duo screens get huge thumbnails

*low · effort S · duo-outer, duo-inner, phones*

**Problem.** Shared videos are three across above 760px and one across below it. On the Duo inner portrait screen (669) each card is a full-width 637px thumbnail, 358px tall. On the Duo outer screen (466) it is 434x244. Only about one video fits per screen, and the list takes a lot of scrolling.

**Evidence.** src/client/profile.css:76 (.pf-vgrid repeat(3, 1fr)); profile.css:153 (max-width 760px: grid-template-columns 1fr).

**Fix.** Replace the 760px rule with `.pf-vgrid { grid-template-columns: repeat(auto-fill, minmax(min(200px, 100%), 1fr)) }`. That gives 1 column at 375, 2 at 466 and 3 at 669. At 375, a horizontal row layout (120px thumbnail beside the title, like .pf-ins) would also fit more on screen.

**Verifier.** Confirmed (profile.css:76, 153), but it is a density issue, not a blocker. The auto-fill minmax fix is right.

### PF-4: Phone insight layout (96px thumbnail, video title hidden) also hits the Duo inner screen

*low · effort S · duo-inner, phones*

**Problem.** Below 760px, insight rows drop to a 96px thumbnail and hide the source video's title completely. At 669 there is plenty of room for both. On phones the hidden title means a reader cannot tell which video an insight came from without opening it.

**Evidence.** src/client/profile.css:154 (.pf-ins 96px column at max-width 760px); profile.css:156 (.pf-from-title display:none); profile.css:101-105 (.pf-from row, 26px .pf-play chip).

**Fix.** Keep `176px` down to 640px and use `120px` between 480 and 640. Instead of hiding .pf-from-title, let .pf-from wrap (`flex-wrap:wrap`) and put the title on its own clamped line (`flex-basis:100%; white-space:normal; -webkit-line-clamp:1`). Under (pointer: coarse), make .pf-play 32px tall.

**Verifier.** Confirmed (profile.css:154-156, 105).

### SH-2: Video is taller than the screen in landscape and on the Duo inner screen in landscape

*low · effort S · landscape, duo-inner*

**Problem.** The share video is always 100% wide at 16:9, up to the 960px column. On a landscape phone (852x393) it is about 452px tall, more than the visible height. On the Duo inner screen in landscape (951x669) it is about 508px tall under the 68px navbar and the sharer line, so its bottom edge and the insight title are below the fold. The analysis page's player already caps its width by viewport height.

**Evidence.** src/client/share-video.css:4 (.sh-video width 100%, aspect-ratio 16/9); src/client/share.css:3 (.sh max-width 960px); share.css:109-110 (phone full-bleed only below 640); compare src/client/site.css:1068 (width capped by (100vh - 216px) * 16/9).

**Fix.** `.sh-big { width: min(100%, calc((100dvh - var(--nav-h) - 96px) * 16 / 9)); margin-inline: auto }`. In `@media (orientation: landscape) and (max-height: 500px)`, also put the video and the insight side by side (`.sh { display:grid; grid-template-columns: 1.3fr 1fr }`) so the title is visible next to the player.

**Verifier.** Confirmed (share-video.css:4, share.css:3). Lowered to low because it affects landscape only; share links are mostly opened in portrait.

### SH-4: Embed iframe height is fixed for 640 wide, leaving a large blank gap on phone-width host pages

*low · effort M · phones, duo-outer*

**Problem.** The embed code hard-codes a height worked out for a 640px-wide card. On a phone-width host column (about 343px), max-width:100% shrinks the width, but the height stays. The video becomes 193px instead of 360px, and below 420px the description and note are hidden, so roughly 200-250px of empty transparent space appears under the card. The embed script never reports its real height. Separately, opening 'Embed' on the share page calls select() on a 13px read-only textarea, which zooms iOS in.

**Evidence.** src/web/pages/site/SharePage.tsx:30-38 (embedHeight at 640 width, fixed height attribute); src/client/embed.css:27-31 (description and note hidden below 420px); src/client/embed.ts:1-9 (no size messaging); src/client/share.ts:331 (textarea select()); src/client/share.css:74 (13px textarea).

**Fix.** In embed.ts, `new ResizeObserver(() => parent.postMessage({type:'sillygoose-embed', id, height: document.documentElement.scrollHeight}, '*')).observe(document.body)`, and offer an optional one-line script in the embed code that resizes matching iframes. Without the script, use `style="border:0;width:100%;max-width:640px;aspect-ratio:640/<h>"` so the height scales with the width. Make the embed textarea 16px, or copy without focusing it on (pointer: coarse).

**Verifier.** The blank-space claim holds (SharePage.tsx:30-38 fixes the height at 640 width; embed.css:27-31 hides the description and note below 420). The zoom claim is doubtful: the textarea is readonly (SharePage.tsx:270, 416), and iOS does not raise the keyboard or zoom for readonly fields. The aspect-ratio idea is inaccurate, because the card's text does not scale with width. Use the postMessage height approach.

### POL-1: Hover styles outside (hover: hover) stay stuck after a tap on iOS

*low · effort S · all-touch*

**Problem.** Some :hover rules are not wrapped in the site's usual (hover: hover) guard, so on iOS the hover state sticks after a tap. For example, a noted phrase stays darker after its note closes, a tapped moment chip stays highlighted, Copy link / Embed keep their pressed background, and the share intro line stays tinted.

**Evidence.** src/client/site.css:2045 (.rp-moment:hover); site.css:2053 (.rp-mark:hover); site.css:2018 (.rp-from summary:hover); site.css:2076 (.rp-note-step:not(:disabled):hover); site.css:2064 (.rp-menu button:hover); src/client/share.css:9 (.sh-intro-in:hover), 50 (.sh-nudge:hover), 61 (.sh-btn-ink:hover), 63 (.sh-btn-line:hover).

**Fix.** Wrap each of these in `@media (hover: hover) { ... }`, as the rest of the file already does. For buttons, add `:active` styles so a tap still gives instant feedback.

**Verifier.** Confirmed: unguarded :hover at site.css:2045, 2053, 2018, 2064, 2076 and share.css:9, 50, 61, 63; also site.css:2134-2135 (.name-again:hover, .name-save:hover) and 2143 (.pv-toast-feedback:hover).

### PF-6 (found by verifier): Kind filter pills, owner Copy and toast button are 26-32px targets

*low · effort S · phones, duo-outer, duo-inner, all-touch*

**Problem.** The kind filter pills under Insights are 32px tall with an 8px gap. The owner bar's Copy link button is 32px. The heart/unshare toast's action button is 30px. The .pf-play time chip is 26px (noted in PF-4). On a phone these are below the 44px minimum, and the pills sit in a wrapping row where adjacent taps are easy to miss.

**Evidence.** src/client/profile.css:85 (.pf-pill height 32px), 84 (.pf-pills gap 8px), 48 (.pf-copy height 32px), 42 (.hz-toast button height 30px).

**Fix.** Under @media (pointer: coarse): `.pf-pill { height: 40px; padding: 0 16px } .pf-pills { gap: 10px } .pf-copy { height: 40px } .hz-toast button { height: 36px }`.

### RP-10 (found by verifier): Send and Remove in the note box are 27px buttons 10px apart

*low · effort S · phones, duo-outer, all-touch*

**Problem.** In the editor's note form, Remove (11px uppercase text, 7px/6px padding) sits 10px from Send (8px/7px padding) in the footer under the textarea. Both are about 25-27px tall. With the keyboard up on a phone, this row is where a thumb lands, and Remove is next to Send.

**Evidence.** src/client/site.css:2169 (.rp-note-say-foot gap 10px); site.css:2171 (.rp-note-remove padding 7px 4px 6px, 11px); site.css:2174 (.rp-note-send padding 8px 16px 7px, 11px).

**Fix.** Under (pointer: coarse): `.rp-note-send { min-height: 40px; padding: 0 18px } .rp-note-remove { min-height: 40px; margin-right: auto }`, which pushes Remove to the far left, away from Send.

## Foundations (site.css, site.ts, layout)

The shared foundations were built for desktop and then patched at scattered breakpoints. Four things hurt phone users most. First, every dialog is overflow:hidden with a max-height based on 100vh and a body that cannot scroll, so About (and other dialogs on short screens) get cut off on 375x667 phones, on the iPhone Duo's outer screen (Safari gives pages about 382x580 there, not 466x678) and in landscape. Second, every close and arrow button in a dialog is a 28px X at half opacity, and most shared controls (marks, the action strip, chips, tabs, note bubbles) are 17-34px tall. Third, the playing mini-player grows to 232x162 on phones because a CSS rule override wins, so it covers the preview toast's dismiss X and the right-hand row boxes. Fourth, touch users get none of the [data-tip] labels, so the eye icon that hides a thing from every future analysis is an unlabelled 60x32 cell with no undo. Smaller issues: no text-size-adjust, inputs under 16px that make iOS zoom, no scroll lock behind dialogs, resize handlers that re-measure every row whenever the iOS toolbar collapses, and the home link spanning the whole navbar under the corner buttons. Safari 27.1 has the Viewport Segments and Device Posture APIs only behind feature flags, so the site should handle the Duo's screen switch as an ordinary resize and treat the segment APIs as an optional extra.

### FND-1: Dialogs clip their content with no way to scroll on short screens

*high · effort S · phones (375x667 especially), duo-outer, landscape, duo-inner landscape*

**Problem.** Every dialog uses .prompt: overflow:hidden with max-height calc(100vh - 48px). The shared body, .about-body, has no flex sizing and no overflow, so text past the height limit is cut off and cannot be reached. Only the note box, the channels box, the hidden-things box and the report boxes add their own scrolling. On iOS, 100vh is the large viewport, so the limit is larger than the visible area while the toolbars show. At 375px wide, About runs to about 750px by estimate (5 paragraphs at 15px over a 311px column, plus the header). That is past 619px on an iPhone SE, past the Duo outer screen's roughly 580-618px viewport, and past landscape heights (as low as 368px per WebKit). The bottom paragraphs, including the contact email, are lost. Settings and Join get clipped the same way once the keyboard is up or in landscape.

**Evidence.** src/client/site.css:413-423 (.prompt max-height calc(100vh - 48px), overflow:hidden, flex column); site.css:438 (.about-body padding only, no overflow); site.css:1619, home.css:280, share.css:128, site.css:1918, 2069 (the only bodies that scroll); src/web/pages/site/Navbar.tsx:178-209 (About: 5 paragraphs), 212-246 (Join), 258-296 (name box), 301-339 (Settings)

**Fix.** Make the body the scrolling part: .prompt[open] > .about-body, .prompt[open] > form.about-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }. Keep .prompt-head and .prompt-foot at flex:none. Change the height limit to max-height: calc(100vh - 32px); max-height: calc(100dvh - 32px). On (max-width: 480px), let dialogs nearly fill the screen (width: calc(100vw - 16px); max-height: calc(100dvh - 16px)) so they read like a sheet rather than a small centred card.

**Verifier.** The finding holds. The body cannot shrink because, without its own overflow, its flex min-height stays auto, and .prompt's overflow:hidden then clips it. The note box, the channels box, the hidden-things box and the report bodies only scroll because they set overflow-y. One correction to the fix: every dialog closes on a backdrop tap (site.ts:695, 897, 964, 990, 1000, 1009, 1130), and on a phone that is the easiest way out. So keep at least 12-16px of backdrop around the dialog, or add a full-width Close button in the foot, if you make dialogs nearly full-screen at 480px and below. Put the flex/min-height/overflow rule on `.prompt[open] > :not(.prompt-head):not(.prompt-foot)` rather than only on .about-body, so the AI prompt's textarea layout is not affected.

### FND-2: 100vh-based sizes use the large iOS viewport, so the bottom sits under the toolbar

*medium · effort S · phones, duo-outer, landscape, duo-inner landscape*

**Problem.** On iOS Safari, vh means the large viewport (toolbars hidden). Every vh-based height or offset is therefore too tall while the toolbars show: the note box and report note box bottoms, the video's size limit, and the dialog bodies capped at 70vh or 72vh. The Duo outer screen is reported at 580 (small) vs 618 (large) CSS px of height, so the error is about 40px on a screen that is already short. Only home.css and best.css and shuffle.css give a dvh/svh fallback.

**Evidence.** src/client/site.css:415 (.prompt), 1068 (.pip-open width from 100vh - 216px), 1618 (.note-box margin-top 16vh, max-height 100vh-...), 2068 (.rp-note-box 86vh), 2167 (.rp-note-field 30vh); home.css:280 (70vh); share.css:128 (72vh); best.css:33 (56vh, no dvh); best.css:26 and shuffle.css:10 and home.css:16 already pair vh with dvh/svh

**Fix.** Write each one twice, vh first and dvh second (for example max-height: calc(100vh - 48px); max-height: calc(100dvh - 48px)). Use svh for things that must never sit under the toolbar (the top margin of the note box), and dvh for dialog heights. Add one token on :root, --vh-full: 100vh, redefined inside @supports (height: 100dvh) as 100dvh, and use it everywhere so later code follows the same rule.

**Verifier.** The finding and fix are fine. Note that .note-box's margin-top: max(40px, 16vh) also pushes it down on a short landscape screen. Use svh there and cap it: max(16px, min(16svh, 120px)).

### FND-3: Close and arrow buttons are 28px, faint, and icon-only

*medium · effort S · all-touch*

**Problem.** The X on every dialog, the Minimize X on the large video, and the Notebook panel's previous and next arrows all reuse .pip-min. It is 28x28 with a 12px glyph at 50% opacity, pulled 4px toward the corner. That is well under 44pt, low contrast in daylight, and it sits in the corner a thumb reaches worst on a 440-951px-wide screen. In landscape on a short screen the video band (and its X) can end up near or above the top edge.

**Evidence.** src/client/site.css:1142-1160 (.pip-min 28x28, opacity .5, margin -2px -4px 0 0, svg 12px), 1627-1629 (.note-nav arrows reuse .pip-min), 1926 (report boxes set opacity 1 only there); markup: src/web/pages/site/Navbar.tsx:186, 219, 265; AnalysisPage.tsx:549; HomePage.tsx:154

**Fix.** Keep the drawing and enlarge the hit area: .pip-min { width: 44px; height: 44px; margin: -10px -12px -6px 0; } with the svg left at 12-14px. Under @media (hover: none), set opacity: .85. Give the .note-nav arrows the same 44px size with a 4px gap. Optionally put a second Close button in the foot of tall dialogs on phones, where the thumb is.

**Verifier.** 28px with a 12px glyph at 0.5 opacity is confirmed (site.css:1142-1160). Downgraded to medium because a backdrop tap closes every dialog (site.ts:695, 897, 1009 and others) and a tap on the dim minimizes the large video (site.ts:579), so touch users do have a way out. When enlarging the button to 44px, keep it in grid column 2 and reduce the negative margins so the header does not grow taller. Something like margin: -8px -10px -8px 0 works for a 26px title line.

### FND-4: The playing mini-player grows to 232x162 on phones and covers the toast's X and the row boxes

*medium · effort M · phones, duo-outer*

**Problem.** On phones the resting TV shrinks to 84px, but once a video plays, `.tv.tv-on { width: 232px }` beats the phone rule `.tv { width: 84px }` on specificity (0,2,0 vs 0,1,0). The phone pip offsets are set for the full-size set. So during playback a 232x162 block sits bottom-right: about 62% of a 375px-wide screen and about 28% of a 580px-tall Duo outer viewport. At z-index 49/50 it sits above the toast stack (z 47). At 375px the preview toast's dismiss X (about x 323-353, about 97-127px from the bottom, by estimate) is underneath it and cannot be tapped. The Mention and Site boxes in the right column of each stacked row also pass under it as the reader scrolls.

**Evidence.** src/client/site.css:1210 (.tv.tv-on width 232px), 1257-1260 (phone: .tv width 84px, .pip right 72 bottom 36, values that only fit the 232px set), 1015-1027 (.pip z 50), 2115 (.toast-stack z 47), 1190 (200px bottom padding while it plays); TV drawing is viewBox 0 0 232 162 (src/web/pages/site/AnalysisPage.tsx:668)

**Fix.** At (max-width: 480px), size the playing set for phones: .tv.tv-on { width: 150px } and scale the pip onto its screen (screen 160/232 of the set width, placed 60/232 from its right and 26/162 up from its feet), so .pip { width: 103px; right: calc(12px + 39px); bottom: calc(10px + 17px) }. Better still on phones, drop the TV frame during playback and dock a slim full-width mini-bar (thumbnail, title, expand, close; 56px plus the bottom safe area) at the bottom, and lift the toast stack above it the way site.ts already does for the pill. In either case, give the toast stack a higher z-index than the mini-player, or move toasts above it.

**Verifier.** The specificity claim is right: .tv.tv-on width 232 (1210) beats the phone .tv width 84 (1258), and the phone .pip offsets (right 72, bottom 36) are the 232px set's numbers. But the set has pointer-events:none (1210), so taps pass through it. Only the 160x90 pip (about x 143-303) and its two 26px knobs (left: 100% + 17px, so about x 320-346, near the pip's top) catch taps. The toast's X is covered on screen, but it is mostly still tappable; the knobs may sit over it. So this is mainly a visual block plus lost reading space: medium, not high. The scaled numbers in the fix are right: set 150 wide, pip about 103 wide, right about 51, bottom about 27. The knob offsets and sizes also need scaling.

### FND-5: The bottom of short screens fills up with toasts and the progress pill

*medium · effort M · phones, duo-outer, landscape*

**Problem.** Every signed-out browser session starts with the preview toast, which spans the full phone width (min(360px, 100vw - 32px)) and is about 120px tall at 375px by estimate, fixed bottom-left over the content. On an analysis page that is still being made, site.ts lifts the stack above the progress pill, so the pair takes about 200px of a 580-667px screen. On Shuffle the toast sits over the lower part of a stage sized to 100dvh. A second toast system (.hz-toast) works out its own offset from window.innerHeight when shown, so the two can overlap after a resize. Nothing reserves safe-area room.

**Evidence.** src/web/pages/site/SiteLayout.tsx:36-51 (toast on every page unless previewShut); src/client/site.css:2115-2119, 2141-2148 (stack width, toast, 30px X); src/client/site.ts:1806-1822 (lifted above the pill), 1789-1802 (session-cookie dismiss when signed out); src/client/site.css:358-370, 403-408 (fixed pill); profile.css:37 + profile.ts:51-54 (separate .hz-toast positioning); shuffle.css:10

**Fix.** On (max-width: 480px) or (max-height: 700px), shrink the preview notice to a one-line chip ('Early preview · Feedback · ×') of 44px height, or move it inline under the navbar on the first page view and remember it in localStorage as well as the cookie. Use one toast host for every toast (sg-flash, hz-toast, rp-toasts, preview) with bottom: calc(16px + env(safe-area-inset-bottom)) and a single --toast-bottom variable that the pill and the mini-player set. Make the dismiss X 44px.

**Verifier.** Confirmed (SiteLayout.tsx:36-51, site.ts:1806-1822). Small addition: the dismissal is a session cookie only when signed out (site.ts:1795), so on iOS, where Safari often restarts the session, the toast comes back often. The fix's localStorage suggestion is the right one.

### FND-6: Hide is one unlabelled tap with no undo, packed between Heart and Share

*medium · effort M · all-touch*

**Problem.** Each row's strip holds Context, Pin, Heart, Hide and Share as equal icon-only cells, 32px tall: about 60x32 each at 375px. Hide takes the thing off the reader's pages in every video from then on. For a signed-in non-admin, one tap sends it at once and the row disappears, with no confirmation and no undo. Its explanation ('Hide this tool from future analyses') lives only in a [data-tip] that touch users never see, so the eye icon reads as 'view' or 'preview'. The rendered analysis page has 38 such strips.

**Evidence.** src/web/pages/site/MarkButtons.tsx:31-60 (order pin, heart, hide, share), 65-66 (hide tip text); src/client/site.css:759-798 (.item-acts 32px, cells flex 1), 752-754 (tips only on hover:hover); src/client/site.ts:1166-1186 (sends immediately, no undo); curl of /a/q6wy2kun: 38 .item-acts, 38 .mark-hide

**Fix.** After a hide, show an Undo toast through share.ts flash() with a button (the sg:hidden event already carries item and on). Re-sending with on:false undoes it. Move Hide to the far end of the strip, or behind a '…' overflow on (hover: none), away from Share. On touch, show short word labels under the icons in the strip (raise it to 44-48px), or ask once per device: 'Hide every mention of X from now on?'.

**Verifier.** 'No undo' is overstated. A hidden row moves to the section's Hidden view tab (AnalysisPage.tsx:418, 451; site.ts showView), where it can be shown again, and live.refresh() runs after a hide (site.ts:1179). Recovery exists, but it is far from obvious on a phone, and on narrow screens that tab may be pushed off the bar (see the missed views-bar finding). It is one tap with no label on touch, as stated. An Undo toast is still the right fix. Medium, not high.

### FND-7: Touch users never see the [data-tip] labels

*medium · effort M · all-touch*

**Problem.** Labels for the chips row (what each count chip, the AI prompt chip, the channel and Subscribe chips do), the row side boxes and strip icons, and the Trends hide button show only on :hover inside (hover: hover), or on :focus-visible. A tap on iOS fires neither. Touch users get bare icons (pin, heart, eye, share, three dots) and chips whose action they must guess, and some chips open YouTube in a new tab. Shuffle's rail tips also carry keyboard letters ('Pin (P)') that mean nothing on a phone.

**Evidence.** src/client/site.css:149-178 (.chips [data-tip], hover-only at 175), 723-754 (.item-side and .tr-c-hide [data-tip], hover at 752-754), 788 (word shown only when signed out); data-tip uses in src/web/pages/site/AnalysisPage.tsx:186, 193, 207, 216, 227, 322, 328, 336, 345 and ShufflePage.tsx:182-208

**Fix.** Under @media (hover: none): (1) In the row strip, show words: .item-acts { height: auto; min-height: 44px } .item-acts .mark::after { content: attr(data-tip-short); position: static; display: block; font-size: 10px }, adding a short data-tip-short ('Pin', 'Profile', 'Hide', 'Share', 'Why'). (2) Add a small long-press handler in site.ts: pointerdown on [data-tip], 450ms timer, add .tip-shown (styled like :hover::after) for 1.5s, and stop the click that follows. (3) Strip the '(P)'-style keys from tip text on coarse pointers, or set it from JS only when a keyboard is in use.

**Verifier.** Confirmed. Every tip sits inside (hover: hover) or :focus-visible, and iOS does not focus buttons on tap. Do not use the proposed 450ms long-press: on the chips, which are <a> links, it clashes with iOS's own long-press link preview, and elsewhere with text selection. It also cancels a click the user meant. Prefer short visible words under the strip icons on (hover: none), and a one-line explanation in the chips' section, or a small '?' legend. The chip tips are full sentences (for example 'Who made the video. Opens Fireship's channel on YouTube.'), so a static legend fits better than a popover.

### FND-8: Shared controls are mostly 17-34px tall

*medium · effort M · all-touch*

**Problem.** Most tappable things in the shared stylesheet fall below a 44pt target, and several sit 2-8px from their neighbours: .mark 26x22, Notebook marks 24x24, row side boxes and strip 32px, chip links about 22px, views-tag filters 24px, Notebook tabs 30px, Trends tabs and range links 34px, menu links about 36px, Log out and Settings 36px, the toast X 30px, report note bubbles 17x17, note steps about 26px, Subscribe about 17px, models-at about 26px, tr-moment 28px, pill 'i' 26px, settings radios 16px.

**Evidence.** src/client/site.css:1429-1441 (.mark), 1590 (.note-col-marks .mark), 687 and 762 (.side-box, .item-acts 32px), 115-128 (.chip and .chip-link padding 5/4 at 11px), 1801 (.views-tag 24px), 1474 (.nb-tab 30px), 259 (.tr-tab 34px), 187 (.tr-range-opts a 34px), 1361-1375 (.nav-drop a), 1339 (.acct-out 36px), 2146 (.pv-toast-shut 30px), 2158 (.rp-toast-shut), 2054 (.rp-mark-n 17px), 2074 (.rp-note-step), 2305 (.yt-sub), 1826 (.models-at), 216 (.tr-moment 28px), 396 (.pill-info 26px), 1782 (.set-one input 16px)

**Fix.** Add one @media (pointer: coarse) block. Block-level controls (side-box, item-acts, nb-tab, tr-tab, tr-range a, acct-out, nav-drop a, rp-note-step, views-tag) get min-height: 44px, or 40px with at least 8px gaps. Inline controls whose look should stay (chip-link, rp-mark-n, yt-sub, pill-info, toast X) get position: relative plus ::before { content: ''; position: absolute; inset: -10px; }, which enlarges the hit area without changing the drawing. Settings rows get min-height: 44px labels.

**Verifier.** The sizes are confirmed (.mark 26x22 at 1430-1434, .nb-tab 30px, .views-tag 24px, .acct-out 36px, .pv-toast-shut 30px, .tr-tab 34px). One caution on the fix: a ::before with inset: -10px on chips that sit 8-12px apart (.chips gap 8px 12px, line 114) makes neighbouring hit areas overlap, and the later sibling wins the tap. Size each hit area to half the gap, or make the chips themselves 36-40px tall on coarse pointers.

### FND-9: The home link covers the whole navbar, so a near-miss of a corner button goes home

*medium · effort S · phones, duo-outer*

**Problem.** .nav-brand is a block-level grid (1fr auto 1fr) at 100% width and height, so the home link fills the bar. The 39px menu, help and account buttons are absolutely placed on top of it. A tap a few pixels off a corner button lands on the link and leaves the page, which is easy at 39px. At <=480px the help button (right:45px, 39px wide, covering 45-84px from the right) and the account button (right:8px, covering 8-47px) overlap by about 2px with no gap between them.

**Evidence.** src/client/site.css:40-56 (.nav and .nav-brand, height 100%, grid across the full width), 1279-1295 (.nav-corner 39px, .nav-help right 62px, account right 15px), 1345-1346 (.nav-menu-btn 39px), 1416-1422 (<=480: left 8, right 8, help right 45); src/web/pages/site/Navbar.tsx:59-107

**Fix.** .nav-brand { width: max-content; margin: 0 auto; } keeps the goose centred, because the grid columns stay symmetric around the logo. Raise the corner buttons to 44x44, set help to right: calc(8px + 44px + 8px) at <=480, and give the bars and account icons at least 8px from each other.

**Verifier.** Confirmed. .nav-brand is a full-width grid at height 100% (49-57), and the corners are absolutely placed over it. The max-content fix keeps the goose centred, because under a max-content size both 1fr tracks resolve to the larger side's width.

### FND-10: Inputs under 16px make iOS zoom the page on focus

*medium · effort S · all-touch (iOS)*

**Problem.** iOS Safari zooms in when a field with font-size under 16px gets focus, and leaves the page zoomed and scrolled sideways afterwards. The affected fields are the AI prompt textarea (13.5px, the main editable thing on an analysis page), the Notebook search (14px), the homepage paste box at rest (15px), the profile writer (14px), the share embed code (13px) and the admin inputs (13-15px). The account email, name fields and report note fields are 16px and fine.

**Evidence.** src/client/site.css:468 (.prompt-text 13.5px), 1503 (.nb-search 14px), 1688 (.adm-find input 14.5px), 1733 (.adm-follow select 14px), 1846-1856 (.nm-name 15px, .nm-add 13px); src/client/home.css:100 (.ask-input 15px at rest); profile.css:117 (.pf-writer textarea 14px); share.css:74 (.sh-embed textarea 13px)

**Fix.** @media (pointer: coarse) { input, textarea, select { font-size: max(16px, 1em); } }, or set each listed rule to 16px. Do not use maximum-scale=1 in the viewport meta, which blocks pinch-zoom.

**Verifier.** Confirmed for .prompt-text 13.5px (468), .nb-search 14px (1503), .ask-input 15px (home.css:100) and .pf-writer textarea 14px (profile.css:117). The share embed textarea (share.css:74) is most likely readonly, and iOS does not zoom on readonly fields, so check before counting it. The admin inputs are low priority.

### FND-12: Dialogs and the large video do not stop the page behind them from scrolling

*medium · effort S · all-touch*

**Problem.** Modal dialogs open with showModal(), but nothing locks the document. A swipe on the backdrop, or overscroll at the end of a dialog body, can carry through and scroll the page behind on iOS. That moves the place the reader will return to and, on the report, the noted phrase bringUp() just positioned. Only .rp-note-body sets overscroll-behavior: contain. The large video is not a dialog at all, just a fixed .pip with a fixed ::before dim, so a swipe anywhere on the dim scrolls the analysis page underneath. Whether iOS scrolls through a modal dialog's backdrop varies by version and is unconfirmed on a device.

**Evidence.** src/client/site.css:2069 (only overscroll-behavior), 1065-1089 (.pip-open plus fixed ::before dim); src/client/site.ts:651, 888, 961, 986, 997, 1006, 1126, 1540, 1563 (showModal calls, no lock); 1509-1518 (bringUp scrolls the page behind the note box)

**Fix.** CSS: html:has(dialog[open]), html:has(.pip.pip-open) { overflow: hidden; }. Add overscroll-behavior: contain to .about-body, .prompt-text, .rp-huh-body, .channels-box .about-body, .tr-hidden-box .about-body and .best-view. Check that bringUp's window.scrollBy still works with the root at overflow:hidden (scripted scrolling usually does), or have it set document.scrollingElement.scrollTop.

**Verifier.** Plausible as described, and unconfirmed on a device. If you put overflow:hidden on html, add scrollbar-gutter: stable so desktop does not shift sideways. iOS before 16 ignores overflow:hidden on the root. Programmatic scrolling (bringUp, scrollIntoView) still works with the root at overflow:hidden.

### FND-13: The large video is tiny on short or landscape screens, and its band can reach the top edge

*medium · effort M · landscape, duo-inner landscape, duo-outer*

**Problem.** The large view's width is min(960px, 100vw - 48px, (100vh - 216px) * 16/9), with an 88px top inset and the name/description band hung above the video. On a landscape phone (about 393 tall) the video is about 315px wide on an 852px screen. At WebKit's minimum Duo height of 368 it is about 270px wide. The band (name, countdown chip, up to 3-4 lines of description, sound note) is centred upward and can sit at or past the top edge, and 100vh uses the large viewport.

**Evidence.** src/client/site.css:1065-1070 (.pip.pip-open inset 88px, width formula), 1096-1111 (band bottom:100%, grid), 1136 (description 14px with no line cap), 1138 (sound note row)

**Fix.** Add @media (orientation: landscape) and (max-height: 500px): .pip.pip-open { inset: 8px; width: auto; height: calc(100dvh - 16px); aspect-ratio: 16/9; }, and put the band beside the video (position the band in the left gutter, or as an overlay at the top of the video that fades after 3s). On a portrait phone, cap .pip-text at 2 lines with -webkit-line-clamp and use 100dvh in the width formula.

**Verifier.** The arithmetic holds: on a landscape phone the large view is (393-216)*16/9 ≈ 315px wide. Fine as stated.

### FND-18: Scattered breakpoints give the Duo inner screen (669 wide) the desktop layout

*medium · effort L · duo-inner, duo-outer, landscape, phones*

**Problem.** Breakpoints at 420/480/520/560/600/640/760/820/860/900/1140 (plus min-width 640.02) have grown up rule by rule, and 640 is the real phone/desktop switch. Where the target widths land today: 375/382/402 get every rule; 440/466 get everything except 420; 669 (Duo inner portrait) gets none of the 480-640 rules. So 669 has 40px page gutters, rows with the 201px side column (about 354px left for text), desktop nav corners and prompt padding, the 2-line clamp on claims, and 340px pops. 951 (Duo inner landscape) gets only the 1140 rule: full desktop on a screen about 600px tall. None of the breakpoints looks at height, though the Duo outer (about 382x580) and every landscape phone are short.

**Evidence.** src/client/site.css: 640 at 403, 451, 500, 904-913, 1257, 1272-1274, 1605, 1728, 1829, 1858, 1907, 1941, 1945, 2222, 2275; 480 at 1416; 520 at 1774, 2382; 560 at 192, 306, 347; 600 at 2324; 760 at 1602, 1741, 1751, 1761; 820 at 2372; 860 at 301; 900 at 2270; 1140 at 1903; min-width 640.02 at 859; 671-681 (.item-side 201px), 89-93 (.analysis padding 40px); other files: home.css 520/640/760/900, timeline.css 520/640, best.css 760, shuffle.css 760, profile.css 600/760, embed.css 420

**Fix.** Width tiers, mobile-down: --phone (max-width: 480px), covering 375, 382 (Duo outer in Safari), 393-440 and 466, replacing 420/480/520. --fold (max-width: 760px), covering the 669 Duo inner portrait, replacing 560/600/640/760: stacked rows with 20px gutters, but .item-side as grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)) so boxes sit 3-4 across. --tablet (max-width: 960px), covering 951 Duo inner landscape and iPads, replacing 820/860/900. --wide (max-width: 1140px). Height tiers: --short (max-height: 700px), covering SE 667, Duo outer 580-618 and Duo inner landscape: nav 52px, tighter section gaps, no sticky bars. --very-short (max-height: 480px), for phone landscape down to 368: side-by-side video layouts. Input tier: --touch (hover: none), (pointer: coarse). Declare them as @custom-media at the top of site.css and turn on Vite's Lightning CSS (css.transformer: 'lightningcss', css.lightningcss.drafts.customMedia: true), or add postcss-custom-media. Move the 640.02 min-width pairs with them. For components that sit in different-width columns (analysis rows, library cards, Trends lists), use container queries: .block-body { container-type: inline-size } with @container (max-width: 600px) for .item. Then a Duo screen switch reflows from the column's own width.

**Verifier.** The mapping is right: at 669 no max-640 rule applies, so the 201px .item-side column, 40px gutters and the 2-line claim clamp (859) all apply. The 382px Duo-outer Safari width comes only from secondhand coverage (ppc.land, quoting the WebKit post), so mark it unconfirmed. Custom media needs Vite's lightningcss transformer, or postcss-custom-media, in the build config. Container queries are the better primary tool for rows.

### GLB-M1 (found by verifier): Hidden tooltips widen the page and allow sideways panning on phones

*medium · effort S · phones, duo-outer*

**Problem.** The [data-tip]::after labels are hidden with visibility:hidden and opacity:0, not display:none. Hidden pseudo-elements like that still count toward the page's scrollable width. The chips' notes are left:0, width max-content, up to 200px on phones. The strip and side-box labels are white-space:nowrap and centred with translateX(-50%). On a 375px screen, a chip near the right edge, or the Hide cell (its label is about 270px wide and centred on a cell about 254px from the left), reaches past the viewport. Nothing clips horizontal overflow: there is no overflow-x or overflow: clip on html, body, main or .analysis. So the page can likely be panned or nudged sideways by a diagonal swipe. Plausible from the code; not measured in a browser.

**Evidence.** src/client/site.css:150-172 (.chips [data-tip]::after: absolute, max-content, visibility:hidden), 178 (max-width 200px on phones); 724-745 (.item-side/.tr-c-hide ::after: nowrap, translateX(-50%), visibility:hidden); 748 (only the last child is right-aligned); src/web/pages/site/MarkButtons.tsx:66 ('Hide this tool from future analyses'); grep: no overflow-x or overflow: clip on html, body, .analysis or .block in src/client/*.css

**Fix.** Give the tips display:none at rest and display:block when shown (on hover, focus-visible, or a JS-set class), or under (hover: none) just set content: none. As a safety net, add html, body { overflow-x: clip; } (clip, not hidden, so the position: sticky .tr-range keeps working).

### GLB-M2 (found by verifier): A section's tab bar cannot wrap and overflows at phone width

*medium · effort S · phones, duo-outer*

**Problem.** The views bar is one flex row with 22px gaps. Its tabs are flex:none and white-space:nowrap: the section name and count, 'Frontier models N', the tags, and 'Hidden N' pushed right with margin-left:auto. No media query changes it. At 375px (343px inside), 'TOOLS 14' plus 'FROFRONTIER MODELS 3' plus 'HIDDEN 2' with their gaps needs about 400px. The tags squeeze to zero width (min-width:0), so the tag filters disappear entirely, and the Hidden tab, the only way to un-hide (FND-6), is pushed past the edge. This bar only renders when there are models, tags or hidden rows; the signed-out pages I fetched had none.

**Evidence.** src/client/site.css:1794 (.views-bar flex, gap 22px, no wrap), 1795-1796 (.views-tab flex:none, nowrap; .views-tab-hidden margin-left:auto), 1800 (.views-tags flex 1 1 0, min-width 0, height 24px, overflow hidden); no .views-bar rule in any @media; src/web/pages/site/AnalysisPage.tsx:394-422

**Fix.** At max-width 640px: .views-bar { flex-wrap: wrap; gap: 0 16px; } .views-tags { flex: 1 0 100%; order: 3; height: auto; overflow-x: auto; flex-wrap: nowrap; padding-bottom: 8px; scrollbar-width: none; } so tags become one swipeable row under the tabs. Shorten 'Frontier models' to 'Models' on phones. Then remove the tabIndex juggling in fitTags (site.ts:196-205), since every tag is reachable by scrolling.

### GLB-M3 (found by verifier): Dialogs with text fields do not adjust when the keyboard opens

*medium · effort S · phones, duo-outer, landscape*

**Problem.** Every dialog is a modal centred by the browser's own margin:auto in the layout viewport. Nothing listens to visualViewport, and Safari does not support interactive-widget, so the dialog does not move when the iOS keyboard opens. On an iPhone SE or the Duo outer screen, where the visible area drops to about 300-350px with the keyboard up, a centred Join or name box can put its email field, its Share as/Save buttons, or the report note's Send under the keyboard. Safari then pans the visual viewport around the fixed dialog, which feels jumpy. Plausible, not tested on a device.

**Evidence.** src/client/site.css:413-423 (.prompt, no top alignment), 2068 (.rp-note-box); src/web/pages/site/Navbar.tsx:212-246 (Join plus moved email form, site.ts:1137-1144 focuses .acct-input), 258-296 (name form with the submit at the foot), 301-339 (Settings); grep: no visualViewport anywhere in src/client

**Fix.** On (max-width: 480px), (max-height: 700px), top-align dialogs that contain inputs (.prompt:has(input, textarea) { margin-top: 12px; margin-bottom: auto; }) so the field and its button sit in the top half, clear of the keyboard. Optionally set --kb from visualViewport resize (innerHeight - visualViewport.height) and use it to cap the dialog's max-height, so the dialog body (made scrollable per FND-1) scrolls above the keyboard.

### FND-11: No text-size-adjust, so iOS enlarges text when the phone turns to landscape

*low · effort S · landscape, duo-inner landscape*

**Problem.** Without -webkit-text-size-adjust, iOS Safari inflates text after a rotation to landscape (this is why normalize.css sets it). Fixed-height rows and boxes built for exact px type (the 32px side boxes, 22px chips, 40px Notebook rows with ellipsis, the 24px line rhythm) then overflow or clip, mostly at 852-956px landscape widths and on the Duo inner screen in landscape.

**Evidence.** src/client/site.css:29-35 (html, body rule: only -webkit-font-smoothing); fixed heights at site.css:687, 1561-1570, 115-124

**Fix.** html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }. This leaves the reader's pinch-zoom and Dynamic Type settings alone.

**Verifier.** The rule is missing (site.css:29-35). With initial-scale=1 already set, current iOS inflates text after a rotation less often than the finding implies (unconfirmed on a device). It is a one-line fix, but the severity is low, not medium.

### FND-14: Resize handlers re-measure every row on each iOS toolbar collapse during scroll

*low · effort S · phones, duo-outer, duo-inner*

**Problem.** markShortRows runs on every window resize (once per frame). It builds a Range over each .item's text and reads getClientRects, so on a long analysis it measures dozens of rows. fitTags also runs on every resize, unthrottled, reading offsetTop for every tag chip. iOS Safari changes innerHeight and sends resize as its toolbars collapse and come back during an ordinary scroll, so these layout reads happen mid-scroll and cause jank. Only a width change can re-wrap the text, so height-only resizes are wasted work.

**Evidence.** src/client/site.ts:105-115 (markShortRows: createRange and getClientRects for every .item), 196-205 (fitTags offsetTop reads, resize listener without throttling), 229-233 (resize to rAF markShortRows)

**Fix.** Keep the last width: let lastW = innerWidth; on resize, if (innerWidth === lastW) return; lastW = innerWidth;, then run both. Even better, use one ResizeObserver on .analysis that fires only on inline-size changes. A Duo screen switch is a width change (382 to 669 or 951), so it still re-measures.

**Verifier.** The listeners exist (site.ts:205, 230-233). The cost is overstated, though. On a height-only resize no .item-short class changes, so the loop's classList.toggle does not invalidate layout. You get one forced layout per resize event, and iOS sends only a few per toolbar transition, not one per scroll frame. fitTags reads offsetTop and writes tabIndex, which does not dirty layout. The width-guard fix is still worth doing, but this is low severity.

### FND-15: Floating menus keep stale coordinates after a resize, rotation or Duo screen switch

*low · effort S · duo-outer, duo-inner, landscape*

**Problem.** popMenu (the 'Open in Claude' app/browser choice and the admin hide-scope menu) places a fixed menu once from getBoundingClientRect and innerWidth/innerHeight, and closes only on scroll, outside press or Escape. The editor's .rp-menu does the same, and the 'Add a note' button is placed once at page coordinates. After a rotation or a fold/unfold (382 to 669/951 wide) they float in the wrong place, possibly off-screen. popMenu also decides above or below from innerHeight rather than the visual viewport.

**Evidence.** src/client/site.ts:1072-1115 (popMenu; listeners for pointerdown, keydown and scroll only), 1680-1724 (.rp-menu closes on scroll and blur), 1762-1768 (.rp-copy-note absolute coordinates)

**Fix.** Add window.addEventListener('resize', close, { once: true }) and visualViewport?.addEventListener('resize', close) in popMenu and the rp-menu code, and clear the note offer on resize. Use visualViewport.height for the above-or-below choice.

### FND-16: Hover styles outside (hover: hover) stick after a tap

*low · effort S · all-touch*

**Problem.** Many :hover rules are not wrapped in (hover: hover). On iOS a tapped element keeps :hover until something else is tapped. The menu and help buttons stay scaled to 1.08 after the menu closes, Minimize and Site stay at full opacity, the toast X keeps its plate, and links stay underlined.

**Evidence.** src/client/site.css:1385-1386 (.nav-menu-btn:hover and .nav-help:hover scale 1.08), 1183 (.pip-knob), 1133 and 1160 (.pip-site, .pip-min), 2147 (.pv-toast-shut), 2131 (.name-again, .name-save), 2053 (.rp-mark), 2076 (.rp-note-step), 2018 (.rp-from summary), 1872 (.report a), 286 (.tr-visit), 2319 (.lib-say a), 2345, 2355, 2363 (.ts links), 1519, 1736, 1789, 1848 (admin and notebook links)

**Fix.** Move each into @media (hover: hover). Give buttons :active feedback (transform: scale(.96) or a background tint), which works on touch.

**Verifier.** The ungated rules are confirmed (for example 1385-1386, 1183, 1133, 1160, 2131, 2147). Fine.

### FND-17: No tap-highlight or touch-action settings for controls

*low · effort S · all-touch*

**Problem.** -webkit-tap-highlight-color is set only in timeline.css. Everywhere else iOS flashes a grey box over the whole tapped element: large library cards, section headers (summary.block-head), chips and the menu. Controls also lack touch-action: manipulation, so quick repeated taps (note Previous/Next, pin then unpin, Notebook arrows) can be read as a double-tap zoom (plausible, not tested on a device).

**Evidence.** src/client/timeline.css:44 (the only tap-highlight rule); src/client/site.css:331 (.lib-link block card), 942 (summary.block-head), 127-128 (chip links), 2074 (.rp-note-step); shuffle.css:64 is the only touch-action

**Fix.** a, button, summary, label, [role=button] { -webkit-tap-highlight-color: transparent; touch-action: manipulation; }, together with the :active styles from FND-16 so a tap still shows feedback.

**Verifier.** Confirmed: the only tap-highlight rule is timeline.css:44. With width=device-width, iOS already removes the tap delay, so touch-action: manipulation mainly prevents double-tap zoom on rapid taps (unconfirmed). Keep it low.

### FND-19: iPhone Duo: no safe-area handling, and viewport segments are only behind a Safari flag

*low · effort M · duo-outer, duo-inner, landscape*

**Problem.** The viewport meta is width=device-width, initial-scale=1 without viewport-fit=cover. On the Duo outer screen that is the safe choice today. Coverage of WebKit's Safari 27.1 post says pages there are kept out of a strip beside Safari's side controls, and that strip is filled with the page background. That gives a CSS viewport of about 382 wide with a small viewport height of 580 and a large one of 618, rather than the simulator's 466x678 screen. The same coverage puts all Duo viewports at 382-951 wide and 368-902 tall, and warns that viewport-fit=cover would draw under those controls. html already carries the --paper background, so the strip blends in. None of the fixed elements (toasts, pill, TV, video, menus) use env(safe-area-inset-*), so adopting cover later would put them under the controls and the home indicator. Safari 27.1 ships the Viewport Segments API (horizontal/vertical-viewport-segments media queries, env(viewport-segment-width/height/top/right/bottom/left x y)) and the Device Posture API (navigator.devicePosture, device-posture media query) only behind feature flags. Unconfirmed: whether switching between the outer and inner screens keeps the same document and fires an ordinary resize (the sources only describe PDFs switching to a two-page view in the book pose). It should be checked in Xcode 27.1's Device Hub Duo simulator.

**Evidence.** src/web/pages/site/SiteLayout.tsx:14 (viewport meta); src/client/site.css:29-31 (html background --paper), 358-370, 1015-1027, 1194-1205, 2115, 2149 (fixed elements at fixed px from edges, no env()); grep finds no safe-area or env( anywhere in src/client; Safari 27.1 release notes (developer.apple.com/documentation/safari-release-notes/safari-27_1-release-notes); ppc.land and MacRumors/9to5Mac coverage of the WebKit post (382-951 px, 580/618 outer heights, side controls)

**Fix.** Keep viewport-fit as it is for now. Write every fixed offset as max(16px, env(safe-area-inset-bottom)) and calc(16px + env(safe-area-inset-left)), which is harmless without cover, so cover can be switched on later. Design for 382 as the narrow Duo width, inside the --phone tier. Handle the screen switch as a resize: never cache sizes from load (FND-14, FND-15), and re-centre an open dialog or the large video with CSS rather than JS. As an optional extra, add @media (horizontal-viewport-segments: 2) for the book pose. On Shuffle, put the video in segment 0 and the card in segment 1 using env(viewport-segment-width 0 0) and env(viewport-segment-left 1 0). On analysis pages, the timeline and video can go left with the list on the right. Feature-test with 'segments' in visualViewport and navigator.devicePosture?.addEventListener('change', ...). Add <meta name='theme-color' content='#f3f0ea'> so Safari's bars match the paper colour.

**Verifier.** No env() or safe-area use anywhere in src/client is confirmed, and the meta (SiteLayout.tsx:14) is as described. The Safari 27.1 figures (382-951 wide, 368-902 tall, Viewport Segments and Device Posture behind flags) are confirmed only by ppc.land's report of the WebKit post, not by an Apple page I could read, so they are secondhand. Whether the screen switch fires an ordinary resize is still unconfirmed.

### FND-20: Every page loads every page's code, and the YouTube player loads before any press

*low · effort M · phones, duo-outer*

**Problem.** site.ts imports the CSS and modules for every page (timeline, share, home, shuffle, best, profile), so each page loads a 170KB site.css (about 32KB gzipped) that blocks rendering and a 100KB site.js (about 32KB gzipped). Separately, warm() puts the whole YouTube player into the hidden pip as soon as any section is opened, which on a phone over cellular downloads YouTube's player for readers who never press play. The pointerenter warm on the TV does nothing on touch.

**Evidence.** src/client/site.ts:3-18 (all CSS and modules imported), 286-291 (warm), 585-594 (warm on the first section toggle, pointerenter on the TV); public/assets/site.css 170,185 bytes, site.js 100,326 bytes (gzip 32,238 / 32,269)

**Fix.** Skip the section-open warm on (pointer: coarse) or when navigator.connection?.saveData is set. Warm on pointerdown of a Mention chip instead (the tap then plays it). Later, split page CSS and JS into per-page entries (Vite multi-input), with SiteLayout given an extra asset list per page.

**Verifier.** Warming exists so the first press can start sound within the user's gesture (site.ts:280-286), and a cold iframe on iOS also shows black longer. Skipping warm on every coarse pointer trades a worse first tap for data savings. Gate it on navigator.connection?.saveData, or on a slow effectiveType, rather than on pointer type.

### FND-21: Some flows assume a keyboard or a desktop gesture model

*low · effort S · all-touch*

**Problem.** (1) When the browser refuses sound, the 'how to get sound' note asks for a tap in the parent page and sends unMute by postMessage to the cross-origin player. WebKit may only allow unmuted playback after a gesture inside the iframe, so on iOS the note may never work (unconfirmed). (2) If the clipboard fails, the Copy button's fallback label says 'Press Ctrl or Cmd + C' on phones too. (3) The editor's note menu depends on contextmenu from a long-press, which iOS Safari does not send for ordinary text (unconfirmed), and the 'Add a note' button placed below a selection competes with iOS's own selection callout.

**Evidence.** src/client/site.ts:375-384 (quiet-note click sends unMute and playVideo), 385-428 (playAloud), 711 ('Press Ctrl or Cmd + C'), 1669-1716 (contextmenu note menu; the comment says 'or holds it, on a touch screen'), 1727-1782 (selection 'Add a note'); src/client/site.css:1138 (.pip-quiet)

**Fix.** On iOS (onPhone, already computed at site.ts:55), change the sound note to 'Tap the video, then its speaker icon', since the player's own controls work in the large view. Change the copy fallback on coarse pointers to 'Text selected: tap Copy'. For the editor, show a small 'Note' button beside each [data-where] heading on (pointer: coarse), and place the selection offer above the selection or in a fixed bottom bar.

### FND-22: The 68px nav and sticky bars eat a short screen

*low · effort S · duo-outer, landscape, phones (SE)*

**Problem.** --nav-h is 68px on every screen. On the Duo outer screen (about 580px small viewport) that is about 12% before any content. On Shuffle the Library switch sentence comes next, so roughly 125px goes before the card. The Trends range bar on a thing's page is position: sticky at top:0 (about 55px), so on short screens the nav plus the sticky bar take a large share of the height.

**Evidence.** src/client/site.css:22 (--nav-h: 68px), 40-46 (.nav height), 184 (.tr-range sticky top 0, padding 10px, 34px links), 2313-2327 (.lib-switch-at padding 40px/24px); src/web/pages/site/TrendsPage.tsx:209 (RangeBar outside .ts-top, so it stays sticky); shuffle.css:10-11 (Shuffle subtracts --sf-top)

**Fix.** @media (max-height: 700px) { :root { --nav-h: 52px } .nav-logo { height: 30px } .tr-range { position: static } .lib-switch-at { padding: 12px 16px } }. Because shuffle.ts reads --sf-top from the page's offset, check that it measures again on resize.

**Verifier.** The nav itself is not fixed or sticky (.nav position: relative, site.css:40-46), so its 68px only costs space at the top of the page, which matters mostly on Shuffle's first view. The sticky .tr-range (184) is the real continuing cost on short screens.

### GLB-M4 (found by verifier): Fixed corner layers are stacked by z-index guesswork, with no shared offset

*low · effort M · phones, duo-outer*

**Problem.** Each fixed element at the bottom picks its own z-index and corner offsets. The read-receipt toasts (.rp-toasts) are at z 40, the toast stack at 47, the progress pill at 48, the TV at 49, the video at 50, and the menus at 60. The bottom offsets are hard-coded px with no shared variable, apart from the one JS lift of the toast stack over the pill. On a 375px screen the pill (left 12px, width up to 100vw - 120px) and the 84px resting TV (right 12px) share the bottom edge. Once the TV grows to 232px while playing (FND-4), the pill and the TV overlap, with the TV on top. Nothing reacts to the TV's size the way site.ts reacts to the pill's.

**Evidence.** src/client/site.css:358-366 (.pill z 48, bottom 16), 403-404 (phone pill left 12, bottom 10, max-width 100vw-120), 1015-1027 (.pip z 50), 1194-1210 (.tv z 49, 232px when on), 2115 (.toast-stack z 47), 2149 (.rp-toasts z 40); src/client/site.ts:1806-1822 (only the pill is watched)

**Fix.** Define :root tokens --z-toast, --z-pill, --z-player and --dock-bottom (calc(16px + env(safe-area-inset-bottom))) and use them for every fixed corner element. On phones, put the pill and the playing mini-player in one bottom dock (a flex column at the bottom), so they cannot overlap, and lift the toast stack above the dock's measured height with the existing ResizeObserver pattern, watching the dock rather than the pill.
