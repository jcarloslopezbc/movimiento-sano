# Features

One folder per business capability (screaming architecture). See `docs/technical-spec.md` §3.3.

Each feature uses the same layers:

- `domain/`: pure TypeScript (entities, rules). No I/O, no framework imports.
- `application/`: use cases. Depend only on ports (interfaces).
- `infrastructure/`: adapters for ports (Supabase, Stripe, Bunny).
- `ui/`: containers (data + state) and presentational components.

Rules:

- A feature talks to another feature only through its `application` exports, never through its tables or infrastructure.
- `src/app/` routes stay thin and delegate to features.
- Shared cross-cutting code lives in `src/shared/`.

Planned features: `enrollment`, `program`, `workout-session`, `progression`, `check-in`, `library`, `progress`, `coach-admin`, `technique-review` (Phase 2).
