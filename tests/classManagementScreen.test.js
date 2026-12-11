import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import ClassManagementScreen from '../src/screens/aslab/ClassManagementScreen';

const mockCreateClass = jest.fn(async () => ({ success: true, id: 'ti-3b' }));

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
}));
jest.mock('../src/context/AppContext', () => ({
  useApp: () => ({
    tema: {
      surface: '#fff', border: '#ddd', textPrimary: '#111', textSecondary: '#555',
      textMuted: '#888', accent: '#047857', statusHadir: '#059669', canvas: '#fafafa',
    },
  }),
}));
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'aslab-1' } }),
}));
jest.mock('../src/components/ScreenContainer', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return { ScreenContainer: ({ children }) => ReactModule.createElement(View, null, children) };
});
jest.mock('../src/services/classService', () => ({
  subscribeToClasses: jest.fn((onUpdate) => {
    onUpdate([{ id: 'ti-3a', code: 'TI-3A', name: 'Teknik Informatika 3A', isActive: true }]);
    return jest.fn();
  }),
  createClass: (...args) => mockCreateClass(...args),
  updateClass: jest.fn(async () => ({ success: true })),
  setClassActive: jest.fn(async () => ({ success: true })),
}));

describe('ClassManagementScreen', () => {
  beforeEach(() => jest.clearAllMocks());

  test('lists existing classes and creates a new class', async () => {
    const screen = await render(<ClassManagementScreen />);
    expect(screen.getByText('TI-3A')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Kode kelas'), 'ti-3b');
    await fireEvent.changeText(screen.getByLabelText('Nama kelas'), 'Teknik Informatika 3B');
    await fireEvent.press(screen.getByText('Simpan Kelas'));
    await waitFor(() => expect(mockCreateClass).toHaveBeenCalledWith({
      code: 'ti-3b',
      name: 'Teknik Informatika 3B',
      actorUid: 'aslab-1',
    }));
  });
});
