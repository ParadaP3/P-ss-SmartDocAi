import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { LoadingState } from '@/components/LoadingState';
import { PATHS, type PageKey } from '@/constants/routes';
import { AppLayout } from '@/layouts/AppLayout';
import { LoginPage } from '@/pages/auth/LoginPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { RequireAuth, RequireRole } from './ProtectedRoute';

const DashboardPage = lazy(() => import('@/pages/dashboard/DashboardPage'));
const UploadPage = lazy(() => import('@/pages/documents/UploadPage'));
const DocumentsPage = lazy(() => import('@/pages/documents/DocumentsPage'));
const PlaceholderPage = lazy(() => import('@/pages/PlaceholderPage'));
const ReviewQueuePage = lazy(() => import('@/pages/review/ReviewQueuePage'));
const SoReviewPage = lazy(() => import('@/pages/review/SoReviewPage'));

const guard = (page: PageKey, el: ReactNode) => (
  <RequireRole page={page}>
    <Suspense fallback={<LoadingState height="60vh" />}>{el}</Suspense>
  </RequireRole>
);

/** Route ครบทั้ง 13 หน้าจอ — หน้าที่ยังไม่ทำแสดง Placeholder */
export const AppRoutes = () => (
  <Routes>
    <Route path={PATHS.login} element={<LoginPage />} />
    <Route
      element={
        <RequireAuth>
          <AppLayout />
        </RequireAuth>
      }
    >
      <Route index element={<Navigate to={PATHS.dashboard} replace />} />
      <Route path={PATHS.dashboard} element={guard('dashboard', <DashboardPage />)} />
      <Route path={PATHS.upload} element={guard('upload', <UploadPage />)} />
      <Route path={PATHS.documents} element={guard('documents', <DocumentsPage />)} />
      <Route path={PATHS.review} element={guard('review', <ReviewQueuePage />)} />
      <Route path={`${PATHS.review}/:documentId`} element={guard('review', <SoReviewPage />)} />
      <Route path={PATHS.approval} element={guard('approval', <PlaceholderPage />)} />
      <Route path={PATHS.salesOrders} element={guard('salesOrders', <PlaceholderPage />)} />
      <Route path={PATHS.customerMapping} element={guard('customerMapping', <PlaceholderPage />)} />
      <Route path={PATHS.itemMapping} element={guard('itemMapping', <PlaceholderPage />)} />
      <Route path={PATHS.processing} element={guard('processing', <PlaceholderPage />)} />
      <Route path={PATHS.auditLog} element={guard('auditLog', <PlaceholderPage />)} />
      <Route path={PATHS.users} element={guard('users', <PlaceholderPage />)} />
      <Route path={PATHS.settings} element={guard('settings', <PlaceholderPage />)} />
      <Route path="*" element={<NotFoundPage />} />
    </Route>
  </Routes>
);
