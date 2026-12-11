/**
 * @file src/theme/index.ts
 * @description Sistem token tema dan palet warna ganda untuk aplikasi Presensi Praktikum.
 *
 * Menerapkan spesifikasi desain VERVE Bento Dashboard (Dual Theme):
 * - Light Mode: Cool Off-White (#F4F6F5) dengan permukaan putih (#FFFFFF) & aksen Hijau (#0E6B47)
 * - Dark Mode:  Elevated Obsidian Dark (#090D16) dengan aksen Hijau (#0E6B47) & kontras tinggi
 */

export type ModeTema = 'light' | 'dark';

export interface ThemeColors {
  /** Warna latar belakang kanvas utama aplikasi */
  canvas: string;
  /** Warna permukaan kartu atau container utama */
  surface: string;
  /** Warna permukaan terangkat atau inset item */
  surfaceRaised: string;
  /** Warna border default */
  border: string;
  /** Warna border halus / pemisah item */
  borderSubtle: string;

  /** Warna teks primer dengan keterbacaan tertinggi */
  textPrimary: string;
  /** Warna teks sekunder untuk konteks / sub-line */
  textSecondary: string;
  /** Warna teks muted / placeholder */
  textMuted: string;

  /** Warna aksen utama brand */
  accent: string;
  /** Warna permukaan beraksen transparan halus */
  accentSurface: string;
  /** Warna teks atau ikon aksen */
  accentText: string;

  /** Warna background Tab Bar bawah */
  tabBar: string;
  /** Warna border atas Tab Bar */
  tabBarBorder: string;
  /** Warna ikon/teks tab tidak aktif */
  tabMuted: string;

  /** Warna indikator status */
  statusHadir: string;
  statusHadirSurface: string;
  statusHadirBg: string;
  statusHadirBorder: string;
  statusIzin: string;
  statusIzinSurface: string;
  statusSakit: string;
  statusSakitSurface: string;
  statusBelum: string;

  /** Bayangan kartu preset */
  cardShadow: {
    shadowColor: string;
    shadowOffset: { width: number; height: number };
    shadowOpacity: number;
    shadowRadius: number;
    elevation: number;
  };
}

/**
 * Palet Light Mode: Opsi 3 (Warm Academic Stone)
 * Memberikan kesan hangat, tenang, dan bernuansa akademis profesional.
 */
export const lightTheme: ThemeColors = {
  canvas: '#F4F6F5',
  surface: '#FFFFFF',
  surfaceRaised: '#F9FAFB',
  border: '#E5E7EB',
  borderSubtle: '#F3F4F6',

  textPrimary: '#111827',
  textSecondary: '#6B7280',
  textMuted: '#6B7280',

  accent: '#0E6B47', // Brand Primary Green
  accentSurface: '#E6F2ED',
  accentText: '#0E6B47',

  tabBar: '#FFFFFF',
  tabBarBorder: '#E5E7EB',
  tabMuted: '#6B7280',

  statusHadir: '#0E6B47',
  statusHadirSurface: '#E6F2ED',
  statusHadirBg: '#E6F2ED',
  statusHadirBorder: 'rgba(14, 107, 71, 0.25)',
  statusIzin: '#4F46E5',
  statusIzinSurface: '#EEF2FF',
  statusSakit: '#D97706',
  statusSakitSurface: '#FFFBEB',
  statusBelum: '#6B7280',

  cardShadow: {
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
};

/**
 * Palet Dark Mode: Elevated Obsidian Bento Dark
 * Memberikan kontras tinggi yang elegan tanpa silau dengan identitas VERVE (#0E6B47 + putih).
 */
export const darkTheme: ThemeColors = {
  canvas: '#090D16',
  surface: '#111827',
  surfaceRaised: '#182236',
  border: '#1F2937',
  borderSubtle: '#162032',

  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',

  accent: '#0E6B47', // Brand Primary Green
  accentSurface: 'rgba(14, 107, 71, 0.24)',
  accentText: '#E6F2ED',

  tabBar: '#0D1322',
  tabBarBorder: '#1F2937',
  tabMuted: '#64748B',

  statusHadir: '#0E6B47',
  statusHadirSurface: '#E6F2ED',
  statusHadirBg: '#E6F2ED',
  statusHadirBorder: 'rgba(14, 107, 71, 0.4)',
  statusIzin: '#818CF8',
  statusIzinSurface: 'rgba(129, 140, 248, 0.14)',
  statusSakit: '#FBBF24',
  statusSakitSurface: 'rgba(251, 191, 36, 0.14)',
  statusBelum: '#64748B',

  cardShadow: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 4,
  },
};

/**
 * Skala Spacing Universal (Kelipatan 4px/8px matematis, Bento gutter 16px & gap 12px)
 */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  base: 14,
  lg: 16,
  gutter: 16,
  xl: 20,
  xxl: 24,
  section: 28,
  bottom: 36,
} as const;

/**
 * Skala Radius Universal (Selaras spesifikasi VERVE Bento: Outer 20px, Inner 14px, Control 12px, Pill 9999)
 */
export const radius = {
  sm: 8,
  md: 12,
  lg: 14,
  xl: 20,
  full: 9999,
} as const;
