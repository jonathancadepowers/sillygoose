import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import type { Viewer } from "../../auth/session.js";
import { LABS, dollars, priceHeight, type Lab } from "../../frontierModels.js";

// Frontier Models: what each of the big labs offers right now, set out once
// so that an analysis need not introduce "GPT" afresh in every video. A lab
// is one charcoal-headed box, like a section of an analysis page. Its main
// models stand side by side as a staircase, most capable first, each bar as
// tall as its price (on a log scale); its special-purpose models follow in
// small lists.

const day = (iso: string): string => new Date(iso).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const LabBlock: FC<{ lab: Lab }> = ({ lab }) => (
  <section class="block fm-lab" id={lab.id} aria-labelledby={`${lab.id}-heading`}>
    <div class="block-head fm-head">
      <div class="block-title">
        <h2 id={`${lab.id}-heading`}>{lab.name}</h2>
      </div>
      <a class="fm-source" href={lab.source} target="_blank" rel="noopener noreferrer">
        As of {day(lab.checked)}
      </a>
    </div>
    <div class="block-body fm-body">
      <ol class="fm-stairs" aria-label={`${lab.name}'s main models, most capable first`}>
        {lab.flagship.map((m) => (
          <li class="fm-model">
            <div class="fm-bar-room" aria-hidden="true">
              <div class="fm-bar" style={`--h:${priceHeight(m).toFixed(3)}`}>
                <span class="fm-price">
                  {dollars(m.outputPrice)}
                </span>
              </div>
            </div>
            <h3 class="fm-name">
              <span class="fm-tier">{m.tier}</span>
              <span class="fm-full">{m.name}</span>
            </h3>
            <p class="fm-line">{m.line}</p>
            <dl class="fm-facts">
              <div>
                <dt>Price in / out</dt>
                <dd>
                  {m.priceFrom ? "from " : ""}
                  {dollars(m.inputPrice)} / {dollars(m.outputPrice)}
                </dd>
              </div>
              <div>
                <dt>Context</dt>
                <dd>{m.context}</dd>
              </div>
              {m.cutoff && (
                <div>
                  <dt>Knows up to</dt>
                  <dd>{m.cutoff}</dd>
                </div>
              )}
              {m.priceNote && (
                <div>
                  <dt>For now</dt>
                  <dd>{m.priceNote}</dd>
                </div>
              )}
            </dl>
          </li>
        ))}
      </ol>
      <p class="fm-note">Bar height: price per million output tokens.</p>
      <div class="fm-groups">
        {lab.groups.map((g) => (
          <section class="fm-group">
            <h3 class="fm-group-title">{g.title}</h3>
            <p class="fm-group-what">{g.what}</p>
            <ul class="fm-list">
              {g.models.map((m) => (
                <li>
                  <span class="fm-list-name">{m.name}</span>
                  <span class="fm-list-line">{m.line}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  </section>
);

export const ModelsPage: FC<{ viewer?: Viewer | null }> = ({ viewer }) => (
  <SiteLayout title="Frontier Models" current="models" viewer={viewer}>
    <article class="analysis models">
      <div class="analysis-head">
        <ModelsIcon />
        <h1 class="analysis-title">Frontier Models</h1>
      </div>
      {LABS.map((lab) => (
        <LabBlock lab={lab} />
      ))}
    </article>
  </SiteLayout>
);

// A flat black mark in the style of the other pages' icons: three steps.
const ModelsIcon: FC = () => (
  <svg class="analysis-icon" viewBox="0 0 32 24" role="img" aria-label="Models">
    <path fill="currentColor" d="M0 2a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2Zm11 7a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2Zm11 7a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2Z" />
  </svg>
);
