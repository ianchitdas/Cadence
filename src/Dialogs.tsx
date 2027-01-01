import { useLayoutEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import type { ReactNode } from "react";
import { Check, Plus, X, Trash2, Download, Upload } from "lucide-react";
import type { Plan, PlanEvent, Point, Theme } from "./model";
import { palette } from "./model";
import { exportBackup, readBackup } from "./persistence";
export function Dialog({
  title,
  point,
  close,
  children,
}: {
  title: string;
  point?: Point;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current!;
    d.showModal();
    d.querySelector<HTMLInputElement>(".titlefield")?.focus();
    if (point) {
      d.style.margin = "0";
      d.style.left =
        Math.max(8, Math.min(point.x + 8, innerWidth - d.offsetWidth - 8)) +
        "px";
      d.style.top =
        Math.max(8, Math.min(point.y + 8, innerHeight - d.offsetHeight - 8)) +
        "px";
    }
    return () => d.close();
  }, [point]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target !== ref.current) return;
        const b = e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < b.left ||
          e.clientX > b.right ||
          e.clientY < b.top ||
          e.clientY > b.bottom
        )
          close();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button title="Close" onClick={close}>
          <X size={16} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Editor({
  event,
  plan,
  existing,
  save,
  remove,
  updatePlan,
}: {
  event: PlanEvent;
  plan: Plan;
  existing: boolean;
  save: (e: PlanEvent) => Promise<void>;
  remove: () => Promise<void>;
  updatePlan: (next: Plan) => Promise<void>;
}) {
  const [e, set] = useState(event),
    [error, fail] = useState(""),
    [busy, setBusy] = useState(false),
    [addingCat, setAddingCat] = useState(false),
    [newCatName, setNewCatName] = useState(""),
    [newCatColor, setNewCatColor] = useState(
      () => palette[plan.categories.length % palette.length],
    );
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (v) {
      fail(String(v));
    } finally {
      setBusy(false);
    }
  }
  async function addCategory() {
    const name = newCatName.trim();
    if (!name) {
      fail("Enter a category name.");
      return;
    }
    const created = {
      id: crypto.randomUUID(),
      name,
      color: newCatColor,
      hidden: false,
    };
    await run(async () => {
      await updatePlan({
        ...plan,
        categories: [...plan.categories, created],
      });
      set((cur) => ({ ...cur, category: created.id }));
      setAddingCat(false);
      setNewCatName("");
      fail("");
    });
  }
  async function deleteCategory() {
    if (plan.categories.length <= 1) return;
    const remaining = plan.categories.filter((c) => c.id !== e.category);
    const fallbackId = remaining[0].id;
    await run(async () => {
      await updatePlan({
        ...plan,
        categories: remaining,
        events: plan.events.map((ev) =>
          ev.category === e.category ? { ...ev, category: fallbackId } : ev,
        ),
      });
      set((cur) => ({ ...cur, category: fallbackId }));
      fail("");
    });
  }
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!e.title.trim()) {
          fail("Enter an event title.");
          return;
        }
        void run(() => save({ ...e, title: e.title.trim() }));
      }}
    >
      <fieldset disabled={busy}>
        <input
          className="titlefield"
          autoFocus
          aria-label="Event title"
          placeholder="Event title"
          required
          maxLength={240}
          value={e.title}
          onChange={(v) => set({ ...e, title: v.target.value })}
        />
        <div className="pair">
          <label>
            Start date
            <input
              required
              type="date"
              min="0001-01-01"
              max="9999-12-31"
              value={e.start}
              onChange={(v) =>
                set({
                  ...e,
                  start: v.target.value,
                  end: v.target.value > e.end ? v.target.value : e.end,
                })
              }
            />
          </label>
          <label>
            End date
            <input
              required
              type="date"
              min={e.start}
              max="9999-12-31"
              value={e.end}
              onChange={(v) => set({ ...e, end: v.target.value })}
            />
          </label>
        </div>
        <div className="catfield">
          <label>
            Category
            <div className="catselect">
              <select
                value={e.category}
                onChange={(v) => set({ ...e, category: v.target.value })}
              >
                {plan.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="outline"
                title="Add category"
                aria-label="Add category"
                onClick={() => {
                  setNewCatColor(
                    palette[plan.categories.length % palette.length],
                  );
                  setNewCatName("");
                  setAddingCat((v) => !v);
                  fail("");
                }}
              >
                <Plus size={14} />
              </button>
              <button
                type="button"
                className="delete"
                title={
                  plan.categories.length <= 1
                    ? "At least one category is required"
                    : "Delete selected category"
                }
                aria-label="Delete selected category"
                disabled={plan.categories.length <= 1}
                onClick={() => void deleteCategory()}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </label>
          {addingCat && (
            <div className="catadd">
              <input
                type="color"
                aria-label="New category color"
                value={newCatColor}
                onChange={(ev) => setNewCatColor(ev.target.value)}
              />
              <input
                aria-label="New category name"
                placeholder="Category name"
                maxLength={80}
                value={newCatName}
                onChange={(ev) => setNewCatName(ev.target.value)}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter") {
                    ev.preventDefault();
                    ev.stopPropagation();
                    void addCategory();
                  } else if (ev.key === "Escape") {
                    ev.preventDefault();
                    ev.stopPropagation();
                    setAddingCat(false);
                  }
                }}
              />
              <button
                type="button"
                className="outline"
                onClick={() => void addCategory()}
              >
                Add
              </button>
              <button
                type="button"
                title="Cancel"
                aria-label="Cancel adding category"
                onClick={() => setAddingCat(false)}
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>
        <div className="colors">
          <span>Color</span>
          <button
            type="button"
            className={!e.color ? "chip active" : "chip"}
            onClick={() => set({ ...e, color: null })}
          >
            Category
          </button>
          {palette.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={"Use " + c}
              className="swatch"
              style={{ background: c }}
              onClick={() => set({ ...e, color: c })}
            >
              {e.color === c && <Check size={12} />}
            </button>
          ))}
          <input
            type="color"
            title="Custom event color"
            aria-label="Custom event color"
            value={
              e.color ??
              plan.categories.find((c) => c.id === e.category)?.color ??
              plan.categories[0]?.color ??
              palette[0]
            }
            onChange={(v) => set({ ...e, color: v.target.value })}
          />
        </div>
        <label>
          Notes
          <textarea
            rows={2}
            placeholder="Optional"
            value={e.notes}
            onChange={(v) => set({ ...e, notes: v.target.value })}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          {existing && (
            <button
              type="button"
              className="delete"
              title="Delete event"
              onClick={() => void run(remove)}
            >
              <Trash2 size={15} />
              Delete
            </button>
          )}
          <button className="primary">
            {existing ? "Save changes" : "Add event"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
export function Settings({
  plan,
  save,
}: {
  plan: Plan;
  save: (v: Plan) => Promise<void>;
}) {
  const [draft, set] = useState(plan),
    [restore, setRestore] = useState<Plan | null>(null),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  const catListRef = useRef<HTMLDivElement>(null);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setMsg(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset disabled={busy}>
      <label>
        Appearance
        <select
          value={draft.theme}
          onChange={(e) => set({ ...draft, theme: e.target.value as Theme })}
        >
          {["system", "light", "dark"].map((v) => (
            <option value={v} key={v}>
              {v[0].toUpperCase() + v.slice(1)}
            </option>
          ))}
        </select>
      </label>
      <div className="subhead">
        <h3>Categories</h3>
        <button
          type="button"
          className="outline addcat"
          title="Add category"
          onClick={() => {
            set({
              ...draft,
              categories: [
                ...draft.categories,
                {
                  id: crypto.randomUUID(),
                  name: "New category",
                  color: palette[draft.categories.length % palette.length],
                  hidden: false,
                },
              ],
            });
            requestAnimationFrame(() => {
              const list = catListRef.current;
              if (list) list.scrollTop = list.scrollHeight;
              const inputs = list?.querySelectorAll<HTMLInputElement>(
                'input[aria-label="Category name"]',
              );
              const last = inputs?.[inputs.length - 1];
              last?.focus();
              last?.select();
            });
          }}
        >
          <Plus size={14} />
          Add category
        </button>
      </div>
      <div className="catlist" ref={catListRef}>
        {draft.categories.map((c) => (
          <div className="catrow" key={c.id}>
            <input
              type="color"
              aria-label={"Color for " + c.name}
              value={c.color}
              onChange={(e) =>
                set({
                  ...draft,
                  categories: draft.categories.map((x) =>
                    x.id === c.id ? { ...x, color: e.target.value } : x,
                  ),
                })
              }
            />
            <input
              aria-label="Category name"
              value={c.name}
              onChange={(e) =>
                set({
                  ...draft,
                  categories: draft.categories.map((x) =>
                    x.id === c.id ? { ...x, name: e.target.value } : x,
                  ),
                })
              }
            />
            <button
              type="button"
              className="delete"
              title={
                draft.categories.length === 1
                  ? "At least one category is required"
                  : "Delete " + c.name
              }
              disabled={draft.categories.length === 1}
              onClick={() => {
                const categories = draft.categories.filter(
                  (x) => x.id !== c.id,
                );
                const movedCount = draft.events.filter(
                  (e) => e.category === c.id,
                ).length;
                set({
                  ...draft,
                  categories,
                  events: draft.events.map((e) =>
                    e.category === c.id
                      ? { ...e, category: categories[0].id }
                      : e,
                  ),
                });
                setMsg(
                  movedCount
                    ? "Events from " +
                        c.name +
                        " will move to " +
                        categories[0].name +
                        "."
                    : "Deleted " + c.name + ".",
                );
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
      <h3>Local backup</h3>
      {!isTauri() && (
        <p className="storage-note">
          Calendar data stays in this browser profile. The hosting site does not
          receive it.
        </p>
      )}
      <div className="backup">
        <button
          type="button"
          className="outline"
          onClick={() =>
            void run(async () => {
              if (await exportBackup())
                setMsg("Saved a backup of your current calendar.");
            })
          }
        >
          <Download />
          Export JSON
        </button>
        <button
          type="button"
          className="outline"
          onClick={() =>
            void run(async () =>
              setRestore(await readBackup()),
            )
          }
        >
          <Upload />
          Restore JSON
        </button>
      </div>
      {restore && (
        <div className="confirm">
          Replace the current calendar with {restore.events.length} events and{" "}
          {restore.categories.length} categories?
          <div className="actions">
            <button type="button" onClick={() => setRestore(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="outline"
              onClick={() => void run(() => save(restore))}
            >
              Restore backup
            </button>
          </div>
        </div>
      )}
      {msg && <p role="status">{msg}</p>}
      <div className="actions">
        <button
          type="button"
          className="primary"
          onClick={() => {
            if (draft.categories.some((c) => !c.name.trim())) {
              setMsg("Enter a name for every category.");
              return;
            }
            void run(() =>
              save({
                ...draft,
                categories: draft.categories.map((c) => ({
                  ...c,
                  name: c.name.trim(),
                })),
              }),
            );
          }}
        >
          Save settings
        </button>
      </div>
    </fieldset>
  );
}
