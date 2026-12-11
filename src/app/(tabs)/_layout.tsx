import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '@/context/AppContext';
import { useAuth } from '@/context/AuthContext';

export default function TabLayout(): React.JSX.Element {
  const { tema, modeTema } = useApp();
  const { role } = useAuth();
  const insets = useSafeAreaInsets();
  const bottomSafeArea = Math.max(0, insets.bottom);
  const activeTabColor = modeTema === 'dark' ? tema.accentText : tema.accent;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: activeTabColor,
        tabBarInactiveTintColor: tema.textMuted,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: tema.tabBar,
          borderTopColor: tema.border,
          borderTopWidth: 1,
          height: 60 + bottomSafeArea,
          paddingBottom: Math.max(6, bottomSafeArea),
          paddingTop: 6,
          maxWidth: 420,
          width: '100%',
          alignSelf: 'center',
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Jadwal',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'calendar' : 'calendar-outline'}
              size={20}
              color={String(color ?? '#64748b')}
            />
          ),
        }}
      />

      <Tabs.Protected guard={role === 'praktikan'}>
        <Tabs.Screen
          name="presensi"
          options={{
            title: 'Presensi',
            tabBarIcon: ({ color, focused }) => (
              <Ionicons
                name={focused ? 'checkbox' : 'checkbox-outline'}
                size={20}
                color={String(color ?? '#64748b')}
              />
            ),
          }}
        />
      </Tabs.Protected>

      <Tabs.Protected guard={role === 'asisten' || role === 'aslab'}>
        <Tabs.Screen
          name="rekap"
          options={{
            title: 'Rekap',
            tabBarIcon: ({ color, focused }) => (
              <Ionicons
                name={focused ? 'stats-chart' : 'stats-chart-outline'}
                size={20}
                color={String(color ?? '#64748b')}
              />
            ),
          }}
        />
      </Tabs.Protected>

      <Tabs.Screen
        name="profil"
        options={{
          title: 'Profil',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'person' : 'person-outline'}
              size={20}
              color={String(color ?? '#64748b')}
            />
          ),
        }}
      />
    </Tabs>
  );
}