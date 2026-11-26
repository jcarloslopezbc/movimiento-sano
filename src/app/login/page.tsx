import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";

import { safeNextPath } from "@/features/auth/domain/credentials";
import { LoginForm } from "@/features/auth/ui/login-form";
import { LOGIN_MESSAGES } from "@/features/auth/ui/login-state";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = {
  title: "Iniciar sesión",
};

async function LoginFormWithParams({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : null);
  const initialError = params.error === "enlace" ? LOGIN_MESSAGES.invalidLink : undefined;
  return <LoginForm next={next} initialError={initialError} />;
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
      <Image
        src="/brand/logo.png"
        alt="Movimiento Sano by Laura Vizcaya"
        width={640}
        height={343}
        priority
        className="h-auto w-44"
      />
      <Card className="w-full max-w-sm">
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-col gap-2 text-center">
            <p className="eyebrow">Tu Guía Anual</p>
            <h1 className="text-3xl">Inicia sesión</h1>
            <p className="text-muted-foreground">
              Usa el correo con el que compraste tu Guía Anual. Te enviaremos un enlace y un
              código para entrar, sin contraseña.
            </p>
          </div>
          <Suspense>
            <LoginFormWithParams {...props} />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
