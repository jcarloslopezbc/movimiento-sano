import { ChevronDownIcon, LockIcon } from "lucide-react";

import { PasswordForm } from "@/features/auth/ui/password-form";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export function SecurityCard() {
  return (
    <Card>
      <CardContent className="flex flex-col gap-2">
        <h2 className="flex items-center gap-2 text-xl">
          <LockIcon aria-hidden="true" className="size-5" />
          Seguridad y contraseña
        </h2>
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg font-display font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
            Crear o cambiar contraseña
            <ChevronDownIcon aria-hidden="true" className="size-5 transition-transform group-open:rotate-180" />
          </summary>
          <div className="flex flex-col gap-4 pt-2">
            <p className="text-sm text-muted-foreground">
              Si iniciaste sesión hace más de 24 horas, te pediremos un código de verificación de 6 dígitos en tu
              correo antes de guardar.
            </p>
            <p className="text-sm text-muted-foreground">
              La contraseña es opcional: siempre puedes entrar con un código por correo.
            </p>
            <PasswordForm />
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
