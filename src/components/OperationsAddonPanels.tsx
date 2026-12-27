import { useMemo, useState, type FormEvent } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  Download,
  Megaphone,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import type {
  AttendanceRecord,
  AttendanceRole,
  AttendanceStatus,
  Coupon,
  CreditLedgerEntry,
  CreditStatus,
  FestivalBanner,
} from '../types';
import {
  addAttendanceRecord,
  addCreditEntry,
  deleteAttendanceRecord,
  deleteCreditEntry,
  recordCreditPayment,
  saveFestivalBanner,
} from '../utils/api';
import {
  buildAttendanceCsv,
  buildCreditLedgerCsv,
  computeAttendanceSummary,
  computeAttendanceWage,
  computeCreditSummary,
  downloadCsvFile,
  getTodayIsoDate,
} from '../utils/operationsLogic';
import { formatINR } from '../utils/storeLogic';

/* -------------------------------------------------------------------------- */
/* #1 — Dukan Credit / Udhar Ledger Panel                                     */
/* -------------------------------------------------------------------------- */

interface CreditLedgerPanelProps {
  entries: CreditLedgerEntry[];
  isAdmin: boolean;
  onAdded: (entry: CreditLedgerEntry) => void;
  onUpdated: (entry: CreditLedgerEntry) => void;
  onDeleted: (entryId: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function CreditLedgerPanel({
  entries,
  isAdmin,
  onAdded,
  onUpdated,
  onDeleted,
  onNotify,
}: CreditLedgerPanelProps) {
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [orderId, setOrderId] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [paidAmount, setPaidAmount] = useState('0');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'all' | CreditStatus>('all');
  const [search, setSearch] = useState('');
  const [customPayMap, setCustomPayMap] = useState<Record<string, string>>({});

  const summary = useMemo(() => computeCreditSummary(entries), [entries]);
  const todayIso = getTodayIsoDate();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (!q) return true;
      return (
        e.shopName.toLowerCase().includes(q) ||
        e.ownerName.toLowerCase().includes(q) ||
        e.phone.toLowerCase().includes(q) ||
        (e.orderId || '').toLowerCase().includes(q)
      );
    });
  }, [entries, statusFilter, search]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!shopName.trim()) {
      onNotify('Enter shop name.', true);
      return;
    }
    setSaving(true);
    try {
      const created = await addCreditEntry({
        shopName,
        ownerName: ownerName || shopName,
        phone,
        orderId: orderId || undefined,
        totalAmount: Number(totalAmount),
        paidAmount: Number(paidAmount) || 0,
        dueDate: dueDate || undefined,
        notes,
      });
      onAdded(created);
      setShopName('');
      setOwnerName('');
      setPhone('');
      setOrderId('');
      setTotalAmount('');
      setPaidAmount('0');
      setDueDate('');
      setNotes('');
      onNotify(`Saved udhar entry ${created.id} for ${created.shopName}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save ledger entry.', true);
    } finally {
      setSaving(false);
    }
  };

  const handlePayment = async (entry: CreditLedgerEntry, amount: number) => {
    if (amount <= 0) {
      onNotify('Enter a payment amount greater than ₹0.', true);
      return;
    }
    try {
      const updated = await recordCreditPayment(entry.id, amount);
      onUpdated(updated);
      setCustomPayMap((prev) => ({ ...prev, [entry.id]: '' }));
      onNotify(
        updated.status === 'Settled'
          ? `${entry.shopName} balance settled.`
          : `Recorded ${formatINR(amount)} payment for ${entry.shopName}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not record payment.', true);
    }
  };

  const handleDelete = async (entry: CreditLedgerEntry) => {
    try {
      await deleteCreditEntry(entry.id);
      onDeleted(entry.id);
      onNotify(`Removed ledger entry ${entry.id}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not remove entry.', true);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] p-4">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            Total Credit Billed
          </div>
          <div className="mt-2 font-display text-2xl font-semibold text-[var(--ink-primary)] tabular-nums">
            {formatINR(summary.totalBilled)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--ink-muted)]">
            {entries.length} ledger entries
          </div>
        </div>
        <div className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] p-4">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            Total Collected
          </div>
          <div className="mt-2 font-display text-2xl font-semibold text-emerald-500 tabular-nums">
            {formatINR(summary.totalPaid)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--ink-muted)]">
            {summary.settledCount} settled
          </div>
        </div>
        <div className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] p-4">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            Pending Balance
          </div>
          <div className="mt-2 font-display text-2xl font-semibold text-amber-500 tabular-nums">
            {formatINR(summary.pendingBalance)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--ink-muted)]">
            {summary.pendingCount + summary.partialCount} open accounts
          </div>
        </div>
        <div className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] p-4">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            Overdue Follow-ups
          </div>
          <div className="mt-2 font-display text-2xl font-semibold text-[var(--ink-primary)] tabular-nums">
            {summary.overdueCount}
          </div>
          <div className="mt-1 text-[11px] text-[var(--ink-muted)]">
            Past due date with balance
          </div>
        </div>
      </div>

      <form
        onSubmit={handleCreate}
        className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              Add Dukan Credit / Udhar Entry
            </h3>
          </div>
          <button
            type="button"
            onClick={() => downloadCsvFile(`bandanas-credit-ledger-${todayIso}.csv`, buildCreditLedgerCsv(entries))}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--line)] px-3 py-1.5 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--line-strong)] hover:text-[var(--ink-primary)]"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            type="text"
            required
            placeholder="Shop / Dukan Name *"
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
          <input
            type="text"
            placeholder="Shopkeeper Name"
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
          <input
            type="tel"
            placeholder="Phone Number"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
          <input
            type="text"
            placeholder="Order ID (optional)"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
          <input
            type="number"
            required
            min="1"
            step="0.01"
            placeholder="Total Bill Amount (₹) *"
            value={totalAmount}
            onChange={(e) => setTotalAmount(e.target.value)}
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
          <input
            type="number"
            min="0"
            step="0.01"
            placeholder="Advance Paid (₹)"
            value={paidAmount}
            onChange={(e) => setPaidAmount(e.target.value)}
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            aria-label="Due date"
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
          <input
            type="text"
            placeholder="Notes (items, terms)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-sm bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] hover:opacity-90 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          {saving ? 'Saving…' : 'Add Credit Entry'}
        </button>
      </form>

      <div className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
            <input
              type="text"
              placeholder="Search shop, owner, phone, or order ID…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] py-2 pl-9 pr-3 text-xs text-[var(--ink-primary)]"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'Pending', 'Partial', 'Settled'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-sm border px-3 py-1.5 text-[11px] font-medium ${
                  statusFilter === st
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {st === 'all' ? 'All' : st}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--ink-muted)]">
            No credit ledger entries match your filter.
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((entry) => {
              const isOverdue = Boolean(
                entry.balance > 0 && entry.dueDate && entry.dueDate < todayIso
              );
              const customVal = customPayMap[entry.id] || '';
              return (
                <div
                  key={entry.id}
                  className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--ink-primary)]">
                          {entry.shopName}
                        </span>
                        <span
                          className={`rounded-sm px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] ${
                            entry.status === 'Settled'
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : entry.status === 'Partial'
                              ? 'bg-amber-500/15 text-amber-500'
                              : 'bg-rose-500/15 text-rose-500'
                          }`}
                        >
                          {entry.status}
                        </span>
                        {isOverdue && (
                          <span className="rounded-sm bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-rose-400">
                            Overdue
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-[11px] text-[var(--ink-secondary)]">
                        {entry.ownerName}
                        {entry.phone ? ` · ${entry.phone}` : ''}
                        {entry.orderId ? ` · Order ${entry.orderId}` : ''}
                        {entry.dueDate ? ` · Due ${entry.dueDate}` : ''}
                      </div>
                      {entry.notes && (
                        <div className="mt-1 text-[11px] text-[var(--ink-muted)]">{entry.notes}</div>
                      )}
                    </div>

                    <div className="text-right tabular-nums">
                      <div className="text-xs text-[var(--ink-muted)]">
                        Total {formatINR(entry.totalAmount)} · Paid {formatINR(entry.paidAmount)}
                      </div>
                      <div className="mt-0.5 font-display text-lg font-semibold text-[var(--ink-primary)]">
                        Due: {formatINR(entry.balance)}
                      </div>
                    </div>
                  </div>

                  {entry.balance > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handlePayment(entry, Math.min(100, entry.balance))}
                          className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)]"
                        >
                          +₹100
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePayment(entry, Math.min(500, entry.balance))}
                          className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)]"
                        >
                          +₹500
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePayment(entry, entry.balance)}
                          className="rounded-sm bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90"
                        >
                          Mark Settled
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="1"
                          max={entry.balance}
                          placeholder="Custom ₹"
                          value={customVal}
                          onChange={(e) =>
                            setCustomPayMap((prev) => ({ ...prev, [entry.id]: e.target.value }))
                          }
                          className="w-24 rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--ink-primary)]"
                        />
                        <button
                          type="button"
                          onClick={() => handlePayment(entry, Number(customVal))}
                          className="rounded-sm border border-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                        >
                          Record
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDelete(entry)}
                            aria-label="Delete credit entry"
                            className="rounded-sm border border-[var(--line)] p-1 text-[var(--ink-muted)] hover:border-rose-500/40 hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {entry.balance <= 0 && isAdmin && (
                    <div className="flex justify-end border-t border-[var(--line)] pt-2">
                      <button
                        type="button"
                        onClick={() => handleDelete(entry)}
                        className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)] hover:text-rose-500"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* #4 — Staff Attendance & Daily Wages Panel                                  */
/* -------------------------------------------------------------------------- */

interface AttendancePanelProps {
  records: AttendanceRecord[];
  onAdded: (rec: AttendanceRecord) => void;
  onDeleted: (attId: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AttendancePanel({
  records,
  onAdded,
  onDeleted,
  onNotify,
}: AttendancePanelProps) {
  const todayIso = getTodayIsoDate();
  const [date, setDate] = useState(todayIso);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [role, setRole] = useState<AttendanceRole>('manufacturer');
  const [status, setStatus] = useState<AttendanceStatus>('Present');
  const [dailyWage, setDailyWage] = useState('350');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [filterDate, setFilterDate] = useState('');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (filterDate && r.date !== filterDate) return false;
      if (!q) return true;
      return (
        r.staffName.toLowerCase().includes(q) ||
        r.staffEmail.toLowerCase().includes(q) ||
        r.role.toLowerCase().includes(q)
      );
    });
  }, [records, filterDate, search]);

  const summary = useMemo(() => computeAttendanceSummary(filtered), [filtered]);
  const previewPayable = computeAttendanceWage(status, Number(dailyWage) || 0);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!staffName.trim()) {
      onNotify('Enter worker / staff name.', true);
      return;
    }
    setSaving(true);
    try {
      const created = await addAttendanceRecord({
        date,
        staffName,
        staffEmail,
        role,
        status,
        dailyWage: Number(dailyWage) || 0,
        notes,
      });
      onAdded(created);
      setStaffName('');
      setStaffEmail('');
      setNotes('');
      onNotify(`Marked ${created.staffName} as ${created.status} (${formatINR(created.payableAmount)}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save attendance.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (attId: string) => {
    try {
      await deleteAttendanceRecord(attId);
      onDeleted(attId);
      onNotify('Attendance entry deleted.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete entry.', true);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] p-4">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            Present Days
          </div>
          <div className="mt-2 font-display text-2xl font-semibold text-emerald-500 tabular-nums">
            {summary.presentCount}
          </div>
        </div>
        <div className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] p-4">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            Half-Days
          </div>
          <div className="mt-2 font-display text-2xl font-semibold text-amber-500 tabular-nums">
            {summary.halfDayCount}
          </div>
        </div>
        <div className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] p-4">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            Absent Days
          </div>
          <div className="mt-2 font-display text-2xl font-semibold text-rose-500 tabular-nums">
            {summary.absentCount}
          </div>
        </div>
        <div className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] p-4">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            Wages Payable
          </div>
          <div className="mt-2 font-display text-2xl font-semibold text-[var(--ink-primary)] tabular-nums">
            {formatINR(summary.totalPayable)}
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarCheck className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              Mark Daily Attendance & Wage
            </h3>
          </div>
          <button
            type="button"
            onClick={() => downloadCsvFile(`bandanas-attendance-${todayIso}.csv`, buildAttendanceCsv(filtered))}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--line)] px-3 py-1.5 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--line-strong)] hover:text-[var(--ink-primary)]"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
          <input
            type="text"
            required
            placeholder="Staff / Worker Name *"
            value={staffName}
            onChange={(e) => setStaffName(e.target.value)}
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
          <input
            type="email"
            placeholder="Email (optional)"
            value={staffEmail}
            onChange={(e) => setStaffEmail(e.target.value)}
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as AttendanceRole)}
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          >
            <option value="manufacturer">Manufacturer</option>
            <option value="delivery">Delivery</option>
            <option value="manager">Manager</option>
            <option value="other">Other Helper</option>
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          >
            <option value="Present">Present (100%)</option>
            <option value="Half-day">Half-day (50%)</option>
            <option value="Absent">Absent (0%)</option>
          </select>
          <input
            type="number"
            min="0"
            placeholder="Daily Wage (₹)"
            value={dailyWage}
            onChange={(e) => setDailyWage(e.target.value)}
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
          <input
            type="text"
            placeholder="Notes (shift, overtime)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)] sm:col-span-2"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[var(--ink-secondary)]">
            Calculated payable wage:{' '}
            <strong className="text-[var(--ink-primary)] tabular-nums">
              {formatINR(previewPayable)}
            </strong>
          </span>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-sm bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] hover:opacity-90 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            {saving ? 'Saving…' : 'Save Attendance'}
          </button>
        </div>
      </form>

      <div className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
            <input
              type="text"
              placeholder="Filter by staff name or role…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] py-2 pl-9 pr-3 text-xs text-[var(--ink-primary)]"
            />
          </div>
          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
          />
          {filterDate && (
            <button
              type="button"
              onClick={() => setFilterDate('')}
              className="text-[11px] font-medium text-[var(--accent)] hover:underline"
            >
              Show All Dates
            </button>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--ink-muted)]">
            No attendance records found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Staff</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3 text-right">Daily</th>
                  <th className="py-2 pr-3 text-right">Payable</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((rec) => (
                  <tr key={rec.id} className="border-b border-[var(--line)]/60">
                    <td className="py-2.5 pr-3 tabular-nums text-[var(--ink-secondary)]">
                      {rec.date}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-[var(--ink-primary)]">{rec.staffName}</div>
                      {rec.notes && (
                        <div className="text-[10px] text-[var(--ink-muted)]">{rec.notes}</div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 capitalize text-[var(--ink-secondary)]">{rec.role}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`rounded-sm px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          rec.status === 'Present'
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : rec.status === 'Half-day'
                            ? 'bg-amber-500/15 text-amber-500'
                            : 'bg-rose-500/15 text-rose-500'
                        }`}
                      >
                        {rec.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--ink-muted)]">
                      {formatINR(rec.dailyWage)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-semibold tabular-nums text-[var(--ink-primary)]">
                      {formatINR(rec.payableAmount)}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(rec.id)}
                        aria-label="Delete attendance record"
                        className="rounded-sm p-1 text-[var(--ink-muted)] hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* #8 — Festival Banner & Announcement Bar Editor (Admin)                     */
/* -------------------------------------------------------------------------- */

interface FestivalBannerEditorProps {
  banner: FestivalBanner;
  coupons: Coupon[];
  onSaved: (next: FestivalBanner) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const BANNER_PRESETS: Array<Omit<FestivalBanner, 'enabled' | 'updatedAt'>> = [
  {
    badge: 'Durga Puja Special',
    title: 'Festive Agarbatti & Dhuno Collection',
    subtitle: 'Order sacred incense & dhuno packs now — 48-hour delivery and Free Shipping.',
    couponCode: 'PUJA10',
    ctaLabel: 'Shop Now',
  },
  {
    badge: 'Diwali Offer',
    title: 'Light Up Every Evening With Pure Fragrance',
    subtitle: 'Special festive offers on agarbatti & dhoop packs.',
    couponCode: 'FESTIVAL20',
    ctaLabel: 'Explore Now',
  },
  {
    badge: 'Kali Puja',
    title: 'Fresh Batch Dhuno & Agarbatti Ready',
    subtitle: 'Direct from Bhadreswar factory with Cash on Delivery.',
    couponCode: 'FESTIVE10',
    ctaLabel: 'Explore Now',
  },
];

export function FestivalBannerEditor({
  banner,
  coupons,
  onSaved,
  onNotify,
}: FestivalBannerEditorProps) {
  const [draft, setDraft] = useState<FestivalBanner>(banner);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const saved = await saveFestivalBanner(draft);
      setDraft(saved);
      onSaved(saved);
      onNotify(
        saved.enabled
          ? 'Festival announcement banner is now live on the storefront.'
          : 'Festival banner saved (currently hidden).'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save banner.', true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Preview */}
      <div className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">Storefront Preview</h3>
          </div>
          <span
            className={`text-[11px] font-semibold uppercase tracking-[0.1em] ${
              draft.enabled ? 'text-emerald-500' : 'text-[var(--ink-muted)]'
            }`}
          >
            {draft.enabled ? 'Visible to shoppers' : 'Hidden'}
          </span>
        </div>

        <div className="rounded-sm border border-[#e3c27a]/35 bg-[#1b150e] px-5 py-4 text-[#f5efe6] flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            {draft.badge && (
              <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#e3c27a]">
                {draft.badge}
              </div>
            )}
            <div className="font-display text-lg font-medium">
              {draft.title || 'Your festival headline appears here'}
            </div>
            {draft.subtitle && <div className="text-xs text-[#f5efe6]/75">{draft.subtitle}</div>}
          </div>
          <div className="flex items-center gap-3">
            {draft.couponCode && (
              <span className="rounded-sm border border-dashed border-[#e3c27a]/60 px-2.5 py-1 text-[11px] font-mono font-semibold text-[#e3c27a]">
                CODE: {draft.couponCode}
              </span>
            )}
            <span className="rounded-sm bg-[#e3c27a] px-3.5 py-2 text-[11px] font-semibold text-[#16110b]">
              {draft.ctaLabel || 'Shop Now'}
            </span>
          </div>
        </div>
      </div>

      {/* Editor Form */}
      <form
        onSubmit={handleSave}
        className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              Edit Festival Announcement Bar
            </h3>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--ink-primary)]">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => setDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Show banner on homepage
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-[var(--ink-muted)]">Quick presets:</span>
          {BANNER_PRESETS.map((preset) => (
            <button
              key={preset.badge}
              type="button"
              onClick={() => setDraft((prev) => ({ ...prev, ...preset }))}
              className="rounded-sm border border-[var(--line)] px-2.5 py-1 text-[11px] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)]"
            >
              {preset.badge}
            </button>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--ink-secondary)]">Badge Text</label>
            <input
              type="text"
              maxLength={40}
              value={draft.badge}
              onChange={(e) => setDraft((prev) => ({ ...prev, badge: e.target.value }))}
              placeholder="Durga Puja Special"
              className="w-full rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--ink-secondary)]">CTA Button Label</label>
            <input
              type="text"
              maxLength={40}
              value={draft.ctaLabel}
              onChange={(e) => setDraft((prev) => ({ ...prev, ctaLabel: e.target.value }))}
              placeholder="Shop Now"
              className="w-full rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <label className="text-[11px] font-medium text-[var(--ink-secondary)]">Headline</label>
            <input
              type="text"
              maxLength={120}
              required
              value={draft.title}
              onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="Festive Agarbatti & Dhuno Collection Live"
              className="w-full rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <label className="text-[11px] font-medium text-[var(--ink-secondary)]">Subtitle</label>
            <input
              type="text"
              maxLength={240}
              value={draft.subtitle}
              onChange={(e) => setDraft((prev) => ({ ...prev, subtitle: e.target.value }))}
              placeholder="Save more on sacred incense, dhuno, and gift bundles with 48-hour delivery."
              className="w-full rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--ink-secondary)]">
              Promo Code (optional)
            </label>
            <input
              type="text"
              maxLength={24}
              value={draft.couponCode}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, couponCode: e.target.value.toUpperCase() }))
              }
              placeholder="PUJA15"
              className="w-full rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-xs uppercase text-[var(--ink-primary)]"
            />
          </div>
          {coupons.length > 0 && (
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--ink-secondary)]">
                Pick active coupon
              </label>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) setDraft((prev) => ({ ...prev, couponCode: e.target.value }));
                }}
                className="w-full rounded-sm border border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)]"
              >
                <option value="">Choose a coupon…</option>
                {coupons
                  .filter((c) => c.active)
                  .map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.title}
                    </option>
                  ))}
              </select>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-sm bg-[var(--btn-primary-bg)] px-5 py-2.5 text-xs font-semibold text-[var(--btn-primary-fg)] hover:opacity-90 disabled:opacity-50"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {saving ? 'Saving…' : 'Save Festival Banner'}
        </button>
      </form>
    </div>
  );
}
