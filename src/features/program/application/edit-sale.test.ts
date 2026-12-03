import { describe, expect, it, vi } from "vitest";

import { deleteOffer, saveOffer } from "./edit-sale";
import { fakeRepository } from "./fake-repository.test-support";
import type { WriteOutcome } from "./ports";

const fields = { title: "Semestre", periods: "3", priceMxn: "2490", accessMonths: "9", isActive: "on" };

describe("saveOffer", () => {
  it("saves the parsed offer under its program", async () => {
    const repository = fakeRepository();
    expect(await saveOffer(repository, "p1", fields)).toEqual({ status: "saved", id: "new-id" });
    expect(repository.saveOffer).toHaveBeenCalledWith("p1", { title: "Semestre", periods: 3, priceMxn: 2490, accessMonths: 9, isActive: true }, undefined);
    await saveOffer(repository, "p1", fields, "o1");
    expect(repository.saveOffer).toHaveBeenLastCalledWith("p1", expect.anything(), "o1");
  });

  it("reports field problems without touching storage, and a period count already sold", async () => {
    const repository = fakeRepository({ saveOffer: vi.fn(async () => ({ status: "conflict" }) as WriteOutcome<string>) });
    expect(await saveOffer(repository, "p1", { ...fields, accessMonths: "" })).toEqual({ status: "invalid", errors: { accessMonths: "required" } });
    expect(repository.saveOffer).not.toHaveBeenCalled();
    expect(await saveOffer(repository, "p1", fields)).toEqual({ status: "periods_taken" });
  });
});

describe("deleteOffer", () => {
  it("deletes an offer under its program", async () => {
    const repository = fakeRepository();
    expect(await deleteOffer(repository, "p1", "o1")).toEqual({ status: "deleted" });
    expect(repository.deleteOffer).toHaveBeenCalledWith("p1", "o1");
  });
});
