import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PurchaseHeader } from "@/features/enrollment/ui/purchase-header";
import { Storefront } from "@/features/enrollment/ui/storefront";

export const metadata: Metadata = {
  title: "Comprar un programa",
};

export default function PurchasePage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-8">
      <PurchaseHeader title="Elige tu programa" />
      <Suspense>
        <Storefront />
      </Suspense>
      <Link href="/app" className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-secondary-foreground underline-offset-4 hover:underline">
        Volver a tu Guía Anual
      </Link>
    </main>
  );
}
