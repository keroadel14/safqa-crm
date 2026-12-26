import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./app/AppShell";
import { useAuth } from "./lib/auth";
const LoginPage = lazy(() => import("./pages/LoginPage"));
const ResetPasswordPage = lazy(() => import("./pages/ResetPasswordPage"));
const AuthCallbackPage = lazy(() => import("./pages/AuthCallbackPage"));
const TasksPage = lazy(() => import("./pages/TasksPage"));
const ActivitiesPage = lazy(() => import("./pages/ActivitiesPage"));
const ProductsPage = lazy(() => import("./pages/ProductsPage"));
const QuoteApprovalsPage = lazy(() => import("./pages/QuoteApprovalsPage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const LeadsPage = lazy(() => import("./pages/LeadsPage"));
const DealsPage = lazy(() => import("./pages/DealsPage"));
const QuotesPage = lazy(() => import("./pages/QuotesPage"));
const AdminSettingsPage = lazy(() => import("./pages/AdminSettingsPage"));

const Splash = () => <div role="status" className="grid min-h-dvh place-items-center text-slate-500">…</div>;

export function Protected({ children, admin, manager }: { children: ReactNode; admin?: boolean; manager?: boolean }) {
  const { user, ready } = useAuth();
  if (!ready) return <Splash />;
  if (!user) return <Navigate to="/login" replace />;
  if (admin && user.role !== "Admin") return <Navigate to="/dashboard" replace />;
  if (manager && user.role === "Rep") return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

export default function App() {
  const { user, ready } = useAuth();
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">…</div>}>
      <Routes>
        <Route path="/login" element={!ready ? <Splash /> : user ? <Navigate to="/dashboard" replace /> : <LoginPage />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route element={<Protected><AppShell /></Protected>}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="leads" element={<LeadsPage />} />
          <Route path="deals" element={<DealsPage />} />
          <Route path="quotes" element={<QuotesPage />} />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="activities" element={<ActivitiesPage />} />
          <Route path="products" element={<Protected manager><ProductsPage /></Protected>} />
          <Route path="approvals" element={<Protected manager><QuoteApprovalsPage /></Protected>} />
          <Route path="settings" element={<Protected admin><AdminSettingsPage /></Protected>} />
        </Route>
        <Route path="*" element={<div className="p-10 text-center text-lg">404</div>} />
      </Routes>
    </Suspense>
  );
}
