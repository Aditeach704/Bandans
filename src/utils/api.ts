import type {
  AdminSettings,
  AdminSummary,
  AdminUserRow,
  AuthBootstrapStatus,
  DeliveryDetails,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
  ProductCategory,
  StaffSummary,
  UserAddress,
  UserProfile,
  UserRole,
} from '../types';

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'BandanaApp',
      ...(options?.headers || {}),
    },
  });
  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.toLowerCase().includes('application/json');
  const payload = (isJson ? await res.json().catch(() => ({})) : {}) as { error?: string } & T;
  if (!res.ok) {
    if (res.status === 405 && !isJson) {
      throw new Error(
        'This host only serves static files and cannot run /api/* routes (HTTP 405). Deploy with the Node server (server.ts) on a Node.js host (or publish directly from AI Studio) so login and orders work.'
      );
    }
    throw new Error(payload.error || `Request failed (${res.status}).`);
  }
  if (!isJson) {
    throw new Error(
      'Backend API server is not running at this URL. Deploy with Node (server.ts) to enable live data and login.'
    );
  }
  return payload;
}

/**
 * Probes an SSE endpoint's Content-Type before opening EventSource so static
 * SPA fallbacks returning text/html do not trigger browser MIME-type console errors.
 */
export function openSafeEventSource(
  url: string,
  listeners: Record<string, (event: MessageEvent) => void>
): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }
  let cancelled = false;
  let source: EventSource | null = null;
  const probe = new AbortController();

  fetch(url, {
    credentials: 'include',
    headers: { Accept: 'text/event-stream' },
    signal: probe.signal,
  })
    .then((res) => {
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      probe.abort();
      if (cancelled || !res.ok || !contentType.includes('text/event-stream')) {
        return;
      }
      source = new EventSource(url);
      for (const [eventName, handler] of Object.entries(listeners)) {
        source.addEventListener(eventName, handler as EventListener);
      }
    })
    .catch(() => {
      // Ignore abort or offline backend errors.
    });

  return () => {
    cancelled = true;
    probe.abort();
    if (source) {
      source.close();
      source = null;
    }
  };
}

// ---------- Products ----------

export async function fetchProducts(): Promise<Product[]> {
  const data = await requestJson<{ products?: Product[] }>('/api/products');
  return Array.isArray(data.products) ? data.products : [];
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
  if (input.id) {
    const data = await requestJson<{ product: Product }>(
      `/api/products/${encodeURIComponent(input.id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    );
    return data.product;
  }
  const data = await requestJson<{ product: Product }>('/api/products', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.product;
}

export async function deleteProduct(id: string): Promise<void> {
  await requestJson<{ ok: boolean }>(`/api/products/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function uploadProductPhoto(id: string, file: File): Promise<Product> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a PNG, JPG, WebP, or GIF image file.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image must be smaller than 5 MB.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  const data = await requestJson<{ product: Product }>(
    `/api/products/${encodeURIComponent(id)}/photo`,
    {
      method: 'POST',
      body: JSON.stringify({ dataUrl, filename: file.name }),
    }
  );
  return data.product;
}

export async function removeProductPhoto(id: string): Promise<Product> {
  const data = await requestJson<{ product: Product }>(
    `/api/products/${encodeURIComponent(id)}/photo`,
    { method: 'DELETE' }
  );
  return data.product;
}

// ---------- Public Orders ----------

export async function lookupOrder(orderId: string): Promise<Order> {
  const data = await requestJson<{ order: Order }>(
    `/api/orders/${encodeURIComponent(orderId.trim())}`
  );
  return data.order;
}

export async function placeOrder(input: {
  items: { productId: string; unitPrice?: number; quantity: number }[];
  delivery: DeliveryDetails;
  paymentMethod: PaymentMethod;
}): Promise<{ order: Order; notice: string }> {
  return requestJson<{ order: Order; notice: string }>('/api/orders', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

// ---------- Auth ----------

export async function fetchAuthStatus(): Promise<AuthBootstrapStatus> {
  return requestJson<AuthBootstrapStatus>('/api/auth/status');
}

export async function fetchMe(): Promise<UserProfile | null> {
  try {
    const data = await requestJson<{ user: UserProfile | null }>('/api/auth/me');
    return data.user || null;
  } catch {
    return null;
  }
}

export async function loginWithRole(input: {
  email: string;
  password: string;
  role: UserRole;
}): Promise<{ user: UserProfile }> {
  return requestJson<{ user: UserProfile }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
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
  return requestJson('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function setupAdminAccount(input: {
  name: string;
  email: string;
  phone: string;
  password: string;
}): Promise<{ user: UserProfile }> {
  return requestJson<{ user: UserProfile }>('/api/auth/setup-admin', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function verifyAccountCode(code: string): Promise<{
  user: UserProfile;
  notice: string;
}> {
  return requestJson('/api/auth/verify', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function resendVerificationCode(): Promise<{
  verificationPreviewCode?: string;
  notice: string;
}> {
  return requestJson('/api/auth/resend-verification', {
    method: 'POST',
  });
}

export async function logoutSession(): Promise<void> {
  await requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}

// ---------- Account / Profile ----------

export async function fetchMyOrders(): Promise<Order[]> {
  const data = await requestJson<{ orders?: Order[] }>('/api/account/orders');
  return Array.isArray(data.orders) ? data.orders : [];
}

export async function updateMyProfile(input: {
  name: string;
  phone: string;
  defaultAddress?: UserAddress;
}): Promise<UserProfile> {
  const data = await requestJson<{ user: UserProfile }>('/api/account/profile', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return data.user;
}

export async function changeMyPassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ notice: string }> {
  return requestJson<{ notice: string }>('/api/account/password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

// ---------- Staff Operations ----------

export async function fetchStaffSummary(): Promise<StaffSummary> {
  return requestJson<StaffSummary>('/api/staff/summary');
}

export async function fetchStaffOrders(): Promise<Order[]> {
  const data = await requestJson<{ orders?: Order[] }>('/api/staff/orders');
  return Array.isArray(data.orders) ? data.orders : [];
}

export async function fetchStaffInventory(): Promise<Product[]> {
  const data = await requestJson<{ products?: Product[] }>('/api/staff/inventory');
  return Array.isArray(data.products) ? data.products : [];
}

export async function fetchStaffCustomers(): Promise<AdminUserRow[]> {
  const data = await requestJson<{ customers?: AdminUserRow[] }>('/api/staff/customers');
  return Array.isArray(data.customers) ? data.customers : [];
}

export async function updateStaffOrder(
  orderId: string,
  patch: {
    status?: OrderStatus;
    paymentStatus?: PaymentStatus;
    assignedTo?: string;
  }
): Promise<Order> {
  const data = await requestJson<{ order: Order }>(
    `/api/staff/orders/${encodeURIComponent(orderId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
  return data.order;
}

// ---------- Admin Control ----------

export async function fetchAdminSummary(): Promise<AdminSummary> {
  return requestJson<AdminSummary>('/api/admin/summary');
}

export async function fetchAdminUsers(): Promise<AdminUserRow[]> {
  const data = await requestJson<{ users?: AdminUserRow[] }>('/api/admin/users');
  return Array.isArray(data.users) ? data.users : [];
}

export async function fetchAdminStaff(): Promise<UserProfile[]> {
  const data = await requestJson<{ staff?: UserProfile[] }>('/api/admin/staff');
  return Array.isArray(data.staff) ? data.staff : [];
}

export async function fetchAdminSettings(): Promise<AdminSettings> {
  return requestJson<AdminSettings>('/api/admin/settings');
}

export async function createStaffMember(input: {
  name: string;
  email: string;
  phone: string;
  password: string;
}): Promise<UserProfile> {
  const data = await requestJson<{ staff: UserProfile }>('/api/admin/staff', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.staff;
}

export async function setStaffActive(id: string, active: boolean): Promise<UserProfile> {
  const data = await requestJson<{ staff: UserProfile }>(
    `/api/admin/staff/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    }
  );
  return data.staff;
}

export async function deleteStaffMember(id: string): Promise<void> {
  await requestJson<{ ok: boolean }>(`/api/admin/staff/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function deleteAdminOrder(orderId: string): Promise<void> {
  await requestJson<{ ok: boolean }>(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
    method: 'DELETE',
  });
}

// ---------- Reviews (Real-Time) ----------

export async function fetchReviews(productId?: string): Promise<import('../types').Review[]> {
  const qs = productId ? `?productId=${encodeURIComponent(productId)}` : '';
  const data = await requestJson<{ reviews?: import('../types').Review[] }>(`/api/reviews${qs}`);
  return Array.isArray(data.reviews) ? data.reviews : [];
}

export async function submitReview(input: {
  productId: string;
  rating: number;
  comment: string;
}): Promise<import('../types').Review> {
  const data = await requestJson<{ review: import('../types').Review }>('/api/reviews', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.review;
}

export async function deleteReview(reviewId: string): Promise<void> {
  await requestJson<{ ok: boolean }>(`/api/reviews/${encodeURIComponent(reviewId)}`, {
    method: 'DELETE',
  });
}

export function getSalesExportUrl(statusFilter?: string): string {
  const qs =
    statusFilter && statusFilter !== 'all' ? `?status=${encodeURIComponent(statusFilter)}` : '';
  return `/api/admin/export/sales.csv${qs}`;
}

// ---------- Admin Notifications ----------

export async function fetchAdminNotifications(): Promise<{
  notifications: import('../types').AdminNotification[];
  unreadCount: number;
}> {
  const data = await requestJson<{
    notifications?: import('../types').AdminNotification[];
    unreadCount?: number;
  }>('/api/admin/notifications');
  return {
    notifications: Array.isArray(data.notifications) ? data.notifications : [],
    unreadCount: typeof data.unreadCount === 'number' ? data.unreadCount : 0,
  };
}

export async function markAdminNotificationsRead(): Promise<void> {
  await requestJson<{ ok: boolean }>('/api/admin/notifications/read', {
    method: 'POST',
  });
}

