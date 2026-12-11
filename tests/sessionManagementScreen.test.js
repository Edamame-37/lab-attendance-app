import React from 'react';
import { render } from '@testing-library/react-native';
import SessionManagementScreen from '../src/screens/asisten/SessionManagementScreen';

const mockSessions = [
  {
    id: 'sesi-aktif',
    status: 'open',
    statusSesi: 'DIBUKA',
    kodeMataKuliah: 'PPK-2026',
    namaPraktikum: 'Praktikum Mobile',
    topikMateri: 'Pengujian Rekap Live',
    kelas: 'A',
    labId: 'lab-rpl',
    ruangLab: 'Lab RPL',
    hari: 'Kamis',
    jamMulai: '08:00',
    jamSelesai: '10:00',
    pertemuanKe: 1,
    totalPertemuan: 12,
    pertemuanPerMinggu: 1,
    asistenId: 'asprak-1',
    daftarPeserta: [{ uid: 'mhs-1', nama: 'Praktikan Satu', nomorInduk: '101', kelas: 'A' }],
  },
];

const mockAttendances = [
  { id: 'sesi-aktif_mhs-1', studentId: 'mhs-1', statusKehadiran: 'HADIR', isLate: false },
  { id: 'sesi-aktif_mhs-2', studentId: 'mhs-2', statusKehadiran: 'HADIR', isLate: true },
];

const mockUseAttendance = jest.fn((sessionId) => ({
  sessions: mockSessions,
  attendances: sessionId ? mockAttendances : [],
  loading: false,
  error: null,
  actionLoading: false,
  refresh: jest.fn(),
  handleOpenSession: jest.fn(),
  handleCloseSession: jest.fn(),
  handleCreateSession: jest.fn(),
  handleUpdateSession: jest.fn(),
  handleDeleteSession: jest.fn(),
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
}));

jest.mock('@expo/vector-icons', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return { Ionicons: (props) => ReactModule.createElement(View, props) };
});

jest.mock('react-native-safe-area-context', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children, ...props }) => ReactModule.createElement(View, props, children),
  };
});

jest.mock('../src/context/AppContext', () => ({
  useApp: () => ({
    tema: {
      canvas: '#FAFAFA',
      surface: '#FFFFFF',
      surfaceRaised: '#F5F5F5',
      border: '#DDDDDD',
      borderSubtle: '#EEEEEE',
      textPrimary: '#111111',
      textSecondary: '#555555',
      textMuted: '#888888',
      accent: '#047857',
      accentSurface: '#D1FAE5',
      accentText: '#065F46',
      statusHadir: '#16A34A',
      statusHadirBg: '#DCFCE7',
    },
  }),
}));

jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    role: 'asisten',
    userProfile: { uid: 'asprak-1', nama: 'Asprak Satu', kelas: 'A' },
  }),
}));

jest.mock('../src/hooks/useAttendance', () => ({
  useAttendance: (...args) => mockUseAttendance(...args),
}));

jest.mock('../src/services/labService', () => ({
  subscribeToLabs: jest.fn((onUpdate) => {
    onUpdate([
      {
        id: 'lab-rpl',
        name: 'Lab RPL',
        asprakIds: ['asprak-1'],
        isActive: true,
        pertemuanPerMinggu: 1,
        totalPertemuan: 12,
      },
    ]);
    return jest.fn();
  }),
}));

jest.mock('../src/services/classService', () => ({
  subscribeToClasses: jest.fn((onUpdate) => {
    onUpdate([{ id: 'kelas-a', code: 'A', name: 'Kelas A', isActive: true }]);
    return jest.fn();
  }),
}));

jest.mock('../src/services/firestoreService', () => ({
  canAsprakManageLab: jest.fn(() => true),
  filterSessionsForUser: jest.fn(() => mockSessions),
  isSessionOpenForAttendance: jest.fn(() => true),
  syncExpiredSessions: jest.fn(),
}));

jest.mock('../src/services/fineService', () => ({
  formatDateToWibIso: jest.fn(() => '2026-12-10'),
  resolveEffectiveSessionStatus: jest.fn((session) => (session.status === 'open' ? 'DIBUKA' : 'SELESAI')),
}));

describe('SessionManagementScreen live recap', () => {
  beforeEach(() => jest.clearAllMocks());

  test('shows a selection prompt instead of zero recap data before a session is selected', async () => {
    const screen = await render(<SessionManagementScreen />);

    expect(screen.getByText('Pilih Sesi Praktikum')).toBeTruthy();
    expect(screen.queryByText('Hadir')).toBeNull();
    expect(mockUseAttendance).toHaveBeenCalledWith(
      '',
      '',
      expect.objectContaining({ role: 'asisten', userId: 'asprak-1' })
    );
  });
});
