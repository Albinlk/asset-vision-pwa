// Run: npm test  (Node's built-in runner; .ts imports use Node's type stripping)
import assert from "node:assert/strict";
import { test } from "node:test";
import { base64ImageSchema } from "../src/lib/ai/image-input.ts";
import { isProtectedPath, shellHomePath } from "../src/lib/device.ts";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148";
const ANDROID_PHONE = "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/131 Mobile Safari/537.36";
const ANDROID_TABLET = "Mozilla/5.0 (Linux; Android 15; SM-X910) Chrome/131 Safari/537.36";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) Safari/604.1";
const DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131 Safari/537.36";

test("shell routing: cookie wins, then phone UA goes to /m, tablets and desktops to /dashboard", () => {
  assert.equal(shellHomePath("desktop", IPHONE), "/dashboard");
  assert.equal(shellHomePath("mobile", DESKTOP), "/m");
  assert.equal(shellHomePath(undefined, IPHONE), "/m");
  assert.equal(shellHomePath(undefined, ANDROID_PHONE), "/m");
  assert.equal(shellHomePath(undefined, ANDROID_TABLET), "/dashboard");
  assert.equal(shellHomePath(undefined, IPAD), "/dashboard");
  assert.equal(shellHomePath(undefined, DESKTOP), "/dashboard");
  assert.equal(shellHomePath("garbage", null), "/dashboard");
});

test("protected paths", () => {
  for (const p of ["/dashboard", "/dashboard/team", "/m", "/m/snap"]) assert.ok(isProtectedPath(p), p);
  for (const p of ["/", "/login", "/media", "/dashboards", "https://evil.example/m"]) assert.ok(!isProtectedPath(p), p);
});

test("base64 image input", () => {
  const raw = Buffer.alloc(300, 7).toString("base64");
  assert.equal(base64ImageSchema.parse(raw), raw);
  assert.equal(base64ImageSchema.parse(`data:image/jpeg;base64,${raw}`), raw);
  assert.ok(!base64ImageSchema.safeParse("not base64 at all!".repeat(10)).success);
  assert.ok(!base64ImageSchema.safeParse("abc").success);
  assert.equal(base64ImageSchema.safeParse("A".repeat(10_000_004)).error?.issues[0].code, "too_big");
});

test("protected paths keep their query for the post-login redirect", () => {
  assert.ok(isProtectedPath("/m/audit?asset=3f2c8a1e-9b7d-4c21-a0e5-6d4b2f1c9e88"));
  assert.ok(!isProtectedPath("//evil.example/m/audit"));
});
