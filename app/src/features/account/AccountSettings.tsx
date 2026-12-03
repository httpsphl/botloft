// Settings, "Account": the account's picture and name (spec 47.6), then the
// account that keeps the copies and connects the phone (spec 27.6). The
// phones are a page of their own (PhoneSettings.tsx).

import { useT } from "../../i18n";
import { CloudAccount } from "./CloudAccount";
import { ProfileSection } from "./ProfileSection";
import { Section } from "./settingsParts";
import { useCloud } from "./useCloud";

export function AccountSettings() {
  const t = useT().account;
  const { status, refresh } = useCloud();
  return (
    <>
      {status?.signedIn && (
        <Section title={t.profile.title}>
          <ProfileSection status={status} refresh={refresh} />
        </Section>
      )}
      <Section title={t.cloud.title}>
        <CloudAccount />
      </Section>
    </>
  );
}
