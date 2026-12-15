import assert from "node:assert/strict";
import { test } from "node:test";
import { buildAssignChange, buildAuditChange, buildMaintenanceChange } from "../src/lib/assets/audit.ts";
import {
  ACTIVE_LOCATION_KEY,
  RECENT_LOCATIONS_KEY,
  normalizeLocation,
  readActiveLocation,
  readRecentLocations,
  writeActiveLocation,
} from "../src/lib/location.ts";
import { matchScannedAsset, parseScanValue } from "../src/lib/scan.ts";

const ID = "3f2c8a1e-9b7d-4c21-a0e5-6d4b2f1c9e88";
const OTHER = "11111111-2222-4333-8444-555555555555";

test("parseScanValue: printed QR URLs, bare uuids, codes", () => {
  assert.deepEqual(parseScanValue(`https://assets.example.com/m/audit?asset=${ID}`), { kind: "asset-id", id: ID });
  assert.deepEqual(parseScanValue(`http://192.168.1.5:3000/m/audit/?asset=${ID.toUpperCase()}&x=1`), { kind: "asset-id", id: ID });
  assert.deepEqual(parseScanValue(`  ${ID}  `), { kind: "asset-id", id: ID });
  assert.deepEqual(parseScanValue("AST-0042"), { kind: "code", code: "AST-0042" });
  assert.deepEqual(parseScanValue("   "), { kind: "empty" });
  // Other URLs (e.g. a vendor QR) are codes, not asset ids.
  assert.deepEqual(parseScanValue(`https://evil.example/phish?asset=${ID}`), { kind: "code", code: `https://evil.example/phish?asset=${ID}` });
  assert.equal(parseScanValue("https://x.example/m/audit?asset=not-a-uuid").kind, "code");
  assert.equal(parseScanValue("http://[bad").kind, "code");
});

test("matchScannedAsset: id, then tag, barcode, serial (case-insensitive)", () => {
  const assets = [
    { id: ID, asset_tag: "AST-0001", barcode: "4006381333931", serial_number: "SN-XYZ" },
    { id: OTHER, asset_tag: "AST-0002", barcode: "SN-XYZ", serial_number: "PF3ABC" },
  ];
  assert.equal(matchScannedAsset(assets, `https://h/m/audit?asset=${OTHER}`)?.asset_tag, "AST-0002");
  assert.equal(matchScannedAsset(assets, "ast-0001")?.id, ID);
  assert.equal(matchScannedAsset(assets, "4006381333931")?.id, ID);
  assert.equal(matchScannedAsset(assets, "sn-xyz")?.id, OTHER, "barcode beats serial");
  assert.equal(matchScannedAsset(assets, "pf3abc")?.id, OTHER);
  assert.equal(matchScannedAsset(assets, "nope"), null);
  assert.equal(matchScannedAsset(assets, "99999999-2222-4333-8444-555555555555"), null);
  assert.equal(matchScannedAsset(assets, ""), null);
});

test("buildAuditChange: stamps time, moves only when location differs", () => {
  const now = new Date("2026-12-11T08:00:00Z");
  const same = buildAuditChange({ location: "HQ Floor 3" }, " hq floor 3 ", now);
  assert.deepEqual(same.update, { last_audited_at: "2026-12-11T08:00:00.000Z" });
  assert.equal(same.log.action_type, "AUDITED");
  assert.equal(same.log.summary, "Audited at HQ Floor 3");

  const moved = buildAuditChange({ location: "HQ Floor 3" }, "Warehouse B", now);
  assert.equal(moved.update.location, "Warehouse B");
  assert.equal(moved.log.summary, "Audited at Warehouse B (moved from HQ Floor 3)");
  assert.deepEqual(moved.log.metadata, { moved: true, from: "HQ Floor 3", to: "Warehouse B" });

  assert.equal(buildAuditChange({ location: "HQ" }, null, now).update.location, undefined, "no active location = no move");
});

test("buildAssignChange: check out, release, no-op, status rules", () => {
  const out = buildAssignChange({ assigned_to: null, status: "Available" }, " Siti ");
  assert.deepEqual(out.update, { assigned_to: "Siti", status: "Assigned" });
  assert.equal(out.log.action_type, "ASSIGNED");
  assert.equal(out.log.summary, "Checked out to Siti");

  const release = buildAssignChange({ assigned_to: "Siti", status: "Assigned" }, "");
  assert.deepEqual(release.update, { assigned_to: null, status: "Available" });
  assert.equal(release.log.summary, "Released from Siti");

  assert.equal(buildAssignChange({ assigned_to: "Siti", status: "Assigned" }, "Siti"), null);
  assert.equal(buildAssignChange({ assigned_to: null, status: "Maintenance" }, "Ali").update.status, "Maintenance");
});

test("buildMaintenanceChange: status + stamped note", () => {
  const now = new Date("2026-12-11T08:00:00Z");
  const change = buildMaintenanceChange({ status: "Assigned", notes: "Old note" }, " Cracked screen ", now);
  assert.equal(change.update.status, "Maintenance");
  assert.equal(change.update.notes, "Old note\n[Maintenance 2026-12-11] Cracked screen");
  assert.equal(change.log.action_type, "STATUS_CHANGE");
  assert.equal(change.log.summary, "Flagged for maintenance: Cracked screen (was Assigned)");
  const bare = buildMaintenanceChange({ status: "Available", notes: null }, "", now);
  assert.equal(bare.update.notes, undefined);
  assert.equal(bare.log.summary, "Flagged for maintenance (was Available)");
});

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
    data,
  };
}

test("location storage: normalize, presets, recent customs, broken storage", () => {
  assert.equal(normalizeLocation("  Lab   2  "), "Lab 2");
  assert.equal(normalizeLocation("   "), null);
  assert.equal(normalizeLocation("x".repeat(200)).length, 120);

  const store = fakeStorage();
  assert.equal(readActiveLocation(store), null);
  assert.equal(writeActiveLocation(store, "HQ Floor 3"), "HQ Floor 3");
  assert.deepEqual(readRecentLocations(store), [], "presets are not added to recents");

  writeActiveLocation(store, "Lab 2");
  writeActiveLocation(store, "Store B");
  writeActiveLocation(store, " lab   2 ");
  assert.equal(readActiveLocation(store), "lab 2");
  assert.deepEqual(readRecentLocations(store), ["lab 2", "Store B"], "deduplicated, newest first");
  for (const name of ["A", "B", "C", "D", "E", "F"]) writeActiveLocation(store, `Room ${name}`);
  assert.equal(readRecentLocations(store).length, 5);

  assert.equal(writeActiveLocation(store, ""), null);
  assert.equal(store.data.has(ACTIVE_LOCATION_KEY), false);

  assert.deepEqual(readRecentLocations(fakeStorage({ [RECENT_LOCATIONS_KEY]: "{not json" })), []);
  assert.deepEqual(readRecentLocations(fakeStorage({ [RECENT_LOCATIONS_KEY]: '["ok", 5, null, "  "]' })), ["ok"]);
  const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => {} };
  assert.equal(readActiveLocation(blocked), null);
  assert.equal(writeActiveLocation(blocked, "Lab"), "Lab");
});
