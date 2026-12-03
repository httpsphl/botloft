// One block of an agent's card or document (spec 8.11, 48.3), the same in
// the chat and in the reading panel. Buttons, options and the form answer
// the version on screen through `act`.

import type { CardBlock } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { Markdown } from "../chat/Markdown";
import { CardChart } from "./CardChart";
import { CardForm } from "./CardForm";
import { CardTable } from "./CardTable";
import { DocCallout, DocChecklist, DocStats } from "./DocBlocks";
import { DocImage } from "./DocImage";
import { DocOptions } from "./DocOptions";
import { DocSteps } from "./DocSteps";

export type CardAct = { button: string } | { form: Record<string, string> };

export function CardBlockView({
  block,
  disabled,
  chosen,
  act,
  still = false,
  headingId,
}: {
  block: CardBlock;
  disabled: boolean;
  /** The button or option the owner pressed on this version. */
  chosen: string | null;
  act(choice: CardAct): void;
  /** A saved page (spec 48.6): no buttons nor form, nothing to press. */
  still?: boolean | undefined;
  /** Where the document's contents scroll to, for a heading. */
  headingId?: string | undefined;
}) {
  switch (block.type) {
    case "text":
      return <Markdown text={block.text} />;
    case "table":
      return <CardTable columns={block.columns} rows={block.rows} />;
    case "chart":
      return <CardChart chart={block} />;
    case "buttons":
      return still ? null : (
        <div className="flex flex-wrap gap-2">
          {block.buttons.map((button) => (
            <Button key={button.id} disabled={disabled} onClick={() => act({ button: button.id })}>
              {button.label}
            </Button>
          ))}
        </div>
      );
    case "form":
      return still ? null : (
        <CardForm
          fields={block.fields}
          submit={block.submit}
          disabled={disabled}
          send={(form) => act({ form })}
        />
      );
    case "heading":
      return (
        <h3
          id={headingId}
          className="mt-3 scroll-mt-4 font-semibold text-base text-ink tracking-tight first:mt-0"
        >
          {block.text}
        </h3>
      );
    case "callout":
      return <DocCallout tone={block.tone} title={block.title} text={block.text} />;
    case "stats":
      return <DocStats items={block.items} />;
    case "steps":
      return <DocSteps items={block.items} />;
    case "checklist":
      return <DocChecklist items={block.items} />;
    case "image":
      return <DocImage path={block.path} caption={block.caption} file={block.file} />;
    case "options":
      return (
        <DocOptions
          items={block.items}
          disabled={disabled}
          chosen={chosen}
          still={still}
          onChoose={(id) => act({ button: id })}
        />
      );
  }
}
