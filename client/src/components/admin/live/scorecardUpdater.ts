import {
  resolveId,
  type BattingScorecardRow,
  type BowlingScorecardRow,
  type LiveBall,
  type LiveInnings,
  type MatchScorecard,
  type PlayerMini,
  type ScorecardInnings,
} from "./types.ts";

function formatOversLocal(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

function calcRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

function resolveName(
  val: string | PlayerMini | null | undefined,
  lookup: (id: string) => string,
): { id: string; name: string } {
  if (!val) return { id: "", name: "Unknown" };
  if (typeof val === "object") {
    const id = val._id ?? val.id ?? "";
    const name = val.displayName || val.fullName || lookup(id) || "Unknown";
    return { id, name };
  }
  return { id: val, name: lookup(val) || "Unknown" };
}

function buildEmptyScorecardInnings(innings: LiveInnings): ScorecardInnings {
  return {
    ...innings,
    batting: [],
    bowling: [],
    fallOfWickets: [],
  };
}

/**
 * Incrementally applies a single committed ball delivery onto the current
 * in-memory MatchScorecard without triggering a full GET /scorecard request.
 */
export function applyBallToScorecard(
  prev: MatchScorecard | null,
  ball: LiveBall,
  updatedInnings: LiveInnings | undefined,
  lookupName: (id: string) => string,
): MatchScorecard | null {
  if (!prev) return prev;

  const existingIdx = prev.innings.findIndex(
    (inn) => inn.inningsNumber === ball.inningsNumber,
  );

  // If this ball starts a newly-created innings not yet in scorecard, seed it
  if (existingIdx === -1 && !updatedInnings) {
    return prev;
  }

  const baseInnings: ScorecardInnings =
    existingIdx === -1
      ? buildEmptyScorecardInnings(updatedInnings!)
      : prev.innings[existingIdx]!;

  // Guard against applying the same or older sequence twice
  if (ball.sequence <= baseInnings.lastBallSequence && existingIdx !== -1) {
    return prev;
  }

  const striker = resolveName(ball.striker, lookupName);
  const nonStriker = resolveName(ball.nonStriker, lookupName);
  const bowler = resolveName(ball.bowler, lookupName);

  // Clone batting & bowling arrays shallowly
  const batting: BattingScorecardRow[] = baseInnings.batting.map((r) => ({ ...r }));
  const bowling: BowlingScorecardRow[] = baseInnings.bowling.map((r) => ({ ...r }));
  const fallOfWickets = baseInnings.fallOfWickets.slice();

  const ensureBatter = (id: string, name: string): BattingScorecardRow => {
    let row = batting.find((r) => r.playerId === id);
    if (!row) {
      row = {
        playerId: id,
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        dismissal: "not out",
      };
      batting.push(row);
    }
    return row;
  };

  const ensureBowler = (id: string, name: string): BowlingScorecardRow => {
    let row = bowling.find((r) => r.playerId === id);
    if (!row) {
      row = {
        playerId: id,
        name,
        legalBalls: 0,
        overs: "0.0",
        maidens: 0,
        runs: 0,
        wickets: 0,
        wides: 0,
        noBalls: 0,
        economy: 0,
      };
      bowling.push(row);
    }
    return row;
  };

  const batterRow = ensureBatter(striker.id, striker.name);
  ensureBatter(nonStriker.id, nonStriker.name);
  const bowlerRow = ensureBowler(bowler.id, bowler.name);

  if (ball.extras.type !== "wide" && ball.extras.type !== "penalty") {
    batterRow.balls += 1;
  }
  batterRow.runs += ball.runsOffBat;
  if (ball.boundaryType === "four") batterRow.fours += 1;
  if (ball.boundaryType === "six") batterRow.sixes += 1;
  batterRow.strikeRate =
    batterRow.balls > 0 ? Number(((batterRow.runs * 100) / batterRow.balls).toFixed(2)) : 0;

  if (ball.isLegalDelivery) bowlerRow.legalBalls += 1;
  bowlerRow.runs += ball.bowlerRunsConceded;
  bowlerRow.wides += ball.extras.wide;
  bowlerRow.noBalls += ball.extras.noBall;
  if (ball.isBowlerWicket) bowlerRow.wickets += 1;
  bowlerRow.overs = formatOversLocal(bowlerRow.legalBalls);
  bowlerRow.economy = calcRate(bowlerRow.runs, bowlerRow.legalBalls);

  const nextLegalBalls = updatedInnings
    ? updatedInnings.legalBalls
    : baseInnings.legalBalls + (ball.isLegalDelivery ? 1 : 0);
  const nextTotalRuns = updatedInnings
    ? updatedInnings.totalRuns
    : baseInnings.totalRuns + ball.totalRuns;
  const nextWickets = updatedInnings
    ? updatedInnings.wickets
    : baseInnings.wickets + (ball.wicket?.isWicket ? 1 : 0);

  if (ball.wicket?.isWicket) {
    const outInfo = resolveName(ball.wicket.playerOut ?? striker.id, lookupName);
    const outRow = ensureBatter(outInfo.id, outInfo.name);
    outRow.isOut = true;
    const fielder = ball.wicket.fielder
      ? resolveName(ball.wicket.fielder, lookupName).name
      : null;
    const kind = ball.wicket.kind ?? "out";
    outRow.dismissal =
      kind === "caught" && fielder
        ? `c ${fielder} b ${bowler.name}`
        : kind === "run_out" && fielder
          ? `run out (${fielder})`
          : kind === "stumped" && fielder
            ? `st ${fielder} b ${bowler.name}`
            : kind === "bowled"
              ? `b ${bowler.name}`
              : kind === "lbw"
                ? `lbw b ${bowler.name}`
                : kind.replace(/_/g, " ");

    fallOfWickets.push({
      wicketNumber: nextWickets,
      runs: nextTotalRuns,
      overs: formatOversLocal(nextLegalBalls),
      playerOut: outInfo.name,
      kind,
    });
  }

  const nextExtras = updatedInnings
    ? updatedInnings.extras
    : {
        wide: baseInnings.extras.wide + ball.extras.wide,
        noBall: baseInnings.extras.noBall + ball.extras.noBall,
        bye: baseInnings.extras.bye + ball.extras.bye,
        legBye: baseInnings.extras.legBye + ball.extras.legBye,
        penalty: baseInnings.extras.penalty + ball.extras.penalty,
        total: baseInnings.extras.total + ball.extras.total,
      };

  const mergedInnings: ScorecardInnings = {
    ...baseInnings,
    ...(updatedInnings ?? {}),
    battingTeam: updatedInnings?.battingTeam ?? baseInnings.battingTeam,
    bowlingTeam: updatedInnings?.bowlingTeam ?? baseInnings.bowlingTeam,
    totalRuns: nextTotalRuns,
    wickets: nextWickets,
    legalBalls: nextLegalBalls,
    overs: formatOversLocal(nextLegalBalls),
    runRate: updatedInnings?.runRate ?? calcRate(nextTotalRuns, nextLegalBalls),
    extras: nextExtras,
    lastBallSequence: Math.max(baseInnings.lastBallSequence, ball.sequence),
    batting,
    bowling,
    fallOfWickets,
  };

  const nextInnings = prev.innings.slice();
  if (existingIdx === -1) {
    nextInnings.push(mergedInnings);
    nextInnings.sort((a, b) => a.inningsNumber - b.inningsNumber);
  } else {
    nextInnings[existingIdx] = mergedInnings;
  }

  return {
    ...prev,
    innings: nextInnings,
  };
}

/**
 * Merges an innings_update WS event (start innings, batter/bowler change,
 * completion) into the existing MatchScorecard without refetching.
 */
export function applyInningsUpdateToScorecard(
  prev: MatchScorecard | null,
  updatedInnings: LiveInnings,
): MatchScorecard | null {
  if (!prev) return prev;

  const idx = prev.innings.findIndex(
    (inn) =>
      inn.inningsNumber === updatedInnings.inningsNumber ||
      resolveId(inn.id) === resolveId(updatedInnings.id),
  );

  const nextInnings = prev.innings.slice();
  if (idx === -1) {
    nextInnings.push(buildEmptyScorecardInnings(updatedInnings));
    nextInnings.sort((a, b) => a.inningsNumber - b.inningsNumber);
  } else {
    nextInnings[idx] = {
      ...nextInnings[idx]!,
      ...updatedInnings,
      // Preserve populated team objects when WS payload carries string IDs
      battingTeam:
        typeof updatedInnings.battingTeam === "object"
          ? updatedInnings.battingTeam
          : nextInnings[idx]!.battingTeam,
      bowlingTeam:
        typeof updatedInnings.bowlingTeam === "object"
          ? updatedInnings.bowlingTeam
          : nextInnings[idx]!.bowlingTeam,
    };
  }

  return {
    ...prev,
    innings: nextInnings,
  };
}
