import type { Metadata } from "next";
import Link from "next/link";

import { PasswordForm } from "@/features/auth/ui/password-form";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = {
  title: "Mi cuenta",
};

export default function AccountPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
      <Card className="w-full max-w-sm">
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 text-center">
            <p className="eyebrow">Mi cuenta</p>
            <h1 className="text-3xl">Tu contraseña</h1>
            <p className="text-muted-foreground">
              Es opcional: siempre puedes entrar con un código por correo. Si prefieres una
              contraseña, créala o cámbiala aquí.
            </p>
          </div>
          <PasswordForm />
          <Link href="/app" className="text-center text-sm font-semibold text-brand-dark underline-offset-4 hover:underline">
            Volver a tu Guía Anual
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
