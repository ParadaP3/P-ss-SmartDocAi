import { App as AntApp, ConfigProvider } from 'antd';
import thTH from 'antd/locale/th_TH';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from '@/contexts/AuthContext';
import { useMockStoreSync } from '@/hooks/useMockStoreSync';
import { useMockWorkflow } from '@/hooks/useMockWorkflow';
import { AppRoutes } from '@/routes/AppRoutes';
import { appTheme } from '@/styles/theme';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false, retry: 1, staleTime: 30_000 },
  },
});

const StoreSync = () => {
  useMockStoreSync();
  useMockWorkflow();
  return null;
};

const App = () => (
  <ConfigProvider theme={appTheme} locale={thTH}>
    <AntApp>
      <QueryClientProvider client={queryClient}>
        <StoreSync />
        <AuthProvider>
          {/* basename ตาม base ของ Vite (GitHub Pages อยู่ใต้ /P-ss-SmartDocAi/) */}
          <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </AntApp>
  </ConfigProvider>
);

export default App;
