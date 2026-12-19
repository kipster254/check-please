// The "menu": every joke in the app lives here, so the tone can be tuned in
// one place. Everything picked from these lists is picked deterministically
// from the workout's id, so the same workout always gets the same bill.

import type { MuscleGroup } from "../hevy/types.js";

export type Course = "legs" | "chest" | "back" | "shoulders" | "arms" | "core" | "cardio" | "mixed";

export const COURSE_OF: Record<MuscleGroup, Course> = {
  quadriceps: "legs", hamstrings: "legs", glutes: "legs", calves: "legs",
  abductors: "legs", adductors: "legs",
  chest: "chest",
  lats: "back", upper_back: "back", traps: "back", lower_back: "back",
  shoulders: "shoulders", neck: "shoulders",
  biceps: "arms", triceps: "arms", forearms: "arms",
  abdominals: "core",
  cardio: "cardio",
  full_body: "mixed", other: "mixed",
};

export const RESTAURANTS: Record<Course, Array<{ name: string; tagline: string }>> = {
  legs: [
    { name: "OSTERIA QUADRICEP", tagline: "Fine dining. Fine limping." },
    { name: "THE LEG PRESS CLUB", tagline: "Stairs not included." },
  ],
  chest: [
    { name: "CHEZ PEC", tagline: "Bistro of the Bench" },
    { name: "THE BENCH BRASSERIE", tagline: "Every Monday, since forever." },
  ],
  back: [
    { name: "THE LAT LOUNGE", tagline: "We pull out all the stops." },
    { name: "ROW HOUSE GRILL", tagline: "Pulled to order." },
  ],
  shoulders: [
    { name: "DELT-ICATESSEN", tagline: "Pressed fresh daily." },
    { name: "BOULDER SHOULDER BISTRO", tagline: "Three heads, one table." },
  ],
  arms: [
    { name: "THE GUN SHOW GRILL", tagline: "Sleeves optional." },
    { name: "CURL & CO.", tagline: "Pumped since opening." },
  ],
  core: [
    { name: "CORE BLIMEY CAFE", tagline: "Crunch time, all day." },
    { name: "SIX-PACK SNACK BAR", tagline: "Abs-olutely fresh." },
  ],
  cardio: [
    { name: "SWEAT & SOUR", tagline: "Bottomless cardio." },
    { name: "THE TREADMILL TEAROOM", tagline: "Going nowhere, fast." },
  ],
  mixed: [
    { name: "BISTRO COMPOUND", tagline: "Something for every muscle." },
    { name: "THE FULL BODY BUFFET", tagline: "All you can lift." },
  ],
};

/** Dishes for well-known exercises. The first matching keyword wins, so the
 *  more specific keywords come first. Matched against the lower-case title. */
export const SIGNATURE_DISHES: Array<[RegExp, string]> = [
  [/bulgarian/, "Bulgarian Split Pea Soup"],
  [/hack squat/, "Hack Squat Hash"],
  [/romanian|rdl|stiff/, "Romanian Ham Hock"],
  [/deadlift/, "Deadlifted Pulled Pork"],
  [/squat/, "Squat Souffle (rose, then sank)"],
  [/leg extension/, "Leg Extension Linguine"],
  [/leg press/, "Leg Press Panini"],
  [/leg curl|hamstring curl/, "Curled Ham"],
  [/lunge/, "Lunge Lasagne"],
  [/hip thrust|glute bridge/, "Hip Thrust Hot Pot"],
  [/calf/, "Veal (Calf Raised)"],
  [/hip abduct/, "Hip Opener Hors d'Oeuvre"],
  [/hip adduct/, "Inner Thigh Gazpacho"],
  [/bench/, "Bench-Pressed Brisket"],
  [/pec deck|butterfly/, "Pec Deck Pate"],
  [/fly|flye/, "Chest Fly Fricassee"],
  [/push ?up/, "Push-Up Pastry"],
  [/dip/, "Chips & Dips"],
  [/lat pulldown|pulldown/, "Lat Pulldown Pappardelle"],
  [/pull ?up|chin ?up/, "Pull-Up Pierogi"],
  [/rowing machine|rower|ergometer/, "Rowing Machine Risotto"],
  [/row/, "Slow-Rowed Back Ribs"],
  [/face pull/, "Face Pull Focaccia"],
  [/shrug/, "Shrugged Trap Terrine"],
  [/back extension|hyperextension/, "Hyperextended Hash Brown"],
  [/lateral raise/, "Lateral Raise Ravioli"],
  [/shoulder press|overhead press|military/, "Pressed Shoulder of Lamb"],
  [/hammer curl/, "Hammer-Curled Schnitzel"],
  [/preacher/, "Preacher Curl Pudding"],
  [/curl/, "Bicep Brulee"],
  [/skull ?crusher/, "Skull Crusher Crumble"],
  [/pushdown|push down/, "Tricep Tempura, Pushed Down"],
  [/tricep/, "Tricep Tagine"],
  [/wrist|grip|farmer/, "Grip & Chips"],
  [/plank/, "Plank-Smoked Salmon"],
  [/crunch|sit ?up/, "Crunchy Core Croutons"],
  [/leg raise|knee raise/, "Hanging Leg Raise Ramen"],
  [/treadmill|running|run\b/, "Treadmill Tea, Bottomless"],
  [/cycling|bike|spin/, "Spin Cycle Soup"],
  [/elliptical|cross trainer/, "Elliptical Eclair"],
  [/stair|step/, "Stairmaster Stew"],
  [/jump rope|skipping/, "Skipping Rope Spaghetti"],
];

export const GROUP_DISHES: Record<MuscleGroup, string[]> = {
  quadriceps: ["Quad Confit", "Thigh Tartare"],
  hamstrings: ["Curled Ham", "Hamstring Hock"],
  glutes: ["Freshly Baked Buns", "Glute Gateau"],
  calves: ["Veal (Calf Raised)", "Slow-Raised Calf"],
  abductors: ["Hip Opener Hors d'Oeuvre"],
  adductors: ["Inner Thigh Gazpacho"],
  chest: ["Pan-Seared Pecs", "Chest Carpaccio"],
  lats: ["Lat Pulled Pork", "Wingspan Wings"],
  upper_back: ["Slow-Rowed Back Ribs", "Upper Back Bao"],
  traps: ["Shrugged Trap Terrine"],
  lower_back: ["Hyperextended Hash Brown"],
  shoulders: ["Delt Tartare", "Boulder Shoulder Bisque"],
  neck: ["Neck of Lamb"],
  biceps: ["Bicep Brulee", "Gun Show Gnocchi"],
  triceps: ["Tricep Tempura", "Horseshoe Hotpot"],
  forearms: ["Grip & Chips"],
  abdominals: ["Six-Pack Sampler", "Crunchy Core Croutons"],
  cardio: ["Cardio Consomme (clear, thin, endless)", "Sweat Sorbet"],
  full_body: ["Chef's Mystery Plate"],
  other: ["Chef's Mystery Plate", "Off-Menu Special"],
};

/** Guesses a muscle group from the title when the template is missing. */
export const TITLE_GROUP_HINTS: Array<[RegExp, MuscleGroup]> = [
  [/squat|leg press|leg extension|lunge/, "quadriceps"],
  [/leg curl|romanian|rdl|deadlift/, "hamstrings"],
  [/hip thrust|glute/, "glutes"],
  [/calf/, "calves"],
  [/bench|chest|pec|fly|push ?up|dip/, "chest"],
  [/pulldown|pull ?up|chin ?up|lat\b/, "lats"],
  [/row|face pull/, "upper_back"],
  [/shrug/, "traps"],
  [/shoulder|overhead|lateral raise|military/, "shoulders"],
  [/curl/, "biceps"],
  [/tricep|pushdown|skull/, "triceps"],
  [/crunch|plank|sit ?up|ab\b|leg raise/, "abdominals"],
  [/run|treadmill|bike|cycling|elliptical|stair|rowing machine|walk/, "cardio"],
];

export const SERVERS = [
  "Benchley", "Rack Hudson", "Max Rep", "Sir Loin", "Gainsworth",
  "Dee Load", "Spotty", "Rhonda Rows", "Plates McGee", "Swole Patrol",
];

export const FOOTERS: Record<Course, string> = {
  legs: "Stairs are not recommended for 48 hours.",
  chest: "Please return the bench as you found it.",
  back: "Mind your posture on the way out.",
  shoulders: "Overhead lockers may be hard to reach today.",
  arms: "Sleeves may feel tighter on exit.",
  core: "Please do not laugh for 24 hours.",
  cardio: "Tap water is free. Please drink some.",
  mixed: "Thank you for dining with us. Rest day is on us.",
};

/** Real objects to compare total volume with, in kg. */
export const EQUIVALENTS: Array<{ kg: number; one: string; many: string }> = [
  { kg: 25, one: "sack of jasmine rice", many: "sacks of jasmine rice" },
  { kg: 65, one: "espresso machine", many: "espresso machines" },
  { kg: 450, one: "grand piano", many: "grand pianos" },
  { kg: 700, one: "whole Wagyu cow", many: "whole Wagyu cows" },
  { kg: 2700, one: "blue whale's tongue", many: "blue whale tongues" },
  { kg: 4000, one: "food truck", many: "food trucks" },
  { kg: 6000, one: "adult elephant", many: "adult elephants" },
];
