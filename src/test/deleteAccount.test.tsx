/**
 * Deleting your own account from Team settings: the database decides and
 * deletes (delete_my_account), then the Clerk sign-in goes, the browser
 * forgets its cached data, and the person is signed out. A refusal from the
 * database — an organisation left without an owner — stops it all, with the
 * reason shown.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  deleteClerkAccount: vi.fn(),
  signOut: vi.fn(),
  clearAllCachedAppData: vi.fn(),
  toasts: [] as Array<{ title: string; description?: string; variant?: string }>,
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc } }));
vi.mock("@/lib/clerkBridge", () => ({ deleteClerkAccount: h.deleteClerkAccount }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ signOut: h.signOut }) }));
vi.mock("@/store/appDataCache", () => ({ clearAllCachedAppData: h.clearAllCachedAppData }));
vi.mock("@/hooks/use-toast", () => ({
  toast: (t: { title: string; description?: string; variant?: string }) => {
    h.toasts.push(t);
    return { id: "t", dismiss: () => {}, update: () => {} };
  },
}));

import { DeleteAccountCard, CONFIRM_WORD } from "@/components/DeleteAccountCard";

function renderCard() {
  render(
    <MemoryRouter initialEntries={["/settings/team"]}>
      <Routes>
        <Route path="/settings/team" element={<DeleteAccountCard />} />
        <Route path="/" element={<p>Home page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

function openAndConfirm(word = CONFIRM_WORD) {
  fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
  fireEvent.change(screen.getByLabelText("Confirm account deletion"), { target: { value: word } });
  return screen.getByRole("button", { name: "Delete my account" });
}

beforeEach(() => {
  h.rpc.mockReset().mockImplementation(async (name: string) =>
    name === "empty_my_account" ? { data: 0, error: null } : { data: { deleted_organizations: [] }, error: null },
  );
  h.deleteClerkAccount.mockReset().mockResolvedValue(undefined);
  h.signOut.mockReset().mockResolvedValue(undefined);
  h.clearAllCachedAppData.mockReset().mockResolvedValue(undefined);
  h.toasts.length = 0;
  localStorage.setItem("activeOrgId", "org-1");
});

describe("deleting your own account", () => {
  it("asks for the word first", () => {
    renderCard();
    expect(openAndConfirm("nope")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Confirm account deletion"), { target: { value: " Delete " } });
    expect(screen.getByRole("button", { name: "Delete my account" })).toBeEnabled();
  });

  it("deletes the data, then the sign-in, forgets this browser's copy, and signs out", async () => {
    renderCard();
    fireEvent.click(openAndConfirm());
    await screen.findByText("Home page");

    expect(h.rpc).toHaveBeenCalledWith("delete_my_account");
    expect(h.deleteClerkAccount).toHaveBeenCalledTimes(1);
    expect(h.rpc.mock.invocationCallOrder[0]).toBeLessThan(h.deleteClerkAccount.mock.invocationCallOrder[0]);
    expect(h.clearAllCachedAppData).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("activeOrgId")).toBeNull();
    expect(h.signOut).toHaveBeenCalledTimes(1);
    expect(h.toasts).toEqual([expect.objectContaining({ title: "Your account is deleted" })]);
  });

  it("empties the account a batch at a time before deleting it", async () => {
    const left = [500, 250, 0];
    h.rpc.mockImplementation(async (name: string) =>
      name === "empty_my_account" ? { data: left.shift(), error: null } : { data: { deleted_organizations: [] }, error: null },
    );
    renderCard();
    fireEvent.click(openAndConfirm());
    await screen.findByText("Home page");
    expect(h.rpc.mock.calls.map(([n]) => n)).toEqual(["empty_my_account", "empty_my_account", "empty_my_account", "delete_my_account"]);
  });

  it("stops when emptying is refused, before deleting anything else", async () => {
    h.rpc.mockImplementation(async (name: string) =>
      name === "empty_my_account"
        ? { data: null, error: { message: 'You are the only owner of "Acme". Make another member an owner first.' } }
        : { data: { deleted_organizations: [] }, error: null },
    );
    renderCard();
    fireEvent.click(openAndConfirm());
    await waitFor(() => expect(h.toasts).toHaveLength(1));
    expect(h.toasts[0]).toMatchObject({ title: "Your account was not deleted", variant: "destructive" });
    expect(h.rpc).not.toHaveBeenCalledWith("delete_my_account");
    expect(h.deleteClerkAccount).not.toHaveBeenCalled();
  });

  it("stops at the database's refusal, and says why", async () => {
    h.rpc.mockResolvedValue({
      data: null,
      error: { message: 'You are the only owner of "Acme". Make another member an owner first.' },
    });
    renderCard();
    fireEvent.click(openAndConfirm());
    await waitFor(() => expect(h.toasts).toHaveLength(1));

    expect(h.toasts[0]).toMatchObject({
      title: "Your account was not deleted",
      description: 'You are the only owner of "Acme". Make another member an owner first.',
      variant: "destructive",
    });
    expect(h.deleteClerkAccount).not.toHaveBeenCalled();
    expect(h.signOut).not.toHaveBeenCalled();
    expect(localStorage.getItem("activeOrgId")).toBe("org-1");
    expect(screen.queryByText("Home page")).toBeNull();
  });

  it("still signs out when Clerk keeps the sign-in, and says whom to ask", async () => {
    h.deleteClerkAccount.mockRejectedValue(new Error("not allowed"));
    renderCard();
    fireEvent.click(openAndConfirm());
    await screen.findByText("Home page");

    expect(h.signOut).toHaveBeenCalledTimes(1);
    expect(h.toasts[0].title).toBe("Your data is deleted, but not your sign-in");
    expect(h.toasts[0].description).toContain("not allowed");
    expect(h.toasts[0].description).toContain("@");
  });
});

describe("in the database (migration 20261221115000)", () => {
  const sql = readFileSync(join(process.cwd(), "supabase", "migrations", "20261221115000_delete_account_in_batches.sql"), "utf8");
  const body = (name: string) => sql.slice(sql.indexOf(`FUNCTION public.${name}(`), sql.indexOf("$function$;", sql.indexOf(`FUNCTION public.${name}(`)));

  it("refuses both steps for the same reasons, a superuser read from the profile itself", () => {
    expect(body("empty_my_account")).toContain("public.account_deletion_organizations(public.current_user_id())");
    expect(body("delete_my_account")).toContain("public.account_deletion_organizations(_me)");
    // Through is_superuser a password-only session would not count.
    expect(body("account_deletion_organizations")).toMatch(/SELECT p\.is_superuser FROM public\.profiles p WHERE p\.id = _me/);
    expect(body("account_deletion_organizations")).not.toContain("public.is_superuser(");
  });

  it("empties only the organisations that go with the account, a capped batch at a time", () => {
    expect(body("empty_my_account")).toMatch(/w\.organization_id = ANY\(_orgs\)/);
    expect(body("empty_my_account")).toMatch(/least\(coalesce\(_batch, 250\), 1000\)/);
  });

  it("leaves the checks to the two functions, and the steps to signed-in users", () => {
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.account_deletion_organizations\(uuid\) FROM PUBLIC, anon, authenticated;/);
    expect(sql).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.account_deletion_organizations/);
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.empty_my_account\(integer\) FROM PUBLIC, anon;/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.empty_my_account\(integer\) TO authenticated;/);
  });
});
