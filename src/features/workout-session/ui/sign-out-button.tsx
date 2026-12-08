"use client";

import { useState } from "react";

import { Button } from "@/shared/ui/primitives/button";

import { wipeOfflineData } from "./offline-sync";

// Sign-out on a shared phone (odd/tasks/e5-workout-session.md S5): the workout queue on this
// phone is sent if it can be and then wiped before the session ends. Signing out needs the
// network: offline the sign-out itself would fail, so nothing is wiped and her queued sets wait.
export function SignOutButton({ userId, signOut }: { userId: string; signOut: () => Promise<void> }) {
  const [message, setMessage] = useState<string | null>(null);
  return (
    <form
      action={async () => {
        if (!navigator.onLine) {
          setMessage("Necesitas conexión para cerrar sesión. Tus series guardadas en el teléfono se enviarán primero.");
          return;
        }
        setMessage(null);
        await wipeOfflineData(userId);
        await signOut();
      }}
      className="flex flex-col gap-2"
    >
      <Button type="submit" variant="secondary" size="lg" className="w-full">
        Cerrar sesión en todos los dispositivos
      </Button>
      {message ? (
        <p role="alert" className="text-center text-sm text-destructive">
          {message}
        </p>
      ) : null}
    </form>
  );
}
