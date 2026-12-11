/**
 * @file src/app/(tabs)/rekap.tsx
 * @description Layar Rekapitulasi Presensi Praktikum (Pemrogram 3).
 *
 * Menerapkan arsitektur bersih dengan RoleRouteGuard khusus Asprak/Aslab
 * dan membungkus RekapPresensiView di dalam ScreenContainer bertema dinamis.
 */

import React from 'react';
import { ScreenContainer } from '@/components/ScreenContainer';
import { RoleRouteGuard } from '@/components/navigation/RoleRouteGuard';
import { RekapPresensiView } from '@/features/rekap/RekapPresensiView';

export default function RekapScreen(): React.JSX.Element {
  return (
    <RoleRouteGuard allowedRole={['asisten', 'aslab']}>
      <ScreenContainer>
        <RekapPresensiView />
      </ScreenContainer>
    </RoleRouteGuard>
  );
}
