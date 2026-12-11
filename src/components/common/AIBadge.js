import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../context/AppContext';

const CATEGORY_SCHEMES = {
  sakit: {
    prefix: 'Kategori AI',
    label: 'Sakit',
    icon: 'medkit-outline',
    light: { bg: '#FEE2E2', text: '#991B1B', border: '#FCA5A5' },
    dark: { bg: 'rgba(239, 68, 68, 0.16)', text: '#FCA5A5', border: 'rgba(248, 113, 113, 0.4)' },
  },
  'keluarga / duka': {
    prefix: 'Kategori AI',
    label: 'Keluarga / Duka',
    icon: 'people-outline',
    light: { bg: '#E0E7FF', text: '#3730A3', border: '#A5B4FC' },
    dark: { bg: 'rgba(99, 102, 241, 0.18)', text: '#C7D2FE', border: 'rgba(129, 140, 248, 0.42)' },
  },
  'dispensasi / akademik': {
    prefix: 'Kategori AI',
    label: 'Dispensasi / Akademik',
    icon: 'school-outline',
    light: { bg: '#E6F2ED', text: '#0E6B47', border: 'rgba(14, 107, 71, 0.35)' },
    dark: { bg: 'rgba(16, 185, 129, 0.16)', text: '#6EE7B7', border: 'rgba(52, 211, 153, 0.4)' },
  },
  'kendala transportasi / teknis': {
    prefix: 'Kategori AI',
    label: 'Kendala Transportasi / Teknis',
    icon: 'construct-outline',
    light: { bg: '#E0F2FE', text: '#075985', border: '#7DD3FC' },
    dark: { bg: 'rgba(14, 165, 233, 0.16)', text: '#7DD3FC', border: 'rgba(56, 189, 248, 0.4)' },
  },
  'alasan kurang kuat': {
    prefix: 'Kategori AI',
    label: 'Alasan Kurang Kuat',
    icon: 'warning-outline',
    light: { bg: '#FFEDD5', text: '#9A3412', border: '#FDBA74' },
    dark: { bg: 'rgba(249, 115, 22, 0.16)', text: '#FDBA74', border: 'rgba(251, 146, 60, 0.42)' },
  },
  'perlu verifikasi manual': {
    prefix: 'Kategori AI',
    label: 'Perlu Verifikasi Manual',
    icon: 'alert-circle-outline',
    light: { bg: '#FEF3C7', text: '#92400E', border: '#FCD34D' },
    dark: { bg: 'rgba(245, 158, 11, 0.16)', text: '#FCD34D', border: 'rgba(251, 191, 36, 0.4)' },
  },
  // Kompatibilitas mundur untuk dokumen lama berlabel sentimen EDOM
  positif: {
    prefix: 'Sentimen EDOM',
    label: 'Positif',
    icon: 'sparkles-outline',
    light: { bg: '#E6F2ED', text: '#0E6B47', border: 'rgba(14, 107, 71, 0.35)' },
    dark: { bg: 'rgba(16, 185, 129, 0.16)', text: '#6EE7B7', border: 'rgba(52, 211, 153, 0.4)' },
  },
  netral: {
    prefix: 'Sentimen EDOM',
    label: 'Netral',
    icon: 'sparkles-outline',
    light: { bg: '#FEF3C7', text: '#92400E', border: '#FCD34D' },
    dark: { bg: 'rgba(245, 158, 11, 0.16)', text: '#FCD34D', border: 'rgba(251, 191, 36, 0.4)' },
  },
  negatif: {
    prefix: 'Sentimen EDOM',
    label: 'Negatif',
    icon: 'sparkles-outline',
    light: { bg: '#FEE2E2', text: '#991B1B', border: '#FCA5A5' },
    dark: { bg: 'rgba(239, 68, 68, 0.16)', text: '#FCA5A5', border: 'rgba(248, 113, 113, 0.4)' },
  },
};

const FALLBACK_SCHEME = CATEGORY_SCHEMES['perlu verifikasi manual'];

export const AIBadge = ({ category, experimental }) => {
  const { modeTema } = useApp();
  const isDark = modeTema === 'dark';
  const normalized = category?.trim().toLowerCase();
  const scheme = (normalized && CATEGORY_SCHEMES[normalized]) || FALLBACK_SCHEME;
  const palette = isDark ? scheme.dark : scheme.light;

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
      ]}
    >
      <Ionicons name={scheme.icon} size={13} color={palette.text} />
      <Text style={[styles.text, { color: palette.text }]}>
        {scheme.prefix}: {scheme.label}
        {experimental ? ' (Eksperimental)' : ''}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    marginVertical: 6,
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
});
