import { useEffect, useState, type FormEvent } from 'react';
import { Lock, MapPin, Save, UserCheck } from 'lucide-react';
import type { UserAddress, UserProfile } from '../types';
import { changeMyPassword, updateMyProfile } from '../utils/api';

interface ProfileSecuritySectionProps {
  user: UserProfile;
  showAddress?: boolean;
  onUserUpdated: (user: UserProfile) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const EMPTY_ADDRESS: UserAddress = {
  address: '',
  city: '',
  state: 'West Bengal',
  pin: '',
  landmark: '',
};

export function ProfileSecuritySection({
  user,
  showAddress = false,
  onUserUpdated,
  onNotify,
}: ProfileSecuritySectionProps) {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [addr, setAddr] = useState<UserAddress>(user.defaultAddress || EMPTY_ADDRESS);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    setName(user.name);
    setPhone(user.phone);
    setAddr(user.defaultAddress || EMPTY_ADDRESS);
  }, [user]);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      onNotify('Name must be at least 2 characters.', true);
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await updateMyProfile({
        name: trimmedName,
        phone: phone.trim(),
        ...(showAddress
          ? {
              defaultAddress: {
                address: addr.address.trim(),
                city: addr.city.trim(),
                state: addr.state.trim() || 'West Bengal',
                pin: addr.pin.trim(),
                landmark: addr.landmark.trim(),
              },
            }
          : {}),
      });
      onUserUpdated(updated);
      onNotify('Profile details saved.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update profile.', true);
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (!currentPassword) {
      onNotify('Enter your current password.', true);
      return;
    }
    if (newPassword.length < 8) {
      onNotify('New password must be at least 8 characters long.', true);
      return;
    }
    if (newPassword !== confirmPassword) {
      onNotify('New password and confirmation do not match.', true);
      return;
    }

    setSavingPassword(true);
    try {
      const res = await changeMyPassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onNotify(res.notice || 'Password updated successfully.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update password.', true);
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <form onSubmit={handleSaveProfile} className="surface-card rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2.5 border-b border-[var(--line)] pb-3">
          <UserCheck size={18} className="text-[var(--accent)]" aria-hidden="true" />
          <div>
            <h2 className="font-display text-2xl font-medium text-[var(--ink-primary)]">
              Profile Details
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              {user.email} · <span className="capitalize">{user.role}</span> account
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[var(--ink-secondary)]">Full name</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="field-input rounded-lg px-3.5 py-2.5 text-sm"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[var(--ink-secondary)]">Phone number</span>
            <input
              type="tel"
              maxLength={20}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="field-input rounded-lg px-3.5 py-2.5 text-sm"
              placeholder="10-digit mobile number"
            />
          </label>
        </div>

        {showAddress && (
          <div className="space-y-3 pt-2 border-t border-[var(--line)]">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]">
              <MapPin size={14} className="text-[var(--accent)]" aria-hidden="true" />
              <span>Default delivery address</span>
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-[var(--ink-muted)]">Street address</span>
              <input
                type="text"
                value={addr.address}
                onChange={(e) => setAddr((prev) => ({ ...prev, address: e.target.value }))}
                className="field-input rounded-lg px-3.5 py-2.5 text-sm"
                placeholder="House / flat no., lane, area"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-[var(--ink-muted)]">City</span>
                <input
                  type="text"
                  value={addr.city}
                  onChange={(e) => setAddr((prev) => ({ ...prev, city: e.target.value }))}
                  className="field-input rounded-lg px-3.5 py-2.5 text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[var(--ink-muted)]">State</span>
                <input
                  type="text"
                  value={addr.state}
                  onChange={(e) => setAddr((prev) => ({ ...prev, state: e.target.value }))}
                  className="field-input rounded-lg px-3.5 py-2.5 text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[var(--ink-muted)]">PIN code</span>
                <input
                  type="text"
                  maxLength={6}
                  value={addr.pin}
                  onChange={(e) =>
                    setAddr((prev) => ({
                      ...prev,
                      pin: e.target.value.replace(/\D/g, '').slice(0, 6),
                    }))
                  }
                  className="field-input rounded-lg px-3.5 py-2.5 text-sm tabular-nums"
                  placeholder="712124"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-[var(--ink-muted)]">Landmark (optional)</span>
              <input
                type="text"
                value={addr.landmark}
                onChange={(e) => setAddr((prev) => ({ ...prev, landmark: e.target.value }))}
                className="field-input rounded-lg px-3.5 py-2.5 text-sm"
              />
            </label>
          </div>
        )}

        <div className="pt-1">
          <button
            type="submit"
            disabled={savingProfile}
            className="gold-button inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium cursor-pointer"
          >
            <Save size={15} aria-hidden="true" />
            <span>{savingProfile ? 'Saving...' : 'Save profile'}</span>
          </button>
        </div>
      </form>

      <form onSubmit={handleChangePassword} className="surface-card rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2.5 border-b border-[var(--line)] pb-3">
          <Lock size={18} className="text-[var(--accent)]" aria-hidden="true" />
          <div>
            <h2 className="font-display text-2xl font-medium text-[var(--ink-primary)]">
              Account Security
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Update your password. Other signed-in devices will be signed out.
            </p>
          </div>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-[var(--ink-secondary)]">Current password</span>
          <input
            type="password"
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="field-input rounded-lg px-3.5 py-2.5 text-sm"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-[var(--ink-secondary)]">
            New password (min 8 characters)
          </span>
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="field-input rounded-lg px-3.5 py-2.5 text-sm"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-[var(--ink-secondary)]">
            Confirm new password
          </span>
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="field-input rounded-lg px-3.5 py-2.5 text-sm"
          />
        </label>

        <div className="pt-1">
          <button
            type="submit"
            disabled={savingPassword}
            className="gold-button inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium cursor-pointer"
          >
            <Lock size={15} aria-hidden="true" />
            <span>{savingPassword ? 'Updating...' : 'Update password'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
