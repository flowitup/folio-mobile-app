import { BottomSheetModal } from "@gorhom/bottom-sheet";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { QueryClient } from "@tanstack/react-query";

import i18n from "@/i18n";
import { LaborMonthClosureContext } from "@/features/labor/month-closure";
import {
  PayMonthConflict,
  amountOfCents,
  centsOf,
  newIdempotencyKey,
  owedKeys,
  postPayMonth,
} from "@/features/labor/owed-api";
import { PayMonth } from "@/features/labor/pay-month-sheet";
import { formatMonth } from "@/lib/format/date";
import { formatMoney } from "@/lib/format/money";
import {
  TODAY,
  WORKER_MINH,
  WORKER_TUAN,
  answerGet,
  callsTo,
  containing,
  ok,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

/**
 * "Trả cả tháng" on the phone (C2, po.md §2.1; contract `tl-be2-decision.md` §4): one
 * confirmation pays every ticked worker of the month viewed through
 * `POST /projects/<id>/labor-payments/bulk`. The amounts sent are the preview's strings, the
 * total is added in whole cents, one idempotency key per opening and the same one on a retry,
 * and a 409 `stale_preview` redraws the list from the answer.
 */
let mockCurrent: Persona = persona("manager");

jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({ user: mockCurrent.user }),
}));

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: (...args: unknown[]) => mockPost(...args),
    DELETE: jest.fn(),
  },
}));

const mockShowToast = jest.fn();
jest.mock("@/components/ui/toast", () => ({
  ...jest.requireActual("@/components/ui/toast"),
  showToast: (...args: unknown[]) => mockShowToast(...args),
}));

const OWED_PATH = "/api/v1/projects/{project_id}/labor-owed-workers";
const BULK_PATH = "/api/v1/projects/{project_id}/labor-payments/bulk";
const METHODS_PATH = "/api/v1/companies/{company_id}/payment-methods";
const MONTH = "2026-11";
const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function line(worker: { id: string; name: string }, owed: string) {
  return {
    worker_id: worker.id,
    name: worker.name,
    is_active: true,
    owed,
    overpaid: "0.00",
    unassigned_paid: "0.00",
    months: [{ month: MONTH, earned: owed, paid: "0.00", remaining: owed }],
  };
}

const WORKER_AN = { id: "w-an", name: "An Le" };
// Cents a float sum would get wrong: 0.10 + 0.20 is not 0.30 in binary.
const NOVEMBER = {
  as_of: "2026-12-08",
  total_owed: "1200.30",
  workers: [
    line(WORKER_TUAN, "0.10"),
    line(WORKER_MINH, "1200.00"),
    line(WORKER_AN, "0.20"),
  ],
};
const METHODS = [
  { id: "pm-cash", label: "Tiền mặt", is_active: true, is_default: false },
  { id: "pm-bank", label: "Chuyển khoản", is_active: true, is_default: true },
];

let owedAnswer: () => Promise<unknown> = async () => ok(NOVEMBER);

function answer() {
  const base = answerGet(() => mockCurrent, {});
  return async (path: string, options?: never) => {
    if (path === OWED_PATH) return owedAnswer();
    if (path === METHODS_PATH) return ok({ items: METHODS });
    return base(path, options);
  };
}

function created(count: number, total: string) {
  return {
    data: {
      batch_id: "b1",
      service_month: `${MONTH}-01`,
      count,
      total,
      invoices: [],
    },
    response: { status: 201, statusText: "CREATED" },
  };
}

function conflict(body: Record<string, unknown>) {
  return { error: body, response: { status: 409, statusText: "CONFLICT" } };
}

const dismiss = jest.spyOn(BottomSheetModal.prototype, "dismiss");
// Every modal the sheets render, to read the props the shared Sheet gives gorhom.
const modalRender = jest.spyOn(BottomSheetModal.prototype, "render");
const invalidate = jest.spyOn(QueryClient.prototype, "invalidateQueries");

/** How many open modals the user cannot swipe down right now (the shared Sheet's `locked`). */
function lockedSheets(): number {
  // The mock is a class component: each render's `this` is a modal with its props.
  const modals = new Set(
    modalRender.mock.contexts as unknown as {
      props: { enablePanDownToClose?: boolean };
    }[],
  );
  return [...modals].filter(
    (modal) => modal.props.enablePanDownToClose === false,
  ).length;
}

beforeEach(() => {
  mockCurrent = persona("manager");
  owedAnswer = async () => ok(NOVEMBER);
  mockGet.mockReset();
  mockGet.mockImplementation(answer());
  mockPost.mockReset();
  mockShowToast.mockReset();
  dismiss.mockClear();
  invalidate.mockClear();
  modalRender.mockClear();
});

afterAll(() => i18n.changeLanguage("vi"));

async function openSheet() {
  const button = await screen.findByTestId("pay-month-open");
  await waitFor(() => expect(button).toBeEnabled());
  expect(button).toHaveTextContent("Trả cả tháng 11");
  await fireEvent.press(button);
  await screen.findByTestId(`pay-month-row-${WORKER_MINH.id}`);
}

function lastBody() {
  const calls = callsTo(mockPost, BULK_PATH);
  return (calls[calls.length - 1][1] as { body: Record<string, unknown> })
    .body as {
    service_month: string;
    issue_date: string;
    payment_method_id: string | null;
    idempotency_key: string;
    expected: { worker_id: string; amount: string; description?: string }[];
  };
}

describe("Trả cả tháng: the sheet (C2)", () => {
  it("lists the month's owed workers ticked, largest first, under a total added in cents", async () => {
    await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);
    await openSheet();

    // The Select draws its own sheet title too: find the pay sheet's by its text.
    expect(
      screen.getByText("Trả cả tháng 11/2026 · Folio QA Project"),
    ).toBeTruthy();
    const rows = screen.getAllByTestId(/^pay-month-row-/);
    expect(rows.map((row) => row.props.testID)).toEqual([
      `pay-month-row-${WORKER_MINH.id}`,
      `pay-month-row-${WORKER_AN.id}`,
      `pay-month-row-${WORKER_TUAN.id}`,
    ]);
    for (const row of rows)
      expect(row.props.accessibilityState).toEqual({ checked: true });
    expect(rows[0]).toHaveTextContent(containing(formatMoney("1200.00")));
    expect(screen.getByTestId("pay-month-total")).toHaveTextContent(
      containing(`3 thợ · ${formatMoney("1200.30")}`),
    );
    expect(screen.getByTestId("pay-month-submit")).toHaveTextContent(
      containing(`Trả 3 thợ · ${formatMoney("1200.30")}`),
    );
    // The preview is read for that month only.
    const owedCalls = callsTo(mockGet, OWED_PATH);
    expect(
      owedCalls.every(
        (call) =>
          (call[1] as { params: { query?: { month?: string } } }).params.query
            ?.month === MONTH,
      ),
    ).toBe(true);
  });

  it("posts the preview's strings untouched, the default method, today, one key, and toasts the answer", async () => {
    mockPost.mockResolvedValue(created(3, "1200.30"));
    await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);
    await openSheet();
    await waitFor(() =>
      expect(screen.getByTestId("pay-month-method")).toHaveTextContent(
        containing("Chuyển khoản"),
      ),
    );

    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    await waitFor(() => expect(callsTo(mockPost, BULK_PATH)).toHaveLength(1));

    const description = i18n.t("labor.payments.itemDescription", {
      month: formatMonth(MONTH),
    });
    const body = lastBody();
    expect(body).toEqual({
      service_month: "2026-11-01",
      issue_date: TODAY,
      payment_method_id: "pm-bank",
      idempotency_key: expect.stringMatching(UUID_V4),
      expected: [
        { worker_id: WORKER_MINH.id, amount: "1200.00", description },
        { worker_id: WORKER_AN.id, amount: "0.20", description },
        { worker_id: WORKER_TUAN.id, amount: "0.10", description },
      ],
    });
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith(
        `Đã ghi 3 khoản trả lương tháng 11 · ${formatMoney("1200.30")}`,
        "success",
      ),
    );
    expect(dismiss).toHaveBeenCalled();
  });

  it("an unticked worker is not sent; the total and the button follow; nobody ticked disables it", async () => {
    mockPost.mockResolvedValue(created(2, "1200.10"));
    await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);
    await openSheet();
    const row = (id: string) => screen.getByTestId(`pay-month-row-${id}`);

    await fireEvent.press(row(WORKER_AN.id));
    expect(row(WORKER_AN.id).props.accessibilityState).toEqual({
      checked: false,
    });
    expect(screen.getByTestId("pay-month-submit")).toHaveTextContent(
      containing(`Trả 2 thợ · ${formatMoney("1200.10")}`),
    );
    expect(screen.getByTestId("pay-month-total")).toHaveTextContent(
      containing(`2 thợ · ${formatMoney("1200.10")}`),
    );

    await fireEvent.press(row(WORKER_MINH.id));
    await fireEvent.press(row(WORKER_TUAN.id));
    expect(screen.getByTestId("pay-month-submit")).toBeDisabled();
    await fireEvent.press(row(WORKER_MINH.id));
    await fireEvent.press(row(WORKER_TUAN.id));

    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    await waitFor(() => expect(callsTo(mockPost, BULK_PATH)).toHaveLength(1));
    expect(lastBody().expected.map((l) => l.worker_id)).toEqual([
      WORKER_MINH.id,
      WORKER_TUAN.id,
    ]);
  });

  it("409 stale_preview: nothing written, the list is the answer's, the same key on the next confirm", async () => {
    mockPost
      .mockResolvedValueOnce(
        conflict({
          error: "stale_preview",
          message: "The owed amounts changed",
          workers: [line(WORKER_MINH, "700.00"), line(WORKER_AN, "0.20")],
          total_owed: "700.20",
        }),
      )
      .mockResolvedValueOnce(created(2, "700.20"));
    await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);
    await openSheet();

    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    expect(await screen.findByTestId("pay-month-stale")).toHaveTextContent(
      "Số liệu vừa thay đổi. Hãy xem lại.",
    );
    const firstKey = lastBody().idempotency_key;
    expect(mockShowToast).not.toHaveBeenCalled();
    expect(dismiss).not.toHaveBeenCalled();
    expect(
      screen.getAllByTestId(/^pay-month-row-/).map((r) => r.props.testID),
    ).toEqual([
      `pay-month-row-${WORKER_MINH.id}`,
      `pay-month-row-${WORKER_AN.id}`,
    ]);
    expect(screen.getByTestId("pay-month-submit")).toHaveTextContent(
      containing(`Trả 2 thợ · ${formatMoney("700.20")}`),
    );

    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    await waitFor(() => expect(callsTo(mockPost, BULK_PATH)).toHaveLength(2));
    expect(lastBody().idempotency_key).toBe(firstKey);
    expect(lastBody().expected).toEqual([
      expect.objectContaining({ worker_id: WORKER_MINH.id, amount: "700.00" }),
      expect.objectContaining({ worker_id: WORKER_AN.id, amount: "0.20" }),
    ]);
  });

  it("no answer (offline): the sheet stays open; Thử lại sends the same body and key", async () => {
    mockPost
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce({
        data: { ...created(3, "1200.30").data, replayed: true },
        response: { status: 200, statusText: "OK" },
      });
    await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);
    await openSheet();

    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    expect(await screen.findByTestId("pay-month-offline")).toHaveTextContent(
      containing("Chưa lưu được vì mất mạng"),
    );
    const first = lastBody();
    expect(dismiss).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("pay-month-offline-retry"));
    await waitFor(() => expect(callsTo(mockPost, BULK_PATH)).toHaveLength(2));
    expect(lastBody()).toEqual(first);
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith(
        `Đã ghi 3 khoản trả lương tháng 11 · ${formatMoney("1200.30")}`,
        "success",
      ),
    );
  });

  it("409 idempotency_key_reused: the month is read again under a new key, which the next confirm sends", async () => {
    mockPost
      .mockResolvedValueOnce(
        conflict({ error: "idempotency_key_reused", message: "reused" }),
      )
      .mockResolvedValueOnce(created(2, "0.30"));
    await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);
    await openSheet();
    const readsBefore = callsTo(mockGet, OWED_PATH).length;
    // Meanwhile Minh was paid (the timed-out first send went through): the fresh read says so.
    owedAnswer = async () =>
      ok({
        as_of: "2026-12-08",
        total_owed: "0.30",
        workers: [line(WORKER_TUAN, "0.10"), line(WORKER_AN, "0.20")],
      });

    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    expect(await screen.findByTestId("pay-month-stale")).toHaveTextContent(
      "Số liệu vừa thay đổi. Hãy xem lại.",
    );
    const firstKey = lastBody().idempotency_key;
    await waitFor(() =>
      expect(
        screen.queryByTestId(`pay-month-row-${WORKER_MINH.id}`),
      ).toBeNull(),
    );
    expect(callsTo(mockGet, OWED_PATH).length).toBeGreaterThan(readsBefore);
    expect(
      screen.getAllByTestId(/^pay-month-row-/).map((r) => r.props.testID),
    ).toEqual([
      `pay-month-row-${WORKER_AN.id}`,
      `pay-month-row-${WORKER_TUAN.id}`,
    ]);
    expect(screen.getByTestId("pay-month-submit")).toHaveTextContent(
      containing(`Trả 2 thợ · ${formatMoney("0.30")}`),
    );
    expect(mockShowToast).not.toHaveBeenCalled();
    expect(dismiss).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    await waitFor(() => expect(callsTo(mockPost, BULK_PATH)).toHaveLength(2));
    const second = lastBody();
    expect(second.idempotency_key).toMatch(UUID_V4);
    expect(second.idempotency_key).not.toBe(firstKey);
    expect(second.expected).toEqual([
      expect.objectContaining({ worker_id: WORKER_AN.id, amount: "0.20" }),
      expect.objectContaining({ worker_id: WORKER_TUAN.id, amount: "0.10" }),
    ]);
  });

  it("200 replayed (the first send had gone through): the same toast as 201, once", async () => {
    mockPost.mockResolvedValue({
      data: { ...created(3, "1200.30").data, replayed: true },
      response: { status: 200, statusText: "OK" },
    });
    await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);
    await openSheet();

    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    await waitFor(() => expect(mockShowToast).toHaveBeenCalled());
    expect(mockShowToast).toHaveBeenCalledTimes(1);
    expect(mockShowToast).toHaveBeenCalledWith(
      `Đã ghi 3 khoản trả lương tháng 11 · ${formatMoney("1200.30")}`,
      "success",
    );
    expect(dismiss).toHaveBeenCalled();
    expect(callsTo(mockPost, BULK_PATH)).toHaveLength(1);
  });

  it("while the payment is sent the sheet cannot be closed: no swipe down, 'Hủy' and the button wait", async () => {
    let answerPost: (value: unknown) => void = () => undefined;
    mockPost.mockImplementation(
      () =>
        new Promise((resolve) => {
          answerPost = resolve;
        }),
    );
    await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);
    await openSheet();
    expect(lockedSheets()).toBe(0);

    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    await waitFor(() => expect(callsTo(mockPost, BULK_PATH)).toHaveLength(1));
    await waitFor(() => expect(lockedSheets()).toBe(1));
    expect(screen.getByTestId("pay-month-cancel")).toBeDisabled();
    // A second press while the first is out sends nothing.
    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    expect(callsTo(mockPost, BULK_PATH)).toHaveLength(1);
    expect(dismiss).not.toHaveBeenCalled();

    answerPost(created(3, "1200.30"));
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith(
        `Đã ghi 3 khoản trả lương tháng 11 · ${formatMoney("1200.30")}`,
        "success",
      ),
    );
    expect(dismiss).toHaveBeenCalled();
    await waitFor(() => expect(lockedSheets()).toBe(0));
  });

  it.each([
    [500, { error: "InternalServerError", message: "boom" }],
    [422, { error: "ValidationError", message: "issue_date: invalid" }],
  ])(
    "a %i from Folio keeps the sheet open with 'Chưa trả được. Không khoản nào được ghi.'",
    async (status, body) => {
      mockPost.mockResolvedValue({
        error: body,
        response: { status, statusText: "ERROR" },
      });
      await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);
      await openSheet();

      await fireEvent.press(screen.getByTestId("pay-month-submit"));
      expect(await screen.findByTestId("pay-month-failed")).toHaveTextContent(
        containing("Chưa trả được. Không khoản nào được ghi."),
      );
      expect(dismiss).not.toHaveBeenCalled();
      expect(mockShowToast).not.toHaveBeenCalled();
    },
  );

  it("a 504 (maybe a gateway, after the set was written): 'Chưa trả được.' alone; Thử lại sends the same body and key", async () => {
    mockPost
      .mockResolvedValueOnce({
        error: { error: "GatewayTimeout", message: "upstream timed out" },
        response: { status: 504, statusText: "GATEWAY TIMEOUT" },
      })
      .mockResolvedValueOnce({
        data: { ...created(3, "1200.30").data, replayed: true },
        response: { status: 200, statusText: "OK" },
      });
    await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);
    await openSheet();

    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    expect(
      await screen.findByTestId("pay-month-failed-message"),
    ).toHaveTextContent(/^Chưa trả được\.$/);
    expect(
      screen.queryByText(containing("Không khoản nào được ghi.")),
    ).toBeNull();
    expect(screen.getByTestId("pay-month-failed-retry")).toHaveTextContent(
      "Thử lại",
    );
    const first = lastBody();
    expect(dismiss).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("pay-month-failed-retry"));
    await waitFor(() => expect(callsTo(mockPost, BULK_PATH)).toHaveLength(2));
    expect(lastBody()).toEqual(first);
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith(
        `Đã ghi 3 khoản trả lương tháng 11 · ${formatMoney("1200.30")}`,
        "success",
      ),
    );
  });

  it.each([
    [
      "a 500 with a gateway's HTML page",
      500,
      "<html><body><h1>500 Internal Server Error</h1></body></html>",
    ],
    ["a 408 with an empty body", 408, ""],
  ])(
    "%s (not Folio's answer): 'Chưa trả được.' alone",
    async (_, status, body) => {
      mockPost.mockResolvedValue({
        error: body,
        response: { status, statusText: "ERROR" },
      });
      await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);
      await openSheet();

      await fireEvent.press(screen.getByTestId("pay-month-submit"));
      expect(
        await screen.findByTestId("pay-month-failed-message"),
      ).toHaveTextContent(/^Chưa trả được\.$/);
      expect(dismiss).not.toHaveBeenCalled();
    },
  );

  it("409 nothing_to_pay closes with 'Tháng 11 đã trả đủ.'", async () => {
    mockPost.mockResolvedValue(
      conflict({
        error: "nothing_to_pay",
        message: "Nothing to pay",
        workers: [],
        total_owed: "0.00",
      }),
    );
    await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);
    await openSheet();

    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith("Tháng 11 đã trả đủ.", "info"),
    );
    expect(dismiss).toHaveBeenCalled();
  });

  // The user closes the sheet (swipe, backdrop, Back): each mounted modal's own onDismiss.
  async function userDismiss() {
    const modals = new Set(
      modalRender.mock.contexts as unknown as {
        props: { onDismiss?: () => void };
      }[],
    );
    await act(async () => modals.forEach((m) => m.props.onDismiss?.()));
  }

  function rereads() {
    return invalidate.mock.calls
      .map(([filters]) => JSON.stringify(filters?.queryKey))
      .filter(
        (key) =>
          key === JSON.stringify(owedKeys.list("p1")) ||
          key === JSON.stringify(["projects", "p1"]),
      );
  }

  it("closing before any send reads nothing again", async () => {
    await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);
    await openSheet();

    await userDismiss();
    expect(rereads()).toEqual([]);
  });

  it("closing after a send with no answer reads the month and the site again, once", async () => {
    mockPost.mockRejectedValue(new TypeError("Network request failed"));
    await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);
    await openSheet();

    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    await screen.findByTestId("pay-month-offline");
    expect(rereads()).toEqual([]);

    await userDismiss();
    expect(rereads()).toEqual([
      JSON.stringify(owedKeys.list("p1")),
      JSON.stringify(["projects", "p1"]),
    ]);
  });

  it("each opening has its own key", async () => {
    mockPost.mockResolvedValue(
      conflict({ error: "stale_preview", message: "x", workers: null }),
    );
    await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);
    await openSheet();
    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    await waitFor(() => expect(callsTo(mockPost, BULK_PATH)).toHaveLength(1));
    const first = lastBody().idempotency_key;

    await fireEvent.press(screen.getByTestId("pay-month-open"));
    await screen.findByTestId(`pay-month-row-${WORKER_MINH.id}`);
    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    await waitFor(() => expect(callsTo(mockPost, BULK_PATH)).toHaveLength(2));
    expect(lastBody().idempotency_key).not.toBe(first);
  });

  it("a closed month asks first; 'Hủy' there sends nothing", async () => {
    const confirmWrite = jest.fn(async () => false);
    await renderWithProviders(
      <LaborMonthClosureContext.Provider value={{ closures: [], confirmWrite }}>
        <PayMonth projectId="p1" month={MONTH} />
      </LaborMonthClosureContext.Provider>,
    );
    await openSheet();

    await fireEvent.press(screen.getByTestId("pay-month-submit"));
    await waitFor(() => expect(confirmWrite).toHaveBeenCalledWith([MONTH]));
    expect(callsTo(mockPost, BULK_PATH)).toHaveLength(0);
  });

  it("nobody owed that month: the button is disabled and says 'Tháng 11 đã trả đủ.'", async () => {
    owedAnswer = async () =>
      ok({ as_of: "2026-12-08", total_owed: "0.00", workers: [] });
    await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);

    expect(await screen.findByTestId("pay-month-nothing")).toHaveTextContent(
      "Tháng 11 đã trả đủ.",
    );
    expect(screen.getByTestId("pay-month-open")).toBeDisabled();
  });

  it("without project:manage_invoices there is no button and no request", async () => {
    mockCurrent = persona("member");
    await renderWithProviders(<PayMonth projectId="p1" month={MONTH} />);

    await waitFor(() =>
      expect(
        callsTo(mockGet, "/api/v1/projects/{project_id}").length,
      ).toBeGreaterThan(0),
    );
    expect(screen.queryByTestId("pay-month-open")).toBeNull();
    expect(callsTo(mockGet, OWED_PATH)).toHaveLength(0);
  });
});

describe("Trả cả tháng: the API call (C2)", () => {
  it("cents are read digit by digit, never through a float", () => {
    expect(centsOf("1200.00")).toBe(120000);
    expect(centsOf("1200")).toBe(120000);
    expect(centsOf("0.1")).toBe(10);
    expect(centsOf("8717.50")).toBe(871750);
    expect(centsOf("-5.00")).toBe(-500);
    expect(centsOf("1200.001")).toBeNull();
    expect(centsOf("abc")).toBeNull();
    expect(amountOfCents(871750)).toBe("8717.50");
    expect(amountOfCents(5)).toBe("0.05");
    expect(amountOfCents(10 + 20)).toBe("0.30");
  });

  it("makes RFC 4122 version 4 keys, a new one each time", () => {
    const keys = new Set(Array.from({ length: 50 }, newIdempotencyKey));
    expect(keys.size).toBe(50);
    for (const key of keys) expect(key).toMatch(UUID_V4);
  });

  it("posts to the bulk route and maps the three 409s, the rest stay ApiErrors", async () => {
    const body = {
      service_month: "2026-11-01",
      issue_date: "2026-12-08",
      payment_method_id: null,
      idempotency_key: newIdempotencyKey(),
      expected: [{ worker_id: "w1", amount: "1200.00" }],
    };
    mockPost.mockResolvedValueOnce(created(1, "1200.00"));
    await expect(postPayMonth("p1", body)).resolves.toMatchObject({
      count: 1,
      total: "1200.00",
    });
    expect(mockPost).toHaveBeenLastCalledWith(BULK_PATH, {
      params: { path: { project_id: "p1" } },
      body,
    });

    mockPost.mockResolvedValueOnce(
      conflict({
        error: "stale_preview",
        message: "changed",
        workers: [line(WORKER_MINH, "700.00")],
        total_owed: "700.00",
      }),
    );
    const stale = await postPayMonth("p1", body).catch((e: unknown) => e);
    expect(stale).toBeInstanceOf(PayMonthConflict);
    expect(stale).toMatchObject({
      status: 409,
      conflict: "stale_preview",
      totalOwed: "700.00",
    });
    expect((stale as PayMonthConflict).workers).toHaveLength(1);

    mockPost.mockResolvedValueOnce(
      conflict({ error: "idempotency_key_reused", message: "reused" }),
    );
    await expect(postPayMonth("p1", body)).rejects.toMatchObject({
      conflict: "idempotency_key_reused",
      workers: null,
    });

    // A 409 of the method (inactive) is not one of the three: a plain ApiError.
    mockPost.mockResolvedValueOnce(
      conflict({ error: "Conflict", message: "Payment method is inactive" }),
    );
    const other = await postPayMonth("p1", body).catch((e: unknown) => e);
    expect(other).not.toBeInstanceOf(PayMonthConflict);
    expect(other).toMatchObject({ status: 409, code: "Conflict" });
  });
});
