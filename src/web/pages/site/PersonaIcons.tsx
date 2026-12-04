import type { Child, FC } from "hono/jsx";

// Each persona's icon, shown in its chip under "Who It's For", before the name
// (BestMoments.tsx). One per persona in docs/personas.md, keyed by its id, so a
// persona has the same icon on every video, including those analysed before
// the icons were drawn. Drawn as the page's other chip icons are (the robot,
// the magnifying glass, the chain link in AnalysisPage.tsx): a 24×24 line
// drawing shown at 14px (.chip-icon), outline only, in the chip's ink, round
// ends and corners, one stroke weight. Decoration only: hidden from screen
// readers, who hear the persona's name beside it.
//
// None of them repeats a picture the page already uses for something else: no
// robot (Ask My AI), wrench (Tools), play triangle, speech bubble, book, tag,
// glass or chain link.

const PERSONA_DRAWINGS: Record<string, () => Child> = {
  // A four-point sparkle: the shine of something brand new.
  "new-model-early-adopter": () => <path d="M12 2.5l2.4 7.1 7.1 2.4-7.1 2.4-2.4 7.1-2.4-7.1-7.1-2.4 7.1-2.4z" />,
  // Code brackets with a slash: someone who writes software.
  "hands-on-developer": () => <path d="M8 6.5L2.5 12 8 17.5M16 6.5l5.5 5.5-5.5 5.5M13.8 4.5l-3.6 15" />,
  // One box wired to two nodes: an agent and the tools designed around it.
  "agent-builder": () => (
    <>
      <rect x="8" y="2.5" width="8" height="6" rx="1.5" />
      <path d="M12 8.5v4M5.5 16.5v-2a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v2" />
      <circle cx="5.5" cy="19" r="2.5" />
      <circle cx="18.5" cy="19" r="2.5" />
    </>
  ),
  // Three stacked layers: the layers of a model.
  "model-maker": () => (
    <>
      <path d="M12 3l9 4.5-9 4.5-9-4.5z" />
      <path d="M3 12l9 4.5 9-4.5M3 16.5l9 4.5 9-4.5" />
    </>
  ),
  // Two people: the team they are responsible for.
  "engineering-lead": () => (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.7a3.5 3.5 0 0 1 0 6.6M18.5 14.6c1.9.9 3 2.9 3 5.4" />
    </>
  ),
  // A telescope on its stand: looking a long way ahead.
  "long-view-thinker": () => <path d="M3 13.5L18.5 6M16.8 3l3.4 6.8M9.5 12.5L6.5 21M9.5 12.5l4.5 8.5" />,
  // A price line climbing on a chart.
  "market-watcher": () => (
    <>
      <path d="M3.5 3.5v17h17" />
      <path d="M7.5 15l4-4.5 3 3 5.5-6.5" />
    </>
  ),
  // Two servers in a rack, each with its light (dots at weight 3, as the robot's eyes are).
  "self-reliant-sysadmin": () => (
    <>
      <rect x="3" y="3.5" width="18" height="7" rx="2" />
      <rect x="3" y="13.5" width="18" height="7" rx="2" />
      <path d="M7 7h.01M7 17h.01" stroke-width="3" />
    </>
  ),
  // A briefcase.
  "business-leader": () => (
    <>
      <rect x="3" y="7.5" width="18" height="12.5" rx="2" />
      <path d="M8.5 7.5V5.5a1.5 1.5 0 0 1 1.5-1.5h4a1.5 1.5 0 0 1 1.5 1.5v2M3 13.5h18" />
    </>
  ),
  // A lightning bolt: power.
  "everyday-power-user": () => <path d="M13.5 2.5L4.5 13.5H11l-1 8 9-11.5h-6.5z" />,
  // A laboratory flask, half full.
  "science-curious-onlooker": () => <path d="M9 3h6M10 3v6.5L4.7 18.6A1.6 1.6 0 0 0 6.1 21h11.8a1.6 1.6 0 0 0 1.4-2.4L14 9.5V3M7.5 15h9" />,
  // A video camera.
  "video-creator": () => (
    <>
      <rect x="2.5" y="6" width="12.5" height="12" rx="2.5" />
      <path d="M15 10.5l6.5-3.5v10L15 13.5" />
    </>
  ),
};

// The ids that have an icon (all twelve; personaIcons.test.ts checks it).
export const PERSONA_ICON_IDS: readonly string[] = Object.keys(PERSONA_DRAWINGS);

// A persona's icon, or nothing for an id without one.
export const PersonaIcon: FC<{ id: string }> = ({ id }) => {
  const draw = PERSONA_DRAWINGS[id];
  if (!draw) return null;
  return (
    <svg class="chip-icon" viewBox="0 0 24 24" aria-hidden="true">
      <g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
        {draw()}
      </g>
    </svg>
  );
};
