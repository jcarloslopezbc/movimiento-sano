// Load rounding for the progression engine (odd/tasks/e6-progression.md S3): a 2-5 % increase,
// rounded to 1 kg below 20 kg and to 2.5 kg from 20 kg, never less than one step.

const TARGET_INCREASE = 0.035; // midpoint of the 2-5 % band
const SMALL_LOAD_LIMIT_KG = 20;
const SMALL_STEP_KG = 1;
const PLATE_STEP_KG = 2.5;

export function loadStep(weightKg: number): number {
  return weightKg < SMALL_LOAD_LIMIT_KG ? SMALL_STEP_KG : PLATE_STEP_KG;
}

// Kilograms to add to `weightKg`: the target increase rounded to the nearest step, at least one step.
export function loadIncrease(weightKg: number): number {
  const step = loadStep(weightKg);
  const rounded = Math.round((weightKg * TARGET_INCREASE) / step) * step;
  return Math.max(step, rounded);
}
