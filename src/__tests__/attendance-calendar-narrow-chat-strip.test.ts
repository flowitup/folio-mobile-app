import { CHAT_TAB_SLOP, CHAT_TAB_WIDTH } from "@/components/shell/chat-fab";
import {
  chatStripInset,
  NARROW_PHONE_WIDTH,
} from "@/features/labor/attendance-calendar";

// Owner's card B (09/12/2026): under 390 wide, the calendar ends before the chat tab's touch area.
describe("chatStripInset", () => {
  it("is the 48-wide touch area of the tab (28 drawn + 20)", () => {
    expect(CHAT_TAB_WIDTH + CHAT_TAB_SLOP).toBe(48);
  });

  it("keeps the grid clear of the strip on a 360-wide phone", () => {
    // Card inner edge at 334 (16 screen padding + 10 card padding): the strip starts at 312.
    expect(chatStripInset(334, 360)).toBe(22);
    const cell = (334 - 26 - 22) / 7;
    expect(cell).toBeGreaterThan(40);
    expect(cell).toBeLessThan(44);
  });

  it("works on any narrow width, and never goes negative", () => {
    expect(chatStripInset(322, 348)).toBe(22);
    expect(chatStripInset(300, 360)).toBe(0);
  });

  it("changes nothing at 390 and wider", () => {
    expect(NARROW_PHONE_WIDTH).toBe(390);
    expect(chatStripInset(364, 390)).toBe(0);
    expect(chatStripInset(404, 430)).toBe(0);
  });
});
