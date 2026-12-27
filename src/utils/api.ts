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
import { BRAND_INFO, ORDER_STATUS_OPTIONS, PAYMENT_STATUS_OPTIONS, SEED_PRODUCTS } from '../data/seedCatalog';
import {
  auth,
  db,
  getFriendlyFirebaseError,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  AdminNotification,
  AdminSettings,
  AdminSummary,
  AdminUserRow,
  AuthBootstrapStatus,
  DeliveryDetails,
  Order,
  OrderLineItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
  ProductCategory,
  Review,
  StaffSummary,
  UserAddress,
  UserProfile,
  UserRole,
} from '../types';
import {
  calculateTotals,
  clampQuantity,
  clampTip,
  csvEscape,
  generateOrderId,
  getDukandarPrice,
  getLowStockSummary,
  isDukandarRole,
  LOW_STOCK_THRESHOLD,
  slugifyProductId,
  validateDeliveryDetails,
} from './storeLogic';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'aditeach704@gmail.com';

const COL_PRODUCTS = 'products';
const COL_USERS = 'users';
const COL_ADMINS = 'admins';
const COL_STAFF_INVITES = 'staff_invites';
const COL_ORDERS = 'orders';
const COL_ORDER_TRACKING = 'order_tracking';
const COL_REVIEWS = 'reviews';
const COL_NOTIFICATIONS = 'notifications';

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
  return {
    id,
    name: String(data.name || ''),
    category: (data.category as ProductCategory) || 'agarbatti',
    price: Number(data.price ?? 0),
    ...(typeof data.usp === 'number' && data.usp > 0 ? { usp: data.usp } : {}),
    ...(Array.isArray(data.priceOptions) && data.priceOptions.length > 0
      ? { priceOptions: data.priceOptions.map(Number) }
      : {}),
    pack: String(data.pack || 'Per piece'),
    description: String(data.description || ''),
    image: String(data.image || ''),
    stock: Number(data.stock ?? 0),
    updatedAt: toIsoString(data.updatedAt),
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
    return snap.docs.map((d) => mapProductDoc(d.id, d.data() as Record<string, unknown>));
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
  priceOptions?: number[];
  pack: string;
  stock: number;
  description: string;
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
      ? Math.min(price, Number(input.usp))
      : undefined;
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
  if (allowedOptions) payload.priceOptions = allowedOptions;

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
}): Promise<{ order: Order; notice: string }> {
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

  for (const rawItem of input.items.slice(0, 50)) {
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
    const quantity = clampQuantity(rawItem.quantity);
    const effectiveUnitPrice = useUsp ? getDukandarPrice(baseUnitPrice, product) : baseUnitPrice;
    const rawLineTotal = Math.round(baseUnitPrice * quantity * 100) / 100;
    const lineTotal = Math.round(effectiveUnitPrice * quantity * 100) / 100;
    const savings = Math.max(0, Math.round((rawLineTotal - lineTotal) * 100) / 100);
    const discountPercent =
      baseUnitPrice > 0 ? Math.round(((baseUnitPrice - effectiveUnitPrice) / baseUnitPrice) * 100) : 0;
    const displayName =
      allowedPrices.length > 1 ? `${product.name} (₹${baseUnitPrice})` : product.name;
    items.push({
      productId: allowedPrices.length > 1 ? `${product.id}::${baseUnitPrice}` : product.id,
      name: useUsp ? `${displayName} [USP]` : displayName,
      baseUnitPrice,
      unitPrice: effectiveUnitPrice,
      discountPercent,
      savings,
      quantity,
      lineTotal,
    });
  }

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

  const safeTip = clampTip(input.tip);
  const { rawSubtotal, bulkDiscount, subtotal, shipping, tip, total } = calculateTotals(
    items.map((i) => ({
      lineTotal: i.lineTotal,
      rawLineTotal: Math.round((i.baseUnitPrice ?? i.unitPrice) * i.quantity * 100) / 100,
      savings: i.savings ?? 0,
    })),
    safeTip
  );

  const orderId = generateOrderId();
  const notifId = `NTF-${randomHex(4)}`;
  const itemCount = items.reduce((s, i) => s + i.quantity, 0);
  const batch = writeBatch(db);

  batch.set(doc(db, COL_ORDERS, orderId), {
    id: orderId,
    userId: user.id,
    customer: {
      name: user.name.slice(0, 100),
      email: user.email.slice(0, 160),
      phone: (user.phone || delivery.phone).slice(0, 20),
    },
    orderMode: useUsp ? 'dukan' : 'retail',
    priceType: useUsp ? 'USP' : 'MRP',
    items,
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
  });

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
      tip > 0 ? `, incl. ₹${tip} tip` : ''
    }) placed by ${delivery.recipient}${user.shopName ? ` (${user.shopName})` : ''}.`.slice(0, 400),
    actorName: user.name.slice(0, 100),
    actorRole: user.role,
    createdAt: serverTimestamp(),
    read: false,
  });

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
    items,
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
    createdAt: now,
    updatedAt: now,
  };

  return {
    order,
    notice: `Order placed with Cash on Delivery${
      useUsp ? ' at Dukan USP pricing' : ''
    }${tip > 0 ? ` (includes ₹${tip} delivery tip)` : ''}. Free shipping applied & synced live!`,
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

  const isBootAdmin = email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  const inviteKey = emailToKey(email);
  let hasActiveStaffInvite = false;
  try {
    const inviteSnap = await getDoc(doc(db, COL_STAFF_INVITES, inviteKey));
    hasActiveStaffInvite = inviteSnap.exists() && inviteSnap.data().active === true;
  } catch {
    hasActiveStaffInvite = false;
  }

  const userRef = doc(db, COL_USERS, fbUser.uid);
  const userSnap = await getDoc(userRef);

  if (userSnap.exists()) {
    const existing = mapUserDoc(userSnap.id, userSnap.data() as Record<string, unknown>);
    if (!existing.active) {
      await signOut(auth);
      throw new Error('This account has been disabled.');
    }

    if (input.mode === 'admin_login') {
      if (existing.role !== 'admin' && !isBootAdmin) {
        await signOut(auth);
        throw new Error('This Google account is not authorized for Admin Login.');
      }
      if (isBootAdmin && existing.role !== 'admin') {
        await updateDoc(userRef, { role: 'admin', updatedAt: serverTimestamp() });
        await setDoc(doc(db, COL_ADMINS, fbUser.uid), {
          ...existing,
          role: 'admin',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { user: { ...existing, role: 'admin' }, notice: 'Welcome back, Admin!' };
      }
      return { user: existing, notice: `Welcome back, ${existing.name}.` };
    }

    if (input.mode === 'staff_login') {
      if (existing.role !== 'staff' && existing.role !== 'admin' && !hasActiveStaffInvite && !isBootAdmin) {
        await signOut(auth);
        throw new Error('This Google account has not been added as Staff by the Admin yet.');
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

    // Save phone/shop info if user updated them during signup retry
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
    if (!isBootAdmin) {
      await signOut(auth);
      throw new Error('This Google account is not authorized for Admin Login.');
    }
    role = 'admin';
  } else if (input.mode === 'staff_login') {
    if (isBootAdmin) role = 'admin';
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

export async function fetchAdminStaff(): Promise<UserProfile[]> {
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
}): Promise<UserProfile> {
  await requireRole('admin');
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new Error('Enter a valid Google email address for this staff member.');
  }
  const inviteId = emailToKey(email);
  const name = input.name.trim().slice(0, 100);
  if (name.length < 2) throw new Error('Staff name must be at least 2 characters.');
  const phone = input.phone.trim().slice(0, 20);
  try {
    await setDoc(doc(db, COL_STAFF_INVITES, inviteId), {
      id: inviteId,
      name,
      email,
      phone,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: inviteId,
      name,
      email,
      phone,
      role: 'staff',
      verified: true,
      active: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COL_STAFF_INVITES}/${inviteId}`);
  }
}

export async function setStaffActive(id: string, active: boolean): Promise<UserProfile> {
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

export async function submitReview(input: {
  productId: string;
  rating: number;
  comment: string;
}): Promise<Review> {
  const user = await requireProfile();
  const rating = Math.min(5, Math.max(1, Math.round(Number(input.rating) || 5)));
  const comment = input.comment.trim().slice(0, 1000);
  if (comment.length < 2) throw new Error('Please write a short review comment.');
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
