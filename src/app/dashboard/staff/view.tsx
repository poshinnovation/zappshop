"use client";

import { Clock, History, LogIn, LogOut, Plus, ShieldCheck, Trash2, UserCog } from "lucide-react";
import { useState } from "react";
import { DateRange, downloadCsv, fileDate, todayRange, type Range } from "@/components/portal/DateRange";
import { isOwner, useCan, useStore } from "@/components/portal/StoreContext";
import { Badge, Button, Card, EmptyState, errMsg, Field, Input, Modal, PageHeader, Spinner, Toggle, toast } from "@/components/ui";
import { useAsync } from "@/lib/hooks";
import { ALL_PERMS, PERM_LABEL, ROLE_PRESETS } from "@/lib/perms";
import { clock, listAttendance, listAudit, listStaff, removeStaff, saveStaff } from "@/lib/pos";
import type { Attendance, AuditEntry, Perm, StaffMember, StaffRole } from "@/lib/types";
import { cn, inr } from "@/lib/utils";

type Tab = "staff" | "attendance" | "audit";

const ACTION: Record<string, string> = {
  discount: "Gave a discount",
  bill_void: "Voided a bill",
  bill_hidden: "Hid a bill",
  bill_deleted: "Deleted a bill",
  due_collected: "Collected money owed",
  order_cancelled: "Cancelled an order",
  price_change: "Changed a price",
};

function detailText(a: AuditEntry) {
  const d = a.detail as Record<string, string | number | undefined>;
  const parts: string[] = [];
  if (d.bill) parts.push(`bill #${d.bill}`);
  if (d.order) parts.push(`order #${d.order}`);
  if (d.item) parts.push(String(d.item));
  if (d.old_price !== undefined && d.new_price !== undefined) parts.push(`${inr(Number(d.old_price))} → ${inr(Number(d.new_price))}`);
  if (d.amount !== undefined) parts.push(inr(Number(d.amount)));
  else if (d.total !== undefined) parts.push(inr(Number(d.total)));
  if (d.reason) parts.push(`“${d.reason}”`);
  return parts.join(" · ");
}

const hours = (a: Attendance) => ((a.clock_out ? new Date(a.clock_out).getTime() : Date.now()) - new Date(a.clock_in).getTime()) / 3_600_000;

export default function StaffPage() {
  const ctx = useStore();
  const { store, me } = ctx;
  const can = useCan();
  const owner = isOwner(ctx.access);
  const [tab, setTab] = useState<Tab>(owner ? "staff" : "attendance");
  const [range, setRange] = useState<Range>(todayRange);
  const staff = useAsync(() => (owner ? listStaff(store.id) : Promise.resolve([] as StaffMember[])), [store.id, owner]);
  const att = useAsync(() => listAttendance(store.id, range.from, range.to), [store.id, range.from.getTime(), range.to.getTime()]);
  const audit = useAsync(() => (can("reports") ? listAudit(store.id, range.from, range.to) : Promise.resolve([] as AuditEntry[])), [store.id, range.from.getTime(), range.to.getTime()]);
  const [edit, setEdit] = useState<Partial<StaffMember> | null>(null);
  const mine = (att.data ?? []).find((a) => !a.clock_out && (a.user_id === me?.id));

  async function punch() {
    try {
      const a = await clock(store.id);
      toast.success(a.clock_out ? `Clocked out · ${hours(a).toFixed(1)} h` : "Clocked in");
      att.reload();
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  const tabs: [Tab, string, typeof Clock][] = [
    ...(owner ? ([["staff", "Staff & roles", UserCog]] as [Tab, string, typeof Clock][]) : []),
    ["attendance", "Attendance", Clock],
    ...(can("reports") ? ([["audit", "Activity log", History]] as [Tab, string, typeof Clock][]) : []),
  ];

  return (
    <div>
      <PageHeader
        title="Staff & activity"
        subtitle="Give each person their own login with only the access they need. Every discount, void, deleted bill and price change is recorded."
        actions={<Button variant={mine ? "secondary" : "primary"} onClick={punch} data-testid="clock">{mine ? <><LogOut className="size-4" /> Clock out</> : <><LogIn className="size-4" /> Clock in</>}</Button>}
      />
      <div className="mb-4 flex gap-1.5">
        {tabs.map(([id, label, Icon]) => (
          <button key={id} onClick={() => setTab(id)} className={cn("flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold", tab === id ? "bg-white text-zpurple shadow-sm ring-1 ring-zpurple/20" : "text-ink/55")}>
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>

      {tab === "staff" && owner && (
        <>
          <Card className="mb-4 bg-zpink-50/60 p-3 text-sm text-ink/70 ring-1 ring-zpurple/10">
            <ShieldCheck className="mr-1 inline size-4 text-zpurple" />
            Add a staff member by their email. They sign up / log in on ZappShop with that same email and see only what you allow. No passwords are shared.
          </Card>
          <div className="mb-3 flex justify-end"><Button onClick={() => setEdit({ role: "cashier", perms: ROLE_PRESETS.cashier.perms, active: true })} data-testid="add-staff"><Plus className="size-4" /> Add staff</Button></div>
          {staff.loading && !staff.data ? <div className="grid place-items-center py-12"><Spinner /></div> : staff.error ? (
            <EmptyState icon={<UserCog className="size-6" />} title="Staff accounts aren't ready" text={staff.error} />
          ) : !(staff.data ?? []).length ? (
            <EmptyState icon={<UserCog className="size-6" />} title="Only you so far" text="Add your manager, cashier, captains or kitchen staff." />
          ) : (
            <div className="grid gap-2 sm:grid-cols-2" data-testid="staff-list">
              {(staff.data ?? []).map((s) => (
                <button key={s.id} onClick={() => setEdit(s)} className={cn("rounded-2xl bg-white p-3 text-left ring-1 ring-ink/10 hover:ring-zpurple", !s.active && "opacity-50")}>
                  <div className="flex items-center justify-between"><b>{s.name || s.email}</b><Badge tone={s.active ? "purple" : "gray"}>{s.active ? ROLE_PRESETS[s.role]?.label ?? s.role : "Paused"}</Badge></div>
                  <p className="text-xs text-ink/50">{s.email}</p>
                  <p className="mt-1 text-xs text-ink/45">{s.perms.map((p) => PERM_LABEL[p]?.label).filter(Boolean).join(" · ") || "No access"}</p>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {tab !== "staff" && <div className="mb-3"><DateRange value={range} onChange={setRange} /></div>}

      {tab === "attendance" && (
        <Card className="overflow-hidden p-0">
          <div className="flex items-center justify-between p-3">
            <p className="text-sm text-ink/55">Total: <b>{(att.data ?? []).reduce((a, x) => a + hours(x), 0).toFixed(1)} hours</b></p>
            <button className="text-xs font-semibold text-zpurple" onClick={() => downloadCsv(`attendance_${fileDate(range)}`, [["Name", "In", "Out", "Hours"], ...(att.data ?? []).map((a) => [a.name, new Date(a.clock_in).toLocaleString("en-IN"), a.clock_out ? new Date(a.clock_out).toLocaleString("en-IN") : "", hours(a).toFixed(2)])])}>Download CSV</button>
          </div>
          <table className="w-full text-sm">
            <tbody>
              {(att.data ?? []).map((a) => (
                <tr key={a.id} className="border-t border-ink/5">
                  <td className="px-3 py-2 font-semibold">{a.name || "Staff"}</td>
                  <td className="px-3 py-2 text-ink/60">{new Date(a.clock_in).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td>
                  <td className="px-3 py-2 text-ink/60">{a.clock_out ? new Date(a.clock_out).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : <Badge tone="green">On shift</Badge>}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{hours(a).toFixed(1)} h</td>
                </tr>
              ))}
              {!(att.data ?? []).length && <tr><td className="p-6 text-center text-ink/40">{att.error ?? "Nobody clocked in"}</td></tr>}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "audit" && (
        <Card className="overflow-hidden p-0">
          <div className="flex justify-end p-3">
            <button className="text-xs font-semibold text-zpurple" onClick={() => downloadCsv(`activity_${fileDate(range)}`, [["Time", "Who", "What", "Details"], ...(audit.data ?? []).map((a) => [new Date(a.created_at).toLocaleString("en-IN"), a.actor, ACTION[a.action] ?? a.action, detailText(a)])])}>Download CSV</button>
          </div>
          <table className="w-full text-sm" data-testid="audit-table">
            <tbody>
              {(audit.data ?? []).map((a) => (
                <tr key={a.id} className="border-t border-ink/5">
                  <td className="whitespace-nowrap px-3 py-2 text-ink/50">{new Date(a.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td>
                  <td className="px-3 py-2 font-semibold">{a.actor || "Owner"}</td>
                  <td className="px-3 py-2"><span className={cn(["bill_deleted", "bill_void", "order_cancelled"].includes(a.action) && "text-red-600")}>{ACTION[a.action] ?? a.action}</span> <span className="text-ink/50">{detailText(a)}</span></td>
                </tr>
              ))}
              {!(audit.data ?? []).length && <tr><td className="p-6 text-center text-ink/40">{audit.error ?? "Nothing recorded in this period"}</td></tr>}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit staff" : "Add staff"}>
        {edit && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Name"><Input value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} data-testid="st-name" /></Field>
              <Field label="Email (their login)"><Input type="email" value={edit.email ?? ""} onChange={(e) => setEdit({ ...edit, email: e.target.value })} data-testid="st-email" /></Field>
            </div>
            <Field label="Role">
              <div className="grid grid-cols-2 gap-1.5">
                {(Object.keys(ROLE_PRESETS) as StaffRole[]).map((r) => (
                  <button key={r} onClick={() => setEdit({ ...edit, role: r, perms: ROLE_PRESETS[r].perms })} className={cn("rounded-xl p-2 text-left ring-1", edit.role === r ? "bg-zpink-50 ring-zpurple" : "bg-white ring-ink/10")}>
                    <p className="text-sm font-bold">{ROLE_PRESETS[r].label}</p>
                    <p className="text-[11px] text-ink/50">{ROLE_PRESETS[r].hint}</p>
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Access">
              <div className="space-y-1">
                {ALL_PERMS.map((p) => (
                  <label key={p} className="flex cursor-pointer items-start gap-2 rounded-lg px-1 py-1 hover:bg-mist">
                    <input type="checkbox" className="mt-1" checked={(edit.perms ?? []).includes(p)} onChange={(e) => setEdit({ ...edit, perms: e.target.checked ? [...(edit.perms ?? []), p] : (edit.perms ?? []).filter((x: Perm) => x !== p) })} />
                    <span><span className="text-sm font-semibold">{PERM_LABEL[p].label}</span> <span className="text-xs text-ink/45">{PERM_LABEL[p].hint}</span></span>
                  </label>
                ))}
              </div>
            </Field>
            <Toggle checked={edit.active !== false} onChange={(v) => setEdit({ ...edit, active: v })} label="Can log in" />
            <div className="flex gap-2">
              <Button className="flex-1" data-testid="st-save" onClick={async () => {
                try { await saveStaff({ ...edit, store_id: store.id }); toast.success("Saved. They log in with this email."); setEdit(null); staff.reload(); } catch (e) { toast.error(errMsg(e)); }
              }}>Save</Button>
              {edit.id && <Button variant="danger" onClick={async () => { if (!confirm("Remove this staff member? They lose access straight away.")) return; try { await removeStaff(edit.id!); setEdit(null); staff.reload(); } catch (e) { toast.error(errMsg(e)); } }}><Trash2 className="size-4" /></Button>}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
