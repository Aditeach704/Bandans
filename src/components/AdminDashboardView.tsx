import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  ImagePlus,
  LogOut,
  Pencil,
  Plus,
  Printer,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AdminInvite,
  AdminNotification,
  AdminSettings,
  AdminSummary,
  AdminUserRow,
  Coupon,
  ManagerReport,
  Order,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductCategory,
  StaffDepartment,
  StaffMemberProfile,
  StockAlert,
  UserProfile,
} from '../types';
import { ORDER_STATUS_OPTIONS, PAYMENT_STATUS_OPTIONS } from '../data/seedCatalog';
import {
  BOOTSTRAPPED_ADMIN_EMAILS,
  createAdminInvite,
  createStaffMember,
  deleteAdminInvite,
  deleteAdminOrder,
  deleteCoupon,
  deleteManagerReport,
  deleteProduct,
  deleteStaffMember,
  deleteStockAlert,
  downloadSalesCsv,
  fetchAdminInvites,
  fetchAdminNotifications,
  fetchAdminSettings,
  fetchAdminStaff,
  fetchAdminSummary,
  fetchAdminUsers,
  fetchCoupons,
  fetchManagerReports,
  fetchStaffOrders,
  fetchStockAlerts,
  markAdminNotificationsRead,
  markManagerReportReviewed,
  openSafeEventSource,
  removeProductPhoto,
  saveCoupon,
  saveProduct,
  setAdminInviteActive,
  setStaffActive,
  syncSeedCouponsToFirestore,
  syncSeedProductsToFirestore,
  updateStaffOrder,
  uploadProductPhoto,
} from '../utils/api';
import { formatDurationMinutes } from '../utils/operationsLogic';
import {
  buildGoogleMapsUrl,
  formatINR,
  formatProductPriceDisplay,
  getCategoryLabel,
  getLowStockSummary,
  LOW_STOCK_THRESHOLD,
} from '../utils/storeLogic';
import { ProductArtwork } from './ProductArtwork';
import { ProfileSecuritySection } from './ProfileSecuritySection';
import { SalesInsightsSection } from './SalesInsightsSection';

interface AdminDashboardViewProps {
  user: UserProfile;
  products: Product[];
  coupons: Coupon[];
  onCouponsChange: (next: Coupon[]) => void;
  onProductsChange: (next: Product[]) => void;
  onOpenInvoice?: (order: Order) => void;
  onUserUpdated: (user: UserProfile) => void;
  onNavigateStore?: () => void;
  onLogout: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type AdminTab =
  | 'overview'
  | 'reports'
  | 'notifications'
  | 'products'
  | 'orders'
  | 'coupons'
  | 'stock_alerts'
  | 'staff'
  | 'users'
  | 'settings'
  | 'profile';

interface ProductFormState {
  id: string;
  name: string;
  category: ProductCategory;
  price: string;
  priceOptionsText: string;
  pack: string;
  stock: string;
  description: string;
  bundleItems: string;
}

const BLANK_PRODUCT_FORM: ProductFormState = {
  id: '',
  name: '',
  category: 'agarbatti',
  price: '',
  priceOptionsText: '',
  pack: 'Per piece',
  stock: '100',
  description: '',
  bundleItems: '',
};

export function AdminDashboardView({
  user,
  products,
  coupons,
  onCouponsChange,
  onProductsChange,
  onOpenInvoice,
  onUserUpdated,
  onNavigateStore,
  onLogout,
  onNotify,
}: AdminDashboardViewProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [staffList, setStaffList] = useState<StaffMemberProfile[]>([]);
  const [adminInvites, setAdminInvites] = useState<AdminInvite[]>([]);
  const [managerReports, setManagerReports] = useState<ManagerReport[]>([]);
  const [stockAlertRows, setStockAlertRows] = useState<StockAlert[]>([]);
  const [settings, setSettings] = useState<AdminSettings | null>(null);

  // Coupon form state
  const [couponForm, setCouponForm] = useState({
    code: '',
    title: '',
    discountType: 'percent' as 'percent' | 'flat',
    value: '10',
    minOrder: '50',
    active: true,
  });
  const [savingCoupon, setSavingCoupon] = useState(false);
  const [syncingCoupons, setSyncingCoupons] = useState(false);

  // Product photo & CRUD state
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [showProdForm, setShowProdForm] = useState(false);
  const [prodForm, setProdForm] = useState<ProductFormState>(BLANK_PRODUCT_FORM);
  const [savingProd, setSavingProd] = useState(false);
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  // Product sync state
  const [syncingSeeds, setSyncingSeeds] = useState(false);

  // Staff creation form (Google email invite — no password needed)
  const [newStaff, setNewStaff] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    department: 'delivery' as StaffDepartment,
  });
  const [creatingStaff, setCreatingStaff] = useState(false);

  // Admin invite creation form
  const [newAdmin, setNewAdmin] = useState({
    name: '',
    email: '',
    phone: '',
  });
  const [creatingAdmin, setCreatingAdmin] = useState(false);

  // Order drafts
  const [orderDrafts, setOrderDrafts] = useState<
    Record<string, { status: OrderStatus; paymentStatus: PaymentStatus; assignedTo: string }>
  >({});

  const refreshDashboard = async () => {
    try {
      const [
        sumData,
        ordData,
        usrData,
        stfData,
        admData,
        repData,
        setData,
        notifData,
        couponData,
        alertData,
      ] = await Promise.all([
        fetchAdminSummary(),
        fetchStaffOrders(),
        fetchAdminUsers(),
        fetchAdminStaff(),
        fetchAdminInvites().catch(() => [] as AdminInvite[]),
        fetchManagerReports().catch(() => [] as ManagerReport[]),
        fetchAdminSettings(),
        fetchAdminNotifications().catch(() => ({ notifications: [] as AdminNotification[], unreadCount: 0 })),
        fetchCoupons().catch(() => [] as Coupon[]),
        fetchStockAlerts().catch(() => [] as StockAlert[]),
      ]);
      setSummary(sumData);
      setOrders(ordData);
      setUsers(usrData);
      setStaffList(stfData);
      setAdminInvites(admData);
      setManagerReports(repData);
      setSettings(setData);
      setNotifications(notifData.notifications);
      setUnreadCount(notifData.unreadCount);
      onCouponsChange(couponData);
      setStockAlertRows(alertData);
      const nextDrafts: Record<
        string,
        { status: OrderStatus; paymentStatus: PaymentStatus; assignedTo: string }
      > = {};
      for (const o of ordData) {
        nextDrafts[o.id] = {
          status: o.status,
          paymentStatus: o.paymentStatus,
          assignedTo: o.assignedTo,
        };
      }
      setOrderDrafts(nextDrafts);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load admin data.', true);
    }
  };

  useEffect(() => {
    refreshDashboard();

    // Live SSE subscription for Admin notifications & order sync
    const closeNotifs = openSafeEventSource('/api/admin/notifications/stream', {
      'notification:created': (event) => {
        try {
          const payload = JSON.parse(event.data) as { notification?: AdminNotification };
          const note = payload.notification;
          if (!note) return;
          setNotifications((prev) => (prev.some((n) => n.id === note.id) ? prev : [note, ...prev]));
          setUnreadCount((c) => c + 1);
          onNotify(note.message);
        } catch {
          // Ignore malformed event.
        }
      },
    });

    const refreshLiveSummary = () => {
      fetchAdminSummary()
        .then((nextSummary) => setSummary(nextSummary))
        .catch(() => {
          // Non-fatal background summary refresh.
        });
    };

    const closeOrders = openSafeEventSource('/api/orders/stream', {
      'order:created': (event) => {
        try {
          const payload = JSON.parse(event.data) as { order?: Order };
          const incoming = payload.order;
          if (!incoming) return;
          setOrders((prev) => (prev.some((o) => o.id === incoming.id) ? prev : [incoming, ...prev]));
          setOrderDrafts((prev) => ({
            ...prev,
            [incoming.id]: {
              status: incoming.status,
              paymentStatus: incoming.paymentStatus,
              assignedTo: incoming.assignedTo,
            },
          }));
          refreshLiveSummary();
        } catch {
          // Ignore malformed event.
        }
      },
      'order:updated': (event) => {
        try {
          const payload = JSON.parse(event.data) as { order?: Order };
          const incoming = payload.order;
          if (!incoming) return;
          setOrders((prev) => prev.map((o) => (o.id === incoming.id ? incoming : o)));
          setOrderDrafts((prev) => ({
            ...prev,
            [incoming.id]: {
              status: incoming.status,
              paymentStatus: incoming.paymentStatus,
              assignedTo: incoming.assignedTo,
            },
          }));
          refreshLiveSummary();
        } catch {
          // Ignore malformed event.
        }
      },
    });

    const closeReports = openSafeEventSource('/api/admin/reports/stream', {
      'report:created': (event) => {
        try {
          const payload = JSON.parse(event.data) as { report?: ManagerReport };
          const incoming = payload.report;
          if (!incoming) return;
          setManagerReports((prev) =>
            prev.some((r) => r.id === incoming.id) ? prev : [incoming, ...prev]
          );
          onNotify(`New Manager report received: ${incoming.periodLabel}`);
        } catch {
          // Ignore malformed event.
        }
      },
      'report:updated': (event) => {
        try {
          const payload = JSON.parse(event.data) as { report?: ManagerReport };
          const incoming = payload.report;
          if (!incoming) return;
          setManagerReports((prev) =>
            prev.map((r) => (r.id === incoming.id ? incoming : r))
          );
        } catch {
          // Ignore malformed event.
        }
      },
    });

    return () => {
      closeNotifs();
      closeOrders();
      closeReports();
    };
  }, []);

  const handleMarkAllRead = async () => {
    try {
      await markAdminNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
      onNotify('All notifications marked as read.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update notifications.', true);
    }
  };

  const handleMarkDelivered = async (orderId: string) => {
    try {
      const updated = await updateStaffOrder(orderId, {
        status: 'Delivered',
        paymentStatus: 'Paid',
      });
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setOrderDrafts((prev) => ({
        ...prev,
        [updated.id]: {
          status: updated.status,
          paymentStatus: updated.paymentStatus,
          assignedTo: updated.assignedTo,
        },
      }));
      onNotify(`Order ${updated.id} marked Delivered / Complete. Admin notified.`);
      refreshDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not mark order delivered.', true);
    }
  };

  const handlePhotoUpload = async (product: Product, file: File) => {
    setUploadingId(product.id);
    try {
      const updated = await uploadProductPhoto(product.id, file);
      onProductsChange(products.map((p) => (p.id === updated.id ? updated : p)));
      onNotify(`Photo uploaded for ${product.name}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Photo upload failed.', true);
    } finally {
      setUploadingId(null);
      if (fileInputs.current[product.id]) fileInputs.current[product.id]!.value = '';
    }
  };

  const handleRemovePhoto = async (product: Product) => {
    setUploadingId(product.id);
    try {
      const updated = await removeProductPhoto(product.id);
      onProductsChange(products.map((p) => (p.id === updated.id ? updated : p)));
      onNotify(`Photo removed for ${product.name}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not remove photo.', true);
    } finally {
      setUploadingId(null);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedOptions = prodForm.priceOptionsText
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 0)
      .sort((a, b) => a - b);
    const price = parsedOptions.length > 0 ? parsedOptions[0] : Number(prodForm.price);
    const stock = Number(prodForm.stock);

    if (prodForm.name.trim().length < 2 || !Number.isFinite(price) || price < 0) {
      onNotify('Enter a valid product name and price.', true);
      return;
    }

    setSavingProd(true);
    try {
      const saved = await saveProduct({
        id: prodForm.id || undefined,
        name: prodForm.name.trim(),
        category: prodForm.category,
        price,
        priceOptions: parsedOptions.length > 1 ? parsedOptions : undefined,
        pack: prodForm.pack.trim() || 'Per piece',
        stock: Number.isFinite(stock) && stock >= 0 ? stock : 0,
        description: prodForm.description.trim(),
        isCombo: prodForm.category === 'combo' || Boolean(prodForm.bundleItems.trim()),
        bundleItems: prodForm.bundleItems.trim() || undefined,
      });
      const exists = products.some((p) => p.id === saved.id);
      onProductsChange(
        exists ? products.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...products]
      );
      setShowProdForm(false);
      setProdForm(BLANK_PRODUCT_FORM);
      onNotify(exists ? `Updated ${saved.name}.` : `Added ${saved.name}.`);
      refreshDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save product.', true);
    } finally {
      setSavingProd(false);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    try {
      await deleteProduct(product.id);
      onProductsChange(products.filter((p) => p.id !== product.id));
      onNotify(`Deleted ${product.name}.`);
      refreshDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete product.', true);
    }
  };

  const handleSyncStarterProducts = async () => {
    setSyncingSeeds(true);
    try {
      const synced = await syncSeedProductsToFirestore();
      onProductsChange(synced);
      onNotify(`Synced ${synced.length} products (incl. Puja Combo Packs) to Firebase.`);
      refreshDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not sync starter products.', true);
    } finally {
      setSyncingSeeds(false);
    }
  };

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCoupon(true);
    try {
      const saved = await saveCoupon({
        code: couponForm.code,
        title: couponForm.title,
        discountType: couponForm.discountType,
        value: Number(couponForm.value) || 10,
        minOrder: Number(couponForm.minOrder) || 0,
        active: couponForm.active,
      });
      onCouponsChange([saved, ...coupons.filter((c) => c.code !== saved.code)]);
      setCouponForm({ code: '', title: '', discountType: 'percent', value: '10', minOrder: '50', active: true });
      onNotify(`Coupon ${saved.code} saved.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save coupon.', true);
    } finally {
      setSavingCoupon(false);
    }
  };

  const handleToggleCoupon = async (c: Coupon) => {
    try {
      const saved = await saveCoupon({ ...c, active: !c.active });
      onCouponsChange(coupons.map((row) => (row.code === saved.code ? saved : row)));
      onNotify(`Coupon ${saved.code} is now ${saved.active ? 'active' : 'paused'}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update coupon.', true);
    }
  };

  const handleDeleteCoupon = async (code: string) => {
    try {
      await deleteCoupon(code);
      onCouponsChange(coupons.filter((c) => c.code !== code));
      onNotify(`Deleted coupon ${code}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete coupon.', true);
    }
  };

  const handleSyncStarterCoupons = async () => {
    setSyncingCoupons(true);
    try {
      const synced = await syncSeedCouponsToFirestore();
      onCouponsChange(synced);
      onNotify(`Synced ${synced.length} starter coupons (PUJA10, FESTIVAL20).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not sync coupons.', true);
    } finally {
      setSyncingCoupons(false);
    }
  };

  const handleDeleteStockAlert = async (alertId: string) => {
    try {
      await deleteStockAlert(alertId);
      setStockAlertRows((prev) => prev.filter((a) => a.id !== alertId));
      onNotify('Stock alert dismissed.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not dismiss alert.', true);
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingStaff(true);
    try {
      const staff = await createStaffMember({
        name: newStaff.name,
        email: newStaff.email,
        phone: newStaff.phone,
        password: '',
        department: newStaff.department,
      });
      setStaffList((prev) => [staff, ...prev.filter((s) => s.id !== staff.id)]);
      setNewStaff({ name: '', email: '', phone: '', password: '', department: 'delivery' });
      onNotify(`Staff access added for ${staff.email}. They can now sign in with Google.`);
      refreshDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add staff account.', true);
    } finally {
      setCreatingStaff(false);
    }
  };

  const handleToggleStaff = async (member: StaffMemberProfile) => {
    try {
      const updated = await setStaffActive(member.id, !member.active);
      setStaffList((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      onNotify(`${updated.name} is now ${updated.active ? 'active' : 'disabled'}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update staff status.', true);
    }
  };

  const handleDeleteStaff = async (member: StaffMemberProfile) => {
    try {
      await deleteStaffMember(member.id);
      setStaffList((prev) => prev.filter((s) => s.id !== member.id));
      onNotify(`Removed staff account ${member.name}.`);
      refreshDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not remove staff.', true);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingAdmin(true);
    try {
      const invite = await createAdminInvite({
        name: newAdmin.name,
        email: newAdmin.email,
        phone: newAdmin.phone,
      });
      setAdminInvites((prev) => [invite, ...prev.filter((a) => a.id !== invite.id)]);
      setNewAdmin({ name: '', email: '', phone: '' });
      onNotify(`Admin access added for ${invite.email}. They can now sign in at /admin-login.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add admin email.', true);
    } finally {
      setCreatingAdmin(false);
    }
  };

  const handleToggleAdmin = async (invite: AdminInvite) => {
    try {
      const updated = await setAdminInviteActive(invite.id, !invite.active);
      setAdminInvites((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      onNotify(`${updated.email} is now ${updated.active ? 'active' : 'disabled'}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update admin access.', true);
    }
  };

  const handleDeleteAdmin = async (invite: AdminInvite) => {
    try {
      await deleteAdminInvite(invite.id);
      setAdminInvites((prev) => prev.filter((a) => a.id !== invite.id));
      onNotify(`Removed admin access for ${invite.email}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not remove admin email.', true);
    }
  };

  const handleReviewReport = async (reportId: string) => {
    try {
      const updated = await markManagerReportReviewed(reportId);
      setManagerReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      onNotify(`Report ${reportId} marked Reviewed.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not mark report reviewed.', true);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    try {
      await deleteManagerReport(reportId);
      setManagerReports((prev) => prev.filter((r) => r.id !== reportId));
      onNotify(`Deleted report ${reportId}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete report.', true);
    }
  };

  const handleSaveOrder = async (orderId: string) => {
    const draft = orderDrafts[orderId];
    if (!draft) return;
    try {
      const updated = await updateStaffOrder(orderId, draft);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      onNotify(`Order ${updated.id} updated.`);
      refreshDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update order.', true);
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    try {
      await deleteAdminOrder(orderId);
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
      onNotify(`Removed order ${orderId}.`);
      refreshDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete order.', true);
    }
  };

  const handleQuickRestock = async (product: Product, delta = 50) => {
    setUploadingId(product.id);
    try {
      const updated = await saveProduct({
        id: product.id,
        name: product.name,
        category: product.category,
        price: product.price,
        priceOptions: product.priceOptions,
        pack: product.pack,
        stock: Math.max(0, product.stock) + delta,
        description: product.description,
      });
      onProductsChange(products.map((p) => (p.id === updated.id ? updated : p)));
      onNotify(`Restocked ${updated.name} (+${delta} pcs → ${updated.stock} in stock).`);
      refreshDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not restock product.', true);
    } finally {
      setUploadingId(null);
    }
  };

  const photosUploaded = products.filter((p) => Boolean(p.image)).length;
  const stockAlerts = getLowStockSummary(
    products,
    settings?.lowStockThreshold ?? LOW_STOCK_THRESHOLD
  );
  const lowStockTotal = stockAlerts.outOfStock.length + stockAlerts.lowStock.length;

  return (
    <div className="mx-auto max-w-7xl px-6 py-10 md:py-14 space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-5 border-b border-[#d9b875]/18 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <div className="text-xs tracking-[0.08em] text-[#d9b875]">
            Bandana's® Admin Control Panel · {user.name}
          </div>
          <h1 className="font-display text-4xl font-medium text-[#fff7ec]">
            Store Administration
          </h1>
          <p className="text-sm text-[#c4b2b5]">
            Manage products, photos, low-stock restocks, staff accounts, orders, and sales exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          {onNavigateStore && (
            <button
              type="button"
              onClick={onNavigateStore}
              className="outline-button inline-flex items-center gap-1.5 rounded-sm px-4 py-2 text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Storefront / Buy</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => downloadSalesCsv()}
            className="gold-button inline-flex items-center gap-1.5 rounded-sm px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export Sales CSV</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="outline-button inline-flex items-center gap-1.5 rounded-sm px-4 py-2 text-xs font-medium cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#d9b875]/14 pb-4">
        {[
          { id: 'overview' as AdminTab, label: 'Overview' },
          {
            id: 'reports' as AdminTab,
            label:
              managerReports.filter((r) => r.status === 'Submitted').length > 0
                ? `Manager Reports (${managerReports.filter((r) => r.status === 'Submitted').length} new)`
                : `Manager Reports (${managerReports.length})`,
          },
          {
            id: 'notifications' as AdminTab,
            label: unreadCount > 0 ? `Notifications (${unreadCount} new)` : `Notifications (${notifications.length})`,
          },
          { id: 'products' as AdminTab, label: `Products & Photos (${photosUploaded}/${products.length})` },
          { id: 'orders' as AdminTab, label: `Orders (${orders.length})` },
          { id: 'coupons' as AdminTab, label: `Coupons (${coupons.length})` },
          { id: 'stock_alerts' as AdminTab, label: `Stock Alerts (${stockAlertRows.length})` },
          {
            id: 'staff' as AdminTab,
            label: `Team & Admin Access (${BOOTSTRAPPED_ADMIN_EMAILS.length + adminInvites.length + staffList.length})`,
          },
          { id: 'users' as AdminTab, label: `Users (${users.length})` },
          { id: 'settings' as AdminTab, label: 'Settings & Secrets' },
          { id: 'profile' as AdminTab, label: 'My Profile' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-sm cursor-pointer transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'bg-[#d9b875] text-[#1a0710]'
                : 'border border-[#d9b875]/20 text-[#dfd0cc] hover:border-[#d9b875]/50 hover:text-[#fff7ec]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* MANAGER REPORTS INBOX */}
      {tab === 'reports' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-[#e6d5d2]">
              <ClipboardList className="h-4 w-4 text-[#e6cb91]" aria-hidden="true" />
              <span>
                Reports sent by the Manager from the Staff Panel with total revenue, profit,
                manufacturing output, and delivery cash collections.
              </span>
            </div>
          </div>

          {managerReports.length === 0 ? (
            <div className="surface-card rounded-sm p-12 text-center text-sm text-[#c4b2b5]">
              No reports received from the Manager yet. Reports sent from Staff Panel → Manager Hub
              appear here live.
            </div>
          ) : (
            <div className="space-y-4">
              {managerReports.map((r) => (
                <article
                  key={r.id}
                  className={`surface-card rounded-sm p-5 space-y-4 ${
                    r.status === 'Submitted' ? 'border-[#d9b875]/55' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#d9b875]/14 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-2xl font-medium text-[#fff7ec]">
                          {r.periodLabel}
                        </h3>
                        <span
                          className={`text-xs font-semibold ${
                            r.status === 'Reviewed' ? 'text-[#7ed9a6]' : 'text-[#e6cb91]'
                          }`}
                        >
                          · {r.status}
                        </span>
                      </div>
                      <div className="text-xs text-[#b8a3a7] tabular-nums mt-0.5">
                        {r.id} · Date: {r.date} · Sent by {r.sentByName} ({r.sentByEmail}) ·{' '}
                        {new Date(r.createdAt).toLocaleString('en-IN')}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {r.status !== 'Reviewed' && (
                        <button
                          type="button"
                          onClick={() => handleReviewReport(r.id)}
                          className="gold-button inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Mark Reviewed</span>
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Delete report ${r.id}`}
                        onClick={() => handleDeleteReport(r.id)}
                        className="outline-button inline-flex items-center gap-1 rounded-sm px-2.5 py-1.5 text-xs cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-3 grid-cols-2 md:grid-cols-4 lg:grid-cols-6 text-xs">
                    <div className="rounded-sm bg-[#220914] p-3 border border-[#d9b875]/12">
                      <div className="text-[#b8a3a7]">Revenue</div>
                      <div className="mt-0.5 text-base font-semibold tabular-nums text-[#fff7ec]">
                        {formatINR(r.totalRevenue)}
                      </div>
                    </div>
                    <div className="rounded-sm bg-[#220914] p-3 border border-[#d9b875]/12">
                      <div className="text-[#b8a3a7]">Net Profit</div>
                      <div
                        className={`mt-0.5 text-base font-semibold tabular-nums ${
                          r.totalProfit >= 0 ? 'text-[#7ed9a6]' : 'text-[#f0a8a8]'
                        }`}
                      >
                        {formatINR(r.totalProfit)}
                      </div>
                    </div>
                    <div className="rounded-sm bg-[#220914] p-3 border border-[#d9b875]/12">
                      <div className="text-[#b8a3a7]">Cash Collected</div>
                      <div className="mt-0.5 text-base font-semibold tabular-nums text-[#e6cb91]">
                        {formatINR(r.cashCollected)}
                      </div>
                    </div>
                    <div className="rounded-sm bg-[#220914] p-3 border border-[#d9b875]/12">
                      <div className="text-[#b8a3a7]">Mfg Cost / Extra</div>
                      <div className="mt-0.5 text-sm font-medium tabular-nums text-[#dfd0cc]">
                        {formatINR(r.manufacturingCost)} / {formatINR(r.extraExpenses)}
                      </div>
                    </div>
                    <div className="rounded-sm bg-[#220914] p-3 border border-[#d9b875]/12">
                      <div className="text-[#b8a3a7]">Manufactured</div>
                      <div className="mt-0.5 text-base font-semibold tabular-nums text-[#e6cb91]">
                        {r.totalManufacturedUnits} units
                      </div>
                    </div>
                    <div className="rounded-sm bg-[#220914] p-3 border border-[#d9b875]/12">
                      <div className="text-[#b8a3a7]">Delivery (Done/Left)</div>
                      <div className="mt-0.5 text-sm font-semibold tabular-nums text-[#fff7ec]">
                        {r.totalDeliveredQty} / {r.totalLeftToDeliver} left
                      </div>
                      <div className="text-[10px] text-[#b8a3a7]">
                        {formatDurationMinutes(r.totalDeliveryMinutes)} · {r.deliveredOrders}/
                        {r.totalOrders} orders
                      </div>
                    </div>
                  </div>

                  {r.notes && (
                    <div className="rounded-sm border border-[#d9b875]/14 bg-[#220914] px-3.5 py-2.5 text-xs text-[#e6d5d2]">
                      <span className="font-semibold text-[#e6cb91]">Manager Note: </span>
                      {r.notes}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* NOTIFICATIONS */}
      {tab === 'notifications' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-[#e6d5d2]">
              <Bell className="h-4 w-4 text-[#e6cb91]" aria-hidden="true" />
              <span>
                Real-time alerts when orders are placed, delivered, or when Manager sends a report.
              </span>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="outline-button rounded-sm px-3.5 py-1.5 text-xs font-medium cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <div className="surface-card rounded-sm p-12 text-center text-sm text-[#c4b2b5]">
              No notifications yet. Order placements, completions, and Manager reports appear here live.
            </div>
          ) : (
            <div className="space-y-3">
              {notifications.map((note) => (
                <div
                  key={note.id}
                  className={`surface-card rounded-sm p-4 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between ${
                    !note.read ? 'border-[#d9b875]/55' : ''
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#e6cb91]">
                        {note.type === 'manager_report'
                          ? 'Manager Report Received'
                          : note.type === 'order_completed'
                          ? 'Order Delivered / Completed'
                          : note.type === 'order_updated'
                          ? 'Order Updated'
                          : 'New Order Placed'}
                      </span>
                      {!note.read && (
                        <span className="text-[11px] font-semibold text-[#f3d1d1]">• New</span>
                      )}
                      <span className="tabular-nums text-[#b8a3a7]">
                        {new Date(note.createdAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <p className="text-sm text-[#fff7ec]">{note.message}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('orders')}
                    className="outline-button rounded-sm px-3 py-1.5 text-xs cursor-pointer self-start sm:self-center shrink-0"
                  >
                    View order
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-8">
          {lowStockTotal > 0 && (
            <div
              role="alert"
              className="rounded-sm border border-[#e08c8c]/45 bg-[#2e0e18] p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#f3d1d1]">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Low Stock Alert: {stockAlerts.outOfStock.length} out of stock ·{' '}
                    {stockAlerts.lowStock.length} running low (≤{' '}
                    {settings?.lowStockThreshold ?? LOW_STOCK_THRESHOLD} pcs)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('products')}
                  className="text-xs text-[#e6cb91] underline underline-offset-4 cursor-pointer"
                >
                  Open Products & Photos
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {[...stockAlerts.outOfStock, ...stockAlerts.lowStock].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={uploadingId === item.id}
                    onClick={() => handleQuickRestock(item, 50)}
                    className="outline-button inline-flex items-center gap-2 rounded-sm px-3 py-1.5 text-xs cursor-pointer"
                  >
                    <span>
                      {item.name} ({item.stock} left)
                    </span>
                    <span className="font-semibold text-[#e6cb91]">+50 stock</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Total orders', value: String(summary?.totalOrders ?? 0) },
              { label: 'Active / pending orders', value: String(summary?.pendingOrders ?? 0) },
              { label: 'Paid revenue', value: formatINR(summary?.paidRevenue ?? 0) },
              { label: 'Gross order value', value: formatINR(summary?.totalOrderValue ?? 0) },
              { label: 'Units sold', value: String(summary?.totalUnitsSold ?? 0) },
              {
                label: 'Low / out of stock',
                value: String(
                  summary?.lowStockCount !== undefined || summary?.outOfStockCount !== undefined
                    ? (summary?.lowStockCount ?? 0) + (summary?.outOfStockCount ?? 0)
                    : lowStockTotal
                ),
              },
              { label: 'Registered customers', value: String(summary?.customers ?? 0) },
              { label: 'Live reviews', value: String(summary?.totalReviews ?? 0) },
              { label: 'Staff members', value: String(summary?.staff ?? 0) },
              { label: 'Products listed', value: String(summary?.products ?? products.length) },
              { label: 'Photos uploaded', value: `${photosUploaded} / ${products.length}` },
            ].map((stat) => (
              <div key={stat.label} className="surface-card rounded-sm p-5">
                <div className="text-xs text-[#b8a3a7]">{stat.label}</div>
                <div className="mt-1.5 font-display text-3xl font-medium tabular-nums text-[#fff7ec]">
                  {stat.value}
                </div>
              </div>
            ))}
          </div>

          <SalesInsightsSection orders={orders} />

          {summary && (
            <div className="surface-card rounded-sm p-6 space-y-4">
              <h2 className="font-display text-2xl font-medium text-[#fff7ec]">
                Orders by status
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {ORDER_STATUS_OPTIONS.map((st) => {
                  const count = summary.byStatus[st] ?? 0;
                  const pct =
                    summary.totalOrders > 0 ? Math.round((count / summary.totalOrders) * 100) : 0;
                  return (
                    <div key={st} className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-[#e0cfd0]">{st}</span>
                        <span className="tabular-nums text-[#e6cb91]">{count}</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#381423] overflow-hidden">
                        <div className="h-full bg-[#d9b875]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* PRODUCTS & PHOTOS */}
      {tab === 'products' && (
        <div className="space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-[#c9b7ba]">
              Drag and drop an image onto any product card or click Upload photo. Syncs live via Firebase.
            </p>
            <div className="flex flex-wrap items-center gap-2 self-start">
              <button
                type="button"
                disabled={syncingSeeds}
                onClick={handleSyncStarterProducts}
                className="outline-button inline-flex items-center gap-2 rounded-sm px-4 py-2.5 text-xs font-medium cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{syncingSeeds ? 'Syncing…' : 'Sync 12 Starter Products'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProdForm(BLANK_PRODUCT_FORM);
                  setShowProdForm(true);
                }}
                className="gold-button inline-flex items-center gap-2 rounded-sm px-4 py-2.5 text-xs font-semibold cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add product</span>
              </button>
            </div>
          </div>

          {lowStockTotal > 0 && (
            <div className="rounded-sm border border-[#e08c8c]/40 bg-[#2e0e18] px-4 py-3 text-xs text-[#f3d1d1] flex flex-wrap items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {stockAlerts.outOfStock.length} out of stock and {stockAlerts.lowStock.length} low
                stock items (≤ {settings?.lowStockThreshold ?? LOW_STOCK_THRESHOLD} pcs). Use{' '}
                <strong>+50 stock</strong> on highlighted cards below to restock.
              </span>
            </div>
          )}

          {showProdForm && (
            <form onSubmit={handleSaveProduct} className="surface-card rounded-sm p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl text-[#fff7ec]">
                  {prodForm.id ? 'Edit product' : 'Add new product'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowProdForm(false)}
                  aria-label="Close product form"
                  className="text-[#c9b7ba] hover:text-[#fff7ec] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label htmlFor="adm-p-name" className="block text-xs text-[#decbc8] mb-1">
                    Product name *
                  </label>
                  <input
                    id="adm-p-name"
                    type="text"
                    required
                    value={prodForm.name}
                    onChange={(e) => setProdForm((f) => ({ ...f, name: e.target.value }))}
                    className="field-input rounded-sm px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="adm-p-cat" className="block text-xs text-[#decbc8] mb-1">
                    Category
                  </label>
                  <select
                    id="adm-p-cat"
                    value={prodForm.category}
                    onChange={(e) =>
                      setProdForm((f) => ({ ...f, category: e.target.value as ProductCategory }))
                    }
                    className="field-input rounded-sm px-3 py-2 text-sm"
                  >
                    <option value="agarbatti">Agarbatti</option>
                    <option value="dhoop">Dhoop</option>
                    <option value="dhuno">Pink Pack</option>
                    <option value="puja">Puja Essentials</option>
                    <option value="combo">Combo Packs</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="adm-p-price" className="block text-xs text-[#decbc8] mb-1">
                    Base price (₹) *
                  </label>
                  <input
                    id="adm-p-price"
                    type="number"
                    min="0"
                    required
                    value={prodForm.price}
                    onChange={(e) => setProdForm((f) => ({ ...f, price: e.target.value }))}
                    className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="adm-p-opts" className="block text-xs text-[#decbc8] mb-1">
                    Price variants (optional)
                  </label>
                  <input
                    id="adm-p-opts"
                    type="text"
                    value={prodForm.priceOptionsText}
                    onChange={(e) =>
                      setProdForm((f) => ({ ...f, priceOptionsText: e.target.value }))
                    }
                    placeholder="e.g. 10, 20, 30, 50"
                    className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="adm-p-pack" className="block text-xs text-[#decbc8] mb-1">
                    Pack unit
                  </label>
                  <input
                    id="adm-p-pack"
                    type="text"
                    value={prodForm.pack}
                    onChange={(e) => setProdForm((f) => ({ ...f, pack: e.target.value }))}
                    className="field-input rounded-sm px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="adm-p-stock" className="block text-xs text-[#decbc8] mb-1">
                    Stock
                  </label>
                  <input
                    id="adm-p-stock"
                    type="number"
                    min="0"
                    value={prodForm.stock}
                    onChange={(e) => setProdForm((f) => ({ ...f, stock: e.target.value }))}
                    className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="adm-p-desc" className="block text-xs text-[#decbc8] mb-1">
                    Description
                  </label>
                  <input
                    id="adm-p-desc"
                    type="text"
                    value={prodForm.description}
                    onChange={(e) => setProdForm((f) => ({ ...f, description: e.target.value }))}
                    className="field-input rounded-sm px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-4">
                  <label htmlFor="adm-p-bundle" className="block text-xs text-[#decbc8] mb-1">
                    Combo Bundle Contents (optional — shown on Combo Packs)
                  </label>
                  <input
                    id="adm-p-bundle"
                    type="text"
                    value={prodForm.bundleItems}
                    onChange={(e) => setProdForm((f) => ({ ...f, bundleItems: e.target.value }))}
                    placeholder="e.g. White Pack + Red Pack + Pujaarchana"
                    className="field-input rounded-sm px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowProdForm(false)}
                  className="outline-button rounded-sm px-4 py-2 text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProd}
                  className="gold-button rounded-sm px-5 py-2 text-xs font-semibold cursor-pointer"
                >
                  {savingProd ? 'Saving…' : 'Save product'}
                </button>
              </div>
            </form>
          )}

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => {
              const isUploading = uploadingId === product.id;
              const isDragging = draggingId === product.id;
              return (
                <div
                  key={product.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDraggingId(product.id);
                  }}
                  onDragLeave={() => setDraggingId((d) => (d === product.id ? null : d))}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDraggingId(null);
                    const file = e.dataTransfer.files?.[0];
                    if (file) handlePhotoUpload(product, file);
                  }}
                  className={`surface-card rounded-sm overflow-hidden flex flex-col ${
                    isDragging ? 'border-[#e6cb91] ring-1 ring-[#e6cb91]' : ''
                  }`}
                >
                  <div className="relative aspect-[4/3] w-full bg-[#0f080b]">
                    <ProductArtwork product={product} className="h-full w-full" />
                    {isDragging && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#17060e]/85 text-[#e6cb91] text-xs gap-2">
                        <ImagePlus className="h-6 w-6" />
                        <span>Drop image to upload</span>
                      </div>
                    )}
                    {isUploading && (
                      <div className="absolute inset-0 flex items-center justify-center bg-[#17060e]/85 text-xs text-[#e6cb91]">
                        Uploading photo…
                      </div>
                    )}
                  </div>
                  <div className="p-4 flex flex-1 flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-display text-xl font-medium text-[#fff7ec] truncate">
                          {product.name}
                        </h3>
                        <p className="text-xs text-[#b8a3a7] tabular-nums">
                          {getCategoryLabel(product.category)} ·{' '}
                          {formatProductPriceDisplay(product)} ·{' '}
                          <span
                            className={
                              product.stock <= 0
                                ? 'font-semibold text-[#f0a8a8]'
                                : product.stock <= (settings?.lowStockThreshold ?? LOW_STOCK_THRESHOLD)
                                ? 'font-semibold text-[#e6cb91]'
                                : ''
                            }
                          >
                            {product.stock <= 0
                              ? 'Out of stock'
                              : product.stock <= (settings?.lowStockThreshold ?? LOW_STOCK_THRESHOLD)
                              ? `Low stock (${product.stock})`
                              : `${product.stock} in stock`}
                          </span>
                        </p>
                      </div>
                    </div>
                    <input
                      ref={(el) => {
                        fileInputs.current[product.id] = el;
                      }}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handlePhotoUpload(product, file);
                      }}
                    />
                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-2 border-t border-[#d9b875]/12">
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={() => fileInputs.current[product.id]?.click()}
                        className="gold-button inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-semibold cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>{product.image ? 'Replace photo' : 'Upload photo'}</span>
                      </button>
                      {product.stock <= (settings?.lowStockThreshold ?? LOW_STOCK_THRESHOLD) && (
                        <button
                          type="button"
                          disabled={isUploading}
                          onClick={() => handleQuickRestock(product, 50)}
                          className="outline-button rounded-sm px-2.5 py-2 text-xs font-medium cursor-pointer"
                        >
                          +50 stock
                        </button>
                      )}
                      {product.image && (
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(product)}
                          className="outline-button rounded-sm px-2.5 py-2 text-xs cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                      <div className="ml-auto flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Edit ${product.name}`}
                          onClick={() => {
                            setProdForm({
                              id: product.id,
                              name: product.name,
                              category: product.category,
                              price: String(product.price),
                              priceOptionsText: product.priceOptions?.join(', ') || '',
                              pack: product.pack,
                              stock: String(product.stock),
                              description: product.description,
                              bundleItems: product.bundleItems || '',
                            });
                            setShowProdForm(true);
                          }}
                          className="p-2 text-[#c9b7ba] hover:text-[#e6cb91] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${product.name}`}
                          onClick={() => handleDeleteProduct(product)}
                          className="p-2 text-[#c9b7ba] hover:text-[#f0a8a8] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ORDERS */}
      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#c4b2b5]">
              {orders.length} total order{orders.length === 1 ? '' : 's'} · Synced live with Staff
              Panel · Cash on Delivery only.
            </p>
            <button
              type="button"
              onClick={() => downloadSalesCsv()}
              className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-medium cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export Sales CSV</span>
            </button>
          </div>
          {orders.length === 0 ? (
            <div className="surface-card rounded-sm p-12 text-center text-sm text-[#c4b2b5]">
              No customer orders placed yet.
            </div>
          ) : (
            orders.map((order) => {
              const draft = orderDrafts[order.id] || {
                status: order.status,
                paymentStatus: order.paymentStatus,
                assignedTo: order.assignedTo,
              };
              const isCompleted = order.status === 'Delivered' || order.status === 'Cancelled';
              return (
                <div
                  key={order.id}
                  className="surface-card rounded-sm p-5 grid gap-5 lg:grid-cols-12"
                >
                  <div className="space-y-1 lg:col-span-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular-nums text-sm font-semibold text-[#e6cb91]">
                        {order.id}
                      </span>
                      <span className="text-[11px] font-medium text-[#d4c2c5] border border-[#d9b875]/25 px-1.5 py-0.5 rounded-sm">
                        COD
                      </span>
                    </div>
                    <div className="text-xs text-[#b8a3a7] tabular-nums">
                      {new Date(order.createdAt).toLocaleString('en-IN')}
                    </div>
                    <div className="pt-2 text-xs text-[#e6d5d2] space-y-0.5">
                      {order.items.map((item) => (
                        <div key={`${item.productId}-${item.unitPrice}`}>
                          {item.name} × {item.quantity}
                        </div>
                      ))}
                    </div>
                    <div className="pt-1 tabular-nums text-sm font-semibold text-[#fff7ec]">
                      {formatINR(order.total)}
                      {(order.couponDiscount ?? 0) > 0 && (
                        <span className="ml-2 text-[11px] font-normal text-[#7ed9a6]">
                          ({order.couponCode} −{formatINR(order.couponDiscount || 0)})
                        </span>
                      )}
                      {(order.tip ?? 0) > 0 && (
                        <span className="ml-2 text-[11px] font-normal text-[#e6cb91]">
                          (incl. {formatINR(order.tip || 0)} tip)
                        </span>
                      )}
                    </div>
                    <div className="pt-2 flex flex-wrap gap-2">
                      {!isCompleted && (
                        <button
                          type="button"
                          onClick={() => handleMarkDelivered(order.id)}
                          className="gold-button inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-[11px] font-semibold cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Mark Delivered</span>
                        </button>
                      )}
                      {onOpenInvoice && (
                        <button
                          type="button"
                          onClick={() => onOpenInvoice(order)}
                          className="outline-button inline-flex items-center gap-1 rounded-sm px-2.5 py-1.5 text-[11px] font-medium cursor-pointer"
                        >
                          <Printer className="h-3 w-3" aria-hidden="true" />
                          <span>Print Bill</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1 text-xs text-[#d1bfc1] lg:col-span-4">
                    <div className="text-sm font-medium text-[#fff7ec]">
                      {order.delivery.recipient}
                    </div>
                    <div className="tabular-nums">{order.delivery.phone}</div>
                    <div>
                      {order.delivery.address}, {order.delivery.city}, {order.delivery.state}{' '}
                      {order.delivery.pin}
                    </div>
                    <a
                      href={buildGoogleMapsUrl(order.delivery)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 pt-1 text-[#e6cb91] hover:underline"
                    >
                      <span>Google Maps</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:col-span-5 content-start">
                    <select
                      aria-label={`Status for ${order.id}`}
                      value={draft.status}
                      onChange={(e) =>
                        setOrderDrafts((prev) => ({
                          ...prev,
                          [order.id]: { ...draft, status: e.target.value as OrderStatus },
                        }))
                      }
                      className="field-input rounded-sm px-2.5 py-2 text-xs"
                    >
                      {ORDER_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={`Payment for ${order.id}`}
                      value={draft.paymentStatus}
                      onChange={(e) =>
                        setOrderDrafts((prev) => ({
                          ...prev,
                          [order.id]: {
                            ...draft,
                            paymentStatus: e.target.value as PaymentStatus,
                          },
                        }))
                      }
                      className="field-input rounded-sm px-2.5 py-2 text-xs"
                    >
                      {PAYMENT_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                    <div className="sm:col-span-2 flex gap-2">
                      <input
                        type="text"
                        value={draft.assignedTo}
                        onChange={(e) =>
                          setOrderDrafts((prev) => ({
                            ...prev,
                            [order.id]: { ...draft, assignedTo: e.target.value },
                          }))
                        }
                        placeholder="Delivery staff name…"
                        className="field-input rounded-sm px-2.5 py-2 text-xs flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveOrder(order.id)}
                        className="gold-button rounded-sm px-4 py-2 text-xs font-semibold cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete order ${order.id}`}
                        onClick={() => handleDeleteOrder(order.id)}
                        className="outline-button rounded-sm px-2.5 py-2 text-xs cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* COUPONS & FESTIVAL PROMO CODES */}
      {tab === 'coupons' && (
        <div className="grid gap-8 lg:grid-cols-12">
          <form onSubmit={handleSaveCoupon} className="surface-card rounded-sm p-6 space-y-4 lg:col-span-5 h-fit">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-medium text-[#fff7ec]">Create promo code</h2>
              <button
                type="button"
                disabled={syncingCoupons}
                onClick={handleSyncStarterCoupons}
                className="outline-button rounded-sm px-3 py-1.5 text-[11px] cursor-pointer"
              >
                {syncingCoupons ? 'Syncing…' : 'Sync Starter Coupons'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="adm-c-code" className="block text-xs text-[#decbc8] mb-1">Code *</label>
                <input
                  id="adm-c-code"
                  type="text"
                  required
                  value={couponForm.code}
                  onChange={(e) => setCouponForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                  placeholder="PUJA15"
                  className="field-input rounded-sm px-3 py-2 text-sm uppercase tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="adm-c-type" className="block text-xs text-[#decbc8] mb-1">Discount type</label>
                <select
                  id="adm-c-type"
                  value={couponForm.discountType}
                  onChange={(e) => setCouponForm((f) => ({ ...f, discountType: e.target.value as 'percent' | 'flat' }))}
                  className="field-input rounded-sm px-3 py-2 text-sm"
                >
                  <option value="percent">Percent (%)</option>
                  <option value="flat">Flat (₹)</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="adm-c-title" className="block text-xs text-[#decbc8] mb-1">Title / label *</label>
              <input
                id="adm-c-title"
                type="text"
                required
                value={couponForm.title}
                onChange={(e) => setCouponForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="15% off Diwali orders ₹100+"
                className="field-input rounded-sm px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="adm-c-val" className="block text-xs text-[#decbc8] mb-1">
                  Value ({couponForm.discountType === 'percent' ? '%' : '₹'}) *
                </label>
                <input
                  id="adm-c-val"
                  type="number"
                  min={1}
                  max={couponForm.discountType === 'percent' ? 60 : 5000}
                  required
                  value={couponForm.value}
                  onChange={(e) => setCouponForm((f) => ({ ...f, value: e.target.value }))}
                  className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="adm-c-min" className="block text-xs text-[#decbc8] mb-1">Min order (₹)</label>
                <input
                  id="adm-c-min"
                  type="number"
                  min={0}
                  value={couponForm.minOrder}
                  onChange={(e) => setCouponForm((f) => ({ ...f, minOrder: e.target.value }))}
                  className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingCoupon}
              className="gold-button w-full rounded-sm py-2.5 text-xs font-semibold cursor-pointer"
            >
              {savingCoupon ? 'Saving…' : 'Save Coupon'}
            </button>
          </form>

          <div className="surface-card rounded-sm overflow-x-auto lg:col-span-7 h-fit">
            {coupons.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#c4b2b5]">
                No coupons yet. Create one or click Sync Starter Coupons.
              </div>
            ) : (
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#d9b875]/16 bg-[#220914] text-xs text-[#d9b875]">
                    <th className="py-3 px-5 font-medium">Code</th>
                    <th className="py-3 px-4 font-medium">Offer</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#d9b875]/10">
                  {coupons.map((c) => (
                    <tr key={c.code}>
                      <td className="py-3 px-5 font-semibold text-[#e6cb91] tabular-nums whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{c.code}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#e6d5d2]">
                        <div>{c.title}</div>
                        <div className="text-[#b8a3a7]">
                          {c.discountType === 'percent' ? `${c.value}% off` : `₹${c.value} off`} · Min ₹{c.minOrder}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span className={c.active ? 'text-[#7ed9a6]' : 'text-[#b8a3a7]'}>
                          {c.active ? 'Active' : 'Paused'}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleCoupon(c)}
                          className="outline-button rounded-sm px-2.5 py-1 text-xs cursor-pointer"
                        >
                          {c.active ? 'Pause' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete coupon ${c.code}`}
                          onClick={() => handleDeleteCoupon(c.code)}
                          className="p-1.5 text-[#c9b7ba] hover:text-[#f0a8a8] cursor-pointer align-middle"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* BACK-IN-STOCK ALERTS */}
      {tab === 'stock_alerts' && (
        <div className="surface-card rounded-sm overflow-x-auto">
          {stockAlertRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#c4b2b5]">
              No customer restock requests right now.
            </div>
          ) : (
            <table className="w-full min-w-[540px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#d9b875]/16 bg-[#220914] text-xs text-[#d9b875]">
                  <th className="py-3.5 px-5 font-medium">Product</th>
                  <th className="py-3.5 px-4 font-medium">Customer Contact</th>
                  <th className="py-3.5 px-4 font-medium">Requested</th>
                  <th className="py-3.5 px-5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#d9b875]/10">
                {stockAlertRows.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 px-5 font-medium text-[#fff7ec]">{a.productName}</td>
                    <td className="py-3 px-4 tabular-nums text-[#e6cb91]">{a.contact}</td>
                    <td className="py-3 px-4 text-xs tabular-nums text-[#b8a3a7]">
                      {new Date(a.createdAt).toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteStockAlert(a.id)}
                        className="outline-button inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-xs cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>Done</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TEAM & ADMIN ACCESS */}
      {tab === 'staff' && (
        <div className="space-y-10">
          {/* ADMIN EMAILS */}
          <div className="grid gap-8 lg:grid-cols-12">
            <form
              onSubmit={handleCreateAdmin}
              className="surface-card rounded-sm p-6 space-y-4 lg:col-span-5 h-fit border-[#d9b875]/35"
            >
              <div className="flex items-center gap-2 text-[#e6cb91]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <h2 className="font-display text-2xl font-medium text-[#fff7ec]">
                  Authorize Admin Google email
                </h2>
              </div>
              <p className="text-xs text-[#b8a3a7]">
                Primary owners and any Admin added here can manage the entire store, add other
                Admin emails, and add Staff emails.
              </p>
              <div>
                <label htmlFor="new-adm-name" className="block text-xs text-[#decbc8] mb-1">
                  Admin name *
                </label>
                <input
                  id="new-adm-name"
                  type="text"
                  required
                  value={newAdmin.name}
                  onChange={(e) => setNewAdmin((a) => ({ ...a, name: e.target.value }))}
                  className="field-input rounded-sm px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-adm-email" className="block text-xs text-[#decbc8] mb-1">
                  Google email address *
                </label>
                <input
                  id="new-adm-email"
                  type="email"
                  required
                  value={newAdmin.email}
                  onChange={(e) => setNewAdmin((a) => ({ ...a, email: e.target.value }))}
                  placeholder="adminemail@gmail.com"
                  className="field-input rounded-sm px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-adm-phone" className="block text-xs text-[#decbc8] mb-1">
                  Phone (optional)
                </label>
                <input
                  id="new-adm-phone"
                  type="tel"
                  value={newAdmin.phone}
                  onChange={(e) => setNewAdmin((a) => ({ ...a, phone: e.target.value }))}
                  className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <button
                type="submit"
                disabled={creatingAdmin}
                className="gold-button w-full rounded-sm py-2.5 text-xs font-semibold cursor-pointer"
              >
                {creatingAdmin ? 'Saving…' : 'Authorize Admin email'}
              </button>
            </form>

            <div className="surface-card rounded-sm overflow-x-auto lg:col-span-7 h-fit">
              <div className="border-b border-[#d9b875]/16 bg-[#220914] px-5 py-3 text-xs font-medium text-[#d9b875]">
                Authorized Admin Accounts
              </div>
              <table className="w-full min-w-[500px] text-left text-sm">
                <tbody className="divide-y divide-[#d9b875]/10">
                  {BOOTSTRAPPED_ADMIN_EMAILS.map((ownerEmail) => (
                    <tr key={ownerEmail}>
                      <td className="py-3.5 px-5">
                        <div className="font-medium text-[#fff7ec]">{ownerEmail}</div>
                        <div className="text-xs text-[#e6cb91]">
                          Primary Owner · Can add/remove Admin &amp; Staff emails
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#7ed9a6]">Protected</td>
                      <td className="py-3.5 px-5 text-right text-xs text-[#b8a3a7]">Owner</td>
                    </tr>
                  ))}
                  {adminInvites.map((inv) => (
                    <tr key={inv.id}>
                      <td className="py-3.5 px-5">
                        <div className="font-medium text-[#fff7ec]">{inv.name}</div>
                        <div className="text-xs text-[#b8a3a7]">
                          {inv.email}
                          {inv.phone ? ` · ${inv.phone}` : ''} · Added by {inv.addedBy}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#e6cb91]">
                        {inv.active ? 'Active' : 'Disabled'}
                      </td>
                      <td className="py-3.5 px-5 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleAdmin(inv)}
                          className="outline-button rounded-sm px-2.5 py-1.5 text-xs cursor-pointer"
                        >
                          {inv.active ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove admin ${inv.email}`}
                          onClick={() => handleDeleteAdmin(inv)}
                          className="p-1.5 text-[#c9b7ba] hover:text-[#f0a8a8] cursor-pointer align-middle"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* STAFF EMAILS */}
          <div className="grid gap-8 lg:grid-cols-12">
            <form
              onSubmit={handleCreateStaff}
              className="surface-card rounded-sm p-6 space-y-4 lg:col-span-5 h-fit"
            >
              <h2 className="font-display text-2xl font-medium text-[#fff7ec]">
                Authorize staff Google email
              </h2>
              <p className="text-xs text-[#b8a3a7]">
                Enter the staff member&apos;s Google email. They sign in securely with Google at{' '}
                <code className="text-[#e6cb91]">/staff-login</code> and choose Manufacturer,
                Delivery, or Manager after login.
              </p>
              <div>
                <label htmlFor="new-st-name" className="block text-xs text-[#decbc8] mb-1">
                  Full name *
                </label>
                <input
                  id="new-st-name"
                  type="text"
                  required
                  value={newStaff.name}
                  onChange={(e) => setNewStaff((s) => ({ ...s, name: e.target.value }))}
                  className="field-input rounded-sm px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-st-email" className="block text-xs text-[#decbc8] mb-1">
                  Google email address *
                </label>
                <input
                  id="new-st-email"
                  type="email"
                  required
                  value={newStaff.email}
                  onChange={(e) => setNewStaff((s) => ({ ...s, email: e.target.value }))}
                  placeholder="staffname@gmail.com"
                  className="field-input rounded-sm px-3 py-2 text-sm"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="new-st-phone" className="block text-xs text-[#decbc8] mb-1">
                    Phone number
                  </label>
                  <input
                    id="new-st-phone"
                    type="tel"
                    value={newStaff.phone}
                    onChange={(e) => setNewStaff((s) => ({ ...s, phone: e.target.value }))}
                    className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="new-st-dept" className="block text-xs text-[#decbc8] mb-1">
                    Primary Role
                  </label>
                  <select
                    id="new-st-dept"
                    value={newStaff.department}
                    onChange={(e) =>
                      setNewStaff((s) => ({
                        ...s,
                        department: e.target.value as StaffDepartment,
                      }))
                    }
                    className="field-input rounded-sm px-3 py-2 text-sm"
                  >
                    <option value="manufacturer">Manufacturer</option>
                    <option value="delivery">Delivery</option>
                    <option value="manager">Manager</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={creatingStaff}
                className="gold-button w-full rounded-sm py-2.5 text-xs font-semibold cursor-pointer"
              >
                {creatingStaff ? 'Saving…' : 'Authorize staff email'}
              </button>
            </form>

            <div className="surface-card rounded-sm overflow-x-auto lg:col-span-7 h-fit">
              {staffList.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#c4b2b5]">
                  No staff accounts yet. Create one using the form.
                </div>
              ) : (
                <table className="w-full min-w-[500px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#d9b875]/16 bg-[#220914] text-xs text-[#d9b875]">
                      <th className="py-3 px-5 font-medium">Staff member</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#d9b875]/10">
                    {staffList.map((member) => (
                      <tr key={member.id}>
                        <td className="py-3.5 px-5">
                          <div className="font-medium text-[#fff7ec]">
                            {member.name}
                            {member.department && (
                              <span className="ml-2 text-xs capitalize text-[#e6cb91]">
                                · {member.department}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#b8a3a7]">
                            {member.email}
                            {member.phone ? ` · ${member.phone}` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#e6cb91]">
                          {member.active ? 'Active' : 'Disabled'}
                        </td>
                        <td className="py-3.5 px-5 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleStaff(member)}
                            className="outline-button rounded-sm px-2.5 py-1.5 text-xs cursor-pointer"
                          >
                            {member.active ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${member.name}`}
                            onClick={() => handleDeleteStaff(member)}
                            className="p-1.5 text-[#c9b7ba] hover:text-[#f0a8a8] cursor-pointer align-middle"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* USERS DIRECTORY */}
      {tab === 'users' && (
        <div className="surface-card rounded-sm overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#d9b875]/16 bg-[#220914] text-xs text-[#d9b875]">
                <th className="py-3.5 px-5 font-medium">Name</th>
                <th className="py-3.5 px-4 font-medium">Email & phone</th>
                <th className="py-3.5 px-4 font-medium">Role</th>
                <th className="py-3.5 px-4 font-medium">Verification</th>
                <th className="py-3.5 px-4 font-medium text-right">Orders</th>
                <th className="py-3.5 px-5 font-medium text-right">Spent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#d9b875]/10">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 px-5 font-medium text-[#fff7ec]">
                    <div>{u.name}</div>
                    {u.shopName && (
                      <div className="text-xs text-[#e6cb91]">Dukan: {u.shopName}</div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#c9b7ba]">
                    <div>{u.email}</div>
                    <div className="tabular-nums">{u.phone || '—'}</div>
                  </td>
                  <td className="py-3 px-4 text-xs capitalize text-[#e6cb91]">{u.role}</td>
                  <td className="py-3 px-4 text-xs text-[#d4c2c5]">
                    {u.verified ? 'Verified' : 'Unverified'}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#fff7ec]">
                    {u.orderCount}
                  </td>
                  <td className="py-3 px-5 text-right tabular-nums text-[#e6cb91]">
                    {formatINR(u.totalSpent)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* SETTINGS & SECRETS STATUS */}
      {tab === 'settings' && settings && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="surface-card rounded-sm p-6 space-y-3 text-sm">
            <h2 className="font-display text-2xl font-medium text-[#fff7ec]">Store details</h2>
            <div className="space-y-2 text-[#d3c1c3]">
              <div className="flex justify-between gap-4">
                <span className="text-[#b8a3a7]">Store name</span>
                <span className="text-[#fff7ec]">{settings.company}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#b8a3a7]">Founded</span>
                <span className="tabular-nums text-[#fff7ec]">
                  {settings.founded} · {settings.founder}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#b8a3a7]">Email</span>
                <span className="text-[#fff7ec]">{settings.email}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#b8a3a7]">Shipping rule</span>
                <span className="tabular-nums text-[#fff7ec]">
                  Free shipping on all orders (₹0) · Optional tip up to ₹50
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#b8a3a7]">Low stock threshold</span>
                <span className="tabular-nums text-[#fff7ec]">
                  ≤ {settings.lowStockThreshold} pcs
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#b8a3a7]">Payment rule</span>
                <span className="text-[#fff7ec]">Cash on Delivery only</span>
              </div>
            </div>
          </div>

          <div className="surface-card rounded-sm p-6 space-y-4 text-sm">
            <h2 className="font-display text-2xl font-medium text-[#fff7ec]">
              Firebase Cloud Sync &amp; Domain
            </h2>
            <p className="text-xs text-[#b8a3a7]">
              Orders, Dukan USP accounts, reviews, and products sync live across every phone and
              computer through Firebase Cloud Firestore — no Node server or .env file required.
            </p>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between border-b border-[#d9b875]/10 pb-2">
                <span>Firebase Project</span>
                <span className="text-[#e6cb91] font-medium">organic-portal-zdrm3</span>
              </div>
              <div className="flex items-center justify-between border-b border-[#d9b875]/10 pb-2">
                <span>Authentication</span>
                <span className="text-[#e6cb91]">Google Sign-In (verified)</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Custom domain setup</span>
                <span className="text-[#e6cb91] text-right">
                  Add bandanaagarbatti.in in Authorized Domains
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MY PROFILE */}
      {tab === 'profile' && (
        <ProfileSecuritySection
          user={user}
          onUserUpdated={onUserUpdated}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
