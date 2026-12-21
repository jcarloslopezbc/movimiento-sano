# E27 Launch of "Sistema de Fuerza Progresiva"

Objective: sell Laura's "Sistema de Fuerza Progresiva" before its content is complete: a locked preview with description in the storefront, pre-sale with access from 2027-01-15, launch prices until 2026-12-31, gradual publishing of weeks and versions, access by progress; then load week 1 (home) in production.
Branch: feat/e27-strength-launch (from main 7a89995). Delivery: ask-on-risk; every slice tested on staging before production. Runners: pgTAP (`supabase test db`), vitest, Playwright.

## Specs

- S1 (user, L1): "lo que me gustaria implementar es que una alumna pueda ver el programa disponible "Sistema de Fuerza Progresiva" con todos su bloques dias etc, pero como bloqueado, actualmente en la app en los programas disponibles solo se muestra el nombra y no hay una descripcion o un desgloce de lo que es, eso me gustaria verlo tambien." "para aquellas alumnas que lo compre cuando lo lancemos a la venta lo que quiero es que tampoc lo puedan hacer o ver tanto detalle pues hasta ahorita tenemos la primer semana y solo la rutina de casa, conforme laura nos pase la info la iremos dando de alta." "Las nuevas funcionalidades que desaten de esto que te comento primero habra que probarlas en staging obviamente."
- S2 Storefront sheet: a public description per program (editable in the CMS) shown in the storefront (`/app/compra`) to students who have not bought it.
- S3 Locked breakdown (L2: "sí, ese nivel de detalle está bien"): for a program not bought, the storefront shows each block's name and goal, its weeks, and each day's name (e.g. "Día 1 · Tren inferior"), all marked locked. Exercises, sets and videos are never shown to non-buyers.
- S4 Pre-sale (L1 image): "Las alumnas ya podran comprar pero solo estara disponible el programa o el acceso a partir del viernes 15 de enero del 2027". A program has an "access from" date: a purchase before it starts on that date, a purchase after it starts on the payment day. The storefront shows the date; Today shows "Tu programa empieza el …" while she waits.
- S5 Launch prices (L1 image): "Precio por bloque: $998 mxn"; "Promocion por lanzamiento hasta el 31 de diciembre 2026 : $899"; "Precio anual (6 bloques): $5,400 mxn"; "Promocion por lanzamiento hasta el 31 de diciembre 2026 :pago anual: $5,100". An offer can carry a promo price valid through a date (inclusive, Mexico City); the storefront shows the regular price struck through, and card checkout and bank transfer charge the price in force when she buys.
- S6 Gradual publishing: weeks and versions (home/gym) can be published one by one in the CMS. A student who bought cannot open or advance into an unpublished week ("La semana N se abre pronto"), and does not get an unpublished version (no silent fallback to another version). The breakdown marks what is not published as "Próximamente".
- S7 Access by progress (L3, L4: "sí, acceso por avance y sin repetir"): she can train and log with no time limit until she finishes the last week of what she bought; after that the program is read-only forever (routines, videos, her history and progress visible; no new sets, diary or habits for it). Buying the next block reopens logging from its first week. No repeating a finished block.
- S8 Description (L3): "Redactala a partir del pdf y que ella lo revise." Draft from `~/Descargas/Sistema de Fuerza Progresiva 2027-1.pdf` (6 pages), marked for Laura's review.
- S9 Content: staging first, then production: program "Sistema de Fuerza Progresiva", 6 blocks "Fuerza 01".."Fuerza 06" of 8 weeks, 4 days per week, week 1 home routine from the PDF published, everything else unpublished; offers per block and whole program with the S5 prices; access from 2027-01-15.
- S10 (L3): "No va haber membresias, son pagos unicos para este programa".
- Assumption: S7 applies to this program through a program setting; programs already sold by months keep their current access (`access_months`).

## Tasks

- [ ] T1 S2, S3, S8 Storefront sheet and locked breakdown: `programs` public description, a definer RPC with block/week/day names for non-buyers, storefront UI, CMS field; description draft. Route: delegated writer (context backstop). Risk: item 2 (RLS: new definer read for non-buyers).
- [ ] T2 S4 Pre-sale: program "access from" date, `grant_payment` start, storefront label, Today waiting state. Risk: item 1/2 (payment grants).
- [ ] T3 S5 Launch prices: promo price and end date on offers; one effective-price rule used by display, Stripe and transfer. Risk: item 2/3 (amount charged).
- [ ] T4 S6 Gradual publishing: publish flags on weeks and versions, reads and progression honor them, CMS toggles, "Próximamente". Risk: item 2 (RLS).
- [ ] T5 S7 Access by progress: logging closes after the last purchased week; read-only afterwards; no repeat. Risk: item 2 (RLS on logs).
- [ ] T6 S9 Content on staging (user tests), then production. Risk: item 1 (production data).

## Log

- L1 (2026-12-21): user request (verbatim in S1) with image: "Las alumnas ya podran comprar pero solo estara disponible el programa o el acceso a partir del viernes 15 de enero del 2027 / Precio por bloque: $998 mxn (pesos mexicanos) / Promocion por lanzamiento hasta el 31 de diciembre 2026 : $899 / Precio anual (6 bloques): $5,400 mxn (pesos mexicanos) ($900 por bloque) / Promocion por lanzamiento hasta el 31 de diciembre 2026 :pago anual: $5,100". "Parte del contenido en produccion es lo que te pase en el pdf de sistema de fuerza progresiva, solo es la primer semana y la programacion en casa." User confirmed my restatement: "sí, así es, espero la propuesta".
- L2 (2026-12-21): map (explorer): storefront shows title and offers only; outline only for enrolled students; no public description; offers have one price, unique per (program, periods), no dates; `grant_payment` always starts today (RLS already honors a future `starts_on`); no publish flag below `programs.is_published`; missing gym version silently falls back to home; missing week shows "Tu rutina se está preparando". User: "sí, ese nivel de detalle está bien".
- L3 (2026-12-21): user on access: "pudiera ser que el acceso lo tenga siempre pero ya no va a poder hacer el registro de nada, es decir si compro solo un bloque y ya lo completo el acceso lo sigue tenienedo pero ya no puede hacer un registro sobre lo que ya hizo, y si compra todo el programa completo de 6 bloques pues creo seria igua". "3. No va haber membresias, son pagos unicos para este programa 4.Redactala a partir del pdf y que ella lo revise."
- L4 (2026-12-21): user: "sí, acceso por avance y sin repetir".
