import { render, screen } from "@testing-library/react-native";

import { ListRow } from "@/components/ui/primitives";
import { PurseCard } from "@/features/invoices/expense-cards";
import i18n from "@/i18n";

/**
 * Wave 7, item 6 (Android, font 150 %): settings rows read "Công t…" and "Phương thức thanh
 * toá…" because the value on the right kept its whole width; the purse card's "chưa được cấp
 * vốn" took the row and cut the name to one letter. Jest cannot lay out text, so these tests pin
 * the flex rules that let the device share the room; the Mac checks the pictures.
 */
describe("ListRow at a large font", () => {
  it("lets the title wrap to a second line and the value shrink, both by their own widths", async () => {
    await render(
      <ListRow
        testID="row"
        title="Phương thức thanh toán"
        value="Xây Dựng Minh An · 9"
        onPress={() => {}}
        chevron
      />,
    );
    const box = screen.getByTestId("row-title-box");
    expect(box.props.className).toMatch(/\bshrink\b/);
    expect(box.props.className).toMatch(/\bgrow\b/);
    // flex-1 would set a zero basis: the title would get only what the value leaves.
    expect(box.props.className).not.toMatch(/\bflex-1\b/);
    expect(screen.getByText("Phương thức thanh toán").props.numberOfLines).toBe(
      2,
    );
    const value = screen.getByTestId("row-value");
    expect(value.props.className).toMatch(/\bshrink\b/);
    expect(value.props.numberOfLines).toBe(1);
  });
});

describe("PurseCard head at a large font", () => {
  beforeEach(() => i18n.changeLanguage("vi"));

  it("puts the status under the name when both do not fit on one line", async () => {
    await render(
      <PurseCard
        label="Xây Dựng Minh An"
        released={0}
        spent={8035.44}
        tone="company"
        testID="purse"
      />,
    );
    const head = screen.getByTestId("purse-head");
    expect(head.props.className).toMatch(/\bflex-row\b/);
    expect(head.props.className).toMatch(/\bflex-wrap\b/);
    const label = screen.getByTestId("purse-label");
    expect(label.props.className).toMatch(/\bshrink\b/);
    expect(label.props.className).toMatch(/\bgrow\b/);
    expect(label.props.className).not.toMatch(/\bflex-1\b/);
    expect(screen.getByTestId("purse-pct")).toHaveTextContent(
      "chưa được cấp vốn",
    );
  });
});
