// Video library (docs/technical-spec.md §1.2, §4.1 `library_items`, `library_categories`): the
// coach manages the categories; a video belongs to one or more of them and a catalog exercise with
// a demo video to any number. Pure validation, no I/O. An item has no title of its own: it shows
// its video's title. The video is chosen with the Bunny picker, not typed.

import { list } from "./exercise";
import { TRAINING_LEVELS, type TrainingLevel } from "./routine";
import {
  collect,
  type FieldResult,
  oneOf,
  optionalText,
  type Raw,
  type RawField,
  requiredText,
  text,
  type Validated,
} from "./validation";
import type { LinkedVideo } from "./video";

// `position` orders the categories (1 first).
export type LibraryCategory = { id: string; name: string; position: number };

export type LibraryCategoryInput = { name: string };

export function parseLibraryCategoryInput(raw: Raw<LibraryCategoryInput>): Validated<LibraryCategoryInput> {
  return collect<LibraryCategoryInput>({ name: requiredText(raw.name) });
}

export type LibraryItemInput = {
  // At least one category; repeats are dropped.
  categoryIds: string[];
  level: TrainingLevel | null;
  bodyZones: string[];
  conditions: string[];
  whenToUseMd: string | null;
};

// The category ids come from a multi-select: one entry per checked category.
export type RawLibraryItemInput = Omit<Raw<LibraryItemInput>, "categoryIds"> & { categoryIds?: readonly string[] | null };

// Each link carries the item's place inside that category (1 first); an item has no global position.
export type LibraryItem = Omit<LibraryItemInput, "categoryIds"> & {
  id: string;
  video: LinkedVideo;
  categories: Array<{ categoryId: string; position: number }>;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Category ids picked in a form: each one a uuid, repeats kept once. `required` asks for one at least.
export function categoryIdList(raw: readonly string[] | null | undefined, required: boolean): FieldResult<string[]> {
  const ids = [...new Set((raw ?? []).map((entry) => entry.trim()).filter(Boolean))];
  if (ids.length === 0 && required) return { problem: "required" };
  return ids.every((id) => UUID_PATTERN.test(id)) ? { value: ids } : { problem: "invalid" };
}

function optionalLevel(raw: RawField): FieldResult<TrainingLevel | null> {
  return text(raw) ? oneOf(TRAINING_LEVELS, raw) : { value: null };
}

export function parseLibraryItemInput(raw: RawLibraryItemInput): Validated<LibraryItemInput> {
  return collect<LibraryItemInput>({
    categoryIds: categoryIdList(raw.categoryIds, true),
    level: optionalLevel(raw.level),
    bodyZones: list(raw.bodyZones),
    conditions: list(raw.conditions),
    whenToUseMd: optionalText(raw.whenToUseMd),
  });
}
