// Video library (docs/technical-spec.md §1.2, §4.1 `library_items`): hypopressives, mobility,
// abdominal girdle and therapeutic sessions. Pure validation, no I/O. An item has no title of its
// own: it shows its video's title. The video is chosen with the Bunny picker, not typed.

import { list } from "./exercise";
import { TRAINING_LEVELS, type TrainingLevel } from "./routine";
import { collect, oneOf, optionalText, type FieldResult, type Raw, type RawField, text, type Validated } from "./validation";
import type { LinkedVideo } from "./video";

export const LIBRARY_CATEGORIES = ["hypopressive", "mobility", "core_girdle", "therapeutic"] as const;
export type LibraryCategory = (typeof LIBRARY_CATEGORIES)[number];

export type LibraryItemInput = {
  category: LibraryCategory;
  level: TrainingLevel | null;
  bodyZones: string[];
  conditions: string[];
  whenToUseMd: string | null;
};

// `position` orders the items of one category (1 first).
export type LibraryItem = LibraryItemInput & { id: string; position: number; video: LinkedVideo };

function optionalLevel(raw: RawField): FieldResult<TrainingLevel | null> {
  return text(raw) ? oneOf(TRAINING_LEVELS, raw) : { value: null };
}

export function parseLibraryItemInput(raw: Raw<LibraryItemInput>): Validated<LibraryItemInput> {
  return collect<LibraryItemInput>({
    category: oneOf(LIBRARY_CATEGORIES, raw.category),
    level: optionalLevel(raw.level),
    bodyZones: list(raw.bodyZones),
    conditions: list(raw.conditions),
    whenToUseMd: optionalText(raw.whenToUseMd),
  });
}
