import { ChevronRightIcon, ShieldCheckIcon } from "lucide-react";
import Link from "next/link";

import { Card, CardContent } from "@/shared/ui/primitives/card";

export function PrivacyCard() {
  return (
    <Card>
      <CardContent className="flex flex-col gap-2">
        <h2 className="flex items-center gap-2 text-xl">
          <ShieldCheckIcon aria-hidden="true" className="size-5" />
          Privacidad y datos (LFPDPPP)
        </h2>
        <Link
          href="/aviso-de-privacidad"
          className="flex min-h-11 items-center justify-between gap-2 rounded-lg font-display font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Aviso de Privacidad y Salud
          <ChevronRightIcon aria-hidden="true" className="size-5" />
        </Link>
      </CardContent>
    </Card>
  );
}
