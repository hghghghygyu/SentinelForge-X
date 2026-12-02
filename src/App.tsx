import { useEffect, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Box,
  FileText,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  Shield,
  ShieldAlert,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SignInView } from './components/SignInView';
import { OverviewPage } from './components/OverviewPage';
import { SecurityOpsPage } from './components/SecurityOpsPage';
import { InfrastructurePage } from './components/InfrastructurePage';
import { ApplicationsPage } from './components/ApplicationsPage';
import { VulnerabilitiesCicdPage } from './components/VulnerabilitiesCicdPage';
import { IncidentsRemediationsPage } from './components/IncidentsRemediationsPage';
import { AuditSettingsPage } from './components/AuditSettingsPage';
import { usePlatformData } from './hooks/usePlatformData';
import { runThreatSimulation } from './services/platformService';
import { NavSection } from './types/sentinelforge';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'security', label: 'Security Ops', icon: Shield },
  { id: 'infrastructure', label: 'Infrastructure', icon: Activity },
  { id: 'applications', label: 'Applications', icon: Box },
  { id: 'vulnerabilities', label: 'Vulnerabilities', icon: ShieldAlert },
  { id: 'incidents', label: 'Incidents', icon: AlertOctagon },
  { id: 'remediations', label: 'Auto-Response', icon: Wrench },
  { id: 'cicd', label: 'CI/CD Gates', icon: GitBranch },
  { id: 'audit', label: 'Audit Logs', icon: FileText },
  { id: 'settings', label: 'System Settings', icon: Settings },
];

function ConsoleShell() {
  const { firebaseUser, profile, loading: authLoading, signOut } = useAuth();
  const platformData = usePlatformData();
  const [section, setSection] = useState<NavSection>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(true);
  const [quickSimBusy, setQuickSimBusy] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600 dark:text-slate-400">
          Initializing SentinelForge X session...
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <SignInView />;
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === section) || NAV_ITEMS[0];

  const handleQuickSimulate = async () => {
    const target = platformData.applications[0];
    if (!target || !platformData.settings) return;
    setQuickSimBusy(true);
    try {
      await runThreatSimulation({
        scenario: 'BRUTE_FORCE',
        app: target,
        settings: platformData.settings,
        policies: platformData.policies,
        actorUid: firebaseUser.uid,
        actorLabel: profile.displayName,
      });
    } finally {
      setQuickSimBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
        <div className="h-16 px-6 flex items-center border-b border-slate-200 dark:border-slate-800">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            SentinelForge X
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-blue-600/10 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {profile.displayName}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {firebaseUser.email}
            </div>
            <div className="text-xs font-mono text-blue-600 dark:text-blue-400 truncate mt-0.5">
              {profile.role}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="font-display text-base font-bold text-slate-900 dark:text-white">
                SentinelForge X
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg whitespace-nowrap ${
                      active
                        ? 'bg-blue-600/10 text-blue-700 dark:text-blue-400'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-8 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
              <span>SentinelForge X</span>
              <span className="mx-2" aria-hidden="true">/</span>
              <span className="text-slate-900 dark:text-white">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setSection('security')}
              className="px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Threat Console
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {platformData.loading || platformData.seeding ? (
            <div className="space-y-4">
              <div className="h-16 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="h-28 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
                <div className="h-28 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
                <div className="h-28 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
              </div>
            </div>
          ) : (
            <>
              {section === 'overview' && (
                <OverviewPage
                  data={platformData}
                  onNavigate={setSection}
                  onQuickSimulate={() => void handleQuickSimulate()}
                  simulating={quickSimBusy}
                />
              )}
              {section === 'security' && <SecurityOpsPage data={platformData} />}
              {section === 'infrastructure' && <InfrastructurePage data={platformData} />}
              {section === 'applications' && <ApplicationsPage data={platformData} />}
              {(section === 'vulnerabilities' || section === 'cicd') && (
                <VulnerabilitiesCicdPage data={platformData} mode={section} />
              )}
              {(section === 'incidents' || section === 'remediations') && (
                <IncidentsRemediationsPage data={platformData} mode={section} />
              )}
              {(section === 'audit' || section === 'settings') && (
                <AuditSettingsPage data={platformData} mode={section} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ConsoleShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
