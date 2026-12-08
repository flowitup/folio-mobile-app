import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { LanguageChips } from "@/components/language-chips";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { OverviewHero } from "@/features/dashboard/overview-hero";
import i18n from "@/i18n";
import { computeBudgetMetrics } from "@/lib/dashboard/overview-metrics";

/**
 * Wave 7, item 5 (Android round 3, uiautomator bounds): "Chi phí / Giải ngân / Trả lương" were
 * 38 dp, the "Khách đã trả" line 17 dp, the language chips 27 dp. Each control is now drawn at
 * least the platform's touch minimum (`BUTTON_MIN_HEIGHT.sm`: 44 pt iOS, 48 dp Android and the
 * web build), never through a hit slop, which TalkBack and uiautomator do not count. The top
 * bar's controls are in touch-targets.test.tsx.
 */
const MIN = BUTTON_MIN_HEIGHT.sm;

function flat(testID: string) {
  const node = screen.getByTestId(testID);
  expect(typeof node.props.style).not.toBe("function");
  return { node, style: StyleSheet.flatten(node.props.style) ?? {} };
}

describe("home hero controls", () => {
  beforeEach(() => i18n.changeLanguage("vi"));

  it("draws the three quick actions and the two link lines at the touch minimum", async () => {
    await render(
      <OverviewHero
        budget={computeBudgetMetrics(185000, 94724.3, 94561.68)}
        spentTotal={94724.3}
        spentByCredits={90000}
        spentPersonal={4724.3}
        bankRemaining={185000}
        clientPaid={93061.68}
        onOpenClientPayments={() => {}}
        notBankMoney={{ total: 1500, count: 1 }}
        canViewBudget
        canManageInvoices
        canPayLabor
        onAddInvoice={() => {}}
        onAddRelease={() => {}}
        onPayLabor={() => {}}
      />,
    );
    for (const id of [
      "overview-add-invoice",
      "overview-add-release",
      "overview-pay-labor",
      "overview-client-paid-link",
      "overview-not-bank-money-link",
    ]) {
      const { node, style } = flat(id);
      expect(style.minHeight).toBe(MIN);
      expect(node.props.className).not.toMatch(/\bh-11\b/);
      expect(node.props.hitSlop).toBeUndefined();
    }
    expect(flat("overview-client-paid-link").style.justifyContent).toBe(
      "center",
    );
  });
});

describe("language chips", () => {
  it("gives each chip a touch-size frame and keeps the drawn pill inside it", async () => {
    await render(<LanguageChips />);
    for (const code of ["vi", "fr", "en"]) {
      const { node, style } = flat(`language-${code}`);
      expect(style).toMatchObject({ minWidth: MIN, minHeight: MIN });
      expect(node.props.hitSlop).toBeUndefined();
      expect(node.props.accessibilityRole).toBe("radio");
      expect(
        screen.getByTestId(`language-${code}-chip`).props.className,
      ).toMatch(/\brounded-full border px-3 py-1\b/);
    }
  });
});
