Objective: E11 Agentic admin (spec §11: "the coach configures programs by chat. A layer over the existing admin use cases (agent tools), under her staff session; v1 drafts and queries; publishing, prices, transfer confirmation and manual grants need explicit confirmation; audit log"), on OpenRouter.
Branch: `feat/e11-assistant` (from `main` 45208a0). Delivery: ask-on-risk. Runner: vitest, pgTAP (`supabase test db`), Playwright (local Supabase env, OpenRouter mock server).

## Specs

User-approved package (L2 "todo me parece bien, solo que me gustaria poder configurar un modelo de openrouter, enpezando por uno free como nemotron de nvidia"; L3 "si"). Proposal text (es-MX), verbatim except the provider lines replaced by L3:
- S1 Where: "un panel de chat en `/admin/asistente`, solo para el staff y con respuestas en streaming. Las conversaciones se guardan para que la coach pueda retomarlas."
- S2 Provider (L3): "el agente habla con OpenRouter mediante su API compatible con OpenAI y su formato de herramientas, detrás de una interfaz propia. Ya no uso el SDK de Anthropic. Para volver a Claude más adelante basta cambiar el ID del modelo, porque OpenRouter también lo ofrece."
- S3 Model setting (L3): "un campo "Modelo del asistente" en el admin, solo para el staff, con `nvidia/nemotron-3-ultra-550b-a55b:free` por defecto. La clave va en Coolify como `OPENROUTER_API_KEY`."
- S4 Rate limit (L3): "si OpenRouter responde que se agotó, el chat le dice a la coach que lo intente más tarde."
- S5 Tools: "Consultas: programas, bloques, rutinas, días, ejercicios, biblioteca, ofertas, alertas abiertas, transferencias pendientes y alumnas activas." "Borradores: crear y editar programas, bloques, rutinas, días, ejercicios del día, el catálogo de ejercicios y la biblioteca. Todo queda sin publicar y usa los mismos casos de uso y validaciones que el admin."
- S6 Confirmation: "Con confirmación: publicar o despublicar un programa y cambiar precios u ofertas. El agente propone el cambio y solo se ejecuta cuando ella pulsa "Confirmar"." "Fuera de la v1: confirmar transferencias y dar acceso manual. Siguen en la pantalla de Pagos y el agente solo indica dónde hacerlo."
- S6b Published content (L7, user: "si cambialo, que pida confirmacion"): drafts that create, edit or remove anything of an already published program (the program itself, its blocks, routines, days and day exercises) are proposed and run only after "Confirmar"; on an unpublished program they still apply directly.
- S7 Audit: "una tabla `agent_actions` que registra quién lo pidió, la herramienta, los datos de entrada, el resultado y quién confirmó. Solo el staff la puede leer."
- S8 Privacy: "el agente no lee las respuestas de salud del cuestionario."
- S9 Tests: "Las pruebas usan un modelo falso, así que no cuestan dinero ni dependen de la red."
- Interpretation (parent, not user text): "streaming" = the route streams step events (tool used, confirmation proposed) and the final reply as NDJSON; token-by-token streaming is not required. Free tier facts (OpenRouter docs 2026-12-05): 20 req/min, 50 req/day (<10 credits purchased), 1000/day otherwise.
- Standing UI rules: Tailwind + `@/shared/ui/primitives`, thin routes, components in `src/features/<feature>/ui/`, light theme, WCAG 2.2 AA (44 px), es-MX copy; code/tests in English.

## Tasks

Contract shared by all tasks: `src/features/assistant/application/ports.ts` (written by the parent).
- T1 (S1 storage, S3, S7): migration (agent_settings singleton with model, agent_conversations, agent_messages, agent_actions with status), RLS staff only, pgTAP; Supabase adapters for ConversationStore, ActionLog, AssistantSettings. Route: delegated (parallel unit). Risk: item 1 (new tables) and item 2 (RLS staff only).
- T2 (S2, S4): OpenRouter ChatModel adapter (fetch, tools, rate-limit mapping, base URL from env for the mock) and the agent loop use case (max steps, tool dispatch, confirmation proposals, audit, events). Route: delegated (parallel unit). Risk: item 2 (API key handling).
- T3 (S5, S6, S8): tool registry over the existing admin use cases and reads, with JSON schemas; confirm-kind tools (publish/unpublish, offers/prices). Route: delegated (parallel unit). Risk: item 2 (staff-only writes through existing use cases).
- T4 (S1, S3 UI, S4, S6 UI, S9): route handler (NDJSON stream, requireStaff), confirm endpoint/action, `/admin/asistente` chat UI with conversation list and "Confirmar", model field, sidebar link, OpenRouter mock server and e2e. Route: after T1-T3.

Route evidence: T1-T3 have disjoint surfaces and each takes several minutes; the parent session is past the long-session backstop; T4 depends on all three.

## Log

- L1 (2026-12-04, user): "sii" to starting E11 with a scope proposal first.
- L2 (2026-12-05, user): "todo me parece bien, solo que me gustaria poder configurar un modelo de openrouter, enpezando por uno free como nemotron de nvidia".
- L3 (2026-12-05): verified OpenRouter: `nvidia/nemotron-3-ultra-550b-a55b:free` supports tools (1M context); free limits 20/min, 50/day (<10 credits) or 1000/day; training setting separate for free models (https://openrouter.ai/settings/privacy). User: "si" to the adjusted package.
- L4 (2026-12-05): T1 done 7103a50 (26 pgTAP; settle_agent_action once; conversations owner-only). T2 done 26368ca (OpenRouter fetch adapter, loop max 8 calls; parent changed confirm to claim-before-execute with RED observed: a double confirm never runs twice; outcome audited as its own row). T3 done 0fd080b (25 tools: 10 read, 15 draft, 4 confirm; no transfer/grant tools; alerts without notes). Open product point for the user: drafts can edit an already published program, its blocks, routines and days without confirmation (S5 says drafts stay unpublished; S6 lists only publish and prices). T4 launched.
- L5 (2026-12-05): T4 done 803f7e5 (chat-turn and confirm-request use cases with RED observed; NDJSON route; owner check on confirm; /admin/asistente with model form; OpenRouter mock e2e, 5 tests). Parent fix: removed `export const dynamic` (incompatible with cacheComponents, build failed). After db reset: pgTAP PASS, vitest 853, build OK, Playwright 83 passed. Gap: pending proposals are not rebuilt as cards when reopening a conversation. Independent verifier launched (items 1, 2).
- L6 (2026-12-05): independent verifier: S1-S9 PASS, no blockers (auth before work, owner checks, RLS probes, no confirm execution by the model, key never leaves the adapter). Fixed its notes with RED first: settle_agent_action requires the conversation's owner (pgTAP test 18); pgTAP scoped to its own rows (was red after e2e left rows); update_offer card lists every changed field; malformed action id → not_found. After db reset: build OK, Playwright 83, pgTAP PASS after e2e, vitest 855. Still open: the user's decision on edits to already published programs (L4); pending proposals are not rebuilt as cards on reopen.
- L7 (2026-12-05, user): "si cambialo, que pida confirmacion" → S6b. Route: delegated writer (context backstop).
- L8 (2026-12-05): S6b done (RED observed: 2 application, 13 tool tests). Any tool with `execute` can propose; program-content drafts go through one `contentTool` wrapper (dry-run validation, then propose). vitest 883, build OK, Playwright 84 (new: rename a published program only after Confirmar). Note to user: catalog exercises and library still apply directly although students see them live.
- L9 (2026-12-05, user): "si" to publishing as a chain. Linear history kept locally as `backup/e11-assistant-linear` (same tree). Tracker `feat/e11-assistant` (draft, empty commit); 01 `-01-storage` (ports+doc, T1, owner-only settle → 682); 02 `-02-loop` (T2 → 652); 03 `-03-tools` (T3 → 1018); 04 `-04-chat` (T4 + card/404 fixes → 1062); 05 `-05-published` (S6b and the E11 records → 460). `size:exception` for 01-04: each is one unit with its tests.
