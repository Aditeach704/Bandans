export type ProductCategory = 'agarbatti' | 'dhoop' | 'dhuno' | 'puja' | 'combo';

export type LanguageCode = 'en' | 'bn' | 'hi';

export type ThemeMode = 'light' | 'dark';

export type OrderMode = 'retail' | 'dukan' | 'wholesale';

export type OrderStatus =
  | 'New'
  | 'Confirmed'
  | 'Packed'
  | 'Out for delivery'
  | 'Delivered'
  | 'Cancelled';

export type PaymentStatus = 'Pending' | 'Paid' | 'Failed' | 'Refunded';

export type PaymentMethod = 'cod' | 'online';

export interface DukandarFreeGiftRule {
  productId: string;
  name: string;
  qtyPerFullPack: number;
  minPacks: number;
}

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  price: number;
  usp?: number;
  uspOptions?: Record<string, number>;
  dukandarPackSize?: number;
  dukandarUnit?: 'dozen' | 'pack';
  dukandarAllowHalf?: boolean;
  dukandarFreeGift?: DukandarFreeGiftRule;
  priceOptions?: number[];
  pack: string;
  description: string;
  image: string;
  stock: number;
  isCombo?: boolean;
  bundleItems?: string;
  updatedAt?: string;
}

export interface CartItem {
  productId: string;
  unitPrice?: number;
  quantity: number;
}

export interface WholesaleTier {
  minQty: number;
  discountPercent: number;
  label: string;
}

export interface HydratedCartLine {
  lineKey: string;
  product: Product;
  variantPrice?: number;
  baseUnitPrice: number;
  unitPrice: number;
  discountPercent: number;
  quantity: number;
  rawLineTotal: number;
  savings: number;
  lineTotal: number;
  unitLabel?: string;
  pieceCount?: number;
  isFreeGift?: boolean;
  giftNote?: string;
}

export interface OrderLineItem {
  productId: string;
  name: string;
  baseUnitPrice?: number;
  unitPrice: number;
  discountPercent?: number;
  savings?: number;
  quantity: number;
  lineTotal: number;
  unitLabel?: string;
  pieceCount?: number;
  isFreeGift?: boolean;
}

export interface DeliveryDetails {
  recipient: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pin: string;
  landmark: string;
  notes: string;
}

export type UserRole = 'customer' | 'dukandar' | 'staff' | 'admin';

export interface UserAddress {
  address: string;
  city: string;
  state: string;
  pin: string;
  landmark: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  verified: boolean;
  active: boolean;
  shopName?: string;
  shopAddress?: string;
  gstNumber?: string;
  defaultAddress?: UserAddress;
  wishlist?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthBootstrapStatus {
  adminClaimed: boolean;
  smtpConfigured: boolean;
}

export interface AdminUserRow extends UserProfile {
  orderCount: number;
  totalSpent: number;
}

export interface Review {
  id: string;
  productId: string;
  productName?: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  photo?: string;
  verifiedBuyer: boolean;
  createdAt: string;
}

export interface StaffSummary {
  totalOrders: number;
  newOrders: number;
  confirmed: number;
  packed: number;
  outForDelivery: number;
  delivered: number;
  cancelled: number;
  paidRevenue: number;
  pendingAmount: number;
  lowStockCount?: number;
  outOfStockCount?: number;
  serverTime: string;
}

export interface AdminSummary {
  totalOrders: number;
  pendingOrders: number;
  paidRevenue: number;
  totalOrderValue: number;
  customers: number;
  staff: number;
  products: number;
  lowStockCount?: number;
  outOfStockCount?: number;
  totalUnitsSold?: number;
  totalReviews?: number;
  byStatus: Record<OrderStatus, number>;
  serverTime?: string;
}

export interface AdminSettings {
  company: string;
  founded: number;
  founder: string;
  email: string;
  flatShippingFee: number;
  freeShippingThreshold: number;
  lowStockThreshold: number;
  wholesaleTiers: WholesaleTier[];
  secretsStatus: {
    adminEnvConfigured: boolean;
    staffEnvConfigured: boolean;
    smtpConfigured: boolean;
  };
}

export interface Order {
  id: string;
  userId?: string;
  customer?: {
    name: string;
    email: string;
    phone: string;
  };
  orderMode?: OrderMode;
  priceType?: 'MRP' | 'USP';
  items: OrderLineItem[];
  rawSubtotal?: number;
  bulkDiscount?: number;
  subtotal: number;
  couponCode?: string;
  couponDiscount?: number;
  shipping: number;
  tip?: number;
  total: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  delivery: DeliveryDetails;
  assignedTo: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminNotification {
  id: string;
  type: 'order_completed' | 'order_placed' | 'order_updated' | 'manager_report';
  orderId: string;
  message: string;
  actorName: string;
  actorRole: UserRole;
  createdAt: string;
  read: boolean;
}

export type StaffDepartment = 'manufacturer' | 'delivery' | 'manager';

export interface AdminInvite {
  id: string;
  name: string;
  email: string;
  phone: string;
  active: boolean;
  addedBy: string;
  isPrimary?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StaffMemberProfile extends UserProfile {
  department?: StaffDepartment;
}

export type ManufacturingUnit = 'pcs' | 'packs' | 'boxes' | 'kg';

export interface ManufacturingLog {
  id: string;
  date: string;
  productId?: string;
  productName: string;
  quantity: number;
  unit: ManufacturingUnit;
  unitCost: number;
  totalCost: number;
  notes: string;
  loggedByUid: string;
  loggedByName: string;
  loggedByEmail: string;
  createdAt: string;
}

export type DeliveryPaymentMode = 'cash' | 'upi' | 'mixed';

export interface DeliveryLog {
  id: string;
  date: string;
  orderId?: string;
  recipientName?: string;
  itemsSummary: string;
  deliveredQty: number;
  pendingQty: number;
  timeTakenMinutes: number;
  moneyCollected: number;
  paymentMode: DeliveryPaymentMode;
  notes: string;
  loggedByUid: string;
  loggedByName: string;
  loggedByEmail: string;
  createdAt: string;
}

export interface ManagerReport {
  id: string;
  date: string;
  periodLabel: string;
  totalRevenue: number;
  cashCollected: number;
  manufacturingCost: number;
  extraExpenses: number;
  totalProfit: number;
  totalManufacturedUnits: number;
  totalDeliveredQty: number;
  totalLeftToDeliver: number;
  totalDeliveryMinutes: number;
  totalOrders: number;
  deliveredOrders: number;
  pendingOrders: number;
  notes: string;
  status: 'Submitted' | 'Reviewed';
  sentByUid: string;
  sentByName: string;
  sentByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerNotification {
  id: string;
  userId: string;
  orderId: string;
  status: OrderStatus;
  message: string;
  createdAt: string;
  read: boolean;
}

export interface Coupon {
  code: string;
  title: string;
  discountType: 'percent' | 'flat';
  value: number;
  minOrder: number;
  active: boolean;
  updatedAt?: string;
}

export interface StockAlert {
  id: string;
  productId: string;
  productName: string;
  contact: string;
  userId?: string;
  createdAt: string;
}

export type CreditStatus = 'Pending' | 'Partial' | 'Settled';

export interface CreditLedgerEntry {
  id: string;
  shopName: string;
  ownerName: string;
  phone: string;
  orderId?: string;
  totalAmount: number;
  paidAmount: number;
  balance: number;
  dueDate?: string;
  status: CreditStatus;
  notes: string;
  loggedByUid: string;
  loggedByName: string;
  createdAt: string;
  updatedAt: string;
}

export type AttendanceStatus = 'Present' | 'Half-day' | 'Absent';
export type AttendanceRole = 'manufacturer' | 'delivery' | 'manager' | 'other';

export interface AttendanceRecord {
  id: string;
  date: string;
  staffName: string;
  staffEmail: string;
  role: AttendanceRole;
  status: AttendanceStatus;
  dailyWage: number;
  payableAmount: number;
  notes: string;
  loggedByUid: string;
  loggedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface FestivalBanner {
  enabled: boolean;
  badge: string;
  title: string;
  subtitle: string;
  couponCode: string;
  ctaLabel: string;
  updatedAt?: string;
}

export type AppView = 'home' | 'story' | 'track' | 'faq' | 'auth' | 'account' | 'staff' | 'admin';
