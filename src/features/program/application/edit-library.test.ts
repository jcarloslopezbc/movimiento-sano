import { describe, expect, it, vi } from "vitest";

import type { LibraryItem } from "../domain/library";
import { createLibraryItem, deleteLibraryItem, moveLibraryItem, updateLibraryItem } from "./edit-library";
import { fakeLibrary, fakeRepository, GUID, ready } from "./fake-repository.test-support";
import type { WriteOutcome } from "./ports";

const fields = { category: "mobility", level: "basic", bodyZones: "cadera, columna", conditions: "", whenToUseMd: "" };
const input = { category: "mobility", level: "basic", bodyZones: ["cadera", "columna"], conditions: [], whenToUseMd: null };

function item(id: string, category: LibraryItem["category"], position: number): LibraryItem {
  return {
    id,
    category,
    position,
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
    expect(await createLibraryItem(repository, library, { category: "" }, "")).toEqual({
      status: "invalid",
      errors: { category: "required", video: "required" },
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
    expect(await updateLibraryItem(fakeRepository(), { category: "yoga" }, "l1")).toEqual({
      status: "invalid",
      errors: { category: "invalid" },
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
  const stored = [item("m1", "mobility", 1), item("h1", "hypopressive", 1), item("m2", "mobility", 2), item("m3", "mobility", 3)];

  it("renumbers only the item's category in the new order", async () => {
    const repository = fakeRepository({ listLibraryItems: vi.fn(async () => stored) });
    expect(await moveLibraryItem(repository, "mobility", "m3", 0, ["m1", "m2", "m3"])).toEqual({ status: "moved" });
    expect(repository.setLibraryOrder).toHaveBeenCalledWith("mobility", ["m3", "m1", "m2"]);
  });

  it("refuses as stale a move on a list that changed, or an item no longer in the category", async () => {
    const repository = fakeRepository({ listLibraryItems: vi.fn(async () => stored) });
    expect(await moveLibraryItem(repository, "mobility", "m3", 0, ["m2", "m1", "m3"])).toEqual({ status: "stale" });
    expect(await moveLibraryItem(repository, "mobility", "h1", 0)).toEqual({ status: "stale" });
    expect(repository.setLibraryOrder).not.toHaveBeenCalled();
  });

  it("reports a failed read of the library as unavailable instead of throwing", async () => {
    const repository = fakeRepository({
      listLibraryItems: vi.fn(async () => {
        throw new Error("Could not list the library");
      }),
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await moveLibraryItem(repository, "mobility", "m1", 1)).toEqual({ status: "unavailable" });
    expect(repository.setLibraryOrder).not.toHaveBeenCalled();
  });

  it("refuses a target outside the list and reports a stale order from storage", async () => {
    const repository = fakeRepository({
      listLibraryItems: vi.fn(async () => stored),
      setLibraryOrder: vi.fn(async () => ({ status: "stale" }) as WriteOutcome),
    });
    expect(await moveLibraryItem(repository, "mobility", "m1", 5)).toEqual({ status: "invalid_move" });
    expect(await moveLibraryItem(repository, "mobility", "m1", 1)).toEqual({ status: "stale" });
  });
});
