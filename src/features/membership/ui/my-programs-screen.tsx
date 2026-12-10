import Link from "next/link";
import { connection } from "next/server";

import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { Button, buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { actionLabel } from "../domain/my-programs";
import { createSupabaseMyProgramsRepository } from "../infrastructure/supabase-my-programs-repository";
import { chooseProgramAction } from "./my-programs-actions";

const DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

// "Mis programas" (odd/tasks/e18-membership.md S5, S8): the programs her current membership includes, to
// start or continue. Per-request content: her memberships and enrollments.
export async function MyProgramsScreen() {
  await connection();
  await requireOnboarded();
  const supabase = await createServerSupabase();
  const programs = await createSupabaseMyProgramsRepository(supabase).list();

  if (programs.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-3 text-center">
          <h2 className="text-2xl">Aún no tienes una membresía vigente</h2>
          <p className="text-muted-foreground">Con una membresía puedes empezar los programas que incluye.</p>
          <Link href="/app/compra" className={buttonVariants({ size: "lg" })}>
            Ver membresías
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {programs.map((program) => (
        <li key={program.programId}>
          <Card>
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <h2 className="text-xl">{program.title}</h2>
                <p className="text-sm text-muted-foreground">
                  {program.planTitle} · Incluido hasta el {DATE.format(new Date(`${program.membershipEndsOn}T00:00:00Z`))}
                </p>
              </div>
              <form action={chooseProgramAction}>
                <input type="hidden" name="programId" value={program.programId} />
                <input type="hidden" name="enrollmentId" value={program.enrollmentId ?? ""} />
                <Button type="submit" size="lg" variant={program.enrollmentId ? "secondary" : "default"} className="w-full">
                  {actionLabel(program)}
                  <span className="sr-only"> {program.title}</span>
                </Button>
              </form>
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}
