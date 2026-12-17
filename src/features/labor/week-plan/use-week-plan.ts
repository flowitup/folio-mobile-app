/**
 * Data of the weekly plan: the tasks with a day in the week shown (each with all its days,
 * one read, see `fetchWindow`) and the writes.
 *
 * Every change on the board is saved as it is made, there is no draft: a tap (rating, reason,
 * done) at once, a typed quantity or note after a short pause or when the field is left. The
 * screen changes first; if a save fails the user is told and the server's version is read
 * again. Only the task form (name, quantity, days…) is filled first and saved with its button.
 *
 * The query cache holds what the server said. What is typed or tapped and not confirmed yet
 * lives in an overlay drawn over it, so a background re-read (focus, pull to refresh) never
 * wipes a change that is still on its way.
 */

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { fetchWindow } from "@/lib/labor/week-plan";
import { useRefetchOnFocus } from "@/lib/query/use-refetch-on-focus";

import {
  createWeekPlanItem,
  deleteWeekPlanEntry,
  deleteWeekPlanItem,
  putWeekPlanEntry,
  shiftWeekPlanItem,
  updateWeekPlanItem,
  useWeekPlanWindow,
  weekPlanKeys,
} from "./week-plan-api";
import type { WeekPlanWindow } from "./week-plan-api";
import type {
  CreateWeekPlanItemPayload,
  UpdateWeekPlanItemPayload,
  WeekPlanEntryPayload,
  WeekPlanItem,
} from "./week-plan-types";

/** How long after the last keystroke a typed change is sent. */
export const TYPING_PAUSE_MS = 700;

type Changes = UpdateWeekPlanItemPayload | WeekPlanEntryPayload;
/** What waits per target: a task ("<id>") or one day of it ("<id>@<day>"). */
type Overlay = Record<string, Changes>;

const NO_ITEMS: WeekPlanItem[] = [];
const NO_GROUPS: string[] = [];

const entryKey = (id: string, day: string) => `${id}@${day}`;
const taskOf = (key: string) => key.split("@")[0];

/** `item` with what is still on its way drawn over it. */
function withOverlay(item: WeekPlanItem, overlay: Overlay): WeekPlanItem {
  let next = item;
  const own = overlay[item.id] as UpdateWeekPlanItemPayload | undefined;
  if (own) next = { ...next, ...own };
  if (item.entries.some((entry) => entryKey(item.id, entry.date) in overlay))
    next = {
      ...next,
      entries: next.entries.map((entry) => {
        const changes = overlay[entryKey(item.id, entry.date)];
        return changes
          ? { ...entry, ...(changes as WeekPlanEntryPayload) }
          : entry;
      }),
    };
  return next;
}

interface Options {
  projectId: string;
  /** Monday (YYYY-MM-DD) of the week shown. */
  weekStart: string;
  /** A write failed: tell the user. */
  onSaveError: (error: unknown) => void;
}

export function useWeekPlan({ projectId, weekStart, onSaveError }: Options) {
  const queryClient = useQueryClient();
  const { from, to } = useMemo(() => fetchWindow(weekStart), [weekStart]);
  const query = useWeekPlanWindow(projectId, from, to);
  useRefetchOnFocus(query.refetch);

  const onSaveErrorRef = useRef(onSaveError);
  useEffect(() => {
    onSaveErrorRef.current = onSaveError;
  }, [onSaveError]);

  const [overlay, setOverlay] = useState<Overlay>({});
  const serverItems = query.data?.items ?? NO_ITEMS;
  const items = useMemo(
    () => serverItems.map((item) => withOverlay(item, overlay)),
    [serverItems, overlay],
  );
  const groups = query.data?.groups ?? NO_GROUPS;
  const status: "loading" | "ready" | "error" =
    query.data !== undefined ? "ready" : query.isError ? "error" : "loading";

  // ---- The cached reads of this project (the week shown and any other week visited) ----

  const everyWindow = useMemo(() => weekPlanKeys.all(projectId), [projectId]);
  /** Rewrites every cached window; `change` gets the window's bounds from its key. */
  const rewrite = useCallback(
    (
      change: (
        cached: WeekPlanWindow,
        window: { from: string; to: string },
      ) => WeekPlanWindow,
    ) => {
      for (const [key, cached] of queryClient.getQueriesData<WeekPlanWindow>({
        queryKey: everyWindow,
      })) {
        if (!cached) continue;
        queryClient.setQueryData<WeekPlanWindow>(
          key,
          change(cached, { from: String(key[3]), to: String(key[4]) }),
        );
      }
    },
    [queryClient, everyWindow],
  );
  /** The server's version of one task, in every window that holds one of its days. */
  const store = useCallback(
    (saved: WeekPlanItem) =>
      rewrite((cached, window) => {
        const inWindow = saved.entries.some(
          (entry) => entry.date >= window.from && entry.date <= window.to,
        );
        const known = cached.items.some((item) => item.id === saved.id);
        const items = !inWindow
          ? cached.items.filter((item) => item.id !== saved.id)
          : known
            ? cached.items.map((item) => (item.id === saved.id ? saved : item))
            : [...cached.items, saved];
        // A group the user just added is offered again.
        const groups =
          saved.group && !cached.groups.includes(saved.group)
            ? [...cached.groups, saved.group]
            : cached.groups;
        return { items, groups };
      }),
    [rewrite],
  );
  /**
   * A read that started before a write landed may answer with the older version and put it
   * back over what was just stored: read again, so the last answer is from after the write.
   */
  const settle = useCallback(() => {
    if (queryClient.isFetching({ queryKey: everyWindow }) > 0)
      void queryClient.invalidateQueries({ queryKey: everyWindow });
  }, [queryClient, everyWindow]);

  // ---- Writes ----

  const pendingRef = useRef(new Map<string, Changes>());
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const chainsRef = useRef(new Map<string, Promise<void>>());
  const inFlightRef = useRef(0);
  const [unsaved, setUnsaved] = useState(0);
  const syncUnsaved = useCallback(
    () => setUnsaved(pendingRef.current.size + inFlightRef.current),
    [],
  );
  /** Keeps over a target only what is still waiting to be sent. */
  const dropConfirmed = useCallback((key: string) => {
    setOverlay((current) => {
      const waiting = pendingRef.current.get(key);
      if (!waiting && !(key in current)) return current;
      const next = { ...current };
      if (waiting) next[key] = waiting;
      else delete next[key];
      return next;
    });
  }, []);

  const failed = useCallback(
    (error: unknown) => {
      onSaveErrorRef.current(error);
      void queryClient.invalidateQueries({ queryKey: everyWindow });
    },
    [queryClient, everyWindow],
  );

  /** Run one write, counted as "saving"; a failure tells the user and reads the server again. */
  const run = useCallback(
    async <T>(write: () => Promise<T>): Promise<T | null> => {
      inFlightRef.current += 1;
      syncUnsaved();
      try {
        return await write();
      } catch (error) {
        failed(error);
        return null;
      } finally {
        inFlightRef.current -= 1;
        syncUnsaved();
      }
    },
    [failed, syncUnsaved],
  );

  /** Put the server's version of a task on screen (after a write that answers with it). */
  const accept = useCallback(
    (saved: WeekPlanItem | null): WeekPlanItem | null => {
      if (saved) {
        store(saved);
        settle();
      }
      return saved;
    },
    [store, settle],
  );

  /** Send what is waiting for one target, after any save of that target still on its way. */
  const send = useCallback(
    (key: string): Promise<void> => {
      const timer = timersRef.current.get(key);
      if (timer) {
        clearTimeout(timer);
        timersRef.current.delete(key);
      }
      const previous = chainsRef.current.get(key) ?? Promise.resolve();
      const next = previous.then(async () => {
        const body = pendingRef.current.get(key);
        if (!body) return;
        pendingRef.current.delete(key);
        const [id, day] = key.split("@");
        accept(
          await run(() =>
            day
              ? putWeekPlanEntry(
                  projectId,
                  id,
                  day,
                  body as WeekPlanEntryPayload,
                )
              : updateWeekPlanItem(
                  projectId,
                  id,
                  body as UpdateWeekPlanItemPayload,
                ),
          ),
        );
        dropConfirmed(key);
      });
      chainsRef.current.set(key, next);
      return next;
    },
    [projectId, run, accept, dropConfirmed],
  );

  const queue = useCallback(
    (key: string, changes: Changes, mode: "now" | "typing") => {
      setOverlay((current) => ({
        ...current,
        [key]: { ...current[key], ...changes },
      }));
      pendingRef.current.set(key, {
        ...pendingRef.current.get(key),
        ...changes,
      });
      syncUnsaved();
      if (mode === "now") {
        void send(key);
        return;
      }
      const timer = timersRef.current.get(key);
      if (timer) clearTimeout(timer);
      timersRef.current.set(
        key,
        setTimeout(() => void send(key), TYPING_PAUSE_MS),
      );
    },
    [send, syncUnsaved],
  );

  /** Change or rate a task: on screen at once, then saved. */
  const editItem = useCallback(
    (
      id: string,
      changes: UpdateWeekPlanItemPayload,
      mode: "now" | "typing" = "now",
    ) => queue(id, changes, mode),
    [queue],
  );

  /**
   * Log one day of a task (quantity, reason, note): on screen at once, then saved. `typing`
   * waits for a pause (or for `commit`), so a number is one request, not one per digit.
   */
  const logEntry = useCallback(
    (
      id: string,
      day: string,
      changes: WeekPlanEntryPayload,
      mode: "now" | "typing" = "now",
    ) => queue(entryKey(id, day), changes, mode),
    [queue],
  );

  /** Save now what was typed on a task or on one of its days (the field was left). */
  const commit = useCallback(
    (id: string, day?: string) => {
      const key = day ? entryKey(id, day) : id;
      if (pendingRef.current.has(key)) void send(key);
    },
    [send],
  );

  /** Save everything still waiting, and wait for the saves on their way. */
  const flush = useCallback(async () => {
    await Promise.all([...pendingRef.current.keys()].map((key) => send(key)));
    await Promise.all([...chainsRef.current.values()]);
  }, [send]);

  // Leaving the tab: what was typed in the last instant is still sent.
  useEffect(() => {
    const pending = pendingRef.current;
    return () => {
      for (const key of [...pending.keys()]) void send(key);
    };
  }, [send]);

  /** The saves of one task (and of its days) still on their way. */
  const savesOf = useCallback(
    (id: string) =>
      Promise.all(
        [...chainsRef.current.entries()]
          .filter(([key]) => taskOf(key) === id)
          .map(([, chain]) => chain),
      ),
    [],
  );

  const addItem = useCallback(
    async (payload: CreateWeekPlanItemPayload) =>
      accept(await run(() => createWeekPlanItem(projectId, payload))),
    [projectId, run, accept],
  );

  /** Save the task form: one request, and the server's version comes back on screen. */
  const saveItem = useCallback(
    async (id: string, changes: UpdateWeekPlanItemPayload) => {
      await savesOf(id);
      return accept(
        await run(() => updateWeekPlanItem(projectId, id, changes)),
      );
    },
    [projectId, run, accept, savesOf],
  );

  const removeItem = useCallback(
    async (id: string): Promise<boolean> => {
      for (const key of [...pendingRef.current.keys()]) {
        if (taskOf(key) !== id) continue;
        const timer = timersRef.current.get(key);
        if (timer) clearTimeout(timer);
        timersRef.current.delete(key);
        pendingRef.current.delete(key);
      }
      const without = () =>
        rewrite((cached) => ({
          ...cached,
          items: cached.items.filter((item) => item.id !== id),
        }));
      without();
      const done = await run(async () => {
        // Saves of this task still on their way must land before the delete.
        await savesOf(id);
        await deleteWeekPlanItem(projectId, id);
        return true;
      });
      if (done) {
        without();
        settle();
      }
      setOverlay((current) => {
        const keys = Object.keys(current).filter((key) => taskOf(key) === id);
        if (keys.length === 0) return current;
        const next = { ...current };
        for (const key of keys) delete next[key];
        return next;
      });
      return done === true;
    },
    [projectId, rewrite, run, settle, savesOf],
  );

  /** "Thêm ngày": add a day to a task. */
  const addDay = useCallback(
    async (id: string, day: string) =>
      accept(await run(() => putWeekPlanEntry(projectId, id, day))),
    [projectId, run, accept],
  );

  /** Take a day off a task (what was logged on it goes with it). */
  const removeDay = useCallback(
    async (id: string, day: string) => {
      const key = entryKey(id, day);
      const timer = timersRef.current.get(key);
      if (timer) clearTimeout(timer);
      timersRef.current.delete(key);
      pendingRef.current.delete(key);
      await chainsRef.current.get(key);
      const saved = accept(
        await run(() => deleteWeekPlanEntry(projectId, id, day)),
      );
      dropConfirmed(key);
      return saved;
    },
    [projectId, run, accept, dropConfirmed],
  );

  /** Push the days of a task dated `fromDay` or later one working day on. */
  const shiftItem = useCallback(
    async (id: string, fromDay: string) => {
      await flush();
      return accept(await run(() => shiftWeekPlanItem(projectId, id, fromDay)));
    },
    [projectId, run, accept, flush],
  );

  const reload = useCallback(() => void query.refetch(), [query]);

  return {
    items,
    groups,
    status,
    reload,
    saving: unsaved > 0,
    editItem,
    logEntry,
    commit,
    flush,
    addItem,
    saveItem,
    removeItem,
    addDay,
    removeDay,
    shiftItem,
  };
}

export type WeekPlanData = ReturnType<typeof useWeekPlan>;
