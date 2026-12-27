import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { BRAND_INFO, ORDER_STATUS_OPTIONS, PAYMENT_STATUS_OPTIONS, SEED_COUPONS, SEED_PRODUCTS } from '../data/seedCatalog';
import {
  auth,
  db,
  getFriendlyFirebaseError,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  AdminInvite,
  AdminNotification,
  AdminSettings,
  AdminSummary,
  AdminUserRow,
  AttendanceRecord,
  AttendanceRole,
  AttendanceStatus,
  AuthBootstrapStatus,
  Coupon,
  CreditLedgerEntry,
  CreditStatus,
  CustomerNotification,
  DeliveryDetails,
  DeliveryLog,
  DeliveryPaymentMode,
  FestivalBanner,
  ManagerReport,
  ManufacturingLog,
  ManufacturingUnit,
  Order,
  OrderLineItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
  ProductCategory,
  Review,
  StaffDepartment,
  StaffMemberProfile,
  StaffSummary,
  StockAlert,
  UserAddress,
  UserProfile,
  UserRole,
} from '../types';
import {
  calculateTotals,
  canCancelOrder,
  clampQuantityForProduct,
  clampTip,
  computeCouponDiscount,
  csvEscape,
  formatDukandarQuantity,
  generateOrderId,
  getDukandarGiftCount,
  getDukandarPackConfig,
  getDukandarPrice,
  getLowStockSummary,
  isDukandarRole,
  LOW_STOCK_THRESHOLD,
  slugifyProductId,
  validateDeliveryDetails,
} from './storeLogic';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'aditeach704@gmail.com';
export const BOOTSTRAPPED_ADMIN_EMAILS = [
  'aditeach704@gmail.com',
  'madanmohanghatak173@gmail.com',
] as const;

export function isPrimaryAdminEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  return (BOOTSTRAPPED_ADMIN_EMAILS as readonly string[]).includes(clean);
}

const COL_PRODUCTS = 'products';
const COL_USERS = 'users';
const COL_ADMINS = 'admins';
const COL_ADMIN_INVITES = 'admin_invites';
const COL_STAFF_INVITES = 'staff_invites';
const COL_ORDERS = 'orders';
const COL_ORDER_TRACKING = 'order_tracking';
const COL_REVIEWS = 'reviews';
const COL_NOTIFICATIONS = 'notifications';
const COL_CUSTOMER_NOTIFICATIONS = 'customer_notifications';
const COL_COUPONS = 'coupons';
const COL_STOCK_ALERTS = 'stock_alerts';
const COL_MANUFACTURING_LOGS = 'manufacturing_logs';
const COL_DELIVERY_LOGS = 'delivery_logs';
const COL_MANAGER_REPORTS = 'manager_reports';
const COL_CREDIT_LEDGER = 'credit_ledger';
const COL_STAFF_ATTENDANCE = 'staff_attendance';
const COL_STORE_CONFIG = 'store_config';

function emailToKey(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function toIsoString(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string' && value) return value;
  return new Date().toISOString();
}

function mapUserDoc(id: string, data: Record<string, unknown>): UserProfile {
  return {
    id,
    name: String(data.name || ''),
    email: String(data.email || ''),
    phone: String(data.phone || ''),
    role: (data.role as UserRole) || 'customer',
    verified: Boolean(data.verified),
    active: data.active !== false,
    ...(typeof data.shopName === 'string' && data.shopName ? { shopName: data.shopName } : {}),
    ...(typeof data.shopAddress === 'string' && data.shopAddress ? { shopAddress: data.shopAddress } : {}),
    ...(typeof data.gstNumber === 'string' && data.gstNumber ? { gstNumber: data.gstNumber } : {}),
    ...(data.defaultAddress && typeof data.defaultAddress === 'object'
      ? { defaultAddress: data.defaultAddress as UserAddress }
      : {}),
    ...(Array.isArray(data.wishlist)
      ? { wishlist: data.wishlist.filter((v): v is string => typeof v === 'string') }
      : {}),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapOrderDoc(id: string, data: Record<string, unknown>): Order {
  return {
    id,
    userId: String(data.userId || ''),
    customer: data.customer as Order['customer'],
    orderMode: (data.orderMode as Order['orderMode']) || 'retail',
    priceType: (data.priceType as Order['priceType']) || 'MRP',
    items: Array.isArray(data.items) ? (data.items as OrderLineItem[]) : [],
    rawSubtotal: Number(data.rawSubtotal ?? data.subtotal ?? 0),
    bulkDiscount: Number(data.bulkDiscount ?? 0),
    subtotal: Number(data.subtotal ?? 0),
    ...(typeof data.couponCode === 'string' && data.couponCode ? { couponCode: data.couponCode } : {}),
    ...(typeof data.couponDiscount === 'number' && data.couponDiscount > 0
      ? { couponDiscount: data.couponDiscount }
      : {}),
    shipping: Number(data.shipping ?? 0),
    tip: Number(data.tip ?? 0),
    total: Number(data.total ?? 0),
    status: (data.status as OrderStatus) || 'New',
    paymentMethod: (data.paymentMethod as PaymentMethod) || 'cod',
    paymentStatus: (data.paymentStatus as PaymentStatus) || 'Pending',
    delivery: data.delivery as DeliveryDetails,
    assignedTo: String(data.assignedTo || ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapProductDoc(id: string, data: Record<string, unknown>): Product {
  const seed = SEED_PRODUCTS.find((p) => p.id === id);
  const rawUspOpts =
    data.uspOptions && typeof data.uspOptions === 'object' && !Array.isArray(data.uspOptions)
      ? (data.uspOptions as Record<string, unknown>)
      : null;
  const parsedUspOpts: Record<string, number> = {};
  if (rawUspOpts) {
    for (const [k, v] of Object.entries(rawUspOpts)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) parsedUspOpts[String(k)] = n;
    }
  }
  const hasExplicitUspOpts = Object.keys(parsedUspOpts).length > 0;
  const rawGift =
    data.dukandarFreeGift && typeof data.dukandarFreeGift === 'object'
      ? (data.dukandarFreeGift as Record<string, unknown>)
      : null;
  const dukandarFreeGift =
    rawGift &&
    typeof rawGift.productId === 'string' &&
    typeof rawGift.name === 'string' &&
    Number(rawGift.qtyPerFullPack) > 0
      ? {
          productId: rawGift.productId,
          name: rawGift.name,
          qtyPerFullPack: Math.floor(Number(rawGift.qtyPerFullPack)),
          minPacks: Math.max(1, Math.floor(Number(rawGift.minPacks) || 1)),
        }
      : seed?.dukandarFreeGift;

  return {
    id,
    name: String(data.name || ''),
    category: (data.category as ProductCategory) || 'agarbatti',
    price: Number(data.price ?? 0),
    ...(typeof data.usp === 'number' && data.usp > 0
      ? { usp: data.usp }
      : seed?.usp
      ? { usp: seed.usp }
      : {}),
    ...(hasExplicitUspOpts
      ? { uspOptions: parsedUspOpts }
      : seed?.uspOptions
      ? { uspOptions: { ...seed.uspOptions } }
      : {}),
    ...(typeof data.dukandarPackSize === 'number' && data.dukandarPackSize > 0
      ? { dukandarPackSize: Math.round(data.dukandarPackSize) }
      : seed?.dukandarPackSize
      ? { dukandarPackSize: seed.dukandarPackSize }
      : {}),
    ...(data.dukandarUnit === 'dozen' || data.dukandarUnit === 'pack'
      ? { dukandarUnit: data.dukandarUnit }
      : seed?.dukandarUnit
      ? { dukandarUnit: seed.dukandarUnit }
      : {}),
    ...(typeof data.dukandarAllowHalf === 'boolean'
      ? { dukandarAllowHalf: data.dukandarAllowHalf }
      : seed?.dukandarAllowHalf !== undefined
      ? { dukandarAllowHalf: seed.dukandarAllowHalf }
      : {}),
    ...(dukandarFreeGift ? { dukandarFreeGift } : {}),
    ...(Array.isArray(data.priceOptions) && data.priceOptions.length > 0
      ? { priceOptions: data.priceOptions.map(Number) }
      : {}),
    pack: String(data.pack || seed?.pack || 'Per piece'),
    description: String(data.description || seed?.description || ''),
    image: String(data.image || seed?.image || ''),
    stock: Number(data.stock ?? seed?.stock ?? 0),
    ...(data.isCombo === true ? { isCombo: true } : {}),
    ...(typeof data.bundleItems === 'string' && data.bundleItems ? { bundleItems: data.bundleItems } : {}),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapCustomerNotificationDoc(id: string, data: Record<string, unknown>): CustomerNotification {
  return {
    id,
    userId: String(data.userId || ''),
    orderId: String(data.orderId || ''),
    status: (data.status as OrderStatus) || 'New',
    message: String(data.message || ''),
    createdAt: toIsoString(data.createdAt),
    read: Boolean(data.read),
  };
}

function mapCouponDoc(id: string, data: Record<string, unknown>): Coupon {
  return {
    code: String(data.code || id).toUpperCase(),
    title: String(data.title || ''),
    discountType: data.discountType === 'flat' ? 'flat' : 'percent',
    value: Number(data.value ?? 0),
    minOrder: Number(data.minOrder ?? 0),
    active: data.active !== false,
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapStockAlertDoc(id: string, data: Record<string, unknown>): StockAlert {
  return {
    id,
    productId: String(data.productId || ''),
    productName: String(data.productName || ''),
    contact: String(data.contact || ''),
    ...(typeof data.userId === 'string' && data.userId ? { userId: data.userId } : {}),
    createdAt: toIsoString(data.createdAt),
  };
}

function mapReviewDoc(id: string, data: Record<string, unknown>): Review {
  return {
    id,
    productId: String(data.productId || ''),
    ...(typeof data.productName === 'string' && data.productName ? { productName: data.productName } : {}),
    userId: String(data.userId || ''),
    userName: String(data.userName || 'Shopper'),
    rating: Number(data.rating ?? 5),
    comment: String(data.comment || ''),
    ...(typeof data.photo === 'string' && data.photo ? { photo: data.photo } : {}),
    verifiedBuyer: Boolean(data.verifiedBuyer),
    createdAt: toIsoString(data.createdAt),
  };
}

function mapNotificationDoc(id: string, data: Record<string, unknown>): AdminNotification {
  return {
    id,
    type: (data.type as AdminNotification['type']) || 'order_placed',
    orderId: String(data.orderId || ''),
    message: String(data.message || ''),
    actorName: String(data.actorName || ''),
    actorRole: (data.actorRole as UserRole) || 'customer',
    createdAt: toIsoString(data.createdAt),
    read: Boolean(data.read),
  };
}

function mapAdminInviteDoc(id: string, data: Record<string, unknown>): AdminInvite {
  const email = String(data.email || '');
  return {
    id,
    name: String(data.name || ''),
    email,
    phone: String(data.phone || ''),
    active: data.active !== false,
    addedBy: String(data.addedBy || ''),
    isPrimary: isPrimaryAdminEmail(email),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapManufacturingLogDoc(id: string, data: Record<string, unknown>): ManufacturingLog {
  return {
    id,
    date: String(data.date || ''),
    ...(typeof data.productId === 'string' && data.productId ? { productId: data.productId } : {}),
    productName: String(data.productName || ''),
    quantity: Number(data.quantity ?? 0),
    unit: (data.unit as ManufacturingUnit) || 'pcs',
    unitCost: Number(data.unitCost ?? 0),
    totalCost: Number(data.totalCost ?? 0),
    notes: String(data.notes || ''),
    loggedByUid: String(data.loggedByUid || ''),
    loggedByName: String(data.loggedByName || ''),
    loggedByEmail: String(data.loggedByEmail || ''),
    createdAt: toIsoString(data.createdAt),
  };
}

function mapDeliveryLogDoc(id: string, data: Record<string, unknown>): DeliveryLog {
  return {
    id,
    date: String(data.date || ''),
    ...(typeof data.orderId === 'string' && data.orderId ? { orderId: data.orderId } : {}),
    ...(typeof data.recipientName === 'string' && data.recipientName
      ? { recipientName: data.recipientName }
      : {}),
    itemsSummary: String(data.itemsSummary || ''),
    deliveredQty: Number(data.deliveredQty ?? 0),
    pendingQty: Number(data.pendingQty ?? 0),
    timeTakenMinutes: Number(data.timeTakenMinutes ?? 0),
    moneyCollected: Number(data.moneyCollected ?? 0),
    paymentMode: (data.paymentMode as DeliveryPaymentMode) || 'cash',
    notes: String(data.notes || ''),
    loggedByUid: String(data.loggedByUid || ''),
    loggedByName: String(data.loggedByName || ''),
    loggedByEmail: String(data.loggedByEmail || ''),
    createdAt: toIsoString(data.createdAt),
  };
}

function mapManagerReportDoc(id: string, data: Record<string, unknown>): ManagerReport {
  return {
    id,
    date: String(data.date || ''),
    periodLabel: String(data.periodLabel || 'Daily Summary'),
    totalRevenue: Number(data.totalRevenue ?? 0),
    cashCollected: Number(data.cashCollected ?? 0),
    manufacturingCost: Number(data.manufacturingCost ?? 0),
    extraExpenses: Number(data.extraExpenses ?? 0),
    totalProfit: Number(data.totalProfit ?? 0),
    totalManufacturedUnits: Number(data.totalManufacturedUnits ?? 0),
    totalDeliveredQty: Number(data.totalDeliveredQty ?? 0),
    totalLeftToDeliver: Number(data.totalLeftToDeliver ?? 0),
    totalDeliveryMinutes: Number(data.totalDeliveryMinutes ?? 0),
    totalOrders: Number(data.totalOrders ?? 0),
    deliveredOrders: Number(data.deliveredOrders ?? 0),
    pendingOrders: Number(data.pendingOrders ?? 0),
    notes: String(data.notes || ''),
    status: data.status === 'Reviewed' ? 'Reviewed' : 'Submitted',
    sentByUid: String(data.sentByUid || ''),
    sentByName: String(data.sentByName || ''),
    sentByEmail: String(data.sentByEmail || ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

// ---------- Auth readiness ----------

let authReadyPromise: Promise<FirebaseUser | null> | null = null;

function waitForAuthReady(): Promise<FirebaseUser | null> {
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  if (!authReadyPromise) {
    authReadyPromise = new Promise((resolve) => {
      const unsub = onAuthStateChanged(auth, (user) => {
        unsub();
        resolve(user);
      });
    });
  }
  return authReadyPromise;
}

async function requireFirebaseUser(): Promise<FirebaseUser> {
  const user = await waitForAuthReady();
  if (!user) throw new Error('Please sign in with Google to continue.');
  return user;
}

async function getCurrentUserProfile(): Promise<UserProfile | null> {
  const fbUser = await waitForAuthReady();
  if (!fbUser) return null;
  const path = `${COL_USERS}/${fbUser.uid}`;
  try {
    const snap = await getDoc(doc(db, COL_USERS, fbUser.uid));
    if (!snap.exists()) return null;
    return mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function requireProfile(): Promise<UserProfile> {
  const profile = await getCurrentUserProfile();
  if (!profile) throw new Error('Please sign in with Google to continue.');
  if (!profile.active) throw new Error('This account has been disabled.');
  return profile;
}

async function requireRole(...roles: UserRole[]): Promise<UserProfile> {
  const profile = await requireProfile();
  if (!roles.includes(profile.role)) {
    throw new Error('You do not have permission for this action.');
  }
  return profile;
}

function buildUserRows(users: UserProfile[], orders: Order[]): AdminUserRow[] {
  const stats = new Map<string, { orderCount: number; totalSpent: number }>();
  for (const order of orders) {
    if (!order.userId) continue;
    const prev = stats.get(order.userId) || { orderCount: 0, totalSpent: 0 };
    prev.orderCount += 1;
    if (order.status !== 'Cancelled') prev.totalSpent += order.total;
    stats.set(order.userId, prev);
  }
  return users.map((u) => {
    const s = stats.get(u.id) || { orderCount: 0, totalSpent: 0 };
    return {
      ...u,
      orderCount: s.orderCount,
      totalSpent: Math.round(s.totalSpent * 100) / 100,
    };
  });
}

// ---------- Real-time Firestore Listeners (replaces SSE cleanly) ----------

export function openSafeEventSource(
  url: string,
  listeners: Record<string, (event: MessageEvent) => void>
): () => void {
  let cancelled = false;
  let unsub: Unsubscribe | null = null;
  const emit = (name: string, payload: unknown) => {
    const handler = listeners[name];
    if (!handler) return;
    try {
      handler(new MessageEvent(name, { data: JSON.stringify(payload) }));
    } catch {
      // Ignore handler errors.
    }
  };

  if (url === '/api/reviews/stream') {
    const q = query(collection(db, COL_REVIEWS), orderBy('createdAt', 'desc'), limit(60));
    unsub = onSnapshot(
      q,
      (snap) => {
        for (const change of snap.docChanges()) {
          if (change.type === 'added') {
            emit('review:created', {
              review: mapReviewDoc(change.doc.id, change.doc.data() as Record<string, unknown>),
            });
          } else if (change.type === 'removed') {
            emit('review:deleted', { id: change.doc.id });
          }
        }
      },
      (error) => {
        console.error('Reviews live sync error:', error);
      }
    );
    return () => {
      cancelled = true;
      unsub?.();
    };
  }

  void waitForAuthReady().then((fbUser) => {
    if (cancelled || !fbUser) return;
    if (url === '/api/orders/stream') {
      const q = query(collection(db, COL_ORDERS), orderBy('createdAt', 'desc'), limit(100));
      unsub = onSnapshot(
        q,
        (snap) => {
          for (const change of snap.docChanges()) {
            const order = mapOrderDoc(change.doc.id, change.doc.data() as Record<string, unknown>);
            if (change.type === 'added') emit('order:created', { order });
            else if (change.type === 'modified') emit('order:updated', { order });
          }
        },
        (error) => {
          console.error('Orders live sync error:', error);
        }
      );
    } else if (url === '/api/admin/notifications/stream') {
      const q = query(collection(db, COL_NOTIFICATIONS), orderBy('createdAt', 'desc'), limit(50));
      unsub = onSnapshot(
        q,
        (snap) => {
          for (const change of snap.docChanges()) {
            if (change.type === 'added') {
              const notification = mapNotificationDoc(
                change.doc.id,
                change.doc.data() as Record<string, unknown>
              );
              emit('notification:created', { notification });
            }
          }
        },
        (error) => {
          console.error('Notifications live sync error:', error);
        }
      );
    } else if (url === '/api/customer/notifications/stream') {
      const q = query(
        collection(db, COL_CUSTOMER_NOTIFICATIONS),
        where('userId', '==', fbUser.uid),
        limit(40)
      );
      unsub = onSnapshot(
        q,
        (snap) => {
          for (const change of snap.docChanges()) {
            if (change.type === 'added') {
              const notification = mapCustomerNotificationDoc(
                change.doc.id,
                change.doc.data() as Record<string, unknown>
              );
              emit('customer_notification:created', { notification });
            }
          }
        },
        (error) => {
          console.error('Customer notifications live sync error:', error);
        }
      );
    } else if (url === '/api/admin/reports/stream') {
      const q = query(
        collection(db, COL_MANAGER_REPORTS),
        orderBy('createdAt', 'desc'),
        limit(50)
      );
      unsub = onSnapshot(
        q,
        (snap) => {
          for (const change of snap.docChanges()) {
            if (change.type === 'added') {
              const report = mapManagerReportDoc(
                change.doc.id,
                change.doc.data() as Record<string, unknown>
              );
              emit('report:created', { report });
            } else if (change.type === 'modified') {
              const report = mapManagerReportDoc(
                change.doc.id,
                change.doc.data() as Record<string, unknown>
              );
              emit('report:updated', { report });
            }
          }
        },
        (error) => {
          console.error('Manager reports live sync error:', error);
        }
      );
    }
  });

  return () => {
    cancelled = true;
    unsub?.();
  };
}

// ---------- Products ----------

export async function fetchProducts(): Promise<Product[]> {
  try {
    const q = query(collection(db, COL_PRODUCTS), limit(100));
    const snap = await getDocs(q);
    if (snap.empty) {
      return SEED_PRODUCTS.map((p) => ({ ...p }));
    }
    const remoteMap = new Map<string, Product>();
    for (const d of snap.docs) {
      const mapped = mapProductDoc(d.id, d.data() as Record<string, unknown>);
      if (
        mapped.category === 'combo' ||
        mapped.isCombo ||
        mapped.id === 'daily-puja-combo' ||
        mapped.id === 'evening-arati-combo' ||
        mapped.id === 'festival-puja-combo'
      ) {
        continue;
      }
      remoteMap.set(d.id, mapped);
    }
    const merged: Product[] = [];
    for (const seed of SEED_PRODUCTS) {
      merged.push(remoteMap.get(seed.id) || { ...seed });
      remoteMap.delete(seed.id);
    }
    for (const extra of remoteMap.values()) {
      merged.push(extra);
    }
    return merged;
  } catch (error) {
    console.warn('Falling back to starter catalog:', error);
    return SEED_PRODUCTS.map((p) => ({ ...p }));
  }
}

export async function syncSeedProductsToFirestore(): Promise<Product[]> {
  await requireRole('admin');
  const batch = writeBatch(db);
  for (const p of SEED_PRODUCTS) {
    const payload: Record<string, unknown> = {
      id: p.id,
      name: p.name.slice(0, 120),
      category: p.category,
      price: Number(p.price),
      pack: p.pack || 'Per piece',
      description: p.description.slice(0, 800),
      image: p.image || '',
      stock: Number(p.stock),
      updatedAt: serverTimestamp(),
    };
    if (Array.isArray(p.priceOptions) && p.priceOptions.length > 0) {
      payload.priceOptions = p.priceOptions;
    }
    if (p.usp && p.usp > 0) payload.usp = p.usp;
    if (p.uspOptions && Object.keys(p.uspOptions).length > 0) payload.uspOptions = p.uspOptions;
    if (p.dukandarPackSize) payload.dukandarPackSize = p.dukandarPackSize;
    if (p.dukandarUnit) payload.dukandarUnit = p.dukandarUnit;
    if (p.dukandarAllowHalf !== undefined) payload.dukandarAllowHalf = p.dukandarAllowHalf;
    if (p.dukandarFreeGift) payload.dukandarFreeGift = p.dukandarFreeGift;
    if (p.isCombo) payload.isCombo = true;
    if (p.bundleItems) payload.bundleItems = p.bundleItems.slice(0, 300);
    batch.set(doc(db, COL_PRODUCTS, p.id), payload, { merge: true });
  }
  try {
    await batch.commit();
    return await fetchProducts();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COL_PRODUCTS);
  }
}

export async function saveProduct(input: {
  id?: string;
  name: string;
  category: ProductCategory;
  price: number;
  usp?: number;
  uspOptions?: Record<string, number>;
  dukandarPackSize?: number;
  dukandarUnit?: 'dozen' | 'pack';
  dukandarAllowHalf?: boolean;
  priceOptions?: number[];
  pack: string;
  stock: number;
  description: string;
  isCombo?: boolean;
  bundleItems?: string;
}): Promise<Product> {
  await requireRole('admin');
  const cleanName = input.name.trim().slice(0, 120);
  if (cleanName.length < 2) throw new Error('Product name must be at least 2 characters.');
  const allowedOptions =
    Array.isArray(input.priceOptions) && input.priceOptions.length > 0
      ? Array.from(
          new Set(input.priceOptions.map(Number).filter((n) => Number.isFinite(n) && n > 0))
        )
          .sort((a, b) => a - b)
          .slice(0, 10)
      : undefined;
  const price = allowedOptions ? allowedOptions[0] : Math.max(1, Number(input.price) || 1);
  const usp =
    input.usp !== undefined && Number.isFinite(Number(input.usp)) && Number(input.usp) > 0
      ? Math.min(100000, Math.round(Number(input.usp) * 100) / 100)
      : undefined;
  const cleanUspOptions: Record<string, number> = {};
  if (input.uspOptions && typeof input.uspOptions === 'object') {
    for (const [k, v] of Object.entries(input.uspOptions)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0 && n <= 100000) {
        cleanUspOptions[String(k)] = Math.round(n * 100) / 100;
      }
    }
  }
  const stock = Math.max(0, Math.floor(Number(input.stock) || 0));

  let id = input.id || slugifyProductId(cleanName) || `item-${randomHex(2).toLowerCase()}`;
  id = id.slice(0, 120);

  const existingSnap = await getDoc(doc(db, COL_PRODUCTS, id));
  const existingImage = existingSnap.exists() ? String(existingSnap.data().image || '') : '';
  const payload: Record<string, unknown> = {
    id,
    name: cleanName,
    category: input.category,
    price,
    pack: (input.pack.trim() || 'Per piece').slice(0, 60),
    stock,
    description: input.description.trim().slice(0, 800),
    image: existingImage,
    updatedAt: serverTimestamp(),
  };
  if (usp !== undefined) payload.usp = usp;
  if (Object.keys(cleanUspOptions).length > 0) payload.uspOptions = cleanUspOptions;
  if (input.dukandarPackSize && input.dukandarPackSize > 0) {
    payload.dukandarPackSize = Math.min(1000, Math.round(input.dukandarPackSize));
  }
  if (input.dukandarUnit === 'dozen' || input.dukandarUnit === 'pack') {
    payload.dukandarUnit = input.dukandarUnit;
  }
  if (input.dukandarAllowHalf !== undefined) {
    payload.dukandarAllowHalf = Boolean(input.dukandarAllowHalf);
  }
  if (allowedOptions) payload.priceOptions = allowedOptions;
  if (input.category === 'combo' || input.isCombo) payload.isCombo = true;
  if (input.bundleItems?.trim()) payload.bundleItems = input.bundleItems.trim().slice(0, 300);

  try {
    await setDoc(doc(db, COL_PRODUCTS, id), payload);
    return {
      id,
      name: cleanName,
      category: input.category,
      price,
      ...(usp !== undefined ? { usp } : {}),
      ...(allowedOptions ? { priceOptions: allowedOptions } : {}),
      pack: String(payload.pack),
      stock,
      description: String(payload.description),
      image: existingImage,
      ...(payload.isCombo ? { isCombo: true } : {}),
      ...(payload.bundleItems ? { bundleItems: String(payload.bundleItems) } : {}),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COL_PRODUCTS}/${id}`);
  }
}

export async function deleteProduct(id: string): Promise<void> {
  await requireRole('admin');
  try {
    await deleteDoc(doc(db, COL_PRODUCTS, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL_PRODUCTS}/${id}`);
  }
}

async function compressImageToDataUrl(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 800;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas compression unavailable.'));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const out = canvas.toDataURL('image/jpeg', 0.78);
      if (out.length > 480000) {
        reject(new Error('Image is still too large after compression. Choose a smaller photo.'));
        return;
      }
      resolve(out);
    };
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = rawDataUrl;
  });
}

export async function uploadProductPhoto(id: string, file: File): Promise<Product> {
  await requireRole('admin');
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a PNG, JPG, WebP, or GIF image file.');
  }
  const dataUrl = await compressImageToDataUrl(file);
  const path = `${COL_PRODUCTS}/${id}`;
  try {
    const snap = await getDoc(doc(db, COL_PRODUCTS, id));
    const seedFallback = SEED_PRODUCTS.find((p) => p.id === id);
    const base = snap.exists()
      ? mapProductDoc(snap.id, snap.data() as Record<string, unknown>)
      : seedFallback;
    if (!base) throw new Error('Product not found.');
    const payload: Record<string, unknown> = {
      id: base.id,
      name: base.name,
      category: base.category,
      price: base.price,
      pack: base.pack,
      description: base.description,
      stock: base.stock,
      image: dataUrl,
      updatedAt: serverTimestamp(),
    };
    if (base.usp !== undefined) payload.usp = base.usp;
    if (base.priceOptions && base.priceOptions.length > 0) payload.priceOptions = base.priceOptions;
    await setDoc(doc(db, COL_PRODUCTS, id), payload);
    return { ...base, image: dataUrl, updatedAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeProductPhoto(id: string): Promise<Product> {
  await requireRole('admin');
  const path = `${COL_PRODUCTS}/${id}`;
  try {
    const snap = await getDoc(doc(db, COL_PRODUCTS, id));
    if (!snap.exists()) throw new Error('Product not found.');
    const base = mapProductDoc(snap.id, snap.data() as Record<string, unknown>);
    const payload: Record<string, unknown> = {
      id: base.id,
      name: base.name,
      category: base.category,
      price: base.price,
      pack: base.pack,
      description: base.description,
      stock: base.stock,
      image: '',
      updatedAt: serverTimestamp(),
    };
    if (base.usp !== undefined) payload.usp = base.usp;
    if (base.priceOptions && base.priceOptions.length > 0) payload.priceOptions = base.priceOptions;
    await setDoc(doc(db, COL_PRODUCTS, id), payload);
    return { ...base, image: '', updatedAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------- Public Orders ----------

export async function lookupOrder(orderId: string): Promise<Order> {
  const cleanId = orderId.trim().toUpperCase();
  if (!cleanId) throw new Error('Enter a valid order ID.');
  const fbUser = await waitForAuthReady();
  if (fbUser) {
    try {
      const snap = await getDoc(doc(db, COL_ORDERS, cleanId));
      if (snap.exists()) return mapOrderDoc(snap.id, snap.data() as Record<string, unknown>);
    } catch {
      // Fall through to public non-PII tracking doc for guests/non-owners.
    }
  }
  const trackSnap = await getDoc(doc(db, COL_ORDER_TRACKING, cleanId));
  if (!trackSnap.exists()) {
    throw new Error('No order found with that order ID.');
  }
  const d = trackSnap.data() as Record<string, unknown>;
  const updated = toIsoString(d.updatedAt);
  return {
    id: cleanId,
    orderMode: 'retail',
    priceType: 'MRP',
    items: [
      {
        productId: 'summary',
        name: `${Number(d.itemCount || 1)} item(s) — Sign in with the ordering account for full receipt`,
        unitPrice: Number(d.total || 0),
        quantity: 1,
        lineTotal: Number(d.total || 0),
      },
    ],
    subtotal: Number(d.total || 0),
    shipping: 0,
    tip: 0,
    total: Number(d.total || 0),
    status: (d.status as OrderStatus) || 'New',
    paymentMethod: 'cod',
    paymentStatus: (d.paymentStatus as PaymentStatus) || 'Pending',
    delivery: {
      recipient: 'Protected (sign in to view)',
      phone: 'Protected',
      address: 'Sign in with the ordering account to view delivery address.',
      city: '',
      state: '',
      pin: '',
      landmark: '',
      notes: '',
    },
    assignedTo: '',
    createdAt: updated,
    updatedAt: updated,
  };
}

export async function placeOrder(input: {
  items: { productId: string; unitPrice?: number; quantity: number }[];
  delivery: DeliveryDetails;
  paymentMethod: PaymentMethod;
  tip?: number;
  couponCode?: string;
  saveProfileAddress?: boolean;
}): Promise<{ order: Order; notice: string; updatedUser?: UserProfile }> {
  const user = await requireProfile();
  if (input.paymentMethod === 'online') {
    throw new Error('Online payment is currently unavailable. Please use Cash on Delivery.');
  }
  if (!input.items || input.items.length === 0) {
    throw new Error('Your shopping bag is empty.');
  }

  const useUsp = isDukandarRole(user.role);
  const catalog = await fetchProducts();
  const catalogMap = new Map(catalog.map((p) => [p.id, p]));
  const items: OrderLineItem[] = [];
  const giftItems: OrderLineItem[] = [];

  for (const rawItem of input.items.slice(0, 40)) {
    const product = catalogMap.get(rawItem.productId);
    if (!product) throw new Error('One or more products in your bag are no longer available.');
    const allowedPrices =
      Array.isArray(product.priceOptions) && product.priceOptions.length > 0
        ? product.priceOptions.map(Number)
        : [Number(product.price)];
    const baseUnitPrice =
      rawItem.unitPrice !== undefined && allowedPrices.includes(Number(rawItem.unitPrice))
        ? Number(rawItem.unitPrice)
        : allowedPrices[0];
    const quantity = clampQuantityForProduct(rawItem.quantity, product, user.role);
    const cfg = getDukandarPackConfig(product);
    const effectiveUnitPrice = useUsp ? getDukandarPrice(baseUnitPrice, product) : baseUnitPrice;
    const compareBase = useUsp ? baseUnitPrice * cfg.packSize : baseUnitPrice;
    const rawLineTotal = Math.round(compareBase * quantity * 100) / 100;
    const lineTotal = Math.round(effectiveUnitPrice * quantity * 100) / 100;
    const savings = Math.max(0, Math.round((rawLineTotal - lineTotal) * 100) / 100);
    const discountPercent =
      compareBase > 0 ? Math.max(0, Math.round(((compareBase - effectiveUnitPrice) / compareBase) * 100)) : 0;
    const unitLabel = useUsp ? formatDukandarQuantity(quantity, product) : `${quantity} pc`;
    const pieceCount = useUsp ? Math.round(quantity * cfg.packSize) : quantity;
    const displayName =
      allowedPrices.length > 1 ? `${product.name} (₹${baseUnitPrice})` : product.name;
    items.push({
      productId: allowedPrices.length > 1 ? `${product.id}::${baseUnitPrice}` : product.id,
      name: useUsp ? `${displayName} [USP · ${unitLabel}]` : displayName,
      baseUnitPrice: compareBase,
      unitPrice: effectiveUnitPrice,
      discountPercent,
      savings,
      quantity,
      lineTotal,
      unitLabel,
      pieceCount,
    });

    if (useUsp) {
      const giftQty = getDukandarGiftCount(product, quantity);
      if (giftQty > 0 && product.dukandarFreeGift) {
        const giftLabel = `${giftQty} packet${giftQty === 1 ? '' : 's'} FREE`;
        giftItems.push({
          productId: `gift::${product.id}::${product.dukandarFreeGift.productId}`,
          name: `FREE Gift: ${product.dukandarFreeGift.name} (with ${Math.floor(quantity + 1e-9)} doz ${product.name})`,
          baseUnitPrice: 0,
          unitPrice: 0,
          discountPercent: 100,
          savings: 0,
          quantity: giftQty,
          lineTotal: 0,
          unitLabel: giftLabel,
          pieceCount: giftQty,
          isFreeGift: true,
        });
      }
    }
  }
  const allItems = [...items, ...giftItems];

  const delivery: DeliveryDetails = {
    recipient: user.name.trim().slice(0, 100),
    phone: (user.phone || input.delivery.phone).trim().slice(0, 15),
    address: input.delivery.address.trim().slice(0, 240),
    city: input.delivery.city.trim().slice(0, 80),
    state: input.delivery.state.trim().slice(0, 80),
    pin: input.delivery.pin.trim().slice(0, 6),
    landmark: (input.delivery.landmark || '').trim().slice(0, 160),
    notes: (input.delivery.notes || '').trim().slice(0, 300),
  };

  const validation = validateDeliveryDetails(delivery);
  if (!validation.valid) {
    throw new Error(Object.values(validation.errors)[0] || 'Check delivery address fields.');
  }

  const prelimSubtotal = Math.round(items.reduce((s, i) => s + i.lineTotal, 0) * 100) / 100;
  let appliedCoupon: Coupon | null = null;
  let couponDiscount = 0;
  if (input.couponCode && input.couponCode.trim()) {
    const cleanCode = input.couponCode.trim().toUpperCase();
    const allCoupons = await fetchCoupons();
    const found = allCoupons.find((c) => c.code === cleanCode && c.active);
    if (found) {
      couponDiscount = computeCouponDiscount(found, prelimSubtotal);
      if (couponDiscount > 0) appliedCoupon = found;
    }
  }

  const safeTip = clampTip(input.tip);
  const { rawSubtotal, bulkDiscount, subtotal, shipping, tip, total } = calculateTotals(
    items.map((i) => ({
      lineTotal: i.lineTotal,
      rawLineTotal: Math.round((i.baseUnitPrice ?? i.unitPrice) * i.quantity * 100) / 100,
      savings: i.savings ?? 0,
    })),
    safeTip,
    couponDiscount
  );

  const orderId = generateOrderId();
  const notifId = `NTF-${randomHex(4)}`;
  const itemCount = items.reduce((s, i) => s + i.quantity, 0);
  const batch = writeBatch(db);

  const orderPayload: Record<string, unknown> = {
    id: orderId,
    userId: user.id,
    customer: {
      name: user.name.slice(0, 100),
      email: user.email.slice(0, 160),
      phone: (user.phone || delivery.phone).slice(0, 20),
    },
    orderMode: useUsp ? 'dukan' : 'retail',
    priceType: useUsp ? 'USP' : 'MRP',
    items: allItems,
    rawSubtotal,
    bulkDiscount,
    subtotal,
    shipping,
    tip,
    total,
    status: 'New',
    paymentMethod: 'cod',
    paymentStatus: 'Pending',
    delivery,
    assignedTo: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (appliedCoupon && couponDiscount > 0) {
    orderPayload.couponCode = appliedCoupon.code;
    orderPayload.couponDiscount = couponDiscount;
  }

  batch.set(doc(db, COL_ORDERS, orderId), orderPayload);

  batch.set(doc(db, COL_ORDER_TRACKING, orderId), {
    orderId,
    status: 'New',
    paymentStatus: 'Pending',
    itemCount,
    total,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, COL_NOTIFICATIONS, notifId), {
    id: notifId,
    type: 'order_placed',
    orderId,
    message: `New ${useUsp ? 'Dukan USP ' : ''}COD order ${orderId} (₹${total}${
      appliedCoupon ? `, code ${appliedCoupon.code}` : ''
    }${tip > 0 ? `, incl. ₹${tip} tip` : ''}) placed by ${delivery.recipient}${
      user.shopName ? ` (${user.shopName})` : ''
    }.`.slice(0, 400),
    actorName: user.name.slice(0, 100),
    actorRole: user.role,
    createdAt: serverTimestamp(),
    read: false,
  });

  let updatedUser: UserProfile | undefined;
  if (input.saveProfileAddress !== false && (!user.phone || !user.defaultAddress?.address)) {
    const savedAddress: UserAddress = {
      address: delivery.address,
      city: delivery.city,
      state: delivery.state,
      pin: delivery.pin,
      landmark: delivery.landmark,
    };
    batch.update(doc(db, COL_USERS, user.id), {
      phone: user.phone || delivery.phone,
      defaultAddress: savedAddress,
      updatedAt: serverTimestamp(),
    });
    updatedUser = {
      ...user,
      phone: user.phone || delivery.phone,
      defaultAddress: savedAddress,
      updatedAt: new Date().toISOString(),
    };
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COL_ORDERS}/${orderId}`);
  }

  const now = new Date().toISOString();
  const order: Order = {
    id: orderId,
    userId: user.id,
    customer: { name: user.name, email: user.email, phone: user.phone || delivery.phone },
    orderMode: useUsp ? 'dukan' : 'retail',
    priceType: useUsp ? 'USP' : 'MRP',
    items: allItems,
    rawSubtotal,
    bulkDiscount,
    subtotal,
    ...(appliedCoupon && couponDiscount > 0
      ? { couponCode: appliedCoupon.code, couponDiscount }
      : {}),
    shipping,
    tip,
    total,
    status: 'New',
    paymentMethod: 'cod',
    paymentStatus: 'Pending',
    delivery,
    assignedTo: '',
    createdAt: now,
    updatedAt: now,
  };

  return {
    order,
    ...(updatedUser ? { updatedUser } : {}),
    notice: `Order confirmed (Cash on Delivery). Delivery within 48 hours! Free shipping applied.`,
  };
}

// ---------- Auth (Google Sign-In powered by Firebase Auth) ----------

export type GoogleSignInMode =
  | 'customer_signup'
  | 'customer_login'
  | 'dukan_signup'
  | 'dukan_login'
  | 'staff_login'
  | 'admin_login';

export async function signInWithGoogleAccount(input: {
  mode: GoogleSignInMode;
  name?: string;
  phone?: string;
  shopName?: string;
  shopAddress?: string;
}): Promise<{ user: UserProfile; notice: string }> {
  let fbUser: FirebaseUser;
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    fbUser = cred.user;
  } catch (error) {
    throw new Error(getFriendlyFirebaseError(error));
  }

  const email = (fbUser.email || '').trim().toLowerCase();
  if (!email) throw new Error('Your Google account did not return an email address.');

  const isBootAdmin = isPrimaryAdminEmail(email);
  const inviteKey = emailToKey(email);
  let hasActiveAdminInvite = false;
  let hasActiveStaffInvite = false;
  try {
    const adminInviteSnap = await getDoc(doc(db, COL_ADMIN_INVITES, inviteKey));
    hasActiveAdminInvite = adminInviteSnap.exists() && adminInviteSnap.data().active === true;
  } catch {
    hasActiveAdminInvite = false;
  }
  try {
    const inviteSnap = await getDoc(doc(db, COL_STAFF_INVITES, inviteKey));
    hasActiveStaffInvite = inviteSnap.exists() && inviteSnap.data().active === true;
  } catch {
    hasActiveStaffInvite = false;
  }

  const isAuthorizedAdmin = isBootAdmin || hasActiveAdminInvite;
  const userRef = doc(db, COL_USERS, fbUser.uid);
  const userSnap = await getDoc(userRef);

  if (userSnap.exists()) {
    const existing = mapUserDoc(userSnap.id, userSnap.data() as Record<string, unknown>);
    if (!existing.active) {
      await signOut(auth);
      throw new Error('This account has been disabled.');
    }

    if (input.mode === 'admin_login') {
      if (existing.role !== 'admin' && !isAuthorizedAdmin) {
        await signOut(auth);
        throw new Error('This Google account is not authorized for Admin Login.');
      }
      if (isAuthorizedAdmin && existing.role !== 'admin') {
        await updateDoc(userRef, { role: 'admin', updatedAt: serverTimestamp() });
        await setDoc(doc(db, COL_ADMINS, fbUser.uid), {
          id: existing.id,
          name: existing.name,
          email: existing.email,
          phone: existing.phone,
          role: 'admin',
          verified: true,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { user: { ...existing, role: 'admin' }, notice: 'Welcome back, Admin!' };
      }
      return { user: existing, notice: `Welcome back, ${existing.name}.` };
    }

    if (input.mode === 'staff_login') {
      if (existing.role !== 'staff' && existing.role !== 'admin' && !hasActiveStaffInvite && !isAuthorizedAdmin) {
        await signOut(auth);
        throw new Error('This Google account has not been added as Staff by the Admin yet.');
      }
      if (existing.role !== 'admin' && existing.role !== 'staff' && hasActiveStaffInvite) {
        await updateDoc(userRef, { role: 'staff', updatedAt: serverTimestamp() });
        return { user: { ...existing, role: 'staff' }, notice: `Welcome back, ${existing.name}.` };
      }
      if (existing.role !== 'admin' && isAuthorizedAdmin) {
        await updateDoc(userRef, { role: 'admin', updatedAt: serverTimestamp() });
        return { user: { ...existing, role: 'admin' }, notice: `Welcome back, ${existing.name}.` };
      }
      return { user: existing, notice: `Welcome back, ${existing.name}.` };
    }

    if (input.mode === 'dukan_login' && existing.role !== 'dukandar') {
      await signOut(auth);
      throw new Error('This Google account is not registered as a Dukan account. Use Dukan Registration first.');
    }

    if (input.mode === 'customer_login' && existing.role === 'dukandar') {
      await signOut(auth);
      throw new Error('Please use Dukan Login for shopkeeper accounts.');
    }

    if (input.mode === 'dukan_signup' && existing.role === 'dukandar') {
      return {
        user: existing,
        notice: `Welcome back, ${existing.shopName || existing.name}! USP prices are active.`,
      };
    }

    if (
      input.mode === 'dukan_signup' &&
      existing.role !== 'dukandar' &&
      input.shopName?.trim()
    ) {
      throw new Error(
        'This email is already registered as a regular Customer account. Use another Google account for Dukan Registration.'
      );
    }

    return { user: existing, notice: `Welcome back, ${existing.name}.` };
  }

  // New user registration
  let role: UserRole = 'customer';
  if (input.mode === 'admin_login') {
    if (!isAuthorizedAdmin) {
      await signOut(auth);
      throw new Error('This Google account is not authorized for Admin Login.');
    }
    role = 'admin';
  } else if (input.mode === 'staff_login') {
    if (isAuthorizedAdmin) role = 'admin';
    else if (hasActiveStaffInvite) role = 'staff';
    else {
      await signOut(auth);
      throw new Error('This Google account has not been added as Staff by the Admin yet.');
    }
  } else if (input.mode === 'dukan_login') {
    await signOut(auth);
    throw new Error('No Dukan account found for this email. Please complete Dukan Registration first.');
  } else if (input.mode === 'dukan_signup') {
    if (!input.shopName || input.shopName.trim().length < 2) {
      await signOut(auth);
      throw new Error('Enter your Dukan / Shop name before continuing with Google.');
    }
    role = 'dukandar';
  }

  const displayName = (input.name?.trim() || fbUser.displayName || email.split('@')[0]).slice(0, 100);
  const cleanPhone = (input.phone?.trim() || '').slice(0, 20);
  const profilePayload: Record<string, unknown> = {
    id: fbUser.uid,
    name: displayName.length >= 2 ? displayName : 'Shopper',
    email,
    phone: cleanPhone,
    role,
    verified: true,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (role === 'dukandar' && input.shopName?.trim()) {
    profilePayload.shopName = input.shopName.trim().slice(0, 120);
    if (input.shopAddress?.trim()) {
      profilePayload.shopAddress = input.shopAddress.trim().slice(0, 240);
    }
  }

  try {
    await setDoc(userRef, profilePayload);
    if (role === 'admin') {
      await setDoc(doc(db, COL_ADMINS, fbUser.uid), profilePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COL_USERS}/${fbUser.uid}`);
  }

  const created: UserProfile = {
    id: fbUser.uid,
    name: String(profilePayload.name),
    email,
    phone: cleanPhone,
    role,
    verified: true,
    active: true,
    ...(profilePayload.shopName ? { shopName: String(profilePayload.shopName) } : {}),
    ...(profilePayload.shopAddress ? { shopAddress: String(profilePayload.shopAddress) } : {}),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  return {
    user: created,
    notice:
      role === 'dukandar'
        ? `Dukan registered (${created.shopName})! USP shopkeeper prices are now active.`
        : role === 'admin'
        ? 'Admin account verified and ready.'
        : role === 'staff'
        ? 'Staff account verified and ready.'
        : "Signed in! Welcome to Bandana's®.",
  };
}

export async function fetchAuthStatus(): Promise<AuthBootstrapStatus> {
  return { adminClaimed: true, smtpConfigured: false };
}

export async function fetchMe(): Promise<UserProfile | null> {
  return await getCurrentUserProfile();
}

// Legacy wrappers kept for compatibility — guide callers toward Google Sign-In
export async function loginWithRole(_input: {
  email: string;
  password: string;
  role: UserRole;
}): Promise<{ user: UserProfile }> {
  throw new Error('Please use the Google Sign-In button below to access your live cloud account.');
}

export async function registerCustomer(_input: {
  name: string;
  email: string;
  phone: string;
  password: string;
}): Promise<{ user: UserProfile; verificationPreviewCode?: string; notice: string }> {
  throw new Error('Please use the Google Sign-In button below to create your account.');
}

export async function registerDukandar(_input: {
  name: string;
  shopName: string;
  shopAddress?: string;
  gstNumber?: string;
  email: string;
  phone: string;
  password: string;
}): Promise<{ user: UserProfile; notice: string }> {
  throw new Error('Please use the Continue with Google button below to register your Dukan.');
}

export async function setupAdminAccount(_input: {
  name: string;
  email: string;
  phone: string;
  password: string;
}): Promise<{ user: UserProfile }> {
  throw new Error('Please use Sign in with Google on /admin-login.');
}

export async function verifyAccountCode(_code: string): Promise<{
  user: UserProfile;
  notice: string;
}> {
  const user = await requireProfile();
  return { user, notice: 'Your account is already verified.' };
}

export async function resendVerificationCode(): Promise<{
  verificationPreviewCode?: string;
  notice: string;
}> {
  return { notice: 'Google accounts are already verified.' };
}

export async function logoutSession(): Promise<void> {
  await signOut(auth);
  authReadyPromise = Promise.resolve(null);
}

// ---------- Account / Profile ----------

export async function fetchMyOrders(): Promise<Order[]> {
  const user = await requireProfile();
  try {
    const q = query(
      collection(db, COL_ORDERS),
      where('userId', '==', user.id),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapOrderDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL_ORDERS);
  }
}

export async function updateMyProfile(input: {
  name: string;
  phone: string;
  defaultAddress?: UserAddress;
}): Promise<UserProfile> {
  const current = await requireProfile();
  const name = input.name.trim().slice(0, 100);
  if (name.length < 2) throw new Error('Name must be at least 2 characters.');
  const patch: Record<string, unknown> = {
    name,
    phone: input.phone.trim().slice(0, 20),
    updatedAt: serverTimestamp(),
  };
  if (input.defaultAddress) {
    patch.defaultAddress = {
      address: input.defaultAddress.address.trim().slice(0, 240),
      city: input.defaultAddress.city.trim().slice(0, 80),
      state: (input.defaultAddress.state.trim() || 'West Bengal').slice(0, 80),
      pin: input.defaultAddress.pin.trim().slice(0, 10),
      landmark: input.defaultAddress.landmark.trim().slice(0, 160),
    };
  }
  const path = `${COL_USERS}/${current.id}`;
  try {
    await updateDoc(doc(db, COL_USERS, current.id), patch);
    return {
      ...current,
      name,
      phone: String(patch.phone),
      ...(input.defaultAddress ? { defaultAddress: patch.defaultAddress as UserAddress } : {}),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function changeMyPassword(_input: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ notice: string }> {
  return { notice: 'Passwords are managed securely by your Google account.' };
}

// ---------- Staff Operations ----------

export async function fetchStaffOrders(): Promise<Order[]> {
  await requireRole('staff', 'admin');
  try {
    const q = query(collection(db, COL_ORDERS), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapOrderDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL_ORDERS);
  }
}

export async function fetchStaffInventory(): Promise<Product[]> {
  await requireRole('staff', 'admin');
  return await fetchProducts();
}

export async function fetchStaffCustomers(): Promise<AdminUserRow[]> {
  await requireRole('staff', 'admin');
  try {
    const [uSnap, orders] = await Promise.all([
      getDocs(query(collection(db, COL_USERS), limit(200))),
      fetchStaffOrders(),
    ]);
    const list = uSnap.docs
      .map((d) => mapUserDoc(d.id, d.data() as Record<string, unknown>))
      .filter((u) => u.role === 'customer' || u.role === 'dukandar');
    return buildUserRows(list, orders);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL_USERS);
  }
}

export async function fetchStaffSummary(): Promise<StaffSummary> {
  await requireRole('staff', 'admin');
  const [orders, products] = await Promise.all([fetchStaffOrders(), fetchProducts()]);
  const stock = getLowStockSummary(products, LOW_STOCK_THRESHOLD);
  const summary: StaffSummary = {
    totalOrders: orders.length,
    newOrders: 0,
    confirmed: 0,
    packed: 0,
    outForDelivery: 0,
    delivered: 0,
    cancelled: 0,
    paidRevenue: 0,
    pendingAmount: 0,
    lowStockCount: stock.lowStock.length,
    outOfStockCount: stock.outOfStock.length,
    serverTime: new Date().toISOString(),
  };
  for (const o of orders) {
    if (o.status === 'New') summary.newOrders += 1;
    else if (o.status === 'Confirmed') summary.confirmed += 1;
    else if (o.status === 'Packed') summary.packed += 1;
    else if (o.status === 'Out for delivery') summary.outForDelivery += 1;
    else if (o.status === 'Delivered') summary.delivered += 1;
    else if (o.status === 'Cancelled') summary.cancelled += 1;
    if (o.paymentStatus === 'Paid' && o.status !== 'Cancelled') summary.paidRevenue += o.total;
    if (o.paymentStatus === 'Pending' && o.status !== 'Cancelled') summary.pendingAmount += o.total;
  }
  return summary;
}

export async function updateStaffOrder(
  orderId: string,
  patch: {
    status?: OrderStatus;
    paymentStatus?: PaymentStatus;
    assignedTo?: string;
  }
): Promise<Order> {
  const actor = await requireRole('staff', 'admin');
  const orderRef = doc(db, COL_ORDERS, orderId);
  const snap = await getDoc(orderRef);
  if (!snap.exists()) throw new Error('Order not found.');
  const prev = mapOrderDoc(snap.id, snap.data() as Record<string, unknown>);
  const nextStatus =
    patch.status && ORDER_STATUS_OPTIONS.includes(patch.status) ? patch.status : prev.status;
  const nextPayment =
    patch.paymentStatus && PAYMENT_STATUS_OPTIONS.includes(patch.paymentStatus)
      ? patch.paymentStatus
      : prev.paymentStatus;
  const nextAssigned = (
    patch.assignedTo !== undefined ? patch.assignedTo.trim() : prev.assignedTo
  ).slice(0, 100);

  const batch = writeBatch(db);
  batch.update(orderRef, {
    status: nextStatus,
    paymentStatus: nextPayment,
    assignedTo: nextAssigned,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, COL_ORDER_TRACKING, orderId), {
    status: nextStatus,
    paymentStatus: nextPayment,
    updatedAt: serverTimestamp(),
  });

  if (prev.status !== nextStatus || prev.paymentStatus !== nextPayment) {
    const notifId = `NTF-${randomHex(4)}`;
    const isDelivered = prev.status !== 'Delivered' && nextStatus === 'Delivered';
    const changes: string[] = [];
    if (prev.status !== nextStatus) changes.push(`status: ${prev.status} → ${nextStatus}`);
    if (prev.paymentStatus !== nextPayment) {
      changes.push(`payment: ${prev.paymentStatus} → ${nextPayment}`);
    }
    batch.set(doc(db, COL_NOTIFICATIONS, notifId), {
      id: notifId,
      type: isDelivered ? 'order_completed' : 'order_updated',
      orderId,
      message: isDelivered
        ? `Order ${orderId} for ${prev.delivery.recipient} was marked Delivered / Completed by ${actor.name} (${actor.role}).`.slice(0, 400)
        : `Order ${orderId} (${prev.delivery.recipient}) updated by ${actor.name} (${actor.role}) — ${changes.join(', ')}.`.slice(0, 400),
      actorName: actor.name.slice(0, 100),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
      read: false,
    });

    if (prev.status !== nextStatus && prev.userId) {
      const custNotifId = `CNTF-${randomHex(4)}`;
      const statusMsgMap: Record<OrderStatus, string> = {
        New: `Your order ${orderId} has been received.`,
        Confirmed: `Your order ${orderId} is confirmed! Expected delivery within 48 hours.`,
        Packed: `Your order ${orderId} is packed and getting ready for dispatch.`,
        'Out for delivery': `Your order ${orderId} is out for delivery${
          nextAssigned ? ` with ${nextAssigned}` : ''
        }.`,
        Delivered: `Your order ${orderId} has been delivered! Thank you for choosing Bandana's®.`,
        Cancelled: `Your order ${orderId} has been cancelled.`,
      };
      batch.set(doc(db, COL_CUSTOMER_NOTIFICATIONS, custNotifId), {
        id: custNotifId,
        userId: prev.userId,
        orderId,
        status: nextStatus,
        message: statusMsgMap[nextStatus].slice(0, 400),
        createdAt: serverTimestamp(),
        read: false,
      });
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COL_ORDERS}/${orderId}`);
  }

  return {
    ...prev,
    status: nextStatus,
    paymentStatus: nextPayment,
    assignedTo: nextAssigned,
    updatedAt: new Date().toISOString(),
  };
}

export async function cancelMyOrder(orderId: string): Promise<Order> {
  const user = await requireProfile();
  const orderRef = doc(db, COL_ORDERS, orderId);
  const snap = await getDoc(orderRef);
  if (!snap.exists()) throw new Error('Order not found.');
  const prev = mapOrderDoc(snap.id, snap.data() as Record<string, unknown>);
  if (prev.userId !== user.id) throw new Error('You can only cancel your own orders.');
  if (!canCancelOrder(prev.status)) {
    throw new Error('Orders can only be cancelled while status is New or Confirmed (before packing).');
  }
  const notifId = `NTF-${randomHex(4)}`;
  const batch = writeBatch(db);
  batch.update(orderRef, { status: 'Cancelled', updatedAt: serverTimestamp() });
  batch.update(doc(db, COL_ORDER_TRACKING, orderId), {
    status: 'Cancelled',
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, COL_NOTIFICATIONS, notifId), {
    id: notifId,
    type: 'order_updated',
    orderId,
    message: `Order ${orderId} was cancelled by customer ${user.name}.`.slice(0, 400),
    actorName: user.name.slice(0, 100),
    actorRole: user.role,
    createdAt: serverTimestamp(),
    read: false,
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COL_ORDERS}/${orderId}`);
  }
  return { ...prev, status: 'Cancelled', updatedAt: new Date().toISOString() };
}

// ---------- Admin Control ----------

export async function fetchAdminSummary(): Promise<AdminSummary> {
  await requireRole('admin');
  const [orders, uSnap, products, reviews, staffSnap] = await Promise.all([
    fetchStaffOrders(),
    getDocs(query(collection(db, COL_USERS), limit(200))),
    fetchProducts(),
    fetchReviews(),
    getDocs(query(collection(db, COL_STAFF_INVITES), limit(100))),
  ]);
  const users = uSnap.docs.map((d) => mapUserDoc(d.id, d.data() as Record<string, unknown>));
  const stock = getLowStockSummary(products, LOW_STOCK_THRESHOLD);
  const byStatus: Record<OrderStatus, number> = {
    New: 0,
    Confirmed: 0,
    Packed: 0,
    'Out for delivery': 0,
    Delivered: 0,
    Cancelled: 0,
  };
  let paidRevenue = 0;
  let totalOrderValue = 0;
  let pendingOrders = 0;
  let totalUnitsSold = 0;
  for (const o of orders) {
    byStatus[o.status] = (byStatus[o.status] || 0) + 1;
    if (o.status !== 'Cancelled') {
      totalOrderValue += o.total;
      totalUnitsSold += o.items.reduce((sum, i) => sum + i.quantity, 0);
    }
    if (o.paymentStatus === 'Paid' && o.status !== 'Cancelled') paidRevenue += o.total;
    if (o.status !== 'Delivered' && o.status !== 'Cancelled') pendingOrders += 1;
  }
  return {
    totalOrders: orders.length,
    pendingOrders,
    paidRevenue: Math.round(paidRevenue * 100) / 100,
    totalOrderValue: Math.round(totalOrderValue * 100) / 100,
    customers: users.filter((u) => u.role === 'customer' || u.role === 'dukandar').length,
    staff: staffSnap.size,
    products: products.length,
    lowStockCount: stock.lowStock.length,
    outOfStockCount: stock.outOfStock.length,
    totalUnitsSold,
    totalReviews: reviews.length,
    byStatus,
    serverTime: new Date().toISOString(),
  };
}

export async function fetchAdminUsers(): Promise<AdminUserRow[]> {
  await requireRole('admin');
  const [uSnap, orders] = await Promise.all([
    getDocs(query(collection(db, COL_USERS), limit(200))),
    fetchStaffOrders(),
  ]);
  const list = uSnap.docs.map((d) => mapUserDoc(d.id, d.data() as Record<string, unknown>));
  return buildUserRows(list, orders);
}

export async function fetchAdminStaff(): Promise<StaffMemberProfile[]> {
  await requireRole('admin');
  try {
    const snap = await getDocs(query(collection(db, COL_STAFF_INVITES), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        name: String(data.name || ''),
        email: String(data.email || ''),
        phone: String(data.phone || ''),
        role: 'staff' as const,
        ...(typeof data.department === 'string' &&
        ['manufacturer', 'delivery', 'manager'].includes(data.department)
          ? { department: data.department as StaffDepartment }
          : {}),
        verified: true,
        active: data.active !== false,
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL_STAFF_INVITES);
  }
}

export async function fetchAdminSettings(): Promise<AdminSettings> {
  await requireRole('admin');
  return {
    company: BRAND_INFO.name,
    founded: BRAND_INFO.founded,
    founder: BRAND_INFO.founder,
    email: BRAND_INFO.email,
    flatShippingFee: 0,
    freeShippingThreshold: 0,
    lowStockThreshold: LOW_STOCK_THRESHOLD,
    wholesaleTiers: [],
    secretsStatus: {
      adminEnvConfigured: true,
      staffEnvConfigured: true,
      smtpConfigured: false,
    },
  };
}

export async function createStaffMember(input: {
  name: string;
  email: string;
  phone: string;
  password: string;
  department?: StaffDepartment;
}): Promise<StaffMemberProfile> {
  await requireRole('admin');
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new Error('Enter a valid Google email address for this staff member.');
  }
  const inviteId = emailToKey(email);
  const name = input.name.trim().slice(0, 100);
  if (name.length < 2) throw new Error('Staff name must be at least 2 characters.');
  const phone = input.phone.trim().slice(0, 20);
  const payload: Record<string, unknown> = {
    id: inviteId,
    name,
    email,
    phone,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.department) payload.department = input.department;
  try {
    await setDoc(doc(db, COL_STAFF_INVITES, inviteId), payload);
    return {
      id: inviteId,
      name,
      email,
      phone,
      role: 'staff',
      ...(input.department ? { department: input.department } : {}),
      verified: true,
      active: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COL_STAFF_INVITES}/${inviteId}`);
  }
}

export async function setStaffActive(id: string, active: boolean): Promise<StaffMemberProfile> {
  await requireRole('admin');
  const ref = doc(db, COL_STAFF_INVITES, id);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Staff account not found.');
  await updateDoc(ref, { active, updatedAt: serverTimestamp() });
  const data = snap.data() as Record<string, unknown>;
  return {
    id,
    name: String(data.name || ''),
    email: String(data.email || ''),
    phone: String(data.phone || ''),
    role: 'staff',
    ...(typeof data.department === 'string' &&
    ['manufacturer', 'delivery', 'manager'].includes(data.department)
      ? { department: data.department as StaffDepartment }
      : {}),
    verified: true,
    active,
    createdAt: toIsoString(data.createdAt),
    updatedAt: new Date().toISOString(),
  };
}

export async function deleteStaffMember(id: string): Promise<void> {
  await requireRole('admin');
  try {
    await deleteDoc(doc(db, COL_STAFF_INVITES, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL_STAFF_INVITES}/${id}`);
  }
}

// ---------- Admin Email Invites ----------

export async function fetchAdminInvites(): Promise<AdminInvite[]> {
  await requireRole('admin');
  try {
    const snap = await getDocs(query(collection(db, COL_ADMIN_INVITES), limit(100)));
    return snap.docs.map((d) => mapAdminInviteDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL_ADMIN_INVITES);
  }
}

export async function createAdminInvite(input: {
  name: string;
  email: string;
  phone?: string;
}): Promise<AdminInvite> {
  const actor = await requireRole('admin');
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new Error('Enter a valid Google email address for this admin.');
  }
  const name = input.name.trim().slice(0, 100);
  if (name.length < 2) throw new Error('Admin name must be at least 2 characters.');
  const phone = (input.phone || '').trim().slice(0, 20);
  const inviteId = emailToKey(email);
  const payload: Record<string, unknown> = {
    id: inviteId,
    name,
    email,
    phone,
    active: true,
    addedBy: actor.email.slice(0, 160),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, COL_ADMIN_INVITES, inviteId), payload);
    return {
      id: inviteId,
      name,
      email,
      phone,
      active: true,
      addedBy: actor.email,
      isPrimary: isPrimaryAdminEmail(email),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COL_ADMIN_INVITES}/${inviteId}`);
  }
}

export async function setAdminInviteActive(id: string, active: boolean): Promise<AdminInvite> {
  await requireRole('admin');
  const ref = doc(db, COL_ADMIN_INVITES, id);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Admin invite not found.');
  const data = snap.data() as Record<string, unknown>;
  if (isPrimaryAdminEmail(String(data.email || ''))) {
    throw new Error('Primary owner accounts cannot be disabled.');
  }
  await updateDoc(ref, { active, updatedAt: serverTimestamp() });
  return mapAdminInviteDoc(id, { ...data, active, updatedAt: new Date().toISOString() });
}

export async function deleteAdminInvite(id: string): Promise<void> {
  await requireRole('admin');
  const ref = doc(db, COL_ADMIN_INVITES, id);
  const snap = await getDoc(ref);
  if (snap.exists() && isPrimaryAdminEmail(String(snap.data().email || ''))) {
    throw new Error('Primary owner accounts cannot be removed.');
  }
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL_ADMIN_INVITES}/${id}`);
  }
}

export async function deleteAdminOrder(orderId: string): Promise<void> {
  await requireRole('admin');
  const batch = writeBatch(db);
  batch.delete(doc(db, COL_ORDERS, orderId));
  batch.delete(doc(db, COL_ORDER_TRACKING, orderId));
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL_ORDERS}/${orderId}`);
  }
}

// ---------- Reviews ----------

export async function fetchReviews(productId?: string): Promise<Review[]> {
  try {
    const q = productId
      ? query(
          collection(db, COL_REVIEWS),
          where('productId', '==', productId),
          orderBy('createdAt', 'desc'),
          limit(50)
        )
      : query(collection(db, COL_REVIEWS), orderBy('createdAt', 'desc'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapReviewDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    console.warn('Could not load reviews:', error);
    return [];
  }
}

export async function compressReviewPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a PNG, JPG, or WebP photo.');
  }
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read photo file.'));
    reader.readAsDataURL(file);
  });
  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 720;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Image compression unavailable.'));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      let out = canvas.toDataURL('image/jpeg', 0.72);
      if (out.length > 260000) {
        out = canvas.toDataURL('image/jpeg', 0.5);
      }
      if (out.length > 290000) {
        reject(new Error('Photo is too large even after compression. Choose a smaller image.'));
        return;
      }
      resolve(out);
    };
    img.onerror = () => reject(new Error('Could not decode photo file.'));
    img.src = rawDataUrl;
  });
}

export async function submitReview(input: {
  productId: string;
  rating: number;
  comment: string;
  photo?: string;
}): Promise<Review> {
  const user = await requireProfile();
  const rating = Math.min(5, Math.max(1, Math.round(Number(input.rating) || 5)));
  const comment = input.comment.trim().slice(0, 1000);
  if (comment.length < 2) throw new Error('Please write a short review comment.');
  const cleanPhoto =
    typeof input.photo === 'string' && input.photo.startsWith('data:image/') && input.photo.length <= 295000
      ? input.photo
      : undefined;
  const products = await fetchProducts();
  const product = products.find((p) => p.id === input.productId);
  const myOrders = await fetchMyOrders().catch(() => [] as Order[]);
  const verifiedBuyer = myOrders.some((o) =>
    o.items.some((i) => i.productId === input.productId || i.productId.startsWith(`${input.productId}::`))
  );
  const id = `REV-${randomHex(4)}`;
  const payload: Record<string, unknown> = {
    id,
    productId: input.productId,
    userId: user.id,
    userName: user.name.slice(0, 100),
    rating,
    comment,
    verifiedBuyer,
    createdAt: serverTimestamp(),
  };
  if (product?.name) payload.productName = product.name.slice(0, 120);
  if (cleanPhoto) payload.photo = cleanPhoto;
  try {
    await setDoc(doc(db, COL_REVIEWS, id), payload);
    return {
      id,
      productId: input.productId,
      productName: product?.name,
      userId: user.id,
      userName: user.name,
      rating,
      comment,
      ...(cleanPhoto ? { photo: cleanPhoto } : {}),
      verifiedBuyer,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COL_REVIEWS}/${id}`);
  }
}

export async function deleteReview(reviewId: string): Promise<void> {
  await requireFirebaseUser();
  try {
    await deleteDoc(doc(db, COL_REVIEWS, reviewId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL_REVIEWS}/${reviewId}`);
  }
}

export function downloadSalesCsv(statusFilter?: string): void {
  void fetchStaffOrders()
    .then((all) => {
      const orders = all.filter(
        (o) => !statusFilter || statusFilter === 'all' || o.status === statusFilter
      );
      const header = [
        'Order ID',
        'Date',
        'Customer',
        'Price Type',
        'Phone',
        'City',
        'PIN',
        'Items',
        'Subtotal (INR)',
        'Coupon Code',
        'Coupon Discount (INR)',
        'Shipping (INR)',
        'Tip (INR)',
        'Total (INR)',
        'Payment Method',
        'Payment Status',
        'Order Status',
      ];
      const rows = orders.map((o) => [
        o.id,
        o.createdAt,
        o.delivery.recipient,
        o.priceType || (o.orderMode === 'dukan' ? 'USP' : 'MRP'),
        o.delivery.phone,
        o.delivery.city,
        o.delivery.pin,
        o.items.map((i) => `${i.name} x${i.quantity}`).join('; '),
        o.subtotal,
        o.couponCode || '',
        o.couponDiscount || 0,
        o.shipping,
        o.tip || 0,
        o.total,
        o.paymentMethod,
        o.paymentStatus,
        o.status,
      ]);
      const csv =
        '\uFEFF' + [header, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bandanas-sales-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    })
    .catch((err) => {
      console.error('Could not export sales CSV:', err);
    });
}

// ---------- Admin Notifications ----------

export async function fetchAdminNotifications(): Promise<{
  notifications: AdminNotification[];
  unreadCount: number;
}> {
  await requireRole('admin');
  try {
    const q = query(collection(db, COL_NOTIFICATIONS), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    const notifications = snap.docs.map((d) =>
      mapNotificationDoc(d.id, d.data() as Record<string, unknown>)
    );
    return {
      notifications,
      unreadCount: notifications.filter((n) => !n.read).length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL_NOTIFICATIONS);
  }
}

export async function markAdminNotificationsRead(): Promise<void> {
  await requireRole('admin');
  const q = query(collection(db, COL_NOTIFICATIONS), where('read', '==', false), limit(50));
  const snap = await getDocs(q);
  if (snap.empty) return;
  const batch = writeBatch(db);
  for (const d of snap.docs) {
    batch.update(d.ref, { read: true });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, COL_NOTIFICATIONS);
  }
}

// ---------- Customer Order Alerts (Packed / Out for delivery / Delivered) ----------

export async function fetchMyCustomerNotifications(): Promise<CustomerNotification[]> {
  const user = await requireProfile();
  try {
    const q = query(
      collection(db, COL_CUSTOMER_NOTIFICATIONS),
      where('userId', '==', user.id),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapCustomerNotificationDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL_CUSTOMER_NOTIFICATIONS);
  }
}

export async function markCustomerNotificationsRead(): Promise<void> {
  const user = await requireProfile();
  const q = query(
    collection(db, COL_CUSTOMER_NOTIFICATIONS),
    where('userId', '==', user.id),
    limit(40)
  );
  const snap = await getDocs(q);
  const unread = snap.docs.filter((d) => d.data().read !== true);
  if (unread.length === 0) return;
  const batch = writeBatch(db);
  for (const d of unread) {
    batch.update(d.ref, { read: true });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, COL_CUSTOMER_NOTIFICATIONS);
  }
}

// ---------- Wishlist ----------

export async function updateMyWishlist(wishlist: string[]): Promise<UserProfile> {
  const user = await requireProfile();
  const clean = Array.from(new Set(wishlist.filter((id) => typeof id === 'string' && id))).slice(0, 100);
  try {
    await updateDoc(doc(db, COL_USERS, user.id), {
      wishlist: clean,
      updatedAt: serverTimestamp(),
    });
    return { ...user, wishlist: clean, updatedAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COL_USERS}/${user.id}`);
  }
}

// ---------- Coupons & Festival Promo Codes ----------

export async function fetchCoupons(): Promise<Coupon[]> {
  try {
    const snap = await getDocs(query(collection(db, COL_COUPONS), limit(50)));
    if (snap.empty) {
      return SEED_COUPONS.map((c) => ({ ...c }));
    }
    return snap.docs.map((d) => mapCouponDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    console.warn('Falling back to starter coupons:', error);
    return SEED_COUPONS.map((c) => ({ ...c }));
  }
}

export async function syncSeedCouponsToFirestore(): Promise<Coupon[]> {
  await requireRole('admin');
  const batch = writeBatch(db);
  for (const c of SEED_COUPONS) {
    batch.set(doc(db, COL_COUPONS, c.code), {
      code: c.code,
      title: c.title,
      discountType: c.discountType,
      value: c.value,
      minOrder: c.minOrder,
      active: c.active,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    return await fetchCoupons();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COL_COUPONS);
  }
}

export async function saveCoupon(input: Omit<Coupon, 'updatedAt'>): Promise<Coupon> {
  await requireRole('admin');
  const code = input.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
  if (code.length < 3) throw new Error('Coupon code must be at least 3 letters/digits.');
  const title = input.title.trim().slice(0, 100);
  if (title.length < 2) throw new Error('Enter a short description for this coupon.');
  const discountType = input.discountType === 'flat' ? 'flat' : 'percent';
  const rawVal = Number(input.value);
  const value =
    discountType === 'percent'
      ? Math.min(60, Math.max(1, rawVal || 1))
      : Math.min(5000, Math.max(1, rawVal || 1));
  const minOrder = Math.max(0, Math.min(100000, Number(input.minOrder) || 0));

  try {
    await setDoc(doc(db, COL_COUPONS, code), {
      code,
      title,
      discountType,
      value,
      minOrder,
      active: Boolean(input.active),
      updatedAt: serverTimestamp(),
    });
    return { code, title, discountType, value, minOrder, active: Boolean(input.active), updatedAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COL_COUPONS}/${code}`);
  }
}

export async function deleteCoupon(code: string): Promise<void> {
  await requireRole('admin');
  try {
    await deleteDoc(doc(db, COL_COUPONS, code));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL_COUPONS}/${code}`);
  }
}

// ---------- Back-in-Stock Alerts ----------

export async function submitStockAlert(input: {
  productId: string;
  productName: string;
  contact: string;
}): Promise<StockAlert> {
  const cleanContact = input.contact.trim().slice(0, 160);
  if (cleanContact.length < 5) {
    throw new Error('Enter a valid phone number or email address.');
  }
  const alertId = `STK-${randomHex(4)}`;
  const fbUser = auth.currentUser;
  const payload: Record<string, unknown> = {
    id: alertId,
    productId: input.productId,
    productName: input.productName.slice(0, 120),
    contact: cleanContact,
    createdAt: serverTimestamp(),
  };
  if (fbUser?.uid) payload.userId = fbUser.uid;
  try {
    await setDoc(doc(db, COL_STOCK_ALERTS, alertId), payload);
    return {
      id: alertId,
      productId: input.productId,
      productName: input.productName,
      contact: cleanContact,
      ...(fbUser?.uid ? { userId: fbUser.uid } : {}),
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COL_STOCK_ALERTS}/${alertId}`);
  }
}

export async function fetchStockAlerts(): Promise<StockAlert[]> {
  await requireRole('staff', 'admin');
  try {
    const snap = await getDocs(
      query(collection(db, COL_STOCK_ALERTS), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => mapStockAlertDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL_STOCK_ALERTS);
  }
}

export async function deleteStockAlert(alertId: string): Promise<void> {
  await requireRole('staff', 'admin');
  try {
    await deleteDoc(doc(db, COL_STOCK_ALERTS, alertId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL_STOCK_ALERTS}/${alertId}`);
  }
}

// ---------- Staff Operations: Manufacturing, Delivery & Manager Reports ----------

export async function fetchManufacturingLogs(): Promise<ManufacturingLog[]> {
  await requireRole('staff', 'admin');
  try {
    const snap = await getDocs(
      query(collection(db, COL_MANUFACTURING_LOGS), orderBy('createdAt', 'desc'), limit(200))
    );
    return snap.docs.map((d) => mapManufacturingLogDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL_MANUFACTURING_LOGS);
  }
}

export async function addManufacturingLog(input: {
  date: string;
  productId?: string;
  productName: string;
  quantity: number;
  unit: ManufacturingUnit;
  unitCost: number;
  notes?: string;
}): Promise<ManufacturingLog> {
  const actor = await requireRole('staff', 'admin');
  const productName = input.productName.trim().slice(0, 140);
  if (!productName) throw new Error('Enter what was manufactured.');
  const quantity = Math.max(0, Number(input.quantity) || 0);
  if (quantity <= 0) throw new Error('Quantity manufactured must be greater than 0.');
  const unitCost = Math.max(0, Number(input.unitCost) || 0);
  const totalCost = Math.round(quantity * unitCost * 100) / 100;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date)
    ? input.date
    : new Date().toISOString().slice(0, 10);
  const notes = (input.notes || '').trim().slice(0, 400);
  const id = `MFG-${randomHex(4)}`;
  const payload: Record<string, unknown> = {
    id,
    date,
    productName,
    quantity,
    unit: input.unit,
    unitCost,
    totalCost,
    notes,
    loggedByUid: actor.id,
    loggedByName: actor.name.slice(0, 100),
    loggedByEmail: actor.email.slice(0, 160),
    createdAt: serverTimestamp(),
  };
  if (input.productId?.trim()) payload.productId = input.productId.trim().slice(0, 128);
  try {
    await setDoc(doc(db, COL_MANUFACTURING_LOGS, id), payload);
    return {
      id,
      date,
      ...(input.productId?.trim() ? { productId: input.productId.trim() } : {}),
      productName,
      quantity,
      unit: input.unit,
      unitCost,
      totalCost,
      notes,
      loggedByUid: actor.id,
      loggedByName: actor.name,
      loggedByEmail: actor.email,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COL_MANUFACTURING_LOGS}/${id}`);
  }
}

export async function deleteManufacturingLog(logId: string): Promise<void> {
  await requireRole('staff', 'admin');
  try {
    await deleteDoc(doc(db, COL_MANUFACTURING_LOGS, logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL_MANUFACTURING_LOGS}/${logId}`);
  }
}

export async function fetchDeliveryLogs(): Promise<DeliveryLog[]> {
  await requireRole('staff', 'admin');
  try {
    const snap = await getDocs(
      query(collection(db, COL_DELIVERY_LOGS), orderBy('createdAt', 'desc'), limit(200))
    );
    return snap.docs.map((d) => mapDeliveryLogDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL_DELIVERY_LOGS);
  }
}

export async function addDeliveryLog(input: {
  date: string;
  orderId?: string;
  recipientName?: string;
  itemsSummary: string;
  deliveredQty: number;
  pendingQty: number;
  timeTakenMinutes: number;
  moneyCollected: number;
  paymentMode: DeliveryPaymentMode;
  notes?: string;
}): Promise<DeliveryLog> {
  const actor = await requireRole('staff', 'admin');
  const itemsSummary = input.itemsSummary.trim().slice(0, 300);
  if (!itemsSummary) throw new Error('Enter what was delivered.');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date)
    ? input.date
    : new Date().toISOString().slice(0, 10);
  const deliveredQty = Math.max(0, Number(input.deliveredQty) || 0);
  const pendingQty = Math.max(0, Number(input.pendingQty) || 0);
  const timeTakenMinutes = Math.max(0, Number(input.timeTakenMinutes) || 0);
  const moneyCollected = Math.max(0, Math.round((Number(input.moneyCollected) || 0) * 100) / 100);
  const notes = (input.notes || '').trim().slice(0, 400);
  const id = `DEL-${randomHex(4)}`;
  const payload: Record<string, unknown> = {
    id,
    date,
    itemsSummary,
    deliveredQty,
    pendingQty,
    timeTakenMinutes,
    moneyCollected,
    paymentMode: input.paymentMode,
    notes,
    loggedByUid: actor.id,
    loggedByName: actor.name.slice(0, 100),
    loggedByEmail: actor.email.slice(0, 160),
    createdAt: serverTimestamp(),
  };
  if (input.orderId?.trim()) payload.orderId = input.orderId.trim().slice(0, 64);
  if (input.recipientName?.trim()) payload.recipientName = input.recipientName.trim().slice(0, 120);
  try {
    await setDoc(doc(db, COL_DELIVERY_LOGS, id), payload);
    return {
      id,
      date,
      ...(input.orderId?.trim() ? { orderId: input.orderId.trim() } : {}),
      ...(input.recipientName?.trim() ? { recipientName: input.recipientName.trim() } : {}),
      itemsSummary,
      deliveredQty,
      pendingQty,
      timeTakenMinutes,
      moneyCollected,
      paymentMode: input.paymentMode,
      notes,
      loggedByUid: actor.id,
      loggedByName: actor.name,
      loggedByEmail: actor.email,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COL_DELIVERY_LOGS}/${id}`);
  }
}

export async function deleteDeliveryLog(logId: string): Promise<void> {
  await requireRole('staff', 'admin');
  try {
    await deleteDoc(doc(db, COL_DELIVERY_LOGS, logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL_DELIVERY_LOGS}/${logId}`);
  }
}

export async function fetchManagerReports(): Promise<ManagerReport[]> {
  await requireRole('staff', 'admin');
  try {
    const snap = await getDocs(
      query(collection(db, COL_MANAGER_REPORTS), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => mapManagerReportDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL_MANAGER_REPORTS);
  }
}

export async function submitManagerReport(input: {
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
  notes?: string;
}): Promise<ManagerReport> {
  const actor = await requireRole('staff', 'admin');
  const id = `RPT-${randomHex(4)}`;
  const notifId = `NTF-${randomHex(4)}`;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date)
    ? input.date
    : new Date().toISOString().slice(0, 10);
  const periodLabel = (input.periodLabel.trim() || 'Daily Summary').slice(0, 80);
  const notes = (input.notes || '').trim().slice(0, 1000);
  const payload = {
    id,
    date,
    periodLabel,
    totalRevenue: Math.max(0, Math.round(input.totalRevenue * 100) / 100),
    cashCollected: Math.max(0, Math.round(input.cashCollected * 100) / 100),
    manufacturingCost: Math.max(0, Math.round(input.manufacturingCost * 100) / 100),
    extraExpenses: Math.max(0, Math.round(input.extraExpenses * 100) / 100),
    totalProfit: Math.round(input.totalProfit * 100) / 100,
    totalManufacturedUnits: Math.max(0, input.totalManufacturedUnits),
    totalDeliveredQty: Math.max(0, input.totalDeliveredQty),
    totalLeftToDeliver: Math.max(0, input.totalLeftToDeliver),
    totalDeliveryMinutes: Math.max(0, input.totalDeliveryMinutes),
    totalOrders: Math.max(0, input.totalOrders),
    deliveredOrders: Math.max(0, input.deliveredOrders),
    pendingOrders: Math.max(0, input.pendingOrders),
    notes,
    status: 'Submitted' as const,
    sentByUid: actor.id,
    sentByName: actor.name.slice(0, 100),
    sentByEmail: actor.email.slice(0, 160),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, COL_MANAGER_REPORTS, id), payload);
  batch.set(doc(db, COL_NOTIFICATIONS, notifId), {
    id: notifId,
    type: 'manager_report',
    orderId: id,
    message: `Manager report ${id} (${periodLabel}) sent by ${actor.name}: Revenue ₹${payload.totalRevenue}, Profit ₹${payload.totalProfit}, Manufactured ${payload.totalManufacturedUnits} units, Cash ₹${payload.cashCollected}.`.slice(0, 400),
    actorName: actor.name.slice(0, 100),
    actorRole: actor.role,
    createdAt: serverTimestamp(),
    read: false,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COL_MANAGER_REPORTS}/${id}`);
  }

  const now = new Date().toISOString();
  return {
    ...payload,
    createdAt: now,
    updatedAt: now,
  };
}

export async function markManagerReportReviewed(reportId: string): Promise<ManagerReport> {
  await requireRole('admin');
  const ref = doc(db, COL_MANAGER_REPORTS, reportId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Report not found.');
  await updateDoc(ref, { status: 'Reviewed', updatedAt: serverTimestamp() });
  return mapManagerReportDoc(reportId, {
    ...(snap.data() as Record<string, unknown>),
    status: 'Reviewed',
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteManagerReport(reportId: string): Promise<void> {
  await requireRole('admin');
  try {
    await deleteDoc(doc(db, COL_MANAGER_REPORTS, reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL_MANAGER_REPORTS}/${reportId}`);
  }
}

// ---------- Dukan Credit / Udhar Ledger (#1) ----------

function mapCreditEntryDoc(id: string, data: Record<string, unknown>): CreditLedgerEntry {
  return {
    id,
    shopName: String(data.shopName || ''),
    ownerName: String(data.ownerName || ''),
    phone: String(data.phone || ''),
    ...(typeof data.orderId === 'string' && data.orderId ? { orderId: data.orderId } : {}),
    totalAmount: Number(data.totalAmount ?? 0),
    paidAmount: Number(data.paidAmount ?? 0),
    balance: Number(data.balance ?? 0),
    ...(typeof data.dueDate === 'string' && data.dueDate ? { dueDate: data.dueDate } : {}),
    status: (data.status as CreditStatus) || 'Pending',
    notes: String(data.notes || ''),
    loggedByUid: String(data.loggedByUid || ''),
    loggedByName: String(data.loggedByName || ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function fetchCreditLedger(): Promise<CreditLedgerEntry[]> {
  await requireRole('staff', 'admin');
  try {
    const snap = await getDocs(
      query(collection(db, COL_CREDIT_LEDGER), orderBy('createdAt', 'desc'), limit(200))
    );
    return snap.docs.map((d) => mapCreditEntryDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL_CREDIT_LEDGER);
  }
}

export async function addCreditEntry(input: {
  shopName: string;
  ownerName: string;
  phone: string;
  orderId?: string;
  totalAmount: number;
  paidAmount: number;
  dueDate?: string;
  notes?: string;
}): Promise<CreditLedgerEntry> {
  const actor = await requireRole('staff', 'admin');
  const shopName = input.shopName.trim().slice(0, 120);
  const ownerName = (input.ownerName.trim() || shopName).slice(0, 100);
  if (!shopName) throw new Error('Enter shop / dukan name.');
  const totalAmount = Math.max(0, Math.round((Number(input.totalAmount) || 0) * 100) / 100);
  if (totalAmount <= 0) throw new Error('Credit bill amount must be greater than ₹0.');
  const paidAmount = Math.min(totalAmount, Math.max(0, Math.round((Number(input.paidAmount) || 0) * 100) / 100));
  const balance = Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100);
  const status: CreditStatus = balance <= 0 ? 'Settled' : paidAmount > 0 ? 'Partial' : 'Pending';
  const dueDate = input.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) ? input.dueDate : '';
  const id = `UDH-${randomHex(4)}`;
  const payload: Record<string, unknown> = {
    id,
    shopName,
    ownerName,
    phone: input.phone.trim().slice(0, 20),
    totalAmount,
    paidAmount,
    balance,
    status,
    notes: (input.notes || '').trim().slice(0, 400),
    loggedByUid: actor.id,
    loggedByName: actor.name.slice(0, 100),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.orderId?.trim()) payload.orderId = input.orderId.trim().slice(0, 64);
  if (dueDate) payload.dueDate = dueDate;
  try {
    await setDoc(doc(db, COL_CREDIT_LEDGER, id), payload);
    const now = new Date().toISOString();
    return {
      id,
      shopName,
      ownerName,
      phone: String(payload.phone),
      ...(payload.orderId ? { orderId: String(payload.orderId) } : {}),
      totalAmount,
      paidAmount,
      balance,
      ...(dueDate ? { dueDate } : {}),
      status,
      notes: String(payload.notes),
      loggedByUid: actor.id,
      loggedByName: actor.name,
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COL_CREDIT_LEDGER}/${id}`);
  }
}

export async function recordCreditPayment(
  entryId: string,
  addPayment: number
): Promise<CreditLedgerEntry> {
  await requireRole('staff', 'admin');
  const amount = Math.round((Number(addPayment) || 0) * 100) / 100;
  if (amount <= 0) throw new Error('Payment amount must be greater than ₹0.');
  const ref = doc(db, COL_CREDIT_LEDGER, entryId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Ledger entry not found.');
  const prev = mapCreditEntryDoc(snap.id, snap.data() as Record<string, unknown>);
  const nextPaid = Math.min(prev.totalAmount, Math.round((prev.paidAmount + amount) * 100) / 100);
  const nextBalance = Math.max(0, Math.round((prev.totalAmount - nextPaid) * 100) / 100);
  const nextStatus: CreditStatus = nextBalance <= 0 ? 'Settled' : nextPaid > 0 ? 'Partial' : 'Pending';
  try {
    await updateDoc(ref, {
      paidAmount: nextPaid,
      balance: nextBalance,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    return {
      ...prev,
      paidAmount: nextPaid,
      balance: nextBalance,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COL_CREDIT_LEDGER}/${entryId}`);
  }
}

export async function deleteCreditEntry(entryId: string): Promise<void> {
  await requireRole('admin');
  try {
    await deleteDoc(doc(db, COL_CREDIT_LEDGER, entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL_CREDIT_LEDGER}/${entryId}`);
  }
}

// ---------- Staff Attendance & Daily Wages (#4) ----------

function mapAttendanceDoc(id: string, data: Record<string, unknown>): AttendanceRecord {
  return {
    id,
    date: String(data.date || ''),
    staffName: String(data.staffName || ''),
    staffEmail: String(data.staffEmail || ''),
    role: (data.role as AttendanceRole) || 'other',
    status: (data.status as AttendanceStatus) || 'Present',
    dailyWage: Number(data.dailyWage ?? 0),
    payableAmount: Number(data.payableAmount ?? 0),
    notes: String(data.notes || ''),
    loggedByUid: String(data.loggedByUid || ''),
    loggedByName: String(data.loggedByName || ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function fetchAttendanceRecords(): Promise<AttendanceRecord[]> {
  await requireRole('staff', 'admin');
  try {
    const snap = await getDocs(
      query(collection(db, COL_STAFF_ATTENDANCE), orderBy('createdAt', 'desc'), limit(250))
    );
    return snap.docs.map((d) => mapAttendanceDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL_STAFF_ATTENDANCE);
  }
}

export async function addAttendanceRecord(input: {
  date: string;
  staffName: string;
  staffEmail?: string;
  role: AttendanceRole;
  status: AttendanceStatus;
  dailyWage: number;
  notes?: string;
}): Promise<AttendanceRecord> {
  const actor = await requireRole('staff', 'admin');
  const staffName = input.staffName.trim().slice(0, 100);
  if (!staffName) throw new Error('Enter staff member name.');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date)
    ? input.date
    : new Date().toISOString().slice(0, 10);
  const dailyWage = Math.max(0, Math.min(100000, Math.round((Number(input.dailyWage) || 0) * 100) / 100));
  const payableAmount =
    input.status === 'Present'
      ? dailyWage
      : input.status === 'Half-day'
      ? Math.round(dailyWage * 0.5 * 100) / 100
      : 0;
  const id = `ATT-${randomHex(4)}`;
  const payload = {
    id,
    date,
    staffName,
    staffEmail: (input.staffEmail || '').trim().slice(0, 160),
    role: input.role,
    status: input.status,
    dailyWage,
    payableAmount,
    notes: (input.notes || '').trim().slice(0, 300),
    loggedByUid: actor.id,
    loggedByName: actor.name.slice(0, 100),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, COL_STAFF_ATTENDANCE, id), payload);
    const now = new Date().toISOString();
    return {
      ...payload,
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COL_STAFF_ATTENDANCE}/${id}`);
  }
}

export async function deleteAttendanceRecord(attId: string): Promise<void> {
  await requireRole('staff', 'admin');
  try {
    await deleteDoc(doc(db, COL_STAFF_ATTENDANCE, attId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL_STAFF_ATTENDANCE}/${attId}`);
  }
}

// ---------- Storefront Festival Banner (#8) ----------

export const DEFAULT_FESTIVAL_BANNER: FestivalBanner = {
  enabled: false,
  badge: 'Festival Offer',
  title: 'Festive Agarbatti & Dhuno Collection Live',
  subtitle: 'Order sacred incense & dhuno packs directly with 48-hour delivery and free shipping.',
  couponCode: 'PUJA10',
  ctaLabel: 'Shop Now',
};

export async function fetchFestivalBanner(): Promise<FestivalBanner> {
  try {
    const snap = await getDoc(doc(db, COL_STORE_CONFIG, 'banner'));
    if (!snap.exists()) return { ...DEFAULT_FESTIVAL_BANNER };
    const d = snap.data() as Record<string, unknown>;
    return {
      enabled: Boolean(d.enabled),
      badge: String(d.badge || 'Festival Offer').slice(0, 40),
      title: String(d.title || DEFAULT_FESTIVAL_BANNER.title).slice(0, 120),
      subtitle: String(d.subtitle || '').slice(0, 240),
      couponCode: String(d.couponCode || '').toUpperCase().slice(0, 24),
      ctaLabel: String(d.ctaLabel || 'Shop Now').slice(0, 40),
      updatedAt: toIsoString(d.updatedAt),
    };
  } catch {
    return { ...DEFAULT_FESTIVAL_BANNER };
  }
}

export async function saveFestivalBanner(banner: FestivalBanner): Promise<FestivalBanner> {
  await requireRole('admin');
  const payload = {
    enabled: Boolean(banner.enabled),
    badge: banner.badge.trim().slice(0, 40),
    title: banner.title.trim().slice(0, 120),
    subtitle: banner.subtitle.trim().slice(0, 240),
    couponCode: banner.couponCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24),
    ctaLabel: (banner.ctaLabel.trim() || 'Shop Now').slice(0, 40),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, COL_STORE_CONFIG, 'banner'), payload);
    return { ...payload, updatedAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COL_STORE_CONFIG}/banner`);
  }
}
