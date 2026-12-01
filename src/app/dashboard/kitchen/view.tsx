"use client";

import { BellRing, ChefHat, Copy, ExternalLink, KeyRound, MessageCircle, RefreshCw, ShieldCheck, Tablet } from "lucide-react";
import { useEffect, useState } from "react";
import { useStore } from "@/components/portal/StoreContext";
import { QrImage } from "@/components/QR";
import { Button, Card, errMsg, PageHeader, Spinner, toast } from "@/components/ui";
import { getKitchenCode, resetKitchenCode } from "@/lib/api";
import { useAsync } from "@/lib/hooks";

const STEPS = [
  { icon: KeyRound, title: "Create a kitchen code", text: "One code for your whole kitchen team. No email or password needed." },
  { icon: Tablet, title: "Open it on the kitchen phone or tablet", text: "Scan the QR below, or open the kitchen link and type your store link + code." },
  { icon: BellRing, title: "Orders ring in the kitchen", text: "Every new order rings loudly and keeps reminding until someone taps “Start”." },
];

export default function KitchenPage() {
  const { store } = useStore();
  const { data: code, error, loading, setData } = useAsync(() => getKitchenCode(store.id), [store.id]);
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    // window is only available after mount
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrigin(location.origin.replace("//app.", "//"));
  }, []);

  const loginUrl = `${origin}/kitchen`;
  const oneTap = code ? `${loginUrl}?store=${store.slug}&code=${code}` : "";
  const pretty = code ? `${code.slice(0, 4)}-${code.slice(4)}` : "";

  async function makeCode() {
    if (code && !confirm("Make a new code? Every kitchen device using the old code will be logged out.")) return;
    setBusy(true);
    try {
      setData(await resetKitchenCode(store.id));
      toast.success(code ? "New code made. Old kitchen logins are signed out." : "Kitchen login created");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  function copy(text: string, what: string) {
    navigator.clipboard.writeText(text).then(() => toast.success(`${what} copied`));
  }

  const share = `ZappShop kitchen login for ${store.name}\n\nOpen: ${loginUrl}\nStore: ${store.slug}\nCode: ${pretty}\n\nOr tap: ${oneTap}`;

  return (
    <div>
      <PageHeader title="Kitchen & staff" subtitle="Give your kitchen its own order screen with loud alerts, without sharing your owner password." />

      <div className="grid gap-4 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <Card key={s.title} className="p-5">
            <span className="grid size-10 place-items-center rounded-xl bg-brand text-white"><s.icon className="size-5" /></span>
            <p className="mt-3 text-xs font-bold uppercase tracking-wider text-zpurple">Step {i + 1}</p>
            <h3 className="font-display font-bold">{s.title}</h3>
            <p className="mt-1 text-sm text-ink/55">{s.text}</p>
          </Card>
        ))}
      </div>

      {loading ? (
        <Spinner />
      ) : error ? (
        <Card className="mt-6 border-amber-200 bg-amber-50 p-6 text-amber-800">{error}</Card>
      ) : !code ? (
        <Card className="mt-6 grid place-items-center p-10 text-center">
          <ChefHat className="size-12 text-zpurple" />
          <h2 className="mt-3 font-display text-xl font-bold">No kitchen login yet</h2>
          <p className="mt-1 max-w-md text-sm text-ink/55">Create one and your cooks can see and update orders on their own screen. They can’t see your sales, menu settings or account.</p>
          <Button className="mt-5" size="lg" loading={busy} onClick={makeCode}><KeyRound className="size-4" /> Create kitchen login</Button>
        </Card>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px]">
          <Card className="p-6">
            <h2 className="font-display text-lg font-bold">Kitchen login details</h2>
            <dl className="mt-4 space-y-4">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-ink/45">Kitchen link</dt>
                <dd className="mt-1 flex items-center gap-2">
                  <code className="flex-1 truncate rounded-xl bg-mist px-3 py-2 text-sm">{loginUrl}</code>
                  <Button variant="outline" size="sm" onClick={() => copy(loginUrl, "Link")}><Copy className="size-3.5" /></Button>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-ink/45">Store</dt>
                <dd className="mt-1"><code className="rounded-xl bg-mist px-3 py-2 text-sm">{store.slug}</code></dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-ink/45">Kitchen code</dt>
                <dd className="mt-1 flex items-center gap-3">
                  <span className="rounded-2xl bg-ink px-5 py-3 font-mono text-2xl font-bold tracking-[0.25em] text-white" data-testid="kitchen-code">{pretty}</span>
                  <Button variant="outline" size="sm" onClick={() => copy(pretty, "Code")}><Copy className="size-3.5" /> Copy</Button>
                </dd>
              </div>
            </dl>
            <div className="mt-6 flex flex-wrap gap-2">
              <a href={oneTap} target="_blank" rel="noreferrer"><Button><ExternalLink className="size-4" /> Open kitchen screen</Button></a>
              <a href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer"><Button variant="outline"><MessageCircle className="size-4" /> Send on WhatsApp</Button></a>
              <Button variant="outline" onClick={() => copy(oneTap, "One-tap link")}><Copy className="size-4" /> Copy one-tap link</Button>
              <Button variant="ghost" loading={busy} onClick={makeCode}><RefreshCw className="size-4" /> Change code</Button>
            </div>
            <p className="mt-5 flex items-start gap-2 rounded-xl bg-zpink-50 p-3 text-xs text-ink/60">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-zpurple" />
              Staff leaving? Tap <b>Change code</b> and every kitchen device is logged out at once. Then share the new code with your team.
            </p>
          </Card>
          <Card className="p-6 text-center">
            <h3 className="font-display font-bold">Scan on the kitchen tablet</h3>
            <p className="mt-1 text-xs text-ink/50">Logs straight in. Keep this QR private.</p>
            <QrImage text={oneTap} className="mx-auto mt-4 aspect-square w-full max-w-[220px] rounded-xl" />
          </Card>
        </div>
      )}
    </div>
  );
}
