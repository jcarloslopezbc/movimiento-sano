import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { filterAlerts, parseAlertFilter } from "@/features/alerts/domain/alerts";
import { loadDashboard } from "@/features/coach-admin/ui/alert-data";
import { AlertInbox } from "@/features/coach-admin/ui/alert-inbox";
import { KpiCards, RecentStudents } from "@/features/coach-admin/ui/dashboard-view";
import { Card, CardContent } from "@/shared/ui/primitives/card";
import { loadUnreadCount } from "@/features/notifications/infrastructure/student-inbox";
import Link from "next/link";

// Static metadata reaches every visitor, students included (before the redirect), so the
// title names the area, not the staff panel.
export const metadata: Metadata = {
  title: "Equipo",
};

const DAY = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

// Coach dashboard (E7: KPIs, alerts inbox, recent students). Everything inside the panel renders
// only after requireStaff() inside loadDashboard(): students are redirected to /app and receive none of it.
async function Dashboard({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  // Per-request content: the role is read from the database on every visit.
  await connection();
  const filter = parseAlertFilter(await searchParams);
  const [{ email, role, today, dashboard }, unreadNotices] = await Promise.all([loadDashboard(), loadUnreadCount()]);
  const day = DAY.format(new Date(`${today}T00:00:00Z`));
  return (
    <>
      <header className="flex flex-col gap-1">
        <p className="eyebrow">{day}</p>
        <h1 className="text-3xl">Panel de coach</h1>
        <p className="text-muted-foreground">
          Entraste como <strong className="text-foreground">{email}</strong> ({role}).
        </p>
        {unreadNotices && unreadNotices > 0 ? (
          <p className="text-sm text-muted-foreground">
            Tienes {unreadNotices} {unreadNotices === 1 ? "aviso" : "avisos"} sin leer en{" "}
            <Link href="/admin/avisos" className="font-bold underline-offset-4 hover:underline">
              Avisos
            </Link>
            .
          </p>
        ) : null}
      </header>
      <KpiCards kpis={dashboard.kpis} />
      <Card id="alertas">
        <CardContent className="flex flex-col gap-4">
          <div>
            <h2 className="text-2xl">Bandeja de alertas</h2>
            <p className="text-muted-foreground">Dolor reportado en check-ins, fatiga sostenida e inactividad.</p>
          </div>
          <AlertInbox alerts={filterAlerts(dashboard.alerts, filter)} filter={filter} unresolvedTotal={dashboard.kpis.unresolved.total} />
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Alumnas recientes</h2>
          <RecentStudents students={dashboard.recent} />
        </CardContent>
      </Card>
    </>
  );
}

export default function AdminHome({ searchParams }: PageProps<"/admin">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <Suspense>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
