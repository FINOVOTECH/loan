import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { Shell } from './ui/Shell';
import { LoginPage } from './features/auth/LoginPage';
import { TwoFactorSetupPage } from './features/auth/TwoFactorSetupPage';
import { TwoFactorVerifyPage } from './features/auth/TwoFactorVerifyPage';
import { ChangePasswordPage } from './features/auth/ChangePasswordPage';
import { Dashboard } from './features/Dashboard';
import { LoansPage } from './features/loans/LoansPage';
import { LoanDetailPage } from './features/loans/LoanDetailPage';
import { LedgerPage } from './features/ledger/LedgerPage';
import { BorrowersPage } from './features/borrowers/BorrowersPage';
import { ReferrersPage } from './features/referrers/ReferrersPage';
import { HeadsPage } from './features/heads/HeadsPage';
import { HeadBalancesReport } from './features/reports/HeadBalancesReport';
import { CommissionDueReport } from './features/reports/CommissionDueReport';
import { AnalyticsReport } from './features/reports/AnalyticsReport';
import { DueAlertsPage } from './features/alerts/DueAlertsPage';
import { SettingsPage } from './features/settings/SettingsPage';

function Protected({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-8 text-slate-500">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/login/2fa" element={<TwoFactorVerifyPage />} />
      <Route path="/setup-2fa" element={<TwoFactorSetupPage />} />

      <Route element={<Protected><Shell /></Protected>}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/loans" element={<LoansPage />} />
        <Route path="/loans/:id" element={<LoanDetailPage />} />
        <Route path="/ledger" element={<LedgerPage />} />
        <Route path="/alerts" element={<DueAlertsPage />} />
        <Route path="/reports/analytics" element={<AnalyticsReport />} />
        <Route path="/reports/head-balances" element={<HeadBalancesReport />} />
        <Route path="/reports/commission" element={<CommissionDueReport />} />
        <Route path="/masters/borrowers" element={<BorrowersPage />} />
        <Route path="/masters/referrers" element={<ReferrersPage />} />
        <Route path="/masters/heads" element={<HeadsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/change-password" element={<ChangePasswordPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
