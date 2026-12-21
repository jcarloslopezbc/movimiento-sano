import { describe, expect, it } from "vitest";

import { accessNotice, blockLabel, blockStatusLabel, buildPreview, dayLabel, formatPrice, pendingTransferStartNote, presentOffer, previewSummary, transferRefusalMessage, weekLabel } from "./storefront";

describe("formatPrice", () => {
  it("shows pesos with thousands separators and two decimals", () => {
    expect(formatPrice(1999.9)).toBe("$1,999.90");
    expect(formatPrice(0)).toBe("$0.00");
    expect(formatPrice(990)).toBe("$990.00");
  });
});

describe("presentOffer", () => {
  it("counts the program's blocks before her first purchase, when her outline is still empty", () => {
    const firstTime = { id: "p", title: "Mujer Fuerte", monthsPerPeriod: 1, nextBlock: 1, offers: [], blockCount: 2, outline: [], description: null, preview: [], accessFrom: null, waitingFrom: null };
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

  // odd/tasks/e27-strength-launch.md S5
  it("shows the regular price and the last day while a launch price is in force, and nothing extra otherwise", () => {
    const context = { monthsPerPeriod: 2, nextBlock: 1, blockCount: 12 };
    const launching = presentOffer({ ...base, priceMxn: 899, launch: { regularPriceMxn: 998, until: "2026-12-31" } }, context);
    expect(launching.price).toBe("$899.00");
    expect(launching.regularPrice).toBe("$998.00");
    expect(launching.launchNote).toBe("Precio de lanzamiento hasta el jueves 31 de diciembre de 2026");
    const regular = presentOffer({ ...base, priceMxn: 998 }, context);
    expect(regular).not.toHaveProperty("regularPrice");
    expect(regular).not.toHaveProperty("launchNote");
  });

  // odd/tasks/e27-strength-launch.md S7
  it("says a progress program's access is by progress instead of counting months", () => {
    const view = presentOffer(base, { monthsPerPeriod: 1, nextBlock: 1, blockCount: 6, accessMode: "progress" });
    expect(view.access).toBe("Acceso por avance: entrena a tu ritmo; al terminar conservas tus rutinas para consultarlas.");
    expect(presentOffer(base, { monthsPerPeriod: 1, nextBlock: 1, blockCount: 6, accessMode: "months" }).access).toBe("Acceso por 6 meses");
  });

  it("has nothing included when nothing is left to buy", () => {
    expect(presentOffer(base, { monthsPerPeriod: 2, nextBlock: null, blockCount: 12 }).includes).toBeNull();
  });

  // odd/tasks/e27-strength-launch.md S5: the price says how many weeks a block includes and the total.
  it("tells how many weeks a block includes and how many in total when the block length is known", () => {
    const context = { monthsPerPeriod: 1, nextBlock: 1, blockCount: 6, weeksPerBlock: 8 };
    expect(presentOffer({ ...base, periods: 1 }, context).includes).toBe("1 bloque (el 1) de 8 semanas · 8 semanas en total");
    expect(presentOffer({ ...base, periods: null }, context).includes).toBe("6 bloques (del 1 al 6) de 8 semanas · 48 semanas en total");
    expect(presentOffer({ ...base, periods: 2 }, { monthsPerPeriod: 2, nextBlock: 3, blockCount: 12, weeksPerBlock: 4 }).includes).toBe("4 bloques (del 3 al 6) de 4 semanas · 16 semanas en total");
    expect(presentOffer({ ...base, periods: null }, { monthsPerPeriod: 2, nextBlock: 5, blockCount: 12, weeksPerBlock: 1 }).includes).toBe("8 bloques (del 5 al 12) de 1 semana · 8 semanas en total");
  });
});

describe("previewSummary", () => {
  const block = (position: number, weeks: number, daysPerWeek: number) => ({
    position,
    title: `Fuerza 0${position}`,
    goal: null,
    weeks: Array.from({ length: weeks }, (_, index) => ({
      position: index + 1,
      published: index === 0,
      days: Array.from({ length: daysPerWeek }, (_, day) => ({ index: day + 1, title: "Día" })),
    })),
  });

  it("sums up the blocks, the weeks of each block and the days of a week", () => {
    expect(previewSummary([block(1, 8, 4), block(2, 8, 4)])).toBe("2 bloques · 8 semanas por bloque · 4 días por semana");
    expect(previewSummary([block(1, 4, 1)])).toBe("1 bloque · 4 semanas por bloque · 1 día por semana");
  });

  it("leaves out the days while no week has days yet", () => {
    expect(previewSummary([block(1, 4, 0)])).toBe("1 bloque · 4 semanas por bloque");
  });

  it("has nothing to sum up without blocks", () => {
    expect(previewSummary([])).toBeNull();
  });
});

describe("blockLabel and weekLabel", () => {
  const weeks = [
    { position: 1, published: true, days: [{ index: 1, title: "Tren inferior" }] },
    { position: 2, published: false, days: [] },
  ];

  it("names a block with the weeks it lasts and a week with its days or Próximamente", () => {
    expect(blockLabel({ position: 1, title: "Fuerza 01", goal: null, weeks })).toBe("Bloque 1: Fuerza 01 · 2 semanas");
    expect(weekLabel(weeks[0]!)).toBe("Semana 1");
    expect(weekLabel(weeks[1]!)).toBe("Semana 2 · Próximamente");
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

describe("buildPreview", () => {
  const row = { program_id: "p", block_position: 1, block_title: "Fuerza 01", block_goal_md: "Estímulo inicial", weeks_per_block: 3, week_published: true };

  it("lists every week of the block and each day under its week, in order", () => {
    const blocks = buildPreview([
      { ...row, week_position: 1, day_index: 1, day_title: "Tren inferior" },
      { ...row, week_position: 1, day_index: 2, day_title: "Tren superior y core" },
      { ...row, week_position: 3, day_index: 1, day_title: "Tren inferior" },
      { ...row, block_position: 2, block_title: "Fuerza 02", block_goal_md: null, week_position: null, day_index: null, day_title: null },
    ]);
    expect(blocks).toEqual([
      {
        position: 1,
        title: "Fuerza 01",
        goal: "Estímulo inicial",
        weeks: [
          { position: 1, published: true, days: [{ index: 1, title: "Tren inferior" }, { index: 2, title: "Tren superior y core" }] },
          { position: 2, published: true, days: [] },
          { position: 3, published: true, days: [{ index: 1, title: "Tren inferior" }] },
        ],
      },
      { position: 2, title: "Fuerza 02", goal: null, weeks: [{ position: 1, published: true, days: [] }, { position: 2, published: true, days: [] }, { position: 3, published: true, days: [] }] },
    ]);
  });

  it("marks a week that is not published, with no days, so the storefront says Próximamente", () => {
    const blocks = buildPreview([
      { ...row, week_position: 1, day_index: 1, day_title: "Tren inferior" },
      { ...row, week_position: 2, day_index: null, day_title: null, week_published: false },
    ]);
    expect(blocks[0]?.weeks).toEqual([
      { position: 1, published: true, days: [{ index: 1, title: "Tren inferior" }] },
      { position: 2, published: false, days: [] },
      { position: 3, published: true, days: [] },
    ]);
  });

  it("returns nothing for no rows", () => {
    expect(buildPreview([])).toEqual([]);
  });
});

describe("dayLabel", () => {
  it("joins the day number and its name", () => {
    expect(dayLabel({ index: 2, title: "Tren superior y core" })).toBe("Día 2 · Tren superior y core");
  });
});

// odd/tasks/e27-strength-launch.md S4: what the program card says about the start of access.
describe("accessNotice", () => {
  const today = "2026-12-21";

  it("tells everyone the access date while it is ahead", () => {
    expect(accessNotice({ accessFrom: "2027-01-15", waitingFrom: null }, today)).toBe("Acceso a partir del viernes 15 de enero de 2027");
  });

  it("says nothing without a date, or once the date is today or past", () => {
    expect(accessNotice({ accessFrom: null, waitingFrom: null }, today)).toBeNull();
    expect(accessNotice({ accessFrom: "2026-12-21", waitingFrom: null }, today)).toBeNull();
    expect(accessNotice({ accessFrom: "2026-12-01", waitingFrom: null }, today)).toBeNull();
  });

  it("tells a buyer who waits for the start when her purchase starts, instead of the program's date", () => {
    expect(accessNotice({ accessFrom: "2027-01-15", waitingFrom: "2027-01-15" }, today)).toBe("Tu compra empieza el viernes 15 de enero de 2027");
  });

  it("ignores a waiting purchase that has already started", () => {
    expect(accessNotice({ accessFrom: null, waitingFrom: "2026-12-21" }, today)).toBeNull();
  });
});

describe("pendingTransferStartNote", () => {
  // A transfer confirmed after the access date opens on the day it is confirmed (grant_payment starts on the later day).
  it("names the access date and the confirmation day, whichever comes later", () => {
    expect(pendingTransferStartNote("2027-01-15")).toBe("Tu programa empieza el viernes 15 de enero de 2027, o el día que confirmemos tu transferencia si es después.");
  });
});
