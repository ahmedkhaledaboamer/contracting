import { usePermission } from '../../../hooks/usePermission';
import { ManagementDashboard } from '../../dashboard/routes/ManagementDashboard';
import { MyWorkPage } from './MyWorkPage';

export function HomePage() {
  const { isExec } = usePermission();
  return isExec ? <ManagementDashboard /> : <MyWorkPage />;
}
