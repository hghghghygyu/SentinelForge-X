import http from 'node:http';

const PORT = Number(process.env.PORT || 9101);

let latestSnapshot = {
  updatedAtSeconds: Math.floor(Date.now() / 1000),
  hasClientSync: false,
  applications: [],
  totals: {
    threatsTotal: 0,
    incidentsTotal: 0,
    incidentsOpen: 0,
    blockedIpsActive: 0,
    remediationsTotal: 0,
    vulnerabilitiesOpen: 0,
  },
  threatsByType: {},
};

function escapeLabel(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/"/g, '\\"');
}

function formatLabels(obj) {
  const entries = Object.entries(obj);
  if (entries.length === 0) return '';
  return `{${entries.map(([k, v]) => `${k}="${escapeLabel(v)}"`).join(',')}}`;
}

function renderPrometheusMetrics() {
  const lines = [];

  lines.push('# HELP sentinelforge_client_synced Whether the SentinelForge X web console has pushed telemetry');
  lines.push('# TYPE sentinelforge_client_synced gauge');
  lines.push(`sentinelforge_client_synced ${latestSnapshot.hasClientSync ? 1 : 0}`);

  lines.push('# HELP sentinelforge_last_ingest_timestamp_seconds Unix timestamp of the last telemetry ingest');
  lines.push('# TYPE sentinelforge_last_ingest_timestamp_seconds gauge');
  lines.push(`sentinelforge_last_ingest_timestamp_seconds ${latestSnapshot.updatedAtSeconds}`);

  lines.push('# HELP sentinelforge_threats_total Total recorded runtime security events');
  lines.push('# TYPE sentinelforge_threats_total gauge');
  lines.push(`sentinelforge_threats_total ${Number(latestSnapshot.totals.threatsTotal) || 0}`);

  lines.push('# HELP sentinelforge_incidents_total Total recorded security and ops incidents');
  lines.push('# TYPE sentinelforge_incidents_total gauge');
  lines.push(`sentinelforge_incidents_total ${Number(latestSnapshot.totals.incidentsTotal) || 0}`);

  lines.push('# HELP sentinelforge_incidents_open Currently open or investigating incidents');
  lines.push('# TYPE sentinelforge_incidents_open gauge');
  lines.push(`sentinelforge_incidents_open ${Number(latestSnapshot.totals.incidentsOpen) || 0}`);

  lines.push('# HELP sentinelforge_blocked_ips_active Currently active firewall IP blocks');
  lines.push('# TYPE sentinelforge_blocked_ips_active gauge');
  lines.push(`sentinelforge_blocked_ips_active ${Number(latestSnapshot.totals.blockedIpsActive) || 0}`);

  lines.push('# HELP sentinelforge_remediations_total Total automated remediation executions');
  lines.push('# TYPE sentinelforge_remediations_total gauge');
  lines.push(`sentinelforge_remediations_total ${Number(latestSnapshot.totals.remediationsTotal) || 0}`);

  lines.push('# HELP sentinelforge_vulnerabilities_open Open vulnerability findings from security scans');
  lines.push('# TYPE sentinelforge_vulnerabilities_open gauge');
  lines.push(`sentinelforge_vulnerabilities_open ${Number(latestSnapshot.totals.vulnerabilitiesOpen) || 0}`);

  lines.push('# HELP sentinelforge_threats_by_type Runtime security events grouped by event type');
  lines.push('# TYPE sentinelforge_threats_by_type gauge');
  const threatEntries = Object.entries(latestSnapshot.threatsByType || {});
  if (threatEntries.length === 0) {
    lines.push('sentinelforge_threats_by_type{type="NONE"} 0');
  } else {
    for (const [type, count] of threatEntries) {
      lines.push(`sentinelforge_threats_by_type${formatLabels({ type })} ${Number(count) || 0}`);
    }
  }

  lines.push('# HELP sentinelforge_app_cpu_percent Monitored application CPU utilization percentage');
  lines.push('# TYPE sentinelforge_app_cpu_percent gauge');
  lines.push('# HELP sentinelforge_app_memory_percent Monitored application memory utilization percentage');
  lines.push('# TYPE sentinelforge_app_memory_percent gauge');
  lines.push('# HELP sentinelforge_app_jvm_heap_mb Monitored application JVM heap usage in MB');
  lines.push('# TYPE sentinelforge_app_jvm_heap_mb gauge');
  lines.push('# HELP sentinelforge_app_up Monitored application health status (1=up, 0=unhealthy)');
  lines.push('# TYPE sentinelforge_app_up gauge');
  lines.push('# HELP sentinelforge_app_restarts_total Container restart count per monitored application');
  lines.push('# TYPE sentinelforge_app_restarts_total gauge');

  for (const app of latestSnapshot.applications) {
    const labels = formatLabels({
      application: app.name,
      container: app.containerName,
      environment: app.environment,
    });
    lines.push(`sentinelforge_app_cpu_percent${labels} ${Number(app.cpuPercent) || 0}`);
    lines.push(`sentinelforge_app_memory_percent${labels} ${Number(app.memoryPercent) || 0}`);
    lines.push(`sentinelforge_app_jvm_heap_mb${labels} ${Number(app.jvmHeapMb) || 0}`);
    lines.push(`sentinelforge_app_up${labels} ${app.healthStatus === 'UNHEALTHY' ? 0 : 1}`);
    lines.push(`sentinelforge_app_restarts_total${labels} ${Number(app.restartCount) || 0}`);
  }

  return `${lines.join('\n')}\n`;
}

const server = http.createServer((req, res) => {
  const url = req.url || '/';

  if (req.method === 'GET' && url === '/metrics') {
    res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
    res.end(renderPrometheusMetrics());
    return;
  }

  if (req.method === 'GET' && url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, hasClientSync: latestSnapshot.hasClientSync }));
    return;
  }

  if (req.method === 'POST' && url === '/ingest') {
    let body = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size <= 262144) {
        body += chunk.toString('utf8');
      }
    });
    req.on('end', () => {
      if (size > 262144) {
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Payload too large' }));
        return;
      }
      try {
        const parsed = JSON.parse(body || '{}');
        latestSnapshot = {
          updatedAtSeconds: Math.floor(Date.now() / 1000),
          hasClientSync: true,
          applications: Array.isArray(parsed.applications) ? parsed.applications.slice(0, 50) : [],
          totals: {
            threatsTotal: Number(parsed.totals?.threatsTotal) || 0,
            incidentsTotal: Number(parsed.totals?.incidentsTotal) || 0,
            incidentsOpen: Number(parsed.totals?.incidentsOpen) || 0,
            blockedIpsActive: Number(parsed.totals?.blockedIpsActive) || 0,
            remediationsTotal: Number(parsed.totals?.remediationsTotal) || 0,
            vulnerabilitiesOpen: Number(parsed.totals?.vulnerabilitiesOpen) || 0,
          },
          threatsByType:
            parsed.threatsByType && typeof parsed.threatsByType === 'object'
              ? parsed.threatsByType
              : {},
        };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, updatedAtSeconds: latestSnapshot.updatedAtSeconds }));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON payload' }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`SentinelForge X Prometheus metrics bridge listening on :${PORT}`);
});
