import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ScreenContainer } from '../../components/ScreenContainer';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import {
  createLab,
  setLabActiveState,
  subscribeToLabs,
  updateLab,
} from '../../services/labService';
import { formatLocationError, getCurrentDeviceLocation } from '../../services/locationService';

const EMPTY_FORM = {
  name: '',
  code: '',
  courseCode: '',
  courseName: '',
  address: '',
  latitude: '',
  longitude: '',
  radiusMeters: '50',
  gracePeriodMinutes: '15',
  lateFineAmount: '10000',
  // Konfigurasi default multi-pertemuan per minggu praktikum
  pertemuanPerMinggu: '2',
  totalPertemuan: '12',
};

export default function LabLocationManageScreen() {
  const router = useRouter();
  const { tema, modeTema } = useApp();
  const accentFg = modeTema === 'dark' ? tema.accentText : tema.accent;
  const { role, user } = useAuth();
  const scrollRef = useRef(null);
  const [labs, setLabs] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingLabId, setEditingLabId] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const unsubscribe = subscribeToLabs(
      (updatedLabs) => {
        setLabs(updatedLabs);
        setIsLoading(false);
        setError('');
      },
      (subscriptionError) => {
        setError(subscriptionError.message || 'Data laboratorium tidak dapat dimuat.');
        setIsLoading(false);
      },
      { role: role || '', userId: user?.uid || '' }
    );
    return unsubscribe;
  }, [role, user?.uid]);

  const updateForm = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const resetForm = () => {
    setEditingLabId('');
    setForm(EMPTY_FORM);
    setError('');
  };

  const startEditing = (lab) => {
    setEditingLabId(lab.id);
    setForm({
      name: lab.name || '',
      code: lab.code || '',
      courseCode: lab.courseCode || '',
      courseName: lab.courseName || '',
      address: lab.address || '',
      latitude: String(lab.latitude ?? ''),
      longitude: String(lab.longitude ?? ''),
      radiusMeters: String(lab.radiusMeters ?? 50),
      gracePeriodMinutes: String(lab.gracePeriodMinutes ?? 15),
      lateFineAmount: String(lab.lateFineAmount ?? 10000),
      pertemuanPerMinggu: String(lab.pertemuanPerMinggu ?? 2),
      totalPertemuan: String(lab.totalPertemuan ?? 12),
    });
    // Otomatis scroll ke formulir di atas agar pengguna langsung melihat mode ubah
    setTimeout(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    }, 50);
    Alert.alert(
      'Mode Ubah Aktif',
      `Data laboratorium "${lab.name}" telah dimuat ke formulir di atas. Silakan ubah data lalu tekan "Simpan Laboratorium".`
    );
  };

  const fillCurrentLocation = async () => {
    setIsLocating(true);
    setError('');
    try {
      const location = await getCurrentDeviceLocation();
      setForm((current) => ({
        ...current,
        latitude: Number.isFinite(location?.latitude) ? location.latitude.toFixed(7) : '',
        longitude: Number.isFinite(location?.longitude) ? location.longitude.toFixed(7) : '',
      }));
    } catch (locationError) {
      setError(formatLocationError(locationError));
    } finally {
      setIsLocating(false);
    }
  };

  const saveLab = async () => {
    setIsSaving(true);
    setError('');
    try {
      const wasEditing = Boolean(editingLabId);
      if (editingLabId) {
        await updateLab(editingLabId, form, user?.uid);
      } else {
        await createLab(form, user?.uid);
      }
      resetForm();
      Alert.alert('Berhasil', wasEditing ? 'Laboratorium diperbarui.' : 'Laboratorium baru ditambahkan.');
    } catch (saveError) {
      setError(saveError.message || 'Data laboratorium tidak dapat disimpan.');
    } finally {
      setIsSaving(false);
    }
  };

  const toggleLabState = (lab) => {
    const nextActiveState = lab.isActive === false;
    Alert.alert(
      nextActiveState ? 'Aktifkan Laboratorium' : 'Nonaktifkan Laboratorium',
      `${nextActiveState ? 'Aktifkan' : 'Nonaktifkan'} ${lab.name}?`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: nextActiveState ? 'Aktifkan' : 'Nonaktifkan',
          style: nextActiveState ? 'default' : 'destructive',
          onPress: async () => {
            try {
              await setLabActiveState(lab.id, nextActiveState, user?.uid);
            } catch (stateError) {
              setError(stateError.message || 'Status laboratorium tidak dapat diubah.');
            }
          },
        },
      ]
    );
  };

  return (
    <ScreenContainer showHeader={false} scrollRef={scrollRef}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}>
          <Ionicons name="arrow-back" size={23} color={tema.textPrimary} />
        </TouchableOpacity>
        <View style={styles.topBarText}>
          <Text style={[styles.pageTitle, { color: tema.textPrimary }]}>Lokasi Laboratorium</Text>
          <Text style={[styles.pageSubtitle, { color: tema.textSecondary }]}>Kelola data dan lokasi laboratorium</Text>
        </View>
      </View>

      {error ? <Text style={styles.errorBanner}>{error}</Text> : null}

      <View style={styles.quickActions}>
        <TouchableOpacity style={[styles.quickAction, { backgroundColor: tema.surface, borderColor: tema.border }]} onPress={() => router.push('/bulk-insert')}>
          <Ionicons name="documents-outline" size={20} color={tema.accent} />
          <Text style={[styles.quickActionText, { color: tema.textPrimary }]}>Bulk / Single Insert</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.quickAction, { backgroundColor: tema.surface, borderColor: tema.border }]} onPress={() => router.push('/transfer-lab')}>
          <Ionicons name="swap-horizontal" size={20} color={tema.accent} />
          <Text style={[styles.quickActionText, { color: tema.textPrimary }]}>Transfer Anggota</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.formCard, { backgroundColor: tema.surface, borderColor: editingLabId ? tema.accent : tema.border, borderWidth: editingLabId ? 2 : 1 }]}>
        <View style={styles.formHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[styles.formTitle, { color: tema.textPrimary }]}>
              {editingLabId ? 'Ubah Laboratorium' : 'Tambah Laboratorium'}
            </Text>
            {editingLabId ? (
              <View style={{ backgroundColor: tema.accentSurface, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 }}>
                <Text style={{ fontSize: 10, fontWeight: '800', color: tema.accent }}>EDIT MODE</Text>
              </View>
            ) : null}
          </View>
          {editingLabId ? (
            <TouchableOpacity onPress={resetForm} style={{ paddingHorizontal: 8, paddingVertical: 4 }}>
              <Text style={[styles.cancelEdit, { color: '#DC2626' }]}>Batal Edit</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <TextInput
          style={[styles.input, { color: tema.textPrimary, borderColor: tema.border }]}
          placeholder="Nama laboratorium"
          placeholderTextColor={tema.textMuted}
          value={form.name}
          onChangeText={(value) => updateForm('name', value)}
        />
        <TextInput
          style={[styles.input, { color: tema.textPrimary, borderColor: tema.border }]}
          placeholder="Kode lab, contoh: RPL-1"
          autoCapitalize="characters"
          placeholderTextColor={tema.textMuted}
          value={form.code}
          onChangeText={(value) => updateForm('code', value)}
        />
        <View style={styles.coordinateRow}>
          <TextInput
            style={[styles.input, styles.flexInput, { color: tema.textPrimary, borderColor: tema.border }]}
            placeholder="Kode mata kuliah"
            autoCapitalize="characters"
            placeholderTextColor={tema.textMuted}
            value={form.courseCode}
            onChangeText={(value) => updateForm('courseCode', value)}
          />
          <TextInput
            style={[styles.input, styles.flexInput, { color: tema.textPrimary, borderColor: tema.border }]}
            placeholder="Nama mata kuliah"
            placeholderTextColor={tema.textMuted}
            value={form.courseName}
            onChangeText={(value) => updateForm('courseName', value)}
          />
        </View>
        <TextInput
          style={[styles.input, { color: tema.textPrimary, borderColor: tema.border }]}
          placeholder="Alamat atau keterangan lokasi"
          placeholderTextColor={tema.textMuted}
          value={form.address}
          onChangeText={(value) => updateForm('address', value)}
        />
        <View style={styles.coordinateRow}>
          <TextInput
            style={[styles.input, styles.flexInput, { color: tema.textPrimary, borderColor: tema.border }]}
            placeholder="Latitude"
            keyboardType="numbers-and-punctuation"
            placeholderTextColor={tema.textMuted}
            value={form.latitude}
            onChangeText={(value) => updateForm('latitude', value)}
          />
          <TextInput
            style={[styles.input, styles.flexInput, { color: tema.textPrimary, borderColor: tema.border }]}
            placeholder="Longitude"
            keyboardType="numbers-and-punctuation"
            placeholderTextColor={tema.textMuted}
            value={form.longitude}
            onChangeText={(value) => updateForm('longitude', value)}
          />
        </View>
        <TextInput
          style={[styles.input, { color: tema.textPrimary, borderColor: tema.border }]}
          placeholder="Radius dalam meter"
          keyboardType="decimal-pad"
          placeholderTextColor={tema.textMuted}
          value={form.radiusMeters}
          onChangeText={(value) => updateForm('radiusMeters', value)}
        />
        <View style={styles.coordinateRow}>
          <TextInput
            style={[styles.input, styles.flexInput, { color: tema.textPrimary, borderColor: tema.border }]}
            placeholder="Grace period (menit)"
            keyboardType="decimal-pad"
            placeholderTextColor={tema.textMuted}
            value={form.gracePeriodMinutes}
            onChangeText={(value) => updateForm('gracePeriodMinutes', value)}
          />
          <TextInput
            style={[styles.input, styles.flexInput, { color: tema.textPrimary, borderColor: tema.border }]}
            placeholder="Denda tetap (Rp)"
            keyboardType="decimal-pad"
            placeholderTextColor={tema.textMuted}
            value={form.lateFineAmount}
            onChangeText={(value) => updateForm('lateFineAmount', value)}
          />
        </View>
        {/* Konfigurasi jumlah pertemuan per minggu & total pertemuan praktikum */}
        <View style={styles.coordinateRow}>
          <TextInput
            style={[styles.input, styles.flexInput, { color: tema.textPrimary, borderColor: tema.border }]}
            placeholder="Pertemuan / minggu (cth: 2)"
            keyboardType="number-pad"
            placeholderTextColor={tema.textMuted}
            value={form.pertemuanPerMinggu}
            onChangeText={(value) => updateForm('pertemuanPerMinggu', value)}
          />
          <TextInput
            style={[styles.input, styles.flexInput, { color: tema.textPrimary, borderColor: tema.border }]}
            placeholder="Total pertemuan (cth: 12)"
            keyboardType="number-pad"
            placeholderTextColor={tema.textMuted}
            value={form.totalPertemuan}
            onChangeText={(value) => updateForm('totalPertemuan', value)}
          />
        </View>
        <TouchableOpacity style={[styles.outlineButton, { borderColor: accentFg }]} onPress={fillCurrentLocation} disabled={isLocating}>
          {isLocating ? <ActivityIndicator color={accentFg} /> : <Ionicons name="locate-outline" size={18} color={accentFg} />}
          <Text style={[styles.outlineButtonText, { color: accentFg }]}>Gunakan Lokasi Perangkat</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.primaryButton, { backgroundColor: tema.accent }]} onPress={saveLab} disabled={isSaving}>
          {isSaving ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="save-outline" size={18} color="#FFFFFF" />}
          <Text style={styles.primaryButtonText}>{isSaving ? 'Menyimpan...' : 'Simpan Laboratorium'}</Text>
        </TouchableOpacity>
      </View>

      <Text style={[styles.sectionTitle, { color: tema.textPrimary }]}>Daftar laboratorium</Text>
      {isLoading ? (
        <ActivityIndicator color={tema.accent} />
      ) : labs.length === 0 ? (
        <Text style={[styles.emptyText, { color: tema.textSecondary }]}>Belum ada laboratorium.</Text>
      ) : (
        labs.map((lab) => {
          const isCurrentlyEditing = editingLabId === lab.id;
          return (
            <View
              key={lab.id}
              style={[
                styles.labCard,
                {
                  backgroundColor: tema.surface,
                  borderColor: isCurrentlyEditing ? tema.accent : tema.border,
                  borderWidth: isCurrentlyEditing ? 2 : 1,
                },
              ]}
            >
              <View style={styles.labHeader}>
                <View style={styles.labTitleBox}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={[styles.labName, { color: tema.textPrimary }]}>{lab.name}</Text>
                    {isCurrentlyEditing ? (
                      <View style={{ backgroundColor: tema.accentSurface, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5 }}>
                        <Text style={{ fontSize: 9, fontWeight: '800', color: accentFg }}>SEDANG DIUBAH</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[styles.labCode, { color: tema.textSecondary }]}>{lab.code} · {lab.courseCode || 'Tanpa mata kuliah'}</Text>
                </View>
                <Text style={[styles.stateBadge, { color: lab.isActive === false ? '#DC2626' : '#0E6B47' }]}>
                  {lab.isActive === false ? 'NONAKTIF' : 'AKTIF'}
                </Text>
              </View>
              <Text style={[styles.coordinates, { color: tema.textSecondary }]}>
                {Number.isFinite(Number(lab.latitude)) ? Number(lab.latitude).toFixed(6) : '-'}, {Number.isFinite(Number(lab.longitude)) ? Number(lab.longitude).toFixed(6) : '-'}
              </Text>
              {lab.address ? <Text style={[styles.address, { color: tema.textSecondary }]}>{lab.address}</Text> : null}
              <Text style={[styles.policy, { color: tema.textSecondary }]}>
                Radius {lab.radiusMeters} m · Toleransi {lab.gracePeriodMinutes} mnt · Denda Rp {Number(lab.lateFineAmount || 0).toLocaleString('id-ID')}
              </Text>
              <Text style={[styles.policy, { color: accentFg, fontWeight: '700' }]}>
                Jadwal: {lab.pertemuanPerMinggu ?? 2} pertemuan/minggu · Total {lab.totalPertemuan ?? 12} pertemuan
              </Text>
              <View style={styles.memberSummary}>
                <Text style={[styles.memberCount, { color: tema.textPrimary }]}>{lab.studentMembers?.length || 0} Praktikan</Text>
                <Text style={[styles.memberCount, { color: tema.textPrimary }]}>{lab.asprakMembers?.length || 0} Asprak</Text>
              </View>
              <View style={styles.labActions}>
                <TouchableOpacity
                  style={[
                    styles.smallButton,
                    {
                      borderColor: accentFg,
                      backgroundColor: isCurrentlyEditing ? tema.accentSurface : 'transparent',
                    },
                  ]}
                  onPress={() => startEditing(lab)}
                >
                  <Ionicons name={isCurrentlyEditing ? 'pencil' : 'create-outline'} size={16} color={accentFg} />
                  <Text style={[styles.smallButtonText, { color: accentFg }]}>
                    {isCurrentlyEditing ? 'Ubah Ulang' : 'Ubah'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.smallButton, { borderColor: lab.isActive === false ? '#0E6B47' : '#DC2626' }]} onPress={() => toggleLabState(lab)}>
                  <Text style={[styles.smallButtonText, { color: lab.isActive === false ? '#0E6B47' : '#DC2626' }]}>
                    {lab.isActive === false ? 'Aktifkan' : 'Nonaktifkan'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  topBarText: { flex: 1 },
  pageTitle: { fontSize: 18, fontWeight: '800' },
  pageSubtitle: { fontSize: 11, marginTop: 2 },
  errorBanner: { color: '#991B1B', backgroundColor: '#FEE2E2', borderRadius: 10, padding: 12, fontSize: 12 },
  quickActions: { flexDirection: 'row', gap: 8 },
  quickAction: { flex: 1, minHeight: 76, borderWidth: 1, borderRadius: 12, padding: 12, justifyContent: 'space-between' },
  quickActionText: { fontSize: 12, fontWeight: '800' },
  formCard: { borderWidth: 1, borderRadius: 14, padding: 15, gap: 10 },
  formHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  formTitle: { fontSize: 15, fontWeight: '800' },
  cancelEdit: { fontSize: 12, fontWeight: '700' },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 13 },
  coordinateRow: { flexDirection: 'row', gap: 8 },
  flexInput: { flex: 1 },
  outlineButton: { minHeight: 44, borderWidth: 1, borderRadius: 10, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 7 },
  outlineButtonText: { fontSize: 13, fontWeight: '700' },
  primaryButton: { minHeight: 46, borderRadius: 10, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 7 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  sectionTitle: { fontSize: 15, fontWeight: '800' },
  emptyText: { textAlign: 'center', paddingVertical: 20, fontSize: 12 },
  labCard: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
  labHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  labTitleBox: { flex: 1 },
  labName: { fontSize: 14, fontWeight: '800' },
  labCode: { fontSize: 11, marginTop: 2 },
  stateBadge: { fontSize: 10, fontWeight: '800' },
  coordinates: { fontSize: 12, fontVariant: ['tabular-nums'] },
  address: { fontSize: 11 },
  policy: { fontSize: 11, lineHeight: 17 },
  memberSummary: { flexDirection: 'row', gap: 8 },
  memberCount: { fontSize: 11, fontWeight: '700' },
  labActions: { flexDirection: 'row', gap: 8, marginTop: 7 },
  smallButton: { minHeight: 38, flex: 1, borderWidth: 1, borderRadius: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  smallButtonText: { fontSize: 12, fontWeight: '700' },
});
