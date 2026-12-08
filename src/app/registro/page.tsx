import type { Metadata } from "next";

import { LoginForm } from "@/features/auth/ui/login-form";
import { LoginScreen } from "@/features/auth/ui/login-screen";

export const metadata: Metadata = {
  title: "Crear cuenta",
};

// Self sign-up (odd/tasks/e12-sign-up.md S1): name and email, then the same emailed code as the
// login. A signed-in visitor is sent to the app by the proxy.
export default function SignUpPage() {
  return (
    <LoginScreen
      title="Crea tu cuenta"
      description="Escribe tu nombre y tu correo. Te enviaremos un código para entrar, sin contraseña, y después eliges tu programa."
    >
      <LoginForm next="/app" signUp />
    </LoginScreen>
  );
}
