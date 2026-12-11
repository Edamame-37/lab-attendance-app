/**
 * @file src/screens/auth/LoginScreen.js
 * @description Antarmuka Form Login pengguna (Praktikan & Asisten) berbasis Firebase Authentication.
 * Dilengkapi validasi form client-side, visual feedback loading, toggle visibilitas kata sandi,
 * dan penanganan error ramah pengguna.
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
 * Komponen Layar Login
 * @param {Object} props
 * @param {Function} [props.onNavigateToRegister] - Callback untuk navigasi ke RegisterScreen
 */
const LoginScreen = ({ onNavigateToRegister }) => {
  const { login, authError, setAuthError } = useAuth();
  const { tema, modeTema, toggleModeTema } = useApp();
  const isDark = modeTema === 'dark';

  // State form
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // State interaksi
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const displayedError = errorMessage || authError;

  /**
   * Menangani pengiriman formulir login
   */
  const handleLogin = async () => {
    // Validasi form client-side
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMessage('Alamat email wajib diisi.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      setErrorMessage('Format alamat email tidak valid.');
      return;
    }

    if (!password) {
      setErrorMessage('Kata sandi wajib diisi.');
      return;
    }

    setErrorMessage('');
    setLoading(true);

    try {
      await login(cleanEmail, password);
      // Login berhasil, AuthContext secara reaktif memperbarui state sesi
    } catch (error) {
      setErrorMessage(error.message || 'Gagal masuk. Silakan periksa kembali email dan password Anda.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'right', 'bottom', 'left']}
      style={[styles.safeArea, { backgroundColor: tema.canvas }]}
    >
      {/* Gunakan behavior="padding" lintas platform agar form login tidak terhalang keyboard Android/iOS */}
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
                size={16}
                color={isDark ? tema.accentText : tema.accent}
              />
              <Text style={[styles.themeToggleText, { color: tema.textSecondary }]}>
                {isDark ? 'Tema Gelap' : 'Tema Terang'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Header Visual */}
          <View style={styles.headerContainer}>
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
                size={56}
                mode={modeTema}
                accessibilityLabel="Logo VERVE Presensi Praktikum"
              />
            </View>
            <Text style={[styles.appTitle, { color: tema.textPrimary }]}>Presensi Praktikum</Text>
            <Text style={[styles.appSubtitle, { color: tema.textSecondary }]}>
              Masuk untuk mengakses sistem presensi laboratorium VERVE
            </Text>
          </View>

          {/* Kotak Form Login (Bento Card) */}
          <View
            style={[
              styles.cardContainer,
              { backgroundColor: tema.surface, borderColor: tema.border },
              tema.cardShadow,
            ]}
          >
            {/* Banner Pesan Error */}
            {displayedError ? (
              <View style={styles.errorBanner}>
                <Ionicons name="alert-circle" size={20} color="#DC2626" />
                <Text style={styles.errorText}>{displayedError}</Text>
              </View>
            ) : null}

            {/* Input Email */}
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: tema.textPrimary }]}>Alamat Email</Text>
              <View
                style={[
                  styles.inputWrapper,
                  { backgroundColor: tema.surfaceRaised, borderColor: tema.border },
                ]}
              >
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
                    if (authError) setAuthError(null);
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
              <Text style={[styles.inputLabel, { color: tema.textPrimary }]}>Kata Sandi</Text>
              <View
                style={[
                  styles.inputWrapper,
                  { backgroundColor: tema.surfaceRaised, borderColor: tema.border },
                ]}
              >
                <Ionicons
                  name="lock-closed-outline"
                  size={20}
                  color={tema.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={[styles.textInput, { color: tema.textPrimary }]}
                  placeholder="Masukkan kata sandi"
                  placeholderTextColor={tema.textMuted}
                  value={password}
                  onChangeText={(text) => {
                    setPassword(text);
                    if (errorMessage) setErrorMessage('');
                    if (authError) setAuthError(null);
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

            {/* Tombol Aksi Masuk */}
            <TouchableOpacity
              style={[styles.primaryButton, { backgroundColor: tema.accent }, loading && styles.buttonDisabled]}
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.8}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <View style={styles.buttonContent}>
                  <Text style={styles.primaryButtonText}>Masuk ke Akun</Text>
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                </View>
              )}
            </TouchableOpacity>
          </View>

          {/* Footer Navigasi ke Register */}
          <View style={styles.footerContainer}>
            <Text style={[styles.footerText, { color: tema.textSecondary }]}>Belum memiliki akun praktikum?</Text>
            <TouchableOpacity
              onPress={onNavigateToRegister}
              disabled={loading}
              style={styles.registerLink}
            >
              <Text style={[styles.registerLinkText, { color: isDark ? tema.accentText : tema.accent }]}>
                Daftar Sekarang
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
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 24,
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
    alignItems: 'center',
    marginBottom: 24,
  },
  logoBadge: {
    width: 84,
    height: 84,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 1,
  },
  appTitle: {
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 6,
    letterSpacing: -0.5,
  },
  appSubtitle: {
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: 16,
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
    marginBottom: 18,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#27272A',
    marginBottom: 8,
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
    marginTop: 8,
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
    marginTop: 28,
    gap: 6,
  },
  footerText: {
    fontSize: 14,
    color: '#52525B',
  },
  registerLink: {
    paddingVertical: 4,
  },
  registerLinkText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0E6B47',
  },
});

export default LoginScreen;

