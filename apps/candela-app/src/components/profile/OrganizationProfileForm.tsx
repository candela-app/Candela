'use client';

import { FormEvent, useEffect, useState } from 'react';
import {
  ORGANIZATION_TYPE_OPTIONS,
  PROFILE_COUNTRY_OPTIONS,
  describeMissingFields,
  type MeProfileResponse,
  type OrganizationIdentityProfile,
} from '@candela/shared';
import { ApiError, api, deleteOrganizationLogo, uploadOrganizationLogo } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { EmptyCard } from '@/components/admin/AdminUi';
import { Skeleton } from '@/components/common/Skeleton';
import { FloatingLabelInput } from '@/components/ui/FloatingLabelInput';
import { FloatingLabelSelect } from '@/components/ui/FloatingLabelSelect';
import { clearProfilePromptDismiss } from '@/lib/profile-prompt';
import { useAuth } from '@/lib/auth-context';
import { useLoad } from '@/lib/use-load';
import { Facts, Initials } from '@/components/super-admin/SuperAdminUi';
import { Locked, OlderData, isOlder } from '@/components/super-admin/Loaded';
import styles from '@/components/doctor/DoctorDashboard.module.css';

type Draft = {
  name: string;
  contactEmail: string;
  organizationType: string;
  contactPhone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  country: string;
  website: string;
  licenseNumber: string;
};

function fromProfile(p: OrganizationIdentityProfile): Draft {
  return {
    name: p.name || '',
    contactEmail: p.contactEmail || '',
    organizationType: p.organizationType || '',
    contactPhone: p.contactPhone || '',
    addressLine1: p.addressLine1 || '',
    addressLine2: p.addressLine2 || '',
    city: p.city || '',
    state: p.state || '',
    country: p.country || '',
    website: p.website || '',
    licenseNumber: p.licenseNumber || '',
  };
}

const countryName = (code: string | null | undefined) =>
  PROFILE_COUNTRY_OPTIONS.find(({ value }) => value === code)?.label ?? code;

/** What the hospital has given, first as a card to read. The form opens from there. */
export function OrganizationProfileForm({ organizationId }: { organizationId?: string }) {
  const toast = useToast();
  const { session } = useAuth();
  const knownId = organizationId || session?.user.organizationId || '';
  const meLoad = useLoad<MeProfileResponse>(knownId ? null : '/api/me/profile');
  const orgId = knownId || (meLoad.data?.role === 'admin' ? meLoad.data.organizationId ?? '' : '');
  const load = useLoad<OrganizationIdentityProfile>(orgId ? `/api/organizations/${orgId}/profile` : null, {
    fallback: 'Could not load organisation',
  });
  const [profile, setProfile] = useState<OrganizationIdentityProfile | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState('');
  const [logoBusy, setLogoBusy] = useState(false);
  const [otherCountry, setOtherCountry] = useState(false);

  // The form stays locked until the newest data is there, so this never replaces an edit.
  useEffect(() => {
    if (!load.data) return;
    setProfile(load.data);
    setDraft(fromProfile(load.data));
  }, [load.data]);

  /** After a logo change: refresh the saved profile but keep unsaved edits in the form. */
  async function refreshProfile() {
    setProfile(await api<OrganizationIdentityProfile>(`/api/organizations/${orgId}/profile`));
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!draft || !orgId) return;
    setSaving(true);
    setError('');
    try {
      const updated = await api<OrganizationIdentityProfile>(`/api/organizations/${orgId}/profile`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: draft.name.trim(),
          contactEmail: draft.contactEmail.trim() || null,
          organizationType: draft.organizationType || null,
          contactPhone: draft.contactPhone.trim() || null,
          addressLine1: draft.addressLine1.trim() || null,
          addressLine2: draft.addressLine2.trim() || null,
          city: draft.city.trim() || null,
          state: draft.state.trim() || null,
          country: draft.country || null,
          website: draft.website.trim() || null,
          licenseNumber: draft.licenseNumber.trim() || null,
        }),
      });
      setProfile(updated);
      setDraft(fromProfile(updated));
      setEditing(false);
      toast.success('Organisation profile saved');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not save organisation profile';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function onComplete() {
    if (!orgId) return;
    setCompleting(true);
    try {
      const updated = await api<OrganizationIdentityProfile>(`/api/organizations/${orgId}/profile/complete`, {
        method: 'POST',
      });
      setProfile(updated);
      setDraft(fromProfile(updated));
      if (session?.user.id) clearProfilePromptDismiss(session.user.id);
      toast.success('Organisation profile completed');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not complete organisation profile';
      setError(msg);
      toast.error(msg);
    } finally {
      setCompleting(false);
    }
  }

  if (!draft || !profile || !load.data) {
    const problem = orgId ? load.error : !meLoad.loading ? meLoad.error || 'No organisation assigned' : '';
    return problem ? (
      <EmptyCard>{problem}</EmptyCard>
    ) : (
      <div role="status" aria-label="Loading">
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const listedCountry = PROFILE_COUNTRY_OPTIONS.some((c) => c.value !== 'other' && c.value === draft.country);
  const showCountryCode = !listedCountry && (otherCountry || draft.country !== '');
  const missing = profile.completion.missingFields;
  const hasUnsavedChanges = JSON.stringify(draft) !== JSON.stringify(fromProfile(profile));

  return (
    <>
      <OlderData load={load} />
      <Locked when={isOlder(load)}>
      {editing ? (
    <form onSubmit={onSave} className="flex max-w-[720px] flex-col gap-[18px] lg:gap-[22px]">
      <section className={`${styles.card} p-4 sm:p-6`}>
        <h2 className="text-[16px] font-semibold">Details</h2>
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <FloatingLabelInput
            scale="golden"
            label="Organisation name"
            value={draft.name}
            onChange={(v) => setDraft({ ...draft, name: v })}
          />
          <FloatingLabelInput
            scale="golden"
            label="Contact email"
            value={draft.contactEmail}
            onChange={(v) => setDraft({ ...draft, contactEmail: v })}
          />
          <FloatingLabelSelect
            label="Organisation type"
            value={draft.organizationType}
            onChange={(v) => setDraft({ ...draft, organizationType: v })}
            options={ORGANIZATION_TYPE_OPTIONS}
          />
          <FloatingLabelInput
            scale="golden"
            label="Licence number (optional)"
            value={draft.licenseNumber}
            onChange={(v) => setDraft({ ...draft, licenseNumber: v })}
          />
          <FloatingLabelInput
            scale="golden"
            label="Contact phone"
            value={draft.contactPhone}
            onChange={(v) => setDraft({ ...draft, contactPhone: v })}
          />
          <FloatingLabelInput
            scale="golden"
            label="Website (https, optional)"
            value={draft.website}
            onChange={(v) => setDraft({ ...draft, website: v })}
          />
        </div>
      </section>

      <section className={`${styles.card} p-4 sm:p-6`}>
        <h2 className="text-[16px] font-semibold">Address</h2>
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <FloatingLabelInput
            scale="golden"
            label="Address line 1"
            value={draft.addressLine1}
            onChange={(v) => setDraft({ ...draft, addressLine1: v })}
            className="md:col-span-2"
          />
          <FloatingLabelInput
            scale="golden"
            label="Address line 2 (optional)"
            value={draft.addressLine2}
            onChange={(v) => setDraft({ ...draft, addressLine2: v })}
          />
          <FloatingLabelInput scale="golden" label="City" value={draft.city} onChange={(v) => setDraft({ ...draft, city: v })} />
          <FloatingLabelInput
            scale="golden"
            label="State"
            value={draft.state}
            onChange={(v) => setDraft({ ...draft, state: v })}
          />
          <FloatingLabelSelect
            label="Country"
            value={showCountryCode ? 'other' : draft.country}
            onChange={(v) => {
              setOtherCountry(v === 'other');
              setDraft({ ...draft, country: v === 'other' ? '' : v });
            }}
            options={PROFILE_COUNTRY_OPTIONS}
          />
          {showCountryCode ? (
            <FloatingLabelInput
              scale="golden"
              label="Country code (ISO-2)"
              value={draft.country}
              onChange={(v) => setDraft({ ...draft, country: v.toUpperCase() })}
            />
          ) : null}
        </div>
      </section>

      {error ? <p className="text-[13px] font-medium text-[var(--doc-error-text)]">{error}</p> : null}

      <div className="flex gap-2 max-sm:[&>button]:min-h-[44px] max-sm:[&>button]:flex-1">
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            setDraft(fromProfile(profile));
            setOtherCountry(false);
            setError('');
            setEditing(false);
          }}
          className={styles.secondaryBtn}
        >
          Cancel
        </button>
        <button type="submit" disabled={saving || !hasUnsavedChanges} className={styles.primaryBtn}>
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
      ) : (
        <div className="max-w-[720px]">
      <section className={`${styles.card} p-4 sm:p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <h2 className="break-words text-[19px] font-semibold leading-6">{profile.name}</h2>
            <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">
              Code <span className="tracking-wider">{profile.code}</span>
            </p>
          </div>
        <div className="flex items-center gap-3">
          {profile.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.logoUrl} alt="" className="h-14 w-14 rounded-xl object-cover" />
          ) : (
            <Initials name={profile.name} />
          )}
          <label
            className={`${styles.secondaryBtn} relative focus-within:outline focus-within:outline-2 focus-within:outline-[var(--doc-primary)]`}
          >
            {logoBusy ? 'Uploading…' : profile.logoUrl ? 'Change logo' : 'Add logo'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              disabled={logoBusy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void (async () => {
                  setLogoBusy(true);
                  try {
                    await uploadOrganizationLogo(orgId, file);
                    await refreshProfile();
                    toast.success('Logo updated');
                  } catch (err) {
                    toast.error(err instanceof ApiError ? err.message : 'Upload failed');
                  } finally {
                    setLogoBusy(false);
                  }
                })();
              }}
            />
          </label>
          {profile.logoPath ? (
            <button
              type="button"
              className="cursor-pointer text-[13px] font-semibold text-[var(--doc-error-text)]"
              onClick={() =>
                void (async () => {
                  try {
                    await deleteOrganizationLogo(orgId);
                    await refreshProfile();
                    toast.success('Logo removed');
                  } catch (err) {
                    toast.error(err instanceof ApiError ? err.message : 'Could not remove logo');
                  }
                })()
              }
            >
              Remove
            </button>
          ) : null}
        </div>
        </div>
        {missing.length > 0 ? (
          <p className="mt-4 rounded-xl border border-[var(--doc-warning-border)] bg-[var(--doc-warning-bg)] px-3.5 py-2.5 text-pretty text-[13px] text-[var(--doc-warning-text)]">
            Missing: {describeMissingFields(missing)}
          </p>
        ) : null}
        <div className="mt-3 border-t border-[var(--doc-border)] pt-1">
          <Facts
            items={[
              ['Type', ORGANIZATION_TYPE_OPTIONS.find(({ value }) => value === profile.organizationType)?.label],
              ['Email', profile.contactEmail],
              ['Phone', profile.contactPhone],
              ['Website', profile.website],
              [
                'Address',
                [profile.addressLine1, profile.addressLine2, profile.city, profile.state, countryName(profile.country)]
                  .filter(Boolean)
                  .join(', '),
              ],
              ['Licence number', profile.licenseNumber],
            ]}
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--doc-border)] pt-4 max-sm:[&>button]:min-h-[44px] max-sm:[&>button]:flex-1">
          <button type="button" onClick={() => setEditing(true)} className={missing.length > 0 ? styles.primaryBtn : styles.secondaryBtn}>
            {missing.length > 0 ? 'Add what is missing' : 'Edit'}
          </button>
          {missing.length === 0 && !profile.completion.profileComplete ? (
            <button type="button" disabled={completing} onClick={() => void onComplete()} className={styles.primaryBtn}>
              {completing ? 'Saving…' : 'Mark profile complete'}
            </button>
          ) : null}
        </div>
      </section>
        {error ? <p className="mt-3 text-[13px] font-medium text-[var(--doc-error-text)]">{error}</p> : null}
        </div>
      )}
      </Locked>
    </>
  );
}
