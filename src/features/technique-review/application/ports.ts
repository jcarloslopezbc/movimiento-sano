import type { ReviewSettings } from "../domain/review-settings";

// Reads the single settings row (any signed-in user).
export interface ReviewSettingsReader {
  read(): Promise<ReviewSettings | null>;
}

// Writes the single settings row (staff only, enforced by RLS).
export interface ReviewSettingsWriter {
  write(settings: ReviewSettings): Promise<"ok" | "failed">;
}
