import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ScreenContainer } from '../../components/ScreenContainer';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import {
  createClass,
  setClassActive,
  subscribeToClasses,
  updateClass,
} from '../../services/classService';
import { radius, spacing } from '../../theme';

export default function ClassManagementScreen() {
  const router = useRouter();
  const { tema } = useApp();
  const { user } = useAuth();
  const [classes, setClasses] = useState([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => subscribeToClasses(
    (items) => {
      setClasses(items);
      setLoading(false);
      setError('');
    },
    (subscriptionError) => {
      setError(subscriptionError.message || 'Daftar kelas tidak dapat dimuat.');
      setLoading(false);
    },
  ), []);

  const resetForm = () => {
    setCode('');
    setName('');
    setEditingId('');
  };

  const saveClass = async () => {
    if (!user?.uid) return setError('Sesi Aslab tidak tersedia.');
    setSaving(true);
    setError('');
    try {
      if (editingId) {
        await updateClass({ classId: editingId, code, name, actorUid: user.uid });
      } else {
        await createClass({ code, name, actorUid: user.uid });
      }
      resetForm();
    } catch (saveError) {
      setError(saveError.message || 'Kelas tidak dapat disimpan.');
    } finally {
      setSaving(false);
    }
  };

  const toggleClass = (item) => Alert.alert(
    item.isActive ? 'Nonaktifkan Kelas' : 'Aktifkan Kelas',
    `${item.code} akan ${item.isActive ? 'disembunyikan dari pembuatan sesi baru' : 'tersedia kembali'}.`,
    [
      { text: 'Batal', style: 'cancel' },
      {
        text: item.isActive ? 'Nonaktifkan' : 'Aktifkan',
        style: item.isActive ? 'destructive' : 'default',
        onPress: async () => {
          try {
            await setClassActive({ classId: item.id, isActive: !item.isActive, actorUid: user?.uid });
          } catch (toggleError) {
            setError(toggleError.message || 'Status kelas tidak dapat diubah.');
          }
        },
      },
    ],
  );

  return (
    <ScreenContainer>
      <View style={styles.headerRow}>
        <TouchableOpacity accessibilityLabel="Kembali" onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={tema.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: tema.textPrimary }]}>Kelola Kelas</Text>
          <Text style={[styles.subtitle, { color: tema.textSecondary }]}>Sumber kelas resmi untuk pembuatan sesi</Text>
        </View>
      </View>

      <View style={[styles.formCard, { backgroundColor: tema.surface, borderColor: tema.border }]}>
        <Text style={[styles.sectionTitle, { color: tema.textPrimary }]}>{editingId ? 'Ubah Kelas' : 'Tambah Kelas'}</Text>
        <TextInput
          accessibilityLabel="Kode kelas"
          style={[styles.input, { color: tema.textPrimary, borderColor: tema.border }]}
          placeholder="Kode, contoh TI-3A"
          placeholderTextColor={tema.textMuted}
          autoCapitalize="characters"
          value={code}
          editable={!editingId}
          onChangeText={setCode}
        />
        <TextInput
          accessibilityLabel="Nama kelas"
          style={[styles.input, { color: tema.textPrimary, borderColor: tema.border }]}
          placeholder="Nama kelas"
          placeholderTextColor={tema.textMuted}
          value={name}
          onChangeText={setName}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.actionRow}>
          {editingId ? (
            <TouchableOpacity style={[styles.secondaryButton, { borderColor: tema.border }]} onPress={resetForm}>
              <Text style={{ color: tema.textSecondary }}>Batal</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.primaryButton, { backgroundColor: tema.accent }]}
            disabled={saving}
            onPress={saveClass}
          >
            <Text style={styles.primaryButtonText}>{saving ? 'Menyimpan...' : 'Simpan Kelas'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Text style={[styles.sectionTitle, { color: tema.textPrimary }]}>Daftar Kelas</Text>
      {loading ? <ActivityIndicator color={tema.accent} /> : classes.length === 0 ? (
        <Text style={[styles.emptyText, { color: tema.textSecondary }]}>Belum ada kelas. Tambahkan kelas sebelum membuat sesi baru.</Text>
      ) : classes.map((item) => (
        <View key={item.id} style={[styles.classCard, { backgroundColor: tema.surface, borderColor: tema.border }]}>
          <View style={styles.classInfo}>
            <Text style={[styles.classCode, { color: tema.textPrimary }]}>{item.code}</Text>
            <Text style={[styles.className, { color: tema.textSecondary }]}>{item.name}</Text>
            <Text style={{ color: item.isActive ? tema.statusHadir : tema.textMuted }}>
              {item.isActive ? 'Aktif' : 'Nonaktif'}
            </Text>
          </View>
          <View style={styles.iconActions}>
            <TouchableOpacity
              accessibilityLabel={`Ubah ${item.code}`}
              onPress={() => {
                setEditingId(item.id);
                setCode(item.code);
                setName(item.name);
              }}
            >
              <Ionicons name="create-outline" size={22} color={tema.accent} />
            </TouchableOpacity>
            <TouchableOpacity accessibilityLabel={`Ubah status ${item.code}`} onPress={() => toggleClass(item)}>
              <Ionicons name={item.isActive ? 'pause-circle-outline' : 'play-circle-outline'} size={22} color={item.isActive ? '#D97706' : tema.statusHadir} />
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headerText: { flex: 1 },
  title: { fontSize: 24, fontWeight: '800' },
  subtitle: { fontSize: 13, marginTop: 2 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  formCard: { borderWidth: 1, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10 },
  error: { color: '#DC2626', fontSize: 13 },
  actionRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
  primaryButton: { borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 11 },
  primaryButtonText: { color: '#FFFFFF', fontWeight: '700' },
  secondaryButton: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 11 },
  classCard: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, flexDirection: 'row', alignItems: 'center' },
  classInfo: { flex: 1, gap: 2 },
  classCode: { fontSize: 15, fontWeight: '800' },
  className: { fontSize: 13 },
  iconActions: { flexDirection: 'row', gap: spacing.md },
  emptyText: { textAlign: 'center', paddingVertical: 24, lineHeight: 20 },
});
