// Shapes returned by the Hevy public API (v1). Every field is optional
// because the API may omit fields, so the bill builder must cope.

export type SetType = "warmup" | "normal" | "failure" | "dropset";

export interface HevySet {
  index?: number;
  type?: SetType | string;
  weight_kg?: number | null;
  reps?: number | null;
  distance_meters?: number | null;
  duration_seconds?: number | null;
  rpe?: number | null;
  custom_metric?: number | null;
}

export interface HevyExercise {
  index?: number;
  title?: string;
  notes?: string | null;
  exercise_template_id?: string;
  superset_id?: number | null;
  sets?: HevySet[];
}

export interface HevyWorkout {
  id?: string;
  title?: string;
  description?: string | null;
  start_time?: string;
  end_time?: string;
  created_at?: string;
  exercises?: HevyExercise[];
}

export type MuscleGroup =
  | "abdominals" | "shoulders" | "biceps" | "triceps" | "forearms"
  | "quadriceps" | "hamstrings" | "calves" | "glutes" | "abductors"
  | "adductors" | "lats" | "upper_back" | "traps" | "lower_back"
  | "chest" | "cardio" | "neck" | "full_body" | "other";

export interface HevyExerciseTemplate {
  id?: string;
  title?: string;
  type?: string;
  primary_muscle_group?: MuscleGroup | string;
  secondary_muscle_groups?: string[];
  equipment?: string;
  is_custom?: boolean;
}

export interface HevyExerciseHistoryEntry {
  workout_id?: string;
  workout_start_time?: string;
  weight_kg?: number | null;
  reps?: number | null;
  set_type?: string;
}

export interface HevyUserInfo {
  id?: string;
  username?: string;
  name?: string;
  weight_unit?: "kg" | "lbs";
  distance_unit?: "kilometers" | "miles";
  is_pro?: boolean;
}

export interface TokenResponse {
  access_token: string;
  token_type?: string;
  expires_in?: number;
  refresh_token: string;
  user_id?: string;
  username?: string;
  profile_pic?: string | null;
}
