import { useEffect } from 'react';
import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import { useAuthStore } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';
import { RequireAuth } from '@/components/RequireAuth';
import { Layout } from '@/components/Layout';
import LoginPage from '@/pages/Login';
import SignupPage from '@/pages/Signup';
import MagicConsumePage from '@/pages/MagicConsume';
import FeedPage from '@/pages/Feed';
import SourcesPage from '@/pages/Sources';
import CategoriesPage from '@/pages/Categories';
import SettingsPage from '@/pages/Settings';
import EntryDetailPage from '@/pages/EntryDetail';
import PrivacyPage from '@/pages/Privacy';
import TermsPage from '@/pages/Terms';
import LandingPage from '@/pages/Landing';

export default function App() {
  const hydrate = useAuthStore((s) => s.hydrate);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  // Keep the resolved theme in sync, and follow the OS when preference is "system".
  useEffect(() => {
    useThemeStore.getState().applyCurrent();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => useThemeStore.getState().applyCurrent();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return (
    <>
      <Routes>
      <Route path="/auth/login" element={<LoginPage />} />
      <Route path="/auth/signup" element={<SignupPage />} />
      <Route path="/auth/magic" element={<MagicConsumePage />} />
      {/* Public on purpose: readable signed out, and linkable from the App Store listing. */}
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/terms" element={<TermsPage />} />
      {/* The landing page: what a signed-out visitor gets at `/` (the App Store listing's
          Marketing URL), and always at `/about` so it can be read while signed in. */}
      <Route path="/" element={<HomeRoute />} />
      <Route path="/about" element={<LandingPage />} />

      <Route
        element={
          <RequireAuth>
            <Layout>
              <Outlet />
            </Layout>
          </RequireAuth>
        }
      >
        <Route path="/feed/all" element={<FeedPage />} />
        <Route path="/feed/:viewKind/:viewId" element={<FeedPage />} />
        <Route path="/sources" element={<SourcesPage />} />
        <Route path="/categories" element={<CategoriesPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/entries/:id" element={<EntryDetailPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/feed/all" replace />} />
      </Routes>
      <ToastContainer
        position="top-right"
        autoClose={5000}
        newestOnTop
        closeOnClick
        pauseOnHover
        draggable
        theme="light"
        icon={false}
      />
    </>
  );
}

// `/` is the landing page for visitors and the feed for readers. While the session is still
// being restored it renders nothing, so a signed-in reload never flashes the landing page.
function HomeRoute() {
  const status = useAuthStore((s) => s.status);
  if (status === 'unknown') return null;
  if (status === 'authenticated') return <Navigate to="/feed/all" replace />;
  return <LandingPage />;
}
