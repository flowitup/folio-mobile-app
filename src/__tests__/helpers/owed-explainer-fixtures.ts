import {
  WORKERS,
  WORKER_MINH,
  WORKER_TUAN,
  answerGet,
  ok,
} from "./release-qa-fixtures";
import type { Persona } from "./release-qa-fixtures";

/**
 * The Lương list's answer for the (i) "Lương chưa trả" (S3-MOB-13): two workers owed 1 350,00 €
 * over 11/2026 and 12/2026, October overpaid by 500,00 €. Shared by the two screen test files;
 * each file keeps its own `jest.mock` calls.
 */
export const OWED_PATH = "/api/v1/projects/{project_id}/labor-owed-workers";
const worker = (id: string, name: string, owed: string) => ({
  worker_id: id,
  name,
  is_active: true,
  owed,
  overpaid: "0.00",
  unassigned_paid: "0.00",
  months: [{ month: "2026-11", earned: owed, paid: "0.00", remaining: owed }],
});
export const OWED = {
  as_of: "2026-12-08",
  total_owed: "1350.00",
  workers: [
    worker(WORKER_MINH.id, WORKER_MINH.name, "1200.00"),
    worker(WORKER_TUAN.id, WORKER_TUAN.name, "150.00"),
  ],
  by_month: [
    {
      month: "2026-10",
      earned: "3390.00",
      paid: "3890.00",
      owed: "0.00",
      overpaid: "500.00",
    },
    {
      month: "2026-11",
      earned: "1260.00",
      paid: "0.00",
      owed: "1260.00",
      overpaid: "0.00",
    },
    {
      month: "2026-12",
      earned: "90.00",
      paid: "0.00",
      owed: "90.00",
      overpaid: "0.00",
    },
  ],
  totals: {
    earned: "4740.00",
    paid: "3890.00",
    owed: "1350.00",
    overpaid: "500.00",
  },
  paid_without_month: null,
};

/** The API answers of the Lương screen, with `owed` as the labor-owed-workers answer. */
export function owedAnswer(current: () => Persona, owed: unknown) {
  const base = answerGet(current, { workers: WORKERS });
  return async (path: string, options?: never) => {
    if (path === OWED_PATH) return ok(owed);
    if (path === "/api/v1/companies/{company_id}/payment-methods")
      return ok({ items: [] });
    return base(path, options);
  };
}
