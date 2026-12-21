import Link from "next/link";
import { connection } from "next/server";

import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import type { MembershipProgram } from "../domain/my-programs";
import { loadMembershipPrograms } from "./my-programs-data";
import { ProgramChoiceList } from "./program-choice-list";

// "Mis programas" (odd/tasks/e18-membership.md S5, S8): the programs her current membership includes, to
// start or continue. Per-request content: her memberships and enrollments.
// `programs`: already read by the caller (the Programas tab reads them once); read here when omitted.
export async function MyProgramsScreen({ programs: given }: { programs?: MembershipProgram[] } = {}) {
  await connection();
  await requireOnboarded();
  const programs = given ?? (await loadMembershipPrograms());

  if (programs.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-3 text-center">
          <h3 className="text-2xl">Aún no tienes una membresía vigente</h3>
          <p className="text-muted-foreground">Con una membresía puedes empezar los programas que incluye.</p>
          <Link href="/app/compra" className={buttonVariants({ size: "lg" })}>
            Ver membresías
          </Link>
        </CardContent>
      </Card>
    );
  }

  return <ProgramChoiceList programs={programs} />;
}
