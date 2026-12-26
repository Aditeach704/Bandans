import { BRAND_INFO, ORDER_STATUS_OPTIONS, PAYMENT_STATUS_OPTIONS, SEED_PRODUCTS } from '../data/seedCatalog';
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
  calculateLinePricing,
  calculateTotals,
  clampQuantity,
  csvEscape,
  generateOrderId,
  getLowStockSummary,
  LOW_STOCK_THRESHOLD,
  slugifyProductId,
  validateDeliveryDetails,
} from './storeLogic';

// Local-only browser storage keys (zero backend / zero API configuration needed)
const KEY_PRODUCTS = 'bandana_local_products_v1';
const KEY_USERS = 'bandana_local_users_v1';
const KEY_SESSION = 'bandana_local_session_v1';
const KEY_ORDERS = 'bandana_local_orders_v1';
const KEY_REVIEWS = 'bandana_local_reviews_v1';
const KEY_NOTIFICATIONS = 'bandana_local_notifications_v1';

interface StoredUser extends UserProfile {
  passwordHash: string;
  salt: string;
}

type StreamListener = (event: MessageEvent) => void;
const streamListeners = new Map<string, Set<StreamListener>>();

function emitStream(url: string, eventName: string, payload: unknown): void {
  const key = `${url}::${eventName}`;
  const set = streamListeners.get(key);
  if (!set) return;
  const ev = new MessageEvent(eventName, { data: JSON.stringify(payload) });
  for (const listener of set) {
    try {
      listener(ev);
    } catch {
      // Ignore individual listener errors.
    }
  }
}

/**
 * Pure client-side live event bus replacing SSE so the app works with zero backend API.
 */
export function openSafeEventSource(
  url: string,
  listeners: Record<string, (event: MessageEvent) => void>
): () => void {
  const entries = Object.entries(listeners);
  for (const [eventName, handler] of entries) {
    const key = `${url}::${eventName}`;
    let set = streamListeners.get(key);
    if (!set) {
      set = new Set();
      streamListeners.set(key, set);
    }
    set.add(handler);
  }
  return () => {
    for (const [eventName, handler] of entries) {
      const key = `${url}::${eventName}`;
      streamListeners.get(key)?.delete(handler);
    }
  };
}

function readList<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function writeList<T>(key: string, value: T[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

function readProducts(): Product[] {
  const existing = readList<Product>(KEY_PRODUCTS, []);
  if (existing.length > 0) return existing;
  const seeded = SEED_PRODUCTS.map((p) => ({ ...p }));
  writeList(KEY_PRODUCTS, seeded);
  return seeded;
}

function readUsers(): StoredUser[] {
  return readList<StoredUser>(KEY_USERS, []);
}

function writeUsers(users: StoredUser[]): void {
  writeList(KEY_USERS, users);
}

function readOrders(): Order[] {
  return readList<Order>(KEY_ORDERS, []);
}

function writeOrders(orders: Order[]): void {
  writeList(KEY_ORDERS, orders);
}

function readReviews(): Review[] {
  return readList<Review>(KEY_REVIEWS, []);
}

function writeReviews(reviews: Review[]): void {
  writeList(KEY_REVIEWS, reviews);
}

function readNotifications(): AdminNotification[] {
  return readList<AdminNotification>(KEY_NOTIFICATIONS, []);
}

function writeNotifications(list: AdminNotification[]): void {
  writeList(KEY_NOTIFICATIONS, list);
}

function toPublicUser(user: StoredUser): UserProfile {
  const { passwordHash: _ph, salt: _s, ...pub } = user;
  return pub;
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

async function hashPassword(password: string, salt: string): Promise<string> {
  const input = `${salt}:${password}`;
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback non-subtle deterministic mix for restricted contexts
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function getSessionUserId(): string | null {
  try {
    return window.localStorage.getItem(KEY_SESSION);
  } catch {
    return null;
  }
}

function setSessionUserId(userId: string | null): void {
  try {
    if (userId) window.localStorage.setItem(KEY_SESSION, userId);
    else window.localStorage.removeItem(KEY_SESSION);
  } catch {
    // Ignore storage errors.
  }
}

function getCurrentStoredUser(): StoredUser | null {
  const id = getSessionUserId();
  if (!id) return null;
  return readUsers().find((u) => u.id === id && u.active) || null;
}

function requireCurrentUser(): StoredUser {
  const user = getCurrentStoredUser();
  if (!user) throw new Error('Please sign in to continue.');
  return user;
}

function requireRole(...roles: UserRole[]): StoredUser {
  const user = requireCurrentUser();
  if (!roles.includes(user.role)) {
    throw new Error('You do not have permission for this action.');
  }
  return user;
}

function buildUserRows(users: StoredUser[], orders: Order[]): AdminUserRow[] {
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
      ...toPublicUser(u),
      orderCount: s.orderCount,
      totalSpent: Math.round(s.totalSpent * 100) / 100,
    };
  });
}

function pushAdminNotification(input: {
  type: 'order_completed' | 'order_placed' | 'order_updated';
  orderId: string;
  message: string;
  actorName: string;
  actorRole: UserRole;
}): AdminNotification {
  const note: AdminNotification = {
    id: `NTF-${randomHex(4)}`,
    ...input,
    createdAt: new Date().toISOString(),
    read: false,
  };
  const list = readNotifications();
  list.unshift(note);
  writeNotifications(list.slice(0, 200));
  emitStream('/api/admin/notifications/stream', 'notification:created', { notification: note });
  return note;
}

// ---------- Products ----------

export async function fetchProducts(): Promise<Product[]> {
  return readProducts();
}

export async function saveProduct(input: {
  id?: string;
  name: string;
  category: ProductCategory;
  price: number;
  priceOptions?: number[];
  pack: string;
  stock: number;
  description: string;
}): Promise<Product> {
  requireRole('admin');
  const list = readProducts();
  const cleanName = input.name.trim();
  if (!cleanName) throw new Error('Product name is required.');
  const allowedOptions =
    Array.isArray(input.priceOptions) && input.priceOptions.length > 0
      ? Array.from(new Set(input.priceOptions.map(Number).filter((n) => Number.isFinite(n) && n > 0))).sort(
          (a, b) => a - b
        )
      : undefined;
  const price = allowedOptions ? allowedOptions[0] : Math.max(1, Number(input.price) || 1);
  const stock = Math.max(0, Math.floor(Number(input.stock) || 0));
  const now = new Date().toISOString();

  if (input.id) {
    const idx = list.findIndex((p) => p.id === input.id);
    if (idx < 0) throw new Error('Product not found.');
    const updated: Product = {
      ...list[idx],
      name: cleanName,
      category: input.category,
      price,
      ...(allowedOptions ? { priceOptions: allowedOptions } : { priceOptions: undefined }),
      pack: input.pack.trim() || 'Per piece',
      stock,
      description: input.description.trim(),
      updatedAt: now,
    };
    list[idx] = updated;
    writeList(KEY_PRODUCTS, list);
    return updated;
  }

  let newId = slugifyProductId(cleanName) || `item-${randomHex(2).toLowerCase()}`;
  if (list.some((p) => p.id === newId)) {
    newId = `${newId}-${randomHex(2).toLowerCase()}`;
  }
  const created: Product = {
    id: newId,
    name: cleanName,
    category: input.category,
    price,
    ...(allowedOptions ? { priceOptions: allowedOptions } : {}),
    pack: input.pack.trim() || 'Per piece',
    stock,
    description: input.description.trim(),
    image: '',
    updatedAt: now,
  };
  list.unshift(created);
  writeList(KEY_PRODUCTS, list);
  return created;
}

export async function deleteProduct(id: string): Promise<void> {
  requireRole('admin');
  const next = readProducts().filter((p) => p.id !== id);
  writeList(KEY_PRODUCTS, next);
}

export async function uploadProductPhoto(id: string, file: File): Promise<Product> {
  requireRole('admin');
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a PNG, JPG, WebP, or GIF image file.');
  }
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Image must be smaller than 2 MB in local browser mode.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
  const list = readProducts();
  const idx = list.findIndex((p) => p.id === id);
  if (idx < 0) throw new Error('Product not found.');
  const updated: Product = { ...list[idx], image: dataUrl, updatedAt: new Date().toISOString() };
  list[idx] = updated;
  writeList(KEY_PRODUCTS, list);
  return updated;
}

export async function removeProductPhoto(id: string): Promise<Product> {
  requireRole('admin');
  const list = readProducts();
  const idx = list.findIndex((p) => p.id === id);
  if (idx < 0) throw new Error('Product not found.');
  const updated: Product = { ...list[idx], image: '', updatedAt: new Date().toISOString() };
  list[idx] = updated;
  writeList(KEY_PRODUCTS, list);
  return updated;
}

// ---------- Public Orders ----------

export async function lookupOrder(orderId: string): Promise<Order> {
  const needle = orderId.trim().toUpperCase();
  const found = readOrders().find((o) => o.id.toUpperCase() === needle);
  if (!found) throw new Error('No order found with that order ID.');
  return found;
}

export async function placeOrder(input: {
  items: { productId: string; unitPrice?: number; quantity: number }[];
  delivery: DeliveryDetails;
  paymentMethod: PaymentMethod;
}): Promise<{ order: Order; notice: string }> {
  const user = requireCurrentUser();
  if (input.paymentMethod === 'online') {
    throw new Error('Online payment is currently unavailable. Please use Cash on Delivery.');
  }
  if (!input.items || input.items.length === 0) {
    throw new Error('Your shopping bag is empty.');
  }

  const catalog = readProducts();
  const catalogMap = new Map(catalog.map((p) => [p.id, p]));
  const items: OrderLineItem[] = [];

  for (const rawItem of input.items) {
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
    const pricing = calculateLinePricing(baseUnitPrice, quantity);
    const displayName =
      allowedPrices.length > 1 ? `${product.name} (₹${baseUnitPrice})` : product.name;
    items.push({
      productId: allowedPrices.length > 1 ? `${product.id}::${baseUnitPrice}` : product.id,
      name: displayName,
      baseUnitPrice: pricing.baseUnitPrice,
      unitPrice: pricing.unitPrice,
      discountPercent: 0,
      savings: 0,
      quantity,
      lineTotal: pricing.lineTotal,
    });
  }

  const delivery: DeliveryDetails = {
    recipient: user.name.trim(),
    phone: (user.phone || input.delivery.phone).trim(),
    address: input.delivery.address.trim(),
    city: input.delivery.city.trim(),
    state: input.delivery.state.trim(),
    pin: input.delivery.pin.trim(),
    landmark: (input.delivery.landmark || '').trim(),
    notes: (input.delivery.notes || '').trim(),
  };

  const validation = validateDeliveryDetails(delivery);
  if (!validation.valid) {
    throw new Error(Object.values(validation.errors)[0] || 'Check delivery address fields.');
  }

  const { rawSubtotal, subtotal, shipping, total } = calculateTotals(
    items.map((i) => ({ lineTotal: i.lineTotal, rawLineTotal: i.lineTotal, savings: 0 }))
  );
  const now = new Date().toISOString();
  const order: Order = {
    id: generateOrderId(),
    userId: user.id,
    customer: { name: user.name, email: user.email, phone: user.phone || delivery.phone },
    orderMode: 'retail',
    items,
    rawSubtotal,
    bulkDiscount: 0,
    subtotal,
    shipping,
    total,
    status: 'New',
    paymentMethod: 'cod',
    paymentStatus: 'Pending',
    delivery,
    assignedTo: '',
    createdAt: now,
    updatedAt: now,
  };

  const orders = readOrders();
  orders.unshift(order);
  writeOrders(orders);

  emitStream('/api/orders/stream', 'order:created', { order });
  pushAdminNotification({
    type: 'order_placed',
    orderId: order.id,
    message: `New COD order ${order.id} (₹${order.total}) placed by ${delivery.recipient}${
      user.role === 'admin' ? ' (Admin)' : ''
    }. Visible in Staff & Admin panels.`,
    actorName: user.name,
    actorRole: user.role,
  });

  return {
    order,
    notice: 'Order placed with Cash on Delivery. Sent to Staff & Admin panels.',
  };
}

// ---------- Auth ----------

export async function fetchAuthStatus(): Promise<AuthBootstrapStatus> {
  const adminClaimed = readUsers().some((u) => u.role === 'admin');
  return { adminClaimed, smtpConfigured: false };
}

export async function fetchMe(): Promise<UserProfile | null> {
  const user = getCurrentStoredUser();
  return user ? toPublicUser(user) : null;
}

export async function loginWithRole(input: {
  email: string;
  password: string;
  role: UserRole;
}): Promise<{ user: UserProfile }> {
  const email = input.email.trim().toLowerCase();
  const user = readUsers().find((u) => u.email.toLowerCase() === email);
  if (!user) throw new Error('Incorrect email or password.');
  const expected = await hashPassword(input.password, user.salt);
  if (expected !== user.passwordHash) throw new Error('Incorrect email or password.');
  if (!user.active) throw new Error('This account has been disabled.');
  if (input.role === 'admin' && user.role !== 'admin') {
    throw new Error('This account is not an Admin account.');
  }
  if (input.role === 'staff' && user.role !== 'staff' && user.role !== 'admin') {
    throw new Error('This account is not a Staff account.');
  }
  setSessionUserId(user.id);
  return { user: toPublicUser(user) };
}

export async function registerCustomer(input: {
  name: string;
  email: string;
  phone: string;
  password: string;
}): Promise<{
  user: UserProfile;
  verificationPreviewCode?: string;
  notice: string;
}> {
  const email = input.email.trim().toLowerCase();
  const users = readUsers();
  if (users.some((u) => u.email.toLowerCase() === email)) {
    throw new Error('An account with this email already exists.');
  }
  if (input.password.length < 8) {
    throw new Error('Password must be at least 8 characters.');
  }
  const salt = randomHex(8);
  const passwordHash = await hashPassword(input.password, salt);
  const now = new Date().toISOString();
  const user: StoredUser = {
    id: `USR-${randomHex(4)}`,
    name: input.name.trim(),
    email,
    phone: input.phone.trim(),
    role: 'customer',
    verified: true,
    active: true,
    salt,
    passwordHash,
    createdAt: now,
    updatedAt: now,
  };
  users.push(user);
  writeUsers(users);
  setSessionUserId(user.id);
  return {
    user: toPublicUser(user),
    notice: "Account created! Welcome to Bandana's®.",
  };
}

export async function setupAdminAccount(input: {
  name: string;
  email: string;
  phone: string;
  password: string;
}): Promise<{ user: UserProfile }> {
  const users = readUsers();
  if (users.some((u) => u.role === 'admin')) {
    throw new Error('An admin account has already been configured.');
  }
  const email = input.email.trim().toLowerCase();
  if (users.some((u) => u.email.toLowerCase() === email)) {
    throw new Error('That email is already registered to another account.');
  }
  if (input.password.length < 8) {
    throw new Error('Password must be at least 8 characters.');
  }
  const salt = randomHex(8);
  const passwordHash = await hashPassword(input.password, salt);
  const now = new Date().toISOString();
  const admin: StoredUser = {
    id: `USR-${randomHex(4)}`,
    name: input.name.trim(),
    email,
    phone: input.phone.trim(),
    role: 'admin',
    verified: true,
    active: true,
    salt,
    passwordHash,
    createdAt: now,
    updatedAt: now,
  };
  users.push(admin);
  writeUsers(users);
  setSessionUserId(admin.id);
  return { user: toPublicUser(admin) };
}

export async function verifyAccountCode(_code: string): Promise<{
  user: UserProfile;
  notice: string;
}> {
  const user = requireCurrentUser();
  return { user: toPublicUser(user), notice: 'Your account is already active.' };
}

export async function resendVerificationCode(): Promise<{
  verificationPreviewCode?: string;
  notice: string;
}> {
  return { notice: 'No email verification is required.' };
}

export async function logoutSession(): Promise<void> {
  setSessionUserId(null);
}

// ---------- Account / Profile ----------

export async function fetchMyOrders(): Promise<Order[]> {
  const user = requireCurrentUser();
  return readOrders().filter((o) => o.userId === user.id);
}

export async function updateMyProfile(input: {
  name: string;
  phone: string;
  defaultAddress?: UserAddress;
}): Promise<UserProfile> {
  const current = requireCurrentUser();
  const name = input.name.trim();
  if (name.length < 2) throw new Error('Name must be at least 2 characters.');
  const users = readUsers();
  const idx = users.findIndex((u) => u.id === current.id);
  if (idx < 0) throw new Error('Account not found.');
  users[idx] = {
    ...users[idx],
    name,
    phone: input.phone.trim(),
    ...(input.defaultAddress ? { defaultAddress: input.defaultAddress } : {}),
    updatedAt: new Date().toISOString(),
  };
  writeUsers(users);
  return toPublicUser(users[idx]);
}

export async function changeMyPassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ notice: string }> {
  const current = requireCurrentUser();
  if (input.newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters long.');
  }
  const users = readUsers();
  const idx = users.findIndex((u) => u.id === current.id);
  if (idx < 0) throw new Error('Account not found.');
  const check = await hashPassword(input.currentPassword, users[idx].salt);
  if (check !== users[idx].passwordHash) {
    throw new Error('Current password is incorrect.');
  }
  const salt = randomHex(8);
  users[idx] = {
    ...users[idx],
    salt,
    passwordHash: await hashPassword(input.newPassword, salt),
    updatedAt: new Date().toISOString(),
  };
  writeUsers(users);
  return { notice: 'Password updated successfully.' };
}

// ---------- Staff Operations ----------

export async function fetchStaffSummary(): Promise<StaffSummary> {
  requireRole('staff', 'admin');
  const orders = readOrders();
  const products = readProducts();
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

export async function fetchStaffOrders(): Promise<Order[]> {
  requireRole('staff', 'admin');
  return readOrders();
}

export async function fetchStaffInventory(): Promise<Product[]> {
  requireRole('staff', 'admin');
  return readProducts();
}

export async function fetchStaffCustomers(): Promise<AdminUserRow[]> {
  requireRole('staff', 'admin');
  const customers = readUsers().filter((u) => u.role === 'customer');
  return buildUserRows(customers, readOrders());
}

export async function updateStaffOrder(
  orderId: string,
  patch: {
    status?: OrderStatus;
    paymentStatus?: PaymentStatus;
    assignedTo?: string;
  }
): Promise<Order> {
  const actor = requireRole('staff', 'admin');
  const orders = readOrders();
  const idx = orders.findIndex((o) => o.id === orderId);
  if (idx < 0) throw new Error('Order not found.');
  const prev = orders[idx];
  const nextStatus =
    patch.status && ORDER_STATUS_OPTIONS.includes(patch.status) ? patch.status : prev.status;
  const nextPayment =
    patch.paymentStatus && PAYMENT_STATUS_OPTIONS.includes(patch.paymentStatus)
      ? patch.paymentStatus
      : prev.paymentStatus;
  const updated: Order = {
    ...prev,
    status: nextStatus,
    paymentStatus: nextPayment,
    assignedTo: patch.assignedTo !== undefined ? patch.assignedTo.trim() : prev.assignedTo,
    updatedAt: new Date().toISOString(),
  };
  orders[idx] = updated;
  writeOrders(orders);

  emitStream('/api/orders/stream', 'order:updated', { order: updated });
  if (prev.status !== 'Delivered' && updated.status === 'Delivered') {
    pushAdminNotification({
      type: 'order_completed',
      orderId: updated.id,
      message: `Order ${updated.id} for ${updated.delivery.recipient} was marked Delivered / Completed by ${actor.name} (${actor.role}).`,
      actorName: actor.name,
      actorRole: actor.role,
    });
  } else if (prev.status !== updated.status || prev.paymentStatus !== updated.paymentStatus) {
    const changes: string[] = [];
    if (prev.status !== updated.status) changes.push(`status: ${prev.status} → ${updated.status}`);
    if (prev.paymentStatus !== updated.paymentStatus) {
      changes.push(`payment: ${prev.paymentStatus} → ${updated.paymentStatus}`);
    }
    pushAdminNotification({
      type: 'order_updated',
      orderId: updated.id,
      message: `Order ${updated.id} (${updated.delivery.recipient}) updated by ${actor.name} (${actor.role}) — ${changes.join(', ')}.`,
      actorName: actor.name,
      actorRole: actor.role,
    });
  }
  return updated;
}

// ---------- Admin Control ----------

export async function fetchAdminSummary(): Promise<AdminSummary> {
  requireRole('admin');
  const orders = readOrders();
  const users = readUsers();
  const products = readProducts();
  const reviews = readReviews();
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
    customers: users.filter((u) => u.role === 'customer').length,
    staff: users.filter((u) => u.role === 'staff').length,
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
  requireRole('admin');
  return buildUserRows(readUsers(), readOrders());
}

export async function fetchAdminStaff(): Promise<UserProfile[]> {
  requireRole('admin');
  return readUsers()
    .filter((u) => u.role === 'staff')
    .map(toPublicUser);
}

export async function fetchAdminSettings(): Promise<AdminSettings> {
  requireRole('admin');
  return {
    company: BRAND_INFO.name,
    founded: BRAND_INFO.founded,
    founder: BRAND_INFO.founder,
    email: BRAND_INFO.email,
    flatShippingFee: BRAND_INFO.flatShippingFee,
    freeShippingThreshold: BRAND_INFO.freeShippingThreshold,
    lowStockThreshold: LOW_STOCK_THRESHOLD,
    wholesaleTiers: [],
    secretsStatus: {
      adminEnvConfigured: false,
      staffEnvConfigured: false,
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
  requireRole('admin');
  const email = input.email.trim().toLowerCase();
  const users = readUsers();
  if (users.some((u) => u.email.toLowerCase() === email)) {
    throw new Error('An account with that email already exists.');
  }
  if (input.password.length < 8) {
    throw new Error('Password must be at least 8 characters.');
  }
  const salt = randomHex(8);
  const now = new Date().toISOString();
  const staff: StoredUser = {
    id: `STF-${randomHex(4)}`,
    name: input.name.trim(),
    email,
    phone: input.phone.trim(),
    role: 'staff',
    verified: true,
    active: true,
    salt,
    passwordHash: await hashPassword(input.password, salt),
    createdAt: now,
    updatedAt: now,
  };
  users.push(staff);
  writeUsers(users);
  return toPublicUser(staff);
}

export async function setStaffActive(id: string, active: boolean): Promise<UserProfile> {
  requireRole('admin');
  const users = readUsers();
  const idx = users.findIndex((u) => u.id === id && u.role === 'staff');
  if (idx < 0) throw new Error('Staff account not found.');
  users[idx] = { ...users[idx], active, updatedAt: new Date().toISOString() };
  writeUsers(users);
  return toPublicUser(users[idx]);
}

export async function deleteStaffMember(id: string): Promise<void> {
  requireRole('admin');
  const users = readUsers().filter((u) => !(u.id === id && u.role === 'staff'));
  writeUsers(users);
}

export async function deleteAdminOrder(orderId: string): Promise<void> {
  requireRole('admin');
  const next = readOrders().filter((o) => o.id !== orderId);
  writeOrders(next);
}

// ---------- Reviews (Live via local events) ----------

export async function fetchReviews(productId?: string): Promise<Review[]> {
  const all = readReviews();
  return productId ? all.filter((r) => r.productId === productId) : all;
}

export async function submitReview(input: {
  productId: string;
  rating: number;
  comment: string;
}): Promise<Review> {
  const user = requireCurrentUser();
  const rating = Math.min(5, Math.max(1, Math.round(Number(input.rating) || 5)));
  const comment = input.comment.trim();
  if (comment.length < 2) throw new Error('Please write a short review comment.');
  const product = readProducts().find((p) => p.id === input.productId);
  const verifiedBuyer = readOrders().some(
    (o) =>
      o.userId === user.id &&
      o.items.some((i) => i.productId === input.productId || i.productId.startsWith(`${input.productId}::`))
  );
  const review: Review = {
    id: `REV-${randomHex(4)}`,
    productId: input.productId,
    productName: product?.name,
    userId: user.id,
    userName: user.name,
    rating,
    comment,
    verifiedBuyer,
    createdAt: new Date().toISOString(),
  };
  const reviews = readReviews();
  reviews.unshift(review);
  writeReviews(reviews);
  emitStream('/api/reviews/stream', 'review:created', { review });
  return review;
}

export async function deleteReview(reviewId: string): Promise<void> {
  const user = requireCurrentUser();
  const reviews = readReviews();
  const target = reviews.find((r) => r.id === reviewId);
  if (!target) throw new Error('Review not found.');
  if (target.userId !== user.id && user.role !== 'admin') {
    throw new Error('You can only delete your own review.');
  }
  writeReviews(reviews.filter((r) => r.id !== reviewId));
  emitStream('/api/reviews/stream', 'review:deleted', { id: reviewId });
}

export function downloadSalesCsv(statusFilter?: string): void {
  const orders = readOrders().filter(
    (o) => !statusFilter || statusFilter === 'all' || o.status === statusFilter
  );
  const header = [
    'Order ID',
    'Date',
    'Customer',
    'Phone',
    'City',
    'PIN',
    'Items',
    'Subtotal (INR)',
    'Shipping (INR)',
    'Total (INR)',
    'Payment Method',
    'Payment Status',
    'Order Status',
  ];
  const rows = orders.map((o) => [
    o.id,
    o.createdAt,
    o.delivery.recipient,
    o.delivery.phone,
    o.delivery.city,
    o.delivery.pin,
    o.items.map((i) => `${i.name} x${i.quantity}`).join('; '),
    o.subtotal,
    o.shipping,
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
}

// ---------- Admin Notifications ----------

export async function fetchAdminNotifications(): Promise<{
  notifications: AdminNotification[];
  unreadCount: number;
}> {
  requireRole('admin');
  const notifications = readNotifications();
  const unreadCount = notifications.filter((n) => !n.read).length;
  return { notifications, unreadCount };
}

export async function markAdminNotificationsRead(): Promise<void> {
  requireRole('admin');
  const next = readNotifications().map((n) => ({ ...n, read: true }));
  writeNotifications(next);
}
