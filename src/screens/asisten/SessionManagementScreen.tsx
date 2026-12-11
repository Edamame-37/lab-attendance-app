/**
 * @file src/screens/asisten/SessionManagementScreen.tsx
 * @description Layar Pengelolaan Sesi Praktikum Terintegrasi Cloud Firestore (SRS-FT-02 & SRS-FT-04).
 * Sesuai spesifikasi dokumen evaluasi resmi ppk praktikum.pdf:
 * - Mengubah sumber data sesi dari lokal/dummy menjadi Cloud Firestore.
 * - Asisten dapat melakukan operasi CRUD (tambah, ubah, hapus, lihat) serta kontrol buka/tutup sesi.
 * - Praktikan dapat melihat informasi jadwal dan status sesi praktikum yang tersedia secara real-time.
 * - Melengkapi data praktikum, kelas, dan peserta.
 *
 * @author Farrel (feature/lab-attendance-firestore)
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';
import { useAuth } from '@/context/AuthContext';
import { useAttendance } from '@/hooks/useAttendance';
import { AttendanceRecapCard } from '@/components/asisten/AttendanceRecapCard';
import { subscribeToLabs } from '@/services/labService';
import { subscribeToClasses } from '@/services/classService';
import {
  canAsprakManageLab,
  filterSessionsForUser,
  isSessionOpenForAttendance,
  syncExpiredSessions,
} from '@/services/firestoreService';
import {
  formatDateToWibIso,
  resolveEffectiveSessionStatus,
} from '@/services/fineService';

export default function SessionManagementScreen(): React.JSX.Element {
  const router = useRouter();
  const { tema, modeTema } = useApp();
  const accentFg = modeTema === 'dark' ? tema.accentText : tema.accent;
  const { role, userProfile } = useAuth();

  const [selectedSessionId, setSelectedSessionId] = useState<string>('');

  // Modal states
  const [modalCreateVisible, setModalCreateVisible] = useState<boolean>(false);
  const [modalEditVisible, setModalEditVisible] = useState<boolean>(false);
  const [modalOpenVisible, setModalOpenVisible] = useState<boolean>(false);
  const [targetSessionToOpen, setTargetSessionToOpen] = useState<any>(null);
  const [targetSessionToEdit, setTargetSessionToEdit] = useState<any>(null);

  // Form states untuk membuat sesi baru
  const [formKode, setFormKode] = useState<string>('PPK-2026');
  const [formNamaPraktikum, setFormNamaPraktikum] = useState<string>('');
  const [formTopik, setFormTopik] = useState<string>('');
  const [formKelas, setFormKelas] = useState<string>('A');
  const [formClassId, setFormClassId] = useState<string>('');
  const [formRuangLab, setFormRuangLab] = useState<string>('Lab RPL 1');
  const [formLabId, setFormLabId] = useState<string>('');
  const [formHari, setFormHari] = useState<string>('Senin');
  const [formJamMulai, setFormJamMulai] = useState<string>('08:00');
  const [formJamSelesai, setFormJamSelesai] = useState<string>('10:30');
  // Field skema baru: urutan pertemuan, minggu, dan tanggal pelaksanaan
  const [formPertemuanKe, setFormPertemuanKe] = useState<string>('1');
  const [formMingguKe, setFormMingguKe] = useState<string>('1');
  const [formTanggalPraktikum, setFormTanggalPraktikum] = useState<string>(() => formatDateToWibIso());
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  // Form buka sesi
  const [openCatatan, setOpenCatatan] = useState<string>('');

  // Hook real-time attendance Firestore
  const sessionAccess = useMemo(() => ({
    role: role || 'asisten',
    userId: userProfile?.uid || '',
  }), [role, userProfile?.uid]);
  const attendanceHook: any = useAttendance(selectedSessionId, '', sessionAccess);
  const sessions: any[] = useMemo(
    () => (Array.isArray(attendanceHook.sessions) ? attendanceHook.sessions : []),
    [attendanceHook.sessions]
  );
  const attendances: any[] = attendanceHook.attendances || [];
  const loading: boolean = attendanceHook.loading;
  const error: string | null = attendanceHook.error;
  const refresh: () => void = attendanceHook.refresh;
  const actionLoading: boolean = attendanceHook.actionLoading;
  const handleOpenSession = attendanceHook.handleOpenSession;
  const handleCloseSession = attendanceHook.handleCloseSession;
  const handleCreateSession = attendanceHook.handleCreateSession;
  const handleUpdateSession = attendanceHook.handleUpdateSession;
  const handleDeleteSession = attendanceHook.handleDeleteSession;

  const [activeLabs, setActiveLabs] = useState<any[]>([]);
  const [activeClasses, setActiveClasses] = useState<any[]>([]);

  useEffect(() => {
    const unsubscribe = subscribeToLabs(
      (labs: any[]) => setActiveLabs(labs),
      (labError: Error) => console.warn('Gagal memuat laboratorium:', labError),
      {
        activeOnly: true,
        role: role || 'asisten',
        userId: userProfile?.uid || '',
      }
    );
    return unsubscribe;
  }, [role, userProfile?.uid]);

  useEffect(() => subscribeToClasses(
    (classes: any[]) => {
      setActiveClasses(classes);
      setFormClassId((currentClassId) => {
        if (currentClassId || classes.length === 0) return currentClassId;
        setFormKelas(classes[0].code);
        return classes[0].id;
      });
    },
    (classError: Error) => console.warn('Gagal memuat kelas:', classError),
    { activeOnly: true },
  ), []);

  // Ticker 30 detik & sinkronisasi auto-close sesi kedaluwarsa + pencatatan TIDAK_HADIR oleh Asisten
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!sessions.length) return;
    void syncExpiredSessions(sessions, {
      labs: activeLabs,
      isAsistenUser: true,
    });
  }, [sessions, activeLabs, nowTick]);

  // Ref ScrollView modal (menggunakan ComponentRef untuk kompatibilitas React Native 0.88)
  // agar input yang difokuskan otomatis digulir ke atas soft keyboard
  const createModalScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const editModalScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const openModalScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  /**
   * Menggulir ScrollView modal ke bagian bawah saat input baris bawah difokuskan
   * sehingga kolom input dan tombol aksi tetap terlihat di atas keyboard.
   */
  const scrollModalToBottom = (
    scrollRef: React.RefObject<React.ComponentRef<typeof ScrollView> | null>
  ): void => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 120);
  };

  // Filter lab yang boleh dikelola Asprak sesuai canManageSessionLab di Firestore Rules
  const assignedLabs = activeLabs.filter(
    (lab: any) => Array.isArray(lab.asprakIds) && lab.asprakIds.includes(userProfile?.uid)
  );
  const manageableLabs = activeLabs.filter((lab: any) =>
    canAsprakManageLab(lab, userProfile?.uid)
  );
  // Hanya tampilkan jadwal yang sudah terbagi untuk akun aktif (Asprak: 7 sesi miliknya, Aslab: sesi terbagi)
  const displayedSessions: any[] = filterSessionsForUser(sessions, {
    role: role || 'asisten',
    uid: userProfile?.uid || '',
    userClass: userProfile?.kelas || '',
    labs: activeLabs,
  });

  // Cari sesi aktif saat ini
  const activeSelectedSession: any =
    displayedSessions.find((s: any) => s.id === selectedSessionId) ||
    displayedSessions.find((s: any) => s.status === 'open' || s.statusSesi === 'DIBUKA') ||
    displayedSessions[0];
  const isSessionSelectionPending: boolean =
    Boolean(activeSelectedSession?.id) && selectedSessionId !== activeSelectedSession.id;

  // Handler Buat Sesi Baru (SRS-FT-02 & SRS-FT-21)
  const onSubmitCreateSession = async () => {
    if (!formNamaPraktikum.trim() || !formClassId || !formKelas.trim() || !formLabId) {
      Alert.alert('Validasi Gagal', 'Nama praktikum, kelas, dan laboratorium wajib diisi.');
      return;
    }
    if (!userProfile?.uid || !userProfile.nama) {
      Alert.alert('Sesi Login Tidak Valid', 'Profil asisten tidak tersedia. Silakan login kembali.');
      return;
    }

    const selectedLab = activeLabs.find((lab) => lab.id === formLabId);
    const parsedPertemuan = Math.max(1, parseInt(formPertemuanKe, 10) || 1);
    const labPertemuanPerMinggu = selectedLab?.pertemuanPerMinggu ?? 2;
    const parsedMinggu = Math.max(
      1,
      parseInt(formMingguKe, 10) || Math.ceil(parsedPertemuan / labPertemuanPerMinggu)
    );

    const payload = {
      kodeMataKuliah: formKode.trim(),
      namaPraktikum: formNamaPraktikum.trim(),
      topikMateri: formTopik.trim(),
      kelas: formKelas.trim(),
      classId: formClassId,
      labId: formLabId,
      ruangLab: selectedLab?.name || formRuangLab.trim(),
      hari: formHari.trim(),
      jamMulai: formJamMulai.trim(),
      jamSelesai: formJamSelesai.trim(),
      pertemuanKe: parsedPertemuan,
      mingguKe: parsedMinggu,
      pertemuanPerMinggu: labPertemuanPerMinggu,
      totalPertemuan: selectedLab?.totalPertemuan ?? 12,
      tanggalPraktikum: formTanggalPraktikum.trim() || formatDateToWibIso(),
      gracePeriodMinutes: selectedLab?.gracePeriodMinutes ?? 15,
      lateFineAmount: selectedLab?.lateFineAmount ?? 10000,
      namaAsisten: userProfile.nama,
      asistenId: userProfile.uid,
    };

    const res = await handleCreateSession(payload);
    if (res.success) {
      Alert.alert('Sukses', 'Sesi praktikum baru berhasil ditambahkan ke Cloud Firestore.');
      setModalCreateVisible(false);
      setFormNamaPraktikum('');
      setFormTopik('');
    } else {
      Alert.alert('Gagal', res.message || 'Gagal menambahkan sesi ke Firestore');
    }
  };

  // Handler Buka Form Edit Sesi (SRS-FT-02)
  const onOpenEditModal = (sesi: any) => {
    if (sesi.statusSesi === 'SELESAI') {
      Alert.alert(
        'Sesi Telah Selesai',
        'Sesi praktikum yang sudah berstatus SELESAI telah dikunci dan tidak dapat diubah lagi.'
      );
      return;
    }
    setTargetSessionToEdit(sesi);
    setFormKode(sesi.kodeMataKuliah || 'PPK-2026');
    setFormNamaPraktikum(sesi.namaPraktikum || '');
    setFormTopik(sesi.topikMateri || '');
    setFormKelas(sesi.kelas || '');
    setFormClassId(
      sesi.classId || activeClasses.find((item) => item.code === sesi.kelas)?.id || ''
    );
    setFormRuangLab(sesi.ruangLab || '');
    setFormLabId(sesi.labId || '');
    setFormHari(sesi.hari || 'Senin');
    setFormJamMulai(sesi.jamMulai || '08:00');
    setFormJamSelesai(sesi.jamSelesai || '10:30');
    setFormPertemuanKe(String(sesi.pertemuanKe ?? 1));
    setFormMingguKe(String(sesi.mingguKe ?? 1));
    setFormTanggalPraktikum(sesi.tanggalPraktikum || formatDateToWibIso());
    setModalEditVisible(true);
  };

  // Handler Simpan Perubahan Sesi (SRS-FT-02)
  const onSubmitUpdateSession = async () => {
    if (!targetSessionToEdit) return;
    if (!formNamaPraktikum.trim() || !formClassId || !formKelas.trim() || !formLabId) {
      Alert.alert('Validasi Gagal', 'Nama praktikum, kelas, dan laboratorium wajib diisi.');
      return;
    }

    const selectedLab = activeLabs.find((lab) => lab.id === formLabId);
    const parsedPertemuan = Math.max(1, parseInt(formPertemuanKe, 10) || 1);
    const labPertemuanPerMinggu = selectedLab?.pertemuanPerMinggu ?? targetSessionToEdit.pertemuanPerMinggu ?? 2;
    const parsedMinggu = Math.max(
      1,
      parseInt(formMingguKe, 10) || Math.ceil(parsedPertemuan / labPertemuanPerMinggu)
    );

    const updatePayload = {
      kodeMataKuliah: formKode.trim(),
      namaPraktikum: formNamaPraktikum.trim(),
      topikMateri: formTopik.trim(),
      kelas: formKelas.trim(),
      classId: formClassId,
      labId: formLabId,
      ruangLab: selectedLab?.name || formRuangLab.trim(),
      hari: formHari.trim(),
      jamMulai: formJamMulai.trim(),
      jamSelesai: formJamSelesai.trim(),
      pertemuanKe: parsedPertemuan,
      mingguKe: parsedMinggu,
      pertemuanPerMinggu: labPertemuanPerMinggu,
      totalPertemuan: selectedLab?.totalPertemuan ?? targetSessionToEdit.totalPertemuan ?? 12,
      tanggalPraktikum: formTanggalPraktikum.trim() || formatDateToWibIso(),
    };

    const res = await handleUpdateSession(targetSessionToEdit.id, updatePayload);
    if (res.success) {
      Alert.alert('Sukses', 'Data sesi praktikum berhasil diperbarui di Cloud Firestore.');
      setModalEditVisible(false);
      setTargetSessionToEdit(null);
    } else {
      Alert.alert('Gagal', res.message || 'Gagal memperbarui data sesi');
    }
  };

  // Handler Buka Sesi (SRS-FT-02 & SRS-FT-04)
  const onConfirmOpenSession = async () => {
    if (!targetSessionToOpen) return;
    const res = await handleOpenSession(targetSessionToOpen.id, openCatatan);

    if (res.success) {
      setSelectedSessionId(targetSessionToOpen.id);
      setModalOpenVisible(false);
      setTargetSessionToOpen(null);
      Alert.alert('Sesi Dibuka', 'Sesi praktikum telah dibuka di Firestore. Praktikan dapat melakukan presensi secara live.');
    } else {
      Alert.alert('Gagal', res.message || 'Gagal membuka sesi praktikum');
    }
  };

  // Handler Tutup Sesi (SRS-FT-02 & SRS-FT-04)
  const onConfirmCloseSession = (sesi: any) => {
    Alert.alert(
      'Tutup Sesi Praktikum',
      `Tutup sesi "${sesi.namaPraktikum}" (${sesi.kelas})? Presensi praktikan akan dikunci.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Tutup Sekarang',
          style: 'destructive',
          onPress: async () => {
            const res = await handleCloseSession(sesi.id);
            if (res.success) {
              Alert.alert('Sesi Ditutup', 'Sesi praktikum selesai dan presensi telah dikunci di Firestore.');
            } else {
              Alert.alert('Gagal', res.message || 'Gagal menutup sesi praktikum');
            }
          },
        },
      ]
    );
  };

  // Handler Hapus Sesi (SRS-FT-02)
  const onConfirmDeleteSession = (sesi: any) => {
    Alert.alert(
      'Hapus Sesi Praktikum',
      `Apakah Anda yakin ingin menghapus dokumen sesi "${sesi.namaPraktikum}" dari Cloud Firestore?`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus Permanen',
          style: 'destructive',
          onPress: async () => {
            const res = await handleDeleteSession(sesi.id);
            if (res.success) {
              if (selectedSessionId === sesi.id) {
                setSelectedSessionId('');
              }
              Alert.alert('Berhasil Dihapus', 'Dokumen sesi telah dihapus dari Cloud Firestore.');
            } else {
              Alert.alert('Gagal', res.message || 'Gagal menghapus dokumen sesi');
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView
      edges={['top', 'right', 'bottom', 'left']}
      style={[styles.safeArea, { backgroundColor: tema.canvas }]}
    >
      <View style={[styles.container, { backgroundColor: tema.canvas }]}>
        {/* HEADER NAVIGASI */}
        <View style={[styles.navHeader, { backgroundColor: tema.surface, borderBottomColor: tema.border }]}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => {
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/(tabs)');
              }
            }}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
          >
            <Ionicons name="arrow-back" size={22} color={tema.textPrimary} />
          </TouchableOpacity>

          <View style={styles.navTitleWrap}>
            <Text style={[styles.navTitle, { color: tema.textPrimary }]}>
              Sesi Praktikum
            </Text>
            <Text style={[styles.navSubtitle, { color: tema.textSecondary }]}>
              Kelola jadwal praktikum
            </Text>
          </View>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
        >
          {/* BANNER GANGGUAN KONEKSI FIRESTORE */}
          {error && (
            <View style={styles.errorBanner}>
              <View style={{ flex: 1 }}>
                <Text style={styles.errorTitle}>Gangguan Koneksi Firestore</Text>
                <Text style={styles.errorDesc}>{error}</Text>
              </View>
              <TouchableOpacity style={styles.btnRetry} onPress={refresh}>
                <Text style={styles.btnRetryText}>Coba Lagi</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* =========================================================================
              VIEW KHUSUS ASISTEN (SRS-FT-02 & SRS-FT-04)
              ========================================================================= */}
          <View>
              
            {/* Action Bar Asisten */}
            <View style={styles.asistenActionBar}>
              <Text style={[styles.sectionHeading, { color: tema.textPrimary }]}>
                Daftar Sesi Laboratorium ({displayedSessions.length})
              </Text>

              <TouchableOpacity
                style={[styles.btnAddSession, { backgroundColor: tema.accent }]}
                onPress={() => {
                  // Pilih laboratorium pertama yang memang berhak dikelola akun Asprak saat ini
                  const defaultLab = manageableLabs[0] || null;
                  const nextPertemuan =
                    displayedSessions.filter((s: any) => s.labId === defaultLab?.id).length + 1;
                  const perMinggu = defaultLab?.pertemuanPerMinggu ?? 2;
                  setFormKode(defaultLab?.courseCode || 'PPK-2026');
                  setFormNamaPraktikum(defaultLab?.courseName ? `Praktikum ${defaultLab.courseName}` : '');
                  setFormTopik('');
                  setFormClassId(activeClasses[0]?.id || '');
                  setFormKelas(activeClasses[0]?.code || '');
                  setFormRuangLab(defaultLab?.name || '');
                  setFormLabId(defaultLab?.id || '');
                  setFormHari(defaultLab?.jadwalMingguan?.[0]?.hari || 'Senin');
                  setFormJamMulai(defaultLab?.jadwalMingguan?.[0]?.jamMulai || '08:00');
                  setFormJamSelesai(defaultLab?.jadwalMingguan?.[0]?.jamSelesai || '10:30');
                  setFormPertemuanKe(String(nextPertemuan));
                  setFormMingguKe(String(Math.ceil(nextPertemuan / perMinggu)));
                  setFormTanggalPraktikum(formatDateToWibIso());
                  setModalCreateVisible(true);
                }}
              >
                <Text style={styles.btnAddSessionText}>+ Buat Sesi</Text>
              </TouchableOpacity>
            </View>

              {/* Banner Penugasan Laboratorium Asprak (SRS-FT-20) */}
              <View style={[styles.asprakNoticeBox, { backgroundColor: tema.surfaceRaised, borderColor: tema.border }]}>
                <Ionicons name="shield-checkmark" size={18} color={accentFg} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.asprakNoticeTitle, { color: tema.textPrimary }]}>
                    Pengelolaan Sesi Terfokus Asprak
                  </Text>
                  <Text style={[styles.asprakNoticeSub, { color: tema.textSecondary }]}>
                    {assignedLabs.length > 0
                      ? `Lab Tanggung Jawab: ${assignedLabs.map((l: any) => l.name).join(', ')}`
                      : 'Menampilkan praktikum dan sesi yang Anda kelola pada laboratorium binaan.'}
                  </Text>
                </View>
              </View>

              {/* Komponen Rekap Live Asisten (SRS-FT-04) */}
              {activeSelectedSession && (
                <View style={styles.liveRecapContainer}>
                  <AttendanceRecapCard
                    session={activeSelectedSession}
                    attendances={(selectedSessionId === activeSelectedSession.id ? attendances : []) as any}
                    loading={loading || actionLoading}
                    isSelectionPending={isSessionSelectionPending}
                  />

                  {/* Rincian Ketepatan Waktu Presensi Mahasiswa (SRS-FT-21) */}
                  {selectedSessionId === activeSelectedSession.id && attendances.length > 0 && (
                    <View style={[styles.punctualityCard, { backgroundColor: tema.surface, borderColor: tema.border }]}>
                      <View style={styles.punctualityHeader}>
                        <Ionicons name="timer-outline" size={18} color={accentFg} />
                        <Text style={[styles.punctualityTitle, { color: tema.textPrimary }]}>
                          Ketepatan Waktu & Status Denda ({attendances.length} Mahasiswa)
                        </Text>
                      </View>
                      {attendances.map((item: any, idx: number) => {
                        const isAbsent =
                          item.statusKehadiran === 'TIDAK_HADIR' ||
                          item.attendancePunctuality === 'ABSENT';
                        const isLate = !isAbsent && Boolean(item.isLate || item.attendancePunctuality === 'LATE');
                        const badgeBg = isAbsent
                          ? '#FEE2E2'
                          : isLate
                            ? '#FEF3C7'
                            : (tema.statusHadirBg || '#E6F2ED');
                        const badgeColor = isAbsent
                          ? '#DC2626'
                          : isLate
                            ? '#D97706'
                            : (tema.statusHadir || '#0E6B47');
                        const badgeIcon = isAbsent
                          ? 'close-circle'
                          : isLate
                            ? 'alert-circle'
                            : 'checkmark-circle';
                        const badgeText = isAbsent
                          ? 'TIDAK HADIR'
                          : isLate
                            ? `TERLAMBAT (+${item.lateMinutes || 1} mnt)`
                            : 'TEPAT WAKTU';
                        return (
                          <View
                            key={item.id || item.studentId || idx}
                            style={[
                              styles.punctualityRow,
                              { borderBottomColor: tema.borderSubtle },
                              idx === attendances.length - 1 && { borderBottomWidth: 0 },
                            ]}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.punctualityName, { color: tema.textPrimary }]}>
                                {item.studentName || 'Praktikan'}
                              </Text>
                              <Text style={[styles.punctualityMeta, { color: tema.textSecondary }]}>
                                {item.studentNim || '-'} • {item.waktuPresensi || '-'}
                              </Text>
                            </View>
                            <View
                              style={[
                                styles.punctualityBadge,
                                { backgroundColor: badgeBg },
                              ]}
                            >
                              <Ionicons
                                name={badgeIcon}
                                size={13}
                                color={badgeColor}
                              />
                              <Text
                                style={[
                                  styles.punctualityBadgeText,
                                  { color: badgeColor },
                                ]}
                              >
                                {badgeText}
                              </Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              )}

              {/* Daftar Dokumen Sesi Asisten */}
              {loading ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator size="large" color={tema.accent} />
                  <Text style={[styles.loadingText, { color: tema.textMuted }]}>
                    Menghubungkan ke Cloud Firestore...
                  </Text>
                </View>
              ) : displayedSessions.length === 0 ? (
                <View style={[styles.emptyBox, { backgroundColor: tema.surface, borderColor: tema.border }]}>
                  <Ionicons name="calendar-outline" size={38} color={tema.textMuted} />
                  <Text style={[styles.emptyTitle, { color: tema.textPrimary }]}>
                    Belum Ada Dokumen Sesi di Firestore
                  </Text>
                  <Text style={[styles.emptyDesc, { color: tema.textSecondary }]}>
                    Gunakan tombol &quot;+ Buat Sesi&quot; untuk menambahkan sesi praktikum pada laboratorium tanggung jawab Anda.
                  </Text>
                </View>
              ) : (
                displayedSessions.map((sesi) => {
                  // Gunakan status efektif sesi (memperhitungkan penutupan otomatis setelah jadwalSelesaiAt)
                  const effectiveStatus = resolveEffectiveSessionStatus(sesi, nowTick);
                  const isOpen = isSessionOpenForAttendance(sesi, nowTick);
                  const isFinished = effectiveStatus === 'SELESAI';
                  const statusLabel = effectiveStatus;
                  const isSelected = activeSelectedSession?.id === sesi.id;

                  return (
                    <TouchableOpacity
                      key={sesi.id}
                      activeOpacity={0.85}
                      onPress={() => setSelectedSessionId(sesi.id)}
                      style={[
                        styles.sessionCard,
                        {
                          backgroundColor: tema.surface,
                          borderColor: isSelected ? tema.accent : tema.border,
                          borderWidth: isSelected ? 2 : 1,
                        },
                      ]}
                    >
                      <View style={styles.cardHeader}>
                        <View style={{ flex: 1 }}>
                          <View style={styles.kodeRow}>
                            <Text style={[styles.kodeBadge, { color: accentFg, borderColor: accentFg }]}>
                              {sesi.kodeMataKuliah || 'PRAK'}
                            </Text>
                            <Text style={[styles.kelasBadge, { backgroundColor: tema.surfaceRaised, color: tema.textSecondary }]}>
                              Kelas {sesi.kelas}
                            </Text>
                          </View>
                          <Text style={[styles.namaPraktikum, { color: tema.textPrimary }]}>
                            {sesi.namaPraktikum}
                          </Text>
                        </View>

                        <View
                          style={[
                            styles.statusPill,
                            { backgroundColor: isOpen ? tema.statusHadirBg || '#E6F2ED' : tema.surfaceRaised },
                          ]}
                        >
                          <View
                            style={[
                              styles.statusDot,
                              { backgroundColor: isOpen ? tema.statusHadir || '#0E6B47' : tema.textMuted },
                            ]}
                          />
                          <Text
                            style={[
                              styles.statusPillText,
                              { color: isOpen ? tema.statusHadir || '#0E6B47' : tema.textMuted },
                            ]}
                          >
                            {statusLabel}
                          </Text>
                        </View>
                      </View>

                      <Text style={[styles.topikText, { color: tema.textSecondary }]}>
                        Materi: {sesi.topikMateri || '-'}
                      </Text>

                      <View style={styles.detailRow}>
                        <Text style={[styles.metaText, { color: tema.textMuted }]}>
                          📍 {sesi.ruangLab}
                        </Text>
                        <Text style={[styles.metaText, { color: tema.textMuted }]}>
                          🗓️ Pertemuan {sesi.pertemuanKe ?? 1}/{sesi.totalPertemuan ?? 12} (Minggu {sesi.mingguKe ?? 1} · {sesi.pertemuanPerMinggu ?? 2}x/minggu)
                        </Text>
                        <Text style={[styles.metaText, { color: tema.textMuted }]}>
                          🕒 {sesi.hari}{sesi.tanggalPraktikum ? ` (${sesi.tanggalPraktikum})` : ''}, {sesi.jamMulai} - {sesi.jamSelesai} WIB
                        </Text>
                        <Text style={[styles.metaText, { color: tema.textMuted }]}>
                          👥 {sesi.daftarPeserta?.length || 0} Mahasiswa Terdaftar
                        </Text>
                      </View>

                      {sesi.catatanPembuka ? (
                        <View style={[styles.catatanBox, { backgroundColor: tema.accentSurface || '#E6F2ED' }]}>
                          <Text style={[styles.catatanText, { color: accentFg }]}>
                            📢 Pengumuman: {sesi.catatanPembuka}
                          </Text>
                        </View>
                      ) : null}

                      {/* Baris Tombol Aksi Asisten */}
                      <View style={[styles.cardActionRow, { borderTopColor: tema.borderSubtle }]}>
                        {isOpen ? (
                          <TouchableOpacity
                            style={[styles.btnActionControl, { backgroundColor: '#FEE2E2' }]}
                            onPress={() => onConfirmCloseSession(sesi)}
                            disabled={actionLoading}
                          >
                            <Ionicons name="lock-closed-outline" size={14} color="#DC2626" />
                            <Text style={[styles.btnActionControlText, { color: '#DC2626' }]}>
                              Tutup Sesi
                            </Text>
                          </TouchableOpacity>
                        ) : isFinished ? (
                          // Sesi berstatus SELESAI terkunci dan tidak dapat dibuka ulang sesuai validSessionTransition
                          <View
                            style={[styles.btnActionControl, { backgroundColor: tema.surfaceRaised, opacity: 0.7 }]}
                          >
                            <Ionicons name="checkmark-done-outline" size={14} color={tema.textMuted} />
                            <Text style={[styles.btnActionControlText, { color: tema.textMuted }]}>
                              Sesi Selesai
                            </Text>
                          </View>
                        ) : (
                          <TouchableOpacity
                            style={[styles.btnActionControl, { backgroundColor: tema.statusHadirBg || '#E6F2ED' }]}
                            onPress={() => {
                              setTargetSessionToOpen(sesi);
                              setOpenCatatan('');
                              setModalOpenVisible(true);
                            }}
                            disabled={actionLoading}
                          >
                            <Ionicons name="radio-outline" size={14} color={tema.statusHadir || '#0E6B47'} />
                            <Text style={[styles.btnActionControlText, { color: tema.statusHadir || '#0E6B47' }]}>
                              Buka Sesi
                            </Text>
                          </TouchableOpacity>
                        )}

                        <TouchableOpacity
                          style={[
                            styles.btnActionSecondary,
                            { borderColor: tema.border },
                            sesi.statusSesi === 'SELESAI' && { opacity: 0.4 },
                          ]}
                          onPress={() => onOpenEditModal(sesi)}
                          disabled={actionLoading}
                        >
                          <Ionicons name="create-outline" size={14} color={tema.textSecondary} />
                          <Text style={[styles.btnActionSecondaryText, { color: tema.textSecondary }]}>
                            {sesi.statusSesi === 'SELESAI' ? 'Terkunci' : 'Ubah'}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[styles.btnActionSecondary, { borderColor: tema.border }]}
                          onPress={() => onConfirmDeleteSession(sesi)}
                          disabled={actionLoading}
                        >
                          <Ionicons name="trash-outline" size={14} color="#EF4444" />
                          <Text style={[styles.btnActionSecondaryText, { color: '#EF4444' }]}>
                            Hapus
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </View>
        </ScrollView>

        {/* MODAL BUAT SESI BARU (ASISTEN - SRS-FT-02) */}
        <Modal
          visible={modalCreateVisible}
          transparent
          statusBarTranslucent
          animationType="slide"
          onRequestClose={() => setModalCreateVisible(false)}
        >
          {/* KeyboardAvoidingView + ScrollView memastikan seluruh input dan tombol tetap terlihat di atas keyboard */}
          <KeyboardAvoidingView
            style={styles.modalOverlay}
            behavior="padding"
          >
            <View style={[styles.modalBox, { backgroundColor: tema.surface }]}>
              <ScrollView
                ref={createModalScrollRef}
                contentContainerStyle={styles.modalScrollContent}
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets
                showsVerticalScrollIndicator={false}
              >
                <Text style={[styles.modalTitle, { color: tema.textPrimary }]}>
                  Tambah Sesi Praktikum
                </Text>
                <Text style={[styles.modalSub, { color: tema.textSecondary }]}>
                  Data akan tersimpan secara permanen di Cloud Firestore
                </Text>

                <TextInput
                  style={[styles.modalInput, { borderColor: tema.border, color: tema.textPrimary }]}
                  placeholder="Kode Mata Kuliah (cth: PPK-2026)"
                  placeholderTextColor={tema.textMuted}
                  value={formKode}
                  onChangeText={setFormKode}
                />

                <TextInput
                  style={[styles.modalInput, { borderColor: tema.border, color: tema.textPrimary }]}
                  placeholder="Nama Praktikum (cth: Praktikum Perangkat Keras)"
                  placeholderTextColor={tema.textMuted}
                  value={formNamaPraktikum}
                  onChangeText={setFormNamaPraktikum}
                />

                <TextInput
                  style={[styles.modalInput, { borderColor: tema.border, color: tema.textPrimary }]}
                  placeholder="Topik / Materi (cth: Modul 3: Cloud Firestore)"
                  placeholderTextColor={tema.textMuted}
                  value={formTopik}
                  onChangeText={setFormTopik}
                />

                <Text style={[styles.labSelectorLabel, { color: tema.textSecondary }]}>Laboratorium untuk presensi lokasi</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.labSelectorRow}
                >
                  {manageableLabs.map((lab) => (
                    <TouchableOpacity
                      key={lab.id}
                      style={[
                        styles.labOption,
                        { borderColor: formLabId === lab.id ? tema.accent : tema.border },
                        formLabId === lab.id && { backgroundColor: tema.accentSurface },
                      ]}
                      onPress={() => {
                        setFormLabId(lab.id);
                        setFormRuangLab(lab.name);
                      }}
                    >
                      <Text style={[styles.labOptionText, { color: formLabId === lab.id ? accentFg : tema.textSecondary }]}>
                        {lab.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                  {manageableLabs.length === 0 && (
                    <Text style={styles.labEmptyText}>
                      Belum ada laboratorium aktif yang ditugaskan kepada akun Anda. Hubungi Aslab untuk penugasan lab.
                    </Text>
                  )}
                </ScrollView>

                {/* Kebijakan Grace Period, Denda & Pertemuan Mingguan (SRS-FT-21) */}
                {formLabId ? (
                  <View style={[styles.policyBanner, { backgroundColor: tema.surfaceRaised, borderColor: tema.border }]}>
                    <Ionicons name="information-circle-outline" size={16} color={accentFg} />
                    <Text style={[styles.policyBannerText, { color: tema.textSecondary }]}>
                      Toleransi{' '}
                      <Text style={{ fontWeight: '700', color: tema.textPrimary }}>
                        {manageableLabs.find((l) => l.id === formLabId)?.gracePeriodMinutes ?? 15} mnt pasca mulai
                      </Text>
                      {' · '}
                      <Text style={{ fontWeight: '700', color: accentFg }}>
                        {manageableLabs.find((l) => l.id === formLabId)?.pertemuanPerMinggu ?? 2}x/minggu
                      </Text>
                      {' · Denda '}
                      <Text style={{ fontWeight: '700', color: '#D97706' }}>
                        Rp {Number(manageableLabs.find((l) => l.id === formLabId)?.lateFineAmount ?? 10000).toLocaleString('id-ID')}
                      </Text>
                    </Text>
                  </View>
                ) : null}

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    style={[styles.modalInput, { flex: 1, borderColor: tema.border, color: tema.textPrimary }]}
                    placeholder="Pertemuan ke- (cth: 1)"
                    keyboardType="number-pad"
                    placeholderTextColor={tema.textMuted}
                    value={formPertemuanKe}
                    onChangeText={setFormPertemuanKe}
                    onFocus={() => scrollModalToBottom(createModalScrollRef)}
                  />
                  <TextInput
                    style={[styles.modalInput, { flex: 1, borderColor: tema.border, color: tema.textPrimary }]}
                    placeholder="Minggu ke- (cth: 1)"
                    keyboardType="number-pad"
                    placeholderTextColor={tema.textMuted}
                    value={formMingguKe}
                    onChangeText={setFormMingguKe}
                    onFocus={() => scrollModalToBottom(createModalScrollRef)}
                  />
                </View>

                <TextInput
                  style={[styles.modalInput, { borderColor: tema.border, color: tema.textPrimary }]}
                  placeholder="Tanggal Praktikum (YYYY-MM-DD)"
                  placeholderTextColor={tema.textMuted}
                  value={formTanggalPraktikum}
                  onChangeText={setFormTanggalPraktikum}
                  onFocus={() => scrollModalToBottom(createModalScrollRef)}
                />

                <Text style={[styles.labSelectorLabel, { color: tema.textSecondary }]}>Kelas aktif</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.labSelectorRow}>
                  {activeClasses.map((classItem) => (
                    <TouchableOpacity
                      key={classItem.id}
                      style={[
                        styles.labOption,
                        { borderColor: formClassId === classItem.id ? tema.accent : tema.border },
                        formClassId === classItem.id && { backgroundColor: tema.accentSurface },
                      ]}
                      onPress={() => {
                        setFormClassId(classItem.id);
                        setFormKelas(classItem.code);
                      }}
                    >
                      <Text style={[styles.labOptionText, { color: formClassId === classItem.id ? tema.accent : tema.textSecondary }]}>
                        {classItem.code}
                      </Text>
                    </TouchableOpacity>
                  ))}
                  {activeClasses.length === 0 ? <Text style={styles.labEmptyText}>Belum ada kelas aktif. Minta Aslab membuat kelas.</Text> : null}
                </ScrollView>
                <TextInput
                  style={[styles.modalInput, { borderColor: tema.border, color: tema.textPrimary }]}
                  placeholder="Ruang Lab"
                  placeholderTextColor={tema.textMuted}
                  value={formRuangLab}
                  editable={false}
                />

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    style={[styles.modalInput, { flex: 1, borderColor: tema.border, color: tema.textPrimary }]}
                    placeholder="Hari"
                    placeholderTextColor={tema.textMuted}
                    value={formHari}
                    onChangeText={setFormHari}
                    onFocus={() => scrollModalToBottom(createModalScrollRef)}
                  />
                  <TextInput
                    style={[styles.modalInput, { flex: 1, borderColor: tema.border, color: tema.textPrimary }]}
                    placeholder="08:00 - 10:30"
                    placeholderTextColor={tema.textMuted}
                    value={`${formJamMulai} - ${formJamSelesai}`}
                    onFocus={() => scrollModalToBottom(createModalScrollRef)}
                    onChangeText={(val) => {
                      const parts = val.split('-');
                      if (parts[0]) setFormJamMulai(parts[0].trim());
                      if (parts[1]) setFormJamSelesai(parts[1].trim());
                    }}
                  />
                </View>

                <View style={styles.modalBtnRow}>
                  <TouchableOpacity
                    style={[styles.btnModalCancel, { backgroundColor: tema.surfaceRaised }]}
                    onPress={() => setModalCreateVisible(false)}
                  >
                    <Text style={{ color: tema.textPrimary }}>Batal</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.btnModalSubmit, { backgroundColor: tema.accent }]}
                    onPress={onSubmitCreateSession}
                    disabled={actionLoading}
                  >
                    <Text style={styles.btnModalSubmitText}>
                      {actionLoading ? 'Menyimpan...' : 'Simpan ke Firestore'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* MODAL UBAH SESI (ASISTEN - SRS-FT-02) */}
        <Modal
          visible={modalEditVisible}
          transparent
          statusBarTranslucent
          animationType="slide"
          onRequestClose={() => setModalEditVisible(false)}
        >
          <KeyboardAvoidingView
            style={styles.modalOverlay}
            behavior="padding"
          >
            <View style={[styles.modalBox, { backgroundColor: tema.surface }]}>
              <ScrollView
                ref={editModalScrollRef}
                contentContainerStyle={styles.modalScrollContent}
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets
                showsVerticalScrollIndicator={false}
              >
                <Text style={[styles.modalTitle, { color: tema.textPrimary }]}>
                  Ubah Sesi Praktikum
                </Text>
                <Text style={[styles.modalSub, { color: tema.textSecondary }]}>
                  Memperbarui dokumen sesi di Cloud Firestore
                </Text>

                <TextInput
                  style={[styles.modalInput, { borderColor: tema.border, color: tema.textPrimary }]}
                  placeholder="Nama Praktikum"
                  placeholderTextColor={tema.textMuted}
                  value={formNamaPraktikum}
                  onChangeText={setFormNamaPraktikum}
                />

                <TextInput
                  style={[styles.modalInput, { borderColor: tema.border, color: tema.textPrimary }]}
                  placeholder="Topik Materi"
                  placeholderTextColor={tema.textMuted}
                  value={formTopik}
                  onChangeText={setFormTopik}
                />

                <Text style={[styles.labSelectorLabel, { color: tema.textSecondary }]}>Laboratorium untuk presensi lokasi</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.labSelectorRow}
                >
                  {manageableLabs.map((lab) => (
                    <TouchableOpacity
                      key={lab.id}
                      style={[
                        styles.labOption,
                        { borderColor: formLabId === lab.id ? tema.accent : tema.border },
                        formLabId === lab.id && { backgroundColor: tema.accentSurface },
                      ]}
                      onPress={() => {
                        setFormLabId(lab.id);
                        setFormRuangLab(lab.name);
                      }}
                    >
                      <Text style={[styles.labOptionText, { color: formLabId === lab.id ? accentFg : tema.textSecondary }]}>
                        {lab.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                  {manageableLabs.length === 0 && (
                    <Text style={styles.labEmptyText}>
                      Belum ada laboratorium aktif yang ditugaskan kepada akun Anda.
                    </Text>
                  )}
                </ScrollView>

                {/* Kebijakan Grace Period, Denda & Pertemuan Mingguan (SRS-FT-21) */}
                {formLabId ? (
                  <View style={[styles.policyBanner, { backgroundColor: tema.surfaceRaised, borderColor: tema.border }]}>
                    <Ionicons name="information-circle-outline" size={16} color={accentFg} />
                    <Text style={[styles.policyBannerText, { color: tema.textSecondary }]}>
                      Toleransi{' '}
                      <Text style={{ fontWeight: '700', color: tema.textPrimary }}>
                        {manageableLabs.find((l) => l.id === formLabId)?.gracePeriodMinutes ?? 15} mnt pasca mulai
                      </Text>
                      {' · '}
                      <Text style={{ fontWeight: '700', color: accentFg }}>
                        {manageableLabs.find((l) => l.id === formLabId)?.pertemuanPerMinggu ?? 2}x/minggu
                      </Text>
                      {' · Denda '}
                      <Text style={{ fontWeight: '700', color: '#D97706' }}>
                        Rp {Number(manageableLabs.find((l) => l.id === formLabId)?.lateFineAmount ?? 10000).toLocaleString('id-ID')}
                      </Text>
                    </Text>
                  </View>
                ) : null}

                <Text style={[styles.labSelectorLabel, { color: tema.textSecondary }]}>Kelas aktif</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.labSelectorRow}>
                  {activeClasses.map((classItem) => (
                    <TouchableOpacity
                      key={classItem.id}
                      style={[
                        styles.labOption,
                        { borderColor: formClassId === classItem.id ? tema.accent : tema.border },
                        formClassId === classItem.id && { backgroundColor: tema.accentSurface },
                      ]}
                      onPress={() => {
                        setFormClassId(classItem.id);
                        setFormKelas(classItem.code);
                      }}
                    >
                      <Text style={[styles.labOptionText, { color: formClassId === classItem.id ? tema.accent : tema.textSecondary }]}>
                        {classItem.code}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <TextInput
                  style={[styles.modalInput, { borderColor: tema.border, color: tema.textPrimary }]}
                  placeholder="Ruang Lab"
                  placeholderTextColor={tema.textMuted}
                  value={formRuangLab}
                  editable={false}
                />

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    style={[styles.modalInput, { flex: 1, borderColor: tema.border, color: tema.textPrimary }]}
                    placeholder="Pertemuan ke-"
                    keyboardType="number-pad"
                    placeholderTextColor={tema.textMuted}
                    value={formPertemuanKe}
                    onChangeText={setFormPertemuanKe}
                    onFocus={() => scrollModalToBottom(editModalScrollRef)}
                  />
                  <TextInput
                    style={[styles.modalInput, { flex: 1, borderColor: tema.border, color: tema.textPrimary }]}
                    placeholder="Minggu ke-"
                    keyboardType="number-pad"
                    placeholderTextColor={tema.textMuted}
                    value={formMingguKe}
                    onChangeText={setFormMingguKe}
                    onFocus={() => scrollModalToBottom(editModalScrollRef)}
                  />
                </View>

                <TextInput
                  style={[styles.modalInput, { borderColor: tema.border, color: tema.textPrimary }]}
                  placeholder="Tanggal Praktikum (YYYY-MM-DD)"
                  placeholderTextColor={tema.textMuted}
                  value={formTanggalPraktikum}
                  onChangeText={setFormTanggalPraktikum}
                  onFocus={() => scrollModalToBottom(editModalScrollRef)}
                />

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    style={[styles.modalInput, { flex: 1, borderColor: tema.border, color: tema.textPrimary }]}
                    placeholder="Hari"
                    placeholderTextColor={tema.textMuted}
                    value={formHari}
                    onChangeText={setFormHari}
                    onFocus={() => scrollModalToBottom(editModalScrollRef)}
                  />
                  <TextInput
                    style={[styles.modalInput, { flex: 1, borderColor: tema.border, color: tema.textPrimary }]}
                    placeholder="08:00 - 10:30"
                    placeholderTextColor={tema.textMuted}
                    value={`${formJamMulai} - ${formJamSelesai}`}
                    onFocus={() => scrollModalToBottom(editModalScrollRef)}
                    onChangeText={(val) => {
                      const parts = val.split('-');
                      if (parts[0]) setFormJamMulai(parts[0].trim());
                      if (parts[1]) setFormJamSelesai(parts[1].trim());
                    }}
                  />
                </View>

                <View style={styles.modalBtnRow}>
                  <TouchableOpacity
                    style={[styles.btnModalCancel, { backgroundColor: tema.surfaceRaised }]}
                    onPress={() => setModalEditVisible(false)}
                  >
                    <Text style={{ color: tema.textPrimary }}>Batal</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.btnModalSubmit, { backgroundColor: tema.accent }]}
                    onPress={onSubmitUpdateSession}
                    disabled={actionLoading}
                  >
                    <Text style={styles.btnModalSubmitText}>
                      {actionLoading ? 'Menyimpan...' : 'Perbarui Sesi'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* MODAL BUKA SESI (ASISTEN - SRS-FT-02 & SRS-FT-04) */}
        <Modal
          visible={modalOpenVisible}
          transparent
          statusBarTranslucent
          animationType="fade"
          onRequestClose={() => setModalOpenVisible(false)}
        >
          <KeyboardAvoidingView
            style={styles.modalOverlay}
            behavior="padding"
          >
            <View style={[styles.modalBox, { backgroundColor: tema.surface }]}>
              <ScrollView
                ref={openModalScrollRef}
                contentContainerStyle={styles.modalScrollContent}
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets
                showsVerticalScrollIndicator={false}
              >
                <Text style={[styles.modalTitle, { color: tema.textPrimary }]}>
                  Buka Sesi Praktikum
                </Text>
                <Text style={[styles.modalSub, { color: tema.textSecondary }]}>
                  {targetSessionToOpen?.namaPraktikum} ({targetSessionToOpen?.kelas})
                </Text>

                <View style={[styles.modalInput, { borderColor: tema.border, justifyContent: 'center' }]}>
                  <Text style={{ color: tema.textPrimary }}>
                    {targetSessionToOpen?.ruangLab || 'Laboratorium belum dipilih'}
                  </Text>
                </View>

                {/* Info Kebijakan Toleransi & Denda Sesi (SRS-FT-21) */}
                <View style={[styles.policyBanner, { backgroundColor: tema.surfaceRaised, borderColor: tema.border, marginBottom: 10 }]}>
                  <Ionicons name="information-circle-outline" size={16} color={accentFg} />
                  <Text style={[styles.policyBannerText, { color: tema.textSecondary }]}>
                    Toleransi keterlambatan:{' '}
                    <Text style={{ fontWeight: '700', color: tema.textPrimary }}>
                      {targetSessionToOpen?.gracePeriodMinutes ?? 15} menit
                    </Text>
                    {' · Denda: '}
                    <Text style={{ fontWeight: '700', color: '#D97706' }}>
                      Rp {Number(targetSessionToOpen?.lateFineAmount ?? 10000).toLocaleString('id-ID')}
                    </Text>
                  </Text>
                </View>

                <TextInput
                  style={[styles.modalInput, { borderColor: tema.border, color: tema.textPrimary, height: 75 }]}
                  placeholder="Catatan / Pengumuman untuk praktikan (opsional)"
                  placeholderTextColor={tema.textMuted}
                  multiline
                  numberOfLines={3}
                  value={openCatatan}
                  onChangeText={setOpenCatatan}
                  onFocus={() => scrollModalToBottom(openModalScrollRef)}
                />

                <View style={styles.modalBtnRow}>
                  <TouchableOpacity
                    style={[styles.btnModalCancel, { backgroundColor: tema.surfaceRaised }]}
                    onPress={() => setModalOpenVisible(false)}
                  >
                    <Text style={{ color: tema.textPrimary }}>Batal</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.btnModalSubmit, { backgroundColor: tema.statusHadir || '#0E6B47' }]}
                    onPress={onConfirmOpenSession}
                    disabled={actionLoading}
                  >
                    <Text style={styles.btnModalSubmitText}>Buka Sekarang</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </View>
    </SafeAreaView>
  );
}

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
  presensiLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  presensiLinkText: {
    fontSize: 12,
    fontWeight: '700',
  },
  roleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 8,
  },
  roleBarLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  roleTabs: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
  },
  roleTabItem: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 6,
    alignItems: 'center',
  },
  roleTabItemActive: {
    elevation: 1,
  },
  roleTabText: {
    fontSize: 11,
    fontWeight: '700',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    borderColor: '#DC2626',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    gap: 8,
  },
  errorTitle: {
    color: '#DC2626',
    fontWeight: '700',
    fontSize: 13,
  },
  errorDesc: {
    color: '#7F1D1D',
    fontSize: 11,
    marginTop: 2,
  },
  btnRetry: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  btnRetryText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  asistenActionBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sectionHeading: {
    fontSize: 16,
    fontWeight: '800',
  },
  sectionSub: {
    fontSize: 12,
    marginTop: 2,
  },
  btnAddSession: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  btnAddSessionText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  btnSeed: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  btnSeedText: {
    fontSize: 12,
    fontWeight: '700',
  },
  liveRecapContainer: {
    marginBottom: 14,
  },
  loadingBox: {
    padding: 30,
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 13,
    marginTop: 8,
  },
  emptyBox: {
    padding: 24,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    marginVertical: 10,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 10,
  },
  emptyDesc: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
  btnSeedFull: {
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  btnSeedFullText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  sessionCard: {
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  kodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  kodeBadge: {
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  kelasBadge: {
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  namaPraktikum: {
    fontSize: 15,
    fontWeight: '700',
  },
  topikText: {
    fontSize: 13,
    marginTop: 2,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    gap: 4,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  detailRow: {
    marginTop: 8,
    gap: 3,
  },
  metaText: {
    fontSize: 12,
  },
  catatanBox: {
    padding: 8,
    borderRadius: 8,
    marginTop: 8,
  },
  catatanText: {
    fontSize: 12,
    fontWeight: '600',
  },
  cardActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  btnActionControl: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  btnActionControlText: {
    fontSize: 12,
    fontWeight: '700',
  },
  btnActionSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  btnActionSecondaryText: {
    fontSize: 12,
    fontWeight: '600',
  },
  mhsHeaderCard: {
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
  },
  mhsLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  mhsName: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 2,
  },
  mhsMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  btnGoPresensi: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 12,
  },
  btnGoPresensiText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  closedNotice: {
    padding: 8,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
  },
  closedNoticeText: {
    fontSize: 12,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: '#00000060',
    justifyContent: 'center',
    padding: 20,
  },
  modalBox: {
    borderRadius: 16,
    padding: 20,
    elevation: 6,
    maxHeight: '90%',
  },
  modalScrollContent: {
    paddingBottom: 6,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  modalSub: {
    fontSize: 12,
    marginBottom: 14,
    marginTop: 2,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    marginBottom: 10,
  },
  labSelectorLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 6,
  },
  labSelectorRow: {
    gap: 7,
    paddingBottom: 12,
  },
  labOption: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  labOptionText: {
    fontSize: 11,
    fontWeight: '700',
  },
  labEmptyText: {
    color: '#DC2626',
    fontSize: 11,
    paddingVertical: 7,
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 8,
  },
  btnModalCancel: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
  },
  btnModalSubmit: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  btnModalSubmitText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  asprakNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  asprakNoticeTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  asprakNoticeSub: {
    fontSize: 11,
    marginTop: 2,
    lineHeight: 16,
  },
  punctualityCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 10,
    gap: 8,
  },
  punctualityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  punctualityTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  punctualityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 8,
  },
  punctualityName: {
    fontSize: 13,
    fontWeight: '600',
  },
  punctualityMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  punctualityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  punctualityBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  policyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    marginVertical: 6,
  },
  policyBannerText: {
    fontSize: 11,
    flex: 1,
  },
});
