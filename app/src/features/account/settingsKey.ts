// Ctrl+, opens Settings from anywhere (spec 15.1), as in most desktop apps.

import { useEffect } from "react";
import { useApp } from "../../store/context";

export function useSettingsKey(): void {
  const openPage = useApp((state) => state.openPage);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const command = event.ctrlKey || event.metaKey;
      if (!command || event.altKey || event.shiftKey || event.key !== ",") {
        return;
      }
      event.preventDefault();
      openPage("settings");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openPage]);
}
