import type { Metadata } from "next";
import { Suspense } from "react";

import { AccountScreen } from "@/features/account/ui/account-screen";

export const metadata: Metadata = {
  title: "Cuenta y Seguridad",
};

export default function AccountPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-1">
        <p className="eyebrow">Tu espacio personal</p>
        <h1 className="text-3xl">Cuenta y Seguridad</h1>
      </header>
      <Suspense>
        <AccountScreen />
      </Suspense>
    </main>
  );
}
