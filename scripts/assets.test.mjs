import assert from "node:assert/strict";
import { test } from "node:test";
import { batchRowsToInserts, toReviewRows } from "../src/lib/assets/batch.ts";
import { describeAssetChanges } from "../src/lib/assets/changes.ts";
import { assetsToCsv, escapeCsvCell } from "../src/lib/assets/csv.ts";
import { EMPTY_FILTERS, distinctLocations, filterAssets, sortAssets } from "../src/lib/assets/filters.ts";
import { computeDashboardStats } from "../src/lib/assets/stats.ts";
import { roleChangeError } from "../src/lib/team.ts";

const asset = (overrides) => ({
  id: "x",
  asset_tag: "AST-0001",
  name: "Laptop",
  category: "IT Equipment",
  brand: null,
  model: null,
  serial_number: null,
  barcode: null,
  condition: "Good",
  status: "Available",
  location: "HQ",
  assigned_to: null,
  purchase_price: null,
  purchase_date: null,
  notes: null,
  last_audited_at: null,
  created_at: "2026-12-01T00:00:00Z",
  ...overrides,
});

const fleet = [
  asset({ asset_tag: "AST-0002", name: "ThinkPad X1", brand: "Lenovo", serial_number: "PF-3XY9", location: "HQ", purchase_price: 1500 }),
  asset({ asset_tag: "AST-0010", name: "Aeron Chair", category: "Furniture", brand: "Herman Miller", location: "Branch", assigned_to: "Siti Aminah", status: "Assigned", purchase_price: 900 }),
  asset({ asset_tag: "AST-0003", name: "Drill", category: "Tools & Machinery", barcode: "4006381333931", status: "Maintenance", condition: "Poor", location: "Warehouse" }),
];

test("filterAssets: multi-term search across tag, serial, barcode, brand, assignee", () => {
  const names = (filters) => filterAssets(fleet, { ...EMPTY_FILTERS, ...filters }).map((a) => a.name);
  assert.deepEqual(names({}), ["ThinkPad X1", "Aeron Chair", "Drill"]);
  assert.deepEqual(names({ query: "pf-3xy" }), ["ThinkPad X1"]);
  assert.deepEqual(names({ query: "  siti   aeron " }), ["Aeron Chair"]);
  assert.deepEqual(names({ query: "4006381" }), ["Drill"]);
  assert.deepEqual(names({ query: "ast-0010" }), ["Aeron Chair"]);
  assert.deepEqual(names({ query: "lenovo chair" }), []);
  assert.deepEqual(names({ category: "Furniture" }), ["Aeron Chair"]);
  assert.deepEqual(names({ status: "Maintenance", condition: "Poor", location: "Warehouse" }), ["Drill"]);
  assert.deepEqual(names({ location: "HQ", query: "drill" }), []);
});

test("sortAssets: natural order, direction, empty values last", () => {
  assert.deepEqual(sortAssets(fleet, "asset_tag", "asc").map((a) => a.asset_tag), ["AST-0002", "AST-0003", "AST-0010"]);
  assert.deepEqual(sortAssets(fleet, "purchase_price", "desc").map((a) => a.purchase_price), [1500, 900, null]);
  assert.deepEqual(sortAssets(fleet, "purchase_price", "asc").map((a) => a.purchase_price), [900, 1500, null]);
  assert.notEqual(sortAssets(fleet, "name", "asc"), fleet, "returns a new array");
  assert.deepEqual(distinctLocations(fleet), ["Branch", "HQ", "Warehouse"]);
});

test("escapeCsvCell: quoting and formula-injection guard", () => {
  assert.equal(escapeCsvCell(null), "");
  assert.equal(escapeCsvCell("plain"), "plain");
  assert.equal(escapeCsvCell('say "hi", ok'), '"say ""hi"", ok"');
  assert.equal(escapeCsvCell("line1\nline2"), '"line1\nline2"');
  assert.equal(escapeCsvCell("=HYPERLINK(\"x\")"), '"\'=HYPERLINK(""x"")"');
  assert.equal(escapeCsvCell("+60123"), "'+60123");
  assert.equal(escapeCsvCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(escapeCsvCell(" padded "), '" padded "');
  assert.equal(escapeCsvCell(-12.5), "-12.5");
  assert.equal(escapeCsvCell(Number.NaN), "");
});

test("assetsToCsv: financial columns only when allowed", () => {
  const withMoney = assetsToCsv(fleet, { includeFinancial: true }).split("\r\n");
  const without = assetsToCsv(fleet, { includeFinancial: false }).split("\r\n");
  assert.equal(withMoney.length, 4);
  assert.ok(withMoney[0].endsWith("purchase_price,purchase_date"));
  assert.ok(withMoney[1].includes(",1500,"));
  assert.ok(!without[0].includes("purchase_price"));
  assert.ok(!without.join("\n").includes("1500"));
});

test("roleChangeError: never demote the last admin", () => {
  const solo = [{ id: "a", role: "admin" }, { id: "b", role: "auditor" }];
  assert.match(roleChangeError(solo, "a", "auditor"), /at least one admin/);
  assert.equal(roleChangeError(solo, "b", "admin"), null);
  assert.equal(roleChangeError(solo, "a", "admin"), null, "no-op is fine");
  assert.equal(roleChangeError(solo, "zzz", "admin"), "Member not found");
  const two = [...solo, { id: "c", role: "admin" }];
  assert.equal(roleChangeError(two, "a", "auditor"), null, "self-demotion allowed when another admin exists");
});

test("batchRowsToInserts: selected + named rows only, shared trimmed location", () => {
  const rows = toReviewRows([
    { name: "Monitor", category: "IT Equipment", brand: " Dell ", condition: "Good", notes: "left", confidence: 90 },
    { name: "Mug", category: "Other", brand: null, condition: "Fair", notes: "", confidence: 40 },
    { name: "   ", category: "Furniture", brand: null, condition: "Good", notes: "", confidence: 50 },
  ]);
  rows[1].selected = false;
  const inserts = batchRowsToInserts(rows, "  Lab 2 ");
  assert.equal(inserts.length, 1);
  assert.deepEqual(inserts[0], {
    name: "Monitor",
    category: "IT Equipment",
    condition: "Good",
    brand: "Dell",
    location: "Lab 2",
    status: "Available",
    notes: "left",
    ai_metadata: { source: "batch-scan", confidence: 90, ai_notes: "left" },
  });
  assert.throws(() => batchRowsToInserts(rows, "   "), /location/);
});

test("computeDashboardStats", () => {
  const now = new Date("2026-12-11T00:00:00Z");
  const old = "2026-06-01T00:00:00Z";
  const data = [
    asset({ status: "Assigned", purchase_price: 100, last_audited_at: "2026-12-01T00:00:00Z" }),
    asset({ status: "Maintenance", created_at: old, purchase_price: 50.255 }),
    asset({ status: "Lost", created_at: old, category: "Vehicles" }),
    asset({ created_at: old, last_audited_at: old, category: "Vehicles" }),
  ];
  const stats = computeDashboardStats(data, { now, includeFinancial: true });
  assert.equal(stats.total, 4);
  assert.equal(stats.assignedPct, 25);
  assert.equal(stats.maintenance, 1);
  assert.equal(stats.unaudited90, 2, "lost assets are excluded");
  assert.deepEqual(stats.byCategory, [{ name: "IT Equipment", value: 2 }, { name: "Vehicles", value: 2 }]);
  assert.equal(stats.totalValuation, 150.26);
  const auditor = computeDashboardStats(data, { now, includeFinancial: false });
  assert.equal(auditor.totalValuation, null);
  assert.equal(auditor.valuationByCategory, null);
  assert.equal(computeDashboardStats([], { now, includeFinancial: false }).assignedPct, 0);
});

test("describeAssetChanges picks the log action", () => {
  const before = fleet[0];
  assert.equal(describeAssetChanges(before, { name: before.name, notes: "" }), null, "'' equals null");
  assert.equal(describeAssetChanges(before, { status: "Lost" }).action_type, "STATUS_CHANGE");
  assert.equal(describeAssetChanges(before, { assigned_to: "Ali" }).summary, "Assigned to Ali");
  const update = describeAssetChanges(before, { serial_number: "NEW", location: "Lab" });
  assert.equal(update.action_type, "UPDATED");
  assert.equal(update.summary, "Updated serial number, location");
});

test("storagePathFromPublicUrl only accepts this project's asset-images bucket", async () => {
  const { storagePathFromPublicUrl } = await import("../src/lib/assets/images.ts");
  const base = "https://abc.supabase.co";
  const url = `${base}/storage/v1/object/public/asset-images/2026-12/x%20y-item.jpg?t=1`;
  assert.equal(storagePathFromPublicUrl(url, base), "2026-12/x y-item.jpg");
  assert.equal(storagePathFromPublicUrl(url, `${base}/`), "2026-12/x y-item.jpg");
  assert.equal(storagePathFromPublicUrl("https://evil.example/storage/v1/object/public/asset-images/a.jpg", base), null);
  assert.equal(storagePathFromPublicUrl(`${base}/storage/v1/object/public/other/a.jpg`, base), null);
  assert.equal(storagePathFromPublicUrl(`${base}/storage/v1/object/public/asset-images/../secret`, base), null);
  assert.equal(storagePathFromPublicUrl(null, base), null);
  assert.equal(storagePathFromPublicUrl(url, ""), null);
});
