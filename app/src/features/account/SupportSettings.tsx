// Settings, "Support" (spec 52.4): a message to the people who make
// Botloft, with the technical details a report has when the owner leaves
// them in. The answer, if there is one, comes by e-mail.

import { useT } from "../../i18n";
import { ReportBox } from "../support/ReportBox";
import { useReportText } from "../support/reportFacts";
import { useReportSender } from "../support/useReportSender";
import { Section } from "./settingsParts";
import { useCloud } from "./useCloud";

export function SupportSettings() {
  const t = useT().support;
  const { status } = useCloud();
  // "settings/support" in the page the report says it was written from.
  const details = useReportText("support");
  const send = useReportSender("message");
  const email = status?.signedIn ? status.email : undefined;
  return (
    <Section title={t.settings.title}>
      <p className="text-ink-soft text-sm">{t.settings.intro}</p>
      {/* Where the answer arrives, by the address when it is known. */}
      <p className="text-ink-soft text-sm" data-selectable={email ? true : undefined}>
        {email ? t.settings.answerAt(email) : t.settings.answerByMail}
      </p>
      <ReportBox kind="message" details={details} send={send} />
    </Section>
  );
}
