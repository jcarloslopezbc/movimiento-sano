import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = {
  title: "Pago cancelado",
};

// Stripe sends her back here when she leaves Checkout without paying.
export default function PurchaseCanceledPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
      <Card className="w-full max-w-sm">
        <CardContent className="flex flex-col gap-4 text-center">
          <p className="eyebrow">Compra</p>
          <h1 className="text-3xl">Pago cancelado</h1>
          <p className="text-muted-foreground">No se hizo ningún cargo. Puedes volver a las ofertas cuando quieras.</p>
          <Link href="/app/compra" className={buttonVariants({ size: "lg" })}>
            Volver a las ofertas
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
