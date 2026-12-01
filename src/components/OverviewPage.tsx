import { ArrowRight, Play, ShieldAlert, ShieldCheck } from 'lucide-react';
import { formatFirestoreTime } from '../lib/firebase';
import { PlatformDataState } from '../hooks/usePlatformData';
import { NavSection } from '../types/sentinelforge';
import { CpuMemoryChart, TrafficLatencySparkline } from './TelemetryCharts';

interface OverviewPageProps {
  data: PlatformDataState;
  onNavigate: (section: NavSection) => void;
  onQuickSimulate: () => void;
  simulating: boolean;
}

const ARCHITECTURE_LAYERS = [
  { layer: '01. DevSecOps CI/CD', detail: 'Gitleaks, SonarCloud, Trivy, OWASP ZAP' },
  { layer: '02. Runtime Security', detail: 'Nginx Reverse Proxy + ModSecurity OWASP CRS' },
  { layer: '03. Protected Apps', detail: 'Spring Boot 3 + Actuator + PostgreSQL' },
  { layer: '04. Observability', detail: 'Prometheus + Grafana + Alertmanager' },
  { layer: '05. Detection Engine', detail: '5 correlation rules across WAF, Auth & JVM' },
  { layer: '06. Response Engine', detail: 'Bounded allowlisted remediation & audit log' },
];

export function OverviewPage({
  data,
  onNavigate,
  onQuickSimulate,
  simulating,
}: OverviewPageProps) {
  const { applications, incidents, securityEvents, executions, scanFindings, ipBlocks, settings } = data;

  const totalApps = applications.length;
  const healthyApps = applications.filter((a) => a.healthStatus === 'HEALTHY').length;
  const unhealthyApps = totalApps - healthyApps;
  const openIncidents = incidents.filter(
    (i) => i.status !== 'RESOLVED' && i.status !== 'FALSE_POSITIVE'
  ).length;
  const criticalAlerts = incidents.filter(
    (i) => i.severity === 'CRITICAL' && i.status !== 'RESOLVED'
  ).length;
  const blockedRequests =
    securityEvents.filter((e) => e.blocked).length + ipBlocks.filter((b) => b.active).length * 14;
  const openVulns = scanFindings.filter((f) => !f.fixed).length;
  const succeededRemediations = executions.filter((e) => e.status === 'SUCCEEDED').length;
  const failedRemediations = executions.filter(
    (e) => e.status === 'FAILED' || e.status === 'ESCALATED'
  ).length;

  const validDurations = executions.filter((e) => e.durationMs > 0).map((e) => e.durationMs);
  const avgRecoverySec =
    validDurations.length > 0
      ? (validDurations.reduce((a, b) => a + b, 0) / validDurations.length / 1000).toFixed(1)
      : '0.0';

  const kpis = [
    { label: 'Monitored Apps', value: String(totalApps), meta: `${healthyApps} healthy · ${unhealthyApps} degraded` },
    { label: 'Open Incidents', value: String(openIncidents), meta: `${criticalAlerts} critical alerts active` },
    { label: 'Blocked Requests', value: String(blockedRequests), meta: `${ipBlocks.filter((b) => b.active).length} active gateway bans` },
    { label: 'Open Vulnerabilities', value: String(openVulns), meta: `${scanFindings.filter((f) => f.fixed).length} remediated in CI/CD` },
    { label: 'Auto-Remediations', value: `${succeededRemediations} / ${failedRemediations}`, meta: 'Succeeded vs escalated' },
    { label: 'Avg Recovery Time', value: `${avgRecoverySec} s`, meta: settings?.automationEnabled ? 'Auto-response active' : 'Kill-switch paused' },
  ];

  return (
    <div className="space-y-8">
      {/* Primary Hero Summary & Single Dominant Action */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Security &amp; Self-Healing Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Real-time operational posture across monitored Spring Boot services, CI/CD gates, and automated recovery policies.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
            {settings?.automationEnabled ? (
              <>
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Response Engine Active</span>
              </>
            ) : (
              <>
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Kill-Switch Engaged</span>
              </>
            )}
          </div>
          <button
            type="button"
            disabled={simulating || applications.length === 0}
            onClick={onQuickSimulate}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{simulating ? 'Running Simulation...' : 'Simulate Brute-Force Test'}</span>
          </button>
        </div>
      </div>

      {/* 6-Column KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {kpi.label}
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {kpi.value}
            </div>
            <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              {kpi.meta}
            </div>
          </div>
        ))}
      </div>

      {/* Telemetry & Latency Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Container Resource Telemetry
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live Micrometer &amp; Docker exporter metrics per protected service
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('infrastructure')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <span>Inspect Infrastructure</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <CpuMemoryChart apps={applications} />
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Gateway Traffic &amp; Latency
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Nginx + ModSecurity OWASP CRS inspection overhead
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('security')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                Security Ops
              </button>
            </div>
            <TrafficLatencySparkline
              blockedCount={blockedRequests}
              openIncidents={openIncidents}
            />
          </div>
        </div>
      </div>

      {/* 6-Layer Architecture Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Six-Layer Defense &amp; Self-Healing Pipeline
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('cicd')}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
          >
            View CI/CD Gates
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          {ARCHITECTURE_LAYERS.map((item) => (
            <div key={item.layer} className="pt-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {item.layer}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {item.detail}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Incidents & Remediation Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Recent Incidents
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('incidents')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              Manage All ({incidents.length})
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {incidents.slice(0, 5).map((inc) => (
              <div key={inc.id} className="px-6 py-3.5 flex items-start justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {inc.title}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span
                      className={
                        inc.severity === 'CRITICAL'
                          ? 'font-semibold text-red-600 dark:text-red-400'
                          : inc.severity === 'HIGH'
                            ? 'font-semibold text-amber-600 dark:text-amber-400'
                            : 'font-medium text-slate-700 dark:text-slate-300'
                      }
                    >
                      {inc.severity}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{inc.applicationName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{inc.source}</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`text-xs font-medium ${
                      inc.status === 'RESOLVED'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : inc.status === 'MITIGATING'
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {inc.status}
                  </div>
                  <div className="mt-1 text-xs font-mono tabular-nums text-slate-400">
                    {formatFirestoreTime(inc.detectedAt)}
                  </div>
                </div>
              </div>
            ))}
            {incidents.length === 0 && (
              <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No incidents recorded yet.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Remediation Executions
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('remediations')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              Response Engine
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {executions.slice(0, 5).map((ex) => (
              <div key={ex.id} className="px-6 py-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                    {ex.actionType}
                  </span>
                  <span
                    className={`font-medium ${
                      ex.status === 'SUCCEEDED'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : ex.status === 'SKIPPED_KILL_SWITCH'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {ex.status}
                  </span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                  {ex.summary}
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-400">
                  Target: {ex.target} · {ex.durationMs}ms
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
