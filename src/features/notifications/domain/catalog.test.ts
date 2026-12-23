import { describe, expect, it } from "vitest";

import { BODY_MAX, NOTICES, TITLE_MAX, buildNotice, fit, testNoticeKind, type NoticeData, type NoticeKind } from "./catalog";

const samples: { [K in NoticeKind]: NoticeData[K] } = {
  "staff.sale": { program: "Sistema de Fuerza Progresiva", amount: "$1,200", email: "ana@example.com" },
  "staff.enrollment": { student: "Ana López", program: "Sistema de Fuerza Progresiva" },
  "staff.transfer_pending": { reference: "MS-AB12CD34", amount: "$1,200", email: "ana@example.com" },
  "staff.transfer_reminder": { reference: "MS-AB12CD34", amount: "$1,200", email: "ana@example.com", days: 3 },
  "staff.review_submitted": { student: "Ana López", exercise: "Sentadilla búlgara" },
  "staff.review_due": { student: "Ana López", exercise: "Sentadilla búlgara" },
  "staff.pain_reported": { student: "Ana López", zones: "lumbar, rodilla" },
  "staff.test": {},
  "student.test": {},
  "student.enrollment_granted": { program: "Sistema de Fuerza Progresiva" },
  "student.payment_confirmed": { program: "Sistema de Fuerza Progresiva" },
  "student.payment_rejected": { reference: "MS-AB12CD34" },
  "student.membership_payment_failed": { plan: "Membresía Completa" },
  "student.program_start": { program: "Sistema de Fuerza Progresiva", when: "today" },
  "student.welcome_new": { program: "Sistema de Fuerza Progresiva" },
  "student.membership_expiring": { plan: "Membresía mensual", date: "15 de enero" },
  "student.membership_ended": { plan: "Membresía mensual" },
  "student.transfer_pending": { reference: "MS-AB12CD34", amount: "$1,200" },
  "student.week_done": { week: 3, next: true, checkinDone: false },
  "student.block_finished": { program: "Sistema de Fuerza Progresiva" },
  "student.week_published": { week: 3 },
  "student.review_upload_reminder": { exercise: "Sentadilla búlgara" },
  "student.review_answered": { exercise: "Sentadilla búlgara" },
  "student.message": { title: "Aviso del equipo", body: "El sábado entrenamos juntos a las 9.", url: "/app/avisos" },
};

describe("notice catalogue", () => {
  it("builds every kind inside the push limits and inside its own area", () => {
    for (const kind of Object.keys(NOTICES) as NoticeKind[]) {
      const notice = buildNotice(kind, samples[kind] as never);
      expect(notice.title.length, kind).toBeGreaterThan(0);
      expect(notice.title.length, kind).toBeLessThanOrEqual(TITLE_MAX);
      expect(notice.body.length, kind).toBeLessThanOrEqual(BODY_MAX);
      const prefix = NOTICES[kind].audience === "staff" ? "/admin" : "/app";
      expect(notice.url.startsWith(prefix), kind).toBe(true);
    }
  });

  it("sends staff operational notices urgently and student payment notices urgently", () => {
    expect(NOTICES["staff.sale"].priority).toBe("urgent");
    expect(NOTICES["staff.transfer_pending"].priority).toBe("urgent");
    expect(NOTICES["staff.pain_reported"].priority).toBe("urgent");
    expect(NOTICES["staff.transfer_reminder"].priority).toBe("normal");
    expect(NOTICES["student.payment_confirmed"].priority).toBe("urgent");
    expect(NOTICES["student.payment_rejected"].priority).toBe("urgent");
    expect(NOTICES["student.membership_payment_failed"].priority).toBe("urgent");
    expect(NOTICES["student.membership_payment_failed"].audience).toBe("student");
  });

  it("words the program start notice for today and for tomorrow, always pointing inside /app", () => {
    const today = buildNotice("student.program_start", { program: "Sistema de Fuerza Progresiva", when: "today" });
    expect(today.title).toBe("Tu programa empieza hoy");
    expect(today.body).toBe("Sistema de Fuerza Progresiva ya está abierto. Empieza por tu día 1.");
    expect(today.url).toBe("/app");
    const tomorrow = buildNotice("student.program_start", { program: "Sistema de Fuerza Progresiva", when: "tomorrow" });
    expect(tomorrow.title).toBe("Tu programa empieza mañana");
    expect(tomorrow.body).toBe("Sistema de Fuerza Progresiva se abre mañana.");
    expect(tomorrow.url).toBe("/app");
  });

  it("words the new-welcome notice and points to the welcome screen", () => {
    const notice = buildNotice("student.welcome_new", { program: "Sistema de Fuerza Progresiva" });
    expect(notice.title).toBe("Hay algo nuevo en la bienvenida");
    expect(notice.body).toBe("Sistema de Fuerza Progresiva: revisa el mensaje de Laura antes de entrenar.");
    expect(notice.url).toBe("/app/bienvenida");
  });

  it("words the membership notices with the plan and the already formatted end date", () => {
    const expiring = buildNotice("student.membership_expiring", { plan: "Membresía mensual", date: "15 de enero" });
    expect(expiring.title).toBe("Tu membresía vence pronto");
    expect(expiring.body).toBe("Membresía mensual termina el 15 de enero. Renueva cuando quieras.");
    expect(expiring.url).toBe("/app/cuenta");
    const ended = buildNotice("student.membership_ended", { plan: "Membresía mensual" });
    expect(ended.title).toBe("Tu membresía terminó");
    expect(ended.body).toBe("Membresía mensual ya no está activa. Renueva para seguir entrenando.");
    expect(ended.url).toBe("/app/cuenta");
  });

  it("words the failed membership charge notice with the plan and points to her account (T8: S1)", () => {
    const notice = buildNotice("student.membership_payment_failed", { plan: "Membresía Completa" });
    expect(notice.title).toBe("No pudimos cobrar tu membresía");
    expect(notice.body).toBe("Membresía Completa: actualiza tu tarjeta para no perder tu acceso.");
    expect(notice.url).toBe("/app/cuenta");
  });

  it("words the student pending-transfer notice and keeps the reference path safe", () => {
    const notice = buildNotice("student.transfer_pending", { reference: "MS-AB12CD34", amount: "$1,200" });
    expect(notice.title).toBe("Tu transferencia sigue pendiente");
    expect(notice.body).toBe("Pago MS-AB12CD34 por $1,200. Te avisamos cuando lo confirmemos.");
    expect(notice.url).toBe("/app/compra/transferencia/MS-AB12CD34");
    const odd = buildNotice("student.transfer_pending", { reference: "../../admin", amount: "$1" });
    expect(odd.url).toBe("/app/compra/transferencia/..%2F..%2Fadmin");
  });

  it("words the week-done notice for every state the sweep can send (T7b: S1)", () => {
    const both = buildNotice("student.week_done", { week: 3, next: true, checkinDone: false });
    expect(both.title).toBe("Terminaste la semana 3");
    expect(both.body).toBe("Responde tu check-in y avanza a la semana 4.");
    expect(both.url).toBe("/app/siguiente-semana");
    const advance = buildNotice("student.week_done", { week: 4, next: true, checkinDone: true });
    expect(advance.title).toBe("Terminaste la semana 4");
    expect(advance.body).toBe("Avanza a la semana 5.");
    expect(advance.url).toBe("/app/siguiente-semana");
    const checkin = buildNotice("student.week_done", { week: 8, next: false, checkinDone: false });
    expect(checkin.title).toBe("Terminaste la semana 8");
    expect(checkin.body).toBe("Responde tu check-in de la semana.");
    expect(checkin.url).toBe("/app/check-in");
  });

  it("words the week-published notice for the week she is on (T7b2: S1)", () => {
    const notice = buildNotice("student.week_published", { week: 3 });
    expect(notice.title).toBe("La semana 3 ya está publicada");
    expect(notice.body).toBe("Ya puedes entrenarla en tu programa.");
    expect(notice.url).toBe("/app");
  });

  it("words the block-finished notice and points to the store", () => {
    const notice = buildNotice("student.block_finished", { program: "Sistema de Fuerza Progresiva" });
    expect(notice.title).toBe("Terminaste tu bloque");
    expect(notice.body).toBe("Sistema de Fuerza Progresiva: compra el siguiente bloque para seguir entrenando.");
    expect(notice.url).toBe("/app/compra");
  });

  it("words the review upload reminder with and without the exercise, pointing to her reviews", () => {
    const named = buildNotice("student.review_upload_reminder", { exercise: "Sentadilla búlgara" });
    expect(named.title).toBe("Falta subir tu video");
    expect(named.body).toBe("Tu revisión de Sentadilla búlgara te espera: sube el video para que Laura lo revise.");
    expect(named.url).toBe("/app/revisiones");
    const unnamed = buildNotice("student.review_upload_reminder", { exercise: null });
    expect(unnamed.title).toBe("Falta subir tu video");
    expect(unnamed.body).toBe("Tu revisión te espera: sube el video para que Laura lo revise.");
    expect(unnamed.url).toBe("/app/revisiones");
  });

  it("words the review answered notice with and without the exercise, pointing to her reviews", () => {
    const named = buildNotice("student.review_answered", { exercise: "Sentadilla búlgara" });
    expect(named.title).toBe("Tu revisión está lista");
    expect(named.body).toBe("Laura respondió tu revisión de Sentadilla búlgara.");
    expect(named.url).toBe("/app/revisiones");
    const unnamed = buildNotice("student.review_answered", { exercise: null });
    expect(unnamed.title).toBe("Tu revisión está lista");
    expect(unnamed.body).toBe("Laura respondió tu revisión.");
    expect(unnamed.url).toBe("/app/revisiones");
  });

  it("words the broadcast message the staff wrote, keeping the text and the link inside /app (T9a: S3)", () => {
    const notice = buildNotice("student.message", {
      title: "Aviso del equipo",
      body: "El sábado entrenamos juntos a las 9.",
      url: "/app/avisos",
    });
    expect(notice.title).toBe("Aviso del equipo");
    expect(notice.body).toBe("El sábado entrenamos juntos a las 9.");
    expect(notice.url).toBe("/app/avisos");
    expect(NOTICES["student.message"].audience).toBe("student");
    expect(NOTICES["student.message"].priority).toBe("normal");
  });

  it("folds the composer's whitespace in a broadcast and fits a long title and body to the limits", () => {
    const notice = buildNotice("student.message", {
      title: "  Aviso   del   equipo  ",
      body: "corto",
      url: "/app",
    });
    expect(notice.title).toBe("Aviso del equipo");
    const fitted = buildNotice("student.message", {
      title: "Aviso",
      body: "palabra ".repeat(40),
      url: "/app",
    });
    expect(fitted.body.length).toBeLessThanOrEqual(BODY_MAX);
    expect(fitted.body.endsWith("…")).toBe(true);
    const longTitle = buildNotice("student.message", {
      title: "palabra ".repeat(20),
      body: "corto",
      url: "/app",
    });
    expect(longTitle.title.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(longTitle.title.endsWith("…")).toBe(true);
  });

  it("refuses a broadcast whose link leaves /app", () => {
    expect(() => buildNotice("student.message", { title: "Aviso", body: "Cuerpo", url: "/admin/pagos" })).toThrow(/\/app/);
    expect(() => buildNotice("student.message", { title: "Aviso", body: "Cuerpo", url: "https://otro.mx" })).toThrow(/\/app/);
  });

  it("keeps the calendar and membership student notices regular: morning queue and daily cap", () => {
    for (const kind of [
      "student.program_start",
      "student.welcome_new",
      "student.membership_expiring",
      "student.membership_ended",
      "student.transfer_pending",
      "student.week_done",
      "student.week_published",
      "student.block_finished",
      "student.review_upload_reminder",
      "student.review_answered",
      "student.message",
    ] as const) {
      expect(NOTICES[kind].audience, kind).toBe("student");
      expect(NOTICES[kind].priority, kind).toBe("normal");
    }
  });

  it("words a pending transfer with the reference, the amount and the buyer email", () => {
    const notice = buildNotice("staff.transfer_pending", samples["staff.transfer_pending"]);
    expect(notice.title).toBe("Transferencia por validar");
    expect(notice.body).toBe("MS-AB12CD34 · $1,200 · ana@example.com");
    expect(notice.url).toBe("/admin/pagos");
  });

  it("points a rejected transfer to that transfer page, keeping the reference path safe", () => {
    const notice = buildNotice("student.payment_rejected", { reference: "MS-AB12CD34" });
    expect(notice.url).toBe("/app/compra/transferencia/MS-AB12CD34");
    const odd = buildNotice("student.payment_rejected", { reference: "../../admin" });
    expect(odd.url).toBe("/app/compra/transferencia/..%2F..%2Fadmin");
  });

  it("words the staff test notice for the panel and points it to the staff inbox", () => {
    const notice = buildNotice("staff.test", {});
    expect(notice.title).toBe("Avisos activados");
    expect(notice.body).toBe("Este dispositivo ya recibe avisos del panel.");
    expect(notice.url).toBe("/admin/avisos");
    expect(NOTICES["staff.test"].priority).toBe("urgent");
    expect(NOTICES["staff.test"].audience).toBe("staff");
  });

  it("never shows reported pain zones on the lock screen", () => {
    const notice = buildNotice("staff.pain_reported", { student: "Ana López", zones: "lumbar, rodilla" });
    expect(notice.title).toBe("Dolor reportado");
    expect(notice.body).toBe("Ana López · revisa la alerta en el panel.");
    expect(notice.body).not.toContain("lumbar");
    expect(notice.body).not.toContain("rodilla");
  });

  it("cuts a long body on a word boundary with an ellipsis instead of mid-word", () => {
    const long = "x".repeat(30) + " " + "palabra ".repeat(40);
    const cut = fit(long, BODY_MAX);
    expect(cut.length).toBeLessThanOrEqual(BODY_MAX);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut).not.toMatch(/pal…/);
  });

  it("folds runs of whitespace and drops surrounding blanks", () => {
    expect(buildNotice("staff.sale", { program: "  Fuerza   progresiva ", amount: "$1", email: "a@b.mx" }).body).toBe(
      "Fuerza progresiva · $1 · a@b.mx",
    );
  });
});

describe("test notice kind by caller role", () => {
  it("gives staff the staff test and anyone else the student test", () => {
    expect(testNoticeKind("coach")).toBe("staff.test");
    expect(testNoticeKind("admin")).toBe("staff.test");
    expect(testNoticeKind("student")).toBe("student.test");
    expect(testNoticeKind(null)).toBe("student.test");
    expect(testNoticeKind(undefined)).toBe("student.test");
  });

  it("keeps the chosen kind inside its own audience", () => {
    for (const role of ["student", "coach", "admin", null, undefined] as const) {
      const kind = testNoticeKind(role);
      const expectedAudience = kind === "staff.test" ? "staff" : "student";
      expect(NOTICES[kind].audience, String(role)).toBe(expectedAudience);
    }
  });
});
