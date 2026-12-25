import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateRequiredRunRate,
  calculateRunRate,
  computeDeliveryOutcome,
  formatOvers,
  getDefaultMaxOversForFormat,
  getMaxOversPerBowler,
  isBowlerCreditedWicket,
  ScoringRuleError,
} from "../dist/services/scoring.engine.js";

function makeState(overrides = {}) {
  return {
    totalRuns: 0,
    wickets: 0,
    legalBalls: 0,
    maxOvers: 20,
    target: null,
    currentStriker: "batter-1",
    currentNonStriker: "batter-2",
    currentBowler: "bowler-1",
    extras: { wide: 0, noBall: 0, bye: 0, legBye: 0, penalty: 0, total: 0 },
    ...overrides,
  };
}

test("formatOvers formats legal balls into cricket notation", () => {
  assert.equal(formatOvers(0), "0.0");
  assert.equal(formatOvers(5), "0.5");
  assert.equal(formatOvers(6), "1.0");
  assert.equal(formatOvers(119), "19.5");
  assert.equal(formatOvers(120), "20.0");
});

test("calculateRunRate and calculateRequiredRunRate handle zero and positive balls", () => {
  assert.equal(calculateRunRate(0, 0), 0);
  assert.equal(calculateRunRate(60, 36), 10);
  assert.equal(calculateRequiredRunRate(120, 100, 20, 108), 10);
  assert.equal(calculateRequiredRunRate(100, 105, 20, 108), 0);
});

test("format defaults and bowler quota follow cricket rules", () => {
  assert.equal(getDefaultMaxOversForFormat("T20"), 20);
  assert.equal(getDefaultMaxOversForFormat("ODI"), 50);
  assert.equal(getDefaultMaxOversForFormat("TEST"), null);
  assert.equal(getMaxOversPerBowler("T20", 20), 4);
  assert.equal(getMaxOversPerBowler("ODI", 50), 10);
  assert.equal(getMaxOversPerBowler("TEST", null), null);
});

test("isBowlerCreditedWicket excludes run_out", () => {
  assert.equal(isBowlerCreditedWicket("bowled"), true);
  assert.equal(isBowlerCreditedWicket("caught"), true);
  assert.equal(isBowlerCreditedWicket("run_out"), false);
});

test("single run rotates strike and increments legalBalls", () => {
  const out = computeDeliveryOutcome(makeState(), { runsOffBat: 1 });
  assert.equal(out.totalRuns, 1);
  assert.equal(out.isLegalDelivery, true);
  assert.equal(out.strikeRotated, true);
  assert.equal(out.overCompleted, false);
  assert.equal(out.isBoundary, false);
});

test("four and six mark boundary metadata correctly", () => {
  const four = computeDeliveryOutcome(makeState(), { runsOffBat: 4 });
  assert.equal(four.isBoundary, true);
  assert.equal(four.boundaryType, "four");
  assert.equal(four.strikeRotated, false);

  const six = computeDeliveryOutcome(makeState(), { runsOffBat: 6 });
  assert.equal(six.isBoundary, true);
  assert.equal(six.boundaryType, "six");
  assert.equal(six.bowlerRunsConceded, 6);
});

test("wide delivery is illegal and adds extra run", () => {
  const out = computeDeliveryOutcome(makeState(), { extraType: "wide", extraRuns: 0 });
  assert.equal(out.isLegalDelivery, false);
  assert.equal(out.totalRuns, 1);
  assert.equal(out.extras.wide, 1);
  assert.equal(out.extras.total, 1);
  assert.equal(out.bowlerRunsConceded, 1);
});

test("wide with runsOffBat throws ScoringRuleError", () => {
  assert.throws(
    () => computeDeliveryOutcome(makeState(), { extraType: "wide", runsOffBat: 2 }),
    ScoringRuleError,
  );
});

test("no-ball with runsOffBat adds both penalty and bat runs", () => {
  const out = computeDeliveryOutcome(makeState(), { extraType: "no_ball", runsOffBat: 4 });
  assert.equal(out.isLegalDelivery, false);
  assert.equal(out.totalRuns, 5);
  assert.equal(out.extras.noBall, 1);
  assert.equal(out.isBoundary, true);
  assert.equal(out.boundaryType, "four");
});

test("6th legal ball completes over and rotates strike", () => {
  const out = computeDeliveryOutcome(makeState({ legalBalls: 5 }), { runsOffBat: 0 });
  assert.equal(out.overCompleted, true);
  assert.equal(out.ballInOver, 6);
  assert.equal(out.strikeRotated, true);
});

test("10th wicket ends innings with all_out", () => {
  const out = computeDeliveryOutcome(makeState({ wickets: 9 }), {
    wicket: { kind: "bowled" },
  });
  assert.equal(out.inningsCompleted, true);
  assert.equal(out.endReason, "all_out");
  assert.equal(out.isBowlerWicket, true);
});

test("reaching chase target completes innings with target_reached", () => {
  const out = computeDeliveryOutcome(makeState({ totalRuns: 149, target: 150 }), {
    runsOffBat: 1,
  });
  assert.equal(out.inningsCompleted, true);
  assert.equal(out.endReason, "target_reached");
});
