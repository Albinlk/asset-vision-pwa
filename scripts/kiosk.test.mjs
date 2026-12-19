import assert from "node:assert/strict";
import { test } from "node:test";
import { borrowBlocker, buildBorrowChange, buildReturnChange } from "../src/lib/assets/loans.ts";
import { categoryForLabel, checkCategory, pickItem } from "../src/lib/kiosk/labels.ts";

const box = { x: 0, y: 0, w: 0.5, h: 0.5 };
const det = (label, confidence) => ({ label, confidence, box });

test("pickItem ignores the person holding the item and takes the most confident object", () => {
  assert.equal(pickItem([det("person", 0.99), det("laptop", 0.7), det("mouse", 0.8)]).label, "mouse");
  assert.equal(pickItem([det("person", 0.9)]), null);
  assert.equal(pickItem([]), null);
});

test("categoryForLabel maps COCO labels to register categories", () => {
  assert.equal(categoryForLabel("laptop"), "IT Equipment");
  assert.equal(categoryForLabel("chair"), "Furniture");
  assert.equal(categoryForLabel("giraffe"), null);
});

test("checkCategory compares the QR asset's category with what the camera sees", () => {
  assert.equal(checkCategory("IT Equipment", [det("person", 0.9), det("laptop", 0.8)]), "match");
  assert.equal(checkCategory("IT Equipment", [det("chair", 0.8)]), "mismatch");
  assert.equal(checkCategory("IT Equipment", [det("chair", 0.8), det("keyboard", 0.4)]), "match");
  assert.equal(checkCategory("IT Equipment", [det("person", 0.9), det("giraffe", 0.5)]), "unknown");
});

test("borrowBlocker allows only Available assets without an open loan", () => {
  assert.equal(borrowBlocker({ asset_tag: "AST-0001", status: "Available" }, false), null);
  assert.match(borrowBlocker({ asset_tag: "AST-0001", status: "Available" }, true), /already on loan/);
  assert.match(borrowBlocker({ asset_tag: "AST-0001", status: "Maintenance" }, false), /Maintenance/);
});

test("buildBorrowChange assigns the asset and logs the kiosk loan", () => {
  const change = buildBorrowChange({ assigned_to: null }, "  Aina  ", "2026-12-31", "loan-1");
  assert.deepEqual(change.update, { status: "Assigned", assigned_to: "Aina" });
  assert.equal(change.log.action_type, "ASSIGNED");
  assert.equal(change.log.summary, "Borrowed by Aina until 2026-12-31 (camera kiosk)");
  assert.equal(change.log.metadata.loan_id, "loan-1");
});

test("buildReturnChange releases custody and records a changed condition", () => {
  const same = buildReturnChange({ status: "Assigned", condition: "Good" }, "Aina", "Good", "loan-1");
  assert.deepEqual(same.update, { status: "Available", assigned_to: null });
  assert.equal(same.log.summary, "Returned by Aina (camera kiosk)");

  const worse = buildReturnChange({ status: "Assigned", condition: "Good" }, "Aina", "Fair", "loan-1");
  assert.deepEqual(worse.update, { status: "Available", assigned_to: null, condition: "Fair" });
  assert.match(worse.log.summary, /Good -> Fair/);

  const maintenance = buildReturnChange({ status: "Maintenance", condition: "Good" }, "Aina", null, "loan-1");
  assert.equal(maintenance.update.status, "Maintenance");
});

import { decideFace, enrolmentProblem, FACE_MATCH, similarityPercent } from "../src/lib/kiosk/faces.ts";

const person = (name, similarity) => ({ borrower_id: `id-${name}`, full_name: name, member_id: null, similarity });

test("decideFace preselects only a strong, clear winner", () => {
  assert.equal(decideFace([]).kind, "none");
  assert.equal(decideFace([person("Aisyah", 0.3)]).kind, "none");
  const strong = decideFace([person("Badrul", 0.2), person("Aisyah", 0.72)]);
  assert.equal(strong.kind, "match");
  assert.equal(strong.best.full_name, "Aisyah");
  assert.equal(decideFace([person("Aisyah", FACE_MATCH.possible + 0.01)]).kind, "possible");
  // Two people almost equally close: suggest, never preselect.
  const tie = decideFace([person("Aisyah", 0.7), person("Badrul", 0.66)]);
  assert.equal(tie.kind, "possible");
  assert.equal(tie.best.full_name, "Aisyah");
});

const face = (overrides = {}) => ({ score: 0.95, size_px: 180, sharpness: 300, box: { x: 0, y: 0, w: 0.3, h: 0.4 }, embedding: [], ...overrides });

test("enrolmentProblem wants exactly one large, clear face", () => {
  assert.equal(enrolmentProblem([face()]), null);
  assert.match(enrolmentProblem([]), /No face/);
  assert.match(enrolmentProblem([face(), face()]), /More than one/);
  assert.match(enrolmentProblem([face({ size_px: 60 })]), /too small/);
  assert.match(enrolmentProblem([face({ score: 0.6 })]), /isn't clear/);
  assert.match(enrolmentProblem([face({ sharpness: 5 })]), /blurry/);
});

test("similarityPercent clamps to 0-100", () => {
  assert.equal(similarityPercent(0.724), 72);
  assert.equal(similarityPercent(-0.2), 0);
  assert.equal(similarityPercent(1.3), 100);
});
