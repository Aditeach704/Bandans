import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  BRAND_INFO,
  ORDER_STATUS_OPTIONS,
  PAYMENT_STATUS_OPTIONS,
  SEED_PRODUCTS,
} from './src/data/seedCatalog.ts';
import {
  calculateLinePricing,
  calculateTotals,
  clampQuantity,
  csvEscape,
  detectOrderMode,
  FLAT_SHIPPING_FEE,
  FREE_SHIPPING_THRESHOLD,
  getLowStockSummary,
  LOW_STOCK_THRESHOLD,
  slugifyProductId,
  validateDeliveryDetails,
  WHOLESALE_TIERS,
} from './src/utils/storeLogic.ts';
import type {
  AdminNotification,
  AdminSettings,
  AdminSummary,
  AdminUserRow,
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
} from './src/types.ts';
import {
  checkAssistantRateLimit,
  isAssistantConfigured,
  runStoreAssistant,
} from './server/assistant.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const PRODUCTS_FILE = path.join(DATA_DIR, 'products.json');
const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const REVIEWS_FILE = path.join(DATA_DIR, 'reviews.json');
const NOTIFICATIONS_FILE = path.join(DATA_DIR, 'notifications.json');

const SESSION_COOKIE_NAME = 'bandana_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const VERIFY_TTL_MS = 15 * 60 * 1000;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const VALID_CATEGORIES = new Set<ProductCategory>(['agarbatti', 'dhoop', 'dhuno', 'puja']);
const VALID_ROLES = new Set<UserRole>(['customer', 'staff', 'admin']);

interface StoredUser extends UserProfile {
  passwordHash: string;
  verificationCodeHash?: string;
  verificationExpiresAt?: string;
  envManaged?: boolean;
}

interface StoredSession {
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

interface AuthedRequest extends Request {
  user?: StoredUser;
  sessionTokenHash?: string;
}

// ---------- Persistence Helpers ----------

function writeJsonAtomic(filePath: string, data: unknown): void {
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function ensureDirectories(): void {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(PRODUCTS_FILE)) writeJsonAtomic(PRODUCTS_FILE, SEED_PRODUCTS);
  if (!fs.existsSync(ORDERS_FILE)) writeJsonAtomic(ORDERS_FILE, []);
  if (!fs.existsSync(USERS_FILE)) writeJsonAtomic(USERS_FILE, []);
  if (!fs.existsSync(SESSIONS_FILE)) writeJsonAtomic(SESSIONS_FILE, []);
  if (!fs.existsSync(REVIEWS_FILE)) writeJsonAtomic(REVIEWS_FILE, []);
  if (!fs.existsSync(NOTIFICATIONS_FILE)) writeJsonAtomic(NOTIFICATIONS_FILE, []);
}

function readReviews(): Review[] {
  const data = readJson<unknown>(REVIEWS_FILE, []);
  return Array.isArray(data) ? (data as Review[]) : [];
}

function readNotifications(): AdminNotification[] {
  const data = readJson<unknown>(NOTIFICATIONS_FILE, []);
  return Array.isArray(data) ? (data as AdminNotification[]) : [];
}

// ---------- Real-Time SSE Clients ----------

const reviewClients = new Set<Response>();
const orderClients = new Set<Response>();
const adminNotificationClients = new Set<Response>();

function broadcastSse(clients: Set<Response>, event: string, payload: unknown): void {
  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of clients) {
    try {
      client.write(frame);
    } catch {
      clients.delete(client);
    }
  }
}

function broadcastReviewEvent(event: 'review:created' | 'review:deleted', payload: unknown): void {
  broadcastSse(reviewClients, event, payload);
}

function broadcastOrderEvent(event: 'order:created' | 'order:updated', order: Order): void {
  broadcastSse(orderClients, event, { order });
}

function pushAdminNotification(input: {
  type: 'order_completed' | 'order_placed' | 'order_updated';
  orderId: string;
  message: string;
  actorName: string;
  actorRole: UserRole;
}): AdminNotification {
  const note: AdminNotification = {
    id: `NTF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    type: input.type,
    orderId: input.orderId,
    message: input.message,
    actorName: input.actorName,
    actorRole: input.actorRole,
    createdAt: new Date().toISOString(),
    read: false,
  };
  const existing = readNotifications();
  const next = [note, ...existing].slice(0, 100);
  writeJsonAtomic(NOTIFICATIONS_FILE, next);
  broadcastSse(adminNotificationClients, 'notification:created', { notification: note });
  return note;
}

function readUsers(): StoredUser[] {
  const data = readJson<unknown>(USERS_FILE, []);
  return Array.isArray(data) ? (data as StoredUser[]) : [];
}

function readSessions(): StoredSession[] {
  const data = readJson<unknown>(SESSIONS_FILE, []);
  if (!Array.isArray(data)) return [];
  const now = Date.now();
  return (data as StoredSession[]).filter(
    (s) => s && typeof s.tokenHash === 'string' && new Date(s.expiresAt).getTime() > now
  );
}

function readOrders(): Order[] {
  const data = readJson<unknown>(ORDERS_FILE, []);
  return Array.isArray(data) ? (data as Order[]) : [];
}

// ---------- Security & Auth Helpers ----------

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(plain: string, stored: string): boolean {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(sha256(a), 'hex');
  const bufB = Buffer.from(sha256(b), 'hex');
  return crypto.timingSafeEqual(bufA, bufB);
}

function getEnvCreds(emailKey: string, passKey: string): { email: string; password: string } | null {
  const email = String(process.env[emailKey] || '').trim().toLowerCase();
  const password = String(process.env[passKey] || '');
  if (!email || !password) return null;
  return { email, password };
}

function isSmtpConfigured(): boolean {
  return Boolean(
    String(process.env.SMTP_HOST || '').trim() &&
      String(process.env.SMTP_USER || '').trim() &&
      String(process.env.SMTP_PASS || '').trim()
  );
}

function toPublicUser(u: StoredUser): UserProfile {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone || '',
    role: u.role,
    verified: Boolean(u.verified),
    active: u.active !== false,
    defaultAddress: u.defaultAddress,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

function syncEnvAccount(role: 'admin' | 'staff', email: string, password: string): StoredUser {
  const users = readUsers();
  const now = new Date().toISOString();
  const existingIdx = users.findIndex((u) => u.email.toLowerCase() === email);
  if (existingIdx >= 0) {
    const existing = users[existingIdx];
    const passwordMatches = verifyPassword(password, existing.passwordHash);
    if (existing.role !== role || !passwordMatches || !existing.verified || !existing.envManaged) {
      users[existingIdx] = {
        ...existing,
        role,
        verified: true,
        active: true,
        envManaged: true,
        passwordHash: passwordMatches ? existing.passwordHash : hashPassword(password),
        updatedAt: now,
      };
      writeJsonAtomic(USERS_FILE, users);
    }
    return users[existingIdx];
  }
  const created: StoredUser = {
    id: `${role === 'admin' ? 'ADM' : 'STF'}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    name: role === 'admin' ? 'Store Owner' : 'Store Staff',
    email,
    phone: '',
    role,
    verified: true,
    active: true,
    envManaged: true,
    passwordHash: hashPassword(password),
    createdAt: now,
    updatedAt: now,
  };
  users.push(created);
  writeJsonAtomic(USERS_FILE, users);
  return created;
}

function isAdminClaimed(): boolean {
  if (getEnvCreds('ADMIN_EMAIL', 'ADMIN_PASSWORD')) return true;
  return readUsers().some((u) => u.role === 'admin' && u.active !== false);
}

function parseCookies(req: Request): Record<string, string> {
  const raw = String(req.headers.cookie || '');
  const out: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const forwarded = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || forwarded === 'https';
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function createSession(req: Request, res: Response, userId: string): void {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  const sessions = readSessions();
  sessions.push({
    tokenHash,
    userId,
    createdAt: now.toISOString(),
    expiresAt,
  });
  writeJsonAtomic(SESSIONS_FILE, sessions);
  setSessionCookie(req, res, token);
}

function destroyUserSessions(userId: string, keepTokenHash?: string): void {
  const sessions = readSessions().filter(
    (s) => s.userId !== userId || (keepTokenHash && s.tokenHash === keepTokenHash)
  );
  writeJsonAtomic(SESSIONS_FILE, sessions);
}

function checkSameOriginOrHeader(req: Request): boolean {
  const xrw = String(req.headers['x-requested-with'] || '');
  if (xrw === 'BandanaApp') return true;
  const origin = String(req.headers.origin || '');
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    return Boolean(expectedHost) && originHost === expectedHost;
  } catch {
    return false;
  }
}

function attachSession(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    next();
    return;
  }
  const tokenHash = sha256(rawToken);
  const session = readSessions().find((s) => s.tokenHash === tokenHash);
  if (!session) {
    next();
    return;
  }
  const user = readUsers().find((u) => u.id === session.userId);
  if (!user || user.active === false) {
    next();
    return;
  }
  req.user = user;
  req.sessionTokenHash = tokenHash;
  next();
}

function requireCsrfForMutations(req: Request, res: Response, next: NextFunction): void {
  if (req.path === '/assistant' || req.path === '/assistant/health') {
    next();
    return;
  }
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    if (!checkSameOriginOrHeader(req)) {
      res.status(403).json({ error: 'Cross-site request blocked.' });
      return;
    }
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  next();
}

function requireRole(...allowed: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Please sign in to continue.' });
      return;
    }
    if (!allowed.includes(req.user.role)) {
      res.status(403).json({ error: 'You do not have permission for this action.' });
      return;
    }
    next();
  };
}

// ---------- Data Helpers ----------

function removeUploadedFileIfLocal(imageUrl: string): void {
  if (!imageUrl || !imageUrl.startsWith('/uploads/')) return;
  const filename = path.basename(imageUrl);
  if (!/^[a-z0-9._-]+$/i.test(filename)) return;
  const fullPath = path.join(UPLOADS_DIR, filename);
  const resolved = path.resolve(fullPath);
  if (!resolved.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) return;
  try {
    if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
  } catch {
    // Ignore missing/locked files during cleanup.
  }
}

function sanitizeImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/images/') ||
    trimmed.startsWith('/assets/')
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return parsed.toString();
  } catch {
    return '';
  }
  return '';
}

function sanitizePriceOptions(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const unique = Array.from(
    new Set(
      raw
        .map((n) => Math.round(Number(n) * 100) / 100)
        .filter((n) => Number.isFinite(n) && n >= 0 && n <= 100000)
    )
  ).sort((a, b) => a - b);
  return unique.length > 1 ? unique : undefined;
}

function sanitizeAddress(raw: unknown): UserAddress | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  return {
    address: String(obj.address || '').trim().slice(0, 250),
    city: String(obj.city || '').trim().slice(0, 80),
    state: String(obj.state || 'West Bengal').trim().slice(0, 80),
    pin: String(obj.pin || '').replace(/\D/g, '').slice(0, 6),
    landmark: String(obj.landmark || '').trim().slice(0, 120),
  };
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function generateOrderId(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `BND-${ts}-${rand}`;
}

function normalizeCategory(input: unknown): ProductCategory {
  const val = String(input || 'agarbatti').toLowerCase().trim() as ProductCategory;
  return VALID_CATEGORIES.has(val) ? val : 'agarbatti';
}

function buildUserRows(users: StoredUser[], orders: Order[]): AdminUserRow[] {
  const stats = new Map<string, { orderCount: number; totalSpent: number }>();
  for (const order of orders) {
    if (!order.userId) continue;
    const prev = stats.get(order.userId) || { orderCount: 0, totalSpent: 0 };
    prev.orderCount += 1;
    if (order.status !== 'Cancelled') {
      prev.totalSpent += order.total;
    }
    stats.set(order.userId, prev);
  }
  return users.map((u) => {
    const s = stats.get(u.id) || { orderCount: 0, totalSpent: 0 };
    return {
      ...toPublicUser(u),
      orderCount: s.orderCount,
      totalSpent: s.totalSpent,
    };
  });
}

function computeStaffSummary(orders: Order[]): StaffSummary {
  const products = readJson<Product[]>(PRODUCTS_FILE, SEED_PRODUCTS);
  const stockCheck = getLowStockSummary(products, LOW_STOCK_THRESHOLD);
  const counts: Record<OrderStatus, number> = {
    New: 0,
    Confirmed: 0,
    Packed: 0,
    'Out for delivery': 0,
    Delivered: 0,
    Cancelled: 0,
  };
  let paidRevenue = 0;
  let pendingAmount = 0;
  for (const o of orders) {
    counts[o.status] = (counts[o.status] ?? 0) + 1;
    if (o.paymentStatus === 'Paid') paidRevenue += o.total;
    else if (o.status !== 'Cancelled' && o.paymentStatus === 'Pending') pendingAmount += o.total;
  }
  return {
    totalOrders: orders.length,
    newOrders: counts.New,
    confirmed: counts.Confirmed,
    packed: counts.Packed,
    outForDelivery: counts['Out for delivery'],
    delivered: counts.Delivered,
    cancelled: counts.Cancelled,
    paidRevenue,
    pendingAmount,
    lowStockCount: stockCheck.lowStock.length,
    outOfStockCount: stockCheck.outOfStock.length,
    serverTime: new Date().toISOString(),
  };
}

function issueVerificationCode(user: StoredUser): { code: string; expiresAt: string } {
  const code = String(crypto.randomInt(100000, 1000000));
  const expiresAt = new Date(Date.now() + VERIFY_TTL_MS).toISOString();
  user.verificationCodeHash = sha256(code);
  user.verificationExpiresAt = expiresAt;
  return { code, expiresAt };
}

function applyOrderPatch(order: Order, body: Record<string, unknown>): Order {
  const statusSet = new Set<string>(ORDER_STATUS_OPTIONS);
  const paymentSet = new Set<string>(PAYMENT_STATUS_OPTIONS);
  const nextStatus: OrderStatus =
    typeof body.status === 'string' && statusSet.has(body.status)
      ? (body.status as OrderStatus)
      : order.status;
  const nextPaymentStatus: PaymentStatus =
    typeof body.paymentStatus === 'string' && paymentSet.has(body.paymentStatus)
      ? (body.paymentStatus as PaymentStatus)
      : order.paymentStatus;
  const nextAssigned =
    typeof body.assignedTo === 'string'
      ? body.assignedTo.trim().slice(0, 80)
      : order.assignedTo;
  return {
    ...order,
    status: nextStatus,
    paymentStatus: nextPaymentStatus,
    assignedTo: nextAssigned,
    updatedAt: new Date().toISOString(),
  };
}

// ---------- Boot ----------

ensureDirectories();

// Sync env-provided admin/staff credentials if configured
const bootAdmin = getEnvCreds('ADMIN_EMAIL', 'ADMIN_PASSWORD');
if (bootAdmin) syncEnvAccount('admin', bootAdmin.email, bootAdmin.password);
const bootStaff = getEnvCreds('STAFF_EMAIL', 'STAFF_PASSWORD');
if (bootStaff) syncEnvAccount('staff', bootStaff.email, bootStaff.password);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '8mb' }));
app.use('/api', attachSession, requireCsrfForMutations);

// Safely serve uploaded product images from data/uploads/
app.get('/uploads/:file', (req: Request, res: Response) => {
  const rawName = String(req.params.file || '');
  const filename = path.basename(rawName);
  if (!/^[a-z0-9._-]+$/i.test(filename)) {
    res.status(400).json({ error: 'Invalid file name.' });
    return;
  }
  const fullPath = path.resolve(UPLOADS_DIR, filename);
  if (!fullPath.startsWith(path.resolve(UPLOADS_DIR) + path.sep) || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(fullPath);
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, serverTime: new Date().toISOString() });
});

// ---------- Store AI Assistant ----------

app.get('/api/assistant/health', (_req: Request, res: Response) => {
  res.json({
    available: isAssistantConfigured(),
  });
});

app.options('/api/assistant', (_req: Request, res: Response) => {
  res.setHeader('Allow', 'POST, OPTIONS');
  res.status(204).end();
});

app.post('/api/assistant', async (req: Request, res: Response) => {
  const clientIp = String(req.headers['x-forwarded-for'] || req.ip || 'unknown')
    .split(',')[0]
    .trim();
  if (!checkAssistantRateLimit(clientIp)) {
    res.status(429).json({
      error: 'Too many messages sent quickly. Please wait a few seconds and try again.',
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const message = String(body.message || '').trim();
  if (!message) {
    res.status(400).json({ error: 'Please enter a message.' });
    return;
  }

  const rawProducts = readJson<Product[]>(PRODUCTS_FILE, SEED_PRODUCTS);
  // Keep public catalog grounded strictly to non-combo items.
  const comboIds = new Set(['daily-puja-combo', 'evening-arati-combo', 'festival-puja-combo']);
  const safeProducts = rawProducts.filter(
    (p) => p && p.category !== 'combo' && !p.isCombo && !comboIds.has(p.id)
  );
  // Merge missing seed products so the assistant always knows all 9 products.
  const seenIds = new Set(safeProducts.map((p) => p.id));
  const mergedProducts = [
    ...safeProducts,
    ...SEED_PRODUCTS.filter((p) => !seenIds.has(p.id)),
  ];

  try {
    const result = await runStoreAssistant({
      message,
      history: body.history,
      lang: body.lang,
      products: mergedProducts,
    });
    res.json(result);
  } catch (err) {
    const e = err as Error & { status?: number };
    const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 502;
    res.status(status).json({
      error: e.message || 'Could not reach the AI assistant right now. Please try again.',
    });
  }
});

// ---------- Auth Routes ----------

app.get('/api/auth/status', (_req: Request, res: Response) => {
  res.json({
    adminClaimed: isAdminClaimed(),
    smtpConfigured: isSmtpConfigured(),
  });
});

app.get('/api/auth/me', (req: AuthedRequest, res: Response) => {
  res.json({ user: req.user ? toPublicUser(req.user) : null });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const requestedRole = String(body.role || 'customer').trim().toLowerCase() as UserRole;

  if (!email || !password) {
    res.status(400).json({ error: 'Enter both your email address and password.' });
    return;
  }
  if (!VALID_ROLES.has(requestedRole)) {
    res.status(400).json({ error: 'Select a valid login portal.' });
    return;
  }

  // Always check env overrides when matching admin/staff emails
  const adminEnv = getEnvCreds('ADMIN_EMAIL', 'ADMIN_PASSWORD');
  const staffEnv = getEnvCreds('STAFF_EMAIL', 'STAFF_PASSWORD');

  let matchedUser: StoredUser | undefined;
  if (adminEnv && safeCompareStrings(email, adminEnv.email) && safeCompareStrings(password, adminEnv.password)) {
    matchedUser = syncEnvAccount('admin', adminEnv.email, adminEnv.password);
  } else if (
    staffEnv &&
    safeCompareStrings(email, staffEnv.email) &&
    safeCompareStrings(password, staffEnv.password)
  ) {
    matchedUser = syncEnvAccount('staff', staffEnv.email, staffEnv.password);
  } else {
    const candidate = readUsers().find((u) => u.email.toLowerCase() === email);
    if (candidate && verifyPassword(password, candidate.passwordHash)) {
      matchedUser = candidate;
    }
  }

  if (!matchedUser) {
    res.status(401).json({ error: 'Incorrect email or password.' });
    return;
  }
  if (matchedUser.active === false) {
    res.status(403).json({ error: 'This account has been disabled. Contact the store owner.' });
    return;
  }
  if (matchedUser.role !== requestedRole) {
    const portalName =
      matchedUser.role === 'admin'
        ? 'Login as Admin'
        : matchedUser.role === 'staff'
        ? 'Login as Staff'
        : 'Login as User';
    res.status(403).json({
      error: `This email belongs to a ${matchedUser.role} account. Please switch to "${portalName}".`,
    });
    return;
  }

  createSession(req, res, matchedUser.id);
  res.json({ user: toPublicUser(matchedUser) });
});

app.post('/api/auth/register', (req: Request, res: Response) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const name = String(body.name || '').trim().slice(0, 80);
  const email = String(body.email || '').trim().toLowerCase().slice(0, 120);
  const phone = String(body.phone || '').trim().slice(0, 20);
  const password = String(body.password || '');

  if (name.length < 2) {
    res.status(400).json({ error: 'Enter your full name (at least 2 characters).' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  const phoneDigits = phone.replace(/\D/g, '');
  if (phoneDigits.length < 10 || phoneDigits.length > 13) {
    res.status(400).json({ error: 'Enter a valid 10-digit phone number.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  const users = readUsers();
  if (users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const now = new Date().toISOString();
  const user: StoredUser = {
    id: `USR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    name,
    email,
    phone,
    role: 'customer',
    verified: true,
    active: true,
    passwordHash: hashPassword(password),
    createdAt: now,
    updatedAt: now,
  };
  users.push(user);
  writeJsonAtomic(USERS_FILE, users);

  createSession(req, res, user.id);
  res.status(201).json({
    user: toPublicUser(user),
    notice: "Account created! Welcome to Bandana's®.",
  });
});

app.post('/api/auth/setup-admin', (req: Request, res: Response) => {
  if (isAdminClaimed()) {
    res.status(403).json({ error: 'An admin account has already been configured.' });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const name = String(body.name || '').trim().slice(0, 80);
  const email = String(body.email || '').trim().toLowerCase().slice(0, 120);
  const phone = String(body.phone || '').trim().slice(0, 20);
  const password = String(body.password || '');

  if (name.length < 2) {
    res.status(400).json({ error: 'Enter the admin full name.' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Enter a valid admin email address.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  const users = readUsers();
  if (users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'That email is already registered to another account.' });
    return;
  }

  const now = new Date().toISOString();
  const admin: StoredUser = {
    id: `ADM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    name,
    email,
    phone,
    role: 'admin',
    verified: true,
    active: true,
    passwordHash: hashPassword(password),
    createdAt: now,
    updatedAt: now,
  };
  users.push(admin);
  writeJsonAtomic(USERS_FILE, users);

  createSession(req, res, admin.id);
  res.status(201).json({ user: toPublicUser(admin) });
});

app.post('/api/auth/verify', requireAuth, (req: AuthedRequest, res: Response) => {
  const code = String((req.body || {}).code || '').trim();
  if (!/^\d{6}$/.test(code)) {
    res.status(400).json({ error: 'Enter the 6-digit numeric verification code.' });
    return;
  }

  const users = readUsers();
  const idx = users.findIndex((u) => u.id === req.user!.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  const user = users[idx];
  if (user.verified) {
    res.json({ user: toPublicUser(user), notice: 'Your account is already verified.' });
    return;
  }
  if (
    !user.verificationCodeHash ||
    !user.verificationExpiresAt ||
    new Date(user.verificationExpiresAt).getTime() < Date.now()
  ) {
    res.status(400).json({ error: 'Your verification code expired. Request a new code.' });
    return;
  }
  const expected = Buffer.from(user.verificationCodeHash, 'hex');
  const provided = Buffer.from(sha256(code), 'hex');
  if (expected.length !== provided.length || !crypto.timingSafeEqual(expected, provided)) {
    res.status(400).json({ error: 'Incorrect verification code.' });
    return;
  }

  users[idx] = {
    ...user,
    verified: true,
    verificationCodeHash: undefined,
    verificationExpiresAt: undefined,
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(USERS_FILE, users);
  res.json({ user: toPublicUser(users[idx]), notice: 'Account verified successfully.' });
});

app.post('/api/auth/resend-verification', requireAuth, (req: AuthedRequest, res: Response) => {
  const users = readUsers();
  const idx = users.findIndex((u) => u.id === req.user!.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  const { code } = issueVerificationCode(users[idx]);
  users[idx].updatedAt = new Date().toISOString();
  writeJsonAtomic(USERS_FILE, users);

  const smtp = isSmtpConfigured();
  res.json({
    ...(smtp ? {} : { verificationPreviewCode: code }),
    notice: smtp
      ? 'A new verification code has been sent to your email.'
      : 'New 6-digit verification code generated below.',
  });
});

app.post('/api/auth/logout', (req: AuthedRequest, res: Response) => {
  if (req.sessionTokenHash) {
    const remaining = readSessions().filter((s) => s.tokenHash !== req.sessionTokenHash);
    writeJsonAtomic(SESSIONS_FILE, remaining);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// ---------- Account / Profile Routes ----------

app.get('/api/account/orders', requireAuth, (req: AuthedRequest, res: Response) => {
  const orders = readOrders().filter((o) => o.userId === req.user!.id);
  res.json({ orders });
});

app.patch('/api/account/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const name = String(body.name || '').trim().slice(0, 80);
  const phone = String(body.phone || '').trim().slice(0, 20);
  if (name.length < 2) {
    res.status(400).json({ error: 'Name must be at least 2 characters.' });
    return;
  }

  const users = readUsers();
  const idx = users.findIndex((u) => u.id === req.user!.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  users[idx] = {
    ...users[idx],
    name,
    phone,
    defaultAddress:
      body.defaultAddress !== undefined
        ? sanitizeAddress(body.defaultAddress)
        : users[idx].defaultAddress,
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(USERS_FILE, users);
  res.json({ user: toPublicUser(users[idx]) });
});

app.post('/api/account/password', requireAuth, (req: AuthedRequest, res: Response) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const currentPassword = String(body.currentPassword || '');
  const newPassword = String(body.newPassword || '');

  if (newPassword.length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    return;
  }

  const users = readUsers();
  const idx = users.findIndex((u) => u.id === req.user!.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  if (!verifyPassword(currentPassword, users[idx].passwordHash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  users[idx] = {
    ...users[idx],
    passwordHash: hashPassword(newPassword),
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(USERS_FILE, users);
  destroyUserSessions(users[idx].id, req.sessionTokenHash);
  res.json({ notice: 'Password updated successfully.' });
});

// ---------- Public Products ----------

app.get('/api/products', (req: Request, res: Response) => {
  let list = readJson<Product[]>(PRODUCTS_FILE, SEED_PRODUCTS);
  const category = String(req.query.category || '').trim().toLowerCase();
  const q = String(req.query.q || '').trim().toLowerCase();

  if (category && category !== 'all') {
    list = list.filter((p) => p.category === category);
  }
  if (q) {
    list = list.filter((p) =>
      `${p.name} ${p.description} ${p.category} ${p.pack}`.toLowerCase().includes(q)
    );
  }
  res.json({ products: list, serverTime: new Date().toISOString() });
});

app.get('/api/products/:id', (req: Request, res: Response) => {
  const products = readJson<Product[]>(PRODUCTS_FILE, SEED_PRODUCTS);
  const found = products.find((p) => p.id === req.params.id);
  if (!found) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  res.json({ product: found });
});

// ---------- Admin Product & Photo CRUD ----------

app.post('/api/products', requireRole('admin'), (req: Request, res: Response) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const name = String(body.name || '').trim();
  const priceOptions = sanitizePriceOptions(body.priceOptions);
  const rawPrice = priceOptions ? priceOptions[0] : Number(body.price);
  const stock = Number(body.stock ?? 100);

  if (name.length < 2 || name.length > 80) {
    res.status(400).json({ error: 'Enter a product name between 2 and 80 characters.' });
    return;
  }
  if (!Number.isFinite(rawPrice) || rawPrice < 0 || rawPrice > 100000) {
    res.status(400).json({ error: 'Enter a valid price in INR.' });
    return;
  }
  if (!Number.isFinite(stock) || stock < 0 || stock > 100000) {
    res.status(400).json({ error: 'Enter a valid stock count.' });
    return;
  }

  const products = readJson<Product[]>(PRODUCTS_FILE, SEED_PRODUCTS);
  const requestedId = String(body.id || '').trim();
  const id = slugifyProductId(requestedId || name);
  if (!id) {
    res.status(400).json({ error: 'Could not create a valid product ID.' });
    return;
  }

  const existingIndex = products.findIndex((p) => p.id === id);
  const existingImage = existingIndex >= 0 ? products[existingIndex].image : '';
  const suppliedImage = sanitizeImageUrl(body.image);

  const product: Product = {
    id,
    name,
    category: normalizeCategory(body.category),
    price: Math.round(rawPrice * 100) / 100,
    ...(priceOptions ? { priceOptions } : {}),
    pack: String(body.pack || 'Per piece').trim().slice(0, 40) || 'Per piece',
    description: String(body.description || '').trim().slice(0, 400),
    image: suppliedImage || existingImage,
    stock: Math.floor(stock),
    updatedAt: new Date().toISOString(),
  };

  if (existingIndex >= 0) {
    products[existingIndex] = product;
  } else {
    products.unshift(product);
  }
  writeJsonAtomic(PRODUCTS_FILE, products);
  res.status(existingIndex >= 0 ? 200 : 201).json({ product });
});

app.patch('/api/products/:id', requireRole('admin'), (req: Request, res: Response) => {
  const products = readJson<Product[]>(PRODUCTS_FILE, SEED_PRODUCTS);
  const idx = products.findIndex((p) => p.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  const current = products[idx];
  const body = (req.body || {}) as Record<string, unknown>;

  const nextName =
    body.name !== undefined ? String(body.name).trim() : current.name;
  const hasPriceOptionsKey = Object.prototype.hasOwnProperty.call(body, 'priceOptions');
  const nextPriceOptions = hasPriceOptionsKey
    ? sanitizePriceOptions(body.priceOptions)
    : current.priceOptions;
  const nextPrice =
    body.price !== undefined
      ? Number(body.price)
      : nextPriceOptions
      ? nextPriceOptions[0]
      : current.price;
  const nextStock =
    body.stock !== undefined ? Number(body.stock) : current.stock;

  if (nextName.length < 2 || nextName.length > 80) {
    res.status(400).json({ error: 'Enter a product name between 2 and 80 characters.' });
    return;
  }
  if (!Number.isFinite(nextPrice) || nextPrice < 0 || nextPrice > 100000) {
    res.status(400).json({ error: 'Enter a valid price in INR.' });
    return;
  }
  if (!Number.isFinite(nextStock) || nextStock < 0 || nextStock > 100000) {
    res.status(400).json({ error: 'Enter a valid stock count.' });
    return;
  }

  const updated: Product = {
    ...current,
    name: nextName,
    category:
      body.category !== undefined ? normalizeCategory(body.category) : current.category,
    price: Math.round(nextPrice * 100) / 100,
    pack:
      body.pack !== undefined
        ? String(body.pack).trim().slice(0, 40) || 'Per piece'
        : current.pack,
    description:
      body.description !== undefined
        ? String(body.description).trim().slice(0, 400)
        : current.description,
    stock: Math.floor(nextStock),
    updatedAt: new Date().toISOString(),
  };

  if (nextPriceOptions) {
    updated.priceOptions = nextPriceOptions;
  } else {
    delete updated.priceOptions;
  }

  products[idx] = updated;
  writeJsonAtomic(PRODUCTS_FILE, products);
  res.json({ product: updated });
});

app.delete('/api/products/:id', requireRole('admin'), (req: Request, res: Response) => {
  const products = readJson<Product[]>(PRODUCTS_FILE, SEED_PRODUCTS);
  const target = products.find((p) => p.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  removeUploadedFileIfLocal(target.image);
  const next = products.filter((p) => p.id !== req.params.id);
  writeJsonAtomic(PRODUCTS_FILE, next);
  res.json({ ok: true });
});

app.post('/api/products/:id/photo', requireRole('admin'), (req: Request, res: Response) => {
  const products = readJson<Product[]>(PRODUCTS_FILE, SEED_PRODUCTS);
  const idx = products.findIndex((p) => p.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const dataUrl = String((req.body || {}).dataUrl || '');
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'Please upload a PNG, JPG, WebP, or GIF image.' });
    return;
  }

  const mimeType = match[1];
  const ext = ALLOWED_MIME_EXT[mimeType];
  const buffer = Buffer.from(match[2], 'base64');

  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    res.status(400).json({ error: 'Image must be smaller than 5 MB.' });
    return;
  }

  const safeId = slugifyProductId(products[idx].id) || 'product';
  const filename = `${safeId}-${Date.now()}.${ext}`;
  const fullPath = path.join(UPLOADS_DIR, filename);

  removeUploadedFileIfLocal(products[idx].image);
  fs.writeFileSync(fullPath, buffer);

  const imageUrl = `/uploads/${filename}`;
  products[idx] = {
    ...products[idx],
    image: imageUrl,
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(PRODUCTS_FILE, products);

  res.json({ product: products[idx] });
});

app.delete('/api/products/:id/photo', requireRole('admin'), (req: Request, res: Response) => {
  const products = readJson<Product[]>(PRODUCTS_FILE, SEED_PRODUCTS);
  const idx = products.findIndex((p) => p.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  removeUploadedFileIfLocal(products[idx].image);
  products[idx] = {
    ...products[idx],
    image: '',
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(PRODUCTS_FILE, products);
  res.json({ product: products[idx] });
});

// ---------- Orders & Live Order Sync ----------

app.get('/api/orders/stream', requireRole('staff', 'admin'), (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(': connected\n\n');
  orderClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      orderClients.delete(res);
    }
  }, 25000);

  res.on('close', () => {
    clearInterval(heartbeat);
    orderClients.delete(res);
  });
});

app.get('/api/orders', requireRole('staff', 'admin'), (_req: Request, res: Response) => {
  const orders = readOrders();
  res.json({ orders, serverTime: new Date().toISOString() });
});

app.get('/api/orders/:id', (req: Request, res: Response) => {
  const needle = String(req.params.id || '').trim().toUpperCase();
  const found = readOrders().find((o) => o.id.toUpperCase() === needle);
  if (!found) {
    res.status(404).json({ error: 'No order found with that order ID.' });
    return;
  }
  res.json({ order: found });
});

app.post('/api/orders', requireAuth, (req: AuthedRequest, res: Response) => {
  const body = (req.body || {}) as Record<string, unknown>;

  // Only Cash on Delivery is accepted
  if (body.paymentMethod === 'online') {
    res.status(400).json({
      error: 'Online payment is currently unavailable. Please use Cash on Delivery.',
    });
    return;
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    res.status(400).json({ error: 'Your shopping bag is empty.' });
    return;
  }

  const catalog = readJson<Product[]>(PRODUCTS_FILE, SEED_PRODUCTS);
  const catalogMap = new Map(catalog.map((p) => [p.id, p]));
  const items: OrderLineItem[] = [];

  for (const rawItem of rawItems) {
    const entry = (rawItem || {}) as Record<string, unknown>;
    const product = catalogMap.get(String(entry.productId || entry.id || ''));
    if (!product) {
      res.status(400).json({ error: 'One or more products in your bag are no longer available.' });
      return;
    }
    const allowedPrices =
      Array.isArray(product.priceOptions) && product.priceOptions.length > 0
        ? product.priceOptions.map(Number)
        : [Number(product.price)];
    const requestedPrice = Number(entry.unitPrice);
    const baseUnitPrice =
      Number.isFinite(requestedPrice) && allowedPrices.includes(requestedPrice)
        ? requestedPrice
        : allowedPrices[0];
    const quantity = clampQuantity(Number(entry.quantity));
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

  const rawDelivery = (body.delivery || {}) as Record<string, unknown>;
  // Lock recipient name & phone to the signed-in account; only delivery address is editable
  const lockedRecipient = req.user?.name?.trim() || String(rawDelivery.recipient || '').trim();
  const lockedPhone = req.user?.phone?.trim() || String(rawDelivery.phone || '').trim();

  const delivery: DeliveryDetails = {
    recipient: lockedRecipient.slice(0, 100),
    phone: lockedPhone.slice(0, 20),
    address: String(rawDelivery.address || '').trim().slice(0, 250),
    city: String(rawDelivery.city || '').trim().slice(0, 80),
    state: String(rawDelivery.state || '').trim().slice(0, 80),
    pin: String(rawDelivery.pin || '').trim().slice(0, 6),
    landmark: String(rawDelivery.landmark || '').trim().slice(0, 120),
    notes: String(rawDelivery.notes || '').trim().slice(0, 250),
  };

  const validation = validateDeliveryDetails(delivery);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0] || 'Check delivery address fields.';
    res.status(400).json({ error: firstError, errors: validation.errors });
    return;
  }

  const { rawSubtotal, subtotal, shipping, total } = calculateTotals(
    items.map((i) => ({
      lineTotal: i.lineTotal,
      rawLineTotal: i.lineTotal,
      savings: 0,
    }))
  );
  const paymentMethod: PaymentMethod = 'cod';
  const timestamp = new Date().toISOString();

  const order: Order = {
    id: generateOrderId(),
    ...(req.user
      ? {
          userId: req.user.id,
          customer: {
            name: req.user.name,
            email: req.user.email,
            phone: req.user.phone || delivery.phone,
          },
        }
      : {}),
    orderMode: detectOrderMode(items),
    items,
    rawSubtotal,
    bulkDiscount: 0,
    subtotal,
    shipping,
    total,
    status: 'New',
    paymentMethod,
    paymentStatus: 'Pending',
    delivery,
    assignedTo: '',
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const orders = readOrders();
  orders.unshift(order);
  writeJsonAtomic(ORDERS_FILE, orders);

  // Sync live to both Admin and Staff panels & notify Admin
  broadcastOrderEvent('order:created', order);
  pushAdminNotification({
    type: 'order_placed',
    orderId: order.id,
    message: `New COD order ${order.id} (₹${order.total}) placed by ${delivery.recipient}${
      req.user?.role === 'admin' ? ' (Admin)' : ''
    }. Visible in Staff & Admin panels.`,
    actorName: req.user?.name || delivery.recipient,
    actorRole: req.user?.role || 'customer',
  });

  res.status(201).json({
    order,
    notice: 'Order placed with Cash on Delivery. Sent to Staff & Admin panels.',
  });
});

function handleOrderUpdate(req: AuthedRequest, res: Response): void {
  const orders = readOrders();
  const idx = orders.findIndex((o) => o.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  const previousStatus = orders[idx].status;
  const previousPayment = orders[idx].paymentStatus;
  const updated = applyOrderPatch(orders[idx], (req.body || {}) as Record<string, unknown>);
  orders[idx] = updated;
  writeJsonAtomic(ORDERS_FILE, orders);

  broadcastOrderEvent('order:updated', updated);

  let adminNotified = false;
  const actorName = req.user?.name || 'Staff';
  const actorRole: UserRole = req.user?.role || 'staff';
  if (previousStatus !== 'Delivered' && updated.status === 'Delivered') {
    pushAdminNotification({
      type: 'order_completed',
      orderId: updated.id,
      message: `Order ${updated.id} for ${updated.delivery.recipient} was marked Delivered / Completed by ${actorName} (${actorRole}).`,
      actorName,
      actorRole,
    });
    adminNotified = true;
  } else if (previousStatus !== updated.status || previousPayment !== updated.paymentStatus) {
    const changes: string[] = [];
    if (previousStatus !== updated.status) {
      changes.push(`status: ${previousStatus} → ${updated.status}`);
    }
    if (previousPayment !== updated.paymentStatus) {
      changes.push(`payment: ${previousPayment} → ${updated.paymentStatus}`);
    }
    pushAdminNotification({
      type: 'order_updated',
      orderId: updated.id,
      message: `Order ${updated.id} (${updated.delivery.recipient}) updated by ${actorName} (${actorRole}) — ${changes.join(', ')}.`,
      actorName,
      actorRole,
    });
    adminNotified = true;
  }

  res.json({ order: updated, adminNotified });
}

app.patch('/api/orders/:id', requireRole('staff', 'admin'), handleOrderUpdate);

// ---------- Staff Routes ----------

app.get('/api/staff/summary', requireRole('staff', 'admin'), (_req: Request, res: Response) => {
  res.json(computeStaffSummary(readOrders()));
});

app.get('/api/staff/orders', requireRole('staff', 'admin'), (_req: Request, res: Response) => {
  res.json({ orders: readOrders() });
});

app.patch('/api/staff/orders/:id', requireRole('staff', 'admin'), handleOrderUpdate);

app.get('/api/staff/inventory', requireRole('staff', 'admin'), (_req: Request, res: Response) => {
  const products = readJson<Product[]>(PRODUCTS_FILE, SEED_PRODUCTS);
  res.json({ products });
});

app.get('/api/staff/customers', requireRole('staff', 'admin'), (_req: Request, res: Response) => {
  const customerUsers = readUsers().filter((u) => u.role === 'customer');
  res.json({ customers: buildUserRows(customerUsers, readOrders()) });
});

// ---------- Admin Routes ----------

app.get('/api/admin/summary', requireRole('admin'), (_req: Request, res: Response) => {
  const orders = readOrders();
  const users = readUsers();
  const products = readJson<Product[]>(PRODUCTS_FILE, SEED_PRODUCTS);
  const reviews = readReviews();
  const stockCheck = getLowStockSummary(products, LOW_STOCK_THRESHOLD);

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
    byStatus[o.status] = (byStatus[o.status] ?? 0) + 1;
    if (o.status !== 'Cancelled') {
      totalOrderValue += o.total;
      if (o.status !== 'Delivered') pendingOrders += 1;
      for (const item of o.items) totalUnitsSold += item.quantity;
    }
    if (o.paymentStatus === 'Paid') paidRevenue += o.total;
  }

  const summary: AdminSummary = {
    totalOrders: orders.length,
    pendingOrders,
    paidRevenue,
    totalOrderValue,
    customers: users.filter((u) => u.role === 'customer').length,
    staff: users.filter((u) => u.role === 'staff').length,
    products: products.length,
    lowStockCount: stockCheck.lowStock.length,
    outOfStockCount: stockCheck.outOfStock.length,
    totalUnitsSold,
    totalReviews: reviews.length,
    byStatus,
    serverTime: new Date().toISOString(),
  };
  res.json(summary);
});

app.get('/api/admin/users', requireRole('admin'), (_req: Request, res: Response) => {
  res.json({ users: buildUserRows(readUsers(), readOrders()) });
});

app.get('/api/admin/staff', requireRole('admin'), (_req: Request, res: Response) => {
  const staff = readUsers()
    .filter((u) => u.role === 'staff')
    .map(toPublicUser);
  res.json({ staff });
});

app.post('/api/admin/staff', requireRole('admin'), (req: Request, res: Response) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const name = String(body.name || '').trim().slice(0, 80);
  const email = String(body.email || '').trim().toLowerCase().slice(0, 120);
  const phone = String(body.phone || '').trim().slice(0, 20);
  const password = String(body.password || '');

  if (name.length < 2) {
    res.status(400).json({ error: 'Enter the staff member full name.' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Initial password must be at least 8 characters long.' });
    return;
  }

  const users = readUsers();
  if (users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const now = new Date().toISOString();
  const member: StoredUser = {
    id: `STF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    name,
    email,
    phone,
    role: 'staff',
    verified: true,
    active: true,
    passwordHash: hashPassword(password),
    createdAt: now,
    updatedAt: now,
  };
  users.unshift(member);
  writeJsonAtomic(USERS_FILE, users);
  res.status(201).json({ staff: toPublicUser(member) });
});

app.patch('/api/admin/staff/:id', requireRole('admin'), (req: Request, res: Response) => {
  const users = readUsers();
  const idx = users.findIndex((u) => u.id === req.params.id && u.role === 'staff');
  if (idx < 0) {
    res.status(404).json({ error: 'Staff member not found.' });
    return;
  }
  const active = Boolean((req.body || {}).active);
  users[idx] = {
    ...users[idx],
    active,
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(USERS_FILE, users);
  if (!active) destroyUserSessions(users[idx].id);
  res.json({ staff: toPublicUser(users[idx]) });
});

app.delete('/api/admin/staff/:id', requireRole('admin'), (req: Request, res: Response) => {
  const users = readUsers();
  const target = users.find((u) => u.id === req.params.id && u.role === 'staff');
  if (!target) {
    res.status(404).json({ error: 'Staff member not found.' });
    return;
  }
  const next = users.filter((u) => u.id !== target.id);
  writeJsonAtomic(USERS_FILE, next);
  destroyUserSessions(target.id);
  res.json({ ok: true });
});

app.delete('/api/admin/orders/:id', requireRole('admin'), (req: Request, res: Response) => {
  const orders = readOrders();
  const exists = orders.some((o) => o.id === req.params.id);
  if (!exists) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  writeJsonAtomic(
    ORDERS_FILE,
    orders.filter((o) => o.id !== req.params.id)
  );
  res.json({ ok: true });
});

app.get('/api/admin/settings', requireRole('admin'), (_req: Request, res: Response) => {
  const settings: AdminSettings = {
    company: BRAND_INFO.name,
    founded: BRAND_INFO.founded,
    founder: BRAND_INFO.founder,
    email: BRAND_INFO.email,
    flatShippingFee: FLAT_SHIPPING_FEE,
    freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
    lowStockThreshold: LOW_STOCK_THRESHOLD,
    wholesaleTiers: WHOLESALE_TIERS,
    secretsStatus: {
      adminEnvConfigured: Boolean(getEnvCreds('ADMIN_EMAIL', 'ADMIN_PASSWORD')),
      staffEnvConfigured: Boolean(getEnvCreds('STAFF_EMAIL', 'STAFF_PASSWORD')),
      smtpConfigured: isSmtpConfigured(),
    },
  };
  res.json(settings);
});

// ---------- Admin Real-Time Notifications ----------

app.get('/api/admin/notifications/stream', requireRole('admin'), (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(': connected\n\n');
  adminNotificationClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      adminNotificationClients.delete(res);
    }
  }, 25000);

  res.on('close', () => {
    clearInterval(heartbeat);
    adminNotificationClients.delete(res);
  });
});

app.get('/api/admin/notifications', requireRole('admin'), (_req: Request, res: Response) => {
  const notifications = readNotifications();
  const unreadCount = notifications.filter((n) => !n.read).length;
  res.json({ notifications, unreadCount });
});

app.post('/api/admin/notifications/read', requireRole('admin'), (_req: Request, res: Response) => {
  const next = readNotifications().map((n) => ({ ...n, read: true }));
  writeJsonAtomic(NOTIFICATIONS_FILE, next);
  res.json({ ok: true, unreadCount: 0 });
});

// ---------- Admin Sales CSV Export ----------

app.get('/api/admin/export/sales.csv', requireRole('admin'), (req: Request, res: Response) => {
  const statusFilter = String(req.query.status || '').trim();
  let orders = readOrders();
  if (statusFilter && statusFilter !== 'all') {
    orders = orders.filter((o) => o.status === statusFilter);
  }

  const headers = [
    'Order ID',
    'Date',
    'Order Mode',
    'Status',
    'Payment Method',
    'Payment Status',
    'Recipient',
    'Customer Email',
    'Phone',
    'Address',
    'City',
    'State',
    'PIN',
    'Items',
    'Retail Subtotal (INR)',
    'Bulk Discount (INR)',
    'Subtotal (INR)',
    'Shipping (INR)',
    'Total (INR)',
    'Assigned To',
  ];

  const rows = orders.map((o) => {
    const itemsSummary = o.items.map((i) => `${i.name} x${i.quantity}`).join(' | ');
    return [
      o.id,
      new Date(o.createdAt).toLocaleString('en-IN'),
      o.orderMode || detectOrderMode(o.items),
      o.status,
      o.paymentMethod.toUpperCase(),
      o.paymentStatus,
      o.delivery.recipient,
      o.customer?.email || '',
      o.delivery.phone,
      o.delivery.address,
      o.delivery.city,
      o.delivery.state,
      o.delivery.pin,
      itemsSummary,
      o.rawSubtotal ?? o.subtotal,
      o.bulkDiscount ?? 0,
      o.subtotal,
      o.shipping,
      o.total,
      o.assignedTo || '',
    ]
      .map(csvEscape)
      .join(',');
  });

  const csvBody = '\uFEFF' + [headers.map(csvEscape).join(','), ...rows].join('\r\n');
  const dateStamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="bandanas-sales-${dateStamp}.csv"`);
  res.send(csvBody);
});

// ---------- Real-Time Customer Reviews ----------

app.get('/api/reviews/stream', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(': connected\n\n');
  reviewClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      reviewClients.delete(res);
    }
  }, 25000);

  _req.on('close', () => {
    clearInterval(heartbeat);
    reviewClients.delete(res);
  });
});

app.get('/api/reviews', (req: Request, res: Response) => {
  const productId = String(req.query.productId || '').trim();
  const list = readReviews();
  const filtered = productId ? list.filter((r) => r.productId === productId) : list;
  res.json({ reviews: filtered });
});

app.post('/api/reviews', requireAuth, (req: AuthedRequest, res: Response) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const productId = String(body.productId || '').trim();
  const rating = Math.round(Number(body.rating));
  const comment = String(body.comment || '').trim().slice(0, 500);

  const products = readJson<Product[]>(PRODUCTS_FILE, SEED_PRODUCTS);
  const product = products.find((p) => p.id === productId);
  if (!product) {
    res.status(404).json({ error: 'Selected product not found.' });
    return;
  }
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    res.status(400).json({ error: 'Select a rating between 1 and 5 stars.' });
    return;
  }
  if (comment.length < 4) {
    res.status(400).json({ error: 'Write a short review (at least 4 characters).' });
    return;
  }

  const verifiedBuyer = readOrders().some(
    (o) =>
      o.userId === req.user!.id &&
      o.status !== 'Cancelled' &&
      o.items.some((i) => i.productId === productId || i.productId.startsWith(`${productId}::`))
  );

  const review: Review = {
    id: `REV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    productId: product.id,
    productName: product.name,
    userId: req.user!.id,
    userName: req.user!.name,
    rating,
    comment,
    verifiedBuyer,
    createdAt: new Date().toISOString(),
  };

  const reviews = readReviews();
  reviews.unshift(review);
  writeJsonAtomic(REVIEWS_FILE, reviews);
  broadcastReviewEvent('review:created', { review });
  res.status(201).json({ review });
});

app.delete('/api/reviews/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const reviews = readReviews();
  const target = reviews.find((r) => r.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Review not found.' });
    return;
  }
  if (target.userId !== req.user!.id && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'You can only delete your own review.' });
    return;
  }
  const next = reviews.filter((r) => r.id !== target.id);
  writeJsonAtomic(REVIEWS_FILE, next);
  broadcastReviewEvent('review:deleted', { id: target.id });
  res.json({ ok: true });
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'Server error. Please try again.' });
});

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bandana's® Agarbatti running on http://localhost:${PORT}`);
  });
}

startServer();
