import type { Metadata } from "next";
import { Suspense } from "react";

import { PurchaseHeader } from "@/features/enrollment/ui/purchase-header";
import { TransferInstructions } from "@/features/enrollment/ui/transfer-instructions";

export const metadata: Metadata = {
  title: "Datos para tu transferencia",
};

async function Instructions({ params }: { params: PageProps<"/app/compra/transferencia/[reference]">["params"] }) {
  const { reference } = await params;
  return <TransferInstructions reference={reference} />;
}

export default function TransferInstructionsPage(props: PageProps<"/app/compra/transferencia/[reference]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 py-8">
      <PurchaseHeader title="Paga por transferencia" />
      <Suspense>
        <Instructions params={props.params} />
      </Suspense>
    </main>
  );
}
