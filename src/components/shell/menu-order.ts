/**
 * Order of the Menu sheet's rows (po.md §12 B14, design-spec §3.4 L31). Pure data and
 * functions, so the order is tested without mounting the sheet.
 */

/**
 * B14, the owner's order of use: Dự toán, Thư viện sản phẩm, Kế hoạch, Ghi chú, then Tài liệu,
 * Ảnh, then Phân tích, Kho thiết bị last. On the phone Kế hoạch is a tab of the bar, not a sheet
 * row, and "Ảnh & tài liệu" (`media`) is one row at the "Tài liệu" place that holds Tài liệu,
 * Ảnh and Phân tích as tabs (L31).
 */
export const SITE_TOOLS_ORDER = [
  "chiffrage",
  "library",
  "notes",
  "media",
  "inventory",
] as const;

export type SiteTool = (typeof SITE_TOOLS_ORDER)[number];

/** Tools that are the company's (library, inventory); the others belong to the selected site. */
export const COMPANY_TOOLS: readonly SiteTool[] = ["library", "inventory"];

/**
 * The tabs of the "Ảnh & tài liệu" screen, in the B14 order (Tài liệu, Ảnh, Phân tích). Each
 * keeps its own route, rights and "Ẩn mục" key.
 */
export const MEDIA_TABS = ["documents", "photos", "analyses"] as const;

export type MediaTab = (typeof MEDIA_TABS)[number];

/** The row opens on "Ảnh" (L2-M4 v2) when that tab is there. */
export const MEDIA_ENTRY_TAB: MediaTab = "photos";

export function isMediaTab(section: string): section is MediaTab {
  return (MEDIA_TABS as readonly string[]).includes(section);
}

/**
 * The tabs this caller sees: Tài liệu only with `project:update` (D9, as the row of today), and
 * no tab the company hides. No visible tab, no row.
 */
export function visibleMediaTabs({
  canUpdateProject,
  hidden,
}: {
  canUpdateProject: boolean;
  hidden: ReadonlySet<string>;
}): MediaTab[] {
  return MEDIA_TABS.filter(
    (tab) => (tab !== "documents" || canUpdateProject) && !hidden.has(tab),
  );
}

/** Where the row opens: "Ảnh" when visible, else the first visible tab; null without one. */
export function mediaEntryTab(tabs: readonly MediaTab[]): MediaTab | null {
  if (tabs.includes(MEDIA_ENTRY_TAB)) return MEDIA_ENTRY_TAB;
  return tabs[0] ?? null;
}
