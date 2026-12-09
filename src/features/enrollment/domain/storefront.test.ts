import { describe, expect, it } from "vitest";

import { blockStatusLabel, formatPrice, presentOffer, transferRefusalMessage } from "./storefront";

describe("formatPrice", () => {
  it("shows pesos with thousands separators and two decimals", () => {
    expect(formatPrice(1999.9)).toBe("$1,999.90");
    expect(formatPrice(0)).toBe("$0.00");
    expect(formatPrice(990)).toBe("$990.00");
  });
});

describe("presentOffer", () => {
  it("counts the program's blocks before her first purchase, when her outline is still empty", () => {
    const firstTime = { id: "p", title: "Mujer Fuerte", monthsPerPeriod: 1, nextBlock: 1, offers: [], blockCount: 2, outline: [] };
    expect(presentOffer({ ...base, periods: null }, firstTime).includes).toBe("2 bloques (del 1 al 2)");
  });

  const base = { id: "o1", title: "Dos meses", priceMxn: 1500, periods: 1 as number | null, accessMonths: 6 };

  it("counts the blocks of the periods from her next block", () => {
    const view = presentOffer({ ...base, periods: 2 }, { monthsPerPeriod: 2, nextBlock: 3, blockCount: 12 });
    expect(view).toEqual({ price: "$1,500.00", includes: "4 bloques (del 3 al 6)", access: "Acceso por 6 meses" });
  });

  it("stops at block 12 when the periods run past the end of the program", () => {
    expect(presentOffer({ ...base, periods: 3 }, { monthsPerPeriod: 2, nextBlock: 9, blockCount: 12 }).includes).toBe("4 bloques (del 9 al 12)");
  });

  it("sells every remaining block when the offer has no periods", () => {
    expect(presentOffer({ ...base, periods: null }, { monthsPerPeriod: 2, nextBlock: 1, blockCount: 12 }).includes).toBe("12 bloques (del 1 al 12)");
    expect(presentOffer({ ...base, periods: null }, { monthsPerPeriod: null, nextBlock: 5, blockCount: 12 }).includes).toBe("8 bloques (del 5 al 12)");
  });

  it("counts the full offer to the program's real last block, not to 12", () => {
    expect(presentOffer({ ...base, periods: null }, { monthsPerPeriod: 2, nextBlock: 1, blockCount: 2 }).includes).toBe("2 bloques (del 1 al 2)");
    expect(presentOffer({ ...base, periods: null }, { monthsPerPeriod: 2, nextBlock: 1, blockCount: 14 }).includes).toBe("14 bloques (del 1 al 14)");
  });

  it("clamps a period offer to the program's real last block", () => {
    expect(presentOffer({ ...base, periods: 3 }, { monthsPerPeriod: 2, nextBlock: 1, blockCount: 2 }).includes).toBe("2 bloques (del 1 al 2)");
    expect(presentOffer({ ...base, periods: 1 }, { monthsPerPeriod: 1, nextBlock: 2, blockCount: 2 }).includes).toBe("1 bloque (el 2)");
  });

  it("speaks of one block and one month in the singular", () => {
    const view = presentOffer({ ...base, periods: 1, accessMonths: 1 }, { monthsPerPeriod: 1, nextBlock: 12, blockCount: 12 });
    expect(view.includes).toBe("1 bloque (el 12)");
    expect(view.access).toBe("Acceso por 1 mes");
  });

  it("names the periods when the months per period are unknown", () => {
    expect(presentOffer({ ...base, periods: 2 }, { monthsPerPeriod: null, nextBlock: 1, blockCount: 12 }).includes).toBe("2 periodos del programa");
    expect(presentOffer({ ...base, periods: 1 }, { monthsPerPeriod: null, nextBlock: 1, blockCount: 12 }).includes).toBe("1 periodo del programa");
  });

  it("has nothing included when nothing is left to buy", () => {
    expect(presentOffer(base, { monthsPerPeriod: 2, nextBlock: null, blockCount: 12 }).includes).toBeNull();
  });
});

describe("blockStatusLabel", () => {
  it("tells bought and open, bought and waiting, and not bought", () => {
    expect(blockStatusLabel({ purchased: true, unlocked: true })).toBe("Disponible");
    expect(blockStatusLabel({ purchased: true, unlocked: false })).toBe("Comprado, se abre pronto");
    expect(blockStatusLabel({ purchased: false, unlocked: false })).toBe("Sin comprar");
  });
});

describe("transferRefusalMessage", () => {
  it("explains each refusal in Spanish", () => {
    expect(transferRefusalMessage("disabled")).toMatch(/transferencia/i);
    expect(transferRefusalMessage("not_on_sale")).toMatch(/ya no está a la venta/);
    expect(transferRefusalMessage("nothing_to_buy")).toMatch(/ya compraste/i);
    expect(transferRefusalMessage("unauthenticated")).toMatch(/inicia sesión/i);
    expect(transferRefusalMessage("unavailable")).toMatch(/inténtalo/i);
  });
});
