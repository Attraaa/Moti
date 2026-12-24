import { useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import Statistics from './pages/Statistics';
import Review from './pages/Review';
import AppLayout from './components/layout/AppLayout';
import LearningHistory from './pages/LearningHistory';
import { DialogProvider } from './components/AppDialog';
import { MODAL_VISIBILITY_EVENT } from './components/dialog/modalEvents';
import './components/dialog/modal.css';
import SystemNotifications from './features/notifications/SystemNotifications';
import { readPreference } from './utils/localPreferences';
import { SettingsRoute } from './features/settings/SettingsWindow';

function App() {
  useEffect(() => {
    const theme = readPreference('postureAI.theme');
    document.documentElement.classList.toggle('dark-theme', theme === 'dark');
    const syncTheme = () => {
      const theme = document.documentElement.classList.contains('dark-theme') ? 'dark' : 'light';
      void window.motiWindow?.setTheme(theme, !!document.querySelector('dialog:modal'))
        .catch(error => console.error('창 테마 적용 실패', error));
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener(MODAL_VISIBILITY_EVENT, syncTheme);
    return () => { observer.disconnect(); document.removeEventListener(MODAL_VISIBILITY_EVENT, syncTheme); };
  }, []);

  return (
    <div className={window.motiWindow ? 'desktop-window' : undefined}>
      <HashRouter>
        <DialogProvider>
          <SystemNotifications />
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/statistics" element={<Statistics />} />
              <Route path="/history" element={<LearningHistory />} />
              <Route path="/review" element={<Review />} />
              {/* 환경설정 is a window over the current page since 2026-12-01; the old address opens it over home. */}
              <Route path="/settings" element={<SettingsRoute />} />
            </Route>
          </Routes>
        </DialogProvider>
      </HashRouter>
    </div>
  );
}

export default App;
