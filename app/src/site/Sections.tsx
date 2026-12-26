// The shorter parts of the site's page (spec 39.1): the strip of facts
// under the opening scene, the three steps to start and the heading every
// section shares.

import { Fragment } from "react";
import { ENGINES, GUIDES } from "../features/engines/engineFacts";
import type { SiteMessages } from "../i18n/en/site";
import type { AgentKind } from "../lib/protocol.gen";
import { CROWNED, Mascot, type MascotProps } from "./Mascot";

export function Facts({ t }: { t: SiteMessages }) {
  return (
    <ul aria-label={t.facts.label} className="site-facts">
      {t.facts.items.map((fact) => (
        <li key={fact}>{fact}</li>
      ))}
    </ul>
  );
}

/** The same in every language. */
const NAMES: Record<AgentKind, string> = {
  claude: "Claude Code",
  agy: "Antigravity",
  codex: "Codex",
};

type StepKey = keyof SiteMessages["steps"]["items"];

/** Each step's mascot: Botloft itself, an agent on its engine, a crew's chief. */
const STEPS: readonly { key: StepKey; mascot: Omit<MascotProps, "size" | "mood"> }[] = [
  { key: "app", mascot: { color: "#ff7a59", brand: true } },
  { key: "engine", mascot: { color: "#5ec8ff", shape: "square" } },
  { key: "crew", mascot: { color: "#4ade5c", shape: "star", wear: CROWNED } },
];

export function Steps({ t }: { t: SiteMessages }) {
  return (
    <section id="start" className="site-section site-band">
      <div className="site-wrap">
        <SectionHead title={t.steps.title} />
        <ol className="site-steps">
          {STEPS.map(({ key, mascot }, index) => (
            <li key={key}>
              <div className="flex items-center justify-between">
                <span className="site-step-number">{index + 1}</span>
                <Mascot {...mascot} size={44} mood="awake" />
              </div>
              <h3 className="site-card-title">{t.steps.items[key].title}</h3>
              <p className="site-card-body">
                {t.steps.items[key].body}
                {key === "engine" && (
                  <>
                    {" "}
                    {t.steps.items.engine.byHand}{" "}
                    {ENGINES.map((engine, at) => (
                      <Fragment key={engine}>
                        {at > 0 && ", "}
                        <a href={GUIDES[engine]} className="site-link">
                          {NAMES[engine]}
                        </a>
                      </Fragment>
                    ))}
                    .
                  </>
                )}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function SectionHead({ title, lead }: { title: string; lead?: string }) {
  return (
    <div className="mx-auto mb-14 max-w-2xl text-center">
      <h2 className="site-h2">{title}</h2>
      {lead && <p className="site-lead mt-4">{lead}</p>}
    </div>
  );
}
