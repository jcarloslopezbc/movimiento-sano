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
