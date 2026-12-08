import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { visibleMediaTabs } from "@/components/shell/menu-order";
import type { MediaTab } from "@/components/shell/menu-order";
import { useHiddenSections } from "@/features/companies/hidden-sections";
import { useProjects } from "@/features/projects/projects-api";
import { useProjectCan } from "@/features/projects/use-project-can";

/**
 * L31 / B14: the tabs of "Ảnh & tài liệu" — Tài liệu, Ảnh, Phân tích, in the owner's order —
 * under the screen header of those three sections. Each tab is its own route (deep links, bell
 * events and Back keep working); a tab swaps the route in place so Back still leaves the
 * screen. Rights and "Ẩn mục" keys per tab as the Menu rows of before; one tab alone draws no
 * strip.
 */
export function MediaTabs({
  projectId,
  current,
}: {
  projectId: string;
  current: MediaTab;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const projects = useProjects();
  const companyId = projects.data?.projects.find(
    (candidate) => candidate.id === projectId,
  )?.company_id;
  const canUpdateProject = useProjectCan(projectId, "project:update");
  const hidden = useHiddenSections(companyId);
  const tabs = visibleMediaTabs({ canUpdateProject, hidden });
  if (tabs.length < 2) return null;

  return (
    <View
      testID="media-tabs"
      accessibilityRole="tablist"
      className="flex-row border-b border-line bg-paper px-2"
    >
      {tabs.map((tab) => {
        const active = tab === current;
        return (
          <Pressable
            key={tab}
            testID={`media-tab-${tab}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) router.replace(`/projects/${projectId}/${tab}`);
            }}
            className={`min-h-[48px] flex-1 items-center justify-center border-b-2 px-2 py-2 active:opacity-70 ${active ? "border-ink" : "border-transparent"}`}
          >
            <Text
              className={`text-center text-[15px] leading-[20px] ${active ? "font-sans-semibold text-ink" : "font-sans-medium text-muted"}`}
            >
              {t(`project.sections.${tab}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
