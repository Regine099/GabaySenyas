// Guards signed-in pages: visitors without a session go to /register, then come back here after signing up or in.
// With `roles`, other signed-in users are sent to their own home page. (The API enforces roles too; this only routes.)
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import type { Role } from '../api/auth';
import { getToken, getUser, homePathFor } from '../lib/session';

export default function RequireAuth({ roles }: { roles?: Role[] }) {
  const location = useLocation();
  const user = getToken() ? getUser() : null;
  if (!user) {
    return <Navigate to="/register" replace state={{ from: location.pathname + location.search }} />;
  }
  if (roles && !roles.includes(user.role)) return <Navigate to={homePathFor(user)} replace />;
  return <Outlet />;
}
