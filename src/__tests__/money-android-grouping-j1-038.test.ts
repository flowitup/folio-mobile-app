/**
 * J1-038 (Android round 3, `and3__05b`): the home hero read "90275,70 €" on Android while the
 * lists read "13 750,00 €". JetBrains Mono, the face of every figure, has no U+202F glyph, and
 * Android drew the hero's narrowed gap as nothing. On Android the formatter groups with U+00A0,
 * which every font the app loads has; iOS and the web build keep U+202F (format-golden.json).
 */
import { Platform } from "react-native";

import {
  GROUP_SEPARATOR,
  formatMoney,
  groupSeparatorFor,
  splitMoney,
} from "@/lib/format/money";
import { splitDigitGroups } from "@/components/ui/ink-sheet-screen";

describe("money grouping per platform (J1-038)", () => {
  it("groups with U+00A0 on Android and U+202F on iOS and the web build", () => {
    expect(groupSeparatorFor("android")).toBe("\u00a0");
    expect(groupSeparatorFor("ios")).toBe("\u202f");
    expect(groupSeparatorFor("web")).toBe("\u202f");
  });

  it("uses the separator of the platform it runs on (Jest runs as iOS)", () => {
    expect(Platform.OS).toBe("ios");
    expect(GROUP_SEPARATOR).toBe("\u202f");
    expect(formatMoney(90775.7)).toBe("90\u202f775,70\u00a0€");
  });

  it("prints the card-6 amount with a gap on Android, one path for every amount", () => {
    jest.isolateModules(() => {
      jest.doMock("react-native/Libraries/Utilities/Platform", () => {
        const actual = jest.requireActual(
          "react-native/Libraries/Utilities/Platform",
        );
        return {
          ...actual,
          __esModule: true,
          default: { ...(actual.default ?? actual), OS: "android" },
          OS: "android",
        };
      });
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const android = require("@/lib/format/money");
      expect(android.GROUP_SEPARATOR).toBe("\u00a0");
      // The hero (splitMoney → InkFigure) and the lists (formatMoney) print the same string.
      expect(android.formatMoney(90775.7)).toBe("90\u00a0775,70\u00a0€");
      expect(android.formatMoney(-3684.6)).toBe("\u22123\u00a0684,60\u00a0€");
      expect(android.formatMoney(9703.2)).toBe("9\u00a0703,20\u00a0€");
      const { main, rest } = android.splitMoney(50740.28);
      expect(main + rest).toBe(android.formatMoney(50740.28));
      expect(main).toBe("50\u00a0740");
      // The hero keeps a gap between the digit groups (drawn narrower, but drawn).
      expect(splitDigitGroups(main)).toEqual([
        { text: "50", gap: false },
        { text: "\u00a0", gap: true },
        { text: "740", gap: false },
      ]);
      expect(android.formatNumber(1039.5)).toBe("1\u00a0039,5");
    });
  });

  it("splits the iOS hero amount the same way it formats it", () => {
    const { main, rest } = splitMoney(90775.7);
    expect(main + rest).toBe(formatMoney(90775.7));
    expect(splitDigitGroups(main).filter((part) => part.gap)).toHaveLength(1);
  });
});
