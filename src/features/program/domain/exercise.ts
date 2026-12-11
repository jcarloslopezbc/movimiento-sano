// Exercise catalog (docs/technical-spec.md §4.1 `exercises`): shared by every routine day. Pure
// validation, no I/O. Muscle groups and equipment have no fixed values: the coach types them.

import type { LinkedVideo } from "./video";
import { collect, type FieldResult, optionalText, type Raw, type RawField, requiredText, text, type Validated } from "./validation";

export type ExerciseInput = {
  name: string;
  cuesMd: string | null;
  muscleGroups: string[];
  equipment: string[];
};

// The demo video is chosen with the Bunny picker, not typed in this form.
// `libraryCategoryIds` are the video library categories it shows in (none by default); they are
// set apart from the form fields.
export type Exercise = ExerciseInput & {
  id: string;
  demoVideoId: string | null;
  demoVideo: LinkedVideo | null;
  libraryCategoryIds: string[];
};

// A list typed as text: entries split by commas or line breaks, trimmed, empty ones dropped and
// repeats that differ only in case kept once (the first spelling wins).
export function list(raw: RawField): FieldResult<string[]> {
  const seen = new Set<string>();
  const value: string[] = [];
  for (const entry of text(raw).split(/[,\n]/)) {
    const item = entry.trim();
    const key = item.toLocaleLowerCase("es");
    if (!item || seen.has(key)) continue;
    seen.add(key);
    value.push(item);
  }
  return { value };
}

export function parseExerciseInput(raw: Raw<ExerciseInput>): Validated<ExerciseInput> {
  return collect<ExerciseInput>({
    name: requiredText(raw.name),
    cuesMd: optionalText(raw.cuesMd),
    muscleGroups: list(raw.muscleGroups),
    equipment: list(raw.equipment),
  });
}
