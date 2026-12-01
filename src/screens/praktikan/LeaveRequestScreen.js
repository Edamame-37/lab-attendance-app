import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { subscribeToSessions } from '../../services/firestoreService';
import { submitLeaveRequest } from '../../services/permissionService';
import { analyzeSentiment } from '../../services/aiService';

export const LeaveRequestScreen = ({ navigation, route }) => {
  const { user, userProfile } = useAuth();
  const { tema } = useApp();
  const router = useRouter();

  const requestedSessionId = route?.params?.session?.id || '';
  const userClass = userProfile?.kelas || '';

  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState(
    requestedSessionId
  );
  const [reason, setReason] = useState('');
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeToSessions(
      (data) => {
        const activeSessions = userClass
          ? data.filter(
            (item) =>
              (item.status === 'open' ||
                item.statusSesi === 'DIBUKA') &&
              item.kelas === userClass
          )
          : [];

        setSessions(activeSessions);

        setSelectedSessionId((currentId) => {
          if (
            requestedSessionId &&
            activeSessions.some(
              (item) => item.id === requestedSessionId
            )
          ) {
            return requestedSessionId;
          }

          if (
            currentId &&
            activeSessions.some((item) => item.id === currentId)
          ) {
            return currentId;
          }

          return '';
        });

        setLoadingSessions(false);
      },
      (error) => {
        console.error('Gagal mengambil sesi:', error);
        setLoadingSessions(false);

        Alert.alert(
          'Gagal Memuat Sesi',
          'Tidak dapat mengambil data sesi praktikum.'
        );
      }
    );

    return () => unsubscribe();
  }, [requestedSessionId, userClass]);

  const selectedSession = sessions.find(
    (item) => item.id === selectedSessionId
  );

  const handleSubmit = async () => {
    const trimmedReason = reason.trim();

    if (!user?.uid || !userProfile) {
      Alert.alert('Profil Tidak Tersedia', 'Silakan login kembali.');
      return;
    }

    if (!userClass) {
      Alert.alert(
        'Kelas Tidak Tersedia',
        'Data kelas pada profil Praktikan belum tersedia.'
      );
      return;
    }

    if (!selectedSession) {
      Alert.alert(
        'Sesi Belum Dipilih',
        'Pilih sesi praktikum yang sesuai dengan kelasmu.'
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
        aiResult = analyzeSentiment(trimmedReason);
        console.log('[AI EDOM] Hasil analisis:', aiResult);
      } catch (aiError) {
        console.error('[AI EDOM] Gagal menganalisis:', aiError);

        aiResult = {
          category: null,
          status: 'analysis_error',
          experimental: true,
          scoreType: null,
        };
      }

      await submitLeaveRequest({
        studentId: user.uid,
        studentName: userProfile.nama,
        studentNim: userProfile.nomorInduk,
        sessionId: selectedSession.id,
        sessionName:
          selectedSession.namaPraktikum ||
          selectedSession.topikMateri ||
          selectedSession.name ||
          'Sesi Praktikum',
        reason: trimmedReason,
        aiCategory: aiResult.category || null,
        aiStatus: aiResult.status || 'unknown',
        aiExperimental: aiResult.experimental ?? true,
        aiScoreType: aiResult.scoreType || null,
      });

      Alert.alert(
        'Pengajuan Terkirim',
        'Pengajuan izin berhasil disimpan. Status saat ini: Menunggu verifikasi Asisten.',
        [
          {
            text: 'Lihat Status',
            onPress: () => navigation.navigate('LeaveStatus'),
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
          <TouchableOpacity style={styles.backBtn} onPress={goBack}>
            <Ionicons name="arrow-back" size={22} color={tema.textPrimary} />
            <Text style={[styles.backText, { color: tema.textPrimary }]}>
              Kembali
            </Text>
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

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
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
              color={tema.accent}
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

              const isSelected = selectedSessionId === item.id;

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
                      {item.kelas || 'Kelas tidak tersedia'}
                    </Text>
                  </View>

                  <Ionicons
                    name={
                      isSelected
                        ? 'checkmark-circle'
                        : 'ellipse-outline'
                    }
                    size={21}
                    color={isSelected ? tema.accent : tema.textMuted}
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
              color={tema.accent}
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
            color={tema.accent}
          />
          <Text style={[styles.noticeText, { color: tema.accentText }]}>
            Pengajuan akan dianalisis oleh AI sebagai informasi pendukung
            dan menunggu keputusan Asisten.
          </Text>
        </View>

        <TouchableOpacity
          style={[
            styles.submitBtn,
            { backgroundColor: tema.accent },
            (submitting ||
              loadingSessions ||
              sessions.length === 0 ||
              !selectedSession) &&
              styles.submitBtnDisabled,
          ]}
          onPress={handleSubmit}
          disabled={
            submitting ||
            loadingSessions ||
            sessions.length === 0 ||
            !selectedSession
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
              <Ionicons name="send-outline" size={17} color="#FFFFFF" />
              <Text style={styles.submitBtnText}>
                Kirim Pengajuan Izin
              </Text>
            </>
          )}
        </TouchableOpacity>
        </ScrollView>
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
