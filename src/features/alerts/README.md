# alerts

Coach alerts and dashboard numbers (`odd/tasks/e7-check-ins.md` S2, S4, S5). The database raises the alerts (`generate_alerts()` daily, the pain alert on saving a check-in); this slice reads them and lets staff review them. The panel UI lives in `coach-admin/ui` (`alert-*.tsx`, `dashboard-view.tsx`, `admin-sidebar.tsx`).

- `domain/alerts.ts`: kinds and statuses, URL filters (`?tipo=&estado=`), `filterAlerts`, `summarizeUnresolved` (open plus reviewed count as unresolved), `describeAlert` (the Stitch copy). `domain/settings.ts`: threshold validation (ranges of `alert_settings`). `domain/dashboard.ts`: average adherence, the student status.
- `application/review-alert.ts`: "Marcar revisada" and "Resolver con nota" (role checked, note required, at most 2000 characters). `application/read-dashboard.ts`: KPIs, inbox and recent students; adherence reuses `adherence` and `prescribedDays` of `progress` with the staff client.
- `infrastructure/supabase-alert-repository.ts`: staff client; changes go through `acknowledge_alert` and `resolve_alert`.

Tests: `domain/*.test.ts`, `application/*.test.ts` (vitest), `e2e/coach-panel.spec.ts`.
