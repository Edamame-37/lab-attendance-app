/**
 * @file src/components/common/EmptyState.tsx
 * @description Komponen antarmuka ketika data atau daftar dalam keadaan kosong.
 * Menyesuaikan palet tema terang/gelap secara dinamis dan menggunakan ikon vektor Ionicons tanpa emoji.
 */

import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';

export interface EmptyStateProps {
  iconName?: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  secondaryInfo?: string;
  actionText?: string;
  actionIconName?: keyof typeof Ionicons.glyphMap;
  onActionPress?: () => void;
  style?: ViewStyle;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  iconName = 'file-tray-outline',
  title,
  description,
  secondaryInfo,
  actionText,
  actionIconName = 'refresh-outline',
  onActionPress,
  style,
}) => {
  const { tema, modeTema } = useApp();
  const accentFg = modeTema === 'dark' ? tema.accentText : tema.accent;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: tema.surface,
          borderColor: tema.border,
        },
        style,
      ]}
    >
      <View
        style={[
          styles.iconCircle,
          {
            backgroundColor: tema.surfaceRaised,
            borderColor: tema.border,
          },
        ]}
      >
        <Ionicons name={iconName} size={30} color={tema.textMuted} />
      </View>
      <Text style={[styles.title, { color: tema.textPrimary }]}>{title}</Text>
      <Text style={[styles.description, { color: tema.textSecondary }]}>
        {description}
      </Text>

      {secondaryInfo ? (
        <View
          style={[
            styles.secondaryBadge,
            {
              backgroundColor: tema.accentSurface,
              borderColor: tema.border,
            },
          ]}
        >
          <Ionicons name="information-circle-outline" size={13} color={accentFg} />
          <Text style={[styles.secondaryText, { color: tema.accentText }]}>
            {secondaryInfo}
          </Text>
        </View>
      ) : null}

      {actionText && onActionPress ? (
        <TouchableOpacity
          style={[styles.actionButton, { backgroundColor: tema.accent }]}
          onPress={onActionPress}
          activeOpacity={0.8}
          accessibilityRole="button"
        >
          <Ionicons name={actionIconName} size={15} color="#FFFFFF" />
          <Text style={styles.actionText}>{actionText}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingVertical: 26,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    marginVertical: 6,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    borderWidth: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
    textAlign: 'center',
  },
  description: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 290,
  },
  secondaryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  secondaryText: {
    fontSize: 11,
    fontWeight: '600',
  },
  actionButton: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
  },
  actionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
