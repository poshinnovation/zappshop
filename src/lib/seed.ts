import type {
  Attendance,
  AuditEntry,
  Coupon,
  Customer,
  Feedback,
  Ingredient,
  Purchase,
  Reservation,
  ServiceRequest,
  StaffMember,
  StockMove,
  Vendor,
  Category,
  DiningTable,
  Invoice,
  Item,
  Order,
  Profile,
  Store,
  StoreDesign,
  Task,
  TaskLog,
  Expense,
  GiftCard,
  MoneyIn,
} from "./types";
import type { ShopKeys } from "./pos";

export type DemoDB = {
  profiles: Profile[];
  stores: Store[];
  categories: Category[];
  items: Item[];
  tables: DiningTable[];
  orders: Order[];
  invoices: Invoice[];
  /** storeId → kitchen code (demo mode only) */
  kitchen?: Record<string, string>;
  staff?: StaffMember[];
  customers?: Customer[];
  coupons?: Coupon[];
  ingredients?: Ingredient[];
  vendors?: Vendor[];
  purchases?: Purchase[];
  stock_moves?: StockMove[];
  reservations?: Reservation[];
  feedback?: Feedback[];
  service_requests?: ServiceRequest[];
  audit_log?: AuditEntry[];
  attendance?: Attendance[];
  tasks?: Task[];
  task_logs?: TaskLog[];
  expenses?: Expense[];
  gift_cards?: GiftCard[];
  money_in?: MoneyIn[];
  secrets?: Record<string, { api_key_hint: string; webhook_url: string; webhook_secret: string } & Partial<ShopKeys>>;
};

export function defaultDesign(name: string, overrides: Partial<StoreDesign> = {}): StoreDesign {
  return {
    theme: "violet",
    primary: "#9333ea",
    accent: "#6d28d9",
    font: "sans",
    layout: "grid",
    showImages: true,
    showPrices: true,
    heroTitle: name,
    heroSubtitle: "Scan, order and relax. We'll bring it to your table.",
    coverImage: "",
    logo: "",
    about: "Freshly made with love, every single day.",
    hours: "Mon – Sun · 9:00 AM – 11:00 PM",
    sections: [
      { id: "hero", enabled: true },
      { id: "menu", enabled: true },
      { id: "about", enabled: true },
      { id: "gallery", enabled: false },
      { id: "hours", enabled: true },
      { id: "contact", enabled: true },
    ],
    ...overrides,
  };
}

const daysAgo = (d: number, h = 0) => new Date(Date.now() - d * 86400000 - h * 3600000).toISOString();
const daysAhead = (d: number) => new Date(Date.now() + d * 86400000).toISOString();

export function buildSeed(): DemoDB {
  const profiles: Profile[] = [
    { id: "u-admin", email: "admin@zappshop.com", full_name: "ZappShop Admin", role: "super_admin", status: "active", created_at: daysAgo(60), last_login_at: daysAgo(0) },
    { id: "u-chai", email: "owner@chaico.demo", full_name: "Demo Café Owner", role: "owner", status: "active", created_at: daysAgo(40), last_login_at: daysAgo(0, 2) },
    { id: "u-urban", email: "hello@urbanthreads.demo", full_name: "Demo Boutique Owner", role: "owner", status: "active", created_at: daysAgo(25), last_login_at: daysAgo(1) },
    { id: "u-glow", email: "glow@studio.demo", full_name: "Demo Salon Owner", role: "owner", status: "active", created_at: daysAgo(9), last_login_at: daysAgo(3) },
    { id: "u-spice", email: "desk@spiceroute.demo", full_name: "Demo Hotel Manager", role: "owner", status: "blocked", created_at: daysAgo(31), last_login_at: daysAgo(12) },
  ];

  const stores: Store[] = [
    {
      id: "s-chai", owner_id: "u-chai", name: "Chai & Co. Café", slug: "chai-co", business_type: "cafe",
      phone: "+91 98765 43210", address: "12 MG Road, Bengaluru", tax_rate: 5, upi_id: "chaico@upi",
      plan: "pro", plan_expires_at: daysAhead(140), status: "active", created_at: daysAgo(40),
      design: defaultDesign("Chai & Co. Café", { heroSubtitle: "Small cups. Big conversations. Order straight from your table." }),
    },
    {
      id: "s-urban", owner_id: "u-urban", name: "Urban Threads", slug: "urban-threads", business_type: "retail",
      phone: "+91 91234 56780", address: "Linking Road, Mumbai", tax_rate: 12, upi_id: "urban@upi",
      plan: "starter", plan_expires_at: daysAhead(18), status: "active", created_at: daysAgo(25),
      design: defaultDesign("Urban Threads", { theme: "violet", primary: "#9333ea", accent: "#f472b6", font: "modern", heroSubtitle: "Everyday fashion, picked with care." }),
    },
    {
      id: "s-glow", owner_id: "u-glow", name: "Glow Studio", slug: "glow-studio", business_type: "salon",
      phone: "+91 99887 76655", address: "Sector 17, Chandigarh", tax_rate: 18, upi_id: "",
      plan: "free", plan_expires_at: null, status: "active", created_at: daysAgo(9),
      design: defaultDesign("Glow Studio", { theme: "minimal", font: "serif" }),
    },
    {
      id: "s-spice", owner_id: "u-spice", name: "Spice Route Hotel", slug: "spice-route", business_type: "hotel",
      phone: "+91 90000 11111", address: "Lake Road, Udaipur", tax_rate: 5, upi_id: "",
      plan: "starter", plan_expires_at: daysAhead(4), status: "suspended", created_at: daysAgo(31),
      design: defaultDesign("Spice Route Hotel", { theme: "midnight" }),
    },
  ];

  const categories: Category[] = [
    { id: "c-hot", store_id: "s-chai", name: "Hot drinks", sort: 0 },
    { id: "c-cold", store_id: "s-chai", name: "Cold drinks", sort: 1 },
    { id: "c-snacks", store_id: "s-chai", name: "Snacks", sort: 2 },
    { id: "c-dessert", store_id: "s-chai", name: "Desserts", sort: 3 },
    { id: "c-tops", store_id: "s-urban", name: "Tops", sort: 0 },
    { id: "c-hair", store_id: "s-glow", name: "Hair", sort: 0 },
  ];

  const mk = (id: string, store_id: string, category_id: string, name: string, price: number, description: string, is_veg: boolean | null = true, sort = 0): Item => ({
    id, store_id, category_id, name, price, description, is_veg, image_url: "", available: true, sort,
  });

  const items: Item[] = [
    mk("i1", "s-chai", "c-hot", "Masala Chai", 40, "Slow-brewed with ginger, cardamom and fresh milk.", true, 0),
    mk("i2", "s-chai", "c-hot", "Filter Coffee", 60, "South Indian decoction, frothy and strong.", true, 1),
    mk("i3", "s-chai", "c-hot", "Hot Chocolate", 120, "Rich Belgian cocoa topped with marshmallows.", true, 2),
    { ...mk("i4", "s-chai", "c-cold", "Cold Coffee", 140, "Blended with ice cream and a chocolate drizzle.", true, 0), variants: [{ name: "Regular", price: 140 }, { name: "Large", price: 190 }] },
    mk("i5", "s-chai", "c-cold", "Mango Lassi", 110, "Alphonso mango, thick yoghurt, a pinch of saffron.", true, 1),
    mk("i6", "s-chai", "c-cold", "Fresh Lime Soda", 80, "Sweet, salted or mixed — you choose.", true, 2),
    mk("i7", "s-chai", "c-snacks", "Samosa (2 pcs)", 50, "Crispy pastry with spiced potato filling.", true, 0),
    mk("i8", "s-chai", "c-snacks", "Veg Club Sandwich", 150, "Triple-layer with coleslaw and fries.", true, 1),
    mk("i9", "s-chai", "c-snacks", "Paneer Tikka Roll", 170, "Smoky paneer, mint chutney, onions.", true, 2),
    mk("i10", "s-chai", "c-snacks", "Chicken Burger", 190, "Crispy fillet, cheese, house sauce.", false, 3),
    mk("i11", "s-chai", "c-snacks", "Peri Peri Fries", 120, "Golden fries tossed in peri peri spice.", true, 4),
    mk("i12", "s-chai", "c-dessert", "Walnut Brownie", 130, "Warm, fudgy, served with ice cream.", true, 0),
    mk("i13", "s-chai", "c-dessert", "Gulab Jamun (2 pcs)", 70, "Soft, syrupy, straight from the kadhai.", true, 1),
    mk("i14", "s-urban", "c-tops", "Linen Shirt", 1499, "Breathable summer linen.", null, 0),
    mk("i15", "s-urban", "c-tops", "Graphic Tee", 699, "100% cotton, oversized fit.", null, 1),
    mk("i16", "s-glow", "c-hair", "Haircut & Styling", 499, "Wash, cut and blow-dry.", null, 0),
  ];

  const tables: DiningTable[] = ["T1", "T2", "T3", "T4", "T5", "T6"].map((label, i) => ({
    id: `t${i + 1}`, store_id: "s-chai", label,
  }));

  const line = (it: Item, qty: number) => ({ item_id: it.id, name: it.name, price: it.price, qty });
  const byId = (id: string) => items.find((i) => i.id === id)!;
  const order = (n: number, table: string, lines: ReturnType<typeof line>[], status: Order["status"], at: string, name = "Guest"): Order => {
    const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
    const tax = Math.round(subtotal * 5) / 100;
    return { id: `o${n}`, store_id: "s-chai", number: n, table_label: table, customer_name: name, customer_phone: "", note: "", lines, subtotal, tax, total: subtotal + tax, status, payment_status: "unpaid", payment_mode: null, paid_at: null, created_at: at };
  };

  const orders: Order[] = [
    order(101, "T2", [line(byId("i1"), 2), line(byId("i7"), 1)], "new", daysAgo(0, 0.05), "Riya"),
    order(102, "T5", [line(byId("i4"), 1), line(byId("i9"), 1)], "new", daysAgo(0, 0.1)),
    order(103, "T1", [line(byId("i2"), 2), line(byId("i8"), 1)], "preparing", daysAgo(0, 0.3), "Kabir"),
    order(104, "T3", [line(byId("i12"), 2)], "ready", daysAgo(0, 0.5)),
    order(105, "T4", [line(byId("i5"), 3), line(byId("i11"), 1)], "served", daysAgo(0, 1.5)),
  ];

  const invoices: Invoice[] = [];
  let num = 1001;
  for (let d = 6; d >= 0; d--) {
    const count = 3 + ((d * 7) % 5);
    for (let k = 0; k < count; k++) {
      const a = items[(d + k) % 13];
      const b = items[(d * 3 + k + 4) % 13];
      const lines = [line(a, 1 + (k % 3)), line(b, 1)];
      const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
      const tax = Math.round(subtotal * 5) / 100;
      invoices.push({
        id: `inv${num}`, store_id: "s-chai", number: num++, customer_name: "", customer_phone: "",
        lines, subtotal, discount: 0, tax, total: subtotal + tax,
        payment_mode: (["cash", "upi", "card"] as const)[k % 3], created_at: daysAgo(d, k + 1),
      });
    }
  }

  return { profiles, stores, categories, items, tables, orders, invoices };
}

export const DEMO_ACCOUNTS = {
  owner: "owner@chaico.demo",
  admin: "admin@zappshop.com",
};
