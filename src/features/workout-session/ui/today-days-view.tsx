"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { startTransition, useState } from "react";

import { useOfflineSync } from "./offline-sync";

import type { TodayPage } from "./today-data";
import { dayInWeek, shownDay } from "./today-days";
import { WorkoutScreen } from "./workout-screen";

type Ready = Extract<TodayPage, { status: "ready" }>;

// Today's week on the phone (odd/tasks/e22-instant-day-switch.md S3): tapping another day of the week
// shows it at once and puts it in the URL (back and a direct link open the same day). Links the week
// does not have (the other version) go to the server as before. Each day starts with its own state.
// Once she saved something since the week loaded, a switch also asks the server for the week again in
// the background, so a day she returns to shows what she logged there.
export function TodayDays({ week, renderedDayId }: { week: Ready[]; renderedDayId: string }) {
  const search = useSearchParams();
  const router = useRouter();
  const saves = Object.keys(useOfflineSync().statuses).length;
  const [loaded, setLoaded] = useState({ week, saves });
  if (loaded.week !== week) setLoaded({ week, saves });
  const rendered = week.find((day) => day.day.id === renderedDayId) ?? week[0]!;
  const today = shownDay(week, rendered, { dia: search.get("dia"), modo: search.get("modo") });

  function onClickCapture(event: React.MouseEvent) {
    const link = (event.target as Element).closest("a");
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin || url.pathname !== "/app") return;
    if (!dayInWeek(week, { dia: url.searchParams.get("dia"), modo: url.searchParams.get("modo") })) return;
    event.preventDefault();
    window.history.pushState(null, "", `${url.pathname}${url.search}`);
    if (saves !== loaded.saves) startTransition(() => router.refresh());
  }

  return (
    <div onClickCapture={onClickCapture}>
      <WorkoutScreen key={`${today.environment}:${today.day.id}`} today={today} />
    </div>
  );
}
