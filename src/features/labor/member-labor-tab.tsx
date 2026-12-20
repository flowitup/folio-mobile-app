import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import { useChatFabReserve } from "@/components/shell/chat-fab";
import { ProjectTopBar } from "@/components/shell/project-top-bar";
import { Segmented } from "@/components/ui/chip";
import { ScreenTitle } from "@/components/ui/typography";
import { RestrictedNotice } from "@/features/labor/restricted-area";
import {
  WEEK_PLAN_DOCK_RESERVE,
  WeekPlanDock,
} from "@/features/labor/week-plan/week-plan-dock";
import {
  WEEK_PLAN_BAR_STICKY,
  WeekPlanBar,
  weekPlanBarFrame,
} from "@/features/labor/week-plan/week-plan-bar";
import { WeekPlanTab } from "@/features/labor/week-plan/week-plan-tab";
import { useSelectedProject } from "@/features/projects/selected-project";
import { refreshKeys, usePullToRefresh } from "@/lib/query/use-pull-to-refresh";
import { useTokens } from "@/theme/tokens";

/** The labor segments a member sees; only the weekly plan opens. */
export const MEMBER_LABOR_SEGMENTS = [
  "calendar",
  "weekPlan",
  "workers",
  "payments",
] as const;
type MemberSegment = (typeof MEMBER_LABOR_SEGMENTS)[number];

/**
 * Nhân công for a plain member (no linked worker, neither project:manage_labor nor
 * project:view_pay): the weekly plan, to read only, and nothing else. The other segments stay
 * reserved to managers: the backend answers them with nothing for a member, so they say so
 * instead of drawing an empty site, and none of their lists is requested.
 *
 * The plan is the one a view-only account gets (`canEdit` false): no field, no rating
 * button, no add or delete, no editing of "Việc của tôi". No worker is passed in: a member
 * does not see who the other workers are, so a task shows how many are on it, never names,
 * and never pay.
 */
export function MemberLaborTab() {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { projectId } = useSelectedProject();
  const [segment, setSegment] = useState<MemberSegment>("weekPlan");
  const scrollRef = useRef<ScrollView>(null);
  const weekPlanTop = useRef(0);
  const bottomPadding = useChatFabReserve();
  // The plan's reads sit under the project's key: a pull re-reads them too.
  const pullToRefresh = usePullToRefresh([refreshKeys.projects]);

  return (
    <View className="flex-1 bg-paper">
      <ProjectTopBar />
      <ScrollView
        ref={scrollRef}
        refreshControl={pullToRefresh}
        testID="labor-member-scroll"
        className="flex-1"
        contentContainerClassName="px-4 pt-3.5"
        // The plan's week bar stays on screen while its cards scroll: the third child, after
        // the title and the segments.
        stickyHeaderIndices={
          segment === "weekPlan" ? WEEK_PLAN_BAR_STICKY : undefined
        }
        contentContainerStyle={{
          gap: 16,
          paddingBottom:
            segment === "weekPlan"
              ? Math.max(bottomPadding, WEEK_PLAN_DOCK_RESERVE)
              : bottomPadding,
        }}
      >
        <ScreenTitle testID="labor-title">{t("tabs.labor")}</ScreenTitle>
        <Segmented<MemberSegment>
          testID="labor-tab"
          overflow="scroll"
          value={segment}
          onChange={setSegment}
          options={MEMBER_LABOR_SEGMENTS.map((value) => ({
            value,
            label: t(`labor.segments.${value}`),
          }))}
        />
        {segment === "weekPlan" ? (
          <View
            key="week-bar"
            testID="labor-week-bar"
            style={weekPlanBarFrame(tokens)}
            onLayout={(event) => {
              weekPlanTop.current = event.nativeEvent.layout.y;
            }}
          >
            <WeekPlanBar />
          </View>
        ) : null}
        {segment === "weekPlan" ? (
          <View testID="labor-week-plan">
            <WeekPlanTab
              barHosted
              projectId={projectId}
              canEdit={false}
              fullView={false}
              workers={NO_WORKERS}
              colorOf={noColor}
              roleOf={noRole}
              onScrollTo={(y) =>
                scrollRef.current?.scrollTo({
                  y: Math.max(0, weekPlanTop.current + y),
                  animated: true,
                })
              }
            />
          </View>
        ) : (
          <RestrictedNotice message={t("labor.restricted.labor")} />
        )}
      </ScrollView>
      {segment === "weekPlan" ? <WeekPlanDock /> : null}
    </View>
  );
}

const NO_WORKERS: never[] = [];
const noColor = () => "";
const noRole = () => null;
