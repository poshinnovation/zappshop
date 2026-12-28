import type { Access, Perm, StaffRole } from "./types";

export const ALL_PERMS: Perm[] = ["bill", "orders", "discount", "void", "delete", "reports", "menu", "inventory", "customers"];

export const PERM_LABEL: Record<Perm, { label: string; hint: string }> = {
  bill: { label: "Make bills", hint: "Quick Bill, table bills, take payments" },
  orders: { label: "Take orders", hint: "Captain app, live orders, kitchen status" },
  discount: { label: "Give discounts", hint: "Discounts, coupons and complimentary bills" },
  void: { label: "Void bills", hint: "Cancel a bill after it's made (with a reason)" },
  delete: { label: "Delete / hide bills", hint: "Only for shops without GST, on 0% GST bills" },
  reports: { label: "See reports", hint: "Sales reports, exports, audit log" },
  menu: { label: "Edit menu & prices", hint: "Items, prices, categories, tables" },
  inventory: { label: "Inventory", hint: "Stock, purchases, vendors, raw materials" },
  customers: { label: "Customers & offers", hint: "Customer list, loyalty, coupons, messages" },
};

export const ROLE_PRESETS: Record<StaffRole, { label: string; hint: string; perms: Perm[] }> = {
  manager: { label: "Manager", hint: "Runs the shop: everything except settings, staff and plan", perms: ["bill", "orders", "discount", "void", "reports", "menu", "inventory", "customers"] },
  cashier: { label: "Cashier", hint: "Bills and payments at the counter", perms: ["bill", "orders", "customers"] },
  captain: { label: "Captain / waiter", hint: "Takes orders at tables from a phone", perms: ["orders"] },
  kitchen: { label: "Kitchen", hint: "Sees orders and marks them ready", perms: ["orders"] },
};

export const OWNER_ACCESS: Access = { role: "owner", perms: ALL_PERMS, name: "" };

export const can = (a: Access | null | undefined, p: Perm) => !!a && (a.role === "owner" || a.perms.includes(p));
