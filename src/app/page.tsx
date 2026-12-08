import Image from "next/image";
import Link from "next/link";

import { buttonVariants } from "@/shared/ui/primitives/button";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 px-4 py-12 text-center">
      <Image
        src="/brand/logo.png"
        alt="Movimiento Sano by Laura Vizcaya"
        width={640}
        height={343}
        priority
        className="h-auto w-64"
      />
      <div className="flex max-w-md flex-col items-center gap-3">
        <p className="eyebrow">Guía Anual de Entrenamiento</p>
        <h1 className="text-4xl">Entrena con fuerza y sin miedo</h1>
        <p className="text-lg text-muted-foreground">
          Fuerza, movimiento consciente y prevención de lesiones, guiada por
          Laura Vizcaya.
        </p>
      </div>
      <div className="rainbow-bar h-1 w-24" aria-hidden />
      <div className="flex w-full max-w-xs flex-col gap-3">
        <Link href="/login" className={buttonVariants({ size: "lg" })}>
          Iniciar sesión
        </Link>
        <Link href="/registro" className={buttonVariants({ variant: "secondary", size: "lg" })}>
          Crear cuenta
        </Link>
      </div>
    </main>
  );
}
