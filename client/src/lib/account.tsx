import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserRound } from "lucide-react";

export type AccountUser = { id: string; email: string; plan: "free" | "plus"; status: string | null; hasCustomer: boolean };
export type Me = { accounts: boolean; billing: boolean; user: AccountUser | null };
type Reply = { ok: boolean; status: number; data: Record<string, any> };

async function send(path: string, body?: unknown): Promise<Reply> {
  try {
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
    let data: Record<string, any> = {};
    try { data = await res.json(); } catch { /* empty body */ }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: { error: "Could not reach the server. Check your connection." } };
  }
}
export const accountApi = {
  requestLink: (email: string) => send("/api/auth/request", { email }),
  verify: (token: string) => send("/api/auth/verify", { token }),
  logout: () => send("/api/auth/logout"),
  checkout: (interval: "month" | "year") => send("/api/billing/checkout", { interval }),
  portal: () => send("/api/billing/portal"),
  remove: () => send("/api/auth/delete", { confirm: true }),
};

export function useAccount() {
  const qc = useQueryClient();
  const q = useQuery<Me>({ queryKey: ["/api/auth/me"], queryFn: async () => (await fetch("/api/auth/me")).json(), staleTime: 60_000, retry: false });
  return { me: q.data, loading: q.isLoading, refresh: () => qc.invalidateQueries({ queryKey: ["/api/auth/me"] }) };
}

/** Header link. Renders nothing unless the deployment has accounts switched on. */
export function AccountButton() {
  const { me } = useAccount();
  if (!me?.accounts) return null;
  return (
    <a className="account-btn" href="#/account" data-testid="account-button" aria-label={me.user ? `Account: ${me.user.email}` : "Sign in"}>
      <UserRound size={16} aria-hidden="true" />
      <span>{me.user ? (me.user.plan === "plus" ? "Plus" : "Account") : "Sign in"}</span>
    </a>
  );
}
