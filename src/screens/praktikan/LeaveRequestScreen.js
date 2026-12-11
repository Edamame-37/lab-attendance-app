import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import {
  isSessionOpenForAttendance,
  isStudentEnrolledInSession,
  subscribeToSessions,
} from '../../services/firestoreService';
import {
  submitLeaveRequest,
  subscribeStudentLeaveRequests,
} from '../../services/permissionService';
import { classifyLeaveReason } from '../../services/aiService';

const formatLeaveStatusLabel = (status) => {
  if (status === 'approved') return 'Disetujui';
  if (status === 'rejected') return 'Ditolak';
  return 'Menunggu verifikasi Asisten';
};

export const LeaveRequestScreen = ({ navigation, route }) => {
  const { user, userProfile } = useAuth();
  const { tema, modeTema } = useApp();
  const accentFg = modeTema === 'dark' ? tema.accentText : tema.accent;
  const router = useRouter();

  const requestedSessionId = route?.params?.session?.id || '';
  const userClass = userProfile?.kelas || '';

  const [rawSessions, setRawSessions] = useState([]);
  const [studentLeaves, setStudentLeaves] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState(
    requestedSessionId
  );
  const [reason, setReason] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Ticker 30 detik agar sesi yang sudah melewati jadwalSelesaiAt otomatis tidak dapat dipilih
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // Memantau pengajuan izin milik praktikan secara real-time untuk menandai sesi yang sudah pernah diajukan
  useEffect(() => {
    if (!user?.uid) {
      return undefined;
    }

    const unsubscribe = subscribeStudentLeaveRequests(
      user.uid,
      (items) => setStudentLeaves(items),
      () => {}
    );

    return () => unsubscribe();
  }, [user?.uid]);

  const activeStudentLeaves = user?.uid ? studentLeaves : [];

  useEffect(() => {
    const unsubscribe = subscribeToSessions(
      (data) => {
        setRawSessions(data);
        setLoadingSessions(false);
      },
      (error) => {
        console.error('Gagal mengambil sesi:', error);
        setLoadingSessions(false);

        Alert.alert(
          'Gagal Memuat Sesi',
          'Tidak dapat mengambil data sesi praktikum.'
        );
      },
      { role: 'praktikan', userId: user?.uid || '' }
    );

    return () => unsubscribe();
  }, [user?.uid]);

  // Saring hanya sesi terbuka yang terbagi/terdaftar untuk praktikan aktif (mendukung 7 kelas acak)
  const sessions = useMemo(
    () =>
      rawSessions.filter(
        (item) =>
          isSessionOpenForAttendance(item, nowTick) &&
          isStudentEnrolledInSession(item, user?.uid, userClass)
      ),
    [rawSessions, nowTick, user?.uid, userClass]
  );

  const effectiveSelectedSessionId = useMemo(() => {
    if (
      selectedSessionId &&
      sessions.some((item) => item.id === selectedSessionId)
    ) {
      return selectedSessionId;
    }
    if (
      requestedSessionId &&
      sessions.some((item) => item.id === requestedSessionId)
    ) {
      return requestedSessionId;
    }
    return '';
  }, [selectedSessionId, requestedSessionId, sessions]);

  const selectedSession = sessions.find(
    (item) => item.id === effectiveSelectedSessionId
  );
  const existingLeaveForSelected = selectedSession
    ? activeStudentLeaves.find((leave) => leave.sessionId === selectedSession.id) || null
    : null;

  const openLeaveStatus = () => {
    if (navigation?.navigate) {
      navigation.navigate('LeaveStatus');
    } else {
      router.push('/status-izin');
    }
  };

  const handleSubmit = async () => {
    const trimmedReason = reason.trim();

    if (!user?.uid || !userProfile?.nama || !userProfile?.nomorInduk) {
      Alert.alert('Profil Tidak Tersedia', 'Silakan login kembali.');
      return;
    }

    if (!selectedSession) {
      Alert.alert(
        'Sesi Belum Dipilih',
        'Pilih sesi praktikum yang sedang dibuka dan terdaftar untuk akunmu.'
      );
      return;
    }

    if (!isSessionOpenForAttendance(selectedSession)) {
      Alert.alert(
        'Sesi Sudah Ditutup',
        'Sesi praktikum yang dipilih sudah berakhir atau ditutup oleh Asisten.'
      );
      return;
    }

    if (!selectedSession.labId) {
      Alert.alert(
        'Laboratorium Belum Dikonfigurasi',
        'Sesi praktikum ini belum terhubung ke laboratorium. Silakan hubungi Asisten.'
      );
      return;
    }

    if (existingLeaveForSelected) {
      Alert.alert(
        'Sudah Mengajukan Izin',
        `Kamu sudah pernah mengajukan izin untuk sesi ini (Status: ${formatLeaveStatusLabel(existingLeaveForSelected.status)}).`,
        [
          { text: 'Tutup', style: 'cancel' },
          { text: 'Lihat Status', onPress: openLeaveStatus },
        ]
      );
      return;
    }

    if (trimmedReason.length < 10) {
      Alert.alert(
        'Input Tidak Valid',
        'Tuliskan alasan izin minimal 10 karakter.'
      );
      return;
    }

    if (trimmedReason.length > 1000) {
      Alert.alert(
        'Input Tidak Valid',
        'Alasan izin maksimal 1.000 karakter.'
      );
      return;
    }

    setSubmitting(true);

    try {
      let aiResult;

      try {
        aiResult = classifyLeaveReason(trimmedReason);
      } catch (aiError) {
        console.error('[AI Leave] Gagal menganalisis:', aiError);

        aiResult = {
          category: 'Perlu Verifikasi Manual',
          status: 'analysis_error',
          experimental: false,
          scoreType: null,
        };
      }

      const result = await submitLeaveRequest({
        studentId: user.uid,
        studentName: userProfile.nama,
        studentNim: userProfile.nomorInduk,
        sessionId: selectedSession.id,
        sessionName:
          selectedSession.namaPraktikum ||
          selectedSession.topikMateri ||
          selectedSession.name ||
          'Sesi Praktikum',
        labId: selectedSession.labId,
        reason: trimmedReason,
        aiCategory: aiResult.category || null,
        aiStatus: aiResult.status || 'unknown',
        aiExperimental: aiResult.experimental ?? true,
        aiScoreType: aiResult.scoreType || null,
      });

      // Tangani kondisi sudah mengajukan izin sebagai informasi ramah tanpa memicu console.error
      if (result?.alreadySubmitted) {
        Alert.alert(
          'Sudah Mengajukan Izin',
          `${result.message} Status saat ini: ${formatLeaveStatusLabel(result.existingStatus)}.`,
          [
            { text: 'Tutup', style: 'cancel' },
            { text: 'Lihat Status', onPress: openLeaveStatus },
          ]
        );
        return;
      }

      Alert.alert(
        'Pengajuan Terkirim',
        `Pengajuan izin berhasil disimpan.\nKategori AI: ${aiResult.category || 'Perlu Verifikasi Manual'}\nStatus saat ini: Menunggu verifikasi Asisten.`,
        [
          {
            text: 'Lihat Status',
            onPress: openLeaveStatus,
          },
        ]
      );

      setReason('');
    } catch (error) {
      console.error('Gagal mengirim pengajuan:', error);

      Alert.alert(
        'Gagal Mengirim',
        error.message || 'Pengajuan izin gagal disimpan. Silakan coba kembali.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'right', 'bottom', 'left']}
      style={[styles.safeArea, { backgroundColor: tema.canvas }]}
    >
      <View style={[styles.container, { backgroundColor: tema.canvas }]}>
        <View
          style={[
            styles.navHeader,
            {
              backgroundColor: tema.surface,
              borderBottomColor: tema.border,
            },
          ]}
        >
          <TouchableOpacity
            style={styles.backBtn}
            onPress={goBack}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
          >
            <Ionicons name="arrow-back" size={22} color={tema.textPrimary} />
          </TouchableOpacity>

          <View style={styles.navTitleWrap}>
            <Text style={[styles.navTitle, { color: tema.textPrimary }]}>
              Pengajuan Izin
            </Text>
            <Text style={[styles.navSubtitle, { color: tema.textSecondary }]}>
              Ajukan izin ketidakhadiran praktikum
            </Text>
          </View>
        </View>

        <KeyboardAvoidingView style={styles.keyboardContainer} behavior="padding">
          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
          >
        <View
          style={[
            styles.card,
            {
              backgroundColor: tema.surface,
              borderColor: tema.border,
            },
          ]}
        >
          <View style={styles.sectionHeader}>
            <Ionicons
              name="calendar-outline"
              size={19}
              color={accentFg}
            />
            <Text style={[styles.sectionTitle, { color: tema.textPrimary }]}>
              Pilih Sesi Praktikum
            </Text>
          </View>

          <Text style={[styles.description, { color: tema.textSecondary }]}>
            Pilih sesi praktikum yang tidak dapat kamu hadiri.
          </Text>

          {loadingSessions ? (
            <ActivityIndicator
              color={tema.accent}
              style={styles.loader}
            />
          ) : sessions.length === 0 ? (
            <Text style={[styles.emptyText, { color: tema.textMuted }]}>
              Belum ada sesi praktikum yang dibuka untuk kelasmu.
            </Text>
          ) : (
            sessions.map((item) => {
              const sessionName =
                item.namaPraktikum ||
                item.topikMateri ||
                item.name ||
                'Sesi Praktikum';

              const isSelected = effectiveSelectedSessionId === item.id;
              const existingLeave = activeStudentLeaves.find(
                (leave) => leave.sessionId === item.id
              );
              const scheduleSummary = [
                item.kelas || 'Kelas tidak tersedia',
                item.pertemuanKe
                  ? `P${item.pertemuanKe}/${item.totalPertemuan || 12}`
                  : null,
                item.hari && item.jamMulai
                  ? `${item.hari} ${item.jamMulai}–${item.jamSelesai || '-'}`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ');

              return (
                <TouchableOpacity
                  key={item.id}
                  style={[
                    styles.sessionOption,
                    {
                      backgroundColor: isSelected
                        ? tema.accentSurface
                        : tema.surface,
                      borderColor: isSelected
                        ? tema.accent
                        : tema.border,
                    },
                  ]}
                  onPress={() => setSelectedSessionId(item.id)}
                  disabled={submitting}
                  activeOpacity={0.8}
                >
                  <View style={styles.sessionInfo}>
                    <Text
                      style={[
                        styles.sessionName,
                        {
                          color: isSelected
                            ? tema.accentText
                            : tema.textPrimary,
                        },
                      ]}
                    >
                      {sessionName}
                    </Text>

                    <Text
                      style={[
                        styles.sessionStatus,
                        { color: tema.textSecondary },
                      ]}
                    >
                      {scheduleSummary}
                      {existingLeave
                        ? ` · Sudah mengajukan izin (${formatLeaveStatusLabel(existingLeave.status)})`
                        : ''}
                    </Text>
                  </View>

                  <Ionicons
                    name={
                      isSelected
                        ? 'checkmark-circle'
                        : 'ellipse-outline'
                    }
                    size={21}
                    color={isSelected ? accentFg : tema.textMuted}
                  />
                </TouchableOpacity>
              );
            })
          )}
        </View>

        <View
          style={[
            styles.card,
            {
              backgroundColor: tema.surface,
              borderColor: tema.border,
            },
          ]}
        >
          <View style={styles.sectionHeader}>
            <Ionicons
              name="create-outline"
              size={19}
              color={accentFg}
            />
            <Text style={[styles.sectionTitle, { color: tema.textPrimary }]}>
              Alasan Ketidakhadiran
            </Text>
          </View>

          <Text style={[styles.description, { color: tema.textSecondary }]}>
            Jelaskan alasan izin secara jelas dan sesuai keadaan.
          </Text>

          <TextInput
            style={[
              styles.input,
              {
                color: tema.textPrimary,
                backgroundColor: tema.surfaceRaised,
                borderColor: tema.border,
              },
            ]}
            placeholder="Tuliskan alasan izin secara jelas..."
            placeholderTextColor={tema.textMuted}
            multiline
            numberOfLines={5}
            value={reason}
            onChangeText={setReason}
            editable={!submitting}
            textAlignVertical="top"
            maxLength={1000}
          />

          <Text style={[styles.helperText, { color: tema.textMuted }]}>
            Minimal 10 karakter · {reason.length}/1000
          </Text>
        </View>

        <View
          style={[
            styles.notice,
            {
              backgroundColor: tema.accentSurface,
              borderColor: tema.border,
            },
          ]}
        >
          <Ionicons
            name="information-circle-outline"
            size={20}
            color={accentFg}
          />
          <Text style={[styles.noticeText, { color: tema.accentText }]}>
            Pengajuan akan dianalisis oleh AI sebagai informasi pendukung
            dan menunggu keputusan Asisten.
          </Text>
        </View>

        {/* Informasi ramah jika praktikan sudah mengajukan izin pada sesi terpilih */}
        {existingLeaveForSelected ? (
          <View
            style={[
              styles.alreadySubmittedBox,
              {
                backgroundColor: tema.accentSurface,
                borderColor: tema.accent,
              },
            ]}
          >
            <Ionicons name="checkmark-circle-outline" size={20} color={accentFg} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.alreadySubmittedTitle, { color: tema.accentText }]}>
                Kamu sudah mengajukan izin untuk sesi ini
              </Text>
              <Text style={[styles.alreadySubmittedDesc, { color: tema.textSecondary }]}>
                Status saat ini: {formatLeaveStatusLabel(existingLeaveForSelected.status)}.
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.viewStatusBtn, { backgroundColor: tema.accent }]}
              onPress={openLeaveStatus}
            >
              <Text style={styles.viewStatusBtnText}>Lihat Status</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <TouchableOpacity
          style={[
            styles.submitBtn,
            { backgroundColor: tema.accent },
            (submitting ||
              loadingSessions ||
              sessions.length === 0 ||
              !selectedSession ||
              Boolean(existingLeaveForSelected)) &&
              styles.submitBtnDisabled,
          ]}
          onPress={handleSubmit}
          disabled={
            submitting ||
            loadingSessions ||
            sessions.length === 0 ||
            !selectedSession ||
            Boolean(existingLeaveForSelected)
          }
          activeOpacity={0.8}
        >
          {submitting ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color="#FFFFFF" size="small" />
              <Text style={styles.submitBtnText}>
                Menganalisis dan Mengirim...
              </Text>
            </View>
          ) : (
            <>
              <Ionicons
                name={existingLeaveForSelected ? 'checkmark-done-outline' : 'send-outline'}
                size={17}
                color="#FFFFFF"
              />
              <Text style={styles.submitBtnText}>
                {existingLeaveForSelected ? 'Sudah Mengajukan Izin' : 'Kirim Pengajuan Izin'}
              </Text>
            </>
          )}
        </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  keyboardContainer: {
    flex: 1,
  },
  navHeader: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
  },
  navTitleWrap: {
    flex: 1,
  },
  navTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  navSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  card: {
    padding: 14,
    borderRadius: 14,
    marginBottom: 12,
    borderWidth: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  description: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
    marginBottom: 14,
  },
  loader: {
    marginVertical: 18,
  },
  emptyText: {
    fontSize: 12,
    paddingVertical: 12,
  },
  sessionOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
    borderRadius: 10,
    marginBottom: 8,
  },
  sessionInfo: {
    flex: 1,
    marginRight: 10,
  },
  sessionName: {
    fontSize: 13,
    fontWeight: '700',
  },
  sessionStatus: {
    fontSize: 11,
    marginTop: 4,
  },
  input: {
    minHeight: 115,
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    fontSize: 13,
    lineHeight: 19,
  },
  helperText: {
    fontSize: 11,
    marginTop: 7,
    textAlign: 'right',
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 14,
    gap: 8,
  },
  noticeText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 17,
  },
  alreadySubmittedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
    gap: 8,
  },
  alreadySubmittedTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  alreadySubmittedDesc: {
    fontSize: 11,
    marginTop: 2,
  },
  viewStatusBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  viewStatusBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  submitBtn: {
    minHeight: 46,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  submitBtnDisabled: {
    opacity: 0.5,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
