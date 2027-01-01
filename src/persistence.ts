import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Plan, Snapshot } from "./model";

export type AppSnapshot = Snapshot & { undo: boolean; redo: boolean };

type BrowserState = {
  revision: number;
  plan: Plan;
  undo: Plan[];
  redo: Plan[];
  historyRevision: number | null;
};

const STORAGE_KEY = "cadence.browser.v1";
const initialPlan: Plan = {
  theme: "system",
  events: [],
  categories: [
    { id: "work", name: "Work", color: "#668BC2", hidden: false },
    { id: "personal", name: "Personal", color: "#729C81", hidden: false },
    { id: "travel", name: "Travel", color: "#C78C56", hidden: false },
    { id: "health", name: "Health", color: "#C57474", hidden: false },
    { id: "learning", name: "Learning", color: "#9A82BA", hidden: false },
    { id: "important", name: "Important", color: "#B29F4D", hidden: false },
  ],
};

function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1];
}

function validatePlan(plan: Plan): void {
  if (
    !plan ||
    !["light", "dark", "system"].includes(plan.theme) ||
    !Array.isArray(plan.categories) ||
    plan.categories.length === 0 ||
    !Array.isArray(plan.events)
  )
    throw Error("The plan needs a valid appearance and at least one category.");
  const categories = new Set<string>();
  for (const category of plan.categories) {
    if (
      !category.id ||
      !category.name.trim() ||
      !/^#[0-9a-fA-F]{6}$/.test(category.color) ||
      categories.has(category.id)
    )
      throw Error("Invalid category in plan.");
    categories.add(category.id);
  }
  const events = new Set<string>();
  for (const event of plan.events) {
    if (
      !event.id ||
      !event.title.trim() ||
      !validDate(event.start) ||
      !validDate(event.end) ||
      event.end < event.start ||
      !categories.has(event.category) ||
      events.has(event.id) ||
      (event.color !== null && !/^#[0-9a-fA-F]{6}$/.test(event.color))
    )
      throw Error("Check the event title, dates, category and color.");
    events.add(event.id);
  }
}

function readBrowserState(): BrowserState {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored)
    return {
      revision: 0,
      plan: copy(initialPlan),
      undo: [],
      redo: [],
      historyRevision: null,
    };
  const parsed = JSON.parse(stored) as Partial<BrowserState>;
  validatePlan(parsed.plan as Plan);
  if (!Number.isInteger(parsed.revision) || (parsed.revision as number) < 0)
    throw Error("Saved browser calendar has an invalid revision.");
  const undo = Array.isArray(parsed.undo) ? parsed.undo : [];
  const redo = Array.isArray(parsed.redo) ? parsed.redo : [];
  undo.forEach(validatePlan);
  redo.forEach(validatePlan);
  return {
    revision: parsed.revision as number,
    plan: parsed.plan as Plan,
    undo,
    redo,
    historyRevision:
      parsed.historyRevision === null || Number.isInteger(parsed.historyRevision)
        ? (parsed.historyRevision ?? null)
        : null,
  };
}

function writeBrowserState(state: BrowserState): AppSnapshot {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  return snapshotFrom(state);
}

function snapshotFrom(state: BrowserState): AppSnapshot {
  const history = state.historyRevision === state.revision;
  return {
    revision: state.revision,
    plan: state.plan,
    undo: history && state.undo.length > 0,
    redo: history && state.redo.length > 0,
  };
}

export async function loadSnapshot(): Promise<AppSnapshot> {
  return isTauri()
    ? invoke<AppSnapshot>("snapshot")
    : snapshotFrom(readBrowserState());
}

export async function saveChange(
  revision: number,
  plan: Plan | undefined,
  action: string,
): Promise<AppSnapshot> {
  if (isTauri())
    return invoke<AppSnapshot>("change", { revision, plan: plan ?? null, action });

  const state = readBrowserState();
  if (state.revision !== revision)
    throw Error("The plan changed in another window. Reload before editing.");
  const current = copy(state.plan);
  let next: Plan;
  if (action === "save") {
    if (!plan) throw Error("Nothing to apply");
    next = copy(plan);
  } else if (action === "undo") {
    const prior = state.undo.pop();
    if (!prior) throw Error("Nothing to apply");
    state.redo.push(current);
    next = prior;
  } else if (action === "redo") {
    const later = state.redo.pop();
    if (!later) throw Error("Nothing to apply");
    state.undo.push(current);
    next = later;
  } else {
    throw Error("Nothing to apply");
  }
  validatePlan(next);
  if (action === "save") {
    state.redo = [];
    state.undo.push(current);
    if (state.undo.length > 32) state.undo.shift();
  }
  state.plan = next;
  state.revision += 1;
  state.historyRevision = state.revision;
  return writeBrowserState(state);
}

export async function exportBackup(): Promise<boolean> {
  if (isTauri()) return invoke<boolean>("export_backup");
  const plan = readBrowserState().plan;
  const blob = new Blob(
    [JSON.stringify({ cadence_version: 1, plan }, null, 2)],
    { type: "application/json" },
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "cadence-backup.json";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export async function readBackup(): Promise<Plan | null> {
  if (isTauri()) return invoke<Plan | null>("read_backup");
  return new Promise<Plan | null>((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.hidden = true;
    const finish = (plan: Plan | null) => {
      input.remove();
      resolve(plan);
    };
    input.addEventListener("cancel", () => finish(null), { once: true });
    input.addEventListener(
      "change",
      async () => {
        const file = input.files?.[0];
        if (!file) return finish(null);
        try {
          const backup = JSON.parse(await file.text()) as {
            cadence_version?: number;
            epoch_version?: number;
            plan?: Plan;
          };
          if ((backup.cadence_version ?? backup.epoch_version) !== 1 || !backup.plan)
            throw Error("Not a Cadence backup: unsupported backup version");
          validatePlan(backup.plan);
          finish(backup.plan);
        } catch (error) {
          input.remove();
          reject(error);
        }
      },
      { once: true },
    );
    document.body.append(input);
    input.click();
  });
}
