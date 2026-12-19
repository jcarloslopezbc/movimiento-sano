import type { BlockInput, Program, ProgramInput, ProgramOutline, WeekInput } from "../domain/program";
import type { DayExercise, DayExerciseInput } from "../domain/day-exercise";
import type { Exercise, ExerciseInput } from "../domain/exercise";
import type { LibraryCategory, LibraryCategoryInput, LibraryItem, LibraryItemInput } from "../domain/library";
import type { Offer, OfferInput } from "../domain/sale";
import type { BlockMappingInput, DayInput, TemplateInput, WorkoutTemplate } from "../domain/routine";
import type { LibraryVideo } from "../domain/video";

// What the CMS needs from content storage (Supabase in production, with RLS: only staff write).
// Reads throw when storage fails; writes report an outcome the use cases translate.
export type WriteOutcome<T = undefined> =
  | { status: "ok"; value: T }
  // A unique value is taken (program slug, block or week position).
  | { status: "conflict" }
  // Other rows still reference it (a program with enrollments, an exercise used by routine days).
  | { status: "in_use" }
  // The order no longer matches the stored rows (someone else changed them).
  | { status: "stale" }
  // A day or a mapped block would fall outside its routine's weeks (or a routine would end
  // before them): storage checks this too, so a concurrent change cannot slip through.
  | { status: "outside_routine" }
  | { status: "forbidden" }
  | { status: "not_found" }
  | { status: "unavailable" };

export interface ContentRepository {
  listPrograms(): Promise<Program[]>;
  getProgramOutline(programId: string): Promise<ProgramOutline | null>;
  // Weeks per block of the program a block belongs to; null when the block does not exist.
  getWeeksPerBlockOfBlock(blockId: string): Promise<number | null>;
  // Creates when `id` is missing, otherwise updates. Returns the row id.
  saveProgram(input: ProgramInput, id?: string): Promise<WriteOutcome<string>>;
  saveBlock(programId: string, input: BlockInput, id?: string): Promise<WriteOutcome<string>>;
  saveWeek(blockId: string, input: WeekInput, id?: string): Promise<WriteOutcome<string>>;
  deleteProgram(id: string): Promise<WriteOutcome>;
  deleteBlock(id: string): Promise<WriteOutcome>;
  deleteWeek(id: string): Promise<WriteOutcome>;
  // Renumbers every block of the program 1..n in this order, atomically.
  setBlockOrder(programId: string, orderedBlockIds: string[]): Promise<WriteOutcome>;

  // Routines of a program with their days and block mappings.
  listTemplates(programId: string): Promise<WorkoutTemplate[]>;
  getTemplate(templateId: string): Promise<WorkoutTemplate | null>;
  saveTemplate(programId: string, input: TemplateInput, id?: string): Promise<WriteOutcome<string>>;
  saveDay(templateId: string, input: DayInput, id?: string): Promise<WriteOutcome<string>>;
  // `conflict`: the block is already mapped to this routine; `not_found` also when the block
  // belongs to another program.
  saveBlockMapping(templateId: string, input: BlockMappingInput, id?: string): Promise<WriteOutcome<string>>;
  deleteTemplate(id: string): Promise<WriteOutcome>;
  deleteDay(id: string): Promise<WriteOutcome>;
  deleteBlockMapping(id: string): Promise<WriteOutcome>;

  // Exercise catalog, sorted by name. `in_use` on delete: routine days use the exercise.
  listExercises(): Promise<Exercise[]>;
  getExercise(id: string): Promise<Exercise | null>;
  saveExercise(input: ExerciseInput, id?: string): Promise<WriteOutcome<string>>;
  deleteExercise(id: string): Promise<WriteOutcome>;
  // Replaces the library categories the exercise shows in (none is fine): links to categories not
  // listed are removed, new ones go last in their category and the rest keep their position.
  // `not_found` also when a category was deleted meanwhile.
  setExerciseLibraryCategories(exerciseId: string, categoryIds: string[]): Promise<WriteOutcome>;

  // Registers a Bunny video (one row per guid: a second pick refreshes its title and length).
  registerVideo(video: { providerId: string; libraryId: string; title: string; durationSeconds: number | null; thumbnailFileName: string | null }): Promise<WriteOutcome<string>>;
  // Links (or with null unlinks) a video: a day only under its own routine.
  setDayVideo(templateId: string, dayId: string, videoId: string | null): Promise<WriteOutcome<string>>;
  setExerciseVideo(exerciseId: string, videoId: string | null): Promise<WriteOutcome<string>>;
  // A program's welcome video (odd/tasks/e14-wix-parity.md S2); null removes it.
  setProgramWelcomeVideo(programId: string, videoId: string | null): Promise<WriteOutcome<string>>;

  // Library categories by position. A new one goes last (storage decides the position); the name is
  // unique ignoring case (`conflict` on save). `in_use` on delete: videos or exercises still show in it.
  listLibraryCategories(): Promise<LibraryCategory[]>;
  saveLibraryCategory(input: LibraryCategoryInput, id?: string): Promise<WriteOutcome<string>>;
  deleteLibraryCategory(id: string): Promise<WriteOutcome>;
  // Renumbers every category 1..n in this order, atomically (`stale` when it misses or adds some).
  setLibraryCategoryOrder(orderedCategoryIds: string[]): Promise<WriteOutcome>;

  // Video library: every item with its video and the categories it shows in, oldest first; the
  // order inside a category is each link's `position`. A new item goes last in each of its
  // categories (storage decides the position).
  listLibraryItems(): Promise<LibraryItem[]>;
  getLibraryItem(id: string): Promise<LibraryItem | null>;
  // Inserts the item and then its category links.
  createLibraryItem(input: LibraryItemInput, videoId: string): Promise<WriteOutcome<string>>;
  // Updates the fields and replaces the links as setLibraryItemCategories does.
  updateLibraryItem(id: string, input: LibraryItemInput): Promise<WriteOutcome<string>>;
  deleteLibraryItem(id: string): Promise<WriteOutcome>;
  setLibraryItemVideo(id: string, videoId: string): Promise<WriteOutcome<string>>;
  // Replaces the categories of an item: links to categories not listed are removed, new ones go
  // last in their category and the rest keep their position.
  setLibraryItemCategories(itemId: string, categoryIds: string[]): Promise<WriteOutcome>;
  // Renumbers every item of the category 1..n in this order, atomically.
  setLibraryOrder(categoryId: string, orderedItemIds: string[]): Promise<WriteOutcome>;
  // Every exercise-to-category link, by category and then position.
  listLibraryExercises(): Promise<Array<{ exerciseId: string; categoryId: string; position: number }>>;
  // Renumbers every exercise of the category 1..n in this order, atomically.
  setLibraryExerciseOrder(categoryId: string, orderedExerciseIds: string[]): Promise<WriteOutcome>;

  // Exercises of a routine day, by position, with the catalog name. A new one, or one moved to
  // another day, goes last in its day (storage decides the position). `not_found` on save also
  // when the day or the catalog exercise was deleted meanwhile.
  listDayExercises(dayId: string): Promise<DayExercise[]>;
  saveDayExercise(dayId: string, input: DayExerciseInput, id?: string): Promise<WriteOutcome<string>>;
  deleteDayExercise(dayId: string, id: string): Promise<WriteOutcome>;
  // Renumbers every exercise of the day 1..n in this order, atomically.
  setDayExerciseOrder(dayId: string, orderedIds: string[]): Promise<WriteOutcome>;

  // A program's offers (all of them, inactive included), by period count, the whole program last.
  // `conflict` on save: that period count is already on sale in the program.
  listOffers(programId: string): Promise<Offer[]>;
  saveOffer(programId: string, input: OfferInput, id?: string): Promise<WriteOutcome<string>>;
  deleteOffer(programId: string, id: string): Promise<WriteOutcome>;
}

// The Bunny Stream library (server-side API key). Reads report Bunny failures as unavailable.
export type LibraryRead<T> = ({ status: "ok" } & T) | { status: "unavailable" };

export interface VideoLibrary {
  readonly libraryId: string;
  search(query: string, page: number): Promise<LibraryRead<{ videos: LibraryVideo[]; hasMore: boolean }>>;
  get(guid: string): Promise<LibraryRead<{ video: LibraryVideo }> | { status: "not_found" }>;
}
