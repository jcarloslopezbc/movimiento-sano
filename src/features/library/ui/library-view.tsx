import Link from "next/link";

import { buttonVariants } from "@/shared/ui/primitives/button";
import { formatLongDate } from "@/shared/domain/long-date";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { LibraryBrowser } from "./library-browser";
import type { LibraryPage } from "./library-data";

// The student library, laid out after the Stitch design "Biblioteca Terapéutica": title, search,
// category tabs, quick filter chips and one card per video or exercise.
export function LibraryView({ library }: { library: LibraryPage }) {
  if (library.status === "no_enrollment") {
    return (
      <Card>
        <CardContent className="flex flex-col gap-3 text-center">
          <h1 className="text-3xl">Biblioteca Terapéutica</h1>
          <p className="font-display text-lg font-bold">La biblioteca es parte de tu programa</p>
          <p className="text-muted-foreground">Cuando tengas un programa activo, aquí encontrarás videos de movilidad, hipopresivos y más.</p>
          <Link href="/app/compra" className={buttonVariants({ size: "lg" })}>
            Comprar un programa
          </Link>
        </CardContent>
      </Card>
    );
  }
  if (library.status === "not_started") {
    return (
      <Card>
        <CardContent className="flex flex-col gap-3 text-center">
          <h1 className="text-3xl">Biblioteca Terapéutica</h1>
          <p className="font-display text-lg font-bold">{library.programTitle}</p>
          <p className="text-muted-foreground">
            Tu programa empieza el {formatLongDate(library.startsOn)}. Ese día encontrarás aquí videos de movilidad, hipopresivos y más.
          </p>
        </CardContent>
      </Card>
    );
  }
  return (
    <>
      <header className="flex flex-col gap-1">
        <p className="text-sm font-medium text-muted-foreground">Videos de fisioterapia y movilidad</p>
        <h1 className="text-3xl">Biblioteca Terapéutica</h1>
      </header>
      {library.sections.length === 0 ? (
        <Card>
          <CardContent className="text-center text-muted-foreground">Tu coach aún no publica videos en la biblioteca.</CardContent>
        </Card>
      ) : (
        <LibraryBrowser sections={library.sections} />
      )}
    </>
  );
}
