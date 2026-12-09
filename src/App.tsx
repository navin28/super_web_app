import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { HomeView } from '@/app/HomeView';
import { Layout } from '@/app/Layout';
import { ToolHost } from '@/app/ToolHost';
import { ToastProvider } from '@/components/ui';

/**
 * Preserves backwards compatibility for any legacy hash bookmarks (e.g. /#/tool/data-sql-explorer)
 * by redirecting cleanly to the canonical crawlable path (/tool/data-sql-explorer).
 */
function LegacyHashRedirect() {
  const navigate = useNavigate();

  useEffect(() => {
    if (window.location.hash.startsWith('#/')) {
      const targetPath = window.location.hash.slice(1);
      navigate(targetPath, { replace: true });
    }
  }, [navigate]);

  return null;
}

export function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <LegacyHashRedirect />
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<HomeView />} />
            <Route path="tool/:toolId" element={<ToolHost />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}

export default App;
