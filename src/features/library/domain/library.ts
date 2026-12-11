// The student library (docs/technical-spec.md §1.2, §4.1 `library_items`): pure filtering, ordering
// and labels, no I/O. The Spanish names repeat the coach CMS wording on purpose: the student
// feature does not import coach UI.

export const TRAINING_LEVELS = ["basic", "intermediate", "advanced"] as const;
export type TrainingLevel = (typeof TRAINING_LEVELS)[number];

// A category the coach manages (name and order come from data).
export type LibraryCategory = { id: string; name: string; position: number };

export const LEVEL_LABELS: Record<TrainingLevel, string> = {
  basic: "Básico",
  intermediate: "Intermedio",
  advanced: "Avanzado",
};

export type LibraryVideo = {
  provider: "bunny" | "youtube" | "loom";
  providerId: string;
  libraryId: string | null;
  title: string;
  durationSeconds: number | null;
  thumbnailFileName: string | null;
};

// Where an entry shows: its categories, and its position inside each of them.
type Placement = { categoryIds: string[]; positions: Record<string, number> };

// A video item has no title of its own: it shows its video's title.
export type LibraryVideoItem = Placement & {
  kind: "video";
  id: string;
  level: TrainingLevel | null;
  bodyZones: string[];
  conditions: string[];
  whenToUseMd: string | null;
  video: LibraryVideo;
};

// A catalog exercise shown in the library: only the ones that have a demo video.
export type LibraryExercise = Placement & {
  kind: "exercise";
  id: string;
  name: string;
  cuesMd: string | null;
  muscleGroups: string[];
  equipment: string[];
  video: LibraryVideo;
};

export type LibraryEntry = LibraryVideoItem | LibraryExercise;

// The same entry once its video carries a player URL (see ui/library-data.ts).
export type WithVideo<T, V> = T extends unknown ? Omit<T, "video"> & { video: V } : never;

export type LibraryFilters = {
  categoryId: string | null;
  level: TrainingLevel | null;
  zone: string | null;
  condition: string | null;
  query: string;
};

// What filtering reads: the screen also filters entries whose video carries a player URL.
type Filterable =
  | (Pick<LibraryVideoItem, "kind" | "categoryIds" | "level" | "bodyZones" | "conditions" | "whenToUseMd"> & { video: { title: string } })
  | Pick<LibraryExercise, "kind" | "categoryIds" | "name">;

const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

export function filterLibrary<T extends Filterable>(items: T[], filters: LibraryFilters): T[] {
  const query = normalize(filters.query);
  // Level, zone and condition describe videos only: while one is active, exercises are hidden.
  const videoFilterActive = filters.level !== null || filters.zone !== null || filters.condition !== null;
  return items.filter((item) => {
    if (filters.categoryId && !item.categoryIds.includes(filters.categoryId)) return false;
    if (item.kind === "exercise") return !videoFilterActive && (!query || normalize(item.name).includes(query));
    if (filters.level && item.level !== filters.level) return false;
    if (filters.zone && !item.bodyZones.includes(filters.zone)) return false;
    if (filters.condition && !item.conditions.includes(filters.condition)) return false;
    if (!query) return true;
    const haystack = [item.video.title, ...item.bodyZones, ...item.conditions, item.whenToUseMd ?? ""].map(normalize);
    return haystack.some((text) => text.includes(query));
  });
}

const sortedUnique = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b, "es"));

// The quick filters the library offers: only values some video item has.
export function filterOptions(entries: Filterable[]) {
  const items = entries.filter((entry) => entry.kind === "video");
  return {
    levels: TRAINING_LEVELS.filter((level) => items.some((item) => item.level === level)),
    zones: sortedUnique(items.flatMap((item) => item.bodyZones)),
    conditions: sortedUnique(items.flatMap((item) => item.conditions)),
  };
}

export function formatDuration(seconds: number | null): string | null {
  return seconds && seconds > 0 ? `${Math.ceil(seconds / 60)} min` : null;
}
