import { useRouter } from "expo-router";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { useAuth } from "@/auth/auth-context";
import { isCompanyAdminAnywhere } from "@/auth/permissions";
import {
  SITE_TOOLS_ORDER,
  mediaEntryTab,
  visibleMediaTabs,
} from "@/components/shell/menu-order";
import type { SiteTool } from "@/components/shell/menu-order";
import { useShell } from "@/components/shell/shell-context";
import { ShellSheet, ShellSheetScroll } from "@/components/shell/shell-sheet";
import { Icon } from "@/components/ui/icon";
import type { IconName } from "@/components/ui/icon";
import { Eyebrow, RowChevron } from "@/components/ui/typography";
import {
  currentCompanyId,
  useBillingAccess,
  useMyCompanies,
} from "@/features/companies/companies-api";
import { useHiddenSections } from "@/features/companies/hidden-sections";
import { useInventoryItems } from "@/features/inventory/inventory-api";
import {
  useRestrictedMember,
  useWorkerMode,
} from "@/features/labor/use-worker-mode";
import { useProducts, useSuppliers } from "@/features/library/library-api";
import { useSelectedProject } from "@/features/projects/selected-project";
import { useProjectCan } from "@/features/projects/use-project-can";
import { summarizeInventory } from "@/lib/inventory/inventory-helpers";
import { useTokens } from "@/theme/tokens";

/** Icons of the site rows of the sheet ("Ảnh & tài liệu" has its own). */
const SECTION_ICONS: Record<string, IconName> = {
  chiffrage: "clipboard",
  notes: "sticky-note",
  salaries: "credit-card",
  members: "user-plus",
  settings: "settings",
};

/**
 * The site's own rows after its tools: Lương (hidden from a member with no labor or pay access:
 * the backend shows them no worker), Thành viên, then "Cài đặt công trình" last (L31).
 */
const SITE_ADMIN_SECTIONS: {
  key: "salaries" | "members" | "settings";
  requiresLaborView?: boolean;
}[] = [
  { key: "salaries", requiresLaborView: true },
  { key: "members" },
  { key: "settings" },
];

function MenuRow({
  icon,
  title,
  subtitle,
  onPress,
  testID,
  last = false,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
  testID: string;
  last?: boolean;
}) {
  const tokens = useTokens();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      className={`min-h-[56px] flex-row items-center gap-3 px-3.5 py-2 active:opacity-70 ${last ? "" : "border-b border-line"}`}
    >
      <View className="h-8 w-8 items-center justify-center rounded-lg bg-paper-2">
        <Icon name={icon} size={18} color={tokens.ink} />
      </View>
      <View className="min-w-0 flex-1">
        <Text
          className="font-sans-medium text-[16px] leading-[22px] text-ink"
          numberOfLines={2}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            className="font-sans text-[13px] leading-[18px] text-muted"
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      <RowChevron />
    </Pressable>
  );
}

type RowSpec = Omit<ComponentProps<typeof MenuRow>, "last">;

/**
 * Menu tab sheet (design-spec §3.4, po.md row 13 and B14).
 *
 * - "Menu", the company part: Báo giá & hóa đơn (first, as today), Hoàn tiền (its own row, no
 *   amount, billing gate), Thành viên công ty (company administrators).
 * - "Công trình": the site tools in the owner's order of use (B14: Dự toán, Thư viện sản phẩm,
 *   Ghi chú, "Ảnh & tài liệu" at the Tài liệu place, Kho thiết bị last; Kế hoạch is a tab of the
 *   bar), then Lương, Thành viên, "Cài đặt công trình".
 * - Without a selected site the two company tools stay in the "Menu" part.
 *
 * Every row of today is still reachable: Tài liệu, Hình ảnh and Phân tích are the three tabs of
 * "Ảnh & tài liệu" (same routes, rights and "Ẩn mục" keys; no visible tab, no row).
 */
export function MenuSheet() {
  const { t } = useTranslation();
  const router = useRouter();
  const { sheet, closeSheet } = useShell();
  const { projectId, project } = useSelectedProject();
  const canUpdateProject = useProjectCan(projectId, "project:update");
  const { workerMode } = useWorkerMode();
  const restrictedMember = useRestrictedMember();
  const { user } = useAuth();
  const billing = useBillingAccess();
  const companyAdmin = isCompanyAdminAnywhere(user);
  const hidden = useHiddenSections(project?.company_id);
  const companies = useMyCompanies();
  // Counts of the library / inventory the screens open on: the default company (primary,
  // then oldest attachment — the API's default).
  const companyId = currentCompanyId(companies.data) ?? null;
  const products = useProducts(companyId, {
    supplier: null,
    category: null,
    q: "",
    page: 1,
  });
  const suppliers = useSuppliers(companyId);
  // Only fetched while the Menu is open: the count feeds a subtitle, not the shell.
  const inventory = useInventoryItems(companyId, { enabled: sheet === "menu" });

  const go = (path: string) => {
    closeSheet();
    router.push(path);
  };

  const siteOpen = Boolean(projectId) && !workerMode;
  const mediaTab = mediaEntryTab(
    visibleMediaTabs({ canUpdateProject, hidden }),
  );

  const librarySub =
    products.data && suppliers.data
      ? t("shell.librarySub", {
          products: products.data.total,
          suppliers: suppliers.data.length,
        })
      : undefined;
  const inventorySummary = inventory.data
    ? summarizeInventory(inventory.data.items)
    : null;
  const inventorySub = inventorySummary
    ? t("shell.inventorySub", {
        units: inventorySummary.quantity,
        damaged: inventorySummary.damaged,
      })
    : undefined;

  const billingRows: RowSpec[] =
    billing.allowed && !hidden.has("billing")
      ? [
          {
            testID: "menu-billing",
            icon: "file-text",
            title: t("shell.billingTitle"),
            subtitle: t("shell.billingSub"),
            onPress: () => go("/billing"),
          },
          {
            testID: "menu-refunds",
            icon: "badge-euro",
            title: t("shellSheets.refunds"),
            subtitle: t("shellSheets.refundsSub"),
            onPress: () => go("/billing/refundable"),
          },
        ]
      : [];
  const companyMemberRows: RowSpec[] = companyAdmin
    ? [
        {
          testID: "menu-company-members",
          icon: "user-plus",
          title: t("companies.members.title"),
          onPress: () => go("/company/members"),
        },
        {
          testID: "menu-company-labor-days",
          icon: "users",
          title: t("companies.laborDays.title"),
          subtitle: t("companies.laborDays.menuSub"),
          onPress: () => go("/company/labor-days"),
        },
      ]
    : [];

  const toolRow = (tool: SiteTool): RowSpec | null => {
    switch (tool) {
      case "library":
        return hidden.has("library")
          ? null
          : {
              testID: "menu-library",
              icon: "package",
              title: t("library.title"),
              subtitle: librarySub,
              onPress: () => go("/library"),
            };
      case "inventory":
        return hidden.has("inventory")
          ? null
          : {
              testID: "menu-inventory",
              icon: "tool",
              title: t("inventory.title"),
              subtitle: inventorySub,
              onPress: () => go("/inventory"),
            };
      case "media":
        return siteOpen && mediaTab
          ? {
              testID: "menu-section-media",
              icon: "images",
              title: t("shellSheets.media"),
              onPress: () => go(`/projects/${projectId}/${mediaTab}`),
            }
          : null;
      default:
        return siteOpen && !hidden.has(tool)
          ? {
              testID: `menu-section-${tool}`,
              icon: SECTION_ICONS[tool],
              title: t(`project.sections.${tool}`),
              onPress: () => go(`/projects/${projectId}/${tool}`),
            }
          : null;
    }
  };
  const toolRows = SITE_TOOLS_ORDER.map(toolRow).filter(
    (row): row is RowSpec => row !== null,
  );
  const siteRows: RowSpec[] = siteOpen
    ? SITE_ADMIN_SECTIONS.filter(
        (section) =>
          (!section.requiresLaborView || !restrictedMember) &&
          !hidden.has(section.key),
      ).map((section) => ({
        testID: `menu-section-${section.key}`,
        icon: SECTION_ICONS[section.key],
        title:
          section.key === "settings"
            ? t("shellSheets.projectSettings")
            : t(`project.sections.${section.key}`),
        onPress: () => go(`/projects/${projectId}/${section.key}`),
      }))
    : [];

  // With a site, its tools and rows form the "Công trình" part; without one, the company's two
  // tools stay with the company rows.
  const menuRows = siteOpen
    ? [...billingRows, ...companyMemberRows]
    : [...billingRows, ...toolRows, ...companyMemberRows];
  const projectRows = siteOpen ? [...toolRows, ...siteRows] : [];

  return (
    <ShellSheet open={sheet === "menu"} testID="menu-sheet">
      {/* As tall as the room above the tab bar; what still does not fit scrolls. */}
      <ShellSheetScroll testID="menu-sheet-scroll">
        {/* A part with no row draws no heading (a site manager has no company rows). */}
        {menuRows.length > 0 ? (
          <>
            <Eyebrow className="mb-2">{t("shell.menu")}</Eyebrow>
            <View
              testID="menu-company-rows"
              className="overflow-hidden rounded-xl border border-line bg-card"
            >
              {menuRows.map((row, index) => (
                <MenuRow
                  key={row.testID}
                  {...row}
                  last={index === menuRows.length - 1}
                />
              ))}
            </View>
          </>
        ) : null}
        {projectRows.length > 0 ? (
          <>
            <Eyebrow className={menuRows.length > 0 ? "mb-2 mt-4" : "mb-2"}>
              {t("shell.projectSections")}
            </Eyebrow>
            <View
              testID="menu-project-rows"
              className="mb-1 overflow-hidden rounded-xl border border-line bg-card"
            >
              {projectRows.map((row, index) => (
                <MenuRow
                  key={row.testID}
                  {...row}
                  last={index === projectRows.length - 1}
                />
              ))}
            </View>
          </>
        ) : null}
      </ShellSheetScroll>
    </ShellSheet>
  );
}
