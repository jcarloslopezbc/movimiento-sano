import { WEEKS_PER_BLOCK } from "../domain/program";
import {
  type BlockMappingInput,
  type DayInput,
  parseBlockMappingInput,
  parseDayInput,
  parseTemplateInput,
  type TemplateInput,
} from "../domain/routine";
import { type DeleteResult, deleted, failure, type RawInput, type SaveResult, saved } from "./edit-program";
import type { ContentRepository, WriteOutcome } from "./ports";

// CMS use cases for routines (docs/technical-spec.md §4.1, §7): a routine per environment and
// level, its days and the weeks each block uses. Days and mappings are checked against the
// routine's length, which is read from storage.

// No unique column in routines or days: an unexpected conflict is reported as unavailable.
function savedWithoutConflict(outcome: WriteOutcome<string>): SaveResult<never, never> {
  return outcome.status === "ok" ? { status: "saved", id: outcome.value } : failure(outcome);
}

export async function saveTemplate(
  repository: ContentRepository,
  programId: string,
  raw: RawInput<TemplateInput>,
  id?: string,
): Promise<SaveResult<TemplateInput, never>> {
  const input = parseTemplateInput(raw);
  if (!input.ok) return { status: "invalid", errors: input.errors };
  if (id) {
    const current = await repository.getTemplate(id);
    if (!current) return { status: "not_found" };
    // A shorter routine must still hold every day and every mapped block.
    const usedWeeks = Math.max(
      0,
      ...current.days.map((day) => day.weekTo),
      ...current.blocks.map((mapping) => mapping.weekOffset + WEEKS_PER_BLOCK),
    );
    if (input.value.coverWeeks < usedWeeks) return { status: "invalid", errors: { coverWeeks: "out_of_range" } };
  }
  return savedWithoutConflict(await repository.saveTemplate(programId, input.value, id));
}

export async function saveDay(
  repository: ContentRepository,
  templateId: string,
  raw: RawInput<DayInput>,
  id?: string,
): Promise<SaveResult<DayInput, never>> {
  const template = await repository.getTemplate(templateId);
  if (!template) return { status: "not_found" };
  const input = parseDayInput(raw, template.coverWeeks);
  if (!input.ok) return { status: "invalid", errors: input.errors };
  return savedWithoutConflict(await repository.saveDay(templateId, input.value, id));
}

export async function saveBlockMapping(
  repository: ContentRepository,
  templateId: string,
  raw: RawInput<BlockMappingInput>,
  id?: string,
): Promise<SaveResult<BlockMappingInput, "block_taken">> {
  const template = await repository.getTemplate(templateId);
  if (!template) return { status: "not_found" };
  const input = parseBlockMappingInput(raw, template.coverWeeks);
  if (!input.ok) return { status: "invalid", errors: input.errors };
  return saved(await repository.saveBlockMapping(templateId, input.value, id), "block_taken");
}

export async function deleteTemplate(repository: ContentRepository, id: string): Promise<DeleteResult> {
  return deleted(await repository.deleteTemplate(id));
}

export async function deleteDay(repository: ContentRepository, id: string): Promise<DeleteResult> {
  return deleted(await repository.deleteDay(id));
}

export async function deleteBlockMapping(repository: ContentRepository, id: string): Promise<DeleteResult> {
  return deleted(await repository.deleteBlockMapping(id));
}
