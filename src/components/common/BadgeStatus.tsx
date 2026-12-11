/**
 * @file src/components/common/BadgeStatus.tsx
 * @description Komponen badge status sesi praktikum (DIBUKA, DITUTUP, SELESAI).
 * Mendukung mode tema terang dan gelap secara otomatis serta menggunakan ikon Ionicons tanpa emoji.
 */

import React from 'react';
import { StyleSheet, View, Text, ViewStyle, TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';
import { StatusSesi } from '@/types';

export interface BadgeStatusProps {
  status: StatusSesi;
  showIcon?: boolean;
  size?: 'sm' | 'md';
  style?: ViewStyle;
}

interface BadgeVisualConfig {
  label: string;
  iconName: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  backgroundColor: string;
  borderColor: string;
  textColor: string;
}

export const BadgeStatus: React.FC<BadgeStatusProps> = ({
  status,
  showIcon = true,
  size = 'md',
  style,
}) => {
  const { modeTema } = useApp();
  const isDark = modeTema === 'dark';

  const getBadgeConfig = (): BadgeVisualConfig => {
    switch (status) {
      case 'DIBUKA':
        return {
          label: 'DIBUKA',
          iconName: 'radio-button-on',
          iconColor: '#0E6B47',
          backgroundColor: '#E6F2ED',
          borderColor: 'rgba(14, 107, 71, 0.35)',
          textColor: '#0E6B47',
        };
      case 'SELESAI':
        return {
          label: 'SELESAI',
          iconName: 'checkmark-done-outline',
          iconColor: isDark ? '#94A3B8' : '#52525B',
          backgroundColor: isDark ? 'rgba(148, 163, 184, 0.14)' : '#F4F4F5',
          borderColor: isDark ? 'rgba(148, 163, 184, 0.35)' : '#D4D4D8',
          textColor: isDark ? '#CBD5E1' : '#3F3F46',
        };
      case 'DITUTUP':
      default:
        return {
          label: 'DITUTUP',
          iconName: 'lock-closed-outline',
          iconColor: isDark ? '#F87171' : '#DC2626',
          backgroundColor: isDark ? 'rgba(239, 68, 68, 0.16)' : '#FEF2F2',
          borderColor: isDark ? 'rgba(248, 113, 113, 0.4)' : '#FECACA',
          textColor: isDark ? '#F87171' : '#B91C1C',
        };
    }
  };

  const config = getBadgeConfig();
  const isSmall = size === 'sm';

  return (
    <View
      style={[
        styles.badgeBase,
        isSmall && styles.badgeSmall,
        {
          backgroundColor: config.backgroundColor,
          borderColor: config.borderColor,
        },
        style,
      ]}
    >
      {showIcon ? (
        <Ionicons
          name={config.iconName}
          size={isSmall ? 10 : 12}
          color={config.iconColor}
        />
      ) : null}
      <Text
        style={[
          styles.textBase,
          isSmall && styles.textSmall,
          { color: config.textColor } as TextStyle,
        ]}
      >
        {config.label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badgeBase: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: 'flex-start',
    borderWidth: 1,
  },
  badgeSmall: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    gap: 4,
  },
  textBase: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  textSmall: {
    fontSize: 10,
  },
});
