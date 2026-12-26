import { type FormEvent, useState } from "react";
import { useT } from "../../i18n";
import { errorText } from "../../lib/api";
import { NO_WEAR } from "../../lib/mascot";
import { modelOptions } from "../../lib/modelChoices";
import {
  type AgentColors,
  type BotModel,
  type Crew,
  FIELD_LIMITS,
  type LogoBackground,
} from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { useApi, useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { SelectField, TextArea, TextField } from "../../ui/Field";
import { notifyError } from "../../ui/toast";
import { useNewAgentEngine } from "../bots/useEngines";
import { useCatalog } from "../catalog/useCatalog";
import { useModelChoices } from "../models/useModelChoices";
import { AutoModeSwitch } from "./AutoModeSwitch";
import { addTemplateBots } from "./addTemplateBots";
import { useChiefChoice } from "./ChiefChoice";
import { CrewAgentColorsField } from "./CrewAgentColorsField";
import { CrewColorField } from "./CrewColorField";
import { CrewLogoField, type LogoDraft } from "./CrewLogoField";
import { CrewWearField } from "./CrewWearField";
import type { CrewTemplate } from "./crewTemplates";
import { logoError } from "./logoFile";
import { PickedTemplate, TemplatePicker } from "./TemplatePicker";
import { WorkFolderField } from "./WorkFolderField";

/**
 * Creates a crew with its chief, or edits `crew`'s name, color and logo
 * (spec 43). `start` opens a new crew
 * already on that template, as when the owner taps an idea on the welcome
 * screen.
 */
export function CrewDialog({
  crew,
  start,
  onClose,
}: {
  crew?: Crew;
  start?: CrewTemplate | undefined;
  onClose(): void;
}) {
  const t = useT();
  const api = useApi();
  const putCrew = useApp((state) => state.putCrew);
  const selectCrew = useApp((state) => state.selectCrew);
  const [name, setName] = useState(
    crew?.name ?? (start ? t.crewTemplates.items[start.id].name : ""),
  );
  const [color, setColor] = useState<string | null>(crew?.color ?? null);
  const [logo, setLogo] = useState<LogoDraft>({ kind: "kept" });
  const [background, setBackground] = useState<LogoBackground | null>(crew?.logoBackground ?? null);
  // The colors saving paints the crew's agents with; `null` keeps theirs (spec 44.5).
  const [paint, setPaint] = useState<AgentColors | null>(null);
  // What its agents wear, unless they have their own (spec 44.3).
  const [wear, setWear] = useState(crew?.wear ?? NO_WEAR);
  const [folder, setFolder] = useState<string | null>(null);
  const [autoMode, setAutoMode] = useState(false);
  const [goal, setGoal] = useState(start ? t.crewTemplates.items[start.id].goal : "");
  const [chiefModel, setChiefModel] = useState<BotModel>("default");
  const models = useModelChoices(undefined, !crew);
  // Another engine's models are its own, picked in the chief's chat.
  const onClaude = useNewAgentEngine() === "claude";
  const selectBot = useApp((state) => state.selectBot);
  const putBot = useApp((state) => state.putBot);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A new crew starts from a template (spec 29.1) when the catalog loaded:
  // `undefined` is the list of templates, `null` an empty crew.
  const { roles, failed: catalogFailed } = useCatalog(!crew);
  const [template, setTemplate] = useState<CrewTemplate | null | undefined>(start);
  const loading = !crew && roles === null && !catalogFailed;
  // Who leads a crew that exists (spec 10.2); a new one starts with its chief.
  const chief = useChiefChoice(crew, onClose);
  const choosing = !crew && template === undefined && roles !== null;

  const pick = (picked: CrewTemplate) => {
    const item = t.crewTemplates.items[picked.id];
    setTemplate(picked);
    setName((current) => current || item.name);
    setGoal(item.goal);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Leaving the crew without a chief asks first, saying what it loses.
    if (!chief.asks(save)) {
      void save();
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const d = t.crews.dialog;
      let saved = crew
        ? await api.call("crews.rename", { crewId: crew.id, name })
        : await api.call("crews.create", {
            name,
            ...(folder && { workFolder: folder }),
            ...(autoMode && { autoMode: true }),
            // Every new crew starts with its chief (spec 10.2).
            lead: {
              name: d.chiefName,
              role: d.chiefRole,
              instructions: goal.trim(),
              ...(chiefModel !== "default" && { model: chiefModel }),
            },
          });
      if (color !== (crew?.color ?? null)) {
        saved = await api.call("crews.setColor", { crewId: saved.id, color });
      }
      if (JSON.stringify(wear) !== JSON.stringify(crew?.wear ?? NO_WEAR)) {
        saved = await api.call("crews.setWear", { crewId: saved.id, wear });
      }
      saved = await saveLogo(saved);
      putCrew(saved);
      await paintAgents(saved);
      if (!crew) {
        selectCrew(saved.id);
        // Straight to the chief's chat, to say what the crew should do.
        const bots = await api.call("bots.list", { crewId: saved.id });
        for (const bot of bots) {
          putBot(bot);
        }
        if (template && roles) {
          const made = await addTemplateBots(api, t, saved.id, template, roles);
          for (const bot of made.added) {
            putBot(bot);
          }
          if (made.failed > 0) {
            notifyError(t.crewTemplates.partial(made.failed), made.error);
          }
        }
        if (saved.leadBotId) {
          selectBot(saved.leadBotId);
        }
      }
      // A new agent as chief: its form takes over and closes the dialog.
      if (await chief.apply()) {
        return;
      }
      onClose();
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  };

  /**
   * The logo or icon and the logo's background, after the crew exists. A
   * new crew is made even if its logo is refused: the owner hears why and
   * can set it later. A logo and an icon take each other's place (spec 43.8).
   */
  const saveLogo = async (saved: Crew): Promise<Crew> => {
    const words = t.crews.logo;
    try {
      if (logo.kind === "new") {
        saved = await api.call("crews.setLogo", { crewId: saved.id, image: logo.image });
      } else if (logo.kind === "icon" && logo.icon !== saved.icon) {
        saved = await api.call("crews.setIcon", { crewId: saved.id, icon: logo.icon });
      } else if (logo.kind === "removed") {
        if (saved.logo) {
          saved = await api.call("crews.setLogo", { crewId: saved.id, image: null });
        }
        if (saved.icon) {
          saved = await api.call("crews.setIcon", { crewId: saved.id, icon: null });
        }
      }
      if (background !== saved.logoBackground) {
        saved = await api.call("crews.setLogoBackground", { crewId: saved.id, background });
      }
    } catch (failure) {
      const reason = failure instanceof RpcError ? failure.reason : undefined;
      const worded = logoError(reason, words.errors);
      if (crew) {
        throw new Error(worded ?? errorText(failure));
      }
      notifyError(words.failed, failure);
    }
    return saved;
  };

  /**
   * The colors the owner picked for the crew's agents (spec 44.5), and the
   * logo's on a new crew's chief, which is made before its logo.
   */
  const paintAgents = async (saved: Crew) => {
    const colors = crew ? paint : "logo";
    const hasColors = Boolean(saved.logo?.palette.length);
    if (!colors || (colors === "logo" && !hasColors)) {
      return;
    }
    try {
      for (const bot of await api.call("crews.paintAgents", { crewId: saved.id, colors })) {
        putBot(bot);
      }
    } catch (failure) {
      if (crew) {
        throw failure;
      }
      notifyError(t.crews.agentColors.title, failure);
    }
  };

  const formId = "crew-form";
  if (chief.dialog) {
    return chief.dialog;
  }
  return (
    <Dialog
      title={crew ? t.crews.dialog.editTitle : choosing ? t.crewTemplates.title : t.crews.newCrew}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t.common.cancel}</Button>
          {!loading && !choosing && (
            <Button variant="primary" type="submit" form={formId} disabled={busy}>
              {crew ? t.crews.save : t.crews.dialog.create}
            </Button>
          )}
        </>
      }
    >
      {loading && <p className="text-muted text-sm">{t.catalog.loading}</p>}
      {choosing && roles && <TemplatePicker onPick={pick} onScratch={() => setTemplate(null)} />}
      <form
        id={formId}
        onSubmit={submit}
        hidden={loading || choosing}
        className="flex flex-col gap-3"
      >
        {template && roles && (
          <PickedTemplate
            template={template}
            roles={roles}
            onChange={() => {
              setTemplate(undefined);
              setGoal("");
            }}
          />
        )}
        <TextField
          label={t.crews.dialog.name}
          value={name}
          max={FIELD_LIMITS.name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t.crews.dialog.namePlaceholder}
          hint={crew ? t.crews.dialog.renameHint(crew.slug) : t.crews.dialog.createHint}
          autoFocus
          required
        />
        <CrewColorField value={color} onChange={setColor} />
        <CrewLogoField
          crew={{
            id: crew?.id ?? "crw_new",
            name: name || "?",
            color,
            logo: crew?.logo ?? null,
            logoBackground: background,
            icon: crew?.icon ?? null,
          }}
          draft={logo}
          onDraft={setLogo}
          background={background}
          onBackground={setBackground}
        />
        {crew && <CrewAgentColorsField crew={crew} draft={logo} paint={paint} onPaint={setPaint} />}
        <CrewWearField value={wear} onChange={setWear} />
        {chief.field}
        {!crew && (
          <>
            <TextArea
              label={t.crews.dialog.goal}
              value={goal}
              rows={3}
              max={FIELD_LIMITS.instructions}
              onChange={(event) => setGoal(event.target.value)}
              placeholder={t.crews.dialog.goalPlaceholder}
              hint={t.crews.dialog.goalHint}
            />
            <AutoModeSwitch card checked={autoMode} onChange={setAutoMode} />
            <WorkFolderField value={folder} onChange={setFolder} />
            {onClaude && (
              <SelectField
                label={t.crews.dialog.chiefModel}
                value={chiefModel}
                onChange={(event) => setChiefModel(event.target.value)}
                options={modelOptions(models, t.chat.model)}
              />
            )}
          </>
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
