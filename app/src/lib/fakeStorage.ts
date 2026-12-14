// The fake daemon's disk space (spec 15.1, Settings > Disk space), all in
// memory: what each kind of data takes, with numbers like a real install,
// and cleanings that free what the parts say can be freed. Tests change it
// with `setFakeStorage` and `setFakeStoragePart`; nothing on disk is read.

import type { FakeBotloft, Handlers } from "./fake";
import type {
  AgentStorage,
  DiskSpace,
  LeftoverFolder,
  StorageKind,
  StoragePart,
  StorageUsage,
} from "./protocol.gen";

type StorageMethods = Extract<keyof Handlers, `storage.${string}`>;

const MB = 1024 * 1024;
const GB = 1024 * MB;

/** Every kind, in the order the daemon gives them. */
export const STORAGE_KINDS: readonly StorageKind[] = [
  "browsers",
  "folders",
  "database",
  "copies",
  "restores",
  "other",
];

export interface FakeStorageState {
  parts: Record<StorageKind, { bytes: number; reclaimable: number }>;
  disk: DiskSpace | null;
  leftovers: LeftoverFolder[];
  /** `null` gives every fake agent the same made-up sizes. */
  agents: AgentStorage[] | null;
  /** Browsers open now, left out of a cleaning of temporary files. */
  openBrowsers: number;
  measuredAt: number;
}

const states = new WeakMap<FakeBotloft, FakeStorageState>();

function stateOf(fake: FakeBotloft): FakeStorageState {
  let state = states.get(fake);
  if (!state) {
    state = {
      parts: {
        browsers: { bytes: Math.round(9.1 * GB), reclaimable: Math.round(5.2 * GB) },
        folders: { bytes: Math.round(1.8 * GB), reclaimable: 0 },
        database: { bytes: 88 * MB, reclaimable: 36 * MB },
        copies: { bytes: 41 * MB, reclaimable: 0 },
        restores: { bytes: 0, reclaimable: 0 },
        other: { bytes: 310 * MB, reclaimable: 0 },
      },
      disk: { free: 371 * GB, total: Math.round(1.9 * 1024 * GB) },
      leftovers: [],
      agents: null,
      openBrowsers: 0,
      measuredAt: Date.now() - 3 * 60_000,
    };
    states.set(fake, state);
  }
  return state;
}

/** Changes what the next measurement reports. */
export function setFakeStorage(fake: FakeBotloft, patch: Partial<FakeStorageState>): void {
  Object.assign(stateOf(fake), patch);
}

/** Changes one kind of data. */
export function setFakeStoragePart(
  fake: FakeBotloft,
  kind: StorageKind,
  bytes: number,
  reclaimable = 0,
): void {
  stateOf(fake).parts[kind] = { bytes, reclaimable };
}

function agentsOf(fake: FakeBotloft, state: FakeStorageState): AgentStorage[] {
  if (state.agents !== null) {
    return state.agents;
  }
  return [...fake.bots.values()].map((bot, index) => ({
    botId: bot.id,
    name: bot.name,
    archived: bot.archivedAt !== null,
    folder: (index + 1) * 40 * MB,
    browser: (index + 1) * 120 * MB,
  }));
}

/**
 * The free room tidying up needs, as the daemon counts it: the database
 * without what tidying frees, plus 5 percent and 32 MB.
 */
export function fakeCompactNeeds(database: { bytes: number; reclaimable: number }): number {
  const rewritten = Math.max(0, database.bytes - database.reclaimable);
  return rewritten + Math.floor(rewritten / 20) + 32 * MB;
}

function usageOf(fake: FakeBotloft): StorageUsage {
  const state = stateOf(fake);
  const parts: StoragePart[] = STORAGE_KINDS.map((kind) => ({ kind, ...state.parts[kind] }));
  const agents = [...agentsOf(fake, state)].sort(
    (a, b) => b.folder + b.browser - (a.folder + a.browser),
  );
  return {
    measuredAt: state.measuredAt,
    disk: state.disk,
    compactNeeds: fakeCompactNeeds(state.parts.database),
    parts,
    agents,
    leftovers: [...state.leftovers].sort((a, b) => b.bytes - a.bytes).slice(0, 20),
  };
}

/** Frees what `kind` says can be freed, and gives the room back to the disk. */
function free(state: FakeStorageState, kind: StorageKind): number {
  const part = state.parts[kind];
  const freed = part.reclaimable;
  state.parts[kind] = { bytes: part.bytes - freed, reclaimable: 0 };
  if (state.disk !== null) {
    state.disk = { ...state.disk, free: state.disk.free + freed };
  }
  state.measuredAt = Date.now();
  return freed;
}

export function storageHandlers(fake: FakeBotloft): Pick<Handlers, StorageMethods> {
  return {
    "storage.usage": ({ fresh }) => {
      if (fresh === true) {
        stateOf(fake).measuredAt = Date.now();
      }
      return usageOf(fake);
    },
    "storage.clean": ({ what }) => {
      const state = stateOf(fake);
      const browsers = what === "browserCache";
      const freed = free(state, browsers ? "browsers" : "database");
      return {
        freed,
        skipped: browsers ? state.openBrowsers : 0,
        usage: usageOf(fake),
      };
    },
  };
}
