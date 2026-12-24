import type { ChatMessageItem } from "../admin/live/useMatchWebSocket.ts";
import {
  FanChatPreviewCard,
  LeaderboardPreviewCard,
  QuickAskMatchCard,
  QuickPredictionCard,
  WinProbabilityCard,
  type FanLeaderboardEntry,
} from "./FanDashboardWidgets.tsx";
import type { FanNavTab } from "./FanSidebar.tsx";

interface FanRightRailProps {
  matchId: string;
  matchStatus: "upcoming" | "live" | "completed";
  teamAName: string;
  teamBName: string;
  teamAPct: number;
  teamBPct: number;
  inningsNumber: number | null;
  currentOvers?: string | null;
  predictionsRefreshTick: number;
  leaderboard: FanLeaderboardEntry[];
  chatMessages: ChatMessageItem[];
  onNavigateTab: (tab: FanNavTab) => void;
}

export default function FanRightRail({
  matchId,
  matchStatus,
  teamAName,
  teamBName,
  teamAPct,
  teamBPct,
  inningsNumber,
  currentOvers,
  predictionsRefreshTick,
  leaderboard,
  chatMessages,
  onNavigateTab,
}: FanRightRailProps) {
  return (
    <aside className="min-w-0 space-y-4">
      {matchStatus === "live" && (
        <WinProbabilityCard
          teamAName={teamAName}
          teamBName={teamBName}
          teamAPct={teamAPct}
          teamBPct={teamBPct}
        />
      )}
      {matchStatus === "live" && (
        <QuickPredictionCard
          matchId={matchId}
          inningsNumber={inningsNumber}
          currentOvers={currentOvers}
          refreshSignal={predictionsRefreshTick}
        />
      )}
      <LeaderboardPreviewCard
        entries={leaderboard}
        onSeeAll={() => onNavigateTab("predictions")}
      />
      <FanChatPreviewCard
        messages={chatMessages}
        onSeeAll={() => onNavigateTab("chat")}
      />
      <QuickAskMatchCard matchId={matchId} />
    </aside>
  );
}
