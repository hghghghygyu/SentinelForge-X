import { MonitoredApplication } from '../types/sentinelforge';

export interface PromQlResultRow {
  metric: string;
  labels: Record<string, string>;
  value: number;
  unit: string;
  history: number[];
}

export const PROMQL_PRESETS = [
  {
    label: 'JVM Heap Usage Ratio',
    query: 'jvm_memory_used_bytes{area="heap"} / jvm_memory_max_bytes{area="heap"}',
  },
  {
    label: 'Container CPU Utilization',
    query: 'rate(process_cpu_usage[1m]) * 100',
  },
  {
    label: 'Container Memory Working Set',
    query: 'container_memory_working_set_bytes / container_spec_memory_limit_bytes * 100',
  },
  {
    label: 'HTTP 5xx Error Rate',
    query: 'rate(http_server_requests_seconds_count{status=~"5.."}[2m])',
  },
  {
    label: 'Spring Actuator Up Status',
    query: 'up{job="spring-actuator"}',
  },
];

function deterministicSeries(seedVal: number, base: number, variance: number, count = 16): number[] {
  const pts: number[] = [];
  for (let i = 0; i < count; i++) {
    const wave = Math.sin((i + seedVal) * 0.7) * variance + Math.cos((i * 1.3 + seedVal)) * (variance * 0.45);
    const val = i === count - 1 ? base : Math.max(0, Number((base + wave).toFixed(2)));
    pts.push(val);
  }
  return pts;
}

export function evaluatePromQl(rawQuery: string, apps: MonitoredApplication[]): {
  metricName: string;
  rows: PromQlResultRow[];
} {
  const q = rawQuery.trim().toLowerCase();

  if (q.includes('jvm_memory') || q.includes('heap')) {
    return {
      metricName: 'jvm_heap_utilization_ratio',
      rows: apps.map((app, idx) => {
        const ratio = Number((app.memoryPercent / 100).toFixed(3));
        return {
          metric: 'jvm_memory_used_bytes / jvm_memory_max_bytes',
          labels: {
            job: 'spring-actuator',
            application: app.name,
            environment: app.environment,
            area: 'heap',
          },
          value: ratio,
          unit: 'ratio',
          history: deterministicSeries(idx + 1, ratio, 0.08),
        };
      }),
    };
  }

  if (q.includes('cpu')) {
    return {
      metricName: 'process_cpu_usage_percent',
      rows: apps.map((app, idx) => ({
        metric: 'rate(process_cpu_usage[1m]) * 100',
        labels: {
          job: 'spring-actuator',
          application: app.name,
          container: app.containerName,
        },
        value: app.cpuPercent,
        unit: '%',
        history: deterministicSeries(idx + 3, app.cpuPercent, 9),
      })),
    };
  }

  if (q.includes('http_server_requests') || q.includes('5..')) {
    return {
      metricName: 'http_5xx_error_rate',
      rows: apps.map((app, idx) => {
        const errRate =
          app.healthStatus === 'UNHEALTHY'
            ? 0.14
            : app.healthStatus === 'DEGRADED'
              ? 0.06
              : 0.004;
        return {
          metric: 'http_server_requests_seconds_count{status=~"5.."}',
          labels: {
            job: 'spring-actuator',
            application: app.name,
            environment: app.environment,
          },
          value: errRate,
          unit: 'req/s',
          history: deterministicSeries(idx + 5, errRate, errRate * 0.4),
        };
      }),
    };
  }

  if (q.startsWith('up')) {
    return {
      metricName: 'up',
      rows: apps.map((app, idx) => {
        const upVal = app.healthStatus === 'UNHEALTHY' ? 0 : 1;
        return {
          metric: 'up',
          labels: {
            job: 'spring-actuator',
            instance: app.prometheusTarget,
            application: app.name,
          },
          value: upVal,
          unit: 'state',
          history: deterministicSeries(idx + 2, upVal, 0),
        };
      }),
    };
  }

  return {
    metricName: 'container_memory_utilization_percent',
    rows: apps.map((app, idx) => ({
      metric: 'container_memory_working_set_bytes',
      labels: {
        application: app.name,
        container: app.containerName,
        environment: app.environment,
      },
      value: app.memoryPercent,
      unit: '%',
      history: deterministicSeries(idx + 7, app.memoryPercent, 6),
    })),
  };
}

export function buildPrometheusYml(apps: MonitoredApplication[]): string {
  const enabledApps = apps.filter((a) => a.monitoringEnabled);
  const targetsYaml =
    enabledApps.length > 0
      ? enabledApps
          .map(
            (a) => `      - targets: ['${a.prometheusTarget.split('/')[0]}']
        labels:
          application: '${a.name}'
          environment: '${a.environment}'
          container: '${a.containerName}'`
          )
          .join('\n')
      : `      - targets: ['orders-core-api:8080']
        labels:
          application: 'orders-core-api'`;

  return `global:
  scrape_interval: 15s
  evaluation_interval: 15s

rule_files:
  - /etc/prometheus/alerts.yml

alerting:
  alertmanagers:
    - static_configs:
        - targets: ['alertmanager:9093']

scrape_configs:
  - job_name: 'spring-actuator'
    metrics_path: '/actuator/prometheus'
    static_configs:
${targetsYaml}

  - job_name: 'docker-cadvisor'
    static_configs:
      - targets: ['cadvisor:8080']

  - job_name: 'nginx-modsecurity'
    static_configs:
      - targets: ['nginx-exporter:9113']
`;
}

export function buildAlertsYml(): string {
  return `groups:
  - name: sentinelforge-runtime-alerts
    rules:
      - alert: HighJvmHeapPressure
        expr: jvm_memory_used_bytes{area="heap"} / jvm_memory_max_bytes{area="heap"} > 0.80
        for: 2m
        labels:
          severity: HIGH
        annotations:
          summary: "JVM heap above 80% on {{ $labels.application }}"

      - alert: ContainerReadinessDown
        expr: up{job="spring-actuator"} == 0
        for: 30s
        labels:
          severity: CRITICAL
        annotations:
          summary: "Service {{ $labels.application }} failed actuator readiness probe"

      - alert: Http5xxErrorSpike
        expr: rate(http_server_requests_seconds_count{status=~"5.."}[2m]) > 0.05
        for: 1m
        labels:
          severity: HIGH
        annotations:
          summary: "Elevated HTTP 5xx error rate on {{ $labels.application }}"

      - alert: CpuSaturationWarning
        expr: rate(process_cpu_usage[1m]) > 0.85
        for: 2m
        labels:
          severity: MEDIUM
        annotations:
          summary: "CPU saturation above 85% on {{ $labels.application }}"
`;
}

export function buildAlertmanagerYml(): string {
  return `global:
  resolve_timeout: 5m

route:
  group_by: ['alertname', 'application']
  group_wait: 10s
  group_interval: 30s
  repeat_interval: 15m
  receiver: 'sentinelforge-detection-engine'

receivers:
  - name: 'sentinelforge-detection-engine'
    webhook_configs:
      - url: 'http://sentinelforge-backend:8080/api/webhooks/alertmanager'
        send_resolved: true
`;
}

export function buildGrafanaDashboardJson(apps: MonitoredApplication[]): string {
  const dashboard = {
    title: 'SentinelForge X — Protected Applications & JVM Telemetry',
    uid: 'sentinelforge-x-runtime',
    timezone: 'browser',
    schemaVersion: 39,
    version: 1,
    refresh: '15s',
    tags: ['sentinelforge', 'spring-boot', 'devsecops'],
    templating: {
      list: [
        {
          name: 'application',
          type: 'custom',
          query: apps.map((a) => a.name).join(',') || 'orders-core-api',
          current: { text: 'All', value: '$__all' },
          includeAll: true,
        },
      ],
    },
    panels: [
      {
        id: 1,
        title: 'JVM Heap Utilization (%)',
        type: 'timeseries',
        gridPos: { x: 0, y: 0, w: 12, h: 8 },
        targets: [
          {
            expr: '100 * jvm_memory_used_bytes{area="heap",application=~"$application"} / jvm_memory_max_bytes{area="heap",application=~"$application"}',
            legendFormat: '{{application}}',
          },
        ],
      },
      {
        id: 2,
        title: 'HTTP Request Rate & 5xx Errors',
        type: 'timeseries',
        gridPos: { x: 12, y: 0, w: 12, h: 8 },
        targets: [
          {
            expr: 'sum(rate(http_server_requests_seconds_count{application=~"$application"}[1m])) by (application)',
            legendFormat: '{{application}} total',
          },
          {
            expr: 'sum(rate(http_server_requests_seconds_count{status=~"5..",application=~"$application"}[1m])) by (application)',
            legendFormat: '{{application}} 5xx',
          },
        ],
      },
      {
        id: 3,
        title: 'Container CPU Usage (%)',
        type: 'timeseries',
        gridPos: { x: 0, y: 8, w: 12, h: 8 },
        targets: [
          {
            expr: 'rate(process_cpu_usage{application=~"$application"}[1m]) * 100',
            legendFormat: '{{application}}',
          },
        ],
      },
      {
        id: 4,
        title: 'JVM Live Threads & Container Restarts',
        type: 'stat',
        gridPos: { x: 12, y: 8, w: 12, h: 8 },
        targets: [
          {
            expr: 'jvm_threads_live_threads{application=~"$application"}',
            legendFormat: '{{application}} threads',
          },
        ],
      },
    ],
  };

  return JSON.stringify(dashboard, null, 2);
}
