// The student library (docs/technical-spec.md §1.2, §4.1 `library_items`): pure filtering, ordering
// and labels, no I/O. The Spanish names repeat the coach CMS wording on purpose: the student
// feature does not import coach UI.

export const LIBRARY_CATEGORIES = ["hypopressive", "mobility", "core_girdle", "therapeutic"] as const;
export type LibraryCategory = (typeof LIBRARY_CATEGORIES)[number];
export const TRAINING_LEVELS = ["basic", "intermediate", "advanced"] as const;
export type TrainingLevel = (typeof TRAINING_LEVELS)[number];

export const CATEGORY_LABELS: Record<LibraryCategory, string> = {
  hypopressive: "Hipopresivos",
  mobility: "Movilidad articular",
  core_girdle: "Faja abdominal y suelo pélvico",
  therapeutic: "Terapéuticos",
};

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

// An item has no title of its own: it shows its video's title.
export type LibraryEntry = {
  id: string;
  category: LibraryCategory;
  level: TrainingLevel | null;
  bodyZones: string[];
  conditions: string[];
  whenToUseMd: string | null;
  position: number;
  video: LibraryVideo;
};

export type LibraryFilters = {
  category: LibraryCategory | null;
  level: TrainingLevel | null;
  zone: string | null;
  condition: string | null;
  query: string;
};

// What filtering reads: the screen also filters entries whose video carries a player URL.
type Filterable = Pick<LibraryEntry, "category" | "level" | "bodyZones" | "conditions" | "whenToUseMd"> & { video: { title: string } };

const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

export function filterLibrary<T extends Filterable>(items: T[], filters: LibraryFilters): T[] {
  const query = normalize(filters.query);
  return items.filter((item) => {
    if (filters.category && item.category !== filters.category) return false;
    if (filters.level && item.level !== filters.level) return false;
    if (filters.zone && !item.bodyZones.includes(filters.zone)) return false;
    if (filters.condition && !item.conditions.includes(filters.condition)) return false;
    if (!query) return true;
    const haystack = [item.video.title, ...item.bodyZones, ...item.conditions, item.whenToUseMd ?? ""].map(normalize);
    return haystack.some((text) => text.includes(query));
  });
}

const sortedUnique = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b, "es"));

// The quick filters the library offers: only values some item has.
export function filterOptions(items: Filterable[]) {
  return {
    levels: TRAINING_LEVELS.filter((level) => items.some((item) => item.level === level)),
    zones: sortedUnique(items.flatMap((item) => item.bodyZones)),
    conditions: sortedUnique(items.flatMap((item) => item.conditions)),
  };
}

export function formatDuration(seconds: number | null): string | null {
  return seconds && seconds > 0 ? `${Math.ceil(seconds / 60)} min` : null;
}
