"use client";

import { Button } from "@/shared/ui/primitives/button";

import { wipeOfflineData } from "./offline-sync";

// Sign-out on a shared phone (odd/tasks/e5-workout-session.md S5): the workout queue on this
// phone is sent if it can be and then wiped before the session ends.
export function SignOutButton({ signOut }: { signOut: () => Promise<void> }) {
  return (
    <form
      action={async () => {
        await wipeOfflineData();
        await signOut();
      }}
    >
      <Button type="submit" variant="outline" size="lg" className="w-full">
        Cerrar sesión
      </Button>
    </form>
  );
}
