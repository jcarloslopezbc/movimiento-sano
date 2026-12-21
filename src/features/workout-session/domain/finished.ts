import type { FinishedProgram } from "./workout";

// What she finished in a program sold by progress (odd/tasks/e27-strength-launch.md S7), from the blocks
// her enrollments bought: the whole program when she bought every block, else the blocks she bought.
// `canBuyMore`: blocks are left after the last one she bought, so the next purchase reopens logging.
export function finishedProgram(purchasedBlocks: readonly number[], blockCount: number): FinishedProgram {
  const firstBlock = Math.min(...purchasedBlocks);
  const lastBlock = Math.max(...purchasedBlocks);
  const whole = firstBlock === 1 && lastBlock >= blockCount;
  return { scope: whole ? "program" : "blocks", firstBlock, lastBlock, canBuyMore: lastBlock < blockCount };
}

export function finishedTitle(finished: FinishedProgram, programTitle: string): string {
  if (finished.scope === "program") return `Terminaste ${programTitle}`;
  return finished.firstBlock === finished.lastBlock ? `Terminaste el bloque ${finished.firstBlock}` : `Terminaste los bloques ${finished.firstBlock} a ${finished.lastBlock}`;
}
