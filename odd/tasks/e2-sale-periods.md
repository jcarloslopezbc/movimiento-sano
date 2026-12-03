Objective: sell the 12-month program by configurable periods (bimester, semester, year) with per-offer price and access duration, per the client (L1-L2); storage, access rules and CMS only (payments stay in E3, student screens in E4/E5).
Branch: `feat/e2-sale-periods`. Delivery: work-unit commits, one PR (as #14-#22). Tests: vitest, pgTAP (`supabase test db`), Playwright e2e.
Context: `odd/tasks/e2-content.md` L57-L62 (decisions), spec §5.1-§5.2 (enrollments, drip).

## Specs

- S1: "El plan completo es de 12 meses un año, pero pueden tambien comprarlo por periodos de 2 meses o segun se configure". The 12 monthly blocks stay (L58: "Bloques mensuales (Recomendado)"); a program has a configurable number of months (blocks) per period, default 2.
- S2: Offers per program: "comprarlo por periodos de 2 meses", "la posiblidida de comprar un semestre es decir 3 bloques de 2 meses", "o por un año completo". An offer = N consecutive periods (or the whole program), a price, an access duration and an on/off switch, all configurable (L60: "Opciones de venta, Precios, Meses por periodo, Días extra de acceso"; L62: access "Por cada oferta (Recomendado)", e.g. bimester 6 months, semester 9, year 15).
- S3: "al comprar un solo periodo puede ver pero sin acceso a los demas para poderlos comprar": a student with an active enrollment reads the content of the blocks she bought (monthly drip from her start date) and only the outline (period number, block number and title) of the others.
- S4: Purchases go in order (L59: "En orden (Recomendado)"): the next purchase starts right after the last block bought; buying the rest opens everything that remains. Storage tells which block a student's next purchase starts at.
- S5: "El acceso la alumna lo podra tener hasta por 6 meses o configurable": each offer's access duration (months from the purchase) sets the enrollment's end date (applied by E3 at purchase).
- S6: CMS: the program page edits months per period and the offers table; each routine shows which period it belongs to.
- Assumptions (not asked): an enrollment stores the block range it bought (`block_from`, `block_to`; both null = the whole program, as today) so a later change of months per period does not alter existing access; offers are readable by signed-in users for published programs only (a public price page is E3's); the whole-year offer is "all periods" (null period count), so it stays whole when months per period change.

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1 S2 S3 S4 S5 | inline | done (L5) | T1COMMIT |
| T2 | S1 S2 S6 | inline | pending | |
| T3 | S6 | inline | pending | |

- T1: migration (programs.months_per_period, program_offers, enrollments block range, block access by range with relative drip, student outline function, next purchasable block) + pgTAP. Risk: items 1 (persisted schema, access rules) and 2 (RLS, definer functions).
- T2: domain, use cases, port and adapter for program sale settings and offers.
- T3: CMS screens (program page: months per period, offers; routine page: its period) + e2e.

## Log

- L1 (2026-12-02, user): "Con los que se lleva realizado, Laura me indica que pretender hacer programaciones bimestrales, es decir una rutina para dos meses que va a constar de 4 dias de entrenamiento por semana, en estos dias va haber videos para cada uno de estos dias, osea 4 videos y la programcion para gimnasio. Cada dos meses va haber nuevos videos y nueva rutina, esta se podra vender por bloque(bimestre) o por un año completo. QUe esto sea configurable."
- L2 (2026-12-02, user, correction): "El plan completo es de 12 meses un año, pero pueden tambien comprarlo por periodos de 2 meses o segun se configure, pero al comprar un solo periodo puede ver pero sin acceso a los demas para poderlos comprar, o tener la posiblidida de comprar un semestre es decir 3 bloques de 2 meses. El acceso la alumna lo podra tener hasta por 6 meses o configurable."
- L3 (2026-12-02): decisions in `odd/tasks/e2-content.md` L58-L62 (monthly blocks kept; purchases in order; configurable sale options, prices, months per period; access duration per offer). The 8-week routine with 4 days, one video per day and gym exercises is already supported (cover_weeks 8, day_index 1-4, workout_days.video_id, day_exercises, block_templates offsets 0 and 4).
- L4 (2026-12-02, user: "sí, arranca"): feature document created; branch renamed from `feat/e2-docs` (it held only the E2 rollout log commit d76c818). Next: T1.
- L5: T1 written inline. Migration `20261202140000_content_sale_periods.sql`: `programs.months_per_period` (1-12, default 2); `program_offers` (title, `periods` null = whole program, `price_mxn` >= 0, `access_months` 1-60, `is_active`; unique per program and period count, nulls not distinct; staff manage; signed-in users read active offers of published programs through the definer helper `program_is_published`); `enrollments.block_from`/`block_to` (both or neither, 1-12, ordered; `num_nonnulls`, since a plain `and`/`or` check let one null end through: found by pgTAP test 8); `block_unlocked` now requires the block inside the enrollment's range and counts the drip from the first block bought; `program_outline(program)` (definer: period, block number, title, purchased, unlocked for every block, only for a caller with an active enrollment in the program); `next_purchasable_block(program)` (invoker: 1, the block after the last bought by active, paused or expired enrollments, null after the whole program or block 12). RED: pgTAP `content-periods.test.sql` planned 32, ran 0 (`months_per_period` missing); then test 8 (one-ended range accepted) and test 18 (an RLS-filtered update raises nothing: the test now counts 0 rows). GREEN: pgTAP 200/200. Local database: migration applied with `supabase migration up`, the range check re-created by hand after the fix (same SQL as the file). Risk: items 1 and 2 → independent verifier.
