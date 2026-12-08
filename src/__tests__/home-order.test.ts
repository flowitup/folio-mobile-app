import {
  HOME_FIRST_BLOCK,
  homeBlockOrder,
} from "@/features/dashboard/home-order";

/** L34 / B10: one switch orders the first two cards of the phone home. */
describe("home order (L34, B10)", () => {
  it("ships the money card first (owner B10 = A)", () => {
    expect(HOME_FIRST_BLOCK).toBe("money");
    expect(homeBlockOrder(HOME_FIRST_BLOCK, true)).toEqual(["money", "today"]);
  });

  it("puts 'Hôm nay' first in the other order", () => {
    expect(homeBlockOrder("today", true)).toEqual(["today", "money"]);
  });

  it("opens on 'Hôm nay' in both orders for a user with no money card", () => {
    expect(homeBlockOrder("money", false)).toEqual(["today"]);
    expect(homeBlockOrder("today", false)).toEqual(["today"]);
  });
});
