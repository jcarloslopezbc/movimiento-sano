import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { createSupabaseEnrollmentRepository, isPermanentRefusal, transferRefusalReason } from "./supabase-enrollment-repository";

describe("isPermanentRefusal", () => {
  it("treats data errors, constraint violations and an unknown offer as final", () => {
    for (const code of ["22P02", "22004", "23502", "23514", "P0002"]) expect(isPermanentRefusal(code)).toBe(true);
  });

  it("lets Stripe retry a unique violation from two deliveries racing, and any other error", () => {
    for (const code of ["23505", "40001", "57014", "08006", undefined]) expect(isPermanentRefusal(code)).toBe(false);
  });
});

describe("transferRefusalReason", () => {
  it("maps the request_transfer errors", () => {
    expect(transferRefusalReason("55000")).toBe("disabled");
    expect(transferRefusalReason("P0002")).toBe("not_on_sale");
    expect(transferRefusalReason("23514")).toBe("nothing_to_buy");
    expect(transferRefusalReason("42501")).toBe("unauthenticated");
  });

  it("leaves anything else as a storage failure", () => {
    expect(transferRefusalReason("40001")).toBeNull();
    expect(transferRefusalReason(undefined)).toBeNull();
  });
});

// A client whose every table query ends in `maybeSingle` with the row set for that table.
function fakeClient(rows: Record<string, unknown>, rpcResult: { data?: unknown; error?: { code: string; message: string } } = {}) {
  const queried: string[] = [];
  const client = {
    from: (table: string) => {
      queried.push(table);
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq"]) chain[method] = () => chain;
      chain.maybeSingle = async () => ({ data: rows[table] ?? null, error: null });
      return chain;
    },
    rpc: vi.fn(async () => ({ data: null, error: null, ...rpcResult })),
  };
  return { supabase: client as unknown as SupabaseClient, queried, rpc: client.rpc };
}

describe("getTransfer", () => {
  it("still finds her program transfer first, without looking at memberships", async () => {
    const { supabase, queried } = fakeClient({ payments: { provider_session_id: "MS-AAAAAAAA", amount_mxn: "1500.00", status: "pending" } });
    const transfer = await createSupabaseEnrollmentRepository(supabase).getTransfer("u1", "MS-AAAAAAAA");
    expect(transfer).toEqual({ reference: "MS-AAAAAAAA", amountMxn: 1500, status: "pending" });
    expect(queried).toEqual(["payments"]);
  });

  it("falls back to her membership transfer by reference, and is null when it is neither", async () => {
    const found = fakeClient({ membership_payments: { provider_ref: "MS-BBBBBBBB", amount_mxn: "299.00", status: "pending" } });
    expect(await createSupabaseEnrollmentRepository(found.supabase).getTransfer("u1", "MS-BBBBBBBB")).toEqual({ reference: "MS-BBBBBBBB", amountMxn: 299, status: "pending" });
    expect(await createSupabaseEnrollmentRepository(fakeClient({}).supabase).getTransfer("u1", "MS-CCCCCCCC")).toBeNull();
  });
});

describe("getCardPayment", () => {
  it("reads a program payment as before, and a membership payment as a fallback", async () => {
    const program = fakeClient({ payments: { status: "paid" } });
    expect(await createSupabaseEnrollmentRepository(program.supabase).getCardPayment("u1", "cs_1")).toEqual({ status: "paid", kind: "program" });
    expect(program.queried).toEqual(["payments"]);
    const membership = fakeClient({ membership_payments: { status: "paid" } });
    expect(await createSupabaseEnrollmentRepository(membership.supabase).getCardPayment("u1", "cs_2")).toEqual({ status: "paid", kind: "membership" });
    expect(await createSupabaseEnrollmentRepository(fakeClient({}).supabase).getCardPayment("u1", "cs_3")).toBeNull();
  });
});

describe("getMembershipPrice", () => {
  it("is on sale only when both the price and its plan are active, and reads the amount as a number", async () => {
    const row = { id: "p1", plan_id: "pl1", period: "annual", payment_type: "card", price_mxn: "3000.00", is_active: true, membership_plans: { title: "Completa", is_active: true } };
    const repository = (r: unknown) => createSupabaseEnrollmentRepository(fakeClient({ membership_prices: r }).supabase);
    expect(await repository(row).getMembershipPrice("p1")).toEqual({ id: "p1", planId: "pl1", planTitle: "Completa", period: "annual", paymentType: "card", priceMxn: 3000, isActive: true });
    expect((await repository({ ...row, membership_plans: { title: "Completa", is_active: false } }).getMembershipPrice("p1"))?.isActive).toBe(false);
    expect(await repository(null).getMembershipPrice("p1")).toBeNull();
  });
});

describe("membership RPCs", () => {
  it("records a checkout through record_membership_checkout, final refusals as CheckoutRejectedError", async () => {
    const ok = fakeClient({});
    await createSupabaseEnrollmentRepository(ok.supabase).recordMembershipCheckout({ sessionId: "cs_1", userId: "u1", priceId: "p1", amountMxn: 299.5, paid: true });
    expect(ok.rpc).toHaveBeenCalledWith("record_membership_checkout", { session: "cs_1", buyer: "u1", price: "p1", amount: 299.5, paid: true });
    const refused = fakeClient({}, { error: { code: "P0002", message: "not a card price" } });
    await expect(createSupabaseEnrollmentRepository(refused.supabase).recordMembershipCheckout({ sessionId: "cs_1", userId: "u1", priceId: "p1", amountMxn: 1, paid: true })).rejects.toThrow(/refused/);
  });

  it("requests a transfer through request_membership_transfer and maps its refusals", async () => {
    const ok = fakeClient({}, { data: { provider_ref: "MS-DDDDDDDD", amount_mxn: "299.00", status: "pending" } });
    expect(await createSupabaseEnrollmentRepository(ok.supabase).requestMembershipTransfer("p1")).toEqual({ reference: "MS-DDDDDDDD", amountMxn: 299, status: "pending" });
    expect(ok.rpc).toHaveBeenCalledWith("request_membership_transfer", { price: "p1" });
    const off = fakeClient({}, { error: { code: "55000", message: "off" } });
    await expect(createSupabaseEnrollmentRepository(off.supabase).requestMembershipTransfer("p1")).rejects.toMatchObject({ reason: "disabled" });
  });
});

describe("getMembershipBySubscription", () => {
  it("reads the owner and the plan title of the membership a subscription belongs to (T8: S1)", async () => {
    const found = fakeClient({ memberships: { user_id: "u1", membership_plans: { title: "Completa" } } });
    expect(await createSupabaseEnrollmentRepository(found.supabase).getMembershipBySubscription("sub_1")).toEqual({ userId: "u1", planTitle: "Completa" });
  });

  it("is null when no membership uses the subscription", async () => {
    expect(await createSupabaseEnrollmentRepository(fakeClient({}).supabase).getMembershipBySubscription("sub_other")).toBeNull();
  });

  it("throws when storage fails so the webhook answers 5xx and Stripe retries", async () => {
    const client = {
      from: () => {
        const chain: Record<string, unknown> = {};
        for (const method of ["select", "eq"]) chain[method] = () => chain;
        chain.maybeSingle = async () => ({ data: null, error: { message: "connection lost" } });
        return chain;
      },
    } as unknown as SupabaseClient;
    await expect(createSupabaseEnrollmentRepository(client).getMembershipBySubscription("sub_1")).rejects.toThrow(/Could not read the membership/);
  });
});

describe("subscription RPCs", () => {
  const invoice = { invoiceId: "in_1", subscriptionId: "sub_1", customerId: "cus_1", userId: "u1", priceId: "p1", amountMxn: 249, periodEnd: "2027-01-09" };

  it("records an invoice through record_subscription_invoice, final refusals as CheckoutRejectedError and the rest as failures", async () => {
    const ok = fakeClient({});
    await createSupabaseEnrollmentRepository(ok.supabase).recordSubscriptionInvoice(invoice);
    expect(ok.rpc).toHaveBeenCalledWith("record_subscription_invoice", {
      invoice: "in_1",
      subscription: "sub_1",
      customer: "cus_1",
      buyer: "u1",
      price: "p1",
      amount: 249,
      period_end: "2027-01-09",
    });
    const refused = fakeClient({}, { error: { code: "P0002", message: "not a subscription price" } });
    await expect(createSupabaseEnrollmentRepository(refused.supabase).recordSubscriptionInvoice(invoice)).rejects.toThrow(/refused/);
    const down = fakeClient({}, { error: { code: "08006", message: "connection" } });
    await expect(createSupabaseEnrollmentRepository(down.supabase).recordSubscriptionInvoice(invoice)).rejects.toThrow(/Could not record the subscription invoice/);
  });

  it("sets auto-renew through set_subscription_auto_renew and fails when storage does", async () => {
    const ok = fakeClient({});
    await createSupabaseEnrollmentRepository(ok.supabase).setSubscriptionAutoRenew("sub_1", false);
    expect(ok.rpc).toHaveBeenCalledWith("set_subscription_auto_renew", { subscription: "sub_1", renew: false });
    const down = fakeClient({}, { error: { code: "08006", message: "connection" } });
    await expect(createSupabaseEnrollmentRepository(down.supabase).setSubscriptionAutoRenew("sub_1", true)).rejects.toThrow(/auto-renew/);
  });
});

describe("readStorefront", () => {
  const rows: Record<string, unknown> = {
    program_offers: [{ id: "o1", program_id: "pg1", title: "Dos meses", price_mxn: "1500.00", offer_price: "1500.00", promo_until: null, periods: 1, access_months: 3 }],
    programs: [],
    payment_settings: { transfer_enabled: true, clabe: "012180001234567891", bank: "BBVA", recipient: "Movimiento Sano" },
    membership_plans: [{ id: "pl1", title: "Completa", description: null }],
    membership_prices: [{ id: "pr1", plan_id: "pl1", period: "monthly", payment_type: "card", price_mxn: "299.00" }],
  };
  const rpcs: Record<string, unknown> = {
    storefront_programs: [{ id: "pg1", title: "Core Sano", months_per_period: 1, description_md: "Un programa de fuerza.", access_from: "2027-01-15", weeks_per_block: 8 }],
    storefront_program_preview: [
      { program_id: "pg1", block_position: 1, block_title: "Fuerza 01", block_goal_md: null, weeks_per_block: 1, week_position: 1, day_index: 1, day_title: "Tren inferior", week_published: true },
    ],
    // One call each for every program on sale.
    next_purchasable_blocks: [{ program_id: "pg1", next_block: 1 }],
    program_block_counts: [{ program_id: "pg1", block_count: 4 }],
    program_outline: [],
    // Published programs of plans on sale, named even without an offer or an enrollment.
    membership_plan_programs_on_sale: [
      { plan_id: "pl1", program_id: "pg1", title: "Core Sano" },
      { plan_id: "pl1", program_id: "pg9", title: "Fuerza" },
    ],
  };
  const supabase = {
    from: (table: string) => {
      const result = { data: rows[table] ?? null, error: null };
      const chain: Record<string, unknown> = { then: (resolve: (value: unknown) => unknown) => resolve(result), maybeSingle: async () => result };
      for (const method of ["select", "eq", "gt", "order"]) chain[method] = () => chain;
      return chain;
    },
    rpc: async (name: string) => ({ data: rpcs[name] ?? null, error: null }),
  } as unknown as SupabaseClient;

  it("keeps the programs and offers as before and adds the plans, naming every published program of each plan", async () => {
    const storefront = await createSupabaseEnrollmentRepository(supabase).readStorefront("student-1");
    expect(storefront.transfersEnabled).toBe(true);
    expect(storefront.programs).toEqual([
      { id: "pg1", title: "Core Sano", monthsPerPeriod: 1, weeksPerBlock: 8, nextBlock: 1, offers: [{ id: "o1", title: "Dos meses", priceMxn: 1500, periods: 1, accessMonths: 3 }], blockCount: 4, outline: [], description: "Un programa de fuerza.", accessFrom: "2027-01-15", accessMode: "months", waitingFrom: null, preview: [{ position: 1, title: "Fuerza 01", goal: null, weeks: [{ position: 1, published: true, days: [{ index: 1, title: "Tren inferior" }] }] }] },
    ]);
    expect(storefront.plans).toEqual([
      { id: "pl1", title: "Completa", description: null, programTitles: ["Core Sano", "Fuerza"], prices: [{ id: "pr1", period: "monthly", paymentType: "card", priceMxn: 299 }] },
    ]);
  });
});

// odd/tasks/e27-strength-launch.md S5: the price in force comes from `offer_price` (the database decides).
describe("offers at a launch price", () => {
  const row = { id: "o1", program_id: "pg1", title: "Bloque", price_mxn: "998.00", offer_price: "899.00", promo_until: "2026-12-31", periods: 1, access_months: 3 };

  it("shows the price in force with the regular price and last day while the promo applies, and only the price otherwise", async () => {
    const reader = (offers: unknown[]) =>
      createSupabaseEnrollmentRepository({
        from: (table: string) => {
          const result = { data: table === "program_offers" ? offers : table === "payment_settings" ? null : [], error: null };
          const chain: Record<string, unknown> = { then: (resolve: (value: unknown) => unknown) => resolve(result), maybeSingle: async () => result };
          for (const method of ["select", "eq", "gt", "order"]) chain[method] = () => chain;
          return chain;
        },
        rpc: async (name: string) => ({ data: name === "storefront_programs" ? [{ id: "pg1", title: "Fuerza", months_per_period: 1 }] : [], error: null }),
      } as unknown as SupabaseClient).readStorefront("u1");
    const [promo] = (await reader([row])).programs[0]!.offers;
    expect(promo).toMatchObject({ priceMxn: 899, launch: { regularPriceMxn: 998, until: "2026-12-31" } });
    const [expired] = (await reader([{ ...row, offer_price: "998.00" }])).programs[0]!.offers;
    expect(expired!.priceMxn).toBe(998);
    expect(expired).not.toHaveProperty("launch");
  });

  it("quotes the price in force for a card checkout", async () => {
    const { supabase } = fakeClient({ program_offers: { id: "o1", program_id: "pg1", title: "Bloque", price_mxn: "998.00", offer_price: "899.00", access_months: 3, is_active: true } });
    expect((await createSupabaseEnrollmentRepository(supabase).getOffer("o1"))?.priceMxn).toBe(899);
  });
});

describe("readStorefront for a student who bought the program", () => {
  it("keeps her outline and shows no locked preview of it", async () => {
    const rows: Record<string, unknown> = {
      program_offers: [],
      programs: [{ id: "pg1", title: "Core Sano", months_per_period: 1, description_md: "Descripción" }],
      enrollments: [{ program_id: "pg1", starts_on: "2020-01-01", ends_on: null }],
      payment_settings: null,
      membership_plans: [],
      membership_prices: [],
    };
    const rpcs: Record<string, unknown> = {
      storefront_programs: [{ id: "pg1", title: "Core Sano", months_per_period: 1, description_md: "Descripción" }],
      storefront_program_preview: [
        { program_id: "pg1", block_position: 1, block_title: "Fuerza 01", block_goal_md: null, weeks_per_block: 1, week_position: 1, day_index: 1, day_title: "Tren inferior", week_published: true },
      ],
      next_purchasable_blocks: [{ program_id: "pg1", next_block: 2 }],
      program_block_counts: [{ program_id: "pg1", block_count: 2 }],
      program_outline: [{ period: 1, block_position: 1, block_title: "Fuerza 01", purchased: true, unlocked: true }],
      membership_plan_programs_on_sale: [],
    };
    const supabase = {
      from: (table: string) => {
        const result = { data: rows[table] ?? null, error: null };
        const chain: Record<string, unknown> = { then: (resolve: (value: unknown) => unknown) => resolve(result), maybeSingle: async () => result };
        for (const method of ["select", "eq", "gt", "order"]) chain[method] = () => chain;
        return chain;
      },
      rpc: async (name: string) => ({ data: rpcs[name] ?? null, error: null }),
    } as unknown as SupabaseClient;
    const [program] = (await createSupabaseEnrollmentRepository(supabase).readStorefront("student-1")).programs;
    expect(program?.outline).toEqual([{ period: 1, position: 1, title: "Fuerza 01", purchased: true, unlocked: true }]);
    expect(program?.preview).toEqual([]);
  });
});

describe("readStorefront for a staff account that also has a purchase", () => {
  // Staff read every program row (RLS lets them manage them): only her own enrollments make a
  // program hers, and the storefront fields of a program on sale come from storefront_programs().
  it("keeps the locked preview and the access mode of a program she has not bought", async () => {
    const rows: Record<string, unknown> = {
      program_offers: [{ id: "o2", program_id: "pg2", title: "Un bloque", price_mxn: "998.00", offer_price: "899.00", promo_until: "2026-12-31", periods: 1, access_months: 12 }],
      programs: [
        { id: "pg1", title: "Mujer Fuerte", months_per_period: 2, description_md: null, weeks_per_block: 4, access_from: null, access_mode: "months" },
        { id: "pg2", title: "Sistema de Fuerza Progresiva", months_per_period: 1, description_md: "Descripción", weeks_per_block: 8, access_from: null, access_mode: "months" },
      ],
      enrollments: [{ program_id: "pg1", starts_on: "2020-01-01", ends_on: null }],
      payment_settings: null,
      membership_plans: [],
      membership_prices: [],
    };
    const rpcs: Record<string, unknown> = {
      storefront_programs: [{ id: "pg2", title: "Sistema de Fuerza Progresiva", months_per_period: 1, description_md: "Descripción", access_from: "2027-01-15", access_mode: "progress", weeks_per_block: 8 }],
      storefront_program_preview: [
        { program_id: "pg2", block_position: 1, block_title: "Fuerza 01", block_goal_md: null, weeks_per_block: 8, week_position: 1, day_index: 1, day_title: "Tren inferior", week_published: true },
      ],
      next_purchasable_blocks: [{ program_id: "pg2", next_block: 1 }],
      program_block_counts: [{ program_id: "pg2", block_count: 6 }],
      program_outline: [{ period: 1, block_position: 1, block_title: "Semana 1", purchased: true, unlocked: true }],
      membership_plan_programs_on_sale: [],
    };
    const supabase = {
      from: (table: string) => {
        const result = { data: rows[table] ?? null, error: null };
        const chain: Record<string, unknown> = { then: (resolve: (value: unknown) => unknown) => resolve(result), maybeSingle: async () => result };
        for (const method of ["select", "eq", "gt", "order"]) chain[method] = () => chain;
        return chain;
      },
      rpc: async (name: string) => ({ data: rpcs[name] ?? null, error: null }),
    } as unknown as SupabaseClient;
    const { programs } = await createSupabaseEnrollmentRepository(supabase).readStorefront("staff-1");
    const bought = programs.find((program) => program.id === "pg1");
    expect(bought).toMatchObject({ outline: [{ period: 1, position: 1, title: "Semana 1", purchased: true, unlocked: true }], preview: [] });
    const onSale = programs.find((program) => program.id === "pg2");
    expect(onSale).toMatchObject({
      accessFrom: "2027-01-15",
      accessMode: "progress",
      weeksPerBlock: 8,
      outline: [],
      preview: [{ position: 1, title: "Fuerza 01", goal: null }],
    });
    expect(onSale?.preview[0]?.weeks).toHaveLength(8);
    expect(onSale?.preview[0]?.weeks[0]).toEqual({ position: 1, published: true, days: [{ index: 1, title: "Tren inferior" }] });
  });
});

describe("readStorefront for a student whose purchase starts later", () => {
  // odd/tasks/e27-strength-launch.md S4: RLS opens nothing of her waiting purchase, but she reads its row.
  it("carries the day her purchase starts, and no locked preview since she has bought the program", async () => {
    const rows: Record<string, unknown> = {
      program_offers: [],
      programs: [],
      enrollments: [
        { program_id: "pg1", starts_on: "2999-02-01", ends_on: null },
        { program_id: "pg1", starts_on: "2999-01-15", ends_on: null },
      ],
      payment_settings: null,
      membership_plans: [],
      membership_prices: [],
    };
    const rpcs: Record<string, unknown> = {
      storefront_programs: [{ id: "pg1", title: "Fuerza", months_per_period: 1, description_md: null, access_from: "2999-01-15", access_mode: "progress" }],
      storefront_program_preview: [
        { program_id: "pg1", block_position: 1, block_title: "Fuerza 01", block_goal_md: null, weeks_per_block: 1, week_position: 1, day_index: 1, day_title: "Tren inferior", week_published: true },
      ],
      next_purchasable_blocks: [{ program_id: "pg1", next_block: 2 }],
      program_block_counts: [{ program_id: "pg1", block_count: 2 }],
      membership_plan_programs_on_sale: [],
    };
    const supabase = {
      from: (table: string) => {
        const result = { data: rows[table] ?? null, error: null };
        const chain: Record<string, unknown> = { then: (resolve: (value: unknown) => unknown) => resolve(result), maybeSingle: async () => result };
        for (const method of ["select", "eq", "gt", "order"]) chain[method] = () => chain;
        return chain;
      },
      rpc: async (name: string) => ({ data: rpcs[name] ?? null, error: null }),
    } as unknown as SupabaseClient;
    const [program] = (await createSupabaseEnrollmentRepository(supabase).readStorefront("student-1")).programs;
    expect(program).toMatchObject({ accessFrom: "2999-01-15", accessMode: "progress", waitingFrom: "2999-01-15", outline: [], preview: [] });
  });

  it("reads only her own waiting purchases, since staff can read every student's enrollments", async () => {
    const filters: Array<[string, unknown]> = [];
    const supabase = {
      from: (table: string) => {
        const result = { data: table === "payment_settings" ? null : [], error: null };
        const chain: Record<string, unknown> = { then: (resolve: (value: unknown) => unknown) => resolve(result), maybeSingle: async () => result };
        for (const method of ["select", "gt", "order"]) chain[method] = () => chain;
        chain.eq = (column: string, value: unknown) => {
          if (table === "enrollments") filters.push([column, value]);
          return chain;
        };
        return chain;
      },
      rpc: async () => ({ data: [], error: null }),
    } as unknown as SupabaseClient;
    await createSupabaseEnrollmentRepository(supabase).readStorefront("student-1");
    expect(filters).toContainEqual(["user_id", "student-1"]);
  });
});

describe("readStorefront with many programs on sale", () => {
  it("asks the database a fixed number of times, not once per program", async () => {
    const ids = Array.from({ length: 40 }, (_, index) => `pg${index}`);
    const rows: Record<string, unknown> = {
      program_offers: ids.map((id) => ({ id: `o-${id}`, program_id: id, title: "Dos meses", price_mxn: "1500.00", offer_price: "1500.00", promo_until: null, periods: 1, access_months: 3 })),
      programs: [],
      payment_settings: null,
      membership_plans: [],
      membership_prices: [],
    };
    const rpcs: Record<string, unknown> = {
      storefront_programs: ids.map((id) => ({ id, title: `Programa ${id}`, months_per_period: 1 })),
      next_purchasable_blocks: ids.map((id) => ({ program_id: id, next_block: 1 })),
      program_block_counts: ids.map((id) => ({ program_id: id, block_count: 2 })),
      membership_plan_programs_on_sale: [],
    };
    const rpc = vi.fn(async (name: string) => ({ data: rpcs[name] ?? null, error: null }));
    const supabase = {
      from: (table: string) => {
        const result = { data: rows[table] ?? null, error: null };
        const chain: Record<string, unknown> = { then: (resolve: (value: unknown) => unknown) => resolve(result), maybeSingle: async () => result };
        for (const method of ["select", "eq", "gt", "order"]) chain[method] = () => chain;
        return chain;
      },
      rpc,
    } as unknown as SupabaseClient;
    const storefront = await createSupabaseEnrollmentRepository(supabase).readStorefront("student-1");
    expect(storefront.programs).toHaveLength(40);
    expect(storefront.programs.every((program) => program.nextBlock === 1 && program.blockCount === 2 && program.outline.length === 0)).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(5);
  });
});

describe("recordGuestCheckout", () => {
  it("calls record_guest_checkout with the parameter names its SQL signature declares", async () => {
    const { supabase, rpc } = fakeClient({});
    await createSupabaseEnrollmentRepository(supabase).recordGuestCheckout({
      sessionId: "cs_guest_1",
      email: "ana@correo.com",
      offerId: "offer-1",
      amountMxn: 899,
      paid: true,
    });
    expect(rpc).toHaveBeenCalledWith("record_guest_checkout", {
      p_session: "cs_guest_1",
      p_email: "ana@correo.com",
      p_offer: "offer-1",
      p_amount: 899,
      p_paid: true,
    });
  });
});
