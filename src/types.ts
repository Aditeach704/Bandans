export type ProductCategory = 'agarbatti' | 'dhoop' | 'dhuno' | 'puja';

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

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  price: number;
  usp?: number;
  priceOptions?: number[];
  pack: string;
  description: string;
  image: string;
  stock: number;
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
  baseUnitPrice: number;
  unitPrice: number;
  discountPercent: number;
  quantity: number;
  rawLineTotal: number;
  savings: number;
  lineTotal: number;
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
  type: 'order_completed' | 'order_placed' | 'order_updated';
  orderId: string;
  message: string;
  actorName: string;
  actorRole: UserRole;
  createdAt: string;
  read: boolean;
}

export type AppView = 'home' | 'story' | 'track' | 'faq' | 'auth' | 'account' | 'staff' | 'admin';
