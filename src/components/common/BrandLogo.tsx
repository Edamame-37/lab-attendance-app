import React from 'react';
import { Image, type ImageStyle, type StyleProp } from 'react-native';
import { useApp } from '@/context/AppContext';
import type { ModeTema } from '@/types';

const LOGO_LIGHT = require('../../../assets/logo-rv.png');
const LOGO_DARK = require('../../../assets/logo-rv-dark.png');

export interface BrandLogoProps {
  size?: number;
  mode?: ModeTema;
  style?: StyleProp<ImageStyle>;
  accessibilityLabel?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 32,
  mode,
  style,
  accessibilityLabel = 'Logo VERVE Presensi Praktikum',
}) => {
  const { modeTema } = useApp();
  const effectiveMode = mode ?? modeTema;

  return (
    <Image
      source={effectiveMode === 'dark' ? LOGO_DARK : LOGO_LIGHT}
      style={[{ width: size, height: size }, style]}
      resizeMode="contain"
      accessibilityLabel={accessibilityLabel}
    />
  );
};

export default BrandLogo;
