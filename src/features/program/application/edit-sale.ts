import { type OfferInput, parseOfferInput, periodCount } from "../domain/sale";
import { type DeleteResult, deleted, type RawInput, saved, type SaveResult } from "./edit-program";
import type { ContentRepository } from "./ports";

// CMS use cases for a program's offers (odd/tasks/e2-sale-periods.md S2, S5).

// `periods_taken`: the program already has an offer of that many periods (or a whole-program one).
// An offer sells fewer periods than the program has: the whole program is the empty field, so the
// CMS never shows two offers with the same scope.
export async function saveOffer(
  repository: ContentRepository,
  programId: string,
  raw: RawInput<OfferInput>,
  id?: string,
): Promise<SaveResult<OfferInput, "periods_taken">> {
  const input = parseOfferInput(raw);
  if (!input.ok) return { status: "invalid", errors: input.errors };
  let program;
  try {
    program = await repository.getProgramOutline(programId);
  } catch (error) {
    console.error("Could not read the program to save an offer", error);
    return { status: "unavailable" };
  }
  if (!program) return { status: "not_found" };
  // A program without blocks yet has no year to measure against: the offer is not blocked.
  const blockCount = program.blocks.length;
  if (input.value.periods !== null && blockCount > 0 && input.value.periods >= periodCount(program.monthsPerPeriod, blockCount)) {
    return { status: "invalid", errors: { periods: "out_of_range" } };
  }
  return saved(await repository.saveOffer(programId, input.value, id), "periods_taken");
}

export async function deleteOffer(repository: ContentRepository, programId: string, id: string): Promise<DeleteResult> {
  return deleted(await repository.deleteOffer(programId, id));
}
