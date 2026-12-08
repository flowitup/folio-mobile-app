import {
  Stack,
  useLocalSearchParams,
  useNavigation,
  usePathname,
} from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { MediaTabs } from "@/components/shell/media-tabs";
import { isMediaTab } from "@/components/shell/menu-order";
import { ScreenHeader } from "@/components/ui/screen-header";
import type { ProjectSection } from "@/components/project/project-section-bar";
import {
  UnknownProject,
  useUnknownProject,
} from "@/features/projects/unknown-project";

// Project sections outside the four tabs (documents, photos, notes, chiffrage…) push over the
// tab shell with the "global screen" top bar: back arrow + section title, tab bar kept.
export default function ProjectLayout() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  // The sections and the invoice screens share this stack, and a tab keeps its screens when
  // the user leaves it: an invoice opened later from Expenses was pushed over the Members
  // screen left from the Menu, so Back landed there. Drop the stack while the tab is away, so
  // the next visit starts from the screen it asks for.
  const navigation = useNavigation();
  const [focused, setFocused] = useState(() => navigation.isFocused());
  useEffect(() => {
    const offFocus = navigation.addListener("focus", () => setFocused(true));
    const offBlur = navigation.addListener("blur", () => setFocused(false));
    return () => {
      offFocus();
      offBlur();
    };
  }, [navigation]);
  // J1-011 / iOS 6: a site this user cannot open (unknown, deleted, not shared) says so once,
  // with a way home, on every sub-route (notes included), instead of an endless "Thử lại".
  const unknownProject = useUnknownProject(id);
  const pathname = usePathname();
  const rest = pathname.slice(`/projects/${id}/`.length).split("/");
  const section = rest[0] as ProjectSection | "";
  // The invoice detail (design 1b) draws its own ink header; every other section keeps the bar.
  const ownHeader =
    section === "invoices" && rest.length === 2 && rest[1] !== "new";
  // L31: Tài liệu, Hình ảnh and Phân tích are the three tabs of one "Ảnh & tài liệu" screen,
  // and the site's settings are "Cài đặt công trình", as their Menu rows say.
  const media = isMediaTab(section) && rest.length === 1;
  const title = media
    ? t("shellSheets.media")
    : section === "settings"
      ? t("shellSheets.projectSettings")
      : section
        ? t(`project.sections.${section}`)
        : t("tabs.overview");

  return (
    <>
      {ownHeader && !unknownProject ? null : (
        // An unknown site names no section: the router drops the sub-route once the stack is
        // gone, so the bar would say "Tổng quan" above "Không tìm thấy công trình".
        <ScreenHeader title={unknownProject ? "" : title} back />
      )}
      {media && isMediaTab(section) && !unknownProject ? (
        <MediaTabs projectId={id} current={section} />
      ) : null}
      {unknownProject ? <UnknownProject /> : null}
      {focused && !unknownProject ? (
        <Stack screenOptions={{ headerShown: false, animation: "none" }} />
      ) : null}
    </>
  );
}
