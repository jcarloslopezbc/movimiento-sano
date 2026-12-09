import { describe, expect, it, vi } from "vitest";

import type { ProgramOutline } from "../domain/program";
import { deleteOffer, saveOffer } from "./edit-sale";
import { fakeRepository } from "./fake-repository.test-support";
import type { WriteOutcome } from "./ports";

const fields = { title: "Semestre", periods: "3", priceMxn: "2490", accessMonths: "9", isActive: "on" };
const blocksOf = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `b${index + 1}`, position: index + 1 }));
const program = { id: "p1", monthsPerPeriod: 2, blocks: blocksOf(12) } as unknown as ProgramOutline;
const withProgram = (overrides = {}) => fakeRepository({ getProgramOutline: vi.fn(async () => program), ...overrides });

describe("saveOffer", () => {
  it("saves the parsed offer under its program", async () => {
    const repository = withProgram();
    expect(await saveOffer(repository, "p1", fields)).toEqual({ status: "saved", id: "new-id" });
    expect(repository.saveOffer).toHaveBeenCalledWith("p1", { title: "Semestre", periods: 3, priceMxn: 2490, accessMonths: 9, isActive: true }, undefined);
    await saveOffer(repository, "p1", fields, "o1");
    expect(repository.saveOffer).toHaveBeenLastCalledWith("p1", expect.anything(), "o1");
  });

  it("reports field problems without touching storage, and a period count already sold", async () => {
    const repository = withProgram({ saveOffer: vi.fn(async () => ({ status: "conflict" }) as WriteOutcome<string>) });
    expect(await saveOffer(repository, "p1", { ...fields, accessMonths: "" })).toEqual({ status: "invalid", errors: { accessMonths: "required" } });
    expect(repository.saveOffer).not.toHaveBeenCalled();
    expect(await saveOffer(repository, "p1", fields)).toEqual({ status: "periods_taken" });
  });
});

describe("saveOffer against the program's periods", () => {
  it("refuses an offer of as many periods as the year or more: the whole year is the empty field", async () => {
    const repository = withProgram();
    expect(await saveOffer(repository, "p1", { ...fields, periods: "6" })).toEqual({ status: "invalid", errors: { periods: "out_of_range" } });
    expect(await saveOffer(repository, "p1", { ...fields, periods: "5" })).toEqual({ status: "saved", id: "new-id" });
    expect(await saveOffer(repository, "p1", { ...fields, periods: "" })).toEqual({ status: "saved", id: "new-id" });
  });

  it("measures the year by the program's real block count", async () => {
    const short = withProgram({ getProgramOutline: vi.fn(async () => ({ ...program, blocks: blocksOf(4) }) as unknown as ProgramOutline) });
    expect(await saveOffer(short, "p1", { ...fields, periods: "2" })).toEqual({ status: "invalid", errors: { periods: "out_of_range" } });
    expect(await saveOffer(short, "p1", { ...fields, periods: "1" })).toEqual({ status: "saved", id: "new-id" });
    const long = withProgram({ getProgramOutline: vi.fn(async () => ({ ...program, blocks: blocksOf(14) }) as unknown as ProgramOutline) });
    expect(await saveOffer(long, "p1", { ...fields, periods: "6" })).toEqual({ status: "saved", id: "new-id" });
    expect(await saveOffer(long, "p1", { ...fields, periods: "7" })).toEqual({ status: "invalid", errors: { periods: "out_of_range" } });
  });

  it("does not block an offer while the program has no blocks yet", async () => {
    const empty = withProgram({ getProgramOutline: vi.fn(async () => ({ ...program, blocks: [] }) as unknown as ProgramOutline) });
    expect(await saveOffer(empty, "p1", { ...fields, periods: "9" })).toEqual({ status: "saved", id: "new-id" });
  });

  it("reports a program deleted meanwhile, and a failed read", async () => {
    expect(await saveOffer(fakeRepository(), "p1", fields)).toEqual({ status: "not_found" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const down = fakeRepository({ getProgramOutline: vi.fn(async () => { throw new Error("down"); }) });
    expect(await saveOffer(down, "p1", fields)).toEqual({ status: "unavailable" });
  });
});

describe("deleteOffer", () => {
  it("deletes an offer under its program", async () => {
    const repository = fakeRepository();
    expect(await deleteOffer(repository, "p1", "o1")).toEqual({ status: "deleted" });
    expect(repository.deleteOffer).toHaveBeenCalledWith("p1", "o1");
  });
});
