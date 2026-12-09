export type LoginState =
  | { step: "email"; email?: string; error?: string }
  | { step: "code"; email: string; error?: string; notice?: string }
  | { step: "password"; email?: string; error?: string }
  | { step: "signup"; name?: string; email?: string; error?: string };

export const INITIAL_LOGIN_STATE: LoginState = { step: "email" };
export const INITIAL_SIGN_UP_STATE: LoginState = { step: "signup" };

export const LOGIN_MESSAGES = {
  invalidEmail: "Escribe un correo válido, por ejemplo nombre@correo.com.",
  invalidName: "Escribe tu nombre (máximo 80 caracteres).",
  signUpRateLimited: "Hiciste varios intentos seguidos. Espera una hora y vuelve a intentarlo.",
  invalidCode: "El código no es válido o ya venció. Revisa el último correo o pide uno nuevo.",
  rateLimited: "Pediste varios códigos seguidos. Espera un minuto y vuelve a intentarlo.",
  unavailable: "No pudimos conectar con el servidor. Inténtalo de nuevo en unos minutos.",
  // Turnstile (odd/tasks/e16-turnstile.md S1): no token, or Cloudflare refused it.
  humanCheck: "No pudimos confirmar que eres una persona. Espera a que termine la verificación de seguridad e inténtalo de nuevo.",
  // Same text whether the code was sent, throttled or the email has no account.
  resent: "Si tu correo tiene una cuenta, te enviamos un código nuevo. Si no llega en un minuto, vuelve a pedirlo.",
  invalidLink: "El enlace no es válido o ya venció. Pide un código nuevo para entrar.",
  invalidCredentials:
    "Correo o contraseña incorrectos. Si nunca creaste una contraseña, entra con un código.",
} as const;

export type PasswordFormState = {
  status: "idle" | "updated" | "code_sent" | "error";
  message?: string;
  // Shows the verification-code field (session older than 24 h).
  needsCode?: boolean;
};

export const PASSWORD_MESSAGES = {
  updated: "Listo. Ya puedes entrar con tu correo y esta contraseña.",
  mismatch: "Las contraseñas no coinciden.",
  tooShort: "Usa al menos 8 caracteres.",
  // The limit is 72 bytes: accents and emoji count double or more.
  tooLong: "Usa una contraseña más corta: máximo 72 caracteres, o menos si usa acentos o emojis.",
  weak: "Esa contraseña es muy fácil de adivinar. Prueba con una frase más larga.",
  unavailable: "No pudimos guardar tu contraseña. Inténtalo de nuevo en unos minutos.",
  sessionExpired: "Tu sesión terminó. Vuelve a entrar para cambiar tu contraseña.",
  codeRequired:
    "Por seguridad, te enviamos un código a tu correo. Escríbelo para guardar tu contraseña.",
  codeResent: "Te enviamos un código nuevo.",
  invalidCode: "El código no es correcto o ya venció. Revisa tu correo o pide otro.",
  rateLimited: "Pediste varios códigos seguidos. Espera un minuto y vuelve a intentarlo.",
} as const;

// The step a request refused by the bot check goes back to, with what she typed
// (odd/tasks/e16-turnstile.md S1).
export function refusedState(intent: string, typed: { email: string; name: string }, error: string): LoginState {
  switch (intent) {
    case "sign-up":
      return { step: "signup", name: typed.name, email: typed.email, error };
    case "resend":
      return { step: "code", email: typed.email, error };
    case "password-sign-in":
      return { step: "password", email: typed.email, error };
    default:
      return { step: "email", email: typed.email, error };
  }
}
