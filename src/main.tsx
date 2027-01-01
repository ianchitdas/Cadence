import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  SlidersHorizontal,
  Sun,
  Moon,
  Monitor,
  Clock,
  Minus,
  Square,
  Copy,
  X,
} from "lucide-react";

import "./style.css";
import logo from "../icon.png";
import Calendar from "./YearWall";
import { Editor, Dialog, Settings } from "./Dialogs";
import { iso, localToday, pretty } from "./calendar";
import type { Plan, PlanEvent, Snapshot, Point, Theme } from "./model";
import { loadSnapshot, saveChange } from "./persistence";
type State = Snapshot & { undo: boolean; redo: boolean };
type Modal =
  | { kind: "event"; e: PlanEvent; point?: Point }
  | { kind: "list"; date: string; point: Point }
  | { kind: "settings" };
function App() {
  const [state, setState] = useState<State | null>(null),
    [today, setToday] = useState(localToday),
    [year, setYear] = useState(new Date().getFullYear()),
    [focus, setFocus] = useState(false),
    [maximized, setMaximized] = useState(true),
    [modal, setModal] = useState<Modal | null>(null),
    [selected, select] = useState<string | null>(null),
    [error, fail] = useState("");
  const locked = useRef(false);
  const plan = state?.plan;
  async function load() {
    try {
      setState(await loadSnapshot());
      fail("");
    } catch (e) {
      fail(String(e));
    }
  }
  useEffect(() => {
    void load();
    const timer = setInterval(() => setToday(localToday()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!isTauri()) return;
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;
    void win
      .isMaximized()
      .then(setMaximized)
      .catch(() => {});
    void win
      .onResized(() => {
        void win
          .isMaximized()
          .then(setMaximized)
          .catch(() => {});
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, []);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    function sync() {
      document.documentElement.dataset.theme =
        plan?.theme === "system" || !plan
          ? mq.matches
            ? "dark"
            : "light"
          : plan.theme;
    }
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [plan?.theme]);
  async function commit(action: string, next?: Plan) {
    if (!state || locked.current) throw Error("Another edit is being saved.");
    locked.current = true;
    try {
      setState(
        await saveChange(state.revision, next, action),
      );
      fail("");
    } catch (e) {
      await load();
      if (String(e).includes("another window")) {
        setModal(null);
        fail(
          "Another window changed this calendar. The latest version is now open.",
        );
      }
      throw e;
    } finally {
      locked.current = false;
    }
  }
  const go = (n: number) => setYear((y) => Math.min(9999, Math.max(1, y + n)));
  function create(a = today, b = a, point?: Point) {
    if (!plan) return;
    setModal({
      kind: "event",
      point,
      e: {
        id: crypto.randomUUID(),
        title: "",
        start: a,
        end: b,
        category: plan.categories[0].id,
        color: null,
        notes: "",
      },
    });
  }
  function newEvent() {
    const a = year === Number(today.slice(0, 4)) ? today : iso(year, 0, 1);
    create(a);
  }
  function edit(e: PlanEvent, point: Point) {
    select(e.id);
    setModal({ kind: "event", e, point });
  }
  async function save(e: PlanEvent) {
    if (!plan) return;
    const exists = plan.events.some((x) => x.id === e.id);
    await commit("save", {
      ...plan,
      events: exists
        ? plan.events.map((x) => (x.id === e.id ? e : x))
        : [...plan.events, e],
    });
    select(e.id);
    setModal(null);
  }
  async function remove(id: string) {
    if (!plan) return;
    await commit("save", {
      ...plan,
      events: plan.events.filter((e) => e.id !== id),
    });
    select(null);
    setModal(null);
  }
  function jump() {
    setYear(Number(today.slice(0, 4)));
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLButtonElement>('[data-date="' + today + '"]')
        ?.focus(),
    );
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (modal) setModal(null);
        else if (focus) setFocus(false);
        else select(null);
        return;
      }
      if (
        !state ||
        modal ||
        e.repeat ||
        (e.target instanceof HTMLElement &&
          e.target.closest("input,textarea,select,[contenteditable=true]"))
      )
        return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") {
        e.preventDefault();
        if (e.shiftKey ? state.redo : state.undo)
          void commit(e.shiftKey ? "redo" : "undo").catch((v) =>
            fail(String(v)),
          );
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      switch (k) {
        case "n":
          newEvent();
          break;
        case "t":
          jump();
          break;
        case "f":
          setFocus(!focus);
          break;
        case "arrowleft":
          go(-1);
          break;
        case "arrowright":
          go(1);
          break;
        case "delete":
          if (selected) void remove(selected).catch((v) => fail(String(v)));
          break;
        default:
          return;
      }
      e.preventDefault();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  if (!state || !plan)
    return (
      <div className="loading">
        <img src={logo} alt="" />
        <h1>Cadence</h1>
        {error ? (
          <>
            <p>
              Unable to open the local calendar. Try reloading Cadence.
            </p>
            <small>{error}</small>
            <button className="outline" onClick={load}>
              Retry
            </button>
          </>
        ) : (
          <p>Opening calendar…</p>
        )}
      </div>
    );
  const visible = plan.events;
  const theme =
    plan.theme === "dark" ? (
      <Moon />
    ) : plan.theme === "light" ? (
      <Sun />
    ) : (
      <Monitor />
    );
  const nextTheme: Theme =
    plan.theme === "system"
      ? "light"
      : plan.theme === "light"
        ? "dark"
        : "system";
  return (
    <main className={focus ? "focus" : ""}>
      {!focus && (
        <nav data-tauri-drag-region>
          <div className="wordmark" data-tauri-drag-region>
            <img src={logo} alt="" data-tauri-drag-region />
            Cadence
          </div>
          <div className="yearnav" data-tauri-drag-region>
            <button
              title="Previous year"
              disabled={year === 1}
              onClick={() => go(-1)}
            >
              <ChevronLeft />
            </button>
            <strong data-tauri-drag-region>{year}</strong>
            <button
              title="Next year"
              disabled={year === 9999}
              onClick={() => go(1)}
            >
              <ChevronRight />
            </button>
            <button className="outline todaybtn" onClick={jump}>
              Today
            </button>
          </div>
          <div className="dragspacer" data-tauri-drag-region />
          <div className="controls">
            <button className="primary" onClick={newEvent}>
              <Plus />
              Add event
            </button>
            <button
              title={"Theme: " + plan.theme + " · switch to " + nextTheme}
              onClick={() =>
                void commit("save", { ...plan, theme: nextTheme }).catch((v) =>
                  fail(String(v)),
                )
              }
            >
              {theme}
            </button>
            <button
              title="Focus mode (F)"
              aria-label="Focus mode"
              onClick={() => setFocus(true)}
            >
              <Clock />
            </button>
            <button
              title="Settings"
              onClick={() => setModal({ kind: "settings" })}
            >
              <SlidersHorizontal />
            </button>
            {isTauri() && (
              <div className="wincontrols">
                <button
                  className="winbtn min"
                  title="Minimize"
                  aria-label="Minimize"
                  onClick={() => void getCurrentWindow().minimize()}
                >
                  <Minus />
                </button>
                <button
                  className="winbtn max"
                  title={maximized ? "Restore" : "Maximize"}
                  aria-label={maximized ? "Restore" : "Maximize"}
                  onClick={() => void getCurrentWindow().toggleMaximize()}
                >
                  {maximized ? <Copy /> : <Square />}
                </button>
                <button
                  className="winbtn close"
                  title="Close"
                  aria-label="Close"
                  onClick={() => void getCurrentWindow().close()}
                >
                  <X />
                </button>
              </div>
            )}
          </div>
        </nav>
      )}
      <div className="sheet">
        <Calendar
          year={year}
          today={today}
          events={visible}
          categories={plan.categories}
          selected={selected}
          create={create}
          edit={edit}
          change={(e) => void save(e).catch((v) => fail(String(v)))}
          list={(date, point) => setModal({ kind: "list", date, point })}
        />
      </div>
      {error && (
        <div className="warning" role="alert">
          {error}
          <button title="Dismiss" onClick={() => fail("")}>
            <X />
          </button>
        </div>
      )}
      {modal?.kind === "event" && (
        <Dialog
          key={modal.e.id}
          title={
            plan.events.some((e) => e.id === modal.e.id)
              ? "Edit event"
              : "New event"
          }
          point={modal.point}
          close={() => setModal(null)}
        >
          <Editor
            event={modal.e}
            existing={plan.events.some((e) => e.id === modal.e.id)}
            plan={plan}
            save={save}
            remove={() => remove(modal.e.id)}
            updatePlan={(next) => commit("save", next)}
          />
        </Dialog>
      )}
      {modal?.kind === "settings" && (
        <Dialog title="Settings" close={() => setModal(null)}>
          <Settings
            plan={plan}
            save={async (next) => {
              await commit("save", next);
              setModal(null);
            }}
          />
        </Dialog>
      )}
      {modal?.kind === "list" && (
        <Dialog
          title={pretty(modal.date)}
          point={modal.point}
          close={() => setModal(null)}
        >
          {visible
            .filter((e) => e.start <= modal.date && e.end >= modal.date)
            .map((e) => (
              <button
                className="listitem"
                key={e.id}
                onClick={() => edit(e, modal.point)}
              >
                {e.title}
              </button>
            ))}
          <button
            className="outline"
            onClick={() => create(modal.date, modal.date, modal.point)}
          >
            <Plus />
            New event
          </button>
        </Dialog>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
