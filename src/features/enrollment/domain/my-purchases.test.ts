import { describe, expect, it } from "vitest";

import { availablePrograms, presentMyProgram, summarizeEnrollments, type MyProgramFacts } from "./my-purchases";
import type { StorefrontProgram } from "./storefront";

const facts = (over: Partial<MyProgramFacts> = {}): MyProgramFacts => ({
  programId: "p1",
  title: "Fuerza",
  accessMode: "progress",
  hasOffers: false,
  nextBlock: null,
  active: true,
  waitingFrom: null,
  accessUntil: null,
  position: { blockPosition: 2, weekInBlock: 3 },
  finished: null,
  ...over,
});

describe("presentMyProgram", () => {
  it("waiting: when it starts, nothing to continue", () => {
    const view = presentMyProgram(facts({ active: false, waitingFrom: "2027-01-15", position: null }));
    expect(view.status).toBe("Empieza el viernes 15 de enero de 2027");
    expect(view).toMatchObject({ canContinue: false, buyNext: false, title: "Fuerza" });
  });

  it("in progress: block and week from her position, with Continuar", () => {
    const view = presentMyProgram(facts());
    expect(view.status).toBe("Bloque 2 · Semana 3");
    expect(view).toMatchObject({ canContinue: true, buyNext: false });
  });

  it("finished blocks of a progress program: the block, and the next block can be bought", () => {
    const view = presentMyProgram(facts({ finished: { scope: "blocks", firstBlock: 1, lastBlock: 1, canBuyMore: true }, hasOffers: true, nextBlock: 2 }));
    expect(view.status).toBe("Terminaste el bloque 1");
    expect(view).toMatchObject({ canContinue: true, buyNext: true });
  });

  it("finished range of blocks", () => {
    expect(presentMyProgram(facts({ finished: { scope: "blocks", firstBlock: 1, lastBlock: 2, canBuyMore: true } })).status).toBe("Terminaste los bloques 1 a 2");
  });

  it("finished program: nothing left to buy", () => {
    const view = presentMyProgram(facts({ finished: { scope: "program", firstBlock: 1, lastBlock: 4, canBuyMore: false } }));
    expect(view.status).toBe("Terminaste el programa");
    expect(view).toMatchObject({ canContinue: true, buyNext: false });
  });

  it("months program: access until its end date", () => {
    const view = presentMyProgram(facts({ accessMode: "months", accessUntil: "2027-03-31" }));
    expect(view.status).toBe("Acceso hasta el miércoles 31 de marzo de 2027");
    expect(view).toMatchObject({ canContinue: true, buyNext: false });
  });

  it("months program without an end date falls back to her position", () => {
    expect(presentMyProgram(facts({ accessMode: "months" })).status).toBe("Bloque 2 · Semana 3");
  });

  it("buys the next block only in a progress program with offers and blocks left", () => {
    expect(presentMyProgram(facts({ hasOffers: true, nextBlock: 3 })).buyNext).toBe(true);
    expect(presentMyProgram(facts({ hasOffers: true, nextBlock: null })).buyNext).toBe(false);
    expect(presentMyProgram(facts({ hasOffers: false, nextBlock: 3 })).buyNext).toBe(false);
    expect(presentMyProgram(facts({ accessMode: "months", hasOffers: true, nextBlock: 3 })).buyNext).toBe(false);
  });
});

describe("summarizeEnrollments", () => {
  const row = (over: object) => ({ id: "e", programId: "p1", startsOn: "2026-12-01", endsOn: null, finishedOn: null, ...over });
  const today = "2026-12-20";

  it("current and waiting purchases per program; expired ones count for nothing", () => {
    const map = summarizeEnrollments(
      [
        row({ id: "a" }),
        row({ id: "b", programId: "p2", startsOn: "2027-01-15" }),
        row({ id: "c", programId: "p3", endsOn: "2026-12-01" }),
        row({ id: "d", programId: "p2", startsOn: "2027-02-01" }),
      ],
      today,
    );
    expect([...map.keys()].sort()).toEqual(["p1", "p2"]);
    expect(map.get("p1")).toMatchObject({ active: true, waitingFrom: null, accessUntil: null });
    expect(map.get("p2")).toMatchObject({ active: false, waitingFrom: "2027-01-15" });
  });

  it("access until is the latest end date, or open-ended when one has no end", () => {
    const dated = summarizeEnrollments([row({ endsOn: "2027-03-31" }), row({ id: "x", endsOn: "2027-06-30" })], today);
    expect(dated.get("p1")?.accessUntil).toBe("2027-06-30");
    const open = summarizeEnrollments([row({ endsOn: "2027-03-31" }), row({ id: "x" })], today);
    expect(open.get("p1")?.accessUntil).toBeNull();
  });
});

describe("availablePrograms", () => {
  const program = (id: string, offers: number): StorefrontProgram =>
    ({ id, title: id, offers: Array.from({ length: offers }, (_, i) => ({ id: `${id}${i}` })), outline: [] }) as unknown as StorefrontProgram;

  it("lists programs on sale she has not bought", () => {
    const list = availablePrograms([program("a", 1), program("b", 1), program("c", 0)], new Set(["a"]));
    expect(list.map((p) => p.id)).toEqual(["b"]);
  });
});
