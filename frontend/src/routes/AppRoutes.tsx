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
const ApprovalCenterPage = lazy(() => import('@/pages/approval/ApprovalCenterPage'));
const ApprovalDetailPage = lazy(() => import('@/pages/approval/ApprovalDetailPage'));
const SalesOrderHistoryPage = lazy(() => import('@/pages/sales-orders/SalesOrderHistoryPage'));
const ProcessingMonitorPage = lazy(() => import('@/pages/administration/ProcessingMonitorPage'));
const CustomerMappingPage = lazy(() => import('@/pages/mapping/CustomerMappingPage'));
const ItemMappingPage = lazy(() => import('@/pages/mapping/ItemMappingPage'));
const AuditLogPage = lazy(() => import('@/pages/administration/AuditLogPage'));
const UserManagementPage = lazy(() => import('@/pages/administration/UserManagementPage'));
const SettingsPage = lazy(() => import('@/pages/administration/SettingsPage'));
const ReviewQueuePage = lazy(() => import('@/pages/review/ReviewQueuePage'));
const SoReviewPage = lazy(() => import('@/pages/review/SoReviewPage'));

const guard = (page: PageKey, el: ReactNode) => (
  <RequireRole page={page}>
    <Suspense fallback={<LoadingState height="60vh" />}>{el}</Suspense>
  </RequireRole>
);

/** Route ครบทั้ง 13 หน้าจอ */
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
      <Route path={PATHS.approval} element={guard('approval', <ApprovalCenterPage />)} />
      <Route path={`${PATHS.approval}/:documentId`} element={guard('approval', <ApprovalDetailPage />)} />
      <Route path={PATHS.salesOrders} element={guard('salesOrders', <SalesOrderHistoryPage />)} />
      <Route path={PATHS.customerMapping} element={guard('customerMapping', <CustomerMappingPage />)} />
      <Route path={PATHS.itemMapping} element={guard('itemMapping', <ItemMappingPage />)} />
      <Route path={PATHS.processing} element={guard('processing', <ProcessingMonitorPage />)} />
      <Route path={PATHS.auditLog} element={guard('auditLog', <AuditLogPage />)} />
      <Route path={PATHS.users} element={guard('users', <UserManagementPage />)} />
      <Route path={PATHS.settings} element={guard('settings', <SettingsPage />)} />
      <Route path="*" element={<NotFoundPage />} />
    </Route>
  </Routes>
);
