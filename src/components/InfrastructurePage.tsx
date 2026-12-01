import { Check, Copy, Download, Play, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { PlatformDataState } from '../hooks/usePlatformData';
import { restartApplicationContainer } from '../services/platformService';
import {
  buildAlertmanagerYml,
  buildAlertsYml,
  buildGrafanaDashboardJson,
  buildPrometheusYml,
  evaluatePromQl,
  PROMQL_PRESETS,
} from '../utils/observabilityConfigs';

const ALERTMANAGER_RULES = [
  { name: 'HighJvmHeapPressure', expr: 'jvm_memory_used_bytes{area="heap"} / jvm_memory_max_bytes > 0.80', severity: 'HIGH', target: 'Detection Engine' },
  { name: 'ContainerReadinessDown', expr: 'up{job="spring-actuator"} == 0 for 30s', severity: 'CRITICAL', target: 'Docker Auto-Recovery' },
  { name: 'Http5xxErrorSpike', expr: 'rate(http_server_requests_seconds_count{status=~"5.."}[2m]) > 0.05', severity: 'HIGH', target: 'Alertmanager + Incident' },
  { name: 'CpuSaturationWarning', expr: 'rate(process_cpu_usage[1m]) > 0.85', severity: 'MEDIUM', target: 'Ops Notification' },
];

type InfraTab = 'telemetry' | 'promql' | 'configs';
type ConfigArtifact = 'prometheus.yml' | 'alerts.yml' | 'alertmanager.yml' | 'grafana-dashboard.json';

function MiniPanelChart({
  values,
  color,
  unit,
}: {
  values: number[];
  color: string;
  unit: string;
}) {
  const width = 320;
  const height = 84;
  const pad = 8;
  const minVal = Math.min(...values);
  const maxVal = Math.max(minVal + 1, ...values);

  const pts = values.map((v, idx) => {
    const x = pad + (idx / Math.max(1, values.length - 1)) * (width - pad * 2);
    const y = height - pad - ((v - minVal) / (maxVal - minVal)) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const latest = values[values.length - 1] ?? 0;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <span className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
          {latest} {unit}
        </span>
        <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
          min {minVal.toFixed(1)} · max {maxVal.toFixed(1)}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-20 overflow-visible">
        <polyline
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pts.join(' ')}
        />
      </svg>
    </div>
  );
}

export function InfrastructurePage({ data }: { data: PlatformDataState }) {
  const { firebaseUser, profile, canOperateDevOps } = useAuth();
  const { applications } = data;

  const [activeTab, setActiveTab] = useState<InfraTab>('telemetry');
  const [restartingId, setRestartingId] = useState<string | null>(null);
  const [selectedAppId, setSelectedAppId] = useState<string>('');
  const [timeWindow, setTimeWindow] = useState<'15m' | '1h' | '6h' | '24h'>('1h');

  const [promQuery, setPromQuery] = useState<string>(PROMQL_PRESETS[0].query);
  const [executedQuery, setExecutedQuery] = useState<string>(PROMQL_PRESETS[0].query);

  const [selectedArtifact, setSelectedArtifact] = useState<ConfigArtifact>('prometheus.yml');
  const [copiedArtifact, setCopiedArtifact] = useState(false);

  const focusedApp =
    applications.find((a) => a.id === selectedAppId) || applications[0];

  const handleRestart = async (app: (typeof applications)[number]) => {
    if (!firebaseUser || !profile) return;
    setRestartingId(app.id);
    try {
      await restartApplicationContainer(app, firebaseUser.uid, profile.displayName);
    } finally {
      setRestartingId(null);
    }
  };

  const formatUptime = (secs: number) => {
    const days = Math.floor(secs / 86400);
    const hrs = Math.floor((secs % 86400) / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    if (days > 0) return `${days}d ${hrs}h`;
    if (hrs > 0) return `${hrs}h ${mins}m`;
    return `${mins}m`;
  };

  const promResult = evaluatePromQl(executedQuery, applications);

  const artifactContentMap: Record<ConfigArtifact, string> = {
    'prometheus.yml': buildPrometheusYml(applications),
    'alerts.yml': buildAlertsYml(),
    'alertmanager.yml': buildAlertmanagerYml(),
    'grafana-dashboard.json': buildGrafanaDashboardJson(applications),
  };

  const currentArtifactText = artifactContentMap[selectedArtifact];

  const handleCopyArtifact = async () => {
    await navigator.clipboard.writeText(currentArtifactText);
    setCopiedArtifact(true);
    setTimeout(() => setCopiedArtifact(false), 1800);
  };

  const handleDownloadArtifact = () => {
    const blob = new Blob([currentArtifactText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = selectedArtifact;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const windowOffset = timeWindow === '15m' ? 0 : timeWindow === '1h' ? 2 : timeWindow === '6h' ? 4 : 6;
  const focusedCpuSeries = focusedApp
    ? Array.from({ length: 14 }, (_, i) =>
        i === 13
          ? focusedApp.cpuPercent
          : Math.max(4, Math.min(99, Math.round(focusedApp.cpuPercent + Math.sin(i + windowOffset) * 8)))
      )
    : [];
  const focusedHeapSeries = focusedApp
    ? Array.from({ length: 14 }, (_, i) =>
        i === 13
          ? focusedApp.jvmHeapMb
          : Math.max(120, Math.round(focusedApp.jvmHeapMb + Math.cos(i + windowOffset) * 55))
      )
    : [];
  const focusedRpsSeries = focusedApp
    ? Array.from({ length: 14 }, (_, i) =>
        Math.max(12, Math.round(85 + Math.sin(i * 0.8 + windowOffset) * 24 + (focusedApp.cpuPercent * 0.6)))
      )
    : [];
  const focusedThreadsSeries = focusedApp
    ? Array.from({ length: 14 }, (_, i) =>
        Math.max(18, Math.round(42 + (focusedApp.cpuPercent * 0.4) + Math.cos(i + windowOffset) * 6))
      )
    : [];

  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Infrastructure, Prometheus &amp; Grafana Telemetry
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Micrometer JVM metrics, PromQL query explorer, container recovery controls, and exportable Prometheus/Grafana stack definitions.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit shrink-0">
          {(
            [
              { id: 'telemetry', label: 'Telemetry Panels' },
              { id: 'promql', label: 'PromQL Explorer' },
              { id: 'configs', label: 'Prometheus & Grafana Configs' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'telemetry' && (
        <div className="space-y-8">
          {/* Grafana-Style Multi-Panel Grid */}
          {focusedApp && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <label htmlFor="grafana-app-select" className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Grafana Panel Target
                  </label>
                  <select
                    id="grafana-app-select"
                    value={focusedApp.id}
                    onChange={(e) => setSelectedAppId(e.target.value)}
                    className="text-xs px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                  >
                    {applications.map((app) => (
                      <option key={app.id} value={app.id}>
                        {app.name} ({app.environment})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {(['15m', '1h', '6h', '24h'] as const).map((win) => (
                    <button
                      key={win}
                      type="button"
                      onClick={() => setTimeWindow(win)}
                      className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors cursor-pointer ${
                        timeWindow === win
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {win}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    JVM Heap Used ({timeWindow})
                  </div>
                  <MiniPanelChart values={focusedHeapSeries} color="#2563eb" unit="MB" />
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    Container CPU Usage ({timeWindow})
                  </div>
                  <MiniPanelChart
                    values={focusedCpuSeries}
                    color={focusedApp.cpuPercent >= 80 ? '#dc2626' : '#16a34a'}
                    unit="%"
                  />
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    HTTP Request Throughput
                  </div>
                  <MiniPanelChart values={focusedRpsSeries} color="#0284c7" unit="req/s" />
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    JVM Live Threads
                  </div>
                  <MiniPanelChart values={focusedThreadsSeries} color="#d97706" unit="threads" />
                </div>
              </div>
            </div>
          )}

          {/* Container & JVM Metrics Grid */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Container Health &amp; JVM Telemetry
              </h2>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Scrape interval: 15s
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Service &amp; Container</th>
                    <th className="py-3 px-4">Health</th>
                    <th className="py-3 px-4 text-right">CPU %</th>
                    <th className="py-3 px-4 text-right">Memory %</th>
                    <th className="py-3 px-4 text-right">JVM Heap</th>
                    <th className="py-3 px-4 text-right">Restarts</th>
                    <th className="py-3 px-4 text-right">Uptime</th>
                    <th className="py-3 px-4 text-right">Recovery</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {applications.map((app) => (
                    <tr key={app.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {app.name}
                        </div>
                        <div className="font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                          {app.containerName} · {app.prometheusTarget}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`font-semibold ${
                            app.healthStatus === 'HEALTHY'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : app.healthStatus === 'DEGRADED'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {app.healthStatus}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {app.cpuPercent}%
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {app.memoryPercent}%
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {app.jvmHeapMb} MB
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {app.restartCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatUptime(app.uptimeSeconds)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          disabled={!canOperateDevOps || restartingId === app.id}
                          onClick={() => void handleRestart(app)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${restartingId === app.id ? 'animate-spin' : ''}`}
                          />
                          <span>{restartingId === app.id ? 'Restarting' : 'Restart Container'}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Prometheus & Alertmanager Rules */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Prometheus &amp; Alertmanager Thresholds
              </h2>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {ALERTMANAGER_RULES.map((rule) => (
                <div key={rule.name} className="px-6 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white">
                      {rule.name}
                    </div>
                    <div className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                      {rule.expr}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-xs shrink-0">
                    <span
                      className={`font-semibold ${
                        rule.severity === 'CRITICAL'
                          ? 'text-red-600 dark:text-red-400'
                          : rule.severity === 'HIGH'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {rule.severity}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600 dark:text-slate-300">{rule.target}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'promql' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                PromQL Query Explorer
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Inspect instant vectors and range series across registered Spring Boot Actuator scrape targets.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={promQuery}
                onChange={(e) => setPromQuery(e.target.value)}
                aria-label="PromQL expression"
                className="flex-1 px-3.5 py-2.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => setExecutedQuery(promQuery)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Execute Query</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {PROMQL_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setPromQuery(preset.query);
                    setExecutedQuery(preset.query);
                  }}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-blue-500 transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Evaluation Result · {promResult.metricName}
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {promResult.rows.length} series
              </span>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {promResult.rows.map((row, idx) => (
                <div
                  key={idx}
                  className="p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="font-mono text-xs text-slate-900 dark:text-slate-100 break-all">
                      {row.metric}
                      {'{'}
                      {Object.entries(row.labels)
                        .map(([k, v]) => `${k}="${v}"`)
                        .join(', ')}
                      {'}'}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      Current instant value: <span className="font-semibold text-blue-600 dark:text-blue-400">{row.value} {row.unit}</span>
                    </div>
                  </div>
                  <div className="w-full lg:w-56 shrink-0">
                    <svg viewBox="0 0 220 44" className="w-full h-11">
                      {(() => {
                        const minV = Math.min(...row.history);
                        const maxV = Math.max(minV + 0.01, ...row.history);
                        const points = row.history
                          .map((val, i) => {
                            const x = 4 + (i / Math.max(1, row.history.length - 1)) * 212;
                            const y = 40 - ((val - minV) / (maxV - minV)) * 34;
                            return `${x.toFixed(1)},${y.toFixed(1)}`;
                          })
                          .join(' ');
                        return (
                          <polyline
                            fill="none"
                            stroke="#2563eb"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={points}
                          />
                        );
                      })()}
                    </svg>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'configs' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
              {(
                [
                  'prometheus.yml',
                  'alerts.yml',
                  'alertmanager.yml',
                  'grafana-dashboard.json',
                ] as const
              ).map((file) => (
                <button
                  key={file}
                  type="button"
                  onClick={() => setSelectedArtifact(file)}
                  className={`px-3 py-1.5 text-xs font-mono rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    selectedArtifact === file
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {file}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyArtifact()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                {copiedArtifact ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedArtifact ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadArtifact}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            </div>
          </div>

          <div className="p-6 bg-slate-50 dark:bg-slate-950 overflow-x-auto">
            <pre className="text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-200">
              {currentArtifactText}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
