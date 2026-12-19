import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { HevyExerciseTemplate, HevyWorkout } from "../hevy/types.js";
import { buildBill, type Bill } from "./build.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** The made-up workout shown on the landing page. */
export function sampleBill(): Bill {
  const workout = JSON.parse(readFileSync(path.join(root, "fixtures/sample-workout.json"), "utf8")) as HevyWorkout;
  const templates = JSON.parse(readFileSync(path.join(root, "fixtures/sample-templates.json"), "utf8")) as HevyExerciseTemplate[];
  return buildBill(workout, {
    templates: new Map(templates.map((t) => [t.id!, t])),
    previousBestKg: new Map<string, number | null>([
      ["T-LEGEXT", 155], ["T-LATCG", 182], ["T-LEGCURL", 80], ["T-HAMMER", 25], ["T-CALF", 100], ["T-PLANK", null],
    ]),
    workoutNumber: 318,
    unit: "kg",
    timeZone: "Asia/Bangkok",
  });
}
