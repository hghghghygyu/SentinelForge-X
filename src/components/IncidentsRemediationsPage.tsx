import { useState } from 'react';
import { CheckCircle2, ShieldAlert, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { PlatformDataState } from '../hooks/usePlatformData';
import { formatFirestoreTime } from '../lib/firebase';
import {
  toggleRemediationPolicy,
  updateIncidentStatus,
} from '../services/platformService';
import { IncidentRecord, IncidentStatus } from '../types/sentinelforge';

export function IncidentsRemediationsPage({
  data,
  mode,
}: {
  data: PlatformDataState;
  mode: 'incidents' | 'remediations';
}) {
  const { firebaseUser, profile, canOperateSecurity, isSuperAdmin } = useAuth();
  const { incidents, policies, executions, settings } = data;

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'RESOLVED'>('ALL');
  const [selectedIncident, setSelectedIncident] = useState<IncidentRecord | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const filteredIncidents = incidents.filter((inc) => {
    if (statusFilter === 'OPEN') {
      return inc.status !== 'RESOLVED' && inc.status !== 'FALSE_POSITIVE';
    }
    if (statusFilter === 'RESOLVED') {
      return inc.status === 'RESOLVED' || inc.status === 'FALSE_POSITIVE';
    }
    return true;
  });

  const handleTransition = async (inc: IncidentRecord, nextStatus: IncidentStatus) => {
    if (!firebaseUser || !profile) return;
    setUpdatingId(inc.id);
    try {
      await updateIncidentStatus({
        incident: inc,
        nextStatus,
        remediationResult:
          nextStatus === 'RESOLVED'
            ? 'Verified resolved by security operator.'
            : nextStatus === 'FALSE_POSITIVE'
              ? 'Closed as false positive after review.'
              : inc.remediationResult,
        actorUid: firebaseUser.uid,
        actorLabel: profile.displayName,
      });
      if (selectedIncident?.id === inc.id) {
        setSelectedIncident({ ...inc, status: nextStatus });
      }
    } finally {
      setUpdatingId(null);
    }
  };

  if (mode === 'remediations') {
    return (
      <div className="space-y-8">
        <div className="pb-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Automated Response Engine
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Allowlisted remediation policies, safety cooldowns, crash-loop protection, and execution history.
            </p>
          </div>
          <div className="text-xs font-medium px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200">
            Global Switch: {settings?.automationEnabled ? 'Automation Enabled' : 'Kill-Switch Active'}
          </div>
        </div>

        {/* Policies Table */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Allowlisted Remediation Policies
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Restricted to predefined actions only
            </span>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {policies.map((pol) => (
              <div
                key={pol.id}
                className="p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {pol.name}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-xs font-mono text-blue-600 dark:text-blue-400">
                      {pol.triggerType} → {pol.actionType}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {pol.description}
                  </p>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 pt-1">
                    Max attempts: {pol.maxAttempts} · Cooldown: {pol.cooldownSeconds}s · Block window: {pol.blockDurationMinutes}m
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!canOperateSecurity || !firebaseUser || !profile}
                  onClick={() =>
                    firebaseUser &&
                    profile &&
                    void toggleRemediationPolicy(pol, firebaseUser.uid, profile.displayName)
                  }
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                    pol.enabled
                      ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {pol.enabled ? 'Policy Active' : 'Policy Disabled'}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Execution History */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Remediation Execution History ({executions.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Policy &amp; Summary</th>
                  <th className="py-3 px-4">Target</th>
                  <th className="py-3 px-4">Outcome</th>
                  <th className="py-3 px-4 text-right">Latency</th>
                  <th className="py-3 px-4 text-right">Executed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {executions.map((ex) => (
                  <tr key={ex.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3.5 px-4 font-mono font-medium text-slate-900 dark:text-white">
                      {ex.actionType}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {ex.policyName}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {ex.summary}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-700 dark:text-slate-300">
                      {ex.target}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`font-semibold ${
                          ex.status === 'SUCCEEDED'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : ex.status === 'SKIPPED_KILL_SWITCH'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {ex.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {ex.durationMs}ms
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatFirestoreTime(ex.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Incident Management
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Evaluate correlated threats and infrastructure failures from detection through verified resolution.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit">
          {(['ALL', 'OPEN', 'RESOLVED'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === tab
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab === 'ALL' ? 'All Incidents' : tab === 'OPEN' ? 'Open' : 'Closed'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div
          className={`${
            selectedIncident ? 'lg:col-span-7' : 'lg:col-span-12'
          } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800`}
        >
          {filteredIncidents.map((inc) => (
            <button
              key={inc.id}
              type="button"
              onClick={() => setSelectedIncident(inc)}
              className={`w-full text-left p-5 flex items-start justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer ${
                selectedIncident?.id === inc.id ? 'bg-slate-50 dark:bg-slate-800/50' : ''
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`font-semibold ${
                      inc.severity === 'CRITICAL'
                        ? 'text-red-600 dark:text-red-400'
                        : inc.severity === 'HIGH'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {inc.severity}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono text-slate-500 dark:text-slate-400">
                    {inc.incidentType}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-600 dark:text-slate-300">{inc.applicationName}</span>
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {inc.title}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                  {inc.remediationResult}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div
                  className={`text-xs font-semibold ${
                    inc.status === 'RESOLVED'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : inc.status === 'FALSE_POSITIVE'
                        ? 'text-slate-500 dark:text-slate-400'
                        : 'text-blue-600 dark:text-blue-400'
                  }`}
                >
                  {inc.status}
                </div>
                <div className="mt-1 text-xs font-mono tabular-nums text-slate-400">
                  {formatFirestoreTime(inc.detectedAt)}
                </div>
              </div>
            </button>
          ))}
          {filteredIncidents.length === 0 && (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No incidents match this filter.
            </div>
          )}
        </div>

        {selectedIncident && (
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {selectedIncident.id}
                </div>
                <h2 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-white">
                  {selectedIncident.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIncident(null)}
                aria-label="Close incident detail"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {selectedIncident.description}
            </p>

            <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">Service</div>
                <div className="font-medium text-slate-900 dark:text-white mt-0.5">
                  {selectedIncident.applicationName}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Detection Source</div>
                <div className="font-medium text-slate-900 dark:text-white mt-0.5">
                  {selectedIncident.source}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Source IP</div>
                <div className="font-mono text-slate-900 dark:text-white mt-0.5">
                  {selectedIncident.sourceIp || 'N/A (Internal)'}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Remediation</div>
                <div className="font-mono text-slate-900 dark:text-white mt-0.5">
                  {selectedIncident.remediationAction}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Incident Workflow Actions
              </div>
              {(() => {
                const isLocked =
                  (selectedIncident.status === 'RESOLVED' ||
                    selectedIncident.status === 'FALSE_POSITIVE') &&
                  !isSuperAdmin;
                if (isLocked) {
                  return (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Terminal state locked ({selectedIncident.status}). Super Admin privileges required to reopen.
                    </p>
                  );
                }
                return (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!canOperateSecurity || updatingId === selectedIncident.id}
                      onClick={() => void handleTransition(selectedIncident, 'INVESTIGATING')}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      Investigating
                    </button>
                    <button
                      type="button"
                      disabled={!canOperateSecurity || updatingId === selectedIncident.id}
                      onClick={() => void handleTransition(selectedIncident, 'MITIGATING')}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      Mitigating
                    </button>
                    <button
                      type="button"
                      disabled={!canOperateSecurity || updatingId === selectedIncident.id}
                      onClick={() => void handleTransition(selectedIncident, 'RESOLVED')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Resolve</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canOperateSecurity || updatingId === selectedIncident.id}
                      onClick={() => void handleTransition(selectedIncident, 'FALSE_POSITIVE')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>False Positive</span>
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
