import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import useAuthManagementStore, { useAuthStore } from '@/store/authManagementStore';
import {
  applyLocalDevAuthBypass,
  isLocalDevAuthBypassEnabled,
} from '@/utils/localDevAuthBypass';

const ProtectedRoute = ({ children }) => {
  const { isAuthenticated } = useAuthStore();
  const location = useLocation();

  // TODO(deploy): remove localhost login bypass
  useEffect(() => {
    if (!isAuthenticated && isLocalDevAuthBypassEnabled()) {
      applyLocalDevAuthBypass(useAuthManagementStore.setState);
    }
  }, [isAuthenticated]);

  if (!isAuthenticated) {
    if (isLocalDevAuthBypassEnabled()) {
      applyLocalDevAuthBypass(useAuthManagementStore.setState);
      return children;
    }
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
};

export default ProtectedRoute;
