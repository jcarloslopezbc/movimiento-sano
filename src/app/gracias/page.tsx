import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = {
  title: "Gracias por tu compra",
};

// Public success page of the guest checkout (odd/tasks/app-launch-sale.md T2, L4): she paid as a
// visitor and has no account yet, so there is nothing to read from the database here. The steps
// email she just received carries the same link.
export default function GuestPurchaseThanksPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
      <Card className="w-full max-w-sm">
        <CardContent className="flex flex-col gap-4 text-center">
          <p className="eyebrow">Compra</p>
          <h1 className="text-3xl">¡Gracias por tu compra!</h1>
          <p className="text-muted-foreground">
            Recibimos tu pago y te enviamos un correo con los pasos para entrar a la app: crea tu cuenta con el correo con el que pagaste, instala la app
            y entra con ese mismo correo.
          </p>
          <Link href="/registro" className={buttonVariants({ size: "lg" })}>
            Crear mi cuenta
          </Link>
          <p className="text-sm text-muted-foreground">¿No ves el correo? Revisa tu carpeta de promociones o spam.</p>
        </CardContent>
      </Card>
    </main>
  );
}
