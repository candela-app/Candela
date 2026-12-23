import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import type { DocIdRequestResult } from '@candela/shared/rn';
import { FloatingLabelInput } from './FloatingLabelInput';
import { ApiError, api } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { useLayout } from '../lib/layout';
import { colors } from '../lib/theme';

export function DocIdRequestCard({ embedded = false }: { embedded?: boolean }) {
  const { session, refresh } = useAuth();
  const { fs, s } = useLayout();
  const [code, setCode] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [saving, setSaving] = useState(false);
  const [resolving, setResolving] = useState(false);

  const [resending, setResending] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const patient = session?.patient;
  if (!patient) {
    return null;
  }

  const pending = patient.pendingDocIdRequest;
  const linked = Boolean(patient.doctorId && patient.referralCode);

  async function onSubmit() {
    setSaving(true);
    try {
      const result = await api<DocIdRequestResult>('/api/docid/requests', {
        method: 'POST',
        body: JSON.stringify({
          referralCode: code.trim().toUpperCase(),
          ...(organizationId.trim() ? { organizationId: organizationId.trim() } : {}),
        }),
      });
      setCode('');
      setOrganizationId('');
      await refresh();
      if (result.recipientRole === 'doctor') {
        Alert.alert(
          'Request sent',
          result.emailSent
            ? `Request sent to the doctor for DocID ${result.targetReferralCode}.`
            : `Request saved for DocID ${result.targetReferralCode}. Ask the doctor to confirm in their dashboard if the email is delayed.`,
        );
      } else {
        Alert.alert(
          'Transfer requested',
          result.emailSent
            ? `Check your email to confirm the transfer to DocID ${result.targetReferralCode}.`
            : 'Request saved. Confirm below if the email is delayed.',
        );
      }
    } catch (err) {
      Alert.alert('Error', err instanceof ApiError ? err.message : 'Could not submit DocID');
    } finally {
      setSaving(false);
    }
  }

  async function resendRequest() {
    setResending(true);
    try {
      const result = await api<DocIdRequestResult>('/api/docid/requests/resend', {
        method: 'POST',
      });
      await refresh();
      Alert.alert(
        'Request Resent',
        result.emailSent
          ? `Request email resent for DocID ${result.targetReferralCode}.`
          : `Request updated for DocID ${result.targetReferralCode}. Ask doctor to check dashboard.`,
      );
    } catch (err) {
      Alert.alert('Error', err instanceof ApiError ? err.message : 'Could not resend DocID request');
    } finally {
      setResending(false);
    }
  }

  async function cancelRequest() {
    setCancelling(true);
    try {
      await api('/api/docid/requests/cancel', {
        method: 'POST',
      });
      await refresh();
      Alert.alert('Cancelled', 'DocID request has been cancelled.');
    } catch (err) {
      Alert.alert('Error', err instanceof ApiError ? err.message : 'Could not cancel DocID request');
    } finally {
      setCancelling(false);
    }
  }

  async function settle(accept: boolean) {
    if (!pending) return;
    setResolving(true);
    try {
      await api(`/api/docid/requests/${pending.id}/${accept ? 'accept' : 'reject'}`, { method: 'POST' });
      await refresh();
      Alert.alert('Done', accept ? 'Doctor link updated.' : 'Request rejected.');
    } catch (err) {
      Alert.alert('Error', err instanceof ApiError ? err.message : 'Could not update request');
    } finally {
      setResolving(false);
    }
  }

  const requestBody = pending ? (
    <View style={{ gap: s(13) }}>
      <Text style={{ fontSize: fs(13), lineHeight: fs(21), color: colors.ink }}>
        Pending {pending.source === 'self' ? 'attach' : pending.source === 'change' ? 'reassignment' : 'transfer'} to {pending.targetReferralCode ?? pending.targetDoctorId}
        {pending.targetReferralCode ? (pending.targetDoctorName ? ` (Dr. ${pending.targetDoctorName})` : ' (Deleted account)') : ' (Deleted account)'}.
      </Text>
      {pending.recipientRole === 'doctor' ? (
        <>
          <Text style={{ fontSize: fs(13), lineHeight: fs(21), color: colors.muted }}>
            The doctor must confirm. If they didn&apos;t receive the email, you can resend or cancel.
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: s(13) }}>
            <Pressable
              onPress={() => void resendRequest()}
              disabled={resending || cancelling}
              style={{ backgroundColor: colors.blue, borderRadius: s(13), paddingHorizontal: s(13), paddingVertical: s(13), opacity: resending || cancelling ? 0.6 : 1 }}
            >
              <Text style={{ color: colors.white, fontSize: fs(13), fontWeight: '600' }}>{resending ? 'Resending…' : 'Resend email'}</Text>
            </Pressable>
            <Pressable
              onPress={() => void cancelRequest()}
              disabled={resending || cancelling}
              style={{ borderWidth: 1, borderColor: colors.border, borderRadius: s(13), paddingHorizontal: s(13), paddingVertical: s(13), opacity: resending || cancelling ? 0.6 : 1 }}
            >
              <Text style={{ color: colors.ink, fontSize: fs(13), fontWeight: '600' }}>{cancelling ? 'Cancelling…' : 'Cancel request'}</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: s(13) }}>
          <Pressable
            onPress={() => void settle(true)}
            disabled={resolving}
            style={{ backgroundColor: colors.blue, borderRadius: s(13), paddingHorizontal: s(13), paddingVertical: s(13), opacity: resolving ? 0.6 : 1 }}
          >
            <Text style={{ color: colors.white, fontSize: fs(13), fontWeight: '600' }}>{resolving ? 'Saving…' : 'Confirm'}</Text>
          </Pressable>
          <Pressable
            onPress={() => void settle(false)}
            disabled={resolving}
            style={{ borderWidth: 1, borderColor: colors.border, borderRadius: s(13), paddingHorizontal: s(13), paddingVertical: s(13), opacity: resolving ? 0.6 : 1 }}
          >
            <Text style={{ color: colors.ink, fontSize: fs(13), fontWeight: '600' }}>Reject</Text>
          </Pressable>
        </View>
      )}
    </View>
  ) : (
    <View style={{ gap: s(13) }}>
      <FloatingLabelInput
        label="DocID"
        value={code}
        onChangeText={(v) => setCode(v.toUpperCase())}
        maxLength={6}
        autoCapitalize="characters"
        style={{ marginBottom: 0 }}
      />
      <Pressable
        onPress={() => void onSubmit()}
        disabled={saving || code.trim().length !== 6}
        style={{ alignSelf: 'flex-start', backgroundColor: colors.blue, borderRadius: s(13), paddingHorizontal: s(13), paddingVertical: s(13), opacity: saving || code.trim().length !== 6 ? 0.6 : 1 }}
      >
        <Text style={{ color: colors.white, fontSize: fs(13), fontWeight: '600' }}>
          {saving ? 'Sending…' : linked ? 'Request a change' : 'Request attach'}
        </Text>
      </Pressable>
    </View>
  );

  if (embedded) {
    return <View style={{ marginTop: s(21) }}>{requestBody}</View>;
  }

  return (
    <View
      style={{
        backgroundColor: colors.white,
        borderRadius: s(20),
        padding: s(20),
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      <Text style={{ fontSize: fs(11), fontWeight: '600', color: colors.blue, letterSpacing: 0.4 }}>
        DocID
      </Text>
      {linked ? (
        <Text style={{ fontSize: fs(14), color: '#374151', marginTop: s(6) }}>
          Linked to {patient.doctorName ? `Dr. ${patient.doctorName}` : 'your doctor'}
          {' · '}
          <Text style={{ fontFamily: 'monospace', fontWeight: '800', color: '#1D4ED8' }}>{patient.referralCode}</Text>
        </Text>
      ) : (
        <Text style={{ fontSize: fs(14), color: '#374151', marginTop: s(6) }}>
          You are not linked to a doctor yet. Enter a DocID to request an attach.
        </Text>
      )}
      {patient.previousReferralCodes?.length > 0 ? (
        <Text style={{ fontSize: fs(12), color: colors.muted, marginTop: s(4) }}>
          Previous: {patient.previousReferralCodes.join(', ')}
        </Text>
      ) : null}

      {pending ? (
        <View style={{ marginTop: s(16) }}>
          <Text style={{ fontSize: fs(14), color: '#4B5563' }}>
            Pending {pending.source === 'self' ? 'attach' : pending.source === 'change' ? 'reassignment' : 'transfer'} to{' '}
            <Text style={{ fontFamily: 'monospace', fontWeight: '800' }}>{pending.targetReferralCode ?? pending.targetDoctorId}</Text>
            {pending.targetReferralCode ? (pending.targetDoctorName ? ` (Dr. ${pending.targetDoctorName})` : ' (Deleted account)') : ' (Deleted account)'}.
          </Text>
          {pending.recipientRole === 'doctor' ? (
            <View style={{ marginTop: s(8) }}>
              <Text style={{ fontSize: fs(12), color: colors.muted, marginBottom: s(8) }}>
                The doctor must confirm. If they didn&apos;t receive the email, you can resend or cancel.
              </Text>
              <View style={{ flexDirection: 'row', gap: s(8) }}>
                <Pressable
                  onPress={() => void resendRequest()}
                  disabled={resending || cancelling}
                  style={{
                    flex: 1,
                    backgroundColor: '#EFF6FF',
                    borderRadius: s(10),
                    paddingVertical: s(10),
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: '#BFDBFE',
                    opacity: resending || cancelling ? 0.6 : 1,
                  }}
                >
                  <Text style={{ color: '#1D4ED8', fontWeight: '700', fontSize: fs(12) }}>
                    {resending ? 'Resending…' : 'Resend Email'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => void cancelRequest()}
                  disabled={resending || cancelling}
                  style={{
                    flex: 1,
                    backgroundColor: '#F3F4F6',
                    borderRadius: s(10),
                    paddingVertical: s(10),
                    alignItems: 'center',
                    opacity: resending || cancelling ? 0.6 : 1,
                  }}
                >
                  <Text style={{ color: '#4B5563', fontWeight: '600', fontSize: fs(12) }}>
                    {cancelling ? 'Cancelling…' : 'Cancel Request'}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: s(8), marginTop: s(12) }}>
              <Pressable
                onPress={() => void settle(true)}
                disabled={resolving}
                style={{
                  flex: 1,
                  backgroundColor: colors.blue,
                  borderRadius: s(12),
                  paddingVertical: s(12),
                  alignItems: 'center',
                  opacity: resolving ? 0.6 : 1,
                }}
              >
                <Text style={{ color: colors.white, fontWeight: '700' }}>{resolving ? 'Saving…' : 'Confirm'}</Text>
              </Pressable>
              <Pressable
                onPress={() => void settle(false)}
                disabled={resolving}
                style={{
                  flex: 1,
                  backgroundColor: '#F3F4F6',
                  borderRadius: s(12),
                  paddingVertical: s(12),
                  alignItems: 'center',
                  opacity: resolving ? 0.6 : 1,
                }}
              >
                <Text style={{ color: '#374151', fontWeight: '600' }}>Reject</Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : (
        <View style={{ marginTop: s(16), gap: s(10) }}>
          <FloatingLabelInput
            label="DocID"
            value={code}
            onChangeText={(v) => setCode(v.toUpperCase())}
            maxLength={6}
            autoCapitalize="characters"
            style={{ marginBottom: 0 }}
          />
          <FloatingLabelInput
            label="Destination organisation ID (cross-org)"
            value={organizationId}
            onChangeText={setOrganizationId}
            autoCapitalize="none"
            style={{ marginBottom: 0 }}
          />
          <Text style={{ fontSize: fs(11), color: colors.muted }}>
            Required when requesting a doctor in another organisation. Leave blank for same-organisation changes.
          </Text>
          <Pressable
            onPress={() => void onSubmit()}
            disabled={saving || code.trim().length !== 6}
            style={{
              backgroundColor: colors.blue,
              borderRadius: s(12),
              paddingVertical: s(12),
              alignItems: 'center',
              opacity: saving || code.trim().length !== 6 ? 0.6 : 1,
            }}
          >
            <Text style={{ color: colors.white, fontWeight: '700' }}>
              {saving ? 'Sending…' : linked ? 'Request change' : 'Request attach'}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
