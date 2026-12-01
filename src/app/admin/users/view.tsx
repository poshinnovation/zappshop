"use client";

import { KeyRound, Lock, Search, ShieldCheck, Unlock } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, errMsg, Input, PageHeader, Spinner, toast } from "@/components/ui";
import { adminListProfiles, adminListStores, adminSetUserStatus, sendPasswordReset } from "@/lib/api";
import { IS_DEMO } from "@/lib/config";
import { useAsync } from "@/lib/hooks";
import { timeAgo } from "@/lib/utils";

export default function AdminUsers() {
  const { data, reload } = useAsync(async () => {
    const [profiles, stores] = await Promise.all([adminListProfiles(), adminListStores()]);
    return { profiles, stores };
  });
  const [q, setQ] = useState("");
  if (!data) return <Spinner />;
  const list = data.profiles.filter((p) => `${p.full_name} ${p.email}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <PageHeader title="Users & logins" subtitle="Manage access. Passwords are never visible to anyone — send a reset link instead." />
      <div className="mb-6 flex items-start gap-3 rounded-2xl bg-purple-50 p-4 text-sm text-ink/70 ring-1 ring-zpurple-soft/60">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-zpurple" />
        <p>
          Passwords are stored hashed by Supabase Auth, so nobody (including you) can read them. To help a user, <b>send a password reset email</b>, <b>block</b> their login, or open their store from the Stores page.
        </p>
      </div>
      <Card>
        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/35" />
          <Input className="pl-9" placeholder="Search by name or email…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-ink/45">
                <th className="pb-3">User</th><th className="pb-3">Role</th><th className="pb-3">Store</th><th className="pb-3">Joined</th><th className="pb-3">Last login</th><th className="pb-3">Status</th><th className="pb-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/5">
              {list.map((p) => (
                <tr key={p.id} className="hover:bg-zpink-50/40">
                  <td className="py-3">
                    <div className="flex items-center gap-3">
                      <span className="grid size-9 place-items-center rounded-full bg-brand text-sm font-bold text-white">{(p.full_name || p.email)[0]?.toUpperCase()}</span>
                      <div>
                        <p className="font-semibold">{p.full_name || "—"}</p>
                        <p className="text-xs text-ink/45">{p.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3">{p.role === "super_admin" ? <Badge tone="purple">Super admin</Badge> : <Badge tone="gray">{p.role}</Badge>}</td>
                  <td className="py-3 text-ink/60">{data.stores.find((s) => s.owner_id === p.id)?.name ?? "—"}</td>
                  <td className="py-3 text-ink/60">{new Date(p.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}</td>
                  <td className="py-3 text-ink/60">{p.last_login_at ? timeAgo(p.last_login_at) : "never"}</td>
                  <td className="py-3">{p.status === "active" ? <Badge tone="green">Active</Badge> : <Badge tone="red">Blocked</Badge>}</td>
                  <td className="py-3">
                    <div className="flex justify-end gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        title="Send password reset email"
                        onClick={async () => {
                          try {
                            await sendPasswordReset(p.email);
                            toast.success(IS_DEMO ? "Demo: reset email would be sent" : `Reset link sent to ${p.email}`);
                          } catch (e) {
                            toast.error(errMsg(e));
                          }
                        }}
                      >
                        <KeyRound className="size-3.5" /> Reset
                      </Button>
                      {p.role !== "super_admin" &&
                        (p.status === "active" ? (
                          <Button size="sm" variant="danger" onClick={async () => { await adminSetUserStatus(p.id, "blocked"); toast.success("User blocked"); reload(); }}>
                            <Lock className="size-3.5" /> Block
                          </Button>
                        ) : (
                          <Button size="sm" variant="secondary" onClick={async () => { await adminSetUserStatus(p.id, "active"); toast.success("User unblocked"); reload(); }}>
                            <Unlock className="size-3.5" /> Unblock
                          </Button>
                        ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
