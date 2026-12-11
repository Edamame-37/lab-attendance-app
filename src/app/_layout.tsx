import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Stack, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { BrandLogo } from '@/components/common/BrandLogo';
import { AppProvider, useApp } from '@/context/AppContext';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import useActivityNotifications from '@/hooks/useActivityNotifications';
import useFinePaymentNotifications from '@/hooks/useFinePaymentNotifications';

function RootNavigator(): React.JSX.Element {
  const { tema, modeTema } = useApp();
  const { isAuthenticated, isLoading, role } = useAuth();
  const [showSplash, setShowSplash] = useState(true);

  // Tampilkan splash screen berlogo saat awal membuka aplikasi (termasuk Expo Go & web)
  useEffect(() => {
    const splashTimer = setTimeout(() => {
      setShowSplash(false);
    }, 1200);
    return () => clearTimeout(splashTimer);
  }, []);

  // Aktifkan inisialisasi izin/channel, notifikasi sesi/jadwal/izin, deep-link, serta notifikasi denda & pembayaran
  useActivityNotifications();
  useFinePaymentNotifications();

  if (isLoading || showSplash) {
    const isDark = modeTema === 'dark';
    return (
      <View style={[styles.loadingContainer, { backgroundColor: isDark ? tema.canvas : '#FFFFFF' }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <BrandLogo
          size={120}
          mode={modeTema}
          style={styles.splashLogo}
          accessibilityLabel="Logo VERVE Presensi Praktikum"
        />
        <Text style={[styles.splashTitle, { color: isDark ? '#FFFFFF' : '#0E6B47' }]}>
          VERVE
        </Text>
        <Text style={[styles.splashSubtitle, { color: isDark ? tema.textSecondary : '#6B7280' }]}>
          Presensi Praktikum
        </Text>
        <ActivityIndicator
          size="large"
          color={isDark ? '#FFFFFF' : '#0E6B47'}
          style={styles.splashSpinner}
        />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={modeTema === 'dark' ? 'light' : 'dark'} />

      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: tema.surface },
          headerTintColor: tema.textPrimary,
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: tema.canvas },
        }}
      >
        <Stack.Protected guard={!isAuthenticated} redirectTo={'/login' as Href}>
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="register" options={{ headerShown: false }} />
        </Stack.Protected>

        <Stack.Protected guard={isAuthenticated} redirectTo={'/login' as Href}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="peta-lab"
            options={{ title: 'Peta Laboratorium', headerShown: false }}
          />

          <Stack.Protected guard={role === 'aslab'} redirectTo="/(tabs)">
            <Stack.Screen
              name="dashboard-aslab"
              options={{ title: 'Dashboard Laboratorium', headerShown: false }}
            />
            <Stack.Screen
              name="lokasi-lab"
              options={{ title: 'Lokasi Laboratorium', headerShown: false }}
            />
            <Stack.Screen
              name="kelas"
              options={{ title: 'Kelola Kelas', headerShown: false }}
            />
            <Stack.Screen
              name="bulk-insert"
              options={{ title: 'Bulk Insert Laboratorium', headerShown: false }}
            />
            <Stack.Screen
              name="transfer-lab"
              options={{ title: 'Transfer Anggota Laboratorium', headerShown: false }}
            />
          </Stack.Protected>

          <Stack.Protected guard={role === 'asisten'} redirectTo="/(tabs)">
            <Stack.Screen
              name="sesi"
              options={{ title: 'Kelola Sesi Praktikum', headerShown: false }}
            />
            <Stack.Screen
              name="review-izin"
              options={{ title: 'Review Pengajuan Izin', headerShown: false }}
            />
          </Stack.Protected>

          <Stack.Protected guard={role === 'praktikan'} redirectTo="/(tabs)">
            <Stack.Screen
              name="presensi-lokasi"
              options={{ title: 'Presensi Berbasis Lokasi', headerShown: false }}
            />
            <Stack.Screen
              name="pengajuan-izin"
              options={{ title: 'Pengajuan Izin', headerShown: false }}
            />
            <Stack.Screen
              name="status-izin"
              options={{ title: 'Status Pengajuan Izin', headerShown: false }}
            />
            <Stack.Screen
              name="tagihan-denda"
              options={{ title: 'Tagihan Denda' }}
            />
            <Stack.Screen
              name="riwayat-pembayaran"
              options={{ title: 'Riwayat Pembayaran' }}
            />
          </Stack.Protected>
        </Stack.Protected>

        <Stack.Screen
          name="+not-found"
          options={{ title: 'Halaman Tidak Ditemukan' }}
        />
      </Stack>
    </>
  );
}

export default function RootLayout(): React.JSX.Element {
  return (
    <AuthProvider>
      <AppProvider>
        <RootNavigator />
      </AppProvider>
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  splashLogo: {
    marginBottom: 16,
  },
  splashTitle: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  splashSubtitle: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
  },
  splashSpinner: {
    marginTop: 24,
  },
});
