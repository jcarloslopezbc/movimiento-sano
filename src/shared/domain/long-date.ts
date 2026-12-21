// A calendar day (YYYY-MM-DD, Mexico City) as the app writes it: "viernes 15 de enero de 2027".
// The day is formatted in UTC so the time zone of the server never moves it.

const WEEKDAY = new Intl.DateTimeFormat("es-MX", { weekday: "long", timeZone: "UTC" });
const REST = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function formatLongDate(isoDay: string): string {
  const date = new Date(`${isoDay}T00:00:00Z`);
  return `${WEEKDAY.format(date)} ${REST.format(date)}`;
}
