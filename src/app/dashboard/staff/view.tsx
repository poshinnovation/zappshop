"use client";

import { CheckSquare, Clock, History, IndianRupee, LogIn, LogOut, Plus, ShieldCheck, Square, Trash2, UserCog } from "lucide-react";
import { useState } from "react";
import { DateRange, downloadCsv, fileDate, todayRange, type Range } from "@/components/portal/DateRange";
import { isOwner, useCan, useStore } from "@/components/portal/StoreContext";
import { Badge, Button, Card, EmptyState, errMsg, Field, Input, Modal, PageHeader, Spinner, Toggle, toast } from "@/components/ui";
import { useAsync } from "@/lib/hooks";
import { ALL_PERMS, PERM_LABEL, ROLE_PRESETS } from "@/lib/perms";
import { clock, deleteTask, listAttendance, listAudit, listStaff, listTaskLogs, listTasks, removeStaff, saveStaff, saveTask, tickTask } from "@/lib/pos";
import type { Attendance, AuditEntry, Perm, StaffMember, StaffRole, Task } from "@/lib/types";
import { cn, inr } from "@/lib/utils";

type Tab = "staff" | "attendance" | "payroll" | "tasks" | "audit";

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
    ["tasks", "Daily checklist", CheckSquare],
    ["attendance", "Attendance", Clock],
    ...(owner ? ([["payroll", "Payroll", IndianRupee]] as [Tab, string, typeof Clock][]) : []),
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

      {tab !== "staff" && tab !== "tasks" && <div className="mb-3"><DateRange value={range} onChange={setRange} /></div>}

      {tab === "tasks" && <Checklist storeId={store.id} owner={owner} />}

      {tab === "payroll" && owner && <Payroll staff={staff.data ?? []} att={att.data ?? []} fd={fileDate(range)} />}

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
            <div className="grid grid-cols-2 gap-2">
              <Field label="Pay">
                <select className="h-11 w-full rounded-xl border border-ink/10 bg-white px-3" value={edit.pay_type ?? "month"} onChange={(e) => setEdit({ ...edit, pay_type: e.target.value as StaffMember["pay_type"] })}>
                  <option value="month">Monthly salary</option><option value="day">Per day worked</option><option value="hour">Per hour worked</option>
                </select>
              </Field>
              <Field label="Amount (₹)"><Input type="number" inputMode="decimal" value={edit.salary ?? ""} onChange={(e) => setEdit({ ...edit, salary: e.target.value as unknown as number })} data-testid="st-salary" /></Field>
            </div>
            <Toggle checked={edit.active !== false} onChange={(v) => setEdit({ ...edit, active: v })} label="Can log in" />
            <div className="flex gap-2">
              <Button className="flex-1" data-testid="st-save" onClick={async () => {
                try { await saveStaff({ ...edit, salary: Number(edit.salary) || 0, pay_type: edit.pay_type ?? "month", store_id: store.id }); toast.success("Saved. They log in with this email."); setEdit(null); staff.reload(); } catch (e) { toast.error(errMsg(e)); }
              }}>Save</Button>
              {edit.id && <Button variant="danger" onClick={async () => { if (!confirm("Remove this staff member? They lose access straight away.")) return; try { await removeStaff(edit.id!); setEdit(null); staff.reload(); } catch (e) { toast.error(errMsg(e)); } }}><Trash2 className="size-4" /></Button>}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/** Hours and pay per person from clock in / out (monthly salary is shown in full). */
function Payroll({ staff, att, fd }: { staff: StaffMember[]; att: Attendance[]; fd: string }) {
  const people = staff.map((s) => {
    const mine = att.filter((a) => a.name === s.name || a.name === s.email || (!!s.name && a.name.toLowerCase() === s.name.toLowerCase()));
    const h = mine.reduce((x, a) => x + hours(a), 0);
    const days = new Set(mine.map((a) => new Date(a.clock_in).toDateString())).size;
    const rate = Number(s.salary) || 0;
    const pay = s.pay_type === "hour" ? h * rate : s.pay_type === "day" ? days * rate : rate;
    return { s, h, days, pay: Math.round(pay) };
  });
  return (
    <Card className="overflow-hidden p-0" data-testid="payroll">
      <div className="flex items-center justify-between p-3">
        <p className="text-sm text-ink/55">Total: <b>{inr(people.reduce((a, p) => a + p.pay, 0))}</b> · monthly salaries are shown in full; adjust for leave.</p>
        <button className="text-xs font-semibold text-zpurple" onClick={() => downloadCsv(`payroll_${fd}`, [["Name", "Email", "Pay type", "Rate", "Days", "Hours", "Pay"], ...people.map((p) => [p.s.name, p.s.email, p.s.pay_type ?? "month", p.s.salary ?? 0, p.days, p.h.toFixed(2), p.pay])])}>Download CSV</button>
      </div>
      <table className="w-full text-sm">
        <thead className="bg-mist/60 text-left text-xs text-ink/50"><tr><th className="px-3 py-2">Staff</th><th className="px-3 py-2 text-right">Days</th><th className="px-3 py-2 text-right">Hours</th><th className="px-3 py-2 text-right">Rate</th><th className="px-3 py-2 text-right">Pay</th></tr></thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.s.id} className="border-t border-ink/5">
              <td className="px-3 py-2 font-semibold">{p.s.name || p.s.email}</td>
              <td className="px-3 py-2 text-right tabular-nums">{p.days}</td>
              <td className="px-3 py-2 text-right tabular-nums">{p.h.toFixed(1)}</td>
              <td className="px-3 py-2 text-right text-ink/55">{p.s.salary ? `${inr(Number(p.s.salary))} / ${p.s.pay_type ?? "month"}` : "not set"}</td>
              <td className="px-3 py-2 text-right font-bold tabular-nums">{inr(p.pay)}</td>
            </tr>
          ))}
          {!people.length && <tr><td className="p-6 text-center text-ink/40">Add staff and their pay in Staff & roles</td></tr>}
        </tbody>
      </table>
    </Card>
  );
}

/** Opening / closing checklist: everyone ticks today's tasks; the owner edits the list. */
function Checklist({ storeId, owner }: { storeId: string; owner: boolean }) {
  const tasks = useAsync(() => listTasks(storeId), [storeId]);
  const logs = useAsync(() => listTaskLogs(storeId), [storeId]);
  const [title, setTitle] = useState("");
  const [shift, setShift] = useState<Task["shift"]>("opening");
  const done = new Map((logs.data ?? []).map((l) => [l.task_id, l]));
  const list = (tasks.data ?? []).filter((t) => t.active);
  if (tasks.error) return <EmptyState icon={<CheckSquare className="size-6" />} title="Checklist isn't ready" text={tasks.error} />;
  return (
    <div className="space-y-4" data-testid="checklist">
      {(["opening", "any", "closing"] as const).map((sh) => {
        const rows = list.filter((t) => t.shift === sh);
        if (!rows.length) return null;
        return (
          <Card key={sh} className="p-4">
            <h2 className="mb-2 font-display font-bold">{sh === "opening" ? "Opening" : sh === "closing" ? "Closing" : "During the day"} · {rows.filter((t) => done.has(t.id)).length}/{rows.length}</h2>
            <div className="space-y-1">
              {rows.map((t) => {
                const d = done.get(t.id);
                return (
                  <div key={t.id} className="flex items-center gap-2">
                    <button className="flex flex-1 items-center gap-2 rounded-xl px-2 py-2 text-left hover:bg-mist" onClick={async () => { try { await tickTask(storeId, t.id, !d); logs.reload(); } catch (e) { toast.error(errMsg(e)); } }} data-testid="task-tick">
                      {d ? <CheckSquare className="size-5 text-emerald-600" /> : <Square className="size-5 text-ink/30" />}
                      <span className={cn("flex-1", d && "text-ink/45 line-through")}>{t.title}</span>
                      {d && <span className="text-xs text-ink/40">{d.done_by || "done"} · {new Date(d.created_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span>}
                    </button>
                    {owner && <button className="p-1 text-ink/25 hover:text-red-500" aria-label="Delete task" onClick={async () => { if (confirm("Delete this task?")) { await deleteTask(t.id).catch((e) => toast.error(errMsg(e))); tasks.reload(); } }}><Trash2 className="size-4" /></button>}
                  </div>
                );
              })}
            </div>
          </Card>
        );
      })}
      {!list.length && <EmptyState icon={<CheckSquare className="size-6" />} title="No tasks yet" text={owner ? "Add things to do every day, like 'Switch on gas', 'Count cash', 'Clean tables'." : "The owner hasn't added a checklist yet."} />}
      {owner && (
        <Card className="flex flex-wrap items-end gap-2 p-4">
          <Field label="New task" className="min-w-48 flex-1"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Count the cash drawer" data-testid="task-title" /></Field>
          <select className="h-11 rounded-xl border border-ink/10 bg-white px-3" value={shift} onChange={(e) => setShift(e.target.value as Task["shift"])}>
            <option value="opening">Opening</option><option value="any">During the day</option><option value="closing">Closing</option>
          </select>
          <Button onClick={async () => { if (!title.trim()) return; try { await saveTask({ store_id: storeId, title: title.trim(), shift, sort: list.length }); setTitle(""); tasks.reload(); } catch (e) { toast.error(errMsg(e)); } }} data-testid="task-add"><Plus className="size-4" /> Add</Button>
        </Card>
      )}
    </div>
  );
}
