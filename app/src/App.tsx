import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { type Connect, createLink } from "./features/onboarding/link";
import { Onboarding } from "./features/onboarding/Onboarding";
import type { Host } from "./lib/host";
import { useCloseBehavior } from "./shell/closing";
import { useMotionRoot } from "./shell/motionRoot";
import { server } from "./shell/server";
import { useSignInWindow } from "./shell/signIn";
import { TitleBar } from "./shell/TitleBar";
import { useThemeRoot } from "./shell/theme";
import { Workspace } from "./shell/Workspace";
import { useZoomRoot } from "./shell/zoom";
import { DaemonProvider, HostProvider } from "./store/context";
import { Toaster } from "./ui/toast";

export function App({ host, connect }: { host: Host; connect: Connect }) {
  useThemeRoot();
  useMotionRoot();
  useZoomRoot(host);
  useCloseBehavior(host);
  const [link] = useState(() => createLink(host, connect));
  const current = useStore(link, (state) => state.current);
  useSignInWindow(host, current.step);
  useEffect(() => {
    link.getState().check();
    // Choosing a server, or this computer again, connects anew (spec 42.6).
    const off = server.subscribe(() => link.getState().check());
    // Drawn again after the window broke, the app opens its own: this one
    // must not stay connected beside it.
    return () => {
      off();
      link.getState().close();
    };
  }, [link]);

  return (
    <HostProvider host={host}>
      {current.step === "connected" ? (
        <DaemonProvider api={current.api}>
          <Workspace />
        </DaemonProvider>
      ) : (
        <div className="flex h-full flex-col">
          <TitleBar language />
          <Onboarding link={link} />
        </div>
      )}
      <Toaster />
    </HostProvider>
  );
}
