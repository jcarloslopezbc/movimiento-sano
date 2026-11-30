# coach-admin

The coach panel (`docs/technical-spec.md` §7). This slice: the content CMS for programs, their blocks and each block's weeks. It holds no business rules: it calls the `program` use cases and shows their results.

- Routes: `/admin` (panel home), `/admin/programas` (list and new program), `/admin/programas/[programId]` (program data, blocks in order, new block), `/admin/programas/[programId]/bloques/[blockId]` (block copy, intensity and its 4 weeks), `/admin/programas/[programId]/rutinas/[templateId]` (routine data, its days, and which blocks use it from which routine week).
- `ui/staff-content.ts`: `staffContentRepository()` checks the staff role (`requireStaff()`) before giving storage, so every page and Server Action authorizes on its own; RLS checks again. `isUuid` filters ids sent by the browser.
- `ui/program-actions.ts`, `ui/routine-actions.ts`: Server Actions (save, delete, move). The block mapping form asks for the first routine week; the action stores it as the offset. They redirect after creating (to the new page) and after deleting a program or block (to its parent), and revalidate `/admin/programas`.
- `ui/form-state.ts`: turns use case results into Spanish messages per field and keeps what the coach typed after a failed save.
- `ui/fields.tsx`, `ui/program-forms.tsx`: forms. Markdown fields have a preview tab (`react-markdown`, which renders no raw HTML). Blocks reorder by dragging a row onto another or with the arrow buttons (keyboard and touch); each move sends the block id and its target index.

Tests: `form-state.test.ts` (unit) and `e2e/cms.spec.ts` (Playwright against local Supabase: field errors, blocks, Markdown preview, weeks, reorder, delete, programs with enrollments, students never receive the panel).
