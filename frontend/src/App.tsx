// frontend/src/App.tsx
import React, { useState, useEffect, useCallback } from 'react';
import { AuthProvider, useAuth } from './core/context/AuthContext';
import { complaintsService } from './features/complaints/services/complaintsService';
import { Navbar } from './core/components/Navbar';
import { LandingPage } from './features/home/pages/LandingPage';
import { AuthPage } from './features/auth/pages/AuthPage';
import { CitizenDashboard } from './features/complaints/pages/CitizenDashboard';
import { ReportIssueView } from './features/complaints/pages/ReportIssueView';
import { ComplaintDetailView } from './features/complaints/pages/ComplaintDetailView';
import { LiveMapView } from './features/map/pages/LiveMapView';
import { AuthorityTriage } from './features/authority/pages/AuthorityTriage';
import { AdminDashboard } from './features/admin/pages/AdminDashboard';
import { CityAnalyticsView } from './features/analytics/pages/CityAnalyticsView';
import { SettingsView } from './features/settings/pages/SettingsView';
import { RatnaView } from './features/ratna/pages/RatnaView';
import type { Complaint, User } from './core/types';

import { ErrorBoundary } from './core/components/ErrorBoundary';
import { Toaster } from './core/components/Toast';

const PROTECTED_TABS = ['report', 'citizen', 'authority', 'admin', 'settings', 'ratna', 'detail'];

function parseHash(): { tab: string; detailId: string | null } {
  if (typeof window === 'undefined') return { tab: 'landing', detailId: null };
  const raw = window.location.hash.replace(/^#\/?/, '');
  if (!raw) return { tab: 'landing', detailId: null };
  if (raw.startsWith('detail/')) {
    const id = raw.slice('detail/'.length).trim();
    return { tab: 'detail', detailId: id || null };
  }
  return { tab: raw, detailId: null };
}

export const AppContent: React.FC = () => {
  const { user, loading, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<string>(() => parseHash().tab);
  const [detailId, setDetailId] = useState<string | null>(() => parseHash().detailId);
  const [pendingTab, setPendingTab] = useState<string | null>(() =>
    typeof window !== 'undefined' ? sessionStorage.getItem('civicfix_pending_tab') : null
  );
  const [selectedComplaint, setSelectedComplaint] = useState<Complaint | null>(null);

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseHash();
      setActiveTab(parsed.tab);
      setDetailId(parsed.detailId);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const pushHash = useCallback((tab: string, id?: string | null) => {
    if (typeof window === 'undefined') return;
    const nextHash = tab === 'detail' && id ? `#/detail/${id}` : `#/${tab}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash);
    }
  }, []);

  const handleNavigate = useCallback(
    (tab: string) => {
      if (PROTECTED_TABS.includes(tab) && !user) {
        setPendingTab(tab);
        if (typeof window !== 'undefined') {
          sessionStorage.setItem('civicfix_pending_tab', tab);
        }
        pushHash('auth');
        setActiveTab('auth');
        return;
      }
      pushHash(tab);
      setActiveTab(tab);
    },
    [user, pushHash]
  );

  // Post-load route guard
  useEffect(() => {
    if (loading) return;
    if (!user && PROTECTED_TABS.includes(activeTab)) {
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('civicfix_pending_tab', activeTab);
      }
      setPendingTab(activeTab);
      pushHash('auth');
      setActiveTab('auth');
    } else if (user && activeTab === 'auth') {
      const roleHome =
        user.role === 'ADMIN' ? 'admin' : user.role === 'AUTHORITY' ? 'authority' : 'citizen';
      const target = pendingTab || roleHome;
      setPendingTab(null);
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('civicfix_pending_tab');
      }
      pushHash(target);
      setActiveTab(target);
    }
  }, [loading, user, activeTab, pendingTab, pushHash]);

  // Refetch complaint detail on refresh
  useEffect(() => {
    if (loading || !user || activeTab !== 'detail' || !detailId) return;
    if (selectedComplaint?.id === detailId) return;
    complaintsService
      .getComplaintById(detailId)
      .then((res) => {
        if (res.data) setSelectedComplaint(res.data);
      })
      .catch(() => {
        // Handled by UI if not found
      });
  }, [loading, user, activeTab, detailId, selectedComplaint]);

  const handleInspectComplaint = (comp: Complaint) => {
    setSelectedComplaint(comp);
    setDetailId(comp.id);
    pushHash('detail', comp.id);
    setActiveTab('detail');
  };

  const handleAuthSuccess = (loggedInUser?: User) => {
    try {
      if (pendingTab) {
        const target = pendingTab;
        setPendingTab(null);
        setActiveTab(target);
        if (typeof window !== 'undefined') {
          localStorage.setItem('civicfix_active_tab', target);
        }
        return;
      }
      const role = loggedInUser?.role ?? user?.role ?? 'CITIZEN';
      let nextTab = 'citizen';
      if (role === 'AUTHORITY') {
        nextTab = 'authority';
      } else if (role === 'ADMIN') {
        nextTab = 'admin';
      }
      setActiveTab(nextTab);
      if (typeof window !== 'undefined') {
        localStorage.setItem('civicfix_active_tab', nextTab);
      }
    } catch {
      setActiveTab('citizen');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8f9ff] flex flex-col items-center justify-center">
        <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
        <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-500">Restoring session...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8f9ff] text-[#0b1c30] flex flex-col font-sans">
      <Navbar
        activeTab={activeTab}
        setActiveTab={handleNavigate}
        onOpenReportModal={() => handleNavigate('report')}
      />

      {activeTab === 'landing' ? (
        <main className="flex-1 w-full">
          <LandingPage
            onOpenReportModal={() => handleNavigate('report')}
            onNavigateToAuth={() => handleNavigate('auth')}
            onNavigate={handleNavigate}
          />
        </main>
      ) : (
        <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 md:p-8">
          {activeTab === 'map' && (
          <LiveMapView onSelectComplaint={handleInspectComplaint} />
        )}

        {activeTab === 'report' && (
          <ReportIssueView
            onSuccess={() => handleNavigate('citizen')}
            onCancel={() => handleNavigate('landing')}
          />
        )}

        {activeTab === 'citizen' && (
          <CitizenDashboard
            onOpenReportModal={() => handleNavigate('report')}
            onInspectComplaint={handleInspectComplaint}
          />
        )}

        {activeTab === 'detail' && (
          selectedComplaint ? (
            <ComplaintDetailView
              complaint={selectedComplaint}
              onBack={() =>
                window.history.length > 1 ? window.history.back() : handleNavigate('landing')
              }
            />
          ) : (
            <CitizenDashboard
              onOpenReportModal={() => handleNavigate('report')}
              onInspectComplaint={handleInspectComplaint}
            />
          )
        )}

        {activeTab === 'authority' &&
          (user?.role === 'AUTHORITY' && !user.authorityApproved ? (
            <div className="max-w-lg mx-auto mt-12 bg-white rounded-2xl border border-slate-200 p-8 text-center shadow-sm space-y-4">
              <h2 className="text-xl font-bold text-[#0d2d52]">Waiting for Admin Approval</h2>
              <p className="text-sm text-slate-600">
                Your authority officer account has been created and is pending administrator approval.
                You will gain access to the Triage Queue once an admin approves your account.
              </p>
              <button
                type="button"
                onClick={() => logout()}
                className="px-5 py-2.5 rounded-full bg-[#0d2d52] text-white text-xs font-semibold hover:bg-[#091f3a] transition"
              >
                Logout
              </button>
            </div>
          ) : (
            <AuthorityTriage />
          ))}

        {activeTab === 'analytics' && <CityAnalyticsView />}

        {activeTab === 'admin' && <AdminDashboard />}

        {activeTab === 'ratna' && <RatnaView />}

        {activeTab === 'settings' && <SettingsView />}

          {activeTab === 'auth' && (
            <AuthPage onSuccess={handleAuthSuccess} />
          )}
        </main>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppContent />
        <Toaster />
      </AuthProvider>
    </ErrorBoundary>
  );
}
