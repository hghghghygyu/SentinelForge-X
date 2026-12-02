import {
  IncidentRecord,
  IpBlockRecord,
  MonitoredApplication,
  RemediationExecution,
  ScanFindingRecord,
  SecurityEventRecord,
} from '../types/sentinelforge';
import { evaluatePromQl, PromQlResultRow } from '../utils/observabilityConfigs';

interface TelemetrySnapshotPayload {
  applications: Array<{
    name: string;
    containerName: string;
    environment: string;
    cpuPercent: number;
    memoryPercent: number;
    jvmHeapMb: number;
    healthStatus: string;
    restartCount: number;
  }>;
  totals: {
    threatsTotal: number;
    incidentsTotal: number;
    incidentsOpen: number;
    blockedIpsActive: number;
    remediationsTotal: number;
    vulnerabilitiesOpen: number;
  };
  threatsByType: Record<string, number>;
}

interface PromInstantSeries {
  metric: Record<string, string>;
  value: [number, string];
}

interface PromRangeSeries {
  metric: Record<string, string>;
  values: Array<[number, string]>;
}

export interface PromQlEvaluationResult {
  source: 'prometheus' | 'firestore';
  metricName: string;
  rows: PromQlResultRow[];
}

export function getGrafanaDashboardUrl(): string {
  if (typeof window === 'undefined') return 'http://localhost:3001/d/sentinelforge-x-live';
  const host = window.location.hostname || 'localhost';
  return `http://${host}:3001/d/sentinelforge-x-live`;
}

export function getPrometheusUiUrl(): string {
  if (typeof window === 'undefined') return 'http://localhost:9090';
  const host = window.location.hostname || 'localhost';
  return `http://${host}:9090`;
}

export async function pushTelemetrySnapshot(params: {
  applications: MonitoredApplication[];
  incidents: IncidentRecord[];
  securityEvents: SecurityEventRecord[];
  ipBlocks: IpBlockRecord[];
  executions: RemediationExecution[];
  scanFindings: ScanFindingRecord[];
}): Promise<boolean> {
  const threatsByType: Record<string, number> = {};
  for (const ev of params.securityEvents) {
    threatsByType[ev.eventType] = (threatsByType[ev.eventType] || 0) + 1;
  }

  const payload: TelemetrySnapshotPayload = {
    applications: params.applications.map((a) => ({
      name: a.name,
      containerName: a.containerName,
      environment: a.environment,
      cpuPercent: a.cpuPercent,
      memoryPercent: a.memoryPercent,
      jvmHeapMb: a.jvmHeapMb,
      healthStatus: a.healthStatus,
      restartCount: a.restartCount,
    })),
    totals: {
      threatsTotal: params.securityEvents.length,
      incidentsTotal: params.incidents.length,
      incidentsOpen: params.incidents.filter(
        (i) => i.status === 'NEW' || i.status === 'INVESTIGATING' || i.status === 'MITIGATING'
      ).length,
      blockedIpsActive: params.ipBlocks.filter((b) => b.active).length,
      remediationsTotal: params.executions.length,
      vulnerabilitiesOpen: params.scanFindings.filter((f) => !f.fixed).length,
    },
    threatsByType,
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const res = await fetch('/metrics-api/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return false;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return false;
    const json = (await res.json()) as { ok?: boolean };
    return Boolean(json.ok);
  } catch {
    return false;
  }
}

export async function queryPrometheusInstant(expr: string): Promise<PromInstantSeries[] | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`/prometheus-api/v1/query?query=${encodeURIComponent(expr)}`, {
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) return null;
    const json = (await res.json()) as {
      status?: string;
      data?: { resultType?: string; result?: PromInstantSeries[] };
    };
    if (json.status !== 'success' || !Array.isArray(json.data?.result)) return null;
    return json.data.result;
  } catch {
    return null;
  }
}

export async function queryPrometheusRange(
  expr: string,
  windowMinutes = 15
): Promise<PromRangeSeries[] | null> {
  try {
    const nowSec = Math.floor(Date.now() / 1000);
    const startSec = nowSec - windowMinutes * 60;
    const stepSec = Math.max(5, Math.floor((windowMinutes * 60) / 24));
    const params = new URLSearchParams({
      query: expr,
      start: String(startSec),
      end: String(nowSec),
      step: String(stepSec),
    });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`/prometheus-api/v1/query_range?${params.toString()}`, {
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) return null;
    const json = (await res.json()) as {
      status?: string;
      data?: { resultType?: string; result?: PromRangeSeries[] };
    };
    if (json.status !== 'success' || !Array.isArray(json.data?.result)) return null;
    return json.data.result;
  } catch {
    return null;
  }
}

export async function checkPrometheusStatus(): Promise<{
  connected: boolean;
  targetsUp: number;
  targetsTotal: number;
}> {
  const upResult = await queryPrometheusInstant('up');
  if (!upResult) {
    return { connected: false, targetsUp: 0, targetsTotal: 0 };
  }
  const targetsTotal = upResult.length;
  const targetsUp = upResult.filter((r) => Number(r.value?.[1]) === 1).length;
  return { connected: true, targetsUp, targetsTotal };
}

export async function evaluatePromQlWithLiveFallback(
  rawQuery: string,
  apps: MonitoredApplication[]
): Promise<PromQlEvaluationResult> {
  const [instant, range] = await Promise.all([
    queryPrometheusInstant(rawQuery),
    queryPrometheusRange(rawQuery, 15),
  ]);

  if (instant !== null) {
    const rows: PromQlResultRow[] = instant.map((item, idx) => {
      const { __name__: metricName = rawQuery, ...labels } = item.metric || {};
      const valNum = Number(Number(item.value?.[1] ?? 0).toFixed(3));
      const matchingRange =
        range?.find(
          (r) => JSON.stringify(r.metric || {}) === JSON.stringify(item.metric || {})
        ) || range?.[idx];
      const history =
        matchingRange && matchingRange.values.length > 0
          ? matchingRange.values.map(([, v]) => Number(Number(v).toFixed(3)))
          : [valNum, valNum];

      return {
        metric: metricName,
        labels,
        value: valNum,
        unit: inferUnit(metricName, rawQuery),
        history,
      };
    });

    return {
      source: 'prometheus',
      metricName: rows[0]?.metric || rawQuery.split('{')[0].trim() || 'prometheus_query',
      rows,
    };
  }

  const fallback = evaluatePromQl(rawQuery, apps);
  return {
    source: 'firestore',
    metricName: fallback.metricName,
    rows: fallback.rows,
  };
}

function inferUnit(metricName: string, query: string): string {
  const s = `${metricName} ${query}`.toLowerCase();
  if (s.includes('percent') || s.includes('cpu')) return '%';
  if (s.includes('heap_mb')) return 'MB';
  if (s.includes('rate(')) return 'req/s';
  if (s === 'up' || s.includes('_up')) return 'state';
  return '';
}
