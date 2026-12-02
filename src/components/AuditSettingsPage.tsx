import React, { useEffect, useState } from 'react';
import { Download, Power, Save } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { PlatformDataState } from '../hooks/usePlatformData';
import { formatFirestoreTime } from '../lib/firebase';
import {
  toggleGlobalAutomation,
  updatePlatformThresholds,
  updateUserRole,
} from '../services/platformService';
import { UserRole } from '../types/sentinelforge';

export function AuditSettingsPage({
  data,
  mode,
}: {
  data: PlatformDataState;
  mode: 'audit' | 'settings';
}) {
  const { firebaseUser, profile, isSuperAdmin } = useAuth();
  const { auditLogs, settings, users } = data;

  const [search, setSearch] = useState('');
  const [maxRestarts, setMaxRestarts] = useState(3);
  const [cooldown, setCooldown] = useState(120);
  const [bfThreshold, setBfThreshold] = useState(10);
  const [retention, setRetention] = useState(90);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (settings) {
      setMaxRestarts(settings.maxRestartAttempts);
      setCooldown(settings.defaultCooldownSeconds);
      setBfThreshold(settings.bruteForceThreshold);
      setRetention(settings.retentionDays);
    }
  }, [settings]);

  if (mode === 'audit') {
    const filtered = auditLogs.filter(
      (log) =>
        log.action.toLowerCase().includes(search.toLowerCase()) ||
        log.details.toLowerCase().includes(search.toLowerCase()) ||
        log.actorLabel.toLowerCase().includes(search.toLowerCase())
    );

    const toIsoString = (val: unknown) => {
      if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
        return (val as { toDate: () => Date }).toDate().toISOString();
      }
      return formatFirestoreTime(val);
    };

    const escapeCsvCell = (value: string) => {
      const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
      return `"${safe.replace(/"/g, '""')}"`;
    };

    const triggerDownload = (filename: string, content: string, mimeType: string) => {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    };

    const handleDownloadCsv = () => {
      const header = ['Timestamp', 'Actor', 'Action', 'Resource', 'ResourceId', 'Details'];
      const rows = filtered.map((log) =>
        [
          escapeCsvCell(toIsoString(log.createdAt)),
          escapeCsvCell(log.actorLabel),
          escapeCsvCell(log.action),
          escapeCsvCell(log.resourceType),
          escapeCsvCell(log.resourceId),
          escapeCsvCell(log.details),
        ].join(',')
      );
      const stamp = new Date().toISOString().slice(0, 10);
      triggerDownload(
        `sentinelforge-audit-report-${stamp}.csv`,
        `${header.join(',')}\n${rows.join('\n')}\n`,
        'text/csv;charset=utf-8'
      );
    };

    const handleDownloadJson = () => {
      const stamp = new Date().toISOString().slice(0, 10);
      const report = {
        generatedAt: new Date().toISOString(),
        platform: 'SentinelForge X',
        totalEntries: filtered.length,
        filterQuery: search || null,
        summary: {
          monitoredApps: data.applications.length,
          openIncidents: data.incidents.filter(
            (i) => i.status !== 'RESOLVED' && i.status !== 'FALSE_POSITIVE'
          ).length,
          activeIpBlocks: data.ipBlocks.filter((b) => b.active).length,
          openVulnerabilities: data.scanFindings.filter((f) => !f.fixed).length,
          automationEnabled: data.settings?.automationEnabled ?? null,
        },
        auditLogs: filtered.map((log) => ({
          id: log.id,
          timestamp: toIsoString(log.createdAt),
          actor: log.actorLabel,
          action: log.action,
          resourceType: log.resourceType,
          resourceId: log.resourceId,
          details: log.details,
        })),
      };
      triggerDownload(
        `sentinelforge-audit-report-${stamp}.json`,
        JSON.stringify(report, null, 2),
        'application/json;charset=utf-8'
      );
    };

    return (
      <div className="space-y-8">
        <div className="pb-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Audit Logs
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Append-only operational trail of operator sessions, RBAC changes, simulations, and remediation actions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter action, actor, or detail..."
              className="w-full sm:w-64 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            />
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Report (JSON)</span>
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Resource</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatFirestoreTime(log.createdAt)}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                      {log.actorLabel}
                    </td>
                    <td className="py-3 px-4 font-mono text-blue-600 dark:text-blue-400 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {log.resourceType}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                      {log.details}
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500 dark:text-slate-400">
                      No audit entries match your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings || !firebaseUser || !profile) return;
    setSaving(true);
    setSavedNotice(false);
    try {
      await updatePlatformThresholds(
        settings,
        {
          maxRestartAttempts: maxRestarts,
          defaultCooldownSeconds: cooldown,
          bruteForceThreshold: bfThreshold,
          retentionDays: retention,
        },
        firebaseUser.uid,
        profile.displayName
      );
      setSavedNotice(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-slate-200 dark:border-slate-800">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          System Settings &amp; RBAC
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Emergency global automation kill-switch, remediation safety limits, and operator role governance.
        </p>
      </div>

      {/* Global Kill-Switch */}
      {settings && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Emergency Global Automation Switch
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 max-w-xl">
              Immediately halt or resume all automated IP blocking, rate limiting, and container restart actions while preserving threat detection and alerting.
            </p>
          </div>
          <button
            type="button"
            disabled={!isSuperAdmin || !firebaseUser || !profile}
            onClick={() =>
              firebaseUser &&
              profile &&
              void toggleGlobalAutomation(settings, firebaseUser.uid, profile.displayName)
            }
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
              settings.automationEnabled
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-emerald-600 text-white hover:bg-emerald-700'
            }`}
          >
            <Power className="w-4 h-4" />
            <span>
              {settings.automationEnabled
                ? 'Engage Global Kill-Switch'
                : 'Resume Automated Remediation'}
            </span>
          </button>
        </div>
      )}

      {/* Safety Thresholds */}
      {settings && (
        <form
          onSubmit={(e) => void handleSaveThresholds(e)}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Response Safety &amp; Detection Thresholds
            </h2>
            {savedNotice && (
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                Thresholds saved
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Max Container Restarts (1–10)
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={maxRestarts}
                onChange={(e) => setMaxRestarts(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Cooldown Window (10–3600s)
              </label>
              <input
                type="number"
                min={10}
                max={3600}
                value={cooldown}
                onChange={(e) => setCooldown(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Brute-Force Threshold (2–100)
              </label>
              <input
                type="number"
                min={2}
                max={100}
                value={bfThreshold}
                onChange={(e) => setBfThreshold(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Audit Retention (7–365 days)
              </label>
              <input
                type="number"
                min={7}
                max={365}
                value={retention}
                onChange={(e) => setRetention(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!isSuperAdmin || saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Safety Policy'}</span>
            </button>
          </div>
        </form>
      )}

      {/* RBAC User Governance */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Operator Accounts &amp; RBAC ({users.length})
          </h2>
          {!isSuperAdmin && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              SUPER_ADMIN required to modify roles
            </span>
          )}
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {users.map((u) => (
            <div
              key={u.id}
              className="px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-white">
                  {u.displayName}
                </div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  UID: {u.uid} · {u.enabled ? 'Active' : 'Disabled'}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <select
                  aria-label={`Role for ${u.displayName}`}
                  disabled={!isSuperAdmin || !firebaseUser || !profile}
                  value={u.role}
                  onChange={(e) =>
                    firebaseUser &&
                    profile &&
                    void updateUserRole(
                      u.id,
                      firebaseUser.uid,
                      u.displayName,
                      e.target.value as UserRole,
                      u.enabled,
                      firebaseUser.uid,
                      profile.displayName
                    )
                  }
                  className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono disabled:opacity-60"
                >
                  <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                  <option value="SECURITY_ADMIN">SECURITY_ADMIN</option>
                  <option value="DEVOPS_ENGINEER">DEVOPS_ENGINEER</option>
                  <option value="VIEWER">VIEWER</option>
                </select>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
