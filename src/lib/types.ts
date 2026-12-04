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
  /** Optional photo of the shop's UPI QR (used when there is no UPI ID). */
  upiQr?: string;
  logo: string;
  about: string;
  hours: string;
  sections: { id: SectionId; enabled: boolean }[];
  /* ---- Menu look (all optional; see designOf() for defaults) ---- */
  /** classic = photo beside text · grid = tiles · showcase = big photos · compact = text menu */
  menuStyle?: MenuStyle;
  imageShape?: ImageShape;
  /** none · lift (rises on touch) · tilt (3D tilt + shine) · glass (frosted 3D glass) · float (gently floating) */
  cardEffect?: CardEffect;
  /** How items appear while scrolling. */
  entrance?: Entrance;
  corners?: Corners;
  /** Card size: sm = compact (more dishes per screen) · md · lg = big photos */
  cardSize?: CardSize;
  /** Dishes side by side on phones (bigger screens get one more). */
  columns?: 1 | 2 | 3;
  /** How customers move between categories. */
  catNav?: CatNav;
  /** How the category list is shown: sideways chips, a dropdown list, or all names in a grid. */
  catPicker?: "chips" | "dropdown" | "grid";
  /** Show dish descriptions on the menu cards (default on). Customers can still tap a dish to read it. */
  showDesc?: boolean;
  /** Category slides: dishes per page (all pages the same size). */
  perPage?: 10 | 12 | 15;
  /** Show the green/red veg dot next to dish names (default on). */
  showVeg?: boolean;
  logoShape?: "rounded" | "circle" | "square";
  logoSize?: "md" | "lg" | "xl";
  heroAlign?: "left" | "center";
  /** Customers pay by UPI QR on their phone, or only at the counter (no QR shown). */
  payMode?: "upi" | "counter";
  /** false = delete finished orders and bills after each day (privacy). Default true. */
  keepRecords?: boolean;
  /** QR card design (QR codes page). */
  qr?: Partial<QrDesign>;
};

export type QrDesign = {
  template: "classic" | "bold" | "minimal" | "dark";
  dots: "square" | "rounded" | "dots";
  eyes: "square" | "rounded" | "circle";
  /** brand = gradient in the store colours; custom = fg on bg */
  colorMode: "brand" | "custom";
  fg: string;
  bg: string;
  logoCenter: boolean;
  showHeader: boolean;
  showLabel: boolean;
  headline: string;
  footer: string;
};

export type MenuStyle = "classic" | "grid" | "showcase" | "compact" | "strip";
/** scroll = all categories down the page · slides = one category at a time (swipe) · accordion = tap to open · rows = sideways row per category */
export type CatNav = "scroll" | "slides" | "accordion" | "rows";
export type ImageShape = "rounded" | "square" | "circle" | "wide";
export type CardEffect = "none" | "lift" | "tilt" | "glass" | "float";
export type Entrance = "fade" | "flip" | "pop";
export type Corners = "sharp" | "soft" | "round";
export type CardSize = "sm" | "md" | "lg";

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

/** One size / variation of an item, e.g. { name: "Large", price: 349 }. */
export type Variant = { name: string; price: number };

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
  /** Sizes. Empty or missing = one price (price). When set, price is the lowest size price. */
  variants?: Variant[];
};

export type DiningTable = {
  id: string;
  store_id: string;
  label: string;
};

export type Line = {
  item_id: string | null;
  /** Includes the size, e.g. "Margherita (Large)". */
  name: string;
  price: number;
  qty: number;
  /** Chosen size name, e.g. "Large". */
  variant?: string;
};

export type OrderStatus = "new" | "preparing" | "ready" | "served" | "cancelled";

/** unpaid → claimed (customer says they paid by UPI) → paid (shop confirmed; bill created) */
export type PaymentStatus = "unpaid" | "claimed" | "paid";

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
  payment_status: PaymentStatus;
  payment_mode: PaymentMode | null;
  paid_at: string | null;
  /** When the customer (or staff) asked for the bill. */
  bill_requested_at?: string | null;
  /** Private id of the customer's phone page (one visit). */
  visit_id?: string | null;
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
export type TrackedOrder = Pick<Order, "id" | "number" | "table_label" | "lines" | "subtotal" | "tax" | "total" | "status" | "payment_status" | "bill_requested_at" | "created_at">;
