import { ChevronRightIcon, LayersIcon } from "lucide-react";
import Link from "next/link";

import { Card, CardContent } from "@/shared/ui/primitives/card";

// Where a member starts or continues the programs of her membership.
export function ProgramsCard() {
  return (
    <Card>
      <CardContent className="flex flex-col gap-2">
        <h2 className="flex items-center gap-2 text-xl">
          <LayersIcon aria-hidden="true" className="size-5" />
          Mis programas
        </h2>
        <Link
          href="/app/programas"
          className="flex min-h-11 items-center justify-between gap-2 rounded-lg font-display font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Empezar o continuar un programa
          <ChevronRightIcon aria-hidden="true" className="size-5" />
        </Link>
      </CardContent>
    </Card>
  );
}
