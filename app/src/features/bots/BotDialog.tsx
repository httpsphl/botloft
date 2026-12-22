import { type FormEvent, useMemo, useState } from "react";
import { useT } from "../../i18n";
import { errorText } from "../../lib/api";
import { leastUsedShape } from "../../lib/mascot";
import { chosenModel, modelOptions } from "../../lib/modelChoices";
import {
  type AgentKind,
  type Bot,
  type BotModel,
  type BotShape,
  type Crew,
  type CrewId,
  FIELD_LIMITS,
  type Wear,
} from "../../lib/protocol.gen";
import { isMain, isSolo } from "../../store/assistants";
import { useApi, useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { SelectField, TextArea, TextField } from "../../ui/Field";
import { Toggle } from "../account/settingsParts";
import { useModelChoices } from "../models/useModelChoices";
import { AgentLookField, UNSET_COLOR } from "./AgentLookField";
import { BotAvatar } from "./BotAvatar";
import { useIsMaker } from "./useIsMaker";

/** Stable, for a selector: a new array each time would render in a loop. */
const CLAUDE_ONLY: AgentKind[] = ["claude"];

type Props = { onClose(): void } & (
  | { crewId: CrewId | null; crews?: Crew[]; bot?: undefined; chief?: boolean }
  | { bot: Bot; crews?: undefined; chief?: undefined }
);

/**
 * Creates a bot in `crewId`, or an assistant with no crew when it is `null`
 * (spec 46.3), or edits `bot`. With `crews`, the owner picks where the new
 * bot goes, starting at `crewId`. With `chief`, the new bot is made the
 * crew's chief, named and described as one (spec 10.2).
 */
export function BotDialog(props: Props) {
  const t = useT();
  const api = useApi();
  const putBot = useApp((state) => state.putBot);
  const selectBot = useApp((state) => state.selectBot);
  const editing = props.bot;
  const chief = props.chief === true;
  // The Maker keeps its white, and its name and role follow the app's
  // language (spec 36.2, 36.3): only what it can change is offered.
  const maker = useIsMaker(editing?.id);
  const main = useApp((state) => (editing ? isMain(state, editing) : false));
  const [name, setName] = useState(editing?.name ?? (chief ? t.crews.dialog.chiefName : ""));
  const [role, setRole] = useState(editing?.role ?? (chief ? t.crews.dialog.chiefRole : ""));
  const [instructions, setInstructions] = useState(editing?.instructions ?? "");
  const [color, setColor] = useState<string | undefined>(editing?.color);
  // Its own wear, or `null` for its crew's (spec 44.3).
  const [wear, setWear] = useState<Wear | null>(editing?.wear ?? null);
  const [crewId, setCrewId] = useState(props.bot ? props.bot.crewId : props.crewId);
  const crew = useApp((state) => (crewId === null ? undefined : state.crews[crewId]));
  const assistant = !editing && crewId === null;
  // The shapes its crew's agents have, or the assistants' (spec 46): a new
  // agent starts in one they use least, and the owner picks another at will
  // (spec 44.2). A string, so the selector gives the same value each time.
  const taken = useApp((state) =>
    Object.values(state.bots)
      .filter((bot) => (crewId === null ? isSolo(state.crews[bot.crewId]) : bot.crewId === crewId))
      .map((bot) => bot.shape)
      .join(" "),
  );
  // The one the owner picked; until then it follows the crew, as it was when
  // the crew was picked: one joining meanwhile does not change it.
  const [picked, setPicked] = useState<BotShape | undefined>(editing?.shape);
  // biome-ignore lint/correctness/useExhaustiveDependencies: on purpose, as above.
  const suggested = useMemo(
    () => leastUsedShape("new", taken.split(" ").filter(Boolean) as BotShape[]),
    [crewId],
  );
  const shape = picked ?? suggested;
  // The chief a new chief takes over from, who stays in the crew.
  const before = useApp((state) =>
    chief && crew?.leadBotId ? state.bots[crew.leadBotId]?.name : undefined,
  );
  const models = useModelChoices(editing);
  // What the select shows until the owner picks another.
  const modelNow = editing ? chosenModel(models, editing) : "default";
  const [pickedModel, setModel] = useState<BotModel | null>(null);
  const model = pickedModel ?? modelNow;
  // One command prefix per line, for a bot whose agent cannot ask (spec 30).
  const [commands, setCommands] = useState((editing?.allowedCommands ?? []).join("\n"));
  const [planFirst, setPlanFirst] = useState(editing?.planFirst ?? false);
  // Which agent runs the bot is chosen once, when it is made (spec 30).
  const agents = useApp((state) => state.system?.enabledAgents ?? CLAUDE_ONLY);
  const preferred = useApp((state) => state.settings?.defaultAgent ?? "claude");
  const [agent, setAgent] = useState<AgentKind>(agents.includes(preferred) ? preferred : "claude");
  const runsOn: AgentKind = editing?.agent ?? agent;
  const fullAccess = commands
    .split("\n")
    .map((line) => line.trim())
    .includes("*");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      let bot: Bot;
      if (editing) {
        bot = await api.call("bots.update", {
          botId: editing.id,
          ...(name !== editing.name && { name }),
          ...(role !== editing.role && { role }),
          ...(instructions !== editing.instructions && { instructions }),
          ...(color !== undefined && color !== editing.color && { color }),
          ...(planFirst !== editing.planFirst && { planFirst }),
          ...(editing.agent !== "claude" &&
            commands !== editing.allowedCommands.join("\n") && {
              allowedCommands: commands.split("\n"),
            }),
        });
        if (model !== modelNow) {
          // The bot restarts on it once nothing is in progress.
          bot = await api.call("bots.setModel", { botId: editing.id, model });
        }
        if (
          !maker &&
          (shape !== editing.shape || JSON.stringify(wear) !== JSON.stringify(editing.wear))
        ) {
          bot = await api.call("bots.setMascot", { botId: bot.id, shape, wear });
        }
      } else {
        bot = await api.call("bots.create", {
          ...(crewId !== null && { crewId }),
          name,
          role,
          instructions,
          ...(color !== undefined && { color }),
          // A new chief is the star while it leads: its own shape is its work's.
          ...(!chief && { shape }),
          ...(runsOn === "claude" && model !== "default" && { model }),
          ...(runsOn !== "claude" && { agent: runsOn }),
          ...(chief && { lead: true }),
        });
        if (wear !== null) {
          bot = await api.call("bots.setMascot", { botId: bot.id, shape: bot.shape, wear });
        }
      }
      putBot(bot);
      selectBot(bot.id);
      props.onClose();
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  };

  const formId = "bot-form";
  return (
    <Dialog
      title={
        editing
          ? t.bots.dialog.editTitle(editing.name)
          : chief
            ? t.bots.dialog.newChief.title
            : assistant
              ? t.assistants.new
              : t.bots.dialog.newTitle
      }
      onClose={props.onClose}
      width="lg"
      footer={
        <>
          <Button onClick={props.onClose}>{t.common.cancel}</Button>
          <Button variant="primary" type="submit" form={formId} disabled={busy}>
            {editing ? t.bots.dialog.save : t.bots.dialog.create}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        {before !== undefined && (
          <p role="note" className="rounded-lg bg-sunken p-2.5 text-ink-soft text-sm">
            {t.bots.dialog.newChief.replaces(before)}
          </p>
        )}
        {maker && (
          <div className="flex justify-center pt-1">
            <BotAvatar color={color ?? UNSET_COLOR} size={72} mood="awake" maker />
          </div>
        )}
        {/* The agent as it will look, over the colors and what it wears. */}
        {!maker && (
          <AgentLookField
            color={color}
            onColor={setColor}
            editing={Boolean(editing)}
            botId={editing?.id}
            shape={shape}
            onShape={setPicked}
            crew={crew}
            wear={wear}
            onWear={setWear}
            alone={assistant || isSolo(crew)}
            newChief={chief}
            spark={main}
          />
        )}
        {/* By the name, which takes the focus: in a low window that is the
            part on screen, and the crew has to be seen. */}
        {props.crews && props.crews.length > 0 && (
          <SelectField
            label={t.places.create.crew}
            value={crewId ?? ""}
            onChange={(event) => setCrewId((event.target.value || null) as CrewId | null)}
            options={[
              ...props.crews.map((each) => ({ value: each.id, label: each.name })),
              { value: "", label: t.places.create.alone },
            ]}
          />
        )}
        {!maker && (
          <div className="grid grid-cols-[1fr_1.4fr] gap-3">
            <TextField
              label={t.bots.dialog.name}
              value={name}
              max={FIELD_LIMITS.name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t.bots.dialog.namePlaceholder}
              hint={t.bots.dialog.nameHint}
              autoFocus
              required
            />
            <TextField
              label={t.bots.dialog.role}
              value={role}
              max={FIELD_LIMITS.role}
              onChange={(event) => setRole(event.target.value)}
              placeholder={t.bots.dialog.rolePlaceholder}
            />
          </div>
        )}
        <TextArea
          label={t.bots.dialog.instructions}
          value={instructions}
          max={FIELD_LIMITS.instructions}
          rows={8}
          onChange={(event) => setInstructions(event.target.value)}
          placeholder={
            chief
              ? t.bots.dialog.newChief.instructionsPlaceholder
              : t.bots.dialog.instructionsPlaceholder
          }
          hint={editing ? t.bots.dialog.instructionsHint : undefined}
        />
        {!editing && agents.length > 1 && (
          <div className="flex flex-col gap-2">
            <SelectField
              label={t.bots.dialog.agent.title}
              value={agent}
              onChange={(event) => setAgent(event.target.value as AgentKind)}
              options={agents.map((value) => ({ value, label: t.bots.dialog.agent.names[value] }))}
            />
            {agent !== "claude" && (
              <p role="note" className="rounded-lg bg-sunken p-2.5 text-ink-soft text-xs">
                {agent === "codex"
                  ? t.bots.dialog.agent.experimentalCodex
                  : t.bots.dialog.agent.experimental}
              </p>
            )}
          </div>
        )}
        {editing && editing.agent === "agy" && (
          <>
            <Toggle
              label={t.bots.dialog.fullAccess.title}
              hint={fullAccess ? t.bots.dialog.fullAccess.on : t.bots.dialog.fullAccess.off}
              checked={fullAccess}
              onChange={(on) => setCommands(on ? "*" : "")}
            />
            {!fullAccess && (
              <TextArea
                label={t.bots.dialog.commands.title}
                value={commands}
                rows={4}
                onChange={(event) => setCommands(event.target.value)}
                placeholder={t.bots.dialog.commands.placeholder}
                hint={t.bots.dialog.commands.hint}
              />
            )}
          </>
        )}
        {runsOn === "claude" && (
          <SelectField
            label={t.chat.model.title}
            value={model}
            onChange={(event) => setModel(event.target.value)}
            options={modelOptions(models, t.chat.model)}
            hint={t.chat.model.cost}
          />
        )}
        {editing && (
          <Toggle
            label={t.bots.dialog.planFirst.title}
            hint={t.bots.dialog.planFirst.hint(editing.name)}
            checked={planFirst}
            onChange={setPlanFirst}
          />
        )}
        {error && (
          <p role="alert" className="text-danger text-sm">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}
