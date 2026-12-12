// Settings, "Backup", the account block (spec 27.6): sign in with Google or an
// e-mail link (47.3), then send light copies to the cloud and bring them back.

import { useT } from "../../i18n";
import { LoadError } from "../../ui/LoadError";
import { CloudSignedIn } from "./CloudSignedIn";
import { CloudSignIn } from "./CloudSignIn";
import { useCloud } from "./useCloud";

export function CloudAccount() {
  const t = useT().account.cloud;
  const { status, refresh, error, expired, forgetExpired, failure, forgetFailure } = useCloud();
  if (!status) {
    return error === null ? null : (
      <LoadError title={t.loadFailed} error={error} onRetry={refresh} />
    );
  }
  if (!status.url) {
    return <p className="text-muted text-sm">{t.noCloud}</p>;
  }
  if (status.signedIn) {
    return <CloudSignedIn status={status} refresh={refresh} />;
  }
  return (
    <CloudSignIn
      status={status}
      refresh={refresh}
      expired={expired}
      forgetExpired={forgetExpired}
      failure={failure}
      forgetFailure={forgetFailure}
    />
  );
}
