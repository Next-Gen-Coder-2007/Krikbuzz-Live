import mongoose from "mongoose";
import { Ball } from "../models/ball.model.js";
import { answerWithVerifiedFactsGemini } from "./gemini.service.js";
import { ScoringRuleError } from "./scoring.engine.js";
import { buildScorecard } from "./scoring.service.js";

export const UNKNOWN_MATCH_DATA_ANSWER =
  "I cannot determine that from the available match data.";

export type AskMatchIntent =
  | "top_scorer"
  | "top_bowler"
  | "run_rate"
  | "runs_needed"
  | "wickets_fallen"
  | "last_over"
  | "match_status"
  | "unknown";

export function classifyMatchQuestion(question: string): AskMatchIntent {
  const q = question.toLowerCase();

  if (/(top\s*scorer|highest\s*score|most\s*runs|leading\s*run|best\s*batter|best\s*batsman)/i.test(q)) {
    return "top_scorer";
  }
  if (/(most\s*wickets|top\s*bowler|leading\s*wicket|best\s*bowler|highest\s*wicket)/i.test(q)) {
    return "top_bowler";
  }
  if (/(runs?\s*(are\s*)?needed|need\s*to\s*win|target|required\s*run\s*rate|\brrr\b|chase)/i.test(q)) {
    return "runs_needed";
  }
  if (/(current\s*run\s*rate|run\s*rate|\bcrr\b|scoring\s*rate)/i.test(q)) {
    return "run_rate";
  }
  if (/(last\s*over|previous\s*over|recent\s*over|what\s*happened\s*in\s*the\s*last)/i.test(q)) {
    return "last_over";
  }
  if (/(how\s*many\s*wickets|wickets?\s*(have\s*)?fallen|wickets?\s*lost|wickets?\s*down)/i.test(q)) {
    return "wickets_fallen";
  }
  if (/(who\s*won|winner|result|score|match\s*status)/i.test(q)) {
    return "match_status";
  }

  return "unknown";
}

export async function askMatchQuestion(matchId: string, question: string) {
  if (!mongoose.Types.ObjectId.isValid(matchId)) {
    throw new ScoringRuleError("Invalid match ID.", 400);
  }

  const intent = classifyMatchQuestion(question);
  if (intent === "unknown") {
    return {
      question,
      intent,
      answer: UNKNOWN_MATCH_DATA_ANSWER,
      facts: null,
      generatedBy: "fallback" as const,
    };
  }

  const scorecard = await buildScorecard(matchId);
  const inningsList = scorecard.innings;

  if (inningsList.length === 0) {
    return {
      question,
      intent,
      answer: UNKNOWN_MATCH_DATA_ANSWER,
      facts: { matchStatus: scorecard.match.status },
      generatedBy: "fallback" as const,
    };
  }

  const currentInnings =
    inningsList.find((i) => i.status === "in_progress") ??
    inningsList[inningsList.length - 1]!;

  let facts: Record<string, unknown> | null = null;
  let fallbackAnswer = UNKNOWN_MATCH_DATA_ANSWER;

  if (intent === "top_scorer") {
    const allBatters = inningsList.flatMap((inn) =>
      inn.batting.map((b) => ({
        name: b.name,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.strikeRate,
        isOut: b.isOut,
        inningsNumber: inn.inningsNumber,
      })),
    );
    if (allBatters.length === 0) {
      return { question, intent, answer: UNKNOWN_MATCH_DATA_ANSWER, facts: null, generatedBy: "fallback" as const };
    }
    const top = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0]!;
    facts = { topScorer: top };
    fallbackAnswer = `${top.name} is currently the top scorer with ${top.runs} run${top.runs === 1 ? "" : "s"} from ${top.balls} ball${top.balls === 1 ? "" : "s"}.`;
  } else if (intent === "top_bowler") {
    const allBowlers = inningsList.flatMap((inn) =>
      inn.bowling.map((bw) => ({
        name: bw.name,
        wickets: bw.wickets,
        runs: bw.runs,
        overs: bw.overs,
        economy: bw.economy,
        inningsNumber: inn.inningsNumber,
      })),
    );
    if (allBowlers.length === 0) {
      return { question, intent, answer: UNKNOWN_MATCH_DATA_ANSWER, facts: null, generatedBy: "fallback" as const };
    }
    const top = [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0]!;
    facts = { topBowler: top };
    fallbackAnswer = `${top.name} has taken the most wickets with ${top.wickets} wicket${top.wickets === 1 ? "" : "s"} for ${top.runs} runs in ${top.overs} overs.`;
  } else if (intent === "run_rate") {
    facts = {
      inningsNumber: currentInnings.inningsNumber,
      score: `${currentInnings.totalRuns}/${currentInnings.wickets}`,
      overs: currentInnings.overs,
      currentRunRate: currentInnings.runRate,
    };
    fallbackAnswer = `The current run rate in Innings ${currentInnings.inningsNumber} is ${currentInnings.runRate.toFixed(2)} (${currentInnings.totalRuns}/${currentInnings.wickets} in ${currentInnings.overs} overs).`;
  } else if (intent === "runs_needed") {
    if (currentInnings.target === null) {
      return {
        question,
        intent,
        answer:
          scorecard.match.status === "completed" && scorecard.match.result
            ? scorecard.match.result.summary
            : "There is no target yet because the chase has not started.",
        facts: { inningsNumber: currentInnings.inningsNumber, target: null },
        generatedBy: "fallback" as const,
      };
    }
    const runsNeeded = Math.max(0, currentInnings.target - currentInnings.totalRuns);
    const ballsRemaining =
      currentInnings.maxOvers !== null
        ? Math.max(0, currentInnings.maxOvers * 6 - currentInnings.legalBalls)
        : null;
    facts = {
      target: currentInnings.target,
      currentScore: currentInnings.totalRuns,
      runsNeeded,
      ballsRemaining,
      requiredRunRate: currentInnings.requiredRunRate,
      matchStatus: scorecard.match.status,
    };
    fallbackAnswer =
      runsNeeded === 0
        ? `The target of ${currentInnings.target} has already been reached.`
        : `${runsNeeded} run${runsNeeded === 1 ? "" : "s"} are needed from ${ballsRemaining ?? "remaining"} ball${ballsRemaining === 1 ? "" : "s"} to reach the target of ${currentInnings.target}.`;
  } else if (intent === "wickets_fallen") {
    const totalWicketsInMatch = inningsList.reduce((sum, inn) => sum + inn.wickets, 0);
    facts = {
      inningsNumber: currentInnings.inningsNumber,
      wicketsInCurrentInnings: currentInnings.wickets,
      totalWicketsInMatch,
      score: `${currentInnings.totalRuns}/${currentInnings.wickets}`,
      overs: currentInnings.overs,
    };
    fallbackAnswer = `${currentInnings.wickets} wicket${currentInnings.wickets === 1 ? " has" : "s have"} fallen in Innings ${currentInnings.inningsNumber} (${totalWicketsInMatch} total in the match).`;
  } else if (intent === "last_over") {
    const matchObjectId = new mongoose.Types.ObjectId(matchId);
    const latestBall = await Ball.findOne({
      matchId: matchObjectId,
      inningsNumber: currentInnings.inningsNumber,
    })
      .sort({ sequence: -1 })
      .select("over")
      .lean();

    if (!latestBall) {
      return { question, intent, answer: UNKNOWN_MATCH_DATA_ANSWER, facts: null, generatedBy: "fallback" as const };
    }

    const overBalls = await Ball.find({
      matchId: matchObjectId,
      inningsNumber: currentInnings.inningsNumber,
      over: latestBall.over,
    })
      .sort({ sequence: 1 })
      .select("over ballInOver totalRuns runsOffBat extras.type wicket.isWicket wicket.kind")
      .lean();

    const overRuns = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);
    const overWickets = overBalls.filter((b) => b.wicket?.isWicket).length;

    facts = {
      inningsNumber: currentInnings.inningsNumber,
      overNumber: latestBall.over + 1,
      runsInOver: overRuns,
      wicketsInOver: overWickets,
      deliveries: overBalls.map((b) =>
        b.wicket?.isWicket
          ? "W"
          : b.extras?.type === "wide"
            ? "Wd"
            : b.extras?.type === "no_ball"
              ? `${b.totalRuns}Nb`
              : String(b.totalRuns),
      ),
    };
    fallbackAnswer = `In Over ${latestBall.over + 1}, ${overRuns} run${overRuns === 1 ? "" : "s"} were scored with ${overWickets} wicket${overWickets === 1 ? "" : "s"} (${(facts.deliveries as string[]).join(", ")}).`;
  } else if (intent === "match_status") {
    facts = {
      status: scorecard.match.status,
      result: scorecard.match.result?.summary ?? null,
      innings: inningsList.map((i) => ({
        inningsNumber: i.inningsNumber,
        score: `${i.totalRuns}/${i.wickets}`,
        overs: i.overs,
      })),
    };
    fallbackAnswer =
      scorecard.match.status === "completed" && scorecard.match.result
        ? scorecard.match.result.summary
        : `The match is ${scorecard.match.status}. Innings ${currentInnings.inningsNumber}: ${currentInnings.totalRuns}/${currentInnings.wickets} in ${currentInnings.overs} overs.`;
  }

  if (!facts) {
    return { question, intent, answer: UNKNOWN_MATCH_DATA_ANSWER, facts: null, generatedBy: "fallback" as const };
  }

  const response = await answerWithVerifiedFactsGemini(question, facts, fallbackAnswer);
  return {
    question,
    intent,
    answer: response.answer,
    facts,
    generatedBy: response.generatedBy,
  };
}
