export type Role = "owner" | "staff" | "super_admin";
export type UserStatus = "active" | "blocked";

export type Profile = {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  status: UserStatus;
  created_at: string;
  last_login_at: string | null;
};

export type BusinessType =
  | "restaurant"
  | "cafe"
  | "hotel"
  | "retail"
  | "grocery"
  | "salon"
  | "pharmacy"
  | "other";

export type PlanId = "free" | "starter" | "pro";

export type ThemeId = "blush" | "violet" | "midnight" | "minimal";
export type FontId = "sans" | "serif" | "modern";
export type SectionId = "hero" | "about" | "menu" | "gallery" | "hours" | "contact";

export type StoreDesign = {
  theme: ThemeId;
  primary: string;
  accent: string;
  font: FontId;
  layout: "grid" | "list";
  showImages: boolean;
  showPrices: boolean;
  heroTitle: string;
  heroSubtitle: string;
  coverImage: string;
  logo: string;
  about: string;
  hours: string;
  sections: { id: SectionId; enabled: boolean }[];
};

export type Store = {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  business_type: BusinessType;
  phone: string;
  address: string;
  tax_rate: number;
  upi_id: string;
  plan: PlanId;
  plan_expires_at: string | null;
  status: "active" | "suspended";
  design: StoreDesign;
  created_at: string;
};

export type Category = {
  id: string;
  store_id: string;
  name: string;
  sort: number;
};

export type Item = {
  id: string;
  store_id: string;
  category_id: string | null;
  name: string;
  description: string;
  price: number;
  image_url: string;
  is_veg: boolean | null;
  available: boolean;
  sort: number;
};

export type DiningTable = {
  id: string;
  store_id: string;
  label: string;
};

export type Line = {
  item_id: string | null;
  name: string;
  price: number;
  qty: number;
};

export type OrderStatus = "new" | "preparing" | "ready" | "served" | "cancelled";

export type Order = {
  id: string;
  store_id: string;
  number: number;
  table_label: string | null;
  customer_name: string;
  customer_phone: string;
  note: string;
  lines: Line[];
  subtotal: number;
  tax: number;
  total: number;
  status: OrderStatus;
  created_at: string;
};

export type PaymentMode = "cash" | "upi" | "card";

export type Invoice = {
  id: string;
  store_id: string;
  number: number;
  customer_name: string;
  customer_phone: string;
  lines: Line[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  payment_mode: PaymentMode;
  created_at: string;
};

export type PublicStore = {
  store: Store;
  categories: Category[];
  items: Item[];
};

/** A kitchen device signed in with the store link + kitchen code. */
export type KitchenSession = {
  storeId: string;
  name: string;
  slug: string;
  business_type: BusinessType;
  code: string;
};

/** What a customer's phone can see about its own orders (no names/phones). */
export type TrackedOrder = Pick<Order, "id" | "number" | "table_label" | "lines" | "subtotal" | "tax" | "total" | "status" | "created_at">;
