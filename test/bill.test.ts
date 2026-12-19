import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBill, describeSets, equivalentFor, previousBestFromHistory } from "../src/bill/build.js";
import { renderBillSvg, wrap, leader } from "../src/bill/render.js";
import { svgToPng } from "../src/bill/png.js";
import { sampleBill } from "../src/bill/sample.js";

test("sample bill uses the real numbers", () => {
  const bill = sampleBill();
  assert.equal(bill.restaurant.name.length > 0, true);
  assert.equal(bill.items.length, 6);
  // Leg extension working sets: 140x12 + 150x10 + 160x8 + 110x14 = 6000 (warm-up excluded)
  assert.equal(bill.items[0].volumeKg, 6000);
  assert.equal(bill.items[0].warmupSets, 1);
  assert.equal(bill.totals.volumeKg, 6000 + 4272 + 2430 + 745 + 4200);
  assert.equal(bill.totals.records, 2); // leg extension 160 > 155, pulldown 186 > 182
  assert.equal(bill.items[1].isRecord, true);
  assert.equal(bill.items[3].isRecord, false); // hammer curl 25 = previous 25
  assert.equal(bill.table, 318);
  assert.equal(bill.loyalty?.stamps, 8);
  assert.equal(bill.durationMin, 69);
  assert.ok(bill.chefNotes[0].includes("2 new house records"));
  assert.ok(bill.chefNotes.length <= 3);
});

test("same workout always gives the same bill", () => {
  assert.deepEqual(sampleBill(), sampleBill());
});

test("converts to pounds", () => {
  const bill = buildBill({ id: "w1", exercises: [{ title: "Bench Press (Barbell)", sets: [{ type: "normal", weight_kg: 100, reps: 5 }] }] }, { unit: "lbs" });
  assert.equal(bill.volumeLabel, "1,102\u00a0lbs");
  assert.equal(bill.items[0].dish, "Bench-Pressed Brisket");
  assert.equal(bill.course, "chest");
});

test("copes with an empty or odd workout", () => {
  const empty = buildBill({});
  assert.equal(empty.items.length, 0);
  assert.equal(empty.totals.volumeKg, 0);
  assert.ok(renderBillSvg(empty).startsWith("<svg"));
  const odd = buildBill({ id: "x", exercises: [{ title: "Mystery", sets: [{}] }, { title: "Treadmill", sets: [{ distance_meters: 3200, duration_seconds: 1200 }] }] });
  assert.equal(odd.items[0].price, "on the house");
  assert.equal(odd.items[1].price, "20:00");
});

test("no record claims when history is unknown", () => {
  const bill = buildBill({ id: "w", exercises: [{ title: "Squat", exercise_template_id: "S", sets: [{ weight_kg: 100, reps: 5 }] }] }, { previousBestKg: new Map() });
  assert.equal(bill.items[0].isRecord, false);
  assert.equal(bill.items[0].isNew, false);
});

test("skipped legs get a note", () => {
  const sets = Array.from({ length: 4 }, () => ({ type: "normal", weight_kg: 50, reps: 10 }));
  const bill = buildBill({ id: "u", exercises: [
    { title: "Bench Press (Barbell)", sets }, { title: "Lat Pulldown (Cable)", sets }, { title: "Bicep Curl (Dumbbell)", sets },
  ] });
  assert.ok(bill.chefNotes.some((n) => n.includes("No legs ordered")));
});

test("previous best ignores this and later workouts and warm-ups", () => {
  const best = previousBestFromHistory([
    { workout_id: "a", workout_start_time: "2026-01-01T00:00:00Z", weight_kg: 90, reps: 5 },
    { workout_id: "b", workout_start_time: "2026-02-01T00:00:00Z", weight_kg: 120, reps: 3, set_type: "warmup" },
    { workout_id: "me", workout_start_time: "2026-03-01T00:00:00Z", weight_kg: 150, reps: 1 },
    { workout_id: "c", workout_start_time: "2026-04-01T00:00:00Z", weight_kg: 200, reps: 1 },
  ], "me", "2026-03-01T00:00:00Z");
  assert.equal(best, 90);
  assert.equal(previousBestFromHistory([], "me", undefined), undefined);
});

test("set descriptions group repeats", () => {
  assert.equal(describeSets([{ weight_kg: 70, reps: 12 }, { weight_kg: 70, reps: 12 }, { weight_kg: 75, reps: 10 }], "kg"),
    "2x12\u00a0@\u00a070\u00a0kg, 10\u00a0@\u00a075\u00a0kg");
});

test("volume equivalents", () => {
  assert.equal(equivalentFor(0), null);
  assert.equal(equivalentFor(900), "2 grand pianos");
  assert.match(equivalentFor(17647)!, /adult elephants/);
});

test("text layout helpers", () => {
  assert.deepEqual(wrap("one two three", 7), ["one two", "three"]);
  const [line] = leader("Dish", "10 kg", 20);
  assert.equal(line.length, 20);
});

test("renders a PNG", () => {
  const png = svgToPng(renderBillSvg(sampleBill()));
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.ok(png.length > 10_000);
});
