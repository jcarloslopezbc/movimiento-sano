import { describe, expect, it, vi } from "vitest";

import { addHabit, type HabitAdminRepository, updateHabit } from "./manage-habits";

function repository(): HabitAdminRepository {
  return { allHabits: vi.fn(async () => []), add: vi.fn(async () => undefined), update: vi.fn(async () => undefined) };
}

// odd/tasks/e14-wix-parity.md S4: staff keep the habit list.
describe("addHabit", () => {
  it("adds a trimmed title at the end of the list", async () => {
    const repo = repository();
    expect(await addHabit(repo, { title: "  Estirar 10 minutos " })).toEqual({ status: "saved" });
    expect(repo.add).toHaveBeenCalledWith("Estirar 10 minutos");
  });

  it("refuses a blank title or one over 80 characters", async () => {
    const repo = repository();
    expect(await addHabit(repo, { title: "   " })).toEqual({ status: "invalid", message: "Escribe el hábito (máximo 80 caracteres)." });
    expect(await addHabit(repo, { title: "x".repeat(81) })).toEqual({ status: "invalid", message: "Escribe el hábito (máximo 80 caracteres)." });
    expect(repo.add).not.toHaveBeenCalled();
  });
});

describe("updateHabit", () => {
  it("renames a habit and turns it on or off", async () => {
    const repo = repository();
    expect(await updateHabit(repo, { id: "h-1", title: "Tomar el sol 15 min", isActive: false })).toEqual({ status: "saved" });
    expect(repo.update).toHaveBeenCalledWith("h-1", { title: "Tomar el sol 15 min", isActive: false });
    expect(await updateHabit(repo, { id: "h-1", title: "", isActive: true })).toMatchObject({ status: "invalid" });
  });
});
