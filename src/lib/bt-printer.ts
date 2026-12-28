"use client";
/**
 * Bluetooth receipt printer, straight from the browser (Web Bluetooth).
 * Works in Chrome / Edge on Android, Windows, Mac and ChromeOS, including the
 * installed ZappShop app, and in the Bluefy browser on iPhone, with printers
 * that have Bluetooth Low Energy (most cheap 58 mm / 80 mm printers do).
 * The first time, the owner picks the printer once; after that we reconnect by
 * ourselves. Every step has a time limit and can be cancelled, so the page can
 * never get stuck, and a short log is kept for support.
 */
import { create } from "zustand";
import type { PaperWidth } from "./escpos";
import { isNativeApp, native, nativeCall, pairedDevices, toBase64, type PairedDevice } from "./native";

/* Minimal Web Bluetooth types (not in TypeScript's DOM library). */
type Char = {
  uuid: string;
  properties: { write: boolean; writeWithoutResponse: boolean };
  writeValueWithResponse?: (v: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (v: BufferSource) => Promise<void>;
  writeValue: (v: BufferSource) => Promise<void>;
};
type Service = { uuid: string; getCharacteristics: () => Promise<Char[]> };
type Gatt = { connected: boolean; connect: () => Promise<Gatt>; disconnect: () => void; getPrimaryServices: () => Promise<Service[]> };
type Device = EventTarget & { id: string; name?: string; gatt?: Gatt };
type BT = { requestDevice: (o: unknown) => Promise<Device>; getDevices?: () => Promise<Device[]> };

/** Services used by common receipt printers (Goojprt, Xprinter, MTP, PT-210, "pocketPOS", cat printers…). */
const SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "0000ffe0-0000-1000-8000-00805f9b34fb",
  "0000fee7-0000-1000-8000-00805f9b34fb",
  "0000ae30-0000-1000-8000-00805f9b34fb",
  "0000ae00-0000-1000-8000-00805f9b34fb",
  "0000af30-0000-1000-8000-00805f9b34fb",
  "0000ff80-0000-1000-8000-00805f9b34fb",
  "0000fff0-0000-1000-8000-00805f9b34fb",
  "0000ffb0-0000-1000-8000-00805f9b34fb",
  "0000ffc0-0000-1000-8000-00805f9b34fb",
  "0000ffd0-0000-1000-8000-00805f9b34fb",
  "6e400001-b5a3-f393-e0a9-e50e24dcca9e",
];
/** Preferred characteristics to write to, when a printer has several. */
const PREFERRED = ["00002af1", "bef8d6c9", "49535343-8841", "0000ff02", "0000ffe1", "0000ae01", "0000fff2", "6e400002"];

const SAVED = "zappshop-printer";
/** id = Web Bluetooth device id · native = Bluetooth address of a paired printer (Android app). */
type Saved = { id?: string; native?: string; name?: string; width: PaperWidth; auto?: boolean };

function readSaved(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(SAVED) || "{}");
    return { id: s.id, native: s.native, name: s.name, width: s.width === 80 ? 80 : 58, auto: !!s.auto };
  } catch {
    return { width: 58 };
  }
}
function writeSaved(s: Saved) {
  try { localStorage.setItem(SAVED, JSON.stringify(s)); } catch { /* private mode */ }
}

const bt = (): BT | null => (typeof navigator !== "undefined" && (navigator as unknown as { bluetooth?: BT }).bluetooth) || null;

/** Can this browser talk to a Bluetooth printer at all? */
export function bluetoothSupported() {
  if (isNativeApp()) return true;
  return !!bt() && typeof window !== "undefined" && window.isSecureContext;
}

/* ---------- Android app: pick one of the phone's paired printers ---------- */
type Picker = { open: boolean; devices: PairedDevice[]; resolve?: (d: PairedDevice | null) => void };
/** The "Choose your printer" list (shown by NativePrinterPicker). */
export const useNativePicker = create<Picker>(() => ({ open: false, devices: [] }));
function pickNative(): Promise<PairedDevice | null> {
  return new Promise((resolve) => useNativePicker.setState({ open: true, devices: pairedDevices(), resolve }));
}
/** Called by the picker. */
export function choosePairedPrinter(d: PairedDevice | null) {
  const { resolve } = useNativePicker.getState();
  useNativePicker.setState({ open: false, resolve: undefined });
  resolve?.(d);
}
export function refreshPaired() {
  useNativePicker.setState({ devices: pairedDevices() });
}
let nativeAddr = "";

type State = {
  status: "idle" | "connecting" | "connected" | "printing";
  name: string;
  width: PaperWidth;
  /** A printer was picked before (on this device). */
  remembered: boolean;
  /** What's happening right now, shown on screen while printing ("" = nothing). */
  step: string;
  /** 0–100 while sending. */
  progress: number;
  /** Kitchen: print new orders by themselves. */
  autoPrint: boolean;
};

export const usePrinter = create<State>(() => ({ status: "idle", name: "", width: 58, remembered: false, step: "", progress: 0, autoPrint: false }));

let device: Device | null = null;
let char: Char | null = null;
let loaded = false;
/** Bumped by cancel; a running job stops when it notices. */
let job = 0;
/** The remembered printer didn't answer: go straight to the list next time. */
let skipRemembered = false;

/* ---------- small log for support ---------- */
const LOG: string[] = [];
function log(m: string) {
  const t = new Date().toLocaleTimeString("en-IN", { hour12: false });
  LOG.push(`${t} ${m}`);
  if (LOG.length > 60) LOG.shift();
}
/** Recent printer events (copied from the printer settings when asking for help). */
export function printerLog() {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  return [`ZappShop printer log · ${new Date().toISOString()}`, ua, ...LOG].join("\n");
}

const set = (p: Partial<State>) => usePrinter.setState(p);
const step = (s: string, progress = 0) => { set({ step: s, progress }); log(s); };

class Cancelled extends Error { constructor() { super("Cancelled"); this.name = "Cancelled"; } }
function check(my: number) { if (my !== job) throw new Cancelled(); }

/** Everything waiting on the printer; Cancel rejects them all at once. */
const waiting = new Set<(e: Error) => void>();
function withTimeout<T>(p: Promise<T>, ms: number, msg: string) {
  return new Promise<T>((res, rej) => {
    const stop = (e: Error) => { clearTimeout(t); waiting.delete(stop); rej(e); };
    const t = setTimeout(() => stop(new Error(msg)), ms);
    waiting.add(stop);
    p.then((v) => { clearTimeout(t); waiting.delete(stop); res(v); }, stop);
  });
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const why = (e: unknown) => `${(e as Error)?.name ?? "Error"}: ${(e as Error)?.message ?? e}`;

/** Load the remembered printer (call once on the client). */
export function loadPrinter() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  const s = readSaved();
  set({ width: s.width, name: s.name ?? "", remembered: !!(s.id || s.native), autoPrint: !!s.auto });
  if (s.native) nativeAddr = s.native;
}

export function setAutoPrint(auto: boolean) {
  writeSaved({ ...readSaved(), auto });
  set({ autoPrint: auto });
}

let queue: Promise<unknown> = Promise.resolve();
/**
 * Print without a tap (e.g. a new kitchen order). Jobs wait their turn so two
 * orders never mix. Works only with a printer picked before on this device.
 */
export function printInBackground(make: (width: PaperWidth) => Uint8Array): Promise<boolean> {
  const run = async () => {
    if (!readSaved().id && !readSaved().native && !char) throw new Error("Connect the printer first (Printer button at the top).");
    skipRemembered = false; // no tap here, so always try the saved printer
    return printBytes(make);
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

export function setPaperWidth(width: PaperWidth) {
  writeSaved({ ...readSaved(), width });
  set({ width });
}

function onDisconnect() {
  log("printer disconnected");
  char = null;
  if (usePrinter.getState().status === "connected") set({ status: "idle" });
}

async function findWritable(gatt: Gatt, my: number): Promise<Char> {
  const services = await withTimeout(gatt.getPrimaryServices(), 10000, "The printer didn't answer. Switch it off and on, then try again.");
  check(my);
  log(`services: ${services.map((s) => s.uuid.slice(0, 8)).join(", ") || "none"}`);
  const found: Char[] = [];
  for (const s of services) {
    try {
      const chars = await withTimeout(s.getCharacteristics(), 5000, "timeout");
      for (const c of chars) if (c.properties.write || c.properties.writeWithoutResponse) found.push(c);
    } catch (e) {
      log(`skip service ${s.uuid.slice(0, 8)} (${why(e)})`);
    }
    check(my);
  }
  if (!found.length) throw new Error("This printer didn't accept print data over Bluetooth. Use 'Other ways to print'.");
  const c = found.find((x) => PREFERRED.some((p) => x.uuid.startsWith(p))) ?? found[0];
  log(`using ${c.uuid.slice(0, 8)} (write:${c.properties.write} noResp:${c.properties.writeWithoutResponse})`);
  return c;
}

async function attach(d: Device, my: number) {
  if (!d.gatt) throw new Error("This device isn't a Bluetooth printer.");
  if (device !== d) {
    device?.removeEventListener("gattserverdisconnected", onDisconnect);
    d.addEventListener("gattserverdisconnected", onDisconnect);
    device = d;
  }
  const name = d.name || "Bluetooth printer";
  step(`Connecting to ${name}…`);
  const gatt = await withTimeout(d.gatt.connect(), 10000, `Couldn't reach ${name}. Is it switched on and close to this phone?`);
  check(my);
  step("Getting the printer ready…");
  char = await findWritable(gatt, my);
  writeSaved({ ...readSaved(), id: d.id, name });
  skipRemembered = false;
  set({ status: "connected", name, remembered: true });
}

/** Try the printer picked before, without asking (Chrome keeps the permission). */
async function reconnectRemembered(my: number): Promise<boolean> {
  if (skipRemembered) return false;
  try {
    if (device?.gatt) {
      await attach(device, my);
      return true;
    }
    const b = bt();
    const id = readSaved().id;
    if (!b?.getDevices || !id) return false;
    const list = await withTimeout(b.getDevices(), 4000, "timeout");
    const d = list.find((x) => x.id === id);
    if (!d) { log("remembered printer not in getDevices"); return false; }
    await attach(d, my);
    return true;
  } catch (e) {
    if (e instanceof Cancelled) throw e;
    log(`reconnect failed: ${why(e)}`);
    skipRemembered = true;
    try { device?.gatt?.disconnect(); } catch { /* ignore */ }
    return false;
  }
}

/** Android app: make sure Bluetooth is allowed and on, then use the saved printer or ask which one. */
async function connectNative(pick: boolean, my: number): Promise<boolean> {
  const n = native()!;
  // A Wi-Fi / LAN printer (saved as "lan:<ip>") doesn't need Bluetooth.
  const remembered = readSaved();
  if (!pick && remembered.native?.startsWith("lan:")) {
    nativeAddr = remembered.native;
    set({ status: "connected", name: remembered.name ?? "Wi-Fi printer", remembered: true });
    return true;
  }
  if (pick || !remembered.native) {
    step("Choose your printer…");
    const d = await withTimeout(pickNative(), 600000, "No printer was chosen.");
    check(my);
    if (!d) return false;
    if (d.address.startsWith("lan:")) {
      log(`chose network printer ${d.address}`);
      nativeAddr = d.address;
      writeSaved({ width: remembered.width, auto: remembered.auto, native: d.address, name: d.name });
      set({ status: "connected", name: d.name, remembered: true });
      return true;
    }
    // A Bluetooth printer was picked: save it, then check Bluetooth below.
    writeSaved({ width: remembered.width, auto: remembered.auto, native: d.address, name: d.name });
  }
  if (n.state() === "noperm") {
    step("Allow Bluetooth for ZappShop…");
    await withTimeout(nativeCall((id) => n.requestBluetooth(id)), 120000, "No answer to the Bluetooth question.");
    check(my);
  }
  const st = n.state();
  if (st === "none") throw new Error("This phone has no Bluetooth.");
  if (st === "noperm") throw new Error("Please allow 'Nearby devices' for ZappShop, then tap Print again.");
  if (st === "off") {
    n.enableBluetooth();
    throw new Error("Turn on Bluetooth, then tap Print again.");
  }
  const saved = readSaved();
  if (saved.native && !saved.native.startsWith("lan:")) {
    nativeAddr = saved.native;
    set({ status: "connected", name: saved.name ?? "Printer", remembered: true });
    return true;
  }
  step("Choose your printer…");
  const d = await withTimeout(pickNative(), 600000, "No printer was chosen.");
  check(my);
  if (!d) return false;
  log(`chose paired ${d.name}`);
  nativeAddr = d.address;
  writeSaved({ width: saved.width, auto: saved.auto, native: d.address, name: d.name });
  set({ status: "connected", name: d.name, remembered: true });
  return true;
}

async function connectInner(pick: boolean, my: number): Promise<boolean> {
  if (isNativeApp()) return connectNative(pick, my);
  const b = bt();
  if (!b || !bluetoothSupported()) throw new Error("This browser can't use Bluetooth. Use Chrome on Android, or Bluefy on iPhone.");
  if (!pick && char && device?.gatt?.connected) return true;
  if (!pick && readSaved().id && (await reconnectRemembered(my))) return true;
  check(my);
  step("Choose your printer from the list…");
  let d: Device;
  try {
    d = await withTimeout(b.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES }), 120000, "No printer was chosen.");
  } catch (e) {
    const n = (e as Error).name;
    log(`requestDevice: ${why(e)}`);
    if (n === "NotFoundError") {
      if (/adapter|bluetooth.*(off|unavailable|not available)/i.test((e as Error).message)) throw new Error("Turn on Bluetooth on this phone, then try again.");
      return false; // closed the list
    }
    if (n === "SecurityError") throw new Error("Tap Print again to choose your printer.");
    if (n === "NotAllowedError") throw new Error("Bluetooth is blocked for this site. Allow 'Nearby devices' / Bluetooth for Chrome in phone settings.");
    throw e;
  }
  check(my);
  await attach(d, my);
  return true;
}

/**
 * Make sure a printer is connected. Must be called from a tap (the browser
 * only shows its printer list after a tap). `pick` = always show the list.
 */
export async function connectPrinter(pick = false): Promise<boolean> {
  loadPrinter();
  const my = ++job;
  set({ status: "connecting" });
  try {
    const ok = await connectInner(pick, my);
    if (!ok) set({ status: char ? "connected" : "idle" });
    return ok;
  } catch (e) {
    set({ status: char && device?.gatt?.connected ? "connected" : "idle" });
    if (e instanceof Cancelled) return false;
    log(`connect error: ${why(e)}`);
    const m = (e as Error).message || "";
    if (/adapter|Bluetooth is not available/i.test(m)) throw new Error("Turn on Bluetooth on this phone, then try again.");
    throw e;
  } finally {
    if (my === job) set({ step: "" });
  }
}

/** Stop whatever the printer is doing (the Cancel button). */
export function cancelPrint() {
  job++;
  log("cancelled by user");
  for (const stop of [...waiting]) stop(new Cancelled());
  if (useNativePicker.getState().open) choosePairedPrinter(null);
  try { device?.gatt?.disconnect(); } catch { /* ignore */ }
  char = null;
  set({ status: nativeAddr ? "connected" : "idle", step: "", progress: 0 });
}

export function forgetPrinter() {
  cancelPrint();
  device = null;
  nativeAddr = "";
  try { native()?.disconnect(); } catch { /* ignore */ }
  skipRemembered = false;
  writeSaved({ width: readSaved().width, auto: readSaved().auto });
  set({ name: "", remembered: false });
}

/**
 * Send bytes in small pieces the printer can keep up with. Uses "write without
 * response" when the printer offers it (never waits on a printer that forgets
 * to answer), else normal writes with a time limit on each piece.
 */
async function send(data: Uint8Array, my: number) {
  if (isNativeApp()) {
    if (!nativeAddr) throw new Error("Choose your printer first.");
    log(`sending ${data.length} bytes (paired printer)`);
    set({ progress: 30 });
    await withTimeout(nativeCall((id) => native()!.print(id, nativeAddr, toBase64(data))), 30000, "The printer didn't answer. Check it's switched on, then tap Print again.");
    check(my);
    set({ progress: 100 });
    return;
  }
  if (!char) throw new Error("Printer not connected.");
  const c = char;
  const noResp = c.properties.writeWithoutResponse && !!c.writeValueWithoutResponse;
  const size = noResp ? 100 : 180;
  log(`sending ${data.length} bytes (${noResp ? "no-response" : "with-response"})`);
  for (let i = 0; i < data.length; i += size) {
    check(my);
    const piece = data.slice(i, i + size);
    for (let attempt = 0; ; attempt++) {
      try {
        if (noResp) await withTimeout(c.writeValueWithoutResponse!(piece), 4000, "write timeout");
        else if (c.writeValueWithResponse) await withTimeout(c.writeValueWithResponse(piece), 5000, "write timeout");
        else await withTimeout(c.writeValue(piece), 5000, "write timeout");
        break;
      } catch (e) {
        // "GATT operation already in progress" → wait a moment and retry.
        if (attempt < 3 && /in progress|busy/i.test((e as Error).message)) { await sleep(60); continue; }
        throw e;
      }
    }
    if (noResp) await sleep(22);
    set({ progress: Math.round(((i + piece.length) / data.length) * 100) });
  }
  // Let the printer finish what's in its buffer before we call it done.
  await sleep(150);
}

/** Connect if needed (from a tap) and print. Returns false if the owner closed the list or cancelled. */
export async function printBytes(make: (width: PaperWidth) => Uint8Array): Promise<boolean> {
  if (!(await connectPrinter())) return false;
  const my = ++job;
  set({ status: "printing" });
  try {
    step("Printing…", 0);
    try {
      await send(make(usePrinter.getState().width), my);
    } catch (e) {
      if (e instanceof Cancelled) throw e;
      if (isNativeApp()) throw e; // the app already reconnects and retries once
      // Dropped in the middle (printer slept)? Reconnect once and try again.
      log(`send failed: ${why(e)}; reconnecting`);
      skipRemembered = false;
      char = null;
      if (!(await reconnectRemembered(my))) throw new Error("Lost the printer. Check it's on, then tap Print again.");
      step("Printing…", 0);
      try {
        await send(make(usePrinter.getState().width), my);
      } catch (e2) {
        if (e2 instanceof Cancelled) throw e2;
        log(`send failed again: ${why(e2)}`);
        try { device?.gatt?.disconnect(); } catch { /* ignore */ }
        char = null;
        throw new Error("The printer stopped answering. Switch it off and on, then tap Print again.");
      }
    }
    log("printed ok");
    return true;
  } catch (e) {
    if (e instanceof Cancelled) return false;
    log(`print error: ${why(e)}`);
    throw e;
  } finally {
    if (my === job) set({ status: char || nativeAddr ? "connected" : "idle", step: "", progress: 0 });
  }
}
