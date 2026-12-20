import { ExternalLinkIcon, PackageIcon } from "lucide-react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";

import { Player } from "@/features/workout-session/ui/player";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import type { WelcomeStatus } from "../domain/welcome";
import type { WelcomePage } from "./welcome-data";

// The program welcome (odd/tasks/e14-wix-parity.md S2): video, text and "Lo que necesitas".
// Product links open outside the app and are marked as sponsored.
export function WelcomeView({ welcome }: { welcome: WelcomePage }) {
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <p className="eyebrow">{welcome.programTitle}</p>
        <h1 className="text-3xl">Bienvenida</h1>
      </header>
      {welcome.video ? <Player video={welcome.video} /> : null}
      {welcome.welcomeMd ? (
        <Card>
          <CardContent className="prose-sm flex flex-col gap-3">
            <ReactMarkdown>{welcome.welcomeMd}</ReactMarkdown>
          </CardContent>
        </Card>
      ) : null}
      {welcome.equipment.length > 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
                <PackageIcon aria-hidden="true" className="size-4.5" />
              </span>
              <h2 className="text-xl">Lo que necesitas</h2>
            </div>
            <ul aria-label="Lo que necesitas" className="flex flex-col gap-2">
              {welcome.equipment.map((item) => (
                <li key={item.id} className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
                  <span className="font-semibold">{item.name}</span>
                  {item.url ? (
                    <a href={item.url} target="_blank" rel="noopener noreferrer sponsored" className="inline-flex items-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline">
                      Ver producto
                      <ExternalLinkIcon aria-hidden="true" className="size-4" />
                      <span className="sr-only">(se abre en otra pestaña)</span>
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      <Link href="/app" className={buttonVariants({ size: "lg", className: "w-full" })}>
        Ir a mi entrenamiento
      </Link>
    </div>
  );
}

// The Today screen's way in while she has not opened the welcome, or Laura changed it since
// (odd/tasks/e23-welcome-unread.md S1, S4): at the top, with a "Nuevo" or "Actualizado" badge.
export function WelcomeLink({ programTitle, status }: { programTitle: string; status: Exclude<WelcomeStatus, "seen"> }) {
  const badge = status === "new" ? "Nuevo" : "Actualizado";
  return (
    <Link href="/app/bienvenida" className="mt-4 flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-card px-4 py-3 shadow-card ring-2 ring-primary">
      <span className="flex items-center gap-2.5">
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
          <PackageIcon aria-hidden="true" className="size-4.5" />
        </span>
        <span>
          <span className="block font-display font-bold">Bienvenida y lo que necesitas</span>
          <span className="block text-xs text-muted-foreground">{programTitle}</span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-2.5 py-1 text-xs font-bold text-primary-foreground">
          <span aria-hidden="true" className="relative flex size-2">
            <span className="absolute inline-flex size-full rounded-full bg-primary-foreground opacity-75 motion-safe:animate-ping" />
            <span className="relative inline-flex size-2 rounded-full bg-primary-foreground" />
          </span>
          {badge}
        </span>
        <span aria-hidden="true">›</span>
      </span>
    </Link>
  );
}

// Once she opened it: a discreet link next to the program name in Today's header (S2).
export function WelcomeHeaderLink() {
  return (
    <>
      <Link href="/app/bienvenida" className="font-semibold text-secondary-foreground underline-offset-4 hover:underline">
        Bienvenida
      </Link>{" "}
      ·{" "}
    </>
  );
}
