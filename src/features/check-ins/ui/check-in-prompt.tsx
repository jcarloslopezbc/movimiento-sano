import { ClipboardCheckIcon } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";

import { buttonVariants } from "@/shared/ui/primitives/button";

import { loadCheckIn } from "./check-in-data";

// The Today screen's check-in prompt (odd/tasks/e7-check-ins.md S3): shown when she completed the
// week or the week ended without a check-in, and nowhere else. If its data cannot be read it hides
// itself, so the rest of Today still renders.
async function loadPrompt() {
  try {
    return await loadCheckIn();
  } catch (error) {
    unstable_rethrow(error);
    console.error("Check-in prompt unavailable", error);
    return null;
  }
}

export async function CheckInPrompt() {
  await connection();
  const page = await loadPrompt();
  if (!page) return null;
  if (page.status !== "ready" || !page.prompt) return null;
  const monthly = page.scopes.includes("month");
  return (
    <section aria-label="Check-in semanal" className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-card ring-1 ring-border">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
          <ClipboardCheckIcon aria-hidden="true" className="size-5" />
        </span>
        <div>
          <h2 className="text-lg">{monthly ? "Cierra tu mes" : "Cierra tu semana"}</h2>
          <p className="text-sm text-muted-foreground">Cuéntale a tu coach cómo te fue: fatiga, progreso y dolor. Toma menos de un minuto.</p>
        </div>
      </div>
      <Link href="/app/check-in" className={buttonVariants({ size: "lg", className: "w-full" })}>
        Hacer mi check-in
      </Link>
    </section>
  );
}
