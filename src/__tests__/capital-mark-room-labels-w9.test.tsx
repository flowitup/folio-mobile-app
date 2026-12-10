import { screen, waitFor } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { ChiffrageDashboard } from "@/features/chiffrage/chiffrage-dashboard";
import type {
  ChiffrageArticle,
  ChiffragePoste,
  ChiffrageTree,
} from "@/features/chiffrage/chiffrage-types";
import { LaborOverview } from "@/features/labor/labor-overview";
import i18n, { DEFAULT_LOCALE } from "@/i18n";
import {
  CAPITAL_MARK_ROOM_EM,
  capitalMarkRoom,
} from "@/lib/hooks/use-capital-mark-room";
import {
  LABOR_MONTHLY,
  WORKERS,
  ok,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";

/**
 * Mac round 6, check 1: on iOS the home hero's "CÒN LẠI ĐỂ CHI" now draws the hook of "Ể" whole,
 * with room above its line given back by a negative margin. The three other uppercase labels that
 * hold a capital with two marks above it take the same shared room ("CHÊNH LỆCH PHẦN ĐÃ MUA",
 * "CẦN CHÚ Ý" on Dự toán, "TỔNG CHI PHÍ NHÂN CÔNG" on Nhân công); nothing moves.
 */
let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 390,
    height: 844,
    scale: 3,
    fontScale: mockFontScale,
  }),
}));

const mockGet = jest.fn();
jest.mock("@/api/client", () => ({
  api: { GET: (...args: unknown[]) => mockGet(...args) },
}));
jest.mock("@/lib/query/use-refetch-on-focus", () => ({
  useRefetchOnFocus: () => undefined,
}));

/** How far the top of Inter's two-mark capitals (1.105 em) rises over the ascent (0.969 em). */
const MARKS_OVER_ASCENT_EM = 0.136;
/** Capitals with two marks above them: the ones that rise over the ascent. */
const TWO_MARK_CAPITALS = /[ẤẦẨẪẮẰẲẴẾỀỂỄỐỒỔỖ]/u;
/** `text-xs` on a phone (0.75 rem, rem 14) and the 11 px labels. */
const XS = 10.5;
const SMALL = 11;

const art = (
  id: string,
  over: Partial<ChiffrageArticle> = {},
): ChiffrageArticle =>
  ({
    id,
    poste_id: "p",
    name: `Item ${id}`,
    quantity: 10,
    unit: "u",
    note: null,
    room_id: null,
    position: 0,
    quotes: [],
    image_ref: null,
    effective_quote_id: "q",
    effective_source: "cheapest",
    total_ht: 100,
    total_ttc: 120,
    purchased: false,
    purchased_quantity: null,
    returned_quantity: null,
    actual_ttc: null,
    ...over,
  }) as ChiffrageArticle;

const ARTICLES = [
  art("a", { purchased: true, actual_ttc: 150 }),
  art("b", { effective_source: "none" }),
];
const POSTE = {
  id: "p1",
  project_id: "t",
  name: "Gros œuvre",
  note: null,
  position: 0,
  articles: ARTICLES,
  store_baskets: [],
  room_subtotals: [],
  subtotal_ht: 0,
  subtotal_ttc: 240,
  actual_ttc: 150,
  purchased_count: 1,
} as ChiffragePoste;
const TREE: ChiffrageTree = {
  project_id: "t",
  postes: [POSTE],
  rooms: [],
  stores: [],
  store_baskets: [],
  total_ht: 0,
  total_ttc: 240,
  unpriced_article_count: 1,
  actual_ttc: 150,
  purchased_count: 1,
  article_count: 2,
};

function styleOf(testID: string) {
  const node = screen.getByTestId(testID);
  return StyleSheet.flatten(node.props.style) as {
    paddingTop?: number;
    marginTop?: number;
  };
}

function textOf(testID: string): string {
  const children = screen.getByTestId(testID).props.children as unknown;
  return ([] as unknown[]).concat(children).join("");
}

beforeAll(async () => {
  await i18n.changeLanguage("vi");
});
afterAll(async () => {
  await i18n.changeLanguage(DEFAULT_LOCALE);
});
beforeEach(() => {
  mockGet.mockReset();
  mockGet.mockImplementation(async (path: string) =>
    path === "/api/v1/projects/{project_id}/labor-monthly-summary"
      ? ok(LABOR_MONTHLY)
      : ok({ rows: [] }),
  );
});
afterEach(() => {
  mockFontScale = 1;
});

describe("the shared room above an uppercase label (capitalMarkRoom)", () => {
  it.each([
    [SMALL, 1, 3],
    [SMALL, 0.823, 3],
    [SMALL, 1.3, 3],
    [SMALL, 2.643, 6],
    [SMALL, 3.12, 7],
    [XS, 1, 3],
    [XS, 1.5, 4],
    [XS, 2, 5],
    [XS, 3.12, 7],
  ])(
    "a %p px label at text size × %p gets %p of room, more than the marks need, and gives it all back",
    (size, fontScale, room) => {
      const style = capitalMarkRoom(size, fontScale);
      expect(style).toEqual({ paddingTop: room, marginTop: -room });
      expect(style.paddingTop + style.marginTop).toBe(0);
      expect(style.paddingTop).toBeGreaterThan(
        MARKS_OVER_ASCENT_EM * size * Math.max(1, fontScale),
      );
      expect(CAPITAL_MARK_ROOM_EM).toBeGreaterThan(MARKS_OVER_ASCENT_EM);
    },
  );
});

describe("Dự toán's dashboard: the two labels that hold such a capital", () => {
  it.each([
    [1, 3],
    [3.12, 7],
  ])(
    "at × %p both carry %p of room above their line; the plain label carries none",
    async (fontScale, room) => {
      mockFontScale = fontScale;
      await renderWithProviders(<ChiffrageDashboard tree={TREE} />);

      expect(textOf("chiffrage-section-gap-label")).toBe(
        "Chênh lệch phần đã mua",
      );
      expect(textOf("chiffrage-attention-label")).toMatch(
        /^Cần chú ý \(\d+\)$/,
      );
      for (const id of [
        "chiffrage-section-gap-label",
        "chiffrage-attention-label",
      ]) {
        expect(textOf(id).toLocaleUpperCase("vi")).toMatch(TWO_MARK_CAPITALS);
        expect(styleOf(id)).toEqual({ paddingTop: room, marginTop: -room });
      }

      // "THEO HẠNG MỤC" holds no such capital: it stays as it was.
      const plain = screen.getByText("Theo hạng mục");
      expect(plain.props.style).toBeUndefined();
    },
  );
});

describe("Nhân công › Tổng hợp: the total's label", () => {
  it.each([
    [1, 3],
    [2.643, 6],
    [3.12, 7],
  ])(
    'at × %p "TỔNG CHI PHÍ NHÂN CÔNG" carries %p of room above its line',
    async (fontScale, room) => {
      mockFontScale = fontScale;
      await renderWithProviders(
        <LaborOverview
          projectId="p1"
          workers={WORKERS}
          payments={undefined}
          colorOf={() => "#000"}
          roleOf={() => null}
        />,
      );
      await waitFor(() =>
        expect(screen.getByTestId("labor-overview-total-label")).toBeTruthy(),
      );
      expect(textOf("labor-overview-total-label")).toBe(
        "Tổng chi phí nhân công",
      );
      expect(
        textOf("labor-overview-total-label").toLocaleUpperCase("vi"),
      ).toMatch(TWO_MARK_CAPITALS);
      expect(styleOf("labor-overview-total-label")).toEqual({
        paddingTop: room,
        marginTop: -room,
      });
    },
  );
});
