import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Toaster } from 'sonner';
import { MotionConfig } from 'framer-motion';
import Layout from './components/layout/Layout';
import TranslatorPage from './pages/TranslatorPage';
import VideoStudioPage from './pages/VideoStudioPage';
import HistoryPage from './pages/HistoryPage';
import ModelLabPage from './pages/ModelLabPage';
import DashboardPage from './pages/DashboardPage';
import SettingsPage from './pages/SettingsPage';
import { CommandPalette } from './components/common/CommandPalette';
import { useSettingsStore } from './store/useSettingsStore';
import { lazy, Suspense, useEffect } from 'react';
import { TooltipProvider } from './components/ui/tooltip';

// Split out so GSAP only loads with the landing page.
const LandingPage = lazy(() => import('./pages/LandingPage'));
const SignTranslatorPage = lazy(() => import('./pages/SignTranslatorPage'));

export default function App() {
  const theme = useSettingsStore((s) => s.theme);
  const accentTheme = useSettingsStore((s) => s.accentTheme || 'teal');
  const highContrast = useSettingsStore((s) => s.highContrast);
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.setAttribute('data-accent', accentTheme);
    root.setAttribute('data-contrast', highContrast ? 'high' : 'normal');
    root.setAttribute('data-motion', reducedMotion ? 'reduced' : 'full');
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'dark' ? '#130f11' : '#fdfafb');
  }, [theme, accentTheme, highContrast, reducedMotion]);

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <BrowserRouter>
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              background: 'var(--popover)',
              border: '1px solid var(--border)',
              color: 'var(--popover-foreground)',
              borderRadius: '14px',
              boxShadow: 'var(--shadow-float)',
              fontFamily: 'var(--font-sans)',
            },
          }}
        />
        <CommandPalette />
        <TooltipProvider>
          <Routes>
            <Route path="/" element={<Suspense fallback={<div className="min-h-[100dvh]" />}><LandingPage /></Suspense>} />
            <Route element={<Layout />}>
              <Route path="/translate" element={<TranslatorPage />} />
              <Route path="/video" element={<VideoStudioPage />} />
              <Route path="/sign" element={<Suspense fallback={<div className="min-h-[100dvh]" />}><SignTranslatorPage /></Suspense>} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/model-lab" element={<ModelLabPage />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
          </Routes>
        </TooltipProvider>
      </BrowserRouter>
    </MotionConfig>
  );
}
