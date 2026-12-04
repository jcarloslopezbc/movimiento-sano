import { ShieldCheckIcon } from "lucide-react";

import { Badge } from "@/shared/ui/primitives/badge";

// Header of the purchase screens (Stitch "Compra y Periodos"): where she is, a secure-payment
// note, the title and the brand's rainbow line.
export function PurchaseHeader({ title }: { title: string }) {
  return (
    <header className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-muted-foreground">Movimiento Sano · Inscripción</p>
        <Badge variant="muted">
          <ShieldCheckIcon aria-hidden="true" />
          Pago seguro
        </Badge>
      </div>
      <h1 className="text-[1.75rem] text-balance">{title}</h1>
      <div aria-hidden="true" className="rainbow-bar h-1.5 w-full" />
    </header>
  );
}
