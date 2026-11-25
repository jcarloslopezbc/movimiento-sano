export type LoginState =
  | { step: "email"; email?: string; error?: string }
  | { step: "code"; email: string; error?: string; notice?: string };

export const INITIAL_LOGIN_STATE: LoginState = { step: "email" };

export const LOGIN_MESSAGES = {
  invalidEmail: "Escribe un correo válido, por ejemplo nombre@correo.com.",
  invalidCode: "El código no es válido o ya venció. Revisa el último correo o pide uno nuevo.",
  rateLimited: "Pediste varios códigos seguidos. Espera un minuto y vuelve a intentarlo.",
  unavailable: "No pudimos conectar con el servidor. Inténtalo de nuevo en unos minutos.",
  // Same text whether the code was sent, throttled or the email has no account.
  resent: "Si tu correo tiene una cuenta, te enviamos un código nuevo. Si no llega en un minuto, vuelve a pedirlo.",
  invalidLink: "El enlace no es válido o ya venció. Pide un código nuevo para entrar.",
} as const;
