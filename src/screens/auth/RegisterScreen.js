/**
 * @file src/screens/auth/RegisterScreen.js
 * @description Antarmuka Form Registrasi pengguna baru khusus praktikan berbasis Firebase Authentication.
 * Menyediakan pemilihan peran (Role Selector), input NIM/NIP, kelas praktikum kondisional,
 * serta validasi konfirmasi kata sandi dan integritas data input.
 *
 * @author Azlan (feature/auth-user-management)
 * @srs SRS-FT-01, SRS-FT-08
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BrandLogo } from '../../components/common/BrandLogo';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';

/**
 * Komponen Layar Registrasi
 * @param {Object} props
 * @param {Function} [props.onNavigateToLogin] - Callback navigasi kembali ke LoginScreen
 */
const RegisterScreen = ({ onNavigateToLogin }) => {
  const { register } = useAuth();
  const { tema, modeTema, toggleModeTema } = useApp();
  const isDark = modeTema === 'dark';

  // State data formulir pendaftaran
  const [nama, setNama] = useState('');
  const [nomorInduk, setNomorInduk] = useState('');
  const role = 'praktikan';
  const [kelas, setKelas] = useState('A');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // State tampilan interaktif
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  /**
   * Menangani submit form pendaftaran
   */
  const handleRegister = async () => {
    // Validasi kelengkapan form
    const cleanNama = nama.trim();
    const cleanNomorInduk = nomorInduk.trim();
    const cleanEmail = email.trim();

    if (!cleanNama) {
      setErrorMessage('Nama lengkap wajib diisi.');
      return;
    }

    if (!cleanNomorInduk) {
      setErrorMessage('NIM wajib diisi.');
      return;
    }

    if (!cleanEmail) {
      setErrorMessage('Alamat email wajib diisi.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      setErrorMessage('Format alamat email tidak valid.');
      return;
    }

    if (password.length < 6) {
      setErrorMessage('Kata sandi harus terdiri dari minimal 6 karakter.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setErrorMessage('');
    setLoading(true);

    try {
      await register({
      email: cleanEmail,
      password,
      nama: cleanNama,
      nomorInduk: cleanNomorInduk,
      kelas,
    });
      // Pendaftaran berhasil, AuthContext secara otomatis memperbarui state login
    } catch (error) {
      setErrorMessage(error.message || 'Gagal mendaftarkan akun. Silakan coba kembali.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'right', 'bottom', 'left']}
      style={[styles.safeArea, { backgroundColor: tema.canvas }]}
    >
      {/* Gunakan behavior="padding" lintas platform agar form registrasi tidak terhalang keyboard Android/iOS */}
      <KeyboardAvoidingView
        behavior="padding"
        style={styles.keyboardContainer}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {/* Switcher Tema Terang / Gelap */}
          <View style={styles.themeBar}>
            <TouchableOpacity
              onPress={toggleModeTema}
              style={[
                styles.themeToggleBtn,
                { backgroundColor: tema.surface, borderColor: tema.border },
              ]}
              accessibilityRole="button"
              accessibilityLabel={isDark ? 'Beralih ke tema terang' : 'Beralih ke tema gelap'}
            >
              <Ionicons
                name={isDark ? 'sunny-outline' : 'moon-outline'}
                size={15}
                color={isDark ? tema.accentText : tema.accent}
              />
              <Text style={[styles.themeToggleText, { color: tema.textSecondary }]}>
                {isDark ? 'Tema Gelap' : 'Tema Terang'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Header Visual */}
          <View style={styles.headerContainer}>
            <TouchableOpacity
              onPress={onNavigateToLogin}
              style={[styles.backButton, { backgroundColor: tema.surface, borderColor: tema.border }]}
              disabled={loading}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="arrow-back" size={22} color={tema.textPrimary} />
            </TouchableOpacity>
            <View style={styles.headerTitles}>
              <Text style={[styles.appTitle, { color: tema.textPrimary }]}>Daftar Akun Baru</Text>
              <Text style={[styles.appSubtitle, { color: tema.textSecondary }]}>
                Lengkapi identitas untuk mendaftar sebagai peserta praktikum
              </Text>
            </View>
            <View
              style={[
                styles.logoBadge,
                {
                  backgroundColor: isDark ? '#0B3B2B' : '#FFFFFF',
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.16)' : tema.border,
                },
              ]}
            >
              <BrandLogo
                size={32}
                mode={modeTema}
                accessibilityLabel="Logo VERVE Presensi Praktikum"
              />
            </View>
          </View>

          {/* Kotak Formulir */}
          <View
            style={[
              styles.cardContainer,
              { backgroundColor: tema.surface, borderColor: tema.border },
              tema.cardShadow,
            ]}
          >
            {/* Banner Error */}
            {errorMessage ? (
              <View style={styles.errorBanner}>
                <Ionicons name="alert-circle" size={20} color="#DC2626" />
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            ) : null}

            {/* Input Nama Lengkap */}
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: tema.textPrimary }]}>Nama Lengkap</Text>
              <View style={[styles.inputWrapper, { backgroundColor: tema.surfaceRaised, borderColor: tema.border }]}>
                <Ionicons
                  name="person-outline"
                  size={20}
                  color={tema.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={[styles.textInput, { color: tema.textPrimary }]}
                  placeholder="Nama Lengkap Anda"
                  placeholderTextColor={tema.textMuted}
                  value={nama}
                  onChangeText={(text) => {
                    setNama(text);
                    if (errorMessage) setErrorMessage('');
                  }}
                  autoCapitalize="words"
                  editable={!loading}
                />
              </View>
            </View>

            {/* Input NIM / NIP */}
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: tema.textPrimary }]}>
                {role === 'praktikan' ? 'Nomor Induk Mahasiswa (NIM)' : 'NIP / ID Asisten'}
              </Text>
              <View style={[styles.inputWrapper, { backgroundColor: tema.surfaceRaised, borderColor: tema.border }]}>
                <Ionicons
                  name="card-outline"
                  size={20}
                  color={tema.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={[styles.textInput, { color: tema.textPrimary }]}
                  placeholder={
                    role === 'praktikan' ? 'contoh: 21120121140001' : 'contoh: AST-001'
                  }
                  placeholderTextColor={tema.textMuted}
                  value={nomorInduk}
                  onChangeText={(text) => {
                    setNomorInduk(text);
                    if (errorMessage) setErrorMessage('');
                  }}
                  keyboardType="default"
                  editable={!loading}
                />
              </View>
            </View>

            {/* Input Pilihan Kelas (Khusus Praktikan) */}
            {role === 'praktikan' && (
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: tema.textPrimary }]}>Kelas Praktikum</Text>
                <View style={styles.classChipsWrapper}>
                  {['A', 'B', 'C', 'D'].map((kelasItem) => {
                    const active = kelas === kelasItem;
                    return (
                      <TouchableOpacity
                        key={kelasItem}
                        style={[
                          styles.classChip,
                          { backgroundColor: tema.surfaceRaised, borderColor: tema.border },
                          active && {
                            backgroundColor: tema.accentSurface,
                            borderColor: tema.accent,
                          },
                        ]}
                        onPress={() => setKelas(kelasItem)}
                        disabled={loading}
                      >
                        <Text
                          style={[
                            styles.classChipText,
                            { color: tema.textSecondary },
                            active && {
                              color: isDark ? tema.accentText : tema.accent,
                              fontWeight: '700',
                            },
                          ]}
                        >
                          Kelas {kelasItem}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Input Email */}
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: tema.textPrimary }]}>Alamat Email</Text>
              <View style={[styles.inputWrapper, { backgroundColor: tema.surfaceRaised, borderColor: tema.border }]}>
                <Ionicons
                  name="mail-outline"
                  size={20}
                  color={tema.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={[styles.textInput, { color: tema.textPrimary }]}
                  placeholder="contoh: nama@students.undip.ac.id"
                  placeholderTextColor={tema.textMuted}
                  value={email}
                  onChangeText={(text) => {
                    setEmail(text);
                    if (errorMessage) setErrorMessage('');
                  }}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!loading}
                />
              </View>
            </View>

            {/* Input Password */}
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: tema.textPrimary }]}>Kata Sandi (Min. 6 Karakter)</Text>
              <View style={[styles.inputWrapper, { backgroundColor: tema.surfaceRaised, borderColor: tema.border }]}>
                <Ionicons
                  name="lock-closed-outline"
                  size={20}
                  color={tema.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={[styles.textInput, { color: tema.textPrimary }]}
                  placeholder="Buat kata sandi akun"
                  placeholderTextColor={tema.textMuted}
                  value={password}
                  onChangeText={(text) => {
                    setPassword(text);
                    if (errorMessage) setErrorMessage('');
                  }}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  editable={!loading}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword(!showPassword)}
                  style={styles.eyeButton}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={tema.textMuted}
                  />
                </TouchableOpacity>
              </View>
            </View>

            {/* Input Konfirmasi Password */}
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: tema.textPrimary }]}>Konfirmasi Kata Sandi</Text>
              <View style={[styles.inputWrapper, { backgroundColor: tema.surfaceRaised, borderColor: tema.border }]}>
                <Ionicons
                  name="shield-outline"
                  size={20}
                  color={tema.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={[styles.textInput, { color: tema.textPrimary }]}
                  placeholder="Ulangi kata sandi"
                  placeholderTextColor={tema.textMuted}
                  value={confirmPassword}
                  onChangeText={(text) => {
                    setConfirmPassword(text);
                    if (errorMessage) setErrorMessage('');
                  }}
                  secureTextEntry={!showConfirmPassword}
                  autoCapitalize="none"
                  editable={!loading}
                />
                <TouchableOpacity
                  onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                  style={styles.eyeButton}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons
                    name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={tema.textMuted}
                  />
                </TouchableOpacity>
              </View>
            </View>

            {/* Tombol Aksi Daftar */}
            <TouchableOpacity
              style={[styles.primaryButton, { backgroundColor: tema.accent }, loading && styles.buttonDisabled]}
              onPress={handleRegister}
              disabled={loading}
              activeOpacity={0.8}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <View style={styles.buttonContent}>
                  <Text style={styles.primaryButtonText}>Daftar Akun</Text>
                  <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
                </View>
              )}
            </TouchableOpacity>
          </View>

          {/* Footer Navigasi kembali ke Login */}
          <View style={styles.footerContainer}>
            <Text style={[styles.footerText, { color: tema.textSecondary }]}>Sudah memiliki akun praktikum?</Text>
            <TouchableOpacity
              onPress={onNavigateToLogin}
              disabled={loading}
              style={styles.loginLink}
            >
              <Text style={[styles.loginLinkText, { color: isDark ? tema.accentText : tema.accent }]}>
                Masuk di sini
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F4F4F5',
  },
  keyboardContainer: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  themeBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: 12,
  },
  themeToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  themeToggleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  headerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
    gap: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitles: {
    flex: 1,
  },
  logoBadge: {
    width: 46,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  appTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  appSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  cardContainer: {
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 18,
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: '#991B1B',
    fontWeight: '500',
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#27272A',
    marginBottom: 8,
  },
  roleSelectorWrapper: {
    flexDirection: 'row',
    backgroundColor: '#F4F4F5',
    borderRadius: 12,
    padding: 4,
    gap: 6,
  },
  roleOption: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 8,
    gap: 6,
  },
  roleOptionActive: {
    backgroundColor: '#0E6B47',
    shadowColor: '#0E6B47',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  roleText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#52525B',
  },
  roleTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  classChipsWrapper: {
    flexDirection: 'row',
    gap: 8,
  },
  classChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    backgroundColor: '#FAFAFA',
    alignItems: 'center',
  },
  classChipActive: {
    backgroundColor: '#E6F2ED',
    borderColor: '#0E6B47',
  },
  classChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#52525B',
  },
  classChipTextActive: {
    color: '#0E6B47',
    fontWeight: '700',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAFAFA',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
  },
  inputIcon: {
    marginRight: 10,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    color: '#18181B',
    height: '100%',
  },
  eyeButton: {
    padding: 4,
  },
  primaryButton: {
    backgroundColor: '#0E6B47',
    borderRadius: 12,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  footerContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
    gap: 6,
  },
  footerText: {
    fontSize: 14,
    color: '#52525B',
  },
  loginLink: {
    paddingVertical: 4,
  },
  loginLinkText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0E6B47',
  },
});

export default RegisterScreen;

