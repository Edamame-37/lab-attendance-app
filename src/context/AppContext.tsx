import React, { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from './AuthContext';
import { AppContextType, ModeTema, PeranPengguna, Pengguna } from '@/types';
import { darkTheme, lightTheme } from '@/theme';

const THEME_STORAGE_KEY = '@verve_theme_mode';
const AppContext = createContext<AppContextType | undefined>(undefined);

export interface AppProviderProps {
  children: ReactNode;
}

export const AppProvider: React.FC<AppProviderProps> = ({ children }) => {
  const auth = useAuth();
  const [modeTema, setModeTemaState] = useState<ModeTema>('light');
  const tema = modeTema === 'dark' ? darkTheme : lightTheme;

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((saved) => {
        if (mounted && (saved === 'light' || saved === 'dark')) {
          setModeTemaState(saved);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const setModeTema = useCallback((mode: ModeTema): void => {
    setModeTemaState(mode);
    void AsyncStorage.setItem(THEME_STORAGE_KEY, mode).catch(() => {});
  }, []);

  const toggleModeTema = useCallback((): void => {
    setModeTemaState((current) => {
      const next: ModeTema = current === 'dark' ? 'light' : 'dark';
      void AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {});
      return next;
    });
  }, []);

  const peranAktif: PeranPengguna = auth.activeRole || 'praktikan';
  const penggunaAktif: Pengguna = {
    id: auth.userProfile?.uid || '',
    nama: auth.userProfile?.nama || 'Pengguna',
    nomorInduk: auth.userProfile?.nomorInduk || '-',
    kelas: auth.userProfile?.kelas || undefined,
    peran: peranAktif,
  };

  const gantiPeran = (peran: PeranPengguna): void => {
    if (auth.availableRoles.includes(peran)) {
      void auth.setActiveRole(peran);
    }
  };

  return (
    <AppContext.Provider
      value={{
        peranAktif,
        penggunaAktif,
        gantiPeran,
        modeTema,
        tema,
        toggleModeTema,
        setModeTema,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = (): AppContextType => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp harus digunakan di dalam <AppProvider>');
  }
  return context;
};
