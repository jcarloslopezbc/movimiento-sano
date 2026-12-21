import Link from "next/link";
import { connection } from "next/server";

import { availablePrograms, presentMyProgram } from "@/features/enrollment/domain/my-purchases";
import { createSupabaseEnrollmentRepository } from "@/features/enrollment/infrastructure/supabase-enrollment-repository";
import { readMyProgramFacts } from "@/features/enrollment/infrastructure/supabase-my-purchases-repository";
import { ProgramCard } from "@/features/enrollment/ui/program-card";
import { loadMembershipPrograms } from "@/features/membership/ui/my-programs-data";
import { MyProgramsScreen } from "@/features/membership/ui/my-programs-screen";
import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";
import { accessToday } from "@/features/workout-session/domain/today";
import { membershipsEnabled } from "@/shared/infrastructure/memberships-enabled";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

// The Programas tab: "Mis programas" (what she bought, plus her membership programs when memberships are
// on) and "Programas disponibles" (programs on sale she has not bought, with the storefront's own card).
// Per-request content: her enrollments and offers.
export async function ProgramsTab() {
  await connection();
  await requireOnboarded();
  const supabase = await createServerSupabase();
  // /app requires a session (src/proxy.ts), so the claims carry her id.
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub ?? "";
  const withMemberships = membershipsEnabled();
  const [storefront, membershipPrograms] = await Promise.all([
    createSupabaseEnrollmentRepository(supabase).readStorefront(userId),
    withMemberships ? loadMembershipPrograms() : Promise.resolve([]),
  ]);
  const mine = (await readMyProgramFacts(supabase, userId, storefront.programs)).map(presentMyProgram);
  const available = availablePrograms(storefront.programs, new Set(mine.map((program) => program.programId)));
  const today = accessToday();

  return (
    <>
      <section aria-labelledby="mis-programas" className="flex flex-col gap-4">
        <h2 id="mis-programas" className="text-2xl">
          Mis programas
        </h2>
        {mine.length === 0 && membershipPrograms.length === 0 ? <p className="text-muted-foreground">Aún no tienes programas.</p> : null}
        {mine.length > 0 ? (
          <ul aria-label="Programas que compraste" className="flex flex-col gap-3">
            {mine.map((program) => (
              <li key={program.programId}>
                <Card>
                  <CardContent className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1">
                      <h3 className="text-xl">{program.title}</h3>
                      <p className="text-sm text-muted-foreground">{program.status}</p>
                    </div>
                    {program.canContinue || program.buyNext ? (
                      <div className="flex flex-col gap-2">
                        {program.canContinue ? (
                          <Link href="/app" className={buttonVariants({ size: "lg" })}>
                            Continuar<span className="sr-only"> {program.title}</span>
                          </Link>
                        ) : null}
                        {program.buyNext ? (
                          <Link href="/app/compra" className={buttonVariants({ size: "lg", variant: "secondary" })}>
                            Comprar el siguiente bloque<span className="sr-only"> de {program.title}</span>
                          </Link>
                        ) : null}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        ) : null}
        {/* Hidden memberships (src/shared/infrastructure/memberships-enabled.ts): nothing of them while off. */}
        {withMemberships ? <MyProgramsScreen programs={membershipPrograms} /> : null}
      </section>

      <section aria-labelledby="programas-disponibles" className="flex flex-col gap-4">
        <h2 id="programas-disponibles" className="text-2xl">
          Programas disponibles
        </h2>
        {available.length === 0 ? (
          <p className="text-muted-foreground">No hay otros programas a la venta por ahora.</p>
        ) : (
          available.map((program) => <ProgramCard key={program.id} program={program} transfersEnabled={storefront.transfersEnabled} today={today} level={3} />)
        )}
      </section>
    </>
  );
}
