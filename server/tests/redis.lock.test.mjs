import test from "node:test";
import assert from "node:assert/strict";
import {
  acquireDistributedLock,
  renewDistributedLock,
} from "../dist/config/redis.js";

test("distributed lock allows single-instance mode when REDIS_URL is unset", async () => {
  const prev = process.env.REDIS_URL;
  delete process.env.REDIS_URL;
  try {
    assert.equal(await acquireDistributedLock("krikbuzz:test:lock", 5000), true);
    assert.equal(await renewDistributedLock("krikbuzz:test:lock", 5000), true);
  } finally {
    if (prev !== undefined) process.env.REDIS_URL = prev;
  }
});

test("distributed lock fails closed when REDIS_URL is configured but Redis client is not ready", async () => {
  const prev = process.env.REDIS_URL;
  process.env.REDIS_URL = "redis://127.0.0.1:6399";
  try {
    assert.equal(await acquireDistributedLock("krikbuzz:test:lock", 5000), false);
    assert.equal(await renewDistributedLock("krikbuzz:test:lock", 5000), false);
  } finally {
    if (prev !== undefined) process.env.REDIS_URL = prev;
    else delete process.env.REDIS_URL;
  }
});
