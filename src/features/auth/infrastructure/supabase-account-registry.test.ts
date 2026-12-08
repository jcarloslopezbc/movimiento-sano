import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { createSupabaseAccountRegistry } = await import("./supabase-account-registry");

function fakeAdmin(error: { code?: string; status?: number; message?: string } | null) {
  const createUser = vi.fn(async () => ({ data: { user: error ? null : { id: "u1" } }, error }));
  return { client: { auth: { admin: { createUser } } } as never, createUser };
}

describe("createSupabaseAccountRegistry", () => {
  it("creates a confirmed account with her name as display name", async () => {
    const { client, createUser } = fakeAdmin(null);
    expect(await createSupabaseAccountRegistry(client).createAccount("ana@correo.com", "Ana")).toBe("created");
    expect(createUser).toHaveBeenCalledWith({ email: "ana@correo.com", email_confirm: true, user_metadata: { display_name: "Ana" } });
  });

  it("reads an email that is already registered as exists", async () => {
    expect(await createSupabaseAccountRegistry(fakeAdmin({ code: "email_exists", status: 422 }).client).createAccount("a@b.co", "A")).toBe("exists");
  });

  it("reports any other failure as unavailable without logging the email", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await createSupabaseAccountRegistry(fakeAdmin({ code: "unexpected_failure", status: 500 }).client).createAccount("a@b.co", "A")).toBe("unavailable");
    expect(JSON.stringify(log.mock.calls)).not.toContain("a@b.co");
  });
});
