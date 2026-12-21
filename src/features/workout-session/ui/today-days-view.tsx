"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { startTransition, useEffect, useRef, useState } from "react";

import { useOfflineSync } from "./offline-sync";
import type { TodayPage } from "./today-data";
import { dayInWeek, shownDay } from "./today-days";
import { WorkoutScreen } from "./workout-screen";

type Ready = Extract<TodayPage, { status: "ready" }>;

// Her week, once the server streamed it (odd/tasks/e22-instant-day-switch.md S2); null until then or if
// it failed. A new week (after a refresh) replaces the previous one when it arrives.
export function useStreamedWeek(week: Promise<Ready[]>): Ready[] | null {
  const [loaded, setLoaded] = useState<Ready[] | null>(null);
  useEffect(() => {
    let current = true;
    week.then(
      (days) => current && setLoaded(days),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [week]);
  return loaded;
}

// Today's week on the phone (odd/tasks/e22-instant-day-switch.md S3): the server sends the day of the
// URL first and the rest of the week after it. Once the week is here, tapping another day of it shows
// it at once and puts it in the URL (back and a direct link open the same day); before that, and for
// the other version, links go to the server as before. Each day starts with its own state. Once she
// saved something the week the phone has may not hold, a switch also asks the server for the week
// again in the background, so a day she returns to shows what she logged there.
export function TodayDays({ shown, week, welcomeLink, programsLink }: { shown: Ready; week: Promise<Ready[]>; welcomeLink?: React.ReactNode; programsLink?: React.ReactNode }) {
  const search = useSearchParams();
  const router = useRouter();
  const streamed = useStreamedWeek(week);
  // The day the server just rendered is the freshest copy of that day.
  const days = streamed ? streamed.map((day) => (day.day.id === shown.day.id ? shown : day)) : [shown];
  const today = shownDay(days, shown, { dia: search.get("dia"), modo: search.get("modo") });

  // Saves seen (any change of a set's or finish's status) and how many the last asked week can hold.
  const { statuses } = useOfflineSync();
  const seen = useRef(statuses);
  const changes = useRef(0);
  const asked = useRef(0);
  const fresh = useRef(0);
  useEffect(() => {
    for (const [id, status] of Object.entries(statuses)) if (seen.current[id] !== status) changes.current += 1;
    seen.current = statuses;
  }, [statuses]);
  // A new render of the page: its week holds the saves made before it was asked for.
  useEffect(() => {
    fresh.current = asked.current;
  }, [week]);

  function onClickCapture(event: React.MouseEvent) {
    const link = (event.target as Element).closest("a");
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin || url.pathname !== "/app") return;
    if (!streamed || !dayInWeek(days, { dia: url.searchParams.get("dia"), modo: url.searchParams.get("modo") })) return;
    event.preventDefault();
    window.history.pushState(null, "", `${url.pathname}${url.search}`);
    if (changes.current > fresh.current) {
      asked.current = changes.current;
      startTransition(() => router.refresh());
    }
  }

  return (
    // `data-week`: whether the phone has the whole week (days switch in place) or only this day.
    <div onClickCapture={onClickCapture} data-week={streamed ? "loaded" : "loading"}>
      <WorkoutScreen key={`${today.environment}:${today.day.id}`} today={today} welcomeLink={welcomeLink} programsLink={programsLink} />
    </div>
  );
}
