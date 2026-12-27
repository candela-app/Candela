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

export function OrganizationProfileForm({ organizationId }: { organizationId?: string }) {
  const toast = useToast();
  const { session } = useAuth();
  const [orgId, setOrgId] = useState(organizationId || '');
  const [profile, setProfile] = useState<OrganizationIdentityProfile | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState('');
  const [logoBusy, setLogoBusy] = useState(false);
  const [otherCountry, setOtherCountry] = useState(false);

  async function reload(id: string) {
    const profile = await api<OrganizationIdentityProfile>(`/api/organizations/${id}/profile`);
    setProfile(profile);
    setDraft(fromProfile(profile));
    setOrgId(id);
  }

  /** After a logo change: refresh the saved profile but keep unsaved edits in the form. */
  async function refreshProfile() {
    setProfile(await api<OrganizationIdentityProfile>(`/api/organizations/${orgId}/profile`));
  }

  useEffect(() => {
    void (async () => {
      try {
        let id = organizationId || session?.user.organizationId || '';
        if (!id) {
          const me = await api<MeProfileResponse>('/api/me/profile');
          if (me.role === 'admin' && me.organizationId) {
            id = me.organizationId;
          }
        }
        if (!id) throw new Error('No organisation assigned');
        await reload(id);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Could not load organisation');
      } finally {
        setLoading(false);
      }
    })();
  }, [organizationId, session?.user.organizationId]);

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

  if (loading || !draft || !profile) {
    return error ? (
      <EmptyCard>{error}</EmptyCard>
    ) : (
      <div role="status" aria-label="Loading">
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const listedCountry = PROFILE_COUNTRY_OPTIONS.some((c) => c.value !== 'other' && c.value === draft.country);
  const showCountryCode = !listedCountry && (otherCountry || draft.country !== '');
  const hasUnsavedChanges = JSON.stringify(draft) !== JSON.stringify(fromProfile(profile));

  return (
    <form onSubmit={onSave} className="flex flex-col gap-[18px] lg:gap-[22px]">
      <section className={`${styles.card} flex flex-wrap items-center justify-between gap-x-8 gap-y-4 p-4 sm:p-6`}>
        <div className="min-w-0 max-w-[640px]">
          <h2 className="text-[16px] font-semibold">
            Organisation code: <span className="tracking-wider">{profile.code}</span>
          </h2>
          <p className="mt-1 text-pretty text-[13px] text-[var(--doc-muted)]">
            {profile.completion.profileComplete
              ? 'Organisation profile complete'
              : `Missing: ${describeMissingFields(profile.completion.missingFields)}`}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {profile.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.logoUrl} alt="" className="h-14 w-14 rounded-xl object-cover" />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-[var(--doc-surface-subtle)] text-xs text-[var(--doc-muted)]">
              No logo
            </div>
          )}
          <label
            className={`${styles.secondaryBtn} relative focus-within:outline focus-within:outline-2 focus-within:outline-[var(--doc-primary)]`}
          >
            {logoBusy ? 'Uploading…' : 'Upload logo'}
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
      </section>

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

      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={saving} className={styles.primaryBtn}>
          {saving ? 'Saving…' : 'Save changes'}
        </button>
        <button
          type="button"
          disabled={completing || saving || hasUnsavedChanges || profile.completion.profileComplete}
          onClick={() => void onComplete()}
          className={styles.secondaryBtn}
        >
          {completing ? 'Completing…' : 'Mark profile complete'}
        </button>
        {hasUnsavedChanges && !profile.completion.profileComplete && (
          <p className="self-center text-[13px] text-[var(--doc-muted)]">
            Save your changes before marking the profile complete.
          </p>
        )}
      </div>
    </form>
  );
}
