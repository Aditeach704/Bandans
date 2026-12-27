import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Box,
  CalendarCheck,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Factory,
  ImagePlus,
  LayoutDashboard,
  LogOut,
  MapPin,
  Megaphone,
  Pencil,
  Plus,
  Printer,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Trash2,
  Truck,
  Upload,
  User as UserIcon,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AdminInvite,
  AdminNotification,
  AdminSettings,
  AdminSummary,
  AdminUserRow,
  AttendanceRecord,
  Coupon,
  CreditLedgerEntry,
  DeliveryLog,
  FestivalBanner,
  ManagerReport,
  ManufacturingLog,
  Order,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductCategory,
  StaffDepartment,
  StaffMemberProfile,
  StockAlert,
  UserProfile,
  UserRole,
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
  fetchAttendanceRecords,
  fetchCoupons,
  fetchCreditLedger,
  fetchDeliveryLogs,
  fetchManagerReports,
  fetchManufacturingLogs,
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
import {
  buildDeliveryCsv,
  buildManagerReportsCsv,
  buildManufacturingCsv,
  buildOrdersCsv,
  checkPinDelivery,
  computeCreditSummary,
  computeOperationsSummary,
  downloadCsvFile,
  formatDurationMinutes,
  getTodayIsoDate,
  groupOrdersByArea,
} from '../utils/operationsLogic';
import {
  buildGoogleMapsUrl,
  formatINR,
  formatProductPriceDisplay,
  getCategoryLabel,
  getLowStockSummary,
  LOW_STOCK_THRESHOLD,
} from '../utils/storeLogic';
import { DashboardShell, type DrawerNavGroup, type DrawerQuickAction } from './DashboardShell';
import { DeliveryRunSheetModal } from './DeliveryRunSheetModal';
import { ProductArtwork } from './ProductArtwork';
import { ProfileSecuritySection } from './ProfileSecuritySection';
import { SalesInsightsSection } from './SalesInsightsSection';
import {
  DeliveryLogPanel,
  ManagerHubPanel,
  ManufacturerPanel,
} from './StaffOperationsPanels';

import {
  AttendancePanel,
  CreditLedgerPanel,
  FestivalBannerEditor,
} from './OperationsAddonPanels';

interface AdminDashboardViewProps {
  user: UserProfile;
  products: Product[];
  coupons: Coupon[];
  festivalBanner: FestivalBanner;
  onFestivalBannerChange: (next: FestivalBanner) => void;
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
  | 'orders'
  | 'manufacturing'
  | 'delivery_log'
  | 'ops_hub'
  | 'credit_ledger'
  | 'attendance'
  | 'sales'
  | 'products'
  | 'coupons'
  | 'festival_banner'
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
  usp: string;
  uspOptionsText: string;
  dukandarPackSize: string;
  dukandarUnit: 'dozen' | 'pack';
  dukandarAllowHalf: boolean;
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
  usp: '',
  uspOptionsText: '',
  dukandarPackSize: '12',
  dukandarUnit: 'dozen',
  dukandarAllowHalf: true,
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
  festivalBanner,
  onFestivalBannerChange,
  onNavigateStore,
  onLogout,
  onNotify,
}: AdminDashboardViewProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [refreshing, setRefreshing] = useState(false);

  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [staffList, setStaffList] = useState<StaffMemberProfile[]>([]);
  const [adminInvites, setAdminInvites] = useState<AdminInvite[]>([]);
  const [managerReports, setManagerReports] = useState<ManagerReport[]>([]);
  const [manufacturingLogs, setManufacturingLogs] = useState<ManufacturingLog[]>([]);
  const [deliveryLogs, setDeliveryLogs] = useState<DeliveryLog[]>([]);
  const [creditEntries, setCreditEntries] = useState<CreditLedgerEntry[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [stockAlertRows, setStockAlertRows] = useState<StockAlert[]>([]);
  const [settings, setSettings] = useState<AdminSettings | null>(null);

  // Filters & OP controls
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [orderPinZone, setOrderPinZone] = useState<'all' | 'express' | 'outside'>('all');
  const [orderSort, setOrderSort] = useState<'newest' | 'oldest' | 'highest' | 'lowest' | 'pin'>('newest');
  const [orderViewMode, setOrderViewMode] = useState<'list' | 'area'>('list');
  const [orderSearch, setOrderSearch] = useState('');
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [bulkAssignee, setBulkAssignee] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [runSheetOpen, setRunSheetOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [prodSearch, setProdSearch] = useState('');
  const [prodCategoryFilter, setProdCategoryFilter] = useState<'all' | ProductCategory>('all');
  const [prodStockFilter, setProdStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [reportFilter, setReportFilter] = useState<'all' | 'Submitted' | 'Reviewed'>('all');
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread' | 'orders' | 'reports'>('all');
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');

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

  // Staff creation form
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

  const today = getTodayIsoDate();

  const refreshDashboard = async (silent = false) => {
    if (silent) setRefreshing(true);
    try {
      const [
        sumData,
        ordData,
        usrData,
        stfData,
        admData,
        repData,
        mfgData,
        delData,
        setData,
        notifData,
        couponData,
        alertData,
        creditData,
        attData,
      ] = await Promise.all([
        fetchAdminSummary(),
        fetchStaffOrders(),
        fetchAdminUsers(),
        fetchAdminStaff(),
        fetchAdminInvites().catch(() => [] as AdminInvite[]),
        fetchManagerReports().catch(() => [] as ManagerReport[]),
        fetchManufacturingLogs().catch(() => [] as ManufacturingLog[]),
        fetchDeliveryLogs().catch(() => [] as DeliveryLog[]),
        fetchAdminSettings(),
        fetchAdminNotifications().catch(() => ({ notifications: [] as AdminNotification[], unreadCount: 0 })),
        fetchCoupons().catch(() => [] as Coupon[]),
        fetchStockAlerts().catch(() => [] as StockAlert[]),
        fetchCreditLedger().catch(() => [] as CreditLedgerEntry[]),
        fetchAttendanceRecords().catch(() => [] as AttendanceRecord[]),
      ]);
      setSummary(sumData);
      setOrders(ordData);
      setUsers(usrData);
      setStaffList(stfData);
      setAdminInvites(admData);
      setManagerReports(repData);
      setManufacturingLogs(mfgData);
      setDeliveryLogs(delData);
      setSettings(setData);
      setNotifications(notifData.notifications);
      setUnreadCount(notifData.unreadCount);
      onCouponsChange(couponData);
      setStockAlertRows(alertData);
      setCreditEntries(creditData);
      setAttendanceRecords(attData);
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
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    refreshDashboard();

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

  // Handlers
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

  const handleQuickOrderStatus = async (orderId: string, status: OrderStatus) => {
    try {
      const patch: { status: OrderStatus; paymentStatus?: PaymentStatus } = { status };
      if (status === 'Delivered') patch.paymentStatus = 'Paid';
      const updated = await updateStaffOrder(orderId, patch);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setOrderDrafts((prev) => ({
        ...prev,
        [updated.id]: {
          status: updated.status,
          paymentStatus: updated.paymentStatus,
          assignedTo: updated.assignedTo,
        },
      }));
      onNotify(`Order ${updated.id} updated to ${status}.`);
      refreshDashboard(true);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update order.', true);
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

    const uspNum = prodForm.usp.trim() ? Number(prodForm.usp) : undefined;
    const parsedUspOptions: Record<string, number> = {};
    for (const pair of prodForm.uspOptionsText.split(',')) {
      const [k, v] = pair.split(':').map((s) => s.trim());
      const kn = Number(k);
      const vn = Number(v);
      if (k && Number.isFinite(kn) && kn > 0 && Number.isFinite(vn) && vn > 0) {
        parsedUspOptions[String(kn)] = vn;
      }
    }
    const packSizeNum = Number(prodForm.dukandarPackSize);
    const dukandarPackSize =
      Number.isFinite(packSizeNum) && packSizeNum >= 1 ? Math.round(packSizeNum) : 12;

    setSavingProd(true);
    try {
      const saved = await saveProduct({
        id: prodForm.id || undefined,
        name: prodForm.name.trim(),
        category: prodForm.category,
        price,
        priceOptions: parsedOptions.length > 1 ? parsedOptions : undefined,
        usp: uspNum !== undefined && Number.isFinite(uspNum) && uspNum > 0 ? uspNum : undefined,
        uspOptions: Object.keys(parsedUspOptions).length > 0 ? parsedUspOptions : undefined,
        dukandarPackSize,
        dukandarUnit: prodForm.dukandarUnit,
        dukandarAllowHalf: prodForm.dukandarAllowHalf,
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
      refreshDashboard(true);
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
      refreshDashboard(true);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete product.', true);
    }
  };

  const handleSyncStarterProducts = async () => {
    setSyncingSeeds(true);
    try {
      const synced = await syncSeedProductsToFirestore();
      onProductsChange(synced);
      onNotify(`Synced ${synced.length} products to Firebase.`);
      refreshDashboard(true);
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
      refreshDashboard(true);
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
      refreshDashboard(true);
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
      refreshDashboard(true);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update order.', true);
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    try {
      await deleteAdminOrder(orderId);
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
      onNotify(`Removed order ${orderId}.`);
      refreshDashboard(true);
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
      refreshDashboard(true);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not restock product.', true);
    } finally {
      setUploadingId(null);
    }
  };

  // Derived data
  const lowStockThreshold = settings?.lowStockThreshold ?? LOW_STOCK_THRESHOLD;
  const photosUploaded = products.filter((p) => Boolean(p.image)).length;
  const stockAlerts = getLowStockSummary(products, lowStockThreshold);
  const lowStockTotal = stockAlerts.outOfStock.length + stockAlerts.lowStock.length;
  const submittedReportsCount = managerReports.filter((r) => r.status === 'Submitted').length;
  const pendingOrdersCount = orders.filter(
    (o) => o.status !== 'Delivered' && o.status !== 'Cancelled'
  ).length;

  const todayOps = useMemo(
    () => computeOperationsSummary(orders, manufacturingLogs, deliveryLogs, 0, today),
    [orders, manufacturingLogs, deliveryLogs, today]
  );

  const creditSummary = useMemo(
    () => computeCreditSummary(creditEntries, today),
    [creditEntries, today]
  );

  const expressOrdersCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== 'Delivered' &&
          o.status !== 'Cancelled' &&
          checkPinDelivery(o.delivery.pin).serviceable
      ).length,
    [orders]
  );

  const filteredOrders = useMemo(() => {
    const needle = orderSearch.trim().toLowerCase();
    const list = orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (orderPinZone !== 'all') {
        const isExpress = checkPinDelivery(o.delivery.pin).serviceable;
        if (orderPinZone === 'express' && !isExpress) return false;
        if (orderPinZone === 'outside' && isExpress) return false;
      }
      if (!needle) return true;
      return [
        o.id,
        o.delivery.recipient,
        o.delivery.phone,
        o.delivery.city,
        o.delivery.pin,
        o.assignedTo,
        ...o.items.map((i) => i.name),
      ]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
    const sorted = [...list];
    if (orderSort === 'oldest') {
      sorted.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } else if (orderSort === 'highest') {
      sorted.sort((a, b) => (Number(b.total) || 0) - (Number(a.total) || 0));
    } else if (orderSort === 'lowest') {
      sorted.sort((a, b) => (Number(a.total) || 0) - (Number(b.total) || 0));
    } else if (orderSort === 'pin') {
      sorted.sort((a, b) => (a.delivery.pin || '').localeCompare(b.delivery.pin || ''));
    } else {
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return sorted;
  }, [orders, orderStatusFilter, orderPinZone, orderSort, orderSearch]);

  const copyText = (value: string, key: string, label: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedId(key);
    onNotify(`Copied ${label}.`);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  const toggleSelectOrder = (id: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectVisible = () => {
    const visibleIds = filteredOrders.map((o) => o.id);
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedOrderIds.includes(id));
    if (allSelected) {
      setSelectedOrderIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedOrderIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const runBulkOrderUpdate = async (
    patch: { status?: OrderStatus; paymentStatus?: PaymentStatus; assignedTo?: string },
    successLabel: string
  ) => {
    if (selectedOrderIds.length === 0) return;
    setBulkBusy(true);
    try {
      const updates: Order[] = [];
      for (const id of selectedOrderIds) {
        const effectivePatch = { ...patch };
        if (patch.status === 'Delivered' && !patch.paymentStatus) {
          effectivePatch.paymentStatus = 'Paid';
        }
        const updated = await updateStaffOrder(id, effectivePatch);
        updates.push(updated);
      }
      const map = new Map(updates.map((u) => [u.id, u]));
      setOrders((prev) => prev.map((o) => map.get(o.id) || o));
      setOrderDrafts((prev) => {
        const next = { ...prev };
        for (const u of updates) {
          next[u.id] = {
            status: u.status,
            paymentStatus: u.paymentStatus,
            assignedTo: u.assignedTo,
          };
        }
        return next;
      });
      setSelectedOrderIds([]);
      if (patch.assignedTo !== undefined) setBulkAssignee('');
      onNotify(`${successLabel} (${updates.length} order(s)).`);
      refreshDashboard(true);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk update failed.', true);
    } finally {
      setBulkBusy(false);
    }
  };

  const exportSelectedOrdersCsv = () => {
    const chosen = orders.filter((o) => selectedOrderIds.includes(o.id));
    if (chosen.length === 0) return;
    downloadCsvFile(`bandanas-selected-orders-${today}.csv`, buildOrdersCsv(chosen));
    onNotify(`Exported ${chosen.length} selected order(s).`);
  };

  const filteredProducts = useMemo(() => {
    const needle = prodSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (prodCategoryFilter !== 'all' && p.category !== prodCategoryFilter) return false;
      if (prodStockFilter === 'out' && p.stock > 0) return false;
      if (prodStockFilter === 'low' && (p.stock <= 0 || p.stock > lowStockThreshold)) return false;
      if (!needle) return true;
      return [p.name, p.description, p.pack, getCategoryLabel(p.category)]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [products, prodSearch, prodCategoryFilter, prodStockFilter, lowStockThreshold]);

  const filteredReports = useMemo(() => {
    if (reportFilter === 'all') return managerReports;
    return managerReports.filter((r) => r.status === reportFilter);
  }, [managerReports, reportFilter]);

  const filteredNotifications = useMemo(() => {
    if (notifFilter === 'unread') return notifications.filter((n) => !n.read);
    if (notifFilter === 'reports') return notifications.filter((n) => n.type === 'manager_report');
    if (notifFilter === 'orders') return notifications.filter((n) => n.type !== 'manager_report');
    return notifications;
  }, [notifications, notifFilter]);

  const filteredUsers = useMemo(() => {
    const needle = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (!needle) return true;
      return [u.name, u.email, u.phone || '', u.shopName || '', u.role]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [users, userSearch, userRoleFilter]);

  const pageTitleMap: Record<AdminTab, string> = {
    overview: 'Overview & KPIs',
    reports: 'Manager Reports Inbox',
    notifications: 'Live Alerts & Notifications',
    orders: 'Orders Management',
    manufacturing: 'Manufacturing Logs',
    delivery_log: 'Delivery Runs & Collections',
    ops_hub: 'Operations & Profit Summary',
    credit_ledger: 'Dukan Credit / Udhar Ledger',
    attendance: 'Staff Attendance & Wages',
    sales: 'Sales & Best Sellers',
    products: 'Products & Photos',
    coupons: 'Festival Coupons',
    festival_banner: 'Festival Banner & Announcement',
    stock_alerts: 'Back-in-Stock Alerts',
    staff: 'Team & Admin Access',
    users: 'Customers & Dukan Users',
    settings: 'Store Settings & Cloud Sync',
    profile: 'My Profile & Security',
  };

  const drawerGroups: DrawerNavGroup[] = [
    {
      title: 'Operations',
      items: [
        {
          id: 'overview',
          label: 'Overview & KPIs',
          icon: LayoutDashboard,
          active: tab === 'overview',
          onClick: () => setTab('overview'),
        },
        {
          id: 'reports',
          label: 'Manager Reports',
          icon: ClipboardList,
          count: submittedReportsCount > 0 ? submittedReportsCount : managerReports.length,
          highlight: submittedReportsCount > 0,
          active: tab === 'reports',
          onClick: () => setTab('reports'),
        },
        {
          id: 'notifications',
          label: 'Live Alerts',
          icon: Bell,
          count: unreadCount > 0 ? unreadCount : notifications.length,
          highlight: unreadCount > 0,
          active: tab === 'notifications',
          onClick: () => setTab('notifications'),
        },
        {
          id: 'orders',
          label: 'All Orders',
          icon: ShoppingBag,
          count: orders.length,
          active: tab === 'orders' && orderStatusFilter === 'all',
          onClick: () => {
            setOrderStatusFilter('all');
            setTab('orders');
          },
        },
        {
          id: 'pending_orders',
          label: 'Pending Orders',
          icon: Clock,
          count: pendingOrdersCount,
          highlight: pendingOrdersCount > 0,
          active: tab === 'orders' && orderStatusFilter === 'New',
          onClick: () => {
            setOrderStatusFilter('New');
            setTab('orders');
          },
        },
      ],
    },
    {
      title: 'Production & Fleet',
      items: [
        {
          id: 'manufacturing',
          label: 'Manufacturing Logs',
          icon: Factory,
          count: manufacturingLogs.length,
          active: tab === 'manufacturing',
          onClick: () => setTab('manufacturing'),
        },
        {
          id: 'delivery_log',
          label: 'Delivery Runs',
          icon: Truck,
          count: deliveryLogs.length,
          active: tab === 'delivery_log',
          onClick: () => setTab('delivery_log'),
        },
        {
          id: 'ops_hub',
          label: 'Profit & Combined Hub',
          icon: LayoutDashboard,
          active: tab === 'ops_hub',
          onClick: () => setTab('ops_hub'),
        },
        {
          id: 'credit_ledger',
          label: 'Credit / Udhar Ledger',
          icon: Wallet,
          count: creditEntries.filter((e) => e.balance > 0).length,
          highlight: creditEntries.some((e) => e.balance > 0),
          active: tab === 'credit_ledger',
          onClick: () => setTab('credit_ledger'),
        },
        {
          id: 'attendance',
          label: 'Attendance & Wages',
          icon: CalendarCheck,
          count: attendanceRecords.length,
          active: tab === 'attendance',
          onClick: () => setTab('attendance'),
        },
        {
          id: 'sales',
          label: 'Sales & Best Sellers',
          icon: BarChart3,
          active: tab === 'sales',
          onClick: () => setTab('sales'),
        },
      ],
    },
    {
      title: 'Catalog & Growth',
      items: [
        {
          id: 'products',
          label: 'Products & Photos',
          icon: Box,
          count: products.length,
          highlight: lowStockTotal > 0,
          active: tab === 'products',
          onClick: () => setTab('products'),
        },
        {
          id: 'coupons',
          label: 'Festival Coupons',
          icon: Tag,
          count: coupons.length,
          active: tab === 'coupons',
          onClick: () => setTab('coupons'),
        },
        {
          id: 'festival_banner',
          label: 'Festival Banner',
          icon: Megaphone,
          active: tab === 'festival_banner',
          onClick: () => setTab('festival_banner'),
        },
        {
          id: 'stock_alerts',
          label: 'Back-in-Stock Alerts',
          icon: AlertTriangle,
          count: stockAlertRows.length,
          highlight: stockAlertRows.length > 0,
          active: tab === 'stock_alerts',
          onClick: () => setTab('stock_alerts'),
        },
      ],
    },
    {
      title: 'People & Access',
      items: [
        {
          id: 'staff',
          label: 'Team & Admin Access',
          icon: ShieldCheck,
          count: BOOTSTRAPPED_ADMIN_EMAILS.length + adminInvites.length + staffList.length,
          active: tab === 'staff',
          onClick: () => setTab('staff'),
        },
        {
          id: 'users',
          label: 'Users & Dukan',
          icon: Users,
          count: users.length,
          active: tab === 'users',
          onClick: () => setTab('users'),
        },
      ],
    },
    {
      title: 'System & Account',
      items: [
        {
          id: 'settings',
          label: 'Settings & Sync',
          icon: Settings,
          active: tab === 'settings',
          onClick: () => setTab('settings'),
        },
        {
          id: 'profile',
          label: 'My Profile',
          icon: UserIcon,
          active: tab === 'profile',
          onClick: () => setTab('profile'),
        },
      ],
    },
  ];

  const drawerQuickActions: DrawerQuickAction[] = [
    {
      id: 'qa-add-prod',
      label: 'Add New Product',
      icon: Plus,
      variant: 'primary',
      onClick: () => {
        setProdForm(BLANK_PRODUCT_FORM);
        setShowProdForm(true);
        setTab('products');
      },
    },
    {
      id: 'qa-add-coupon',
      label: 'Create Coupon',
      icon: Tag,
      onClick: () => setTab('coupons'),
    },
    {
      id: 'qa-add-team',
      label: 'Authorize Team Email',
      icon: ShieldCheck,
      onClick: () => setTab('staff'),
    },
    {
      id: 'qa-exp-sales',
      label: 'Export Sales CSV',
      icon: Download,
      onClick: () => downloadSalesCsv(),
    },
    {
      id: 'qa-exp-mfg',
      label: 'Export Mfg CSV',
      icon: Download,
      onClick: () => {
        downloadCsvFile(`bandanas-manufacturing-${today}.csv`, buildManufacturingCsv(manufacturingLogs));
        onNotify(`Exported ${manufacturingLogs.length} production entries.`);
      },
    },
    {
      id: 'qa-exp-del',
      label: 'Export Delivery CSV',
      icon: Download,
      onClick: () => {
        downloadCsvFile(`bandanas-delivery-${today}.csv`, buildDeliveryCsv(deliveryLogs));
        onNotify(`Exported ${deliveryLogs.length} delivery entries.`);
      },
    },
    ...(onNavigateStore
      ? [
          {
            id: 'qa-store',
            label: 'Open Storefront / Buy',
            icon: ShoppingBag,
            onClick: onNavigateStore,
          },
        ]
      : []),
    {
      id: 'qa-logout',
      label: 'Sign out',
      icon: LogOut,
      variant: 'danger' as const,
      onClick: onLogout,
    },
  ];

  const healthChips = [
    {
      label: 'New',
      value: orders.filter((o) => o.status === 'New').length,
      tone: 'text-[#e6cb91]',
      onClick: () => {
        setTab('orders');
        setOrderStatusFilter('New');
        setOrderPinZone('all');
      },
    },
    {
      label: 'Confirmed',
      value: orders.filter((o) => o.status === 'Confirmed').length,
      tone: 'text-[#d8c7c4]',
      onClick: () => {
        setTab('orders');
        setOrderStatusFilter('Confirmed');
        setOrderPinZone('all');
      },
    },
    {
      label: 'Packed',
      value: orders.filter((o) => o.status === 'Packed').length,
      tone: 'text-[#f2d089]',
      onClick: () => {
        setTab('orders');
        setOrderStatusFilter('Packed');
        setOrderPinZone('all');
      },
    },
    {
      label: 'Out for delivery',
      value: orders.filter((o) => o.status === 'Out for delivery').length,
      tone: 'text-[#9ec5ff]',
      onClick: () => {
        setTab('orders');
        setOrderStatusFilter('Out for delivery');
        setOrderPinZone('all');
      },
    },
    {
      label: '48-Hr Zone',
      value: expressOrdersCount,
      tone: 'text-[#7ed9a6]',
      onClick: () => {
        setTab('orders');
        setOrderStatusFilter('all');
        setOrderPinZone('express');
      },
    },
    {
      label: 'Low Stock',
      value: lowStockTotal,
      tone: lowStockTotal > 0 ? 'text-[#ff9c9c]' : 'text-[#b8a3a7]',
      onClick: () => {
        setTab('products');
        setProdStockFilter('low');
      },
    },
    {
      label: 'Open Udhar',
      value: formatINR(creditSummary.pendingBalance),
      tone: creditSummary.pendingBalance > 0 ? 'text-[#f2d089]' : 'text-[#b8a3a7]',
      onClick: () => setTab('credit_ledger'),
    },
    {
      label: 'Pending Reports',
      value: submittedReportsCount,
      tone: submittedReportsCount > 0 ? 'text-[#e6cb91]' : 'text-[#b8a3a7]',
      onClick: () => {
        setTab('reports');
        setReportFilter('Submitted');
      },
    },
  ];

  return (
    <>
      <div className={runSheetOpen ? 'print:hidden' : ''}>
        <DashboardShell
          portalLabel="Admin Panel"
          userName={user.name}
          userEmail={user.email}
          roleLabel="Owner / Admin"
          pageTitle={pageTitleMap[tab]}
          pageSubtitle="Live store, manufacturing, delivery, and team control center"
          groups={drawerGroups}
          quickActions={drawerQuickActions}
          onRefresh={() => refreshDashboard(true)}
          refreshing={refreshing}
          headerSlot={
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              {healthChips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={chip.onClick}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-[#d9b875]/20 bg-[#220914] px-2.5 py-1 text-[11px] hover:border-[#e6cb91]/60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span className="text-[#b8a3a7]">{chip.label}</span>
                  <span className={`font-semibold tabular-nums ${chip.tone}`}>{chip.value}</span>
                </button>
              ))}
            </div>
          }
          toolbarActions={
            <>
              <button
                type="button"
                onClick={() => setRunSheetOpen(true)}
                className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Run Sheet</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProdForm(BLANK_PRODUCT_FORM);
                  setShowProdForm(true);
                  setTab('products');
                }}
                className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Product</span>
              </button>
              <button
                type="button"
                onClick={() => downloadSalesCsv()}
                className="gold-button inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </>
          }
        >
      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {/* Quick Action Buttons Strip */}
          <div className="surface-card rounded-sm p-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#d9b875] mr-1">Shortcuts:</span>
            {[
              { label: `Manager Reports (${submittedReportsCount} new)`, icon: ClipboardList, action: () => setTab('reports') },
              { label: `Orders (${pendingOrdersCount} pending)`, icon: ShoppingBag, action: () => setTab('orders') },
              { label: 'Manufacturing Log', icon: Factory, action: () => setTab('manufacturing') },
              { label: 'Delivery Runs', icon: Truck, action: () => setTab('delivery_log') },
              { label: 'Profit Hub', icon: LayoutDashboard, action: () => setTab('ops_hub') },
              { label: 'Team & Admin Access', icon: ShieldCheck, action: () => setTab('staff') },
              { label: 'Coupons', icon: Tag, action: () => setTab('coupons') },
              { label: 'Print Overview', icon: Printer, action: () => window.print() },
            ].map(({ label, icon: Icon, action }) => (
              <button
                key={label}
                type="button"
                onClick={action}
                className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>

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
                    {stockAlerts.lowStock.length} running low (≤ {lowStockThreshold} pcs)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('products')}
                  className="text-xs text-[#e6cb91] underline underline-offset-4 cursor-pointer"
                >
                  Open Products &amp; Photos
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

          {/* Today's Combined Operations Pulse */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-medium text-[#fff7ec]">
                Today&apos;s Operations Pulse
              </h2>
              <span className="text-xs tabular-nums text-[#b8a3a7]">{today}</span>
            </div>
            <div className="grid gap-4 grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
              <div className="surface-card rounded-sm p-4 border-[#d9b875]/35">
                <div className="text-xs text-[#b8a3a7]">Revenue Today</div>
                <div className="mt-1 font-display text-2xl tabular-nums text-[#fff7ec]">
                  {formatINR(todayOps.totalRevenue)}
                </div>
              </div>
              <div className="surface-card rounded-sm p-4 border-[#7ed9a6]/30">
                <div className="text-xs text-[#b8a3a7]">Est. Profit Today</div>
                <div
                  className={`mt-1 font-display text-2xl tabular-nums ${
                    todayOps.totalProfit >= 0 ? 'text-[#7ed9a6]' : 'text-[#f0a8a8]'
                  }`}
                >
                  {formatINR(todayOps.totalProfit)}
                </div>
              </div>
              <div className="surface-card rounded-sm p-4">
                <div className="text-xs text-[#b8a3a7]">Cash Collected</div>
                <div className="mt-1 font-display text-2xl tabular-nums text-[#e6cb91]">
                  {formatINR(todayOps.cashCollected)}
                </div>
              </div>
              <div className="surface-card rounded-sm p-4">
                <div className="text-xs text-[#b8a3a7]">Made Today</div>
                <div className="mt-1 font-display text-2xl tabular-nums text-[#e6cb91]">
                  {todayOps.totalManufacturedUnits}
                </div>
              </div>
              <div className="surface-card rounded-sm p-4">
                <div className="text-xs text-[#b8a3a7]">Delivered / Left</div>
                <div className="mt-1 font-display text-2xl tabular-nums text-[#7ed9a6]">
                  {todayOps.totalDeliveredQty} / {todayOps.totalLeftToDeliver}
                </div>
              </div>
              <div className="surface-card rounded-sm p-4">
                <div className="text-xs text-[#b8a3a7]">New Reports</div>
                <div className="mt-1 font-display text-2xl tabular-nums text-[#e6cb91]">
                  {submittedReportsCount}
                </div>
              </div>
            </div>
          </div>

          {/* All-Time Store KPI Grid */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Total orders', value: String(summary?.totalOrders ?? orders.length) },
              { label: 'Active / pending orders', value: String(summary?.pendingOrders ?? pendingOrdersCount) },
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
              { label: 'Authorized staff', value: String(staffList.length) },
              { label: 'Authorized admins', value: String(BOOTSTRAPPED_ADMIN_EMAILS.length + adminInvites.length) },
              { label: 'Products listed', value: String(products.length) },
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

          {/* Charts + Best Sellers + Status Breakdown */}
          <SalesInsightsSection orders={orders} />

          {/* Recent Manager Reports + Live Alerts Side by Side */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="surface-card rounded-sm overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#d9b875]/16 bg-[#220914] px-5 py-3">
                <h3 className="text-sm font-medium text-[#fff7ec]">Latest Manager Reports</h3>
                <button
                  type="button"
                  onClick={() => setTab('reports')}
                  className="text-xs text-[#e6cb91] hover:underline cursor-pointer"
                >
                  View all →
                </button>
              </div>
              {managerReports.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#b8a3a7]">
                  No reports received from the Manager yet.
                </div>
              ) : (
                <div className="divide-y divide-[#d9b875]/10">
                  {managerReports.slice(0, 4).map((r) => (
                    <div key={r.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-[#fff7ec] truncate">{r.periodLabel}</div>
                        <div className="text-[#b8a3a7] tabular-nums">
                          {r.date} · {r.sentByName} · {r.status}
                        </div>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <div className="font-semibold text-[#e6cb91]">{formatINR(r.totalRevenue)}</div>
                        <div className={r.totalProfit >= 0 ? 'text-[#7ed9a6]' : 'text-[#f0a8a8]'}>
                          Profit {formatINR(r.totalProfit)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="surface-card rounded-sm overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#d9b875]/16 bg-[#220914] px-5 py-3">
                <h3 className="text-sm font-medium text-[#fff7ec]">Recent Live Alerts</h3>
                <button
                  type="button"
                  onClick={() => setTab('notifications')}
                  className="text-xs text-[#e6cb91] hover:underline cursor-pointer"
                >
                  View all →
                </button>
              </div>
              {notifications.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#b8a3a7]">
                  No recent alerts yet.
                </div>
              ) : (
                <div className="divide-y divide-[#d9b875]/10">
                  {notifications.slice(0, 4).map((n) => (
                    <div key={n.id} className="px-5 py-3 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#e6cb91]">
                          {n.type === 'manager_report'
                            ? 'Manager Report'
                            : n.type === 'order_completed'
                            ? 'Order Delivered'
                            : 'Order Activity'}
                        </span>
                        <span className="tabular-nums text-[#b8a3a7]">
                          {new Date(n.createdAt).toLocaleTimeString('en-IN')}
                        </span>
                      </div>
                      <div className="text-[#fff7ec] line-clamp-1">{n.message}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MANAGER REPORTS INBOX */}
      {tab === 'reports' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'Submitted', 'Reviewed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setReportFilter(st)}
                  className={`px-3 py-1.5 text-xs rounded-sm cursor-pointer ${
                    reportFilter === st
                      ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                      : 'border border-[#d9b875]/20 text-[#d8c7c4]'
                  }`}
                >
                  {st === 'all' ? `All (${managerReports.length})` : st}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Print</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  downloadCsvFile(`bandanas-manager-reports-${today}.csv`, buildManagerReportsCsv(filteredReports));
                  onNotify(`Exported ${filteredReports.length} manager report(s).`);
                }}
                className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {filteredReports.length === 0 ? (
            <div className="surface-card rounded-sm p-12 text-center text-sm text-[#c4b2b5]">
              No Manager reports match this filter yet. Reports sent from Staff Panel → Manager Hub
              appear here live.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredReports.map((r) => (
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

                  <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-6 text-xs">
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
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${notifications.length})` },
                  { id: 'unread', label: `Unread (${unreadCount})` },
                  { id: 'orders', label: 'Orders' },
                  { id: 'reports', label: 'Manager Reports' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setNotifFilter(f.id)}
                  className={`px-3 py-1.5 text-xs rounded-sm cursor-pointer ${
                    notifFilter === f.id
                      ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                      : 'border border-[#d9b875]/20 text-[#d8c7c4]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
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
          {filteredNotifications.length === 0 ? (
            <div className="surface-card rounded-sm p-12 text-center text-sm text-[#c4b2b5]">
              No notifications match this filter yet.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredNotifications.map((note) => (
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
                    onClick={() =>
                      setTab(note.type === 'manager_report' ? 'reports' : 'orders')
                    }
                    className="outline-button rounded-sm px-3 py-1.5 text-xs cursor-pointer self-start sm:self-center shrink-0"
                  >
                    {note.type === 'manager_report' ? 'View report' : 'View order'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* DIRECT PRODUCTION / DELIVERY / COMBINED HUB VIEWS */}
      {tab === 'manufacturing' && (
        <ManufacturerPanel
          user={user}
          products={products}
          logs={manufacturingLogs}
          onLogsChange={setManufacturingLogs}
          onNotify={onNotify}
        />
      )}

      {tab === 'delivery_log' && (
        <DeliveryLogPanel
          user={user}
          orders={orders}
          logs={deliveryLogs}
          onLogsChange={setDeliveryLogs}
          onNotify={onNotify}
        />
      )}

      {tab === 'ops_hub' && (
        <ManagerHubPanel
          orders={orders}
          manufacturingLogs={manufacturingLogs}
          deliveryLogs={deliveryLogs}
          reports={managerReports}
          onReportsChange={setManagerReports}
          onNotify={onNotify}
        />
      )}

      {tab === 'credit_ledger' && (
        <CreditLedgerPanel
          entries={creditEntries}
          isAdmin={true}
          onAdded={(entry) => setCreditEntries((prev) => [entry, ...prev])}
          onUpdated={(entry) =>
            setCreditEntries((prev) => prev.map((e) => (e.id === entry.id ? entry : e)))
          }
          onDeleted={(entryId) => setCreditEntries((prev) => prev.filter((e) => e.id !== entryId))}
          onNotify={onNotify}
        />
      )}

      {tab === 'attendance' && (
        <AttendancePanel
          records={attendanceRecords}
          onAdded={(rec) => setAttendanceRecords((prev) => [rec, ...prev])}
          onDeleted={(attId) => setAttendanceRecords((prev) => prev.filter((r) => r.id !== attId))}
          onNotify={onNotify}
        />
      )}

      {tab === 'festival_banner' && (
        <FestivalBannerEditor
          banner={festivalBanner}
          coupons={coupons}
          onSaved={onFestivalBannerChange}
          onNotify={onNotify}
        />
      )}

      {tab === 'sales' && <SalesInsightsSection orders={orders} />}

      {/* PRODUCTS & PHOTOS */}
      {tab === 'products' && (
        <div className="space-y-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <p className="text-sm text-[#c9b7ba]">
              Drag and drop an image onto any product card or click Upload photo. Syncs live via Firebase.
            </p>
            <div className="flex flex-wrap items-center gap-2 self-start">
              <button
                type="button"
                disabled={syncingSeeds}
                onClick={handleSyncStarterProducts}
                className="outline-button inline-flex items-center gap-2 rounded-sm px-4 py-2 text-xs font-medium cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{syncingSeeds ? 'Syncing…' : 'Sync 9 Starter Products'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProdForm(BLANK_PRODUCT_FORM);
                  setShowProdForm(true);
                }}
                className="gold-button inline-flex items-center gap-2 rounded-sm px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add product</span>
              </button>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${products.length})` },
                  { id: 'agarbatti', label: 'Agarbatti' },
                  { id: 'dhoop', label: 'Dhoop' },
                  { id: 'dhuno', label: 'Pink Pack' },
                  { id: 'puja', label: 'Puja' },
                ] as { id: 'all' | ProductCategory; label: string }[]
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setProdCategoryFilter(c.id)}
                  className={`px-3 py-1.5 text-xs rounded-sm cursor-pointer ${
                    prodCategoryFilter === c.id
                      ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                      : 'border border-[#d9b875]/20 text-[#d8c7c4]'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {(['all', 'low', 'out'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setProdStockFilter(st)}
                  className={`px-2.5 py-1.5 text-xs rounded-sm cursor-pointer ${
                    prodStockFilter === st
                      ? 'bg-[#d9b875] text-[#1a0710] font-semibold'
                      : 'border border-[#d9b875]/20 text-[#c9b7ba]'
                  }`}
                >
                  {st === 'all' ? 'All Stock' : st === 'low' ? 'Low Only' : 'Out of Stock'}
                </button>
              ))}
              <div className="relative w-full sm:w-56">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#b8a3a7]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  placeholder="Search products…"
                  className="field-input rounded-sm py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
            </div>
          </div>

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
                <div className="sm:col-span-2 lg:col-span-4 border-t border-[var(--line)] pt-3">
                  <div className="text-xs font-semibold text-[#e6cb91] mb-2">
                    Dukandar Wholesale (Hidden from public shoppers)
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                    <div>
                      <label htmlFor="adm-p-usp" className="block text-xs text-[#decbc8] mb-1">
                        USP per Dozen/Pack (₹)
                      </label>
                      <input
                        id="adm-p-usp"
                        type="number"
                        min="0"
                        value={prodForm.usp}
                        onChange={(e) => setProdForm((f) => ({ ...f, usp: e.target.value }))}
                        placeholder="e.g. 210"
                        className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <label htmlFor="adm-p-uspopts" className="block text-xs text-[#decbc8] mb-1">
                        Variant USP Map (MRP:USP, optional)
                      </label>
                      <input
                        id="adm-p-uspopts"
                        type="text"
                        value={prodForm.uspOptionsText}
                        onChange={(e) =>
                          setProdForm((f) => ({ ...f, uspOptionsText: e.target.value }))
                        }
                        placeholder="e.g. 10:100, 20:200, 30:300, 50:504"
                        className="field-input rounded-sm px-3 py-2 text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor="adm-p-packsz" className="block text-xs text-[#decbc8] mb-1">
                        Unit &amp; Pcs/Pack
                      </label>
                      <div className="flex gap-1.5">
                        <select
                          id="adm-p-unit"
                          aria-label="Dukandar unit"
                          value={prodForm.dukandarUnit}
                          onChange={(e) => {
                            const unit = e.target.value as 'dozen' | 'pack';
                            setProdForm((f) => ({
                              ...f,
                              dukandarUnit: unit,
                              dukandarPackSize: unit === 'dozen' ? '12' : f.dukandarPackSize || '4',
                            }));
                          }}
                          className="field-input rounded-sm px-2 py-2 text-xs"
                        >
                          <option value="dozen">Dozen</option>
                          <option value="pack">Pack</option>
                        </select>
                        <input
                          id="adm-p-packsz"
                          type="number"
                          min="1"
                          value={prodForm.dukandarPackSize}
                          onChange={(e) =>
                            setProdForm((f) => ({ ...f, dukandarPackSize: e.target.value }))
                          }
                          className="field-input w-16 rounded-sm px-2 py-2 text-sm tabular-nums"
                        />
                      </div>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-[#decbc8] pt-5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prodForm.dukandarAllowHalf}
                        onChange={(e) =>
                          setProdForm((f) => ({ ...f, dukandarAllowHalf: e.target.checked }))
                        }
                        className="accent-[var(--accent-gold)]"
                      />
                      <span>Allow half (0.5)</span>
                    </label>
                  </div>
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

          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {filteredProducts.map((product) => {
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
                        Updating…
                      </div>
                    )}
                  </div>
                  <div className="p-4 flex flex-1 flex-col gap-3">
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
                              : product.stock <= lowStockThreshold
                              ? 'font-semibold text-[#e6cb91]'
                              : ''
                          }
                        >
                          {product.stock <= 0
                            ? 'Out of stock'
                            : product.stock <= lowStockThreshold
                            ? `Low (${product.stock})`
                            : `${product.stock} in stock`}
                        </span>
                      </p>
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
                    <div className="flex flex-wrap gap-1.5">
                      {[10, 50, 100].map((delta) => (
                        <button
                          key={delta}
                          type="button"
                          disabled={isUploading}
                          onClick={() => handleQuickRestock(product, delta)}
                          className="outline-button rounded-sm px-2 py-1 text-[11px] tabular-nums cursor-pointer"
                        >
                          +{delta} stock
                        </button>
                      ))}
                    </div>
                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-2 border-t border-[#d9b875]/12">
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={() => fileInputs.current[product.id]?.click()}
                        className="gold-button inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-semibold cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>{product.image ? 'Replace photo' : 'Upload photo'}</span>
                      </button>
                      {product.image && (
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(product)}
                          className="outline-button rounded-sm px-2.5 py-1.5 text-xs cursor-pointer"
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
                              usp: product.usp !== undefined ? String(product.usp) : '',
                              uspOptionsText: product.uspOptions
                                ? Object.entries(product.uspOptions)
                                    .sort((a, b) => Number(a[0]) - Number(b[0]))
                                    .map(([k, v]) => `${k}:${v}`)
                                    .join(', ')
                                : '',
                              dukandarPackSize: String(product.dukandarPackSize ?? 12),
                              dukandarUnit: product.dukandarUnit ?? 'dozen',
                              dukandarAllowHalf: product.dukandarAllowHalf ?? true,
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
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setOrderStatusFilter('all')}
                className={`px-3 py-1.5 text-xs rounded-sm cursor-pointer ${
                  orderStatusFilter === 'all'
                    ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                    : 'border border-[#d9b875]/20 text-[#d8c7c4]'
                }`}
              >
                All ({orders.length})
              </button>
              {ORDER_STATUS_OPTIONS.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setOrderStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs rounded-sm cursor-pointer ${
                    orderStatusFilter === st
                      ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                      : 'border border-[#d9b875]/20 text-[#d8c7c4]'
                  }`}
                >
                  {st} ({orders.filter((o) => o.status === st).length})
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#b8a3a7]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search ID, buyer, phone, PIN…"
                  className="field-input rounded-sm py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
              <select
                aria-label="Filter by delivery zone"
                value={orderPinZone}
                onChange={(e) => setOrderPinZone(e.target.value as 'all' | 'express' | 'outside')}
                className="field-input rounded-sm px-2.5 py-1.5 text-xs w-auto"
              >
                <option value="all">All zones</option>
                <option value="express">48-Hr Zone</option>
                <option value="outside">Outside 48h</option>
              </select>
              <select
                aria-label="Sort orders"
                value={orderSort}
                onChange={(e) =>
                  setOrderSort(
                    e.target.value as 'newest' | 'oldest' | 'highest' | 'lowest' | 'pin'
                  )
                }
                className="field-input rounded-sm px-2.5 py-1.5 text-xs w-auto"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="highest">Highest total</option>
                <option value="lowest">Lowest total</option>
                <option value="pin">By PIN code</option>
              </select>
              <button
                type="button"
                onClick={toggleSelectVisible}
                className="outline-button rounded-sm px-2.5 py-1.5 text-xs font-medium cursor-pointer"
              >
                {filteredOrders.length > 0 &&
                filteredOrders.every((o) => selectedOrderIds.includes(o.id))
                  ? 'Deselect Visible'
                  : 'Select Visible'}
              </button>
              <button
                type="button"
                onClick={() => setOrderViewMode((m) => (m === 'list' ? 'area' : 'list'))}
                className={`inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium cursor-pointer border ${
                  orderViewMode === 'area'
                    ? 'border-[#e6cb91] bg-[#e6cb91]/15 text-[#e6cb91]'
                    : 'border-[#d9b875]/25 text-[#d8c7c4] hover:border-[#d9b875]/55'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{orderViewMode === 'area' ? 'Grouped by Area / PIN' : 'Group by Area / PIN'}</span>
              </button>
              <button
                type="button"
                onClick={() => setRunSheetOpen(true)}
                className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Print Run Sheet</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  downloadCsvFile(`bandanas-orders-${today}.csv`, buildOrdersCsv(filteredOrders));
                  onNotify(`Exported ${filteredOrders.length} order(s).`);
                }}
                className="outline-button inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>CSV</span>
              </button>
            </div>
          </div>

          {selectedOrderIds.length > 0 && (
            <div className="surface-card rounded-sm border-[#e6cb91]/40 bg-[#2a0c18] p-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#e6cb91] mr-1 tabular-nums">
                {selectedOrderIds.length} selected
              </span>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => runBulkOrderUpdate({ status: 'Packed' }, 'Marked Packed')}
                className="outline-button rounded-sm px-2.5 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-50"
              >
                Mark Packed
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() =>
                  runBulkOrderUpdate({ status: 'Out for delivery' }, 'Marked Out for delivery')
                }
                className="outline-button rounded-sm px-2.5 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-50"
              >
                Out for delivery
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => runBulkOrderUpdate({ status: 'Delivered' }, 'Marked Delivered')}
                className="gold-button rounded-sm px-2.5 py-1 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
              >
                Delivered
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => runBulkOrderUpdate({ paymentStatus: 'Paid' }, 'Marked Paid')}
                className="outline-button rounded-sm px-2.5 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-50"
              >
                Mark Paid
              </button>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={bulkAssignee}
                  onChange={(e) => setBulkAssignee(e.target.value)}
                  placeholder="Staff name…"
                  className="field-input rounded-sm px-2 py-1 text-[11px] w-32"
                />
                <button
                  type="button"
                  disabled={bulkBusy || !bulkAssignee.trim()}
                  onClick={() =>
                    runBulkOrderUpdate(
                      { assignedTo: bulkAssignee.trim() },
                      `Assigned to ${bulkAssignee.trim()}`
                    )
                  }
                  className="outline-button rounded-sm px-2.5 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                >
                  Assign
                </button>
              </div>
              <button
                type="button"
                onClick={exportSelectedOrdersCsv}
                className="outline-button inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-[11px] font-medium cursor-pointer"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedOrderIds([])}
                className="text-[11px] text-[#b8a3a7] hover:text-[#fff7ec] ml-auto cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}

          {orderViewMode === 'area' && filteredOrders.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {groupOrdersByArea(filteredOrders).map((grp) => (
                <div key={grp.key} className="surface-card rounded-sm p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-[#fff7ec]">
                        <MapPin className="h-3.5 w-3.5 text-[#e6cb91]" />
                        {grp.city}
                      </div>
                      <div className="text-[11px] font-mono text-[#e6cb91]">PIN {grp.pin}</div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="text-sm font-semibold text-[#fff7ec]">
                        {formatINR(grp.totalValue)}
                      </div>
                      <div className="text-[10px] text-[#b8a3a7]">
                        {grp.totalItems} items
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#d9b875]/15 pt-2 text-[11px]">
                    <span className="text-[#d8c7c4]">
                      {grp.orderCount} order(s) ·{' '}
                      <span className={grp.pendingCount > 0 ? 'text-[#e6cb91] font-medium' : 'text-[#7ed9a6]'}>
                        {grp.pendingCount} pending
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setOrderSearch(grp.pin === '------' ? grp.city : grp.pin);
                        setOrderViewMode('list');
                      }}
                      className="text-[#e6cb91] hover:underline cursor-pointer"
                    >
                      View route →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {filteredOrders.length === 0 ? (
            <div className="surface-card rounded-sm p-12 text-center text-sm text-[#c4b2b5]">
              No matching orders found.
            </div>
          ) : (
            orderViewMode === 'list' &&
            filteredOrders.map((order) => {
              const draft = orderDrafts[order.id] || {
                status: order.status,
                paymentStatus: order.paymentStatus,
                assignedTo: order.assignedTo,
              };
              const isCompleted = order.status === 'Delivered' || order.status === 'Cancelled';
              const isSelected = selectedOrderIds.includes(order.id);
              const pinInfo = checkPinDelivery(order.delivery.pin);
              return (
                <div
                  key={order.id}
                  className={`surface-card rounded-sm p-5 grid gap-5 lg:grid-cols-12 ${
                    isSelected ? 'border-[#e6cb91]/60 bg-[#2a0c18]/70' : ''
                  }`}
                >
                  <div className="space-y-1 lg:col-span-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="checkbox"
                        aria-label={`Select order ${order.id}`}
                        checked={isSelected}
                        onChange={() => toggleSelectOrder(order.id)}
                        className="h-3.5 w-3.5 accent-[#e6cb91] cursor-pointer"
                      />
                      <span className="tabular-nums text-sm font-semibold text-[#e6cb91]">
                        {order.id}
                      </span>
                      <button
                        type="button"
                        aria-label={`Copy order ID ${order.id}`}
                        onClick={() => copyText(order.id, `id-${order.id}`, 'order ID')}
                        className="text-[#b8a3a7] hover:text-[#e6cb91] cursor-pointer"
                      >
                        {copiedId === `id-${order.id}` ? (
                          <Check className="h-3 w-3 text-[#7ed9a6]" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                      </button>
                      <span className="text-[11px] font-medium text-[#d4c2c5]">
                        · COD · {order.status}
                      </span>
                    </div>
                    <div className="text-[11px]">
                      <span className={pinInfo.serviceable ? 'text-[#7ed9a6]' : 'text-[#b8a3a7]'}>
                        {pinInfo.serviceable ? '48h Zone' : 'Outside 48h'}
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
                    <div className="pt-2 flex flex-wrap gap-1.5">
                      {!isCompleted && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleQuickOrderStatus(order.id, 'Packed')}
                            className="outline-button rounded-sm px-2.5 py-1 text-[11px] cursor-pointer"
                          >
                            Pack
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickOrderStatus(order.id, 'Out for delivery')}
                            className="outline-button rounded-sm px-2.5 py-1 text-[11px] cursor-pointer"
                          >
                            Dispatch
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickOrderStatus(order.id, 'Delivered')}
                            className="gold-button inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                          >
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            <span>Delivered</span>
                          </button>
                        </>
                      )}
                      {onOpenInvoice && (
                        <button
                          type="button"
                          onClick={() => onOpenInvoice(order)}
                          className="outline-button inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-[11px] font-medium cursor-pointer"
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
                    <div className="flex items-center gap-1.5 tabular-nums">
                      <span>{order.delivery.phone}</span>
                      <button
                        type="button"
                        aria-label={`Copy phone for ${order.id}`}
                        onClick={() => copyText(order.delivery.phone, `ph-${order.id}`, 'phone')}
                        className="text-[#b8a3a7] hover:text-[#e6cb91] cursor-pointer"
                      >
                        {copiedId === `ph-${order.id}` ? (
                          <Check className="h-3 w-3 text-[#7ed9a6]" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    <div className="flex items-start gap-1.5">
                      <span>
                        {order.delivery.address}, {order.delivery.city}, {order.delivery.state}{' '}
                        {order.delivery.pin}
                      </span>
                      <button
                        type="button"
                        aria-label={`Copy address for ${order.id}`}
                        onClick={() =>
                          copyText(
                            `${order.delivery.address}, ${order.delivery.city}, ${order.delivery.state} ${order.delivery.pin}`,
                            `ad-${order.id}`,
                            'address'
                          )
                        }
                        className="mt-0.5 shrink-0 text-[#b8a3a7] hover:text-[#e6cb91] cursor-pointer"
                      >
                        {copiedId === `ad-${order.id}` ? (
                          <Check className="h-3 w-3 text-[#7ed9a6]" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                      </button>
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

      {/* COUPONS */}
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
                  <th className="py-3.5 px-5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#d9b875]/10">
                {stockAlertRows.map((a) => {
                  const matchedProd = products.find((p) => p.id === a.productId);
                  return (
                    <tr key={a.id}>
                      <td className="py-3 px-5 font-medium text-[#fff7ec]">{a.productName}</td>
                      <td className="py-3 px-4 tabular-nums text-[#e6cb91]">{a.contact}</td>
                      <td className="py-3 px-4 text-xs tabular-nums text-[#b8a3a7]">
                        {new Date(a.createdAt).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-5 text-right space-x-2 whitespace-nowrap">
                        {matchedProd && (
                          <button
                            type="button"
                            onClick={() => handleQuickRestock(matchedProd, 50)}
                            className="gold-button rounded-sm px-2.5 py-1 text-xs font-semibold cursor-pointer"
                          >
                            +50 Stock
                          </button>
                        )}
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
                  );
                })}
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
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'customer', 'dukandar', 'staff', 'admin'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setUserRoleFilter(r)}
                  className={`px-3 py-1.5 text-xs rounded-sm cursor-pointer capitalize ${
                    userRoleFilter === r
                      ? 'bg-[#e6cb91] text-[#1a0710] font-semibold'
                      : 'border border-[#d9b875]/20 text-[#d8c7c4]'
                  }`}
                >
                  {r === 'all' ? `All (${users.length})` : r}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#b8a3a7]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name, email, phone, shop…"
                className="field-input rounded-sm py-1.5 pl-8 pr-3 text-xs"
              />
            </div>
          </div>
          <div className="surface-card rounded-sm overflow-x-auto">
            {filteredUsers.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#c4b2b5]">
                No matching users found.
              </div>
            ) : (
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#d9b875]/16 bg-[#220914] text-xs text-[#d9b875]">
                    <th className="py-3.5 px-5 font-medium">Name</th>
                    <th className="py-3.5 px-4 font-medium">Email &amp; phone</th>
                    <th className="py-3.5 px-4 font-medium">Role</th>
                    <th className="py-3.5 px-4 font-medium">Verification</th>
                    <th className="py-3.5 px-4 font-medium text-right">Orders</th>
                    <th className="py-3.5 px-5 font-medium text-right">Spent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#d9b875]/10">
                  {filteredUsers.map((u) => (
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
            )}
          </div>
        </div>
      )}

      {/* SETTINGS & SYNC */}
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
              Orders, Dukan USP accounts, reviews, production logs, delivery runs, reports, and
              products sync live across every phone and computer through Firebase Cloud Firestore.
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
              <div className="flex items-center justify-between border-b border-[#d9b875]/10 pb-2">
                <span>Primary Owners</span>
                <span className="text-[#e6cb91] text-right">
                  {BOOTSTRAPPED_ADMIN_EMAILS.join(', ')}
                </span>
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
        </DashboardShell>
      </div>
      <DeliveryRunSheetModal
        open={runSheetOpen}
        orders={
          selectedOrderIds.length > 0
            ? filteredOrders.filter((o) => selectedOrderIds.includes(o.id))
            : filteredOrders
        }
        onClose={() => setRunSheetOpen(false)}
      />
    </>
  );
}
