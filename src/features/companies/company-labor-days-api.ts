import { useQuery } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrapAs } from "@/lib/query/api-error";

/**
 * Who worked on which site, on which days (`GET /companies/<id>/labor-days?month=YYYY-MM`,
 * company administrators only). Validated days; a person with rows on several sites is one entry.
 * `month` left out = the server's current month (Paris), so the screen never reads the clock.
 */
export type CompanyLaborDay = {
  /** "YYYY-MM-DD" */
  date: string;
  /** "full" | "half" | "overtime" | null (a supplement-only day). */
  shift: string | null;
  supplement_hours: number;
};

export type CompanyLaborDaysSite = {
  site_id: string;
  site_name: string;
  day_count: number;
  days: CompanyLaborDay[];
};

export type CompanyLaborDaysPerson = {
  key: string;
  name: string;
  day_count: number;
  sites: CompanyLaborDaysSite[];
};

export type CompanyLaborDaysResponse = {
  company_id: string;
  /** "YYYY-MM" */
  month: string;
  people: CompanyLaborDaysPerson[];
};

// The route is newer than the generated schema: typed by hand, as `owed-api.ts` does.
type UntypedGet = (
  path: string,
  init: {
    params: { path: Record<string, string>; query?: Record<string, string> };
  },
) => Promise<{
  data?: unknown;
  error?: unknown;
  response: { status: number; statusText: string };
}>;
const untypedGet = (api as unknown as { GET: UntypedGet }).GET;

export const companyLaborDaysKeys = {
  month: (companyId: string, month: string | null) =>
    ["companies", companyId, "labor-days", month ?? "current"] as const,
};

export function useCompanyLaborDays(
  companyId: string | undefined,
  month: string | null,
) {
  return useQuery({
    queryKey: companyLaborDaysKeys.month(companyId ?? "", month),
    enabled: Boolean(companyId),
    queryFn: async () => {
      const body = unwrapAs<Partial<CompanyLaborDaysResponse>>(
        await untypedGet("/api/v1/companies/{company_id}/labor-days", {
          params: {
            path: { company_id: companyId! },
            ...(month ? { query: { month } } : {}),
          },
        }),
      );
      // Never "nobody worked" from a default: an answer without its list is an error.
      if (!Array.isArray(body.people) || typeof body.month !== "string")
        throw new Error("labor-days: answer without people or month");
      return body as CompanyLaborDaysResponse;
    },
  });
}

/** "2026-12" shifted by `delta` months (no clock: pure arithmetic on the string). */
export function shiftMonth(month: string, delta: number): string {
  const index =
    Number(month.slice(0, 4)) * 12 + (Number(month.slice(5, 7)) - 1) + delta;
  const year = Math.floor(index / 12);
  return `${year}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** The day of the month with its mark: "5", "5½" (half day), "5+" (overtime). */
export function dayLabel(day: CompanyLaborDay): string {
  const mark = day.shift === "half" ? "½" : day.shift === "overtime" ? "+" : "";
  return `${Number(day.date.slice(8, 10))}${mark}`;
}
