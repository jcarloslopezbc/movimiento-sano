Objective: E15 paid per-event technique review: the student pays a fixed price by card, uploads a video of her exercise, the coach answers in text within 3 business days, and the video is deleted 30 days after the answer.
Branch: `feat/e15-technique-review` (from `docs/e14-close` bb996ac, on `main` 0424fbd). Delivery: ask-on-risk (stacked-to-main used in E14). Runner: vitest, pgTAP (`supabase test db`), Playwright (local Supabase env).

## Specs

- S1 Paid per event (L1): "una opcion de solicitar revision de mis ejercicios y que esto sea un costo adicional fijo por evento". One payment buys one review. Flow (L2): pay first → one review credit → upload → coach inbox → text answer → student notified.
- S2 Price (L3): "El precio debe ser configurable en el dashboard del admin". Assumption: staff can also turn the offer on/off; the price is read from the database at checkout, never from the caller.
- S3 Payment (L3): "se paga solo con tarjeta" (Stripe Checkout, card only, reusing the existing gateway and webhook; the review checkout must not be confused with a program offer).
- S4 Storage (L4): videos in Bunny Stream, a separate private library; direct upload from the browser (TUS) authorized by a signed, short-lived permission for one video; playback only through signed expiring URLs, for the owner and staff. Assumption: max one video per review, limit on duration/size (proposed 60 s, to confirm with Bunny limits in T3).
- S5 Deadline (L3): "el tiempo de respuesta es de hasta 3 dias habiles", counted from the upload. Assumption: business days are Monday–Friday in Mexico City time, holidays not excluded.
- S6 Missed deadline (L6, L7): "la revision pendiente sigue en pie" and "solo se le avisa que sigue en proceso": no refund, no credit; the review stays pending for the coach and the student sees that it is still in process.
- S7 Retention (L5): "30 días después de la respuesta" the video is deleted from Bunny automatically; the written answer remains.
- S8 Notifications (assumption): the student gets an email when the answer is ready (Resend, as the existing mailers); the coach sees pending reviews in the admin inbox, oldest deadline first.

Non-goals: refunds or credits for missed deadlines, review packs, transfer/OXXO payment, video answers from the coach, in-app notification center.

## Tasks

- [x] T1 S1-S2 data model (`technique_review_settings`, `technique_reviews`, RLS, grants) + admin price page — route: inline. Risk: items 1-2 (migration, RLS). Commit 4b9591d (RED: pgTAP plan 24 ran 0 on missing tables, vitest modules missing; GREEN: pgTAP 568 PASS, vitest 1003, eslint, build, Playwright technique-review + support-settings 5/5). Independent verifier batched with T2 (same trust boundary).
- [x] T2 S1, S3 review checkout + webhook dispatch by kind + student "Revisión de técnica" page with credits — route: inline. Risk: item 2 (payments trust boundary). Commit: see Log L9 (RED: gateway/webhook 3 failing + start-review-checkout missing; GREEN: vitest 1015, eslint, tsc, build, Playwright technique-review/purchase/today 7/7). Assumption: offered to every signed-in student; entry link on the /app home while on sale or once she has a review.
- [x] T3 S4 upload: create video in the review library, signed TUS permission, browser upload, mark submitted after server-side check — route: inline. Risk: items 1, 2, 5 (service-only definer functions, credentials, new dependency `tus-js-client`). (RED: deadline/submission/upload-review modules missing, pgTAP uploads plan 10 ran 0; GREEN: vitest 1038, eslint, tsc, pgTAP 581 PASS, build, Playwright full 108 passed + coach-panel:84 pre-existing parallel flake, 5/5 alone). Env: BUNNY_REVIEW_LIBRARY_ID, BUNNY_REVIEW_API_KEY, BUNNY_REVIEW_TUS_URL, BUNNY_REVIEW_EMBED_TOKEN_KEY (.env.example).
- [x] T4 S4-S6, S8 coach inbox + signed playback + text answer + deadline/"en proceso" + answer email — route: inline. Risk: item 2 (staff-only access). (RED: reviewStage/answer-review/resend mailer missing; GREEN: vitest 1049, eslint, tsc, build, Playwright technique-review 6/6). Inbox in /admin/revisiones (closest deadline first, "Vencida" when late); student sees the deadline, "Sigue en proceso" once late, her video and the answer; email only links to the app.
- [x] T5 S7 retention job (cron route + CRON_SECRET, deletes Bunny videos 30 days after the answer) + operations doc — route: inline. Risk: items 1-2 (irreversible delete, cron secret; `cronSecretMatches` moved to `src/shared/infrastructure/cron-secret.ts` and reused by the alerts digest). (RED: pgTAP retention plan 8 ran 0, purge/handler modules missing, deleteVideo missing; GREEN: pgTAP 589 PASS, vitest + alert-digest 70, eslint, tsc, build, Playwright technique-review 7/7). Docs: `docs/operations/technique-reviews.md`, `docs/technical-spec.md` §4.3, §5.7, §7.

## Log

- L1 (2026-12-08, user): "Adicional como vez una opcion de solicitar revision de mis ejercicios y que esto sea un costo adicional fijo por evento, como vez esta funcionalida?"
- L2 (2026-12-08, user): "E15 separada, arranca con E14". Proposed design accepted for E15: pay first → review credit → upload → coach inbox → text answer → notify; card only; private videos with expiring links.
- L3 (2026-12-08, user): "El precio debe ser configurable en el dashboard del admin, el tiempo de respuesta es de hasta 3 dias habiles, se paga solo con tarjeta."
- L4 (2026-12-08, user): "los videos donde se piensan guardar?" Answer: Bunny Stream, separate private library (transcoding to a format every phone plays; Supabase Storage keeps the raw file). Not objected.
- L5 (2026-12-08, user): "30 días después de la respuesta"
- L6 (2026-12-08, user): "la revision pendiente sigue en pie"
- L7 (2026-12-08, user): "solo se le avisa que sigue en proceso"
- L8 (2026-12-08, user): "arranca E15". Code map: Stripe gateway `enrollment/infrastructure/stripe-payment-gateway.ts` (card only, metadata `source:"guia-anual"`), webhook handles only `checkout.session.completed` for offers; Bunny adapter only lists/gets (no TUS); embed signing in `workout-session/infrastructure/bunny-embed.ts` (single global token key); single-row settings precedent `support_settings`; mailers via Resend fetch; cron pattern `api/cron/alerts-digest` + `CRON_SECRET`; no business-day helper. T1 starts.
- L9 (2026-12-08): T2 commit 994786d. Independent verifier (T1+T2, items 1-2): S1 PASS, S2 PASS, S3 PASS, no blockers; probes (student delete, anon reads, review session with offer id) added as tests in a follow-up commit. Advisories accepted as intended: any signed-in user reads the price; no cap on purchases. T3 starts: Bunny TUS signature verified in docs (SHA256(library_id + api_key + expiration_time + video_id), endpoint https://video.bunnycdn.com/tusupload); dependency `tus-js-client` 4.3.1 added. Assumption: video up to 500 MB; deadline = the same Mexico City (UTC-6) time on the third business day (Mon-Fri) after the upload day.

