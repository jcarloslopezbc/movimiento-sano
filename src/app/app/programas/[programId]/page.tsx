import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { presentMyProgram } from "@/features/enrollment/domain/my-purchases";
import { buildPreviewSyllabus } from "@/features/enrollment/domain/syllabus";
import { createSupabaseEnrollmentRepository } from "@/features/enrollment/infrastructure/supabase-enrollment-repository";
import { readMyProgramFacts } from "@/features/enrollment/infrastructure/supabase-my-purchases-repository";
import { readEnrolledSyllabus } from "@/features/enrollment/infrastructure/supabase-syllabus-repository";
import { Syllabus } from "@/features/enrollment/ui/program-syllabus";
import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { buttonVariants } from "@/shared/ui/primitives/button";

export const metadata: Metadata = {
  title: "Tu programa",
};

// The full syllabus of one program (odd/tasks/program-syllabus.md S4): her status and actions when
// she bought it, the storefront preview with the buy call when she did not. Per-request reads sit
// inside Suspense so the page shell prerenders.
export default function ProgramPage(props: PageProps<"/app/programas/[programId]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-10">
      <Suspense>
        <ProgramDetails params={props.params} />
      </Suspense>
    </main>
  );
}

async function ProgramDetails({ params }: { params: PageProps<"/app/programas/[programId]">["params"] }) {
  const { programId: id } = await params;
  await connection();
  await requireOnboarded();
  const supabase = await createServerSupabase();
  // /app requires a session (src/proxy.ts), so the claims carry her id.
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub ?? "";
  // The storefront read knows the program when it is published (and on sale, or hers): anything
  // else — unknown id, unpublished — is not found (S4).
  const storefront = await createSupabaseEnrollmentRepository(supabase).readStorefront(userId);
  const program = storefront.programs.find((candidate) => candidate.id === id);
  if (!program) notFound();

  // Her facts for this program when she bought it; the read covers every enrollment at once, and
  // answers nothing for one she has not bought.
  const facts = (await readMyProgramFacts(supabase, userId, [program])).find((candidate) => candidate.programId === id);
  const view = facts ? presentMyProgram(facts) : null;
  // Enrolled: the outline with her states; not bought or still waiting: the storefront preview
  // (S6), which the repository here reads no further for.
  const syllabus = (await readEnrolledSyllabus(supabase, program, facts?.position ?? null)) ?? buildPreviewSyllabus(program.preview);
  const heading = program.title ?? "Tu programa";

  return (
    <>
      <header className="flex flex-col gap-1">
        <p className="eyebrow">Tu entrenamiento</p>
        <h1 className="text-3xl">{heading}</h1>
        {view ? <p className="text-sm text-muted-foreground">{view.status}</p> : null}
      </header>

      {view?.canContinue || view?.buyNext ? (
        <div className="flex flex-col gap-2">
          {view.canContinue ? (
            <Link href="/app" className={buttonVariants({ size: "lg" })}>
              Continuar<span className="sr-only"> {heading}</span>
            </Link>
          ) : null}
          {view.buyNext ? (
            <Link href="/app/compra" className={buttonVariants({ size: "lg", variant: "secondary" })}>
              Comprar el siguiente bloque<span className="sr-only"> de {heading}</span>
            </Link>
          ) : null}
        </div>
      ) : null}

      {/* She has not bought it: the locked outline and the call to buy it when it is on sale (S4). */}
      {!view && program.offers.length > 0 ? (
        <Link href="/app/compra" className={buttonVariants({ size: "lg" })}>
          Comprar<span className="sr-only"> {heading}</span>
        </Link>
      ) : null}
      {!view && program.offers.length === 0 ? <p className="text-sm text-muted-foreground">Este programa no está a la venta por ahora.</p> : null}
      {!view && program.description ? <p className="whitespace-pre-line text-sm text-muted-foreground">{program.description}</p> : null}

      {/* A pre-sale still waiting has no outline and no preview yet: only her status speaks (S6). */}
      {syllabus.blocks.length > 0 ? (
        <section aria-label="Temario del programa" className="flex flex-col gap-3">
          <h2 className="text-2xl">Programa completo</h2>
          <Syllabus syllabus={syllabus} openAll heading={heading} />
        </section>
      ) : null}

      <Link href="/app/programas" className={buttonVariants({ variant: "ghost" })}>
        Volver a Programas
      </Link>
    </>
  );
}
