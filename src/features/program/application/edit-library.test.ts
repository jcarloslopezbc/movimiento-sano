import { describe, expect, it, vi } from "vitest";

import type { LibraryCategory, LibraryItem } from "../domain/library";
import {
  createLibraryItem,
  deleteLibraryCategory,
  deleteLibraryItem,
  moveLibraryCategory,
  moveLibraryExercise,
  moveLibraryItem,
  saveLibraryCategory,
  updateLibraryItem,
} from "./edit-library";
import { fakeLibrary, fakeRepository, GUID, ready } from "./fake-repository.test-support";
import type { WriteOutcome } from "./ports";

const MOBILITY = "0b5f1a2e-7c3d-4a8e-9f10-2d4c6e8a0b12";
const fields = { categoryIds: [MOBILITY], level: "basic", bodyZones: "cadera, columna", conditions: "", whenToUseMd: "" };
const input = { categoryIds: [MOBILITY], level: "basic", bodyZones: ["cadera", "columna"], conditions: [], whenToUseMd: null };

function item(id: string, ...categories: Array<[string, number]>): LibraryItem {
  return {
    id,
    categories: categories.map(([categoryId, position]) => ({ categoryId, position })),
    level: null,
    bodyZones: [],
    conditions: [],
    whenToUseMd: null,
    video: { id: `v-${id}`, title: id, durationSeconds: null },
  };
}

describe("createLibraryItem", () => {
  it("registers the video read again from Bunny and creates the item with it", async () => {
    const repository = fakeRepository({ registerVideo: vi.fn(async () => ({ status: "ok", value: "v1" }) as WriteOutcome<string>) });
    const library = fakeLibrary();
    expect(await createLibraryItem(repository, library, fields, GUID)).toEqual({ status: "saved", id: "new-id" });
    expect(library.get).toHaveBeenCalledWith(GUID);
    expect(repository.registerVideo).toHaveBeenCalledWith({ providerId: GUID, libraryId: "79941", title: ready.title, durationSeconds: 330, thumbnailFileName: "thumbnail_a1.jpg" });
    expect(repository.createLibraryItem).toHaveBeenCalledWith(input, "v1");
  });

  it("reports every field problem, the missing video included, without asking Bunny", async () => {
    const library = fakeLibrary();
    const repository = fakeRepository();
    expect(await createLibraryItem(repository, library, {}, "")).toEqual({
      status: "invalid",
      errors: { categoryIds: "required", video: "required" },
    });
    expect(library.get).not.toHaveBeenCalled();
    expect(repository.createLibraryItem).not.toHaveBeenCalled();
  });

  it("refuses a video Bunny does not have or is still processing, and says when Bunny is not configured", async () => {
    expect(await createLibraryItem(fakeRepository(), fakeLibrary(), fields, "../x")).toEqual({ status: "video_not_found" });
    const processing = fakeLibrary({ get: vi.fn(async () => ({ status: "ok" as const, video: { ...ready, ready: false } })) });
    const repository = fakeRepository();
    expect(await createLibraryItem(repository, processing, fields, GUID)).toEqual({ status: "not_ready" });
    expect(repository.createLibraryItem).not.toHaveBeenCalled();
    expect(await createLibraryItem(fakeRepository(), null, fields, GUID)).toEqual({ status: "not_configured" });
  });

  it("reports storage failures", async () => {
    const repository = fakeRepository({ createLibraryItem: vi.fn(async () => ({ status: "forbidden" }) as WriteOutcome<string>) });
    expect(await createLibraryItem(repository, fakeLibrary(), fields, GUID)).toEqual({ status: "forbidden" });
  });
});

describe("updateLibraryItem", () => {
  it("saves the fields without touching the video", async () => {
    const repository = fakeRepository();
    expect(await updateLibraryItem(repository, fields, "l1")).toEqual({ status: "saved", id: "new-id" });
    expect(repository.updateLibraryItem).toHaveBeenCalledWith("l1", input);
  });

  it("reports invalid fields and an item deleted meanwhile", async () => {
    expect(await updateLibraryItem(fakeRepository(), { categoryIds: ["yoga"] }, "l1")).toEqual({
      status: "invalid",
      errors: { categoryIds: "invalid" },
    });
    const gone = fakeRepository({ updateLibraryItem: vi.fn(async () => ({ status: "not_found" }) as WriteOutcome<string>) });
    expect(await updateLibraryItem(gone, fields, "l1")).toEqual({ status: "not_found" });
  });
});

describe("deleteLibraryItem", () => {
  it("deletes by id", async () => {
    const repository = fakeRepository();
    expect(await deleteLibraryItem(repository, "l1")).toEqual({ status: "deleted" });
    expect(repository.deleteLibraryItem).toHaveBeenCalledWith("l1");
  });
});

describe("moveLibraryItem", () => {
  const stored = [item("m1", ["mob", 1]), item("h1", ["hyp", 1]), item("m3", ["mob", 3], ["hyp", 2]), item("m2", ["mob", 2])];

  it("renumbers only that category's items in the new order", async () => {
    const repository = fakeRepository({ listLibraryItems: vi.fn(async () => stored) });
    expect(await moveLibraryItem(repository, "mob", "m3", 0, ["m1", "m2", "m3"])).toEqual({ status: "moved" });
    expect(repository.setLibraryOrder).toHaveBeenCalledWith("mob", ["m3", "m1", "m2"]);
  });

  it("orders an item shared by two categories by its position in each one", async () => {
    const repository = fakeRepository({ listLibraryItems: vi.fn(async () => stored) });
    expect(await moveLibraryItem(repository, "hyp", "m3", 0, ["h1", "m3"])).toEqual({ status: "moved" });
    expect(repository.setLibraryOrder).toHaveBeenCalledWith("hyp", ["m3", "h1"]);
  });

  it("refuses as stale a move on a list that changed, or an item no longer in the category", async () => {
    const repository = fakeRepository({ listLibraryItems: vi.fn(async () => stored) });
    expect(await moveLibraryItem(repository, "mob", "m3", 0, ["m2", "m1", "m3"])).toEqual({ status: "stale" });
    expect(await moveLibraryItem(repository, "mob", "h1", 0)).toEqual({ status: "stale" });
    expect(repository.setLibraryOrder).not.toHaveBeenCalled();
  });

  it("reports a failed read of the library as unavailable instead of throwing", async () => {
    const repository = fakeRepository({
      listLibraryItems: vi.fn(async () => {
        throw new Error("Could not list the library");
      }),
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await moveLibraryItem(repository, "mob", "m1", 1)).toEqual({ status: "unavailable" });
    expect(repository.setLibraryOrder).not.toHaveBeenCalled();
  });

  it("refuses a target outside the list and reports a stale order from storage", async () => {
    const repository = fakeRepository({
      listLibraryItems: vi.fn(async () => stored),
      setLibraryOrder: vi.fn(async () => ({ status: "stale" }) as WriteOutcome),
    });
    expect(await moveLibraryItem(repository, "mob", "m1", 5)).toEqual({ status: "invalid_move" });
    expect(await moveLibraryItem(repository, "mob", "m1", 1)).toEqual({ status: "stale" });
  });
});

describe("moveLibraryExercise", () => {
  const links = [
    { exerciseId: "x2", categoryId: "mob", position: 2 },
    { exerciseId: "x1", categoryId: "mob", position: 1 },
    { exerciseId: "x9", categoryId: "hyp", position: 1 },
  ];

  it("renumbers only that category's exercises in the new order", async () => {
    const repository = fakeRepository({ listLibraryExercises: vi.fn(async () => links) });
    expect(await moveLibraryExercise(repository, "mob", "x2", 0, ["x1", "x2"])).toEqual({ status: "moved" });
    expect(repository.setLibraryExerciseOrder).toHaveBeenCalledWith("mob", ["x2", "x1"]);
  });

  it("refuses as stale a list that changed or an exercise that left the category", async () => {
    const repository = fakeRepository({ listLibraryExercises: vi.fn(async () => links) });
    expect(await moveLibraryExercise(repository, "mob", "x2", 0, ["x2", "x1"])).toEqual({ status: "stale" });
    expect(await moveLibraryExercise(repository, "mob", "x9", 0)).toEqual({ status: "stale" });
    expect(repository.setLibraryExerciseOrder).not.toHaveBeenCalled();
  });
});

describe("saveLibraryCategory", () => {
  it("creates a category with a trimmed name and renames one by id", async () => {
    const repository = fakeRepository();
    expect(await saveLibraryCategory(repository, { name: "  Fuerza " })).toEqual({ status: "saved", id: "new-id" });
    expect(repository.saveLibraryCategory).toHaveBeenCalledWith({ name: "Fuerza" }, undefined);
    await saveLibraryCategory(repository, { name: "Fuerza 2" }, "c1");
    expect(repository.saveLibraryCategory).toHaveBeenLastCalledWith({ name: "Fuerza 2" }, "c1");
  });

  it("requires a name and does not write without it", async () => {
    const repository = fakeRepository();
    expect(await saveLibraryCategory(repository, { name: " " })).toEqual({ status: "invalid", errors: { name: "required" } });
    expect(repository.saveLibraryCategory).not.toHaveBeenCalled();
  });

  it("reports a name already taken and a category deleted meanwhile", async () => {
    const taken = fakeRepository({ saveLibraryCategory: vi.fn(async () => ({ status: "conflict" }) as WriteOutcome<string>) });
    expect(await saveLibraryCategory(taken, { name: "Fuerza" })).toEqual({ status: "name_taken" });
    const gone = fakeRepository({ saveLibraryCategory: vi.fn(async () => ({ status: "not_found" }) as WriteOutcome<string>) });
    expect(await saveLibraryCategory(gone, { name: "Fuerza" }, "c1")).toEqual({ status: "not_found" });
  });
});

describe("deleteLibraryCategory", () => {
  it("deletes an empty category", async () => {
    const repository = fakeRepository();
    expect(await deleteLibraryCategory(repository, "c1")).toEqual({ status: "deleted" });
    expect(repository.deleteLibraryCategory).toHaveBeenCalledWith("c1");
  });

  it("refuses a category that still has videos or exercises", async () => {
    const repository = fakeRepository({ deleteLibraryCategory: vi.fn(async () => ({ status: "in_use" }) as WriteOutcome) });
    expect(await deleteLibraryCategory(repository, "c1")).toEqual({ status: "in_use" });
  });
});

describe("moveLibraryCategory", () => {
  const categories: LibraryCategory[] = [
    { id: "c1", name: "A", position: 1 },
    { id: "c2", name: "B", position: 2 },
    { id: "c3", name: "C", position: 3 },
  ];

  it("renumbers the categories in the new order", async () => {
    const repository = fakeRepository({ listLibraryCategories: vi.fn(async () => categories) });
    expect(await moveLibraryCategory(repository, "c3", 0, ["c1", "c2", "c3"])).toEqual({ status: "moved" });
    expect(repository.setLibraryCategoryOrder).toHaveBeenCalledWith(["c3", "c1", "c2"]);
  });

  it("refuses a stale list, an unknown category and a target outside the list", async () => {
    const repository = fakeRepository({ listLibraryCategories: vi.fn(async () => categories) });
    expect(await moveLibraryCategory(repository, "c3", 0, ["c2", "c1", "c3"])).toEqual({ status: "stale" });
    expect(await moveLibraryCategory(repository, "zz", 0)).toEqual({ status: "stale" });
    expect(await moveLibraryCategory(repository, "c1", 7)).toEqual({ status: "invalid_move" });
    expect(repository.setLibraryCategoryOrder).not.toHaveBeenCalled();
  });

  it("reports a failed read as unavailable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = fakeRepository({
      listLibraryCategories: vi.fn(async () => {
        throw new Error("down");
      }),
    });
    expect(await moveLibraryCategory(repository, "c1", 1)).toEqual({ status: "unavailable" });
  });
});
