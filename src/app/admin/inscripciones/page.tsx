import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { loadEnrollmentsPage } from "@/features/coach-admin/ui/enrollment-data";
import { EnrollmentList, ManualGrantForm } from "@/features/coach-admin/ui/enrollment-forms";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Equipo" };

// Enrollments and manual grants (odd/tasks/e3-payments.md S5). Rendered only after the staff check
// inside loadEnrollmentsPage().
async function Enrollments() {
  await connection();
  const { enrollments, programs } = await loadEnrollmentsPage();
  return (
    <>
      <h1 className="text-3xl">Inscripciones</h1>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Nueva inscripción manual</h2>
          <ManualGrantForm programs={programs} />
        </CardContent>
      </Card>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl">Inscripciones recientes</h2>
        <EnrollmentList enrollments={enrollments} />
      </section>
    </>
  );
}

export default function EnrollmentsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Link href="/admin" className="text-sm underline-offset-4 hover:underline">
        ← Panel
      </Link>
      <Suspense>
        <Enrollments />
      </Suspense>
    </main>
  );
}
