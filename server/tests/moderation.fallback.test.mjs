import test from "node:test";
import assert from "node:assert/strict";
import { moderateChatMessageWithGemini } from "../dist/services/gemini.service.js";

test("moderation fallback allows normal cricket banter when Gemini is disabled", async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const res = await moderateChatMessageWithGemini("What a massive six by Kohli! India winning this!");
    assert.equal(res.allowed, true);
    assert.equal(res.moderatedBy, "fallback");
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
