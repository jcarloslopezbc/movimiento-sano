import { type OfferInput, parseOfferInput } from "../domain/sale";
import { type DeleteResult, deleted, type RawInput, saved, type SaveResult } from "./edit-program";
import type { ContentRepository } from "./ports";

// CMS use cases for a program's offers (odd/tasks/e2-sale-periods.md S2, S5).

// `periods_taken`: the program already has an offer of that many periods (or a whole-program one).
export async function saveOffer(
  repository: ContentRepository,
  programId: string,
  raw: RawInput<OfferInput>,
  id?: string,
): Promise<SaveResult<OfferInput, "periods_taken">> {
  const input = parseOfferInput(raw);
  if (!input.ok) return { status: "invalid", errors: input.errors };
  return saved(await repository.saveOffer(programId, input.value, id), "periods_taken");
}

export async function deleteOffer(repository: ContentRepository, programId: string, id: string): Promise<DeleteResult> {
  return deleted(await repository.deleteOffer(programId, id));
}
