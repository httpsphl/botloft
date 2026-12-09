// "Allow always" (spec 10.1), worded by what it would cover: on the
// computer's card and on the phone's (spec 28.5).

import type { useT } from "../../i18n";
import type { AllowScope } from "../../lib/protocol.gen";

export function alwaysLabel(
  scope: AllowScope,
  words: ReturnType<typeof useT>["chat"]["approval"]["always"],
): string {
  switch (scope.kind) {
    case "command":
      return words.command;
    case "site":
      return words.site(scope.value);
    case "file":
      return words.file;
    default:
      return words.tool;
  }
}
