import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { signAccessToken, requireAuth } from "../dist/middleware/auth.middleware.js";

process.env.JWT_SECRET = process.env.JWT_SECRET || "unit-test-jwt-secret-at-least-32-chars";

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    locals: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test("bcrypt hashes passwords securely with cost factor 12", async () => {
  const hash = await bcrypt.hash("StrongPass123", 12);
  assert.ok(hash.startsWith("$2a$12$") || hash.startsWith("$2b$12$"));
  assert.equal(await bcrypt.compare("StrongPass123", hash), true);
  assert.equal(await bcrypt.compare("WrongPass123", hash), false);
});

test("requireAuth rejects missing, invalid, and expired tokens with 401", async () => {
  for (const headers of [
    {},
    { authorization: "Bearer not-a-valid-jwt" },
    {
      authorization: `Bearer ${jwt.sign(
        { sub: "user1", role: "fan" },
        process.env.JWT_SECRET,
        { expiresIn: -10 },
      )}`,
    },
  ]) {
    const req = { headers, cookies: {}, method: "GET" };
    const res = createMockRes();
    let nextCalled = false;
    await requireAuth(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
  }
});

test("signAccessToken preserves role and optional readOnly flag", () => {
  const previewToken = signAccessToken("u-preview", "admin", { readOnly: true });
  const decodedPreview = jwt.verify(previewToken, process.env.JWT_SECRET);
  assert.equal(decodedPreview.sub, "u-preview");
  assert.equal(decodedPreview.role, "admin");
  assert.equal(decodedPreview.readOnly, true);

  const fanToken = signAccessToken("u-fan", "fan");
  const decodedFan = jwt.verify(fanToken, process.env.JWT_SECRET);
  assert.equal(decodedFan.role, "fan");
  assert.equal(decodedFan.readOnly, undefined);
});
