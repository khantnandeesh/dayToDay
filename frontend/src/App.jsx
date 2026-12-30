import { Suspense, lazy } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from '@/components/app-shell';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/context/auth';
import { VaultProvider } from '@/context/vault';
import { isTv, visit } from '@/lib/screen';
import Home from '@/pages/home';
import { ForgotPassword, Login, Register, ResetPassword } from '@/pages/auth';

const Vault = lazy(() => import('@/pages/vault'));
const Drive = lazy(() => import('@/pages/drive'));
const Ai = lazy(() => import('@/pages/ai'));
const House = lazy(() => import('@/pages/house'));
const Settings = lazy(() => import('@/pages/settings'));
const Admin = lazy(() => import('@/pages/admin'));
const Connect = lazy(() => import('@/pages/connect'));
const LinkScreen = lazy(() => import('@/pages/link'));
const SharedFile = lazy(() => import('@/pages/shared-file'));
const VaultLink = lazy(() => import('@/pages/vault-link'));

const Loading = () => (
  <div className="grid min-h-svh place-items-center">
    <Spinner className="size-5" />
  </div>
);

function SignedIn({ admin }) {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  if (user === undefined) return <Loading />;
  if (!user) return <Navigate to="/login" replace state={{ from: pathname + search }} />;
  if (admin && user.role !== 'admin') return <Navigate to="/" replace />;
  return <Outlet />;
}

function SignedOut() {
  const { user } = useAuth();
  const { state } = useLocation();
  if (user === undefined) return <Loading />;
  return user ? <Navigate to={state?.from || '/'} replace /> : <Outlet />;
}

/** A TV goes straight into the house. */
const Start = () => (isTv && !visit.entered ? <Navigate to="/3d" replace /> : <Home />);

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/share/:token" element={<SharedFile />} />
        <Route path="/vault/access/:token" element={<VaultLink />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        <Route element={<SignedOut />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
        </Route>

        <Route element={<SignedIn />}>
          <Route path="/connect" element={<Connect />} />
          <Route path="/link" element={<LinkScreen />} />
          <Route element={<VaultProvider><Outlet /></VaultProvider>}>
            <Route path="/3d" element={<House />} />
            <Route element={<AppShell />}>
              <Route index element={<Start />} />
              <Route path="/vault" element={<Vault />} />
              <Route path="/drive" element={<Drive />} />
              <Route path="/ai" element={<Ai />} />
              <Route path="/settings" element={<Settings />} />
              <Route element={<SignedIn admin />}>
                <Route path="/admin" element={<Admin />} />
              </Route>
            </Route>
          </Route>
        </Route>

        {/* Addresses from the previous version */}
        <Route path="/passwords" element={<Navigate to="/vault" replace />} />
        <Route path="/profile" element={<Navigate to="/settings" replace />} />
        <Route path="/security" element={<Navigate to="/settings" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
