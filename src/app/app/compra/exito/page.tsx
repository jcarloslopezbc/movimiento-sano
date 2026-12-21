import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { readCardPayment } from "@/features/enrollment/application/read-purchase";
import { startsOnNote } from "@/features/enrollment/domain/storefront";
import { createSupabaseEnrollmentRepository } from "@/features/enrollment/infrastructure/supabase-enrollment-repository";
import { membershipsEnabled } from "@/shared/infrastructure/memberships-enabled";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = {
  title: "Gracias por tu compra",
};

async function PaymentStatus({ searchParams }: { searchParams: PageProps<"/app/compra/exito">["searchParams"] }) {
  // Per-request content: the payment is hers and appears once the webhook records it.
  await connection();
  const { session_id: sessionId, kind } = await searchParams;
  // Hidden memberships (src/shared/infrastructure/memberships-enabled.ts): no membership wording or links.
  const memberships = membershipsEnabled();
  // A subscription is recorded by its first invoice, which the page cannot look up by session: it
  // points to where the membership will show up instead of waiting for it.
  if (kind === "subscription" && !memberships) {
    return (
      <>
        <p className="text-muted-foreground">Recibimos tu pago.</p>
        <Link href="/app" className={buttonVariants({ size: "lg" })}>
          Ir al inicio
        </Link>
      </>
    );
  }
  if (kind === "subscription") {
    return (
      <>
        <p className="text-muted-foreground">Recibimos tu suscripción. Tu membresía se activa en unos segundos y aparece en tu cuenta, donde puedes desactivar la renovación automática cuando quieras.</p>
        <Link href="/app/programas" className={buttonVariants({ size: "lg" })}>
          Elegir mis programas
        </Link>
        <Link href="/app/cuenta" className={buttonVariants({ variant: "secondary", size: "lg" })}>
          Ver mi cuenta
        </Link>
      </>
    );
  }
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;

  const reading = await readCardPayment(
    { repository: createSupabaseEnrollmentRepository(supabase) },
    { userId: data.user.id, sessionId: typeof sessionId === "string" ? sessionId : undefined },
  );

  if (reading.status === "recorded" && reading.payment === "paid") {
    const membership = memberships && reading.kind === "membership";
    return (
      <>
        <p className="text-muted-foreground">
          {membership
            ? "Recibimos tu pago y tu membresía ya está activa."
            : reading.startsOn
              ? `Recibimos tu pago. ${startsOnNote(reading.startsOn)}`
              : "Recibimos tu pago y tu acceso ya está activo."}
        </p>
        <Link href={membership ? "/app/programas" : "/app/compra"} className={buttonVariants({ size: "lg" })}>
          {membership ? "Elegir mis programas" : "Ver mis bloques"}
        </Link>
      </>
    );
  }
  if (reading.status === "recorded") {
    return (
      <p className="text-muted-foreground">
        Registramos tu pago, pero no pudimos activar tu acceso. Escríbenos y lo resolvemos.
      </p>
    );
  }
  return (
    <>
      <p className="text-muted-foreground">Estamos confirmando tu pago; puede tardar un momento.</p>
      <Link
        href={typeof sessionId === "string" ? `/app/compra/exito?session_id=${encodeURIComponent(sessionId)}` : "/app/compra/exito"}
        className={buttonVariants({ variant: "secondary", size: "lg" })}
      >
        Actualizar
      </Link>
    </>
  );
}

export default function PurchaseSuccessPage(props: PageProps<"/app/compra/exito">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
      <Card className="w-full max-w-sm">
        <CardContent className="flex flex-col gap-4 text-center">
          <p className="eyebrow">Compra</p>
          <h1 className="text-3xl">Gracias por tu compra</h1>
          <Suspense>
            <PaymentStatus searchParams={props.searchParams} />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
