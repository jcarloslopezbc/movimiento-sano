import { describe, expect, it } from "vitest";

import { finishedProgram, finishedTitle } from "./finished";

// odd/tasks/e27-strength-launch.md S7: what she finished, from the blocks she bought.
describe("finishedProgram", () => {
  it("is the whole program when she bought every block", () => {
    expect(finishedProgram([1, 2, 3], 3)).toEqual({ scope: "program", firstBlock: 1, lastBlock: 3, canBuyMore: false });
  });

  it("is the blocks she bought when part of the program is left to buy", () => {
    expect(finishedProgram([2, 1], 6)).toEqual({ scope: "blocks", firstBlock: 1, lastBlock: 2, canBuyMore: true });
  });

  it("is never the whole program while a block before the last one is not bought", () => {
    expect(finishedProgram([2, 3], 3)).toEqual({ scope: "blocks", firstBlock: 2, lastBlock: 3, canBuyMore: false });
  });
});

describe("finishedTitle", () => {
  it("names the program, one block or a range of blocks", () => {
    expect(finishedTitle({ scope: "program", firstBlock: 1, lastBlock: 6, canBuyMore: false }, "Sistema de Fuerza Progresiva")).toBe("Terminaste Sistema de Fuerza Progresiva");
    expect(finishedTitle({ scope: "blocks", firstBlock: 2, lastBlock: 2, canBuyMore: true }, "X")).toBe("Terminaste el bloque 2");
    expect(finishedTitle({ scope: "blocks", firstBlock: 1, lastBlock: 3, canBuyMore: true }, "X")).toBe("Terminaste los bloques 1 a 3");
  });
});
