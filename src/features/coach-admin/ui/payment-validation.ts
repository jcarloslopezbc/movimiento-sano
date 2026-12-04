import type { FormState } from "./form-state";

// Pure rules of the payments screens: the transfer details form and what staff are told after
// confirming or rejecting a transfer. The database enforces the same rules (CLABE of 18 digits,
// enabling needs all three fields); this gives the coach a message per field first.

export type TransferSettingsInput = { transferEnabled: string; clabe: string; bank: string; recipient: string };
export type TransferSettings = { transferEnabled: boolean; clabe: string | null; bank: string | null; recipient: string | null };

export type TransferSettingsResult =
  | { ok: true; value: TransferSettings }
  | { ok: false; errors: Record<string, string> };

const MAX_TEXT = 120;

export function parseTransferSettings(input: TransferSettingsInput): TransferSettingsResult {
  const transferEnabled = input.transferEnabled === "on";
  const clabe = input.clabe.replace(/[\s-]/g, "");
  const bank = input.bank.trim();
  const recipient = input.recipient.trim();
  const errors: Record<string, string> = {};

  if (clabe !== "" && !/^[0-9]{18}$/.test(clabe)) errors.clabe = "La CLABE tiene 18 dígitos.";
  if (bank.length > MAX_TEXT) errors.bank = `Usa máximo ${MAX_TEXT} caracteres.`;
  if (recipient.length > MAX_TEXT) errors.recipient = `Usa máximo ${MAX_TEXT} caracteres.`;

  if (transferEnabled) {
    if (clabe === "") errors.clabe = "Escríbela para activar las transferencias.";
    if (bank === "") errors.bank = "Escríbelo para activar las transferencias.";
    if (recipient === "") errors.recipient = "Escríbelo para activar las transferencias.";
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { transferEnabled, clabe: clabe || null, bank: bank || null, recipient: recipient || null },
  };
}

type TransferAction = "confirm" | "reject";

// `confirm_transfer` and `reject_transfer` return the payment: one that is not pending comes back
// unchanged, so the returned status says what really happened.
export function transferResultMessage(action: TransferAction, payment: { status: string } | null, errorCode?: string): FormState {
  if (!payment) {
    if (errorCode === "42501") return { status: "error", message: "Solo el equipo puede revisar transferencias." };
    if (errorCode === "P0002") return { status: "error", message: "Ya no existe ese pago de transferencia. Recarga la página." };
    return { status: "error", message: "No pudimos guardar. Intenta de nuevo en un momento." };
  }
  if (action === "confirm") {
    switch (payment.status) {
      case "paid":
        return { status: "saved", message: "Transferencia confirmada: ya tiene acceso." };
      case "unfulfilled":
        return { status: "error", message: "Ya no quedaban bloques por comprar: reembolsa este pago." };
      case "failed":
        return { status: "error", message: "Esa transferencia ya estaba rechazada." };
    }
  } else {
    switch (payment.status) {
      case "failed":
        return { status: "saved", message: "Transferencia rechazada." };
      case "paid":
        return { status: "error", message: "Esa transferencia ya estaba confirmada: no se puede rechazar." };
      case "unfulfilled":
        return { status: "error", message: "Esa transferencia ya estaba marcada por reembolsar." };
    }
  }
  return { status: "error", message: "Esa transferencia sigue pendiente. Recarga la página e intenta de nuevo." };
}
