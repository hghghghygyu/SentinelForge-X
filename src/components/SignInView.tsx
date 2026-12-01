import { Shield, Lock, Activity, Terminal } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useState } from 'react';

export function SignInView() {
  const { signInWithGoogle, authError } = useAuth();
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Architectural Visual Panel */}
      <div className="relative lg:col-span-7 min-h-[320px] lg:min-h-screen bg-slate-900 overflow-hidden flex flex-col justify-between p-8 lg:p-14">
        {!imgFailed ? (
          <img
            src="/src/assets/images/datacenter_slate_architecture_1796154428572.jpg"
            alt="SentinelForge X high-security enterprise infrastructure vault"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-950 to-slate-800 flex items-center justify-center">
            <Shield className="w-24 h-24 text-slate-700" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-slate-950/40" />

        <div className="relative z-10 flex items-center justify-between">
          <span className="font-display text-lg font-semibold tracking-tight text-white">
            SentinelForge X
          </span>
          <span className="text-xs text-slate-300 font-mono">
            DevSecOps Control Plane
          </span>
        </div>

        <div className="relative z-10 max-w-xl">
          <h1 className="font-display text-3xl lg:text-5xl font-semibold tracking-tight text-white leading-tight [text-wrap:balance]">
            Continuous security scanning and automated self-healing for production services.
          </h1>
          <p className="mt-4 text-sm lg:text-base text-slate-300 leading-relaxed max-w-lg">
            Unify ModSecurity runtime threat detection, Prometheus container telemetry, CI/CD quality gates, and policy-bounded automated remediation in a single audited console.
          </p>

          <div className="mt-8 pt-6 border-t border-white/15 grid grid-cols-3 gap-6 text-xs text-slate-300">
            <div>
              <div className="font-semibold text-white">6-Layer Defense</div>
              <div className="mt-1 text-slate-400">Proxy, WAF, Detection, Response</div>
            </div>
            <div>
              <div className="font-semibold text-white">Bounded Recovery</div>
              <div className="mt-1 text-slate-400">Allowlisted actions &amp; cooldowns</div>
            </div>
            <div>
              <div className="font-semibold text-white">Full Audit Trail</div>
              <div className="mt-1 text-slate-400">Role-scoped access control</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Panel */}
      <div className="lg:col-span-5 flex items-center justify-center p-8 lg:p-14 bg-white dark:bg-slate-950 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800">
        <div className="w-full max-w-md space-y-8">
          <div>
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              Operator Authentication
            </p>
            <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Sign in to SentinelForge X
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Authenticate with your verified workspace account to access monitored Spring Boot services, incident workflows, and automated remediation policies.
            </p>
          </div>

          {authError && (
            <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 transition-colors cursor-pointer"
          >
            <Shield className="w-4 h-4 shrink-0" />
            <span>Sign in with Google Workspace</span>
          </button>

          <div className="pt-6 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Role-Based Access Control Matrix
            </div>
            <div className="space-y-3 text-xs">
              <div className="flex items-start gap-3">
                <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-medium text-slate-900 dark:text-slate-200">SUPER_ADMIN</span>
                  <span className="text-slate-500 dark:text-slate-400"> · Global kill-switch, user permissions, policy governance</span>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Shield className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-medium text-slate-900 dark:text-slate-200">SECURITY_ADMIN</span>
                  <span className="text-slate-500 dark:text-slate-400"> · WAF rules, vulnerability gates, incident mitigation</span>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Terminal className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-medium text-slate-900 dark:text-slate-200">DEVOPS_ENGINEER</span>
                  <span className="text-slate-500 dark:text-slate-400"> · Container health, Prometheus targets, recovery operations</span>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Activity className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-medium text-slate-900 dark:text-slate-200">VIEWER</span>
                  <span className="text-slate-500 dark:text-slate-400"> · Read-only telemetry dashboards and audit reports</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
