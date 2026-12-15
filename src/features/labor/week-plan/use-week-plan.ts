/**
 * Data of the weekly plan: the items of the week shown and of the weeks around it (one read,
 * see `fetchWindow`) and the writes.
 *
 * Every change is saved as it is made, there is no draft: a tap (result, reason, worker) at
 * once, typing after a short pause or when the field is left. The screen changes first; if a
 * save fails the user is told and the server's version is read again.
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
  deleteWeekPlanItem,
  updateWeekPlanItem,
  useWeekPlanItems,
  weekPlanKeys,
} from "./week-plan-api";
import type {
  CreateWeekPlanItemPayload,
  UpdateWeekPlanItemPayload,
  WeekPlanItem,
} from "./week-plan-types";

/** How long after the last keystroke a typed change is sent. */
export const TYPING_PAUSE_MS = 700;

type Overlay = Record<string, UpdateWeekPlanItemPayload>;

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
  const query = useWeekPlanItems(projectId, from, to);
  useRefetchOnFocus(query.refetch);

  const onSaveErrorRef = useRef(onSaveError);
  useEffect(() => {
    onSaveErrorRef.current = onSaveError;
  }, [onSaveError]);

  const [overlay, setOverlay] = useState<Overlay>({});
  const items = useMemo(
    () =>
      (query.data ?? []).map((item) =>
        overlay[item.id] ? { ...item, ...overlay[item.id] } : item,
      ),
    [query.data, overlay],
  );
  const status: "loading" | "ready" | "error" =
    query.data !== undefined ? "ready" : query.isError ? "error" : "loading";

  // ---- The cached reads of this project (the week shown and any other week visited) ----

  const everyWindow = useMemo(() => weekPlanKeys.all(projectId), [projectId]);
  /** Rewrites every cached window; `change` gets the window's bounds from its key. */
  const rewrite = useCallback(
    (
      change: (
        cached: WeekPlanItem[],
        window: { from: string; to: string },
      ) => WeekPlanItem[],
    ) => {
      for (const [key, cached] of queryClient.getQueriesData<WeekPlanItem[]>({
        queryKey: everyWindow,
      })) {
        if (!cached) continue;
        queryClient.setQueryData<WeekPlanItem[]>(
          key,
          change(cached, { from: String(key[3]), to: String(key[4]) }),
        );
      }
    },
    [queryClient, everyWindow],
  );
  /** The server's version of one item, in every window that holds its day. */
  const store = useCallback(
    (saved: WeekPlanItem) =>
      rewrite((cached, window) => {
        const others = cached.filter((item) => item.id !== saved.id);
        return saved.date >= window.from && saved.date <= window.to
          ? [...others, saved]
          : others;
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

  const pendingRef = useRef(new Map<string, UpdateWeekPlanItemPayload>());
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const chainsRef = useRef(new Map<string, Promise<void>>());
  const inFlightRef = useRef(0);
  const [unsaved, setUnsaved] = useState(0);
  const syncUnsaved = useCallback(
    () => setUnsaved(pendingRef.current.size + inFlightRef.current),
    [],
  );
  /** Keeps over an item only what is still waiting to be sent. */
  const dropConfirmed = useCallback((id: string) => {
    setOverlay((current) => {
      const waiting = pendingRef.current.get(id);
      if (!waiting && !(id in current)) return current;
      const next = { ...current };
      if (waiting) next[id] = waiting;
      else delete next[id];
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

  /** Send what is waiting for one item, after any save of that item still on its way. */
  const send = useCallback(
    (id: string): Promise<void> => {
      const timer = timersRef.current.get(id);
      if (timer) {
        clearTimeout(timer);
        timersRef.current.delete(id);
      }
      const previous = chainsRef.current.get(id) ?? Promise.resolve();
      const next = previous.then(async () => {
        const body = pendingRef.current.get(id);
        if (!body) return;
        pendingRef.current.delete(id);
        inFlightRef.current += 1;
        syncUnsaved();
        try {
          store(await updateWeekPlanItem(projectId, id, body));
          settle();
        } catch (error) {
          failed(error);
        } finally {
          dropConfirmed(id);
          inFlightRef.current -= 1;
          syncUnsaved();
        }
      });
      chainsRef.current.set(id, next);
      return next;
    },
    [projectId, store, settle, failed, dropConfirmed, syncUnsaved],
  );

  /**
   * Change an item: on screen at once, then saved. `typing` waits for a pause (or for
   * `commitItem`), so a sentence is one request, not one per letter.
   */
  const editItem = useCallback(
    (
      id: string,
      changes: UpdateWeekPlanItemPayload,
      mode: "now" | "typing" = "now",
    ) => {
      setOverlay((current) => ({
        ...current,
        [id]: { ...current[id], ...changes },
      }));
      pendingRef.current.set(id, { ...pendingRef.current.get(id), ...changes });
      syncUnsaved();
      if (mode === "now") {
        void send(id);
        return;
      }
      const timer = timersRef.current.get(id);
      if (timer) clearTimeout(timer);
      timersRef.current.set(
        id,
        setTimeout(() => void send(id), TYPING_PAUSE_MS),
      );
    },
    [send, syncUnsaved],
  );

  /** Save now what was typed on one item (the field was left). */
  const commitItem = useCallback(
    (id: string) => {
      if (pendingRef.current.has(id)) void send(id);
    },
    [send],
  );

  /** Save everything still waiting, and wait for the saves on their way. */
  const flush = useCallback(async () => {
    await Promise.all([...pendingRef.current.keys()].map((id) => send(id)));
    await Promise.all([...chainsRef.current.values()]);
  }, [send]);

  // Leaving the tab: what was typed in the last instant is still sent.
  useEffect(() => {
    const pending = pendingRef.current;
    return () => {
      for (const id of [...pending.keys()]) void send(id);
    };
  }, [send]);

  const addItem = useCallback(
    async (
      payload: CreateWeekPlanItemPayload,
    ): Promise<WeekPlanItem | null> => {
      inFlightRef.current += 1;
      syncUnsaved();
      try {
        const created = await createWeekPlanItem(projectId, payload);
        store(created);
        settle();
        return created;
      } catch (error) {
        failed(error);
        return null;
      } finally {
        inFlightRef.current -= 1;
        syncUnsaved();
      }
    },
    [projectId, store, settle, failed, syncUnsaved],
  );

  const removeItem = useCallback(
    async (id: string): Promise<boolean> => {
      const timer = timersRef.current.get(id);
      if (timer) clearTimeout(timer);
      timersRef.current.delete(id);
      pendingRef.current.delete(id);
      const without = () =>
        rewrite((cached) => cached.filter((item) => item.id !== id));
      without();
      inFlightRef.current += 1;
      syncUnsaved();
      try {
        // A save of this item still on its way must land before the delete.
        await chainsRef.current.get(id);
        await deleteWeekPlanItem(projectId, id);
        without();
        settle();
        return true;
      } catch (error) {
        failed(error);
        return false;
      } finally {
        dropConfirmed(id);
        inFlightRef.current -= 1;
        syncUnsaved();
      }
    },
    [projectId, rewrite, settle, failed, dropConfirmed, syncUnsaved],
  );

  /**
   * Carry unfinished jobs to another day: one new item each, linked to the old one by
   * `carried_from`. The old items are left as they are. Returns how many were created.
   */
  const carryItems = useCallback(
    async (sources: WeekPlanItem[], date: string): Promise<number> => {
      let created = 0;
      // One after the other, so they keep their order on the day.
      for (const source of sources) {
        const item = await addItem({
          date,
          planned: source.planned,
          // In the new week it is a planned job; only one without a text stays "unplanned"
          // (the API asks for a text otherwise).
          unplanned: !source.planned.trim(),
          worker_ids: source.worker_ids,
          carried_from: source.id,
        });
        if (!item) break;
        created += 1;
      }
      return created;
    },
    [addItem],
  );

  const reload = useCallback(() => void query.refetch(), [query]);

  return {
    items,
    status,
    reload,
    saving: unsaved > 0,
    editItem,
    commitItem,
    flush,
    addItem,
    removeItem,
    carryItems,
  };
}

export type WeekPlanData = ReturnType<typeof useWeekPlan>;
