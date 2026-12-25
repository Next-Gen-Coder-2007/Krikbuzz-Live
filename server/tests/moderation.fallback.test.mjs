import test from "node:test";
import assert from "node:assert/strict";
import { moderateChatMessageWithGemini } from "../dist/services/gemini.service.js";

test("moderation fallback allows normal cricket banter and avoids false positives", async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const safeSamples = [
      "What a massive six by Kohli! India winning this!",
      "What a killer yorker by Bumrah!",
      "Classic cover drive, pure class from Gill",
      "Pass the strike to the finisher, Assam crowd loving it",
      "Bahut badhiya bowling! Shandar wicket!",
    ];
    for (const msg of safeSamples) {
      const res = await moderateChatMessageWithGemini(msg);
      assert.equal(res.allowed, true, `Expected safe message to be allowed: ${msg}`);
      assert.equal(res.moderatedBy, "fallback");
    }
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});

test("moderation fallback blocks literal and obfuscated abusive messages", async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const abusiveSamples = [
      "you fucking idiot",
      "f.u.c.k this umpire",
      "you b1tch",
      "total a$$hole",
      "f u c k off",
      "fuuuuuck",
      "https://spam1.test https://spam2.test https://spam3.test",
    ];
    for (const msg of abusiveSamples) {
      const res = await moderateChatMessageWithGemini(msg);
      assert.equal(res.allowed, false, `Expected message to be blocked: ${msg}`);
      assert.equal(res.moderatedBy, "fallback");
    }
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});
