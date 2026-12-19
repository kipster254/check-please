// Turns one Hevy workout into a restaurant bill. Pure functions only: no
// network, no clock, so the same input always gives the same bill.

import type { HevyExercise, HevyExerciseTemplate, HevySet, HevyWorkout, MuscleGroup } from "../hevy/types.js";
import {
  COURSE_OF, EQUIVALENTS, FOOTERS, GROUP_DISHES, RESTAURANTS, SERVERS,
  SIGNATURE_DISHES, TITLE_GROUP_HINTS, type Course,
} from "./menu.js";

export type WeightUnit = "kg" | "lbs";
const KG_TO_LBS = 2.20462;

export interface BillItem {
  dish: string;
  exercise: string;
  /** How the sets were served, e.g. "3x12 @ 80 kg". */
  detail: string;
  /** Extra short lines under the dish (drop sets, failure, PR...). */
  extras: string[];
  workingSets: number;
  warmupSets: number;
  /** Price column, e.g. "2,880 kg", "45 reps", "12:30". */
  price: string;
  volumeKg: number;
  isRecord: boolean;
  isNew: boolean;
}

export interface Bill {
  version: 1;
  workoutId: string;
  title: string;
  restaurant: { name: string; tagline: string };
  course: Course;
  server: string;
  table: number | null;
  seatedAt: string | null;
  leftAt: string | null;
  durationMin: number | null;
  timeZone: string;
  unit: WeightUnit;
  specialRequest: string | null;
  items: BillItem[];
  totals: { volumeKg: number; sets: number; reps: number; warmups: number; records: number };
  volumeLabel: string;
  equivalent: string | null;
  chefNotes: string[];
  footer: string;
  loyalty: { stamps: number; earnedRestDay: boolean } | null;
}

export interface BuildContext {
  /** Exercise templates by id (for muscle groups). */
  templates?: Map<string, HevyExerciseTemplate>;
  /** Best weight (kg) lifted for each template before this workout.
   *  null = never done before; a missing key = unknown, so no claim is made.
   *  Leave the whole map out to skip record checks. */
  previousBestKg?: Map<string, number | null>;
  /** How many workouts the user had logged, including this one. */
  workoutNumber?: number | null;
  unit?: WeightUnit;
  timeZone?: string;
}

// ---------- small helpers ----------

export function hash(input: string): number {
  // FNV-1a, 32 bit.
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function pick<T>(list: T[], seed: string): T {
  return list[hash(seed) % list.length];
}

export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export function formatWeight(kg: number, unit: WeightUnit): string {
  const v = unit === "lbs" ? kg * KG_TO_LBS : kg;
  const rounded = Math.round(v * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  // Non-breaking space keeps "80 kg" together when the receipt wraps.
  return `${text}\u00a0${unit}`;
}

function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return (h > 0 ? `${h}:` : "") + `${mm}:${String(sec).padStart(2, "0")}`;
}

function formatDistance(meters: number, unit: WeightUnit): string {
  if (unit === "lbs") return `${(meters / 1609.344).toFixed(2)} mi`;
  return meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${Math.round(meters)} m`;
}

function isWarmup(s: HevySet): boolean {
  return s.type === "warmup";
}

function num(v: number | null | undefined): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

export function groupFor(ex: HevyExercise, templates?: Map<string, HevyExerciseTemplate>): MuscleGroup {
  const t = ex.exercise_template_id ? templates?.get(ex.exercise_template_id) : undefined;
  const g = t?.primary_muscle_group as MuscleGroup | undefined;
  if (g && g in COURSE_OF) return g;
  const title = (ex.title ?? "").toLowerCase();
  for (const [re, group] of TITLE_GROUP_HINTS) if (re.test(title)) return group;
  return "other";
}

export function dishFor(ex: HevyExercise, group: MuscleGroup, seed: string): string {
  const title = (ex.title ?? "").toLowerCase();
  for (const [re, dish] of SIGNATURE_DISHES) if (re.test(title)) return dish;
  return pick(GROUP_DISHES[group] ?? GROUP_DISHES.other, seed);
}

/** "3x12 @ 80 kg, 1x9 @ 85 kg" from the working sets. */
export function describeSets(sets: HevySet[], unit: WeightUnit): string {
  const parts: Array<{ key: string; count: number }> = [];
  for (const s of sets) {
    let key: string;
    const w = num(s.weight_kg);
    const r = num(s.reps);
    if (r > 0 && w > 0) key = `${r}\u00a0@\u00a0${formatWeight(w, unit)}`;
    else if (r > 0) key = `${r} reps`;
    else if (num(s.duration_seconds) > 0) key = formatDuration(num(s.duration_seconds)) + (w > 0 ? ` @ ${formatWeight(w, unit)}` : "");
    else if (num(s.distance_meters) > 0) key = formatDistance(num(s.distance_meters), unit);
    else key = "1 set";
    const last = parts[parts.length - 1];
    if (last && last.key === key) last.count++;
    else parts.push({ key, count: 1 });
  }
  return parts
    .map((p) => {
      if (p.count === 1) return p.key;
      return /^\d+\u00a0@/.test(p.key) ? `${p.count}x${p.key}` : `${p.count}x ${p.key}`;
    })
    .join(", ");
}

function localParts(iso: string, timeZone: string): { hour: number; label: string; date: string } {
  const d = new Date(iso);
  const fmt = (opts: Intl.DateTimeFormatOptions) => {
    try {
      return new Intl.DateTimeFormat("en-GB", { timeZone, ...opts }).format(d);
    } catch {
      return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...opts }).format(d);
    }
  };
  const hour = Number(fmt({ hour: "2-digit", hourCycle: "h23" }));
  return { hour, label: fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }), date: fmt({ day: "2-digit", month: "short", year: "numeric" }) };
}

export function equivalentFor(volumeKg: number): string | null {
  if (volumeKg <= 0) return null;
  // Prefer the biggest object that still fits at least 1.5 times.
  let best = EQUIVALENTS[0];
  for (const e of EQUIVALENTS) if (volumeKg / e.kg >= 1.5) best = e;
  const n = volumeKg / best.kg;
  if (n < 1.05) return `about 1 ${best.one}`;
  const shown = n >= 10 ? formatNumber(n) : (Math.round(n * 10) / 10).toString();
  return `${shown} ${best.many}`;
}

function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : clean.slice(0, max - 3).trimEnd() + "...";
}

// ---------- the builder ----------

export function buildBill(workout: HevyWorkout, ctx: BuildContext = {}): Bill {
  const id = workout.id ?? "unknown";
  const unit: WeightUnit = ctx.unit ?? "kg";
  const timeZone = ctx.timeZone ?? "UTC";
  const exercises = [...(workout.exercises ?? [])].sort((a, b) => num(a.index) - num(b.index));

  const items: BillItem[] = [];
  const setsByCourse = new Map<Course, number>();
  let totalVolume = 0, totalSets = 0, totalReps = 0, totalWarmups = 0, records = 0;
  let heaviest: { kg: number; reps: number; dish: string } | null = null;
  let biggestRepSet: { reps: number; dish: string } | null = null;
  let mostServed: { sets: number; dish: string } | null = null;
  let failureSets = 0, dropSets = 0, rpeTen = 0;
  const notes: string[] = [];

  // Superset partners, so we can say "served family style".
  const supersets = new Map<number, string[]>();

  for (const [i, ex] of exercises.entries()) {
    const group = groupFor(ex, ctx.templates);
    const course = COURSE_OF[group] ?? "mixed";
    const dish = dishFor(ex, group, `${id}:${i}`);
    const sets = ex.sets ?? [];
    const working = sets.filter((s) => !isWarmup(s));
    const warmups = sets.length - working.length;

    let volume = 0, reps = 0, seconds = 0, meters = 0, maxKg = 0;
    for (const s of working) {
      const w = num(s.weight_kg), r = num(s.reps);
      volume += w * r;
      reps += r;
      seconds += num(s.duration_seconds);
      meters += num(s.distance_meters);
      if (r > 0 && w > maxKg) maxKg = w;
      if (r > 0 && w > 0 && (!heaviest || w > heaviest.kg)) heaviest = { kg: w, reps: r, dish };
      if (r > 0 && (!biggestRepSet || r > biggestRepSet.reps)) biggestRepSet = { reps: r, dish };
      if (s.type === "failure") failureSets++;
      if (s.type === "dropset") dropSets++;
      if (num(s.rpe) >= 10) rpeTen++;
    }

    let price: string;
    if (volume > 0) price = formatWeight(volume, unit).replace(/^([\d.]+)/, (m) => formatNumber(Number(m)));
    else if (reps > 0) price = `${reps} reps`;
    else if (seconds > 0) price = formatDuration(seconds);
    else if (meters > 0) price = formatDistance(meters, unit);
    else price = "on the house";

    const extras: string[] = [];
    const failures = working.filter((s) => s.type === "failure").length;
    const drops = working.filter((s) => s.type === "dropset").length;
    if (warmups > 0) extras.push(`+ ${warmups} amuse-bouche (warm-up, free)`);
    if (drops > 0) extras.push(`+ ${drops} extra helping${drops > 1 ? "s" : ""} (drop set)`);
    if (failures > 0) extras.push(`+ sent back to the kitchen x${failures} (failure)`);

    let isRecord = false, isNew = false;
    const tid = ex.exercise_template_id;
    if (ctx.previousBestKg && tid && maxKg > 0) {
      const prev = ctx.previousBestKg.get(tid);
      if (prev === null) isNew = true;
      else if (typeof prev === "number" && maxKg > prev) isRecord = true;
    }
    if (isRecord) {
      records++;
      extras.push(`* CHEF'S SPECIAL: new best, ${formatWeight(maxKg, unit)}`);
    } else if (isNew) {
      extras.push("* NEW ON THE MENU: first time ordered");
    }

    if (ex.superset_id !== null && ex.superset_id !== undefined) {
      const list = supersets.get(ex.superset_id) ?? [];
      list.push(dish);
      supersets.set(ex.superset_id, list);
    }

    if (working.length > 0) {
      setsByCourse.set(course, (setsByCourse.get(course) ?? 0) + working.length);
      if (!mostServed || working.length > mostServed.sets) mostServed = { sets: working.length, dish };
    }
    if (ex.notes && ex.notes.trim() && notes.length === 0) notes.push(ex.notes);

    totalVolume += volume;
    totalSets += working.length;
    totalReps += reps;
    totalWarmups += warmups;

    items.push({
      dish, exercise: ex.title ?? "Exercise", detail: describeSets(working, unit), extras,
      workingSets: working.length, warmupSets: warmups, price, volumeKg: volume, isRecord, isNew,
    });
  }

  // Superset note on the first dish of each group.
  for (const dishes of supersets.values()) {
    if (dishes.length < 2) continue;
    const first = items.find((it) => it.dish === dishes[0]);
    if (first) first.extras.push(`+ served family style with ${dishes.slice(1).join(" & ")}`);
  }

  // Which "restaurant" did we eat at?
  let course: Course = "mixed";
  if (totalSets > 0) {
    const ranked = [...setsByCourse.entries()].sort((a, b) => b[1] - a[1]);
    const [topCourse, topSets] = ranked[0];
    course = topSets / totalSets >= 0.45 ? topCourse : "mixed";
  }
  const restaurant = pick(RESTAURANTS[course], `${id}:restaurant`);

  // Times
  const start = workout.start_time ?? null;
  const end = workout.end_time ?? null;
  const durationMin = start && end ? Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 60000)) : null;

  // Chef's notes: honest observations from the real numbers, funniest first.
  const chef: string[] = [];
  const legSets = setsByCourse.get("legs") ?? 0;
  const upperSets = (setsByCourse.get("chest") ?? 0) + (setsByCourse.get("back") ?? 0) +
    (setsByCourse.get("shoulders") ?? 0) + (setsByCourse.get("arms") ?? 0);
  if (records > 0) chef.push(`${records} new house record${records > 1 ? "s" : ""}. The chef has framed this receipt.`);
  if (course === "legs") chef.push("Leg day. Please use the handrail on the way out.");
  else if (legSets === 0 && upperSets >= 8) chef.push("No legs ordered. Again. The legs have left a one-star review.");
  if (course === "cardio" && totalVolume === 0) chef.push("You only ordered cardio. That's a salad.");
  if (durationMin !== null && durationMin >= 100) chef.push(`You stayed ${durationMin} minutes. Staff started stacking chairs around you.`);
  else if (durationMin !== null && durationMin > 0 && durationMin <= 30) chef.push(`In and out in ${durationMin} minutes. A true fast-casual regular.`);
  if (start) {
    const { hour, label } = localParts(start, timeZone);
    if (hour >= 4 && hour < 7) chef.push(`Seated at ${label}. The kitchen wasn't even open yet.`);
    else if (hour >= 21 || hour < 4) chef.push(`Seated at ${label}. Late-night service, extra charge for the lights.`);
  }
  if (mostServed && mostServed.sets >= 6) chef.push(`${mostServed.sets} servings of the ${mostServed.dish}. The chef is flattered and a bit worried.`);
  if (totalSets >= 25) chef.push(`${totalSets} working sets. This was a buffet, not a set menu.`);
  if (biggestRepSet && biggestRepSet.reps >= 20) chef.push(`Bottomless refills: ${biggestRepSet.reps} reps in one set of ${biggestRepSet.dish}.`);
  if (failureSets >= 3) chef.push(`You sent ${failureSets} plates back to the kitchen. Taken to failure, every one.`);
  if (rpeTen > 0) chef.push(`RPE 10 logged ${rpeTen === 1 ? "once" : `${rpeTen} times`}. The kitchen smelled smoke.`);
  if (dropSets >= 3) chef.push(`${dropSets} drop sets. You kept asking for more, in smaller portions.`);
  if (items.length > 0 && items.length <= 2 && totalSets > 0) chef.push("A light lunch. Two courses, no dessert.");
  if (heaviest) chef.push(`Signature plate: ${heaviest.dish}, ${formatWeight(heaviest.kg, unit)} x ${heaviest.reps}.`);
  if (notes.length > 0) chef.push(`Your note to the kitchen: "${truncate(notes[0], 70)}"`);
  if (chef.length === 0) chef.push("Everything was cooked to order. Come again.");

  const loyalty = ctx.workoutNumber && ctx.workoutNumber > 0
    ? { stamps: ((ctx.workoutNumber - 1) % 10) + 1, earnedRestDay: ctx.workoutNumber % 10 === 0 }
    : null;

  return {
    version: 1,
    workoutId: id,
    title: workout.title?.trim() || "Workout",
    restaurant,
    course,
    server: pick(SERVERS, `${id}:server`),
    table: ctx.workoutNumber ?? null,
    seatedAt: start,
    leftAt: end,
    durationMin,
    timeZone,
    unit,
    specialRequest: workout.description?.trim() ? truncate(workout.description, 120) : null,
    items,
    totals: { volumeKg: totalVolume, sets: totalSets, reps: totalReps, warmups: totalWarmups, records },
    volumeLabel: formatWeight(totalVolume, unit).replace(/^([\d.]+)/, (m) => formatNumber(Number(m))),
    equivalent: equivalentFor(totalVolume),
    chefNotes: chef.slice(0, 3),
    footer: FOOTERS[course],
    loyalty,
  };
}

/** Best weight per template from exercise history, counting only workouts
 *  that started before this one. */
export function previousBestFromHistory(
  entries: Array<{ workout_id?: string; workout_start_time?: string; weight_kg?: number | null; reps?: number | null; set_type?: string }>,
  workoutId: string,
  workoutStart: string | undefined,
): number | undefined {
  const startMs = workoutStart ? Date.parse(workoutStart) : Infinity;
  let best: number | undefined;
  for (const e of entries) {
    if (e.workout_id === workoutId) continue;
    if (e.workout_start_time && Date.parse(e.workout_start_time) >= startMs) continue;
    if (e.set_type === "warmup") continue;
    const w = num(e.weight_kg);
    if (num(e.reps) > 0 && w > 0 && (best === undefined || w > best)) best = w;
  }
  return best;
}

export function localDateLabel(iso: string | null, timeZone: string): { date: string; time: string } | null {
  if (!iso) return null;
  const p = localParts(iso, timeZone);
  return { date: p.date, time: p.label };
}
