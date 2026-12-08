import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { useProjects } from "@/features/projects/projects-api";

/**
 * J1-011 / iOS 6 (po.md §7.1): is the site of a `projects/<id>/…` route one this user can open?
 *
 * "unknown" only after the list has answered twice: the cached list may predate a site created
 * or shared a moment ago, so a missing id first asks the API again. A failed list is not an
 * unknown site (the screen keeps its own retry). Forbidden and deleted sites are not in the
 * user's list, so they read as unknown too.
 */
export function useUnknownProject(projectId: string | undefined): boolean {
  const projects = useProjects();
  const known = Boolean(
    projectId &&
    projects.data?.projects.some((candidate) => candidate.id === projectId),
  );
  // The id that was asked for again, and whether that answer is in: one recheck per id, so a
  // second id in the same mounted layout (a site shared a moment ago) gets its own.
  const [recheck, setRecheck] = useState<{ id: string; done: boolean } | null>(
    null,
  );
  const loaded = Boolean(projects.data);
  const { refetch } = projects;

  useEffect(() => {
    if (!projectId || !loaded || known || recheck?.id === projectId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one recheck per id, by design
    setRecheck({ id: projectId, done: false });
    void refetch().finally(() =>
      setRecheck((current) =>
        current?.id === projectId ? { id: projectId, done: true } : current,
      ),
    );
  }, [projectId, loaded, known, recheck, refetch]);

  return (
    Boolean(projectId) &&
    recheck !== null &&
    recheck.id === projectId &&
    recheck.done &&
    !known &&
    !projects.isError
  );
}

/** "Không tìm thấy công trình" with "Về Tổng quan", instead of a screen that retries forever. */
export function UnknownProject() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <View
      testID="unknown-project"
      className="flex-1 justify-center bg-paper px-7 pb-10"
    >
      <Text
        accessibilityRole="header"
        className="mb-3 font-sans-semibold text-[22px] leading-[28px] text-ink"
      >
        {t("shellSheets.projectNotFound")}
      </Text>
      <Text className="mb-8 font-sans text-[16px] leading-[22px] text-muted">
        {t("notFound.body")}
      </Text>
      <Button
        label={t("notFound.back")}
        onPress={() => router.replace("/")}
        testID="unknown-project-home"
      />
    </View>
  );
}
