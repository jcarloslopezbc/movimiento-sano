// Catalogue of every notice the app can send (odd/tasks/push-notifications.md S1, S2): one place
// for the audience, the priority, the wording and the deep link of each kind. Pure data, no I/O.

export const TITLE_MAX = 60;
export const BODY_MAX = 160;

export type NoticeAudience = "student" | "staff";
export type NoticePriority = "normal" | "urgent";

export type Notice = {
  title: string;
  body: string;
  url: string;
};

export type NoticeData = {
  "staff.sale": { program: string; amount: string; email: string };
  "staff.enrollment": { student: string; program: string };
  "staff.transfer_pending": { reference: string; amount: string; email: string };
  "staff.transfer_reminder": { reference: string; amount: string; email: string; days: number };
  "staff.review_submitted": { student: string; exercise: string };
  "staff.review_due": { student: string; exercise: string };
  "staff.pain_reported": { student: string; zones: string };
  "staff.test": Record<string, never>;
  "student.test": Record<string, never>;
  "student.enrollment_granted": { program: string };
  "student.payment_confirmed": { program: string };
  "student.payment_rejected": { reference: string };
  "student.membership_payment_failed": { plan: string };
  "student.program_start": { program: string; when: "today" | "tomorrow" };
  "student.welcome_new": { program: string };
  "student.membership_expiring": { plan: string; date: string };
  "student.membership_ended": { plan: string };
  "student.transfer_pending": { reference: string; amount: string };
  "student.week_done": { week: number; next: boolean; checkinDone: boolean };
  "student.block_finished": { program: string };
  "student.week_published": { week: number };
  "student.review_upload_reminder": { exercise: string | null };
  "student.review_answered": { exercise: string | null };
  // Dashboard informational message (T9a: S3): the staff composer writes the text and the link.
  "student.message": { title: string; body: string; url: string };
};

export type NoticeKind = keyof NoticeData;

type NoticeSpec<K extends NoticeKind> = {
  audience: NoticeAudience;
  priority: NoticePriority;
  build(data: NoticeData[K]): Notice;
};

const trim = (value: string) => value.replace(/\s+/g, " ").trim();

// Keeps a notice inside what a phone shows without cutting a word in half.
export function fit(value: string, max: number): string {
  const text = trim(value);
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  const base = lastSpace > max * 0.5 ? cut.slice(0, lastSpace) : cut;
  return `${base.trimEnd()}…`;
}

// Payment references are `MS-XXXXXXXX` (request_transfer): keep the path safe whatever arrives.
const transferPath = (reference: string) => `/app/compra/transferencia/${encodeURIComponent(trim(reference))}`;

const student = (notice: Notice): Notice => {
  if (!/^\/app(\/|$)/.test(notice.url)) throw new Error(`student notice must stay inside /app: ${notice.url}`);
  return notice;
};

const staff = (notice: Notice): Notice => {
  if (!/^\/admin(\/|$)/.test(notice.url)) throw new Error(`staff notice must stay inside /admin: ${notice.url}`);
  return notice;
};

export const NOTICES: { [K in NoticeKind]: NoticeSpec<K> } = {
  "staff.sale": {
    audience: "staff",
    priority: "urgent",
    build: ({ program, amount, email }) =>
      staff({
        title: "Nueva venta",
        body: fit(`${program} · ${amount} · ${email}`, BODY_MAX),
        url: "/admin/pagos",
      }),
  },
  "staff.enrollment": {
    audience: "staff",
    priority: "urgent",
    build: ({ student: name, program }) =>
      staff({
        title: "Nueva inscripción",
        body: fit(`${name} · ${program}`, BODY_MAX),
        url: "/admin/inscripciones",
      }),
  },
  "staff.transfer_pending": {
    audience: "staff",
    priority: "urgent",
    build: ({ reference, amount, email }) =>
      staff({
        title: "Transferencia por validar",
        body: fit(`${reference} · ${amount} · ${email}`, BODY_MAX),
        url: "/admin/pagos",
      }),
  },
  "staff.transfer_reminder": {
    audience: "staff",
    priority: "normal",
    build: ({ reference, amount, email, days }) =>
      staff({
        title: "Transferencia sin validar",
        body: fit(`${reference} · ${amount} · ${email} · ${days} días`, BODY_MAX),
        url: "/admin/pagos",
      }),
  },
  "staff.review_submitted": {
    audience: "staff",
    priority: "urgent",
    build: ({ student: name, exercise }) =>
      staff({
        title: "Revisión técnica por responder",
        body: fit(`${name} · ${exercise}`, BODY_MAX),
        url: "/admin/revisiones",
      }),
  },
  "staff.review_due": {
    audience: "staff",
    priority: "normal",
    build: ({ student: name, exercise }) =>
      staff({
        title: "Revisión técnica vence mañana",
        body: fit(`${name} · ${exercise}`, BODY_MAX),
        url: "/admin/revisiones",
      }),
  },
  "staff.pain_reported": {
    audience: "staff",
    priority: "urgent",
    // The body is what the phone shows on the lock screen: the reported zones are health data and
    // stay behind the panel, never in the visible text (S1).
    build: ({ student: name }) =>
      staff({
        title: "Dolor reportado",
        body: fit(`${name} · revisa la alerta en el panel.`, BODY_MAX),
        url: "/admin/alertas",
      }),
  },
  "staff.test": {
    audience: "staff",
    priority: "urgent",
    build: () =>
      staff({
        title: "Avisos activados",
        body: "Este dispositivo ya recibe avisos del panel.",
        url: "/admin/avisos",
      }),
  },
  "student.test": {
    audience: "student",
    priority: "urgent",
    build: () =>
      student({
        title: "Avisos activados",
        body: "Este teléfono ya recibe avisos de Movimiento Sano.",
        url: "/app/avisos",
      }),
  },
  "student.enrollment_granted": {
    audience: "student",
    priority: "urgent",
    build: ({ program }) =>
      student({
        title: "Ya tienes acceso",
        body: fit(`${program} ya está activo.`, BODY_MAX),
        url: "/app",
      }),
  },
  "student.payment_confirmed": {
    audience: "student",
    priority: "urgent",
    build: ({ program }) =>
      student({
        title: "Pago confirmado",
        body: fit(`${program} ya está activo.`, BODY_MAX),
        url: "/app",
      }),
  },
  "student.payment_rejected": {
    audience: "student",
    priority: "urgent",
    build: ({ reference }) =>
      student({
        title: "Tu transferencia no se pudo validar",
        body: "Revisa los datos y escríbenos por WhatsApp.",
        url: transferPath(reference),
      }),
  },
  // Stripe could not collect her membership charge (T8: S1): she has to act on her card now, so it
  // rings immediately, even inside the quiet hours — unlike the calendar and membership sweeps,
  // which are regular notices that wait for the morning and respect the daily cap.
  "student.membership_payment_failed": {
    audience: "student",
    priority: "urgent",
    build: ({ plan }) =>
      student({
        title: "No pudimos cobrar tu membresía",
        body: fit(`${plan}: actualiza tu tarjeta para no perder tu acceso.`, BODY_MAX),
        url: "/app/cuenta",
      }),
  },
  // The student calendar and membership notices (T7a: S1) wait for the morning inside the quiet
  // hours and respect the daily cap: regular pushes, never urgent.
  "student.program_start": {
    audience: "student",
    priority: "normal",
    build: ({ program, when }) =>
      student(
        when === "today"
          ? {
              title: "Tu programa empieza hoy",
              body: fit(`${program} ya está abierto. Empieza por tu día 1.`, BODY_MAX),
              url: "/app",
            }
          : {
              title: "Tu programa empieza mañana",
              body: fit(`${program} se abre mañana.`, BODY_MAX),
              url: "/app",
            },
      ),
  },
  "student.welcome_new": {
    audience: "student",
    priority: "normal",
    build: ({ program }) =>
      student({
        title: "Hay algo nuevo en la bienvenida",
        body: fit(`${program}: revisa el mensaje de Laura antes de entrenar.`, BODY_MAX),
        url: "/app/bienvenida",
      }),
  },
  "student.membership_expiring": {
    audience: "student",
    priority: "normal",
    // `date` arrives already formatted in es-MX ("15 de enero") from the cron sweep.
    build: ({ plan, date }) =>
      student({
        title: "Tu membresía vence pronto",
        body: fit(`${plan} termina el ${date}. Renueva cuando quieras.`, BODY_MAX),
        url: "/app/cuenta",
      }),
  },
  "student.membership_ended": {
    audience: "student",
    priority: "normal",
    build: ({ plan }) =>
      student({
        title: "Tu membresía terminó",
        body: fit(`${plan} ya no está activa. Renueva para seguir entrenando.`, BODY_MAX),
        url: "/app/cuenta",
      }),
  },
  "student.transfer_pending": {
    audience: "student",
    priority: "normal",
    build: ({ reference, amount }) =>
      student({
        title: "Tu transferencia sigue pendiente",
        body: fit(`Pago ${reference} por ${amount}. Te avisamos cuando lo confirmemos.`, BODY_MAX),
        url: transferPath(reference),
      }),
  },
  // Week rules (T7b: S1). One combined notice for the check-in and the step to the next week, so a
  // finished week costs at most one of her two regular pushes of the day (L10). The sweep never
  // sends the last state (nothing to advance to and the check-in answered), but the builder stays
  // total and words it as the check-in reminder.
  "student.week_done": {
    audience: "student",
    priority: "normal",
    build: ({ week, next, checkinDone }) =>
      student(
        next
          ? {
              title: `Terminaste la semana ${week}`,
              body: checkinDone ? `Avanza a la semana ${week + 1}.` : `Responde tu check-in y avanza a la semana ${week + 1}.`,
              url: "/app/siguiente-semana",
            }
          : {
              title: `Terminaste la semana ${week}`,
              body: "Responde tu check-in de la semana.",
              url: "/app/check-in",
            },
      ),
  },
  "student.block_finished": {
    audience: "student",
    priority: "normal",
    build: ({ program }) =>
      student({
        title: "Terminaste tu bloque",
        body: fit(`${program}: compra el siguiente bloque para seguir entrenando.`, BODY_MAX),
        url: "/app/compra",
      }),
  },
  // Week published (T7b2: S1): the week she is currently on in her program just became published —
  // her cue that she can train it now. Regular notice: quiet hours and the daily cap; one per week
  // and student, ever, through the dedup key `week-published:<week_id>:<user_id>`.
  "student.week_published": {
    audience: "student",
    priority: "normal",
    build: ({ week }) =>
      student({
        title: `La semana ${week} ya está publicada`,
        body: "Ya puedes entrenarla en tu programa.",
        url: "/app",
      }),
  },
  // Review rules (T7c: S1): her paid review card still waiting for the video, and Laura's answer
  // (which already went out by email — this push is the bell). Both point at /app/revisiones,
  // where the card to upload and the answer to read live. Regular notices: quiet hours and cap.
  "student.review_upload_reminder": {
    audience: "student",
    priority: "normal",
    build: ({ exercise }) =>
      student({
        title: "Falta subir tu video",
        body: fit(
          exercise
            ? `Tu revisión de ${exercise} te espera: sube el video para que Laura lo revise.`
            : "Tu revisión te espera: sube el video para que Laura lo revise.",
          BODY_MAX,
        ),
        url: "/app/revisiones",
      }),
  },
  "student.review_answered": {
    audience: "student",
    priority: "normal",
    build: ({ exercise }) =>
      student({
        title: "Tu revisión está lista",
        body: fit(exercise ? `Laura respondió tu revisión de ${exercise}.` : "Laura respondió tu revisión.", BODY_MAX),
        url: "/app/revisiones",
      }),
  },
  // Dashboard informational message (T9a: S3): the staff composer owns the wording, so the build
  // only trims and fits it to the push limits and keeps the link inside /app (the `student()`
  // gate). Regular priority: quiet hours and the 2-per-day cap apply to the push while the inbox
  // row always lands; one per student per Mexico City day is the sweep's rule, not the catalog's.
  "student.message": {
    audience: "student",
    priority: "normal",
    build: ({ title, body, url }) => student({ title, body, url }),
  },
};

export function buildNotice<K extends NoticeKind>(kind: K, data: NoticeData[K]): Notice {
  const notice = NOTICES[kind].build(data);
  return { title: fit(notice.title, TITLE_MAX), body: fit(notice.body, BODY_MAX), url: notice.url };
}

// The test-notice button picks the kind by the caller's role (push-notifications S5): the panel's
// staff gets the staff test, anyone else the student one. Same roles as profiles/domain/role.
export function testNoticeKind(role: string | null | undefined): "staff.test" | "student.test" {
  return role === "coach" || role === "admin" ? "staff.test" : "student.test";
}
