import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

// Static metadata reaches every visitor, students included (before the redirect), so the
// title names the area, not the staff panel.
export const metadata: Metadata = {
  title: "Equipo",
};

// Coach panel home (E2: content CMS). Everything inside the panel renders
// only after requireStaff(): students are redirected to /app and receive none of it.
async function StaffPanel() {
  // Per-request content: the role is read from the database on every visit.
  await connection();
  const { email, role } = await requireStaff();
  return (
    <Card className="w-full max-w-sm">
      <CardContent className="flex flex-col gap-4 text-center">
        <p className="eyebrow">Equipo</p>
        <h1 className="text-3xl">Panel de coach</h1>
        <p className="text-muted-foreground">
          Entraste como <strong className="text-foreground">{email}</strong> ({role}).
        </p>
        <Link href="/admin/programas" className={buttonVariants({ size: "lg" })}>
          Programas
        </Link>
        <Link href="/admin/ejercicios" className={buttonVariants({ size: "lg" })}>
          Ejercicios
        </Link>
        <Link href="/admin/biblioteca" className={buttonVariants({ size: "lg" })}>
          Biblioteca
        </Link>
        <Link href="/admin/pagos" className={buttonVariants({ size: "lg" })}>
          Pagos
        </Link>
        <Link href="/admin/inscripciones" className={buttonVariants({ size: "lg" })}>
          Inscripciones
        </Link>
        <Link href="/app" className={buttonVariants({ variant: "secondary", size: "lg" })}>
          Ir a la app
        </Link>
      </CardContent>
    </Card>
  );
}

export default function AdminHome() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
      <Suspense>
        <StaffPanel />
      </Suspense>
    </main>
  );
}
