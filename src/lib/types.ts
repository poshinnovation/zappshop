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
  /** Billing, GST, loyalty and feature switches (stores.settings). */
  settings?: StoreSettings;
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
  /** GST % for this item; null/undefined = the store's default rate. */
  tax_rate?: number | null;
  /** HSN (goods) or SAC (services) code printed on GST bills. */
  hsn?: string;
  /** Short code typed at the counter for fast billing, e.g. "MC". */
  code?: string;
  barcode?: string;
  /** pcs, kg, g, l, ml, plate… kg/g/l/ml allow decimal quantities. */
  unit?: string;
  mrp?: number | null;
  /** Purchase / making cost, for profit reports. */
  cost?: number | null;
  track_stock?: boolean;
  stock?: number;
  /** Alert when stock falls to this level. */
  low_stock?: number;
  /** Extras the customer can pick (toppings, add-ons). */
  addons?: AddonGroup[];
  /** Raw materials used per 1 unit sold (deducted from stock). */
  recipe?: RecipeLine[];
  /** Kitchen section that prepares it (Kitchen, Bar, Bakery…). Empty = main kitchen. */
  station?: string;
  batch?: string;
  expiry?: string | null;
  /** Combo / meal deal: the items inside (their stock is used when the combo sells). */
  combo?: ComboPart[];
};

export type ComboPart = { item_id: string; name: string; qty: number };

export type AddonOption = { name: string; price: number };
/** A choice on an item: "Extra toppings" (pick up to 3) or "Spice level" (pick 1). */
export type AddonGroup = { name: string; min: number; max: number; options: AddonOption[] };
export type ChosenAddon = { group: string; name: string; price: number };
export type RecipeLine = { ingredient_id: string; qty: number };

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
  /** Chosen extras (their prices are already included in price). */
  addons?: ChosenAddon[];
  /** GST % of this line (missing = the store's default rate). */
  tax_rate?: number;
  hsn?: string;
  unit?: string;
  station?: string;
  /** Cooking note for this dish. */
  note?: string;
  /** What a combo contains (shown on kitchen tickets). */
  combo?: { name: string; qty: number }[];
};

export type OrderStatus = "new" | "preparing" | "ready" | "served" | "cancelled";

/** unpaid → claimed (customer says they paid by UPI) → paid (shop confirmed; bill created) */
export type PaymentStatus = "unpaid" | "claimed" | "paid";

export type OrderType = "dine_in" | "takeaway" | "delivery";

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
  order_type?: OrderType;
  /** Delivery address (delivery orders). */
  address?: string;
  /** Where the order came from: "" (own: QR / website / staff), "swiggy", "zomato"… */
  source?: string;
  /** Staff member who took the order (captain app). */
  staff_name?: string;
  /** The aggregator's own order id (orders from the API). */
  external_id?: string | null;
  created_at: string;
};

/** cash / upi / card; mixed = several methods (see payments); due = on credit (khata); online = paid to an aggregator. */
export type PaymentMode = "cash" | "upi" | "card" | "mixed" | "due" | "online" | "wallet" | "gift";
/** wallet = the customer's prepaid balance; gift = a gift card (ref = its code). */
export type PayMethod = "cash" | "upi" | "card" | "due" | "online" | "wallet" | "gift";
export type Payment = { mode: PayMethod; amount: number; ref?: string };
export type TaxSlab = { rate: number; taxable: number; tax: number };
export type InvoiceStatus = "paid" | "due" | "void";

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
  /* ---- GST, charges and payments (optional: older bills don't have them) ---- */
  order_type?: OrderType;
  table_label?: string | null;
  source?: string;
  service_charge?: number;
  packaging?: number;
  delivery_charge?: number;
  round_off?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  tax_breakup?: TaxSlab[];
  tax_inclusive?: boolean;
  payments?: Payment[];
  status?: InvoiceStatus;
  void_reason?: string;
  voided_at?: string | null;
  /** Hidden from bill lists and reports (only shops not registered for GST, on 0% GST bills). */
  hidden?: boolean;
  discount_reason?: string;
  coupon_code?: string;
  points_redeemed?: number;
  points_earned?: number;
  customer_gstin?: string;
  staff_name?: string;
  note?: string;
  order_ids?: string[];
  /** Aggregator commission on this bill (₹), for payout reconciliation. */
  commission?: number;
  /** Set on bills made offline, so they sync only once. */
  local_id?: string;
  /** Bill made offline and not uploaded yet (never stored on the server). */
  pending?: boolean;
};

/* ------------------------------------------------------------------ */
/* Store settings (stores.settings)                                    */
/* ------------------------------------------------------------------ */

export type OrderSource = { id: string; name: string; commission: number };

export type StoreSettings = {
  /** GST number. Empty = not registered for GST. */
  gstin?: string;
  legalName?: string;
  fssai?: string;
  /** Prices already include GST (common in retail / MRP). */
  taxInclusive?: boolean;
  /** Customer in another state: IGST instead of CGST + SGST (default for bills). */
  interState?: boolean;
  /** Service charge % on dine-in bills (0 = off). */
  serviceCharge?: number;
  /** ₹ added to takeaway / delivery bills. */
  packagingCharge?: number;
  deliveryCharge?: number;
  /** Minimum order for delivery (₹). */
  minDelivery?: number;
  /** Round the total to the nearest rupee. */
  roundOff?: boolean;
  /** Text printed at the bottom of bills. */
  billFooter?: string;
  /** Order types customers can choose on the website (dine-in is always on with a table QR). */
  takeaway?: boolean;
  delivery?: boolean;
  callWaiter?: boolean;
  reservations?: boolean;
  feedback?: boolean;
  loyalty?: { enabled: boolean; earnPer100: number; pointValue: number; minRedeem: number };
  /** Aggregators / channels with their commission %. */
  sources?: OrderSource[];
  /** Kitchen sections, e.g. ["Kitchen", "Bar"]. */
  stations?: string[];
  /** Hide the "Powered by ZappShop" line on bills. */
  hideBranding?: boolean;
  /** Shop address details for GST e-invoices. */
  city?: string;
  pin?: string;
  /** Customers can pay their table bill online (shop's Razorpay, auto-confirmed). */
  onlinePay?: boolean;
  /** Send the bill on WhatsApp automatically (shop's WhatsApp Business account). */
  waAuto?: boolean;
  /** Time-based discounts (happy hours). */
  happyHours?: HappyHour[];
  /** Menu timings: a category is only served between these times (category id → window). */
  catHours?: Record<string, { from: string; to: string }>;
  /** Membership plans customers can buy. */
  memberships?: MembershipPlan[];
  /** Google review link: happy customers (4–5★) are asked to review the shop there. */
  googleReview?: string;
  /** Daily sales summary to the owner on WhatsApp (shop's WhatsApp Business). The number is kept privately (store_secrets.summary_phone). */
  dailySummary?: { on: boolean; template: string };
};

/** days: 0 = Sunday … 6 = Saturday (empty = every day); from/to "HH:MM"; cats empty = whole menu. */
export type HappyHour = { id: string; name: string; days: number[]; from: string; to: string; pct: number; cats: string[]; active: boolean };
export type MembershipPlan = { id: string; name: string; price: number; days: number; discount: number };

/* ------------------------------------------------------------------ */
/* Staff, customers, inventory, reservations…                          */
/* ------------------------------------------------------------------ */

export type StaffRole = "manager" | "cashier" | "captain" | "kitchen";
export type Perm = "bill" | "orders" | "discount" | "void" | "delete" | "reports" | "menu" | "inventory" | "customers";

export type StaffMember = {
  id: string;
  store_id: string;
  email: string;
  name: string;
  role: StaffRole;
  perms: Perm[];
  active: boolean;
  /** Pay: monthly salary, or ₹ per day / per hour worked. */
  salary?: number;
  pay_type?: "month" | "day" | "hour";
  created_at: string;
};

/** Who is using the dashboard: the owner (all rights) or a staff member. */
export type Access = { role: "owner" | StaffRole; perms: Perm[]; name: string };

export type Customer = {
  id: string;
  store_id: string;
  phone: string;
  name: string;
  email: string;
  birthday: string | null;
  gstin: string;
  notes: string;
  address?: string;
  pin?: string;
  visits: number;
  spent: number;
  points: number;
  /** Money the customer owes (bills on credit). */
  due: number;
  /** Prepaid money kept with the shop. */
  wallet?: number;
  /** Membership plan id and end date. */
  member_plan?: string;
  member_until?: string | null;
  last_visit: string | null;
  created_at: string;
};

export type Coupon = {
  id: string;
  store_id: string;
  code: string;
  kind: "percent" | "flat";
  value: number;
  min_bill: number;
  max_discount: number;
  expires_at: string | null;
  max_uses: number;
  used: number;
  active: boolean;
  created_at: string;
};

export type Ingredient = { id: string; store_id: string; name: string; unit: string; stock: number; low_stock: number; cost: number; created_at: string };

export type Vendor = { id: string; store_id: string; name: string; phone: string; gstin: string; address: string; created_at: string };

export type PurchaseLine = { kind: "item" | "ingredient"; ref_id: string; name: string; qty: number; cost: number };
export type Purchase = { id: string; store_id: string; vendor_id: string | null; vendor_name: string; bill_no: string; lines: PurchaseLine[]; total: number; paid: boolean; note: string; created_at: string };

export type StockMove = { id: string; store_id: string; item_id: string | null; ingredient_id: string | null; qty: number; reason: string; ref: string; created_at: string };

export type Reservation = {
  id: string;
  store_id: string;
  name: string;
  phone: string;
  party: number;
  at: string;
  note: string;
  status: "requested" | "confirmed" | "seated" | "cancelled" | "no_show";
  table_label: string;
  source: string;
  /** Salons / services: what, with whom, how long (minutes). */
  service?: string;
  staff_name?: string;
  duration?: number;
  created_at: string;
};

export type Expense = { id: string; store_id: string; day: string; category: string; amount: number; mode: string; note: string; staff_name: string; created_at: string };
export type GiftCard = { id: string; store_id: string; code: string; initial: number; balance: number; name: string; phone: string; expires_at: string | null; active: boolean; created_at: string };
export type MoneyIn = { id: string; store_id: string; kind: "wallet_topup" | "wallet_refund" | "gift_card" | "membership"; amount: number; mode: string; customer_phone: string; customer_name: string; ref: string; note: string; staff_name: string; created_at: string };

export type Feedback = { id: string; store_id: string; rating: number; comment: string; name: string; phone: string; order_number: number | null; created_at: string };

export type ServiceRequest = { id: string; store_id: string; table_label: string; kind: "waiter" | "water" | "bill"; done: boolean; created_at: string };

export type AuditEntry = { id: string; store_id: string; actor: string; action: string; detail: Record<string, unknown>; created_at: string };

export type Task = { id: string; store_id: string; title: string; shift: "opening" | "closing" | "any"; active: boolean; sort: number; created_at: string };
export type TaskLog = { id: string; store_id: string; task_id: string; day: string; done_by: string; created_at: string };

export type Attendance = { id: string; store_id: string; user_id: string; name: string; clock_in: string; clock_out: string | null };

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
