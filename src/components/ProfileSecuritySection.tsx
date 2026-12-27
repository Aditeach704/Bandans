import { useEffect, useState, type FormEvent } from 'react';
import { Lock, MapPin, Save, UserCheck } from 'lucide-react';
import type { UserAddress, UserProfile } from '../types';
import { updateMyProfile } from '../utils/api';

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

      <div className="surface-card rounded-xl p-6 space-y-4 h-fit">
        <div className="flex items-center gap-2.5 border-b border-[var(--line)] pb-3">
          <Lock size={18} className="text-[var(--accent)]" aria-hidden="true" />
          <div>
            <h2 className="font-display text-2xl font-medium text-[var(--ink-primary)]">
              Account Security
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">Protected by Google Sign-In</p>
          </div>
        </div>
        <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
          Your sign-in for <strong className="text-[var(--ink-primary)]">{user.email}</strong> is
          managed directly through your Google Account. To change your password or enable two-step
          verification, update your settings in Google Account Security.
        </p>
      </div>
    </div>
  );
}
