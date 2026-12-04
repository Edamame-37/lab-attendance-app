import React from 'react';
import { RoleRouteGuard } from '@/components/navigation/RoleRouteGuard';
import ClassManagementScreen from '@/screens/aslab/ClassManagementScreen';

export default function ClassManagementRoute(): React.JSX.Element {
  return (
    <RoleRouteGuard allowedRole="aslab">
      <ClassManagementScreen />
    </RoleRouteGuard>
  );
}
