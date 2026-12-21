import Image from "next/image";
import { connection } from "next/server";
import { Suspense } from "react";

import { membershipsEnabled } from "@/shared/infrastructure/memberships-enabled";
import { Card, CardContent } from "@/shared/ui/primitives/card";

// The sign-in screen laid out after the Stitch design "Inicio de Sesión": the brand logo, one white
// card with the heading and the form, and the brand's rainbow line at the foot. Sign-up reuses it.
const SIGN_IN = {
  title: "Inicia sesión",
  description: "Usa el correo con el que compraste tu programa. Te enviaremos un enlace y un código para entrar, sin contraseña.",
};

// The default wording mentions memberships only while they are on. Read per request, so the static
// shell of the page never bakes the build-time value in; the fallback is the neutral wording.
async function SignInDescription() {
  await connection();
  return membershipsEnabled() ? "Usa el correo con el que compraste tu programa o membresía. Te enviaremos un enlace y un código para entrar, sin contraseña." : SIGN_IN.description;
}

export function LoginScreen({
  children,
  title = SIGN_IN.title,
  description,
}: {
  children: React.ReactNode;
  title?: string;
  description?: string;
}) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-8">
      <Image src="/brand/logo.png" alt="Movimiento Sano by Laura Vizcaya" width={640} height={343} priority className="mx-auto h-auto w-40" />
      <Card>
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            <p className="eyebrow">Tu entrenamiento</p>
            <h1 className="text-[1.75rem]">{title}</h1>
            <p className="text-sm text-pretty text-muted-foreground">
              {description ?? (
                <Suspense fallback={SIGN_IN.description}>
                  <SignInDescription />
                </Suspense>
              )}
            </p>
          </div>
          {children}
        </CardContent>
      </Card>
      <div aria-hidden="true" className="rainbow-bar mx-auto h-1 w-24" />
    </main>
  );
}
