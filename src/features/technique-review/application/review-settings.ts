import { parseReviewPrice, type ReviewSettings } from "../domain/review-settings";
import type { ReviewSettingsWriter } from "./ports";

export type SaveReviewSettingsResult =
  | { status: "saved"; settings: ReviewSettings }
  | { status: "invalid" }
  | { status: "unavailable" };

// Validates the price the coach typed and stores it with the on-sale switch (S2).
export async function saveReviewSettings(
  writer: ReviewSettingsWriter,
  input: { price: string; isActive: boolean },
): Promise<SaveReviewSettingsResult> {
  const price = parseReviewPrice(input.price);
  if (!price.ok) return { status: "invalid" };
  const settings = { priceMxn: price.value, isActive: input.isActive };
  return (await writer.write(settings)) === "ok" ? { status: "saved", settings } : { status: "unavailable" };
}
