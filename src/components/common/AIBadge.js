import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

const CATEGORY_SCHEMES = {
  sakit: {
    prefix: 'Kategori AI',
    label: 'Sakit',
    bg: '#FEE2E2',
    text: '#991B1B',
    border: '#FCA5A5',
  },
  'keluarga / duka': {
    prefix: 'Kategori AI',
    label: 'Keluarga / Duka',
    bg: '#E0E7FF',
    text: '#3730A3',
    border: '#A5B4FC',
  },
  'dispensasi / akademik': {
    prefix: 'Kategori AI',
    label: 'Dispensasi / Akademik',
    bg: '#E6F2ED',
    text: '#0E6B47',
    border: 'rgba(14, 107, 71, 0.35)',
  },
  'kendala transportasi / teknis': {
    prefix: 'Kategori AI',
    label: 'Kendala Transportasi / Teknis',
    bg: '#E0F2FE',
    text: '#075985',
    border: '#7DD3FC',
  },
  'alasan kurang kuat': {
    prefix: 'Kategori AI',
    label: 'Alasan Kurang Kuat',
    bg: '#FFEDD5',
    text: '#9A3412',
    border: '#FDBA74',
  },
  'perlu verifikasi manual': {
    prefix: 'Kategori AI',
    label: 'Perlu Verifikasi Manual',
    bg: '#FEF3C7',
    text: '#92400E',
    border: '#FCD34D',
  },
  // Kompatibilitas mundur untuk dokumen lama berlabel sentimen EDOM
  positif: {
    prefix: 'Sentimen EDOM',
    label: 'Positif',
    bg: '#E6F2ED',
    text: '#0E6B47',
    border: 'rgba(14, 107, 71, 0.35)',
  },
  netral: {
    prefix: 'Sentimen EDOM',
    label: 'Netral',
    bg: '#FEF3C7',
    text: '#92400E',
    border: '#FCD34D',
  },
  negatif: {
    prefix: 'Sentimen EDOM',
    label: 'Negatif',
    bg: '#FEE2E2',
    text: '#991B1B',
    border: '#FCA5A5',
  },
};

export const AIBadge = ({ category, experimental }) => {
  const normalized = category?.trim().toLowerCase();
  const scheme = normalized ? CATEGORY_SCHEMES[normalized] : null;

  if (!category || !scheme) {
    return (
      <View style={[styles.badge, styles.fallback]}>
        <Text style={[styles.text, { color: '#92400E' }]}>
          Kategori AI: Perlu Verifikasi Manual
          {experimental ? ' (Eksperimental)' : ''}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: scheme.bg,
          borderColor: scheme.border,
        },
      ]}
    >
      <Text style={[styles.text, { color: scheme.text }]}>
        {scheme.prefix}: {scheme.label}
        {experimental ? ' (Eksperimental)' : ''}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    marginVertical: 6,
  },
  fallback: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FCD34D',
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
  },
});
