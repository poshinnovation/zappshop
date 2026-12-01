"use client";

import { ExternalLink, LogIn, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Card, errMsg, Input, Modal, PageHeader, Select, Spinner, toast } from "@/components/ui";
import { adminListProfiles, adminListStores, setImpersonation, updateStore } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import type { PlanId, Store } from "@/lib/types";
import { BUSINESS_TYPES, PLANS } from "@/lib/utils";

export default function AdminStores() {
  const router = useRouter();
  const { data, reload } = useAsync(async () => {
    const [stores, profiles] = await Promise.all([adminListStores(), adminListProfiles()]);
    return { stores, profiles };
  });
  const [q, setQ] = useState("");
  const [plan, setPlan] = useState("all");
  const [edit, setEdit] = useState<Store | null>(null);

  if (!data) return <Spinner />;
  const owner = (id: string) => data.profiles.find((p) => p.id === id);
  const list = data.stores.filter(
    (s) => (plan === "all" || s.plan === plan) && [s.name, s.slug, owner(s.owner_id)?.email ?? ""].join(" ").toLowerCase().includes(q.toLowerCase()),
  );

  async function patch(s: Store, p: Partial<Store>, msg: string) {
    try {
      await updateStore(s.id, p);
      toast.success(msg);
      reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  return (
    <div>
      <PageHeader title="Stores" subtitle={`${data.stores.length} stores on the platform`} />
      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          <div className="relative min-w-60 flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/35" />
            <Input className="pl-9" placeholder="Search by store, link or owner email…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select className="w-40" value={plan} onChange={(e) => setPlan(e.target.value)}>
            <option value="all">All plans</option>
            {(Object.keys(PLANS) as PlanId[]).map((p) => <option key={p} value={p}>{PLANS[p].name}</option>)}
          </Select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-ink/45">
                <th className="pb-3">Store</th><th className="pb-3">Owner</th><th className="pb-3">Type</th><th className="pb-3">Plan</th><th className="pb-3">Renews</th><th className="pb-3">Status</th><th className="pb-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/5">
              {list.map((s) => (
                <tr key={s.id} className="hover:bg-zpink-50/40">
                  <td className="py-3">
                    <div className="flex items-center gap-3">
                      <span className="grid size-9 place-items-center rounded-xl text-sm font-bold text-white" style={{ background: `linear-gradient(120deg, ${s.design.primary}, ${s.design.accent})` }}>{s.name[0]}</span>
                      <div>
                        <p className="font-semibold">{s.name}</p>
                        <p className="text-xs text-ink/45">/{s.slug}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 text-ink/60">{owner(s.owner_id)?.email ?? "—"}</td>
                  <td className="py-3">{BUSINESS_TYPES.find((b) => b.id === s.business_type)?.emoji} <span className="text-ink/60">{s.business_type}</span></td>
                  <td className="py-3"><Badge tone={s.plan === "pro" ? "purple" : s.plan === "starter" ? "pink" : "gray"}>{PLANS[s.plan].name}</Badge></td>
                  <td className="py-3 text-ink/60">{s.plan_expires_at ? new Date(s.plan_expires_at).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "—"}</td>
                  <td className="py-3">{s.status === "active" ? <Badge tone="green">Active</Badge> : <Badge tone="red">Suspended</Badge>}</td>
                  <td className="py-3">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="outline" onClick={() => setEdit(s)}>Manage</Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        title="Open this store's dashboard"
                        onClick={() => {
                          setImpersonation(s.id);
                          router.push("/dashboard");
                        }}
                      >
                        <LogIn className="size-3.5" />
                      </Button>
                      <a href={`/s/${s.slug}`} target="_blank" rel="noreferrer"><Button size="sm" variant="ghost" title="View site"><ExternalLink className="size-3.5" /></Button></a>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.length === 0 && <p className="py-10 text-center text-sm text-ink/45">No stores match</p>}
        </div>
      </Card>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? `Manage ${edit.name}` : ""}>
        {edit && (
          <div className="space-y-5">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink/50">Plan</p>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(PLANS) as PlanId[]).map((p) => (
                  <button
                    key={p}
                    onClick={async () => {
                      const expires = p === "free" ? null : new Date(Math.max(Date.now(), edit.plan_expires_at ? new Date(edit.plan_expires_at).getTime() : 0) + 30 * 86400000).toISOString();
                      await patch(edit, { plan: p, plan_expires_at: expires }, `Moved to ${PLANS[p].name}`);
                      setEdit({ ...edit, plan: p, plan_expires_at: expires });
                    }}
                    className={`rounded-xl border p-3 text-sm font-bold ${edit.plan === p ? "border-zpurple bg-zpink-50 text-zpurple" : "border-ink/10 hover:border-zpurple/40"}`}
                  >
                    {PLANS[p].name}
                    <span className="block text-xs font-medium text-ink/45">₹{PLANS[p].price}/mo</span>
                  </button>
                ))}
              </div>
            </div>
            {edit.plan !== "free" && (
              <div className="flex items-center justify-between rounded-2xl bg-mist p-4">
                <div>
                  <p className="text-sm font-semibold">Renews on</p>
                  <p className="text-sm text-ink/55">{edit.plan_expires_at ? new Date(edit.plan_expires_at).toLocaleDateString("en-IN", { dateStyle: "long" }) : "—"}</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    const base = edit.plan_expires_at ? new Date(edit.plan_expires_at).getTime() : Date.now();
                    const expires = new Date(Math.max(base, Date.now()) + 30 * 86400000).toISOString();
                    await patch(edit, { plan_expires_at: expires }, "Extended by 30 days");
                    setEdit({ ...edit, plan_expires_at: expires });
                  }}
                >
                  +30 days
                </Button>
              </div>
            )}
            <div className="flex items-center justify-between rounded-2xl border border-ink/10 p-4">
              <div>
                <p className="text-sm font-semibold">Store status</p>
                <p className="text-xs text-ink/50">Suspended stores can’t take orders.</p>
              </div>
              {edit.status === "active" ? (
                <Button size="sm" variant="danger" onClick={async () => { await patch(edit, { status: "suspended" }, "Store suspended"); setEdit({ ...edit, status: "suspended" }); }}>Suspend</Button>
              ) : (
                <Button size="sm" onClick={async () => { await patch(edit, { status: "active" }, "Store activated"); setEdit({ ...edit, status: "active" }); }}>Activate</Button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
