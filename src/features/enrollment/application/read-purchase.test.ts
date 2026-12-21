import { describe, expect, it, vi } from "vitest";

import { fakeEnrollmentRepository } from "./fake-gateway.test-support";
import { readCardPayment, readTransferInstructions } from "./read-purchase";

const ACCOUNT = { clabe: "012345678901234567", bank: "Banco", recipient: "Movimiento Sano" };
const TRANSFER = { reference: "MS-ABCD1234", amountMxn: 1500, status: "pending" as const };

describe("readTransferInstructions", () => {
  it("is not found for a signed-out caller or a reference that is not hers", async () => {
    const repository = fakeEnrollmentRepository({ getTransfer: vi.fn(async () => null) });
    expect(await readTransferInstructions({ repository }, { userId: null, reference: "MS-1" })).toEqual({ status: "not_found" });
    expect(await readTransferInstructions({ repository }, { userId: "u1", reference: "MS-1" })).toEqual({ status: "not_found" });
    expect(repository.getTransfer).toHaveBeenCalledWith("u1", "MS-1");
  });

  it("shows the account only while transfers are enabled", async () => {
    const repository = fakeEnrollmentRepository({ getTransfer: vi.fn(async () => TRANSFER), getTransferAccount: vi.fn(async () => ACCOUNT) });
    expect(await readTransferInstructions({ repository }, { userId: "u1", reference: "MS-ABCD1234" })).toEqual({ status: "found", transfer: TRANSFER, account: ACCOUNT });

    const disabled = fakeEnrollmentRepository({ getTransfer: vi.fn(async () => TRANSFER), getTransferAccount: vi.fn(async () => null) });
    expect(await readTransferInstructions({ repository: disabled }, { userId: "u1", reference: "MS-ABCD1234" })).toEqual({ status: "found", transfer: TRANSFER, account: null });
  });

  it("hides the account of a transfer that is no longer pending", async () => {
    const repository = fakeEnrollmentRepository({ getTransfer: vi.fn(async () => ({ ...TRANSFER, status: "paid" as const })), getTransferAccount: vi.fn(async () => ACCOUNT) });
    const result = await readTransferInstructions({ repository }, { userId: "u1", reference: "MS-ABCD1234" });
    expect(result).toMatchObject({ status: "found", account: null });
  });
});

describe("readCardPayment", () => {
  it("finds her payment of a Checkout session, or says it is not recorded yet", async () => {
    const repository = fakeEnrollmentRepository({ getCardPayment: vi.fn(async () => ({ status: "paid" as const, kind: "program" as const })) });
    expect(await readCardPayment({ repository }, { userId: "u1", sessionId: "cs_1" })).toEqual({ status: "recorded", payment: "paid", kind: "program" });
    expect(repository.getCardPayment).toHaveBeenCalledWith("u1", "cs_1");

    const empty = fakeEnrollmentRepository({ getCardPayment: vi.fn(async () => null) });
    expect(await readCardPayment({ repository: empty }, { userId: "u1", sessionId: "cs_1" })).toEqual({ status: "not_yet" });
    expect(await readCardPayment({ repository: empty }, { userId: "u1", sessionId: undefined })).toEqual({ status: "not_yet" });
  });

  // odd/tasks/e27-strength-launch.md S4: the day a pre-sale purchase starts reaches the page.
  it("carries the day a paid purchase starts when it is still ahead", async () => {
    const repository = fakeEnrollmentRepository({ getCardPayment: vi.fn(async () => ({ status: "paid" as const, kind: "program" as const, startsOn: "2027-01-15" })) });
    expect(await readCardPayment({ repository }, { userId: "u1", sessionId: "cs_3" })).toEqual({ status: "recorded", payment: "paid", kind: "program", startsOn: "2027-01-15" });
  });

  it("tells a membership payment from a program payment, so the page can word it", async () => {
    const repository = fakeEnrollmentRepository({ getCardPayment: vi.fn(async () => ({ status: "paid" as const, kind: "membership" as const })) });
    expect(await readCardPayment({ repository }, { userId: "u1", sessionId: "cs_2" })).toEqual({ status: "recorded", payment: "paid", kind: "membership" });
  });
});
