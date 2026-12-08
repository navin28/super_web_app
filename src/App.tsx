import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { HomeView } from '@/app/HomeView';
import { Layout } from '@/app/Layout';
import { ToolHost } from '@/app/ToolHost';
import { ToastProvider } from '@/components/ui';

export function App() {
  return (
    <ToastProvider>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<HomeView />} />
            <Route path="tool/:toolId" element={<ToolHost />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </HashRouter>
    </ToastProvider>
  );
}

export default App;
