/**
 * S4-H-6 (po.md §8.5, §11.3 ruling 16): two things outside the tab itself.
 *
 * 1. Reading order: the tab is mounted by the tabs layout just before the tab bar, so a screen
 *    reader meets it after the screen's content and before the tab bar (it used to be mounted
 *    after the whole navigator, so after the bar).
 * 2. Chi phí's month total ends in the column of the row amounts (33 from the edge, was 20), so
 *    the 28-wide tab covers no "€" of it. Its words and figure do not change.
 */

import { render, screen, waitFor } from "@testing-library/react-native";

import "@/i18n";
import TabsLayout from "../../app/(app)/(tabs)/_layout";
import { MonthSectionHeader } from "@/features/invoices/expense-cards";

jest.mock("expo-router", () => {
  const Tabs = jest.fn(() => null) as jest.Mock & { Screen: () => null };
  Tabs.Screen = function Screen() {
    return null;
  };
  return { Tabs };
});

jest.mock("@/components/shell/account-sheet", () => ({
  AccountSheet: () => null,
}));
jest.mock("@/components/shell/chat-fab", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return { ChatFab: () => <MockText testID="order-chat-tab">chat</MockText> };
});
jest.mock("@/components/shell/floating-tab-bar", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return {
    FloatingTabBar: () => <MockText testID="order-tab-bar">bar</MockText>,
  };
});
jest.mock("@/components/shell/help-sheet", () => ({ HelpSheet: () => null }));
jest.mock("@/components/shell/menu-sheet", () => ({ MenuSheet: () => null }));
jest.mock("@/components/shell/notifications-sheet", () => ({
  NotificationsSheet: () => null,
}));
jest.mock("@/components/shell/project-switcher-sheet", () => ({
  ProjectSwitcherSheet: () => null,
}));
jest.mock("@/components/shell/shell-context", () => ({
  ShellProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/components/shell/shell-sheet", () => ({
  ShellSheetBackground: ({ children }: { children: React.ReactNode }) =>
    children,
}));
jest.mock("@/features/projects/selected-project", () => ({
  SelectedProjectProvider: ({ children }: { children: React.ReactNode }) =>
    children,
}));
jest.mock("@/theme/tokens", () => ({
  ...jest.requireActual("@/theme/tokens"),
  useTokens: () => ({ paper: "#fff" }),
}));

describe("the chat tab's place in the reading order", () => {
  it("is mounted once, by the tab bar slot, just before the bar", async () => {
    await render(<TabsLayout />);
    const { Tabs } = jest.requireMock("expo-router") as { Tabs: jest.Mock };
    await waitFor(() => expect(Tabs).toHaveBeenCalled());
    // The layout itself no longer mounts the tab after the navigator (after the bar).
    expect(screen.queryByTestId("order-chat-tab")).toBeNull();

    const { tabBar } = Tabs.mock.calls[0][0] as {
      tabBar: (props: unknown) => React.ReactElement;
    };
    await render(<>{tabBar({})}</>);
    const order = screen
      .getAllByTestId(/^order-/)
      .map((node) => node.props.testID as string);
    expect(order).toEqual(["order-chat-tab", "order-tab-bar"]);
  });
});

describe("Chi phí month total (ruling 16)", () => {
  it("ends 17 + 16 = 33 from the edge, in the column of the row amounts; words and figure unchanged", async () => {
    await render(
      <MonthSectionHeader label="tháng 11 năm 2026" total={8296.8} />,
    );
    const header = screen.getByTestId("expenses-month-header");
    expect(header.props.className).toMatch(/(^|\s)pr-\[17px\](\s|$)/);
    expect(header.props.className).toMatch(/(^|\s)pl-1(\s|$)/);
    expect(header.props.className).not.toMatch(/(^|\s)px-1(\s|$)/);
    expect(screen.getByText("Tháng 11 năm 2026")).toBeTruthy();
    expect(screen.getByText(/^8\s296,80\s€$/)).toBeTruthy();
  });
});
