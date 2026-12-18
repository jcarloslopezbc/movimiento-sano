import "server-only";

import { loadCheckInReminder } from "./next-week-data";

// Under the "week completed" card on Today: the next step includes this week's check-in, while it is
// still unanswered. If it cannot be read, Today shows the card without it instead of failing.
export async function CheckInReminder() {
  const reminder = await loadCheckInReminder().catch((error: unknown) => {
    console.error("Could not read her check-in for Today", error);
    return null;
  });
  if (!reminder?.pending) return null;
  return (
    <p className="text-sm font-semibold">
      En el siguiente paso haces {reminder.monthly ? "tu cierre del mes" : "tu check-in"}: cuéntale a tu coach cómo te fue.
    </p>
  );
}
