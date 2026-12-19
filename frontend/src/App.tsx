import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { lazy, type ReactNode, Suspense } from 'react';
import { useAuthStore } from './store/authStore';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import WorkspacesPage from './pages/WorkspacesPage';
import NotFoundPage from './pages/NotFoundPage';
import LandingPage from './pages/LandingPage';
import { Toaster } from './components/Toast';
import { Spinner } from './components/ui';

// the canvas, charts and agent panel are most of the code; the sign-in pages do not need them
const WorkspacePage = lazy(() => import('./pages/WorkspacePage'));
const SharedPage = lazy(() => import('./pages/SharedPage'));

/** Signed in means we hold a refresh token; the access token is fetched on the first call. */
function RequireAuth({ children }: { children: ReactNode }) {
  const signedIn = useAuthStore((s) => !!s.refreshToken);
  const location = useLocation();
  if (!signedIn) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <>{children}</>;
}

/** Visitors see the landing page; signed-in users go straight to their workspaces. */
function Home() {
  const signedIn = useAuthStore((s) => !!s.refreshToken);
  return signedIn ? <WorkspacesPage /> : <LandingPage />;
}

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/" element={<Home />} />
        <Route path="/w/:workspaceId" element={<RequireAuth><Suspense fallback={<Spinner />}><WorkspacePage /></Suspense></RequireAuth>} />
        <Route path="/s/:token" element={<Suspense fallback={<Spinner />}><SharedPage /></Suspense>} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <Toaster />
    </>
  );
}
