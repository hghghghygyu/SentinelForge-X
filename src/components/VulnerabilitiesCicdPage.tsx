import { useState } from 'react';
import { Check, Download, Play, ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { PlatformDataState } from '../hooks/usePlatformData';
import { formatFirestoreTime } from '../lib/firebase';
import {
  runSecurityScanSimulation,
  toggleFindingFixed,
} from '../services/platformService';
import { ScannerType } from '../types/sentinelforge';

const PIPELINE_STAGES = [
  { stage: '01. Source Control', tool: 'GitHub PR', rule: 'Branch protection & signed commits' },
  { stage: '02. Secret Scan', tool: 'Gitleaks', rule: 'Zero leaked keys or credentials' },
  { stage: '03. SAST & Quality', tool: 'SonarCloud', rule: 'Zero critical reliability or security bugs' },
  { stage: '04. Unit & Integration', tool: 'JUnit 5', rule: '100% test suite pass required' },
  { stage: '05. Container & SCA', tool: 'Trivy', rule: 'Block CRITICAL CVEs on image build' },
  { stage: '06. Staging DAST', tool: 'OWASP ZAP', rule: 'Baseline scan against staging proxy' },
];

export function VulnerabilitiesCicdPage({
  data,
  mode,
}: {
  data: PlatformDataState;
  mode: 'vulnerabilities' | 'cicd';
}) {
  const { firebaseUser, profile, canOperateSecurity, canOperateDevOps } = useAuth();
  const { applications, scanRuns, scanFindings } = data;

  const [selectedAppId, setSelectedAppId] = useState<string>('');
  const [scanner, setScanner] = useState<ScannerType>('Trivy');
  const [branch, setBranch] = useState('main');
  const [scanning, setScanning] = useState(false);
  const [sevFilter, setSevFilter] = useState<'ALL' | 'OPEN' | 'FIXED'>('OPEN');
  const [scannerFilter, setScannerFilter] = useState<'ALL' | ScannerType>('ALL');

  const targetApp = applications.find((a) => a.id === selectedAppId) || applications[0];
  const canScan = canOperateSecurity || canOperateDevOps;

  const handleRunScan = async () => {
    if (!targetApp || !firebaseUser || !profile) return;
    setScanning(true);
    try {
      await runSecurityScanSimulation({
        scanner,
        app: targetApp,
        branch,
        actorUid: firebaseUser.uid,
        actorLabel: profile.displayName,
      });
    } finally {
      setScanning(false);
    }
  };

  const filteredRuns = scanRuns.filter((r) =>
    scannerFilter === 'ALL' ? true : r.scanner === scannerFilter
  );

  const filteredFindings = scanFindings.filter((f) => {
    if (scannerFilter !== 'ALL' && f.scanner !== scannerFilter) return false;
    if (sevFilter === 'OPEN') return !f.fixed;
    if (sevFilter === 'FIXED') return f.fixed;
    return true;
  });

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

  const reportSlug = scannerFilter === 'ALL' ? 'all-scanners' : scannerFilter.toLowerCase().replace(/\s+/g, '-');

  const handleDownloadFindingsCsv = () => {
    const header = ['Timestamp', 'Scanner', 'Severity', 'Status', 'Category', 'Title', 'Component', 'Description'];
    const rows = filteredFindings.map((f) =>
      [
        escapeCsvCell(toIsoString(f.createdAt)),
        escapeCsvCell(f.scanner),
        escapeCsvCell(f.severity),
        escapeCsvCell(f.fixed ? 'REMEDIATED' : 'UNRESOLVED'),
        escapeCsvCell(f.category),
        escapeCsvCell(f.title),
        escapeCsvCell(f.component),
        escapeCsvCell(f.description),
      ].join(',')
    );
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(
      `sentinelforge-${reportSlug}-findings-${stamp}.csv`,
      `${header.join(',')}\n${rows.join('\n')}\n`,
      'text/csv;charset=utf-8'
    );
  };

  const handleDownloadScanReportJson = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const report = {
      generatedAt: new Date().toISOString(),
      platform: 'SentinelForge X',
      scannerFilter,
      summary: {
        totalScanRuns: filteredRuns.length,
        blockedRuns: filteredRuns.filter((r) => r.status === 'BLOCKED').length,
        passedRuns: filteredRuns.filter((r) => r.status === 'PASSED').length,
        totalFindings: filteredFindings.length,
        unresolvedFindings: filteredFindings.filter((f) => !f.fixed).length,
        criticalFindings: filteredFindings.filter((f) => f.severity === 'CRITICAL' && !f.fixed).length,
      },
      scanRuns: filteredRuns.map((r) => ({
        id: r.id,
        timestamp: toIsoString(r.createdAt),
        scanner: r.scanner,
        application: r.applicationName,
        branch: r.branch,
        commitSha: r.commitSha,
        status: r.status,
        findingsCount: r.findingsCount,
        durationSec: r.durationSec,
      })),
      findings: filteredFindings.map((f) => ({
        id: f.id,
        timestamp: toIsoString(f.createdAt),
        scanner: f.scanner,
        severity: f.severity,
        category: f.category,
        title: f.title,
        component: f.component,
        description: f.description,
        fixed: f.fixed,
      })),
    };
    triggerDownload(
      `sentinelforge-${reportSlug}-report-${stamp}.json`,
      JSON.stringify(report, null, 2),
      'application/json;charset=utf-8'
    );
  };

  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {mode === 'cicd'
              ? 'CI/CD Pipeline & Quality Gates'
              : 'Vulnerability Management'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Integrated SonarCloud, Gitleaks, Trivy, and OWASP ZAP enforcement across GitHub Actions stages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={targetApp?.id || ''}
            onChange={(e) => setSelectedAppId(e.target.value)}
            aria-label="Target application"
            className="text-xs px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
          >
            {applications.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <select
            value={scanner}
            onChange={(e) => setScanner(e.target.value as ScannerType)}
            aria-label="Security scanner"
            className="text-xs px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
          >
            <option value="SonarCloud">SonarCloud</option>
            <option value="Gitleaks">Gitleaks</option>
            <option value="Trivy">Trivy</option>
            <option value="OWASP ZAP">OWASP ZAP</option>
          </select>
          <input
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            placeholder="main"
            aria-label="Git branch"
            className="w-24 text-xs px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 font-mono"
          />
          <button
            type="button"
            disabled={!canScan || !targetApp || scanning}
            onClick={() => void handleRunScan()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{scanning ? 'Scanning...' : 'Run Security Scan'}</span>
          </button>
        </div>
      </div>

      {/* CI/CD Pipeline Gates */}
      {mode === 'cicd' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
            GitHub Actions Security Gate Sequence
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            {PIPELINE_STAGES.map((st) => (
              <div key={st.stage} className="space-y-1">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  {st.stage}
                </div>
                <div className="text-xs font-mono text-blue-600 dark:text-blue-400">
                  {st.tool}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {st.rule}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Scan Runs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Scan Execution History ({filteredRuns.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={scannerFilter}
              onChange={(e) => setScannerFilter(e.target.value as 'ALL' | ScannerType)}
              aria-label="Filter scan history by scanner"
              className="text-xs px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200"
            >
              <option value="ALL">All Scanners</option>
              <option value="Trivy">Trivy Only</option>
              <option value="Gitleaks">Gitleaks Only</option>
              <option value="SonarCloud">SonarCloud Only</option>
              <option value="OWASP ZAP">OWASP ZAP Only</option>
            </select>
            <button
              type="button"
              disabled={filteredFindings.length === 0}
              onClick={handleDownloadFindingsCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              disabled={filteredRuns.length === 0 && filteredFindings.length === 0}
              onClick={handleDownloadScanReportJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Scan Report (JSON)</span>
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Scanner</th>
                <th className="py-3 px-4">Application</th>
                <th className="py-3 px-4">Branch &amp; Commit</th>
                <th className="py-3 px-4">Gate Status</th>
                <th className="py-3 px-4 text-right">Findings</th>
                <th className="py-3 px-4 text-right">Duration</th>
                <th className="py-3 px-4 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {filteredRuns.map((run) => (
                <tr key={run.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                    {run.scanner}
                  </td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                    {run.applicationName}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">
                    {run.branch} @ {run.commitSha}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`font-semibold ${
                        run.status === 'PASSED'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : run.status === 'BLOCKED'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {run.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {run.findingsCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {run.durationSec}s
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {formatFirestoreTime(run.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Findings List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Detected Findings ({filteredFindings.length})
          </h2>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['OPEN', 'FIXED', 'ALL'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setSevFilter(tab)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  sevFilter === tab
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab === 'OPEN' ? 'Unresolved' : tab === 'FIXED' ? 'Remediated' : 'All'}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {filteredFindings.map((f) => (
            <div
              key={f.id}
              className="p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`font-semibold ${
                      f.severity === 'CRITICAL'
                        ? 'text-red-600 dark:text-red-400'
                        : f.severity === 'HIGH'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {f.severity}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">{f.scanner}</span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-500 dark:text-slate-400">{f.category}</span>
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {f.title}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  {f.description}
                </div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400 pt-0.5">
                  Component: {f.component}
                </div>
              </div>

              <button
                type="button"
                disabled={!canScan || !firebaseUser || !profile}
                onClick={() =>
                  firebaseUser &&
                  profile &&
                  void toggleFindingFixed(
                    f.id,
                    f.ownerUid,
                    f.title,
                    f.fixed,
                    firebaseUser.uid,
                    profile.displayName
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {f.fixed ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Remediated</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>Mark Fixed</span>
                  </>
                )}
              </button>
            </div>
          ))}
          {filteredFindings.length === 0 && (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No findings match this filter.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
