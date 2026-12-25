import type { ReactNode } from "react";
import CommentaryPanel from "../admin/live/CommentaryPanel.tsx";
import InningsSummaryCard from "../admin/live/InningsSummaryCard.tsx";
import ScorecardPanel from "../admin/live/ScorecardPanel.tsx";
import type {
  CommentaryItem,
  LiveBall,
  LiveInnings,
  ScorecardInnings,
} from "../admin/live/types.ts";
import type { Match } from "../admin/matches/types.ts";
import FanActivePlayers from "./FanActivePlayers.tsx";
import FanModal from "./FanModal.tsx";
import MatchRecapAudioBar from "./MatchRecapAudioBar.tsx";

interface FanLiveMatchPageProps {
  match: Match;
  currentInnings: LiveInnings | null;
  scorecardInnings: ScorecardInnings | null;
  recentBalls: LiveBall[];
  totalBallsInMatch: number;
  loadingAllBalls: boolean;
  onLoadAllBalls: () => void;
  playerName: (id: string | null) => string;
  commentaryItems: CommentaryItem[];
  loadingCommentary: boolean;
  hasMoreCommentary: boolean;
  loadingMoreCommentary: boolean;
  onLoadMoreCommentary: () => void;
  scorecardModalOpen: boolean;
  onOpenScorecardModal: () => void;
  onCloseScorecardModal: () => void;
  summaryModalOpen: boolean;
  onOpenSummaryModal: () => void;
  onCloseSummaryModal: () => void;
  aiEnabled?: boolean;
  voicePlayer?: ReactNode;
}

export default function FanLiveMatchPage({
  match,
  currentInnings,
  scorecardInnings,
  recentBalls,
  totalBallsInMatch,
  loadingAllBalls,
  onLoadAllBalls,
  playerName,
  commentaryItems,
  loadingCommentary,
  hasMoreCommentary,
  loadingMoreCommentary,
  onLoadMoreCommentary,
  scorecardModalOpen,
  onOpenScorecardModal,
  onCloseScorecardModal,
  summaryModalOpen,
  onOpenSummaryModal,
  onCloseSummaryModal,
  aiEnabled = true,
  voicePlayer,
}: FanLiveMatchPageProps) {
  return (
    <>
      <FanActivePlayers
        matchStatus={match.status}
        currentInnings={currentInnings}
        scorecardInnings={scorecardInnings}
        recentBalls={recentBalls}
        playerName={playerName}
        onOpenScorecardModal={onOpenScorecardModal}
        onOpenSummaryModal={onOpenSummaryModal}
      />

      {match.status === "completed" && <MatchRecapAudioBar matchId={match.id} />}

      {voicePlayer}

      <CommentaryPanel
        items={commentaryItems}
        loading={loadingCommentary}
        hasMore={hasMoreCommentary}
        loadingMore={loadingMoreCommentary}
        onLoadMore={onLoadMoreCommentary}
      />

      <FanModal
        open={scorecardModalOpen}
        onClose={onCloseScorecardModal}
        title={`${match.title} — Full Scorecard`}
        subtitle={
          currentInnings
            ? `Innings ${currentInnings.inningsNumber} · ${currentInnings.totalRuns}/${currentInnings.wickets} (${currentInnings.overs} ov)`
            : `${match.format} · ${match.venue}`
        }
        maxWidthClass="max-w-5xl"
      >
        <ScorecardPanel
          recentBalls={recentBalls}
          scorecardInnings={scorecardInnings}
          totalBallsAvailable={totalBallsInMatch}
          loadingAllBalls={loadingAllBalls}
          onLoadAllBalls={onLoadAllBalls}
        />
      </FanModal>

      <FanModal
        open={summaryModalOpen}
        onClose={onCloseSummaryModal}
        title={`${match.title} — AI Innings Summary`}
        subtitle={
          currentInnings
            ? `Innings ${currentInnings.inningsNumber} highlights grounded in match data`
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {!aiEnabled ? (
          <p className="py-8 text-center text-sm font-semibold text-[#64748B]">
            AI innings summary is currently disabled by an administrator.
          </p>
        ) : currentInnings ? (
          <InningsSummaryCard
            matchId={match.id}
            inningsNumber={currentInnings.inningsNumber}
          />
        ) : (
          <p className="py-8 text-center text-sm text-[#64748B]">
            Innings summary will appear once play begins.
          </p>
        )}
      </FanModal>
    </>
  );
}
