// The top of the Connections panel when a line or a crew is chosen: its
// name, and the way back to every link.

import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { useT } from "../../i18n";
import { Button } from "../../ui/Button";

export function PanelHead({
  title,
  mark,
  onBack,
}: {
  title: string;
  mark?: ReactNode;
  onBack(): void;
}) {
  const words = useT().links;
  return (
    <div className="flex items-center gap-2">
      <Button variant="ghost" size="sm" icon={ArrowLeft} label={words.close} onClick={onBack} />
      {mark}
      <h2 className="min-w-0 flex-1 truncate font-semibold text-base">{title}</h2>
    </div>
  );
}
