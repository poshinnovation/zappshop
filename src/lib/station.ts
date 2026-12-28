"use client";

/**
 * Per-device settings for kitchen sections and the cash drawer.
 * A bar tablet can show / print only "Bar" dishes; the main kitchen only the rest.
 */
const STATION = "zappshop-station";
const DRAWER = "zappshop-cash-drawer";

/** "" = every dish (default). */
export const getStation = () => (typeof window === "undefined" ? "" : localStorage.getItem(STATION) ?? "");
export const STATION_EVENT = "zappshop-station";
export const setStation = (s: string) => {
  if (s) localStorage.setItem(STATION, s);
  else localStorage.removeItem(STATION);
  window.dispatchEvent(new Event(STATION_EVENT));
};

/** Does this dish belong on this device's screen / tickets? */
export const forStation = (lineStation: string | undefined, station: string) => !station || (lineStation ?? "") === (station === "Main kitchen" ? "" : station);

export const drawerOn = () => typeof window !== "undefined" && localStorage.getItem(DRAWER) === "1";
export const setDrawer = (on: boolean) => (on ? localStorage.setItem(DRAWER, "1") : localStorage.removeItem(DRAWER));
