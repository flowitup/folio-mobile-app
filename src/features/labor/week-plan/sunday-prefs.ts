/**
 * "Làm cả Chủ nhật": which weeks of a project show Sunday. The plan API keeps items, not
 * week settings, so the switch is remembered on this phone (the web keeps it in the browser
 * the same way). A week never switched shows Sunday when it has a job on that day.
 */

import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useRef, useState } from "react";

/** Monday (YYYY-MM-DD) of a week → Sunday shown or not. */
export type SundayPrefs = Record<string, boolean>;

/** Enough to cover half a year of weeks; older ones are dropped. */
export const SUNDAY_PREFS_MAX_WEEKS = 26;

/** Secure-store keys take letters, digits, ".", "-" and "_" only. */
export const sundayPrefsKey = (projectId: string) =>
  `folio.week-plan.sunday.${projectId.replace(/[^A-Za-z0-9._-]/g, "_")}`;

/** What was stored, or nothing when it is absent or not what this module wrote. */
export function parseSundayPrefs(raw: string | null | undefined): SundayPrefs {
  try {
    const parsed: unknown = JSON.parse(raw ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, boolean] =>
          /^\d{4}-\d{2}-\d{2}$/.test(entry[0]) && typeof entry[1] === "boolean",
      ),
    );
  } catch {
    return {};
  }
}

/** The text to store: the most recent weeks only. */
export function serializeSundayPrefs(prefs: SundayPrefs): string {
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(prefs)
        .sort(([a], [b]) => b.localeCompare(a))
        .slice(0, SUNDAY_PREFS_MAX_WEEKS),
    ),
  );
}

/**
 * The Sunday switches of one project: read once from the phone, then kept in state. A switch
 * works at once and for this visit even when the store cannot be written.
 */
export function useSundayPrefs(
  projectId: string,
): [SundayPrefs, (weekStart: string, on: boolean) => void] {
  const [state, setState] = useState<{ projectId: string; prefs: SundayPrefs }>(
    { projectId, prefs: {} },
  );
  useEffect(() => {
    let alive = true;
    SecureStore.getItemAsync(sundayPrefsKey(projectId))
      .then((raw) => {
        if (!alive) return;
        // What was switched before the read came back wins over what was stored.
        setState((current) => ({
          projectId,
          prefs: {
            ...parseSundayPrefs(raw),
            ...(current.projectId === projectId ? current.prefs : {}),
          },
        }));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [projectId]);

  const prefs = state.projectId === projectId ? state.prefs : EMPTY;
  const latest = useRef(prefs);
  useEffect(() => {
    latest.current = prefs;
  }, [prefs]);
  const setWeek = useCallback(
    (weekStart: string, on: boolean) => {
      const next = { ...latest.current, [weekStart]: on };
      latest.current = next;
      setState({ projectId, prefs: next });
      void SecureStore.setItemAsync(
        sundayPrefsKey(projectId),
        serializeSundayPrefs(next),
      ).catch(() => undefined);
    },
    [projectId],
  );
  return [prefs, setWeek];
}

const EMPTY: SundayPrefs = {};
