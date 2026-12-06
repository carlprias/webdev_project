import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { PageLoader } from '../components/common/Spinner';
import { dashboardFor } from '../utils/roles';

/** Frontend guard only; the API enforces the same rules independently. */
export function ProtectedRoute({ roles }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !(user.roles || [user.role]).some((role) => roles.includes(role))) return <Navigate to={dashboardFor(user.role)} replace />;
  return <Outlet />;
}

/** Keeps signed-in users off the login/registration pages. */
export function PublicOnlyRoute() {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (user) return <Navigate to={dashboardFor(user.role)} replace />;
  return <Outlet />;
}
