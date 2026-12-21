// Messages shared by the server actions and the phone's queue (a "use server" module exports only
// async functions).
export const SESSION_ENDED = "Tu sesión terminó. Vuelve a entrar para continuar.";
// The phone refused to store a set (usually an older version of the app after a deploy).
// Storage refuses a write for good: usually her program is finished (odd/tasks/e27-strength-launch.md S7), so the
// phone drops the entry (it would never be accepted) and says why.
export const WRITE_REFUSED = "No pudimos guardar esto. Si ya terminaste este programa, solo puedes consultarlo; si no, recarga la página e inténtalo de nuevo.";
export const PHONE_STORAGE_FAILED = "No pudimos guardar en el teléfono. Actualiza la página e inténtalo de nuevo.";
