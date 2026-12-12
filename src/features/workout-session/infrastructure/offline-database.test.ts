import { describe, expect, it } from "vitest";

import { createOutdatedSignal, offlineConnection } from "./offline-database";

// A minimal IndexedDB factory: each open() is answered by the test.
function stubFactory() {
  const opens: { request: { result?: unknown; error?: unknown; onsuccess?: () => void; onerror?: () => void; onupgradeneeded?: () => void } }[] = [];
  const factory = {
    open: () => {
      const request = {};
      opens.push({ request });
      return request;
    },
  } as unknown as IDBFactory;
  const database = () => ({ objectStoreNames: { contains: () => true }, close: () => undefined }) as unknown as IDBDatabase & { onversionchange: ((event: { newVersion: number | null }) => void) | null };
  return { factory, opens, database };
}

// odd/tasks/e20-offline-today.md L25: a tab running an older version of the app learns that the
// phone's database moved on, instead of failing to save in silence.
describe("offlineConnection", () => {
  it("marks the app outdated when another tab upgrades the database", async () => {
    const { factory, opens, database } = stubFactory();
    const outdated = createOutdatedSignal();
    const connect = offlineConnection(factory, outdated);
    const pending = connect();
    const db = database();
    opens[0]!.request.result = db;
    opens[0]!.request.onsuccess!();
    await pending;
    db.onversionchange!({ newVersion: 99 });
    expect(outdated.isOutdated()).toBe(true);
  });

  it("does not mark it outdated when the database is deleted on sign-out", async () => {
    const { factory, opens, database } = stubFactory();
    const outdated = createOutdatedSignal();
    const pending = offlineConnection(factory, outdated)();
    const db = database();
    opens[0]!.request.result = db;
    opens[0]!.request.onsuccess!();
    await pending;
    db.onversionchange!({ newVersion: null });
    expect(outdated.isOutdated()).toBe(false);
  });

  it("marks it outdated when the database is already newer than this version of the app", async () => {
    const { factory, opens } = stubFactory();
    const outdated = createOutdatedSignal();
    const pending = offlineConnection(factory, outdated)();
    opens[0]!.request.error = new DOMException("newer", "VersionError");
    opens[0]!.request.onerror!();
    await expect(pending).rejects.toThrow("newer");
    expect(outdated.isOutdated()).toBe(true);
  });

  it("tells its listeners once", () => {
    const outdated = createOutdatedSignal();
    let calls = 0;
    outdated.subscribe(() => calls++);
    outdated.mark();
    outdated.mark();
    expect(calls).toBe(1);
  });
});
