import { useState } from 'react';
import { Play, ShieldBan, ShieldCheck } from 'lucide-react';
import { formatFirestoreTime } from '../lib/firebase';
import { PlatformDataState } from '../hooks/usePlatformData';
import {
  runThreatSimulation,
  SimulationScenario,
  toggleIpBlock,
} from '../services/platformService';
import { useAuth } from '../contexts/AuthContext';

const DETECTION_RULES = [
  {
    name: 'Rule 1: Brute-force Detection',
    detail: 'Correlates failed authentication attempts by source IP within configurable time windows.',
    layer: 'AuthFilter · Threshold',
  },
  {
    name: 'Rule 2: Suspicious API Traffic',
    detail: 'Flags abnormal request frequencies, sensitive route bursts, and 4xx/5xx error spikes.',
    layer: 'RateLimiter · Behavioral',
  },
  {
    name: 'Rule 3: Web Attack Detection',
    detail: 'Ingests ModSecurity & OWASP Core Rule Set events for SQLi, XSS, and path traversal.',
    layer: 'ModSecurity · OWASP CRS',
  },
  {
    name: 'Rule 4: Suspicious Authentication',
    detail: 'Tracks credential stuffing patterns, token anomalies, and account lockouts.',
    layer: 'Identity Gateway',
  },
  {
    name: 'Rule 5: Abnormal Infrastructure Behavior',
    detail: 'Monitors sustained CPU/memory exhaustion, readiness probe failures, and restart loops.',
    layer: 'Prometheus · Docker Health',
  },
];

export function SecurityOpsPage({ data }: { data: PlatformDataState }) {
  const { firebaseUser, profile, canOperateSecurity, signOut, signInWithGoogle } = useAuth();
  const { applications, securityEvents, ipBlocks, settings, policies } = data;

  const [selectedAppId, setSelectedAppId] = useState<string>('');
  const [simBusy, setSimBusy] = useState<SimulationScenario | null>(null);
  const [simFeedback, setSimFeedback] = useState<string | null>(null);
  const [eventFilter, setEventFilter] = useState<'ALL' | 'BLOCKED' | 'ALLOWED'>('ALL');

  const targetApp =
    applications.find((a) => a.id === selectedAppId) || applications[0];

  const handleSimulate = async (scenario: SimulationScenario) => {
    if (!targetApp || !settings || !firebaseUser || !profile) return;
    setSimBusy(scenario);
    setSimFeedback(null);
    try {
      const res = await runThreatSimulation({
        scenario,
        app: targetApp,
        settings,
        policies,
        actorUid: firebaseUser.uid,
        actorLabel: profile.displayName,
      });
      setSimFeedback(res.summary);
    } finally {
      setSimBusy(null);
    }
  };

  const filteredEvents = securityEvents.filter((ev) => {
    if (eventFilter === 'BLOCKED') return ev.blocked;
    if (eventFilter === 'ALLOWED') return !ev.blocked;
    return true;
  });

  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Runtime Security Operations
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            ModSecurity OWASP CRS events, active Nginx IP blocks, and live threat simulation console.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="sim-target-app" className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Target Service
          </label>
          <select
            id="sim-target-app"
            value={targetApp?.id || ''}
            onChange={(e) => setSelectedAppId(e.target.value)}
            className="text-xs px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
          >
            {applications.map((app) => (
              <option key={app.id} value={app.id}>
                {app.name} ({app.environment})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Simulation Action Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Detection &amp; Self-Healing Test Console
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Trigger synthetic attack or container failure scenarios to verify end-to-end detection and bounded remediation.
            </p>
          </div>
          {!canOperateSecurity && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-amber-600 dark:text-amber-400">
              <span>
                Signed in as {firebaseUser?.email} ({profile?.role || 'VIEWER'}). Security Admin or Super Admin required to trigger.
              </span>
              <button
                type="button"
                onClick={() => void signOut().then(() => signInWithGoogle())}
                className="px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-medium cursor-pointer"
              >
                Switch Google Account
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(
            [
              { id: 'BRUTE_FORCE', label: 'Simulate Brute-Force', sub: 'AuthFilter Rule 1 · IP Block' },
              { id: 'WEB_ATTACK', label: 'Simulate SQLi / XSS', sub: 'ModSecurity CRS 942100' },
              { id: 'API_FLOOD', label: 'Simulate API Rate Spike', sub: 'Rule 2 · Rate Limit' },
              { id: 'CONTAINER_FAILURE', label: 'Simulate Container Failure', sub: 'Rule 5 · Auto-Restart' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              disabled={!canOperateSecurity || !targetApp || simBusy !== null}
              onClick={() => void handleSimulate(btn.id)}
              className="text-left p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-blue-500 dark:hover:border-blue-500 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-white">
                <span>{simBusy === btn.id ? 'Executing...' : btn.label}</span>
                <Play className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {btn.sub}
              </div>
            </button>
          ))}
        </div>

        {simFeedback && (
          <div className="p-3.5 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/30 text-xs text-blue-800 dark:text-blue-200">
            <span className="font-semibold">Engine Output: </span>
            {simFeedback}
          </div>
        )}
      </div>

      {/* 5 Detection Rules */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Active Detection Rules
          </h2>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {DETECTION_RULES.map((rule) => (
            <div key={rule.name} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {rule.name}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {rule.detail}
                </div>
              </div>
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                {rule.layer} · Active
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Active IP Blocks + Security Events */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Gateway IP Blocklist ({ipBlocks.filter((b) => b.active).length} active)
            </h2>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {ipBlocks.map((blk) => (
              <div key={blk.id} className="px-6 py-4 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                      {blk.ipAddress}
                    </span>
                    <span className="text-xs text-slate-400">·</span>
                    <span
                      className={`text-xs font-medium ${
                        blk.active
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {blk.active ? 'Blocked' : 'Released'}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    {blk.reason}
                  </div>
                  <div className="mt-1 text-xs font-mono text-slate-400">
                    {blk.expiresAtLabel}
                  </div>
                </div>
                {canOperateSecurity && firebaseUser && profile && (
                  <button
                    type="button"
                    onClick={() =>
                      void toggleIpBlock(
                        blk.id,
                        blk.ownerUid,
                        blk.ipAddress,
                        blk.active,
                        firebaseUser.uid,
                        profile.displayName
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {blk.active ? (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Release</span>
                      </>
                    ) : (
                      <>
                        <ShieldBan className="w-3.5 h-3.5" />
                        <span>Block</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            ))}
            {ipBlocks.length === 0 && (
              <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No IP blocks currently recorded.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Security Event Stream
            </h2>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['ALL', 'BLOCKED', 'ALLOWED'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setEventFilter(tab)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    eventFilter === tab
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab === 'ALL' ? 'All Events' : tab === 'BLOCKED' ? 'Blocked' : 'Observed'}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Rule / Type</th>
                  <th className="py-3 px-4">Service &amp; Route</th>
                  <th className="py-3 px-4">Source IP</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {filteredEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {ev.eventType}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {ev.detectionRule}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-900 dark:text-slate-200">{ev.applicationName}</div>
                      <div className="font-mono text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                        {ev.endpoint}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {ev.sourceIp || 'Internal'}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-medium ${
                          ev.blocked
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {ev.blocked ? 'Blocked' : 'Alerted'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatFirestoreTime(ev.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
