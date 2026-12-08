/**
 * Order of the first two cards of the phone home (L34). One switch, one line of difference:
 * "money" puts the money card first, "today" puts "Hôm nay" first. Everything below them
 * ("Cần xử lý", the month) is the same in both orders.
 *
 * The owner chose the money card first (B10 = A, 2026-12-08). The other order stays buildable
 * behind this constant only; no user can reach it.
 */
export type HomeBlock = "money" | "today";

export const HOME_FIRST_BLOCK: HomeBlock = "money";

/**
 * The first cards of the home, top to bottom. A user with no money card (neither the budget
 * nor the expenses right) sees "Hôm nay" first whatever the switch says.
 */
export function homeBlockOrder(
  first: HomeBlock,
  hasMoneyCard: boolean,
): HomeBlock[] {
  if (!hasMoneyCard) return ["today"];
  return first === "money" ? ["money", "today"] : ["today", "money"];
}
