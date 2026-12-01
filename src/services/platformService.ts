import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ActionType,
  AppEnvironment,
  BLUEPRINT_LIMITS,
  IncidentRecord,
  IncidentSeverity,
  IncidentStatus,
  MonitoredApplication,
  PlatformSettings,
  RemediationPolicy,
  ScannerType,
  UserRole,
} from '../types/sentinelforge';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const raw = `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
  return raw.slice(0, 64);
}

function clip(value: string, max: number): string {
  return value.trim().slice(0, max);
}

export async function recordAuditLog(params: {
  ownerUid: string;
  actorUid: string;
  actorLabel: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details: string;
}): Promise<void> {
  const id = makeId('aud');
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      ownerUid: params.ownerUid,
      actorUid: params.actorUid,
      actorLabel: clip(params.actorLabel || 'Operator', 100),
      action: clip(params.action, 80),
      resourceType: clip(params.resourceType, 64),
      resourceId: clip(params.resourceId, 128),
      details: clip(params.details, BLUEPRINT_LIMITS.AUDIT_DETAILS_MAX),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `audit_logs/${id}`);
  }
}

const seedingPromises = new Map<string, Promise<boolean>>();

export async function seedWorkspaceIfNeeded(
  uid: string,
  actorLabel: string
): Promise<boolean> {
  const inflight = seedingPromises.get(uid);
  if (inflight) return inflight;

  const task = runWorkspaceSeed(uid, actorLabel).finally(() => {
    seedingPromises.delete(uid);
  });
  seedingPromises.set(uid, task);
  return task;
}

async function runWorkspaceSeed(
  uid: string,
  actorLabel: string
): Promise<boolean> {
  const settingsId = `settings_${uid}`;
  const settingsRef = doc(db, 'platform_settings', settingsId);

  const existing = await getDoc(settingsRef).catch((err) =>
    handleFirestoreError(err, OperationType.GET, `platform_settings/${settingsId}`)
  );

  const app1Id = `app_orders_${uid.slice(0, 8)}`;
  const app2Id = `app_auth_${uid.slice(0, 8)}`;
  const app3Id = `app_billing_${uid.slice(0, 8)}`;
  const app4Id = `app_inventory_${uid.slice(0, 8)}`;

  const pol1Id = `pol_bruteforce_${uid.slice(0, 8)}`;
  const pol2Id = `pol_ratelimit_${uid.slice(0, 8)}`;
  const pol3Id = `pol_gateway_${uid.slice(0, 8)}`;
  const pol4Id = `pol_restart_${uid.slice(0, 8)}`;
  const pol5Id = `pol_memory_${uid.slice(0, 8)}`;

  const inc1Id = `inc_bf_${uid.slice(0, 8)}`;
  const inc2Id = `inc_sqli_${uid.slice(0, 8)}`;
  const inc3Id = `inc_mem_${uid.slice(0, 8)}`;
  const inc4Id = `inc_health_${uid.slice(0, 8)}`;

  const scan1Id = `scan_sonar_${uid.slice(0, 8)}`;
  const scan2Id = `scan_trivy_${uid.slice(0, 8)}`;
  const scan3Id = `scan_gitleaks_${uid.slice(0, 8)}`;
  const scan4Id = `scan_zap_${uid.slice(0, 8)}`;

  let skipBatch1And2 = false;
  if (existing.exists()) {
    const existingEvents = await getDocs(
      query(collection(db, 'security_events'), where('ownerUid', '==', uid), limit(1))
    ).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'security_events')
    );
    if (!existingEvents.empty) {
      return false;
    }
    skipBatch1And2 = true;
  }

  if (!skipBatch1And2) {
  // Batch 1: Parent records (settings, applications, remediation_policies)
  const batch1 = writeBatch(db);
  batch1.set(settingsRef, {
    ownerUid: uid,
    automationEnabled: true,
    maxRestartAttempts: 3,
    defaultCooldownSeconds: 120,
    bruteForceThreshold: 10,
    retentionDays: 90,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const appsSeed = [
    {
      id: app1Id,
      name: 'orders-core-api',
      description: 'Spring Boot 3.4 order orchestration service backed by PostgreSQL.',
      environment: 'Production',
      baseUrl: 'https://orders.internal.sentinelforge.io',
      healthEndpoint: '/actuator/health',
      containerName: 'sf-orders-core-api',
      prometheusTarget: 'orders-core-api:8080/actuator/prometheus',
      monitoringEnabled: true,
      healthStatus: 'HEALTHY',
      cpuPercent: 34,
      memoryPercent: 52,
      jvmHeapMb: 486,
      restartCount: 0,
      uptimeSeconds: 1842300,
    },
    {
      id: app2Id,
      name: 'auth-gateway-service',
      description: 'JWT identity provider, refresh-token rotation, and RBAC gateway.',
      environment: 'Production',
      baseUrl: 'https://auth.internal.sentinelforge.io',
      healthEndpoint: '/actuator/health',
      containerName: 'sf-auth-gateway',
      prometheusTarget: 'auth-gateway:8081/actuator/prometheus',
      monitoringEnabled: true,
      healthStatus: 'HEALTHY',
      cpuPercent: 28,
      memoryPercent: 44,
      jvmHeapMb: 392,
      restartCount: 1,
      uptimeSeconds: 924100,
    },
    {
      id: app3Id,
      name: 'billing-ledger-worker',
      description: 'Settlement batch processor and invoice reconciliation API.',
      environment: 'Staging',
      baseUrl: 'https://billing-stg.internal.sentinelforge.io',
      healthEndpoint: '/actuator/health/readiness',
      containerName: 'sf-billing-ledger',
      prometheusTarget: 'billing-ledger:8082/actuator/prometheus',
      monitoringEnabled: true,
      healthStatus: 'DEGRADED',
      cpuPercent: 76,
      memoryPercent: 84,
      jvmHeapMb: 1412,
      restartCount: 1,
      uptimeSeconds: 41200,
    },
    {
      id: app4Id,
      name: 'inventory-sync-svc',
      description: 'Warehouse stock synchronization microservice with actuator probes.',
      environment: 'Testing',
      baseUrl: 'https://inventory-test.internal.sentinelforge.io',
      healthEndpoint: '/actuator/health',
      containerName: 'sf-inventory-sync',
      prometheusTarget: 'inventory-sync:8083/actuator/prometheus',
      monitoringEnabled: true,
      healthStatus: 'HEALTHY',
      cpuPercent: 19,
      memoryPercent: 38,
      jvmHeapMb: 280,
      restartCount: 0,
      uptimeSeconds: 518400,
    },
  ];

  for (const app of appsSeed) {
    batch1.set(doc(db, 'applications', app.id), {
      ownerUid: uid,
      name: app.name,
      description: app.description,
      environment: app.environment,
      baseUrl: app.baseUrl,
      healthEndpoint: app.healthEndpoint,
      containerName: app.containerName,
      prometheusTarget: app.prometheusTarget,
      monitoringEnabled: app.monitoringEnabled,
      healthStatus: app.healthStatus,
      cpuPercent: app.cpuPercent,
      memoryPercent: app.memoryPercent,
      jvmHeapMb: app.jvmHeapMb,
      restartCount: app.restartCount,
      uptimeSeconds: app.uptimeSeconds,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const policiesSeed = [
    {
      id: pol1Id,
      name: 'Auto-Block Brute-Force Source IPs',
      triggerType: 'BRUTE_FORCE',
      actionType: 'BLOCK_IP',
      enabled: true,
      maxAttempts: 3,
      cooldownSeconds: 60,
      blockDurationMinutes: 60,
      description: 'Temporarily ban source IP at Nginx gateway when failed logins exceed threshold.',
    },
    {
      id: pol2Id,
      name: 'Throttle Excessive API Traffic',
      triggerType: 'SUSPICIOUS_API',
      actionType: 'APPLY_RATE_LIMIT',
      enabled: true,
      maxAttempts: 3,
      cooldownSeconds: 90,
      blockDurationMinutes: 30,
      description: 'Apply strict sliding-window rate limits to endpoints experiencing request spikes.',
    },
    {
      id: pol3Id,
      name: 'OWASP CRS Gateway Request Block',
      triggerType: 'WEB_ATTACK',
      actionType: 'GATEWAY_BLOCK',
      enabled: true,
      maxAttempts: 5,
      cooldownSeconds: 30,
      blockDurationMinutes: 120,
      description: 'Block SQLi and XSS payloads matched by ModSecurity OWASP Core Rule Set.',
    },
    {
      id: pol4Id,
      name: 'Health-Based Container Recovery',
      triggerType: 'CONTAINER_UNHEALTHY',
      actionType: 'RESTART_CONTAINER',
      enabled: true,
      maxAttempts: 3,
      cooldownSeconds: 180,
      blockDurationMinutes: 15,
      description: 'Restart unhealthy container via restricted Docker controller with loop protection.',
    },
    {
      id: pol5Id,
      name: 'Policy-Gated Heap Exhaustion Restart',
      triggerType: 'HIGH_MEMORY',
      actionType: 'RESTART_CONTAINER',
      enabled: false,
      maxAttempts: 2,
      cooldownSeconds: 300,
      blockDurationMinutes: 15,
      description: 'Restart container on sustained JVM memory exhaustion only when explicitly enabled.',
    },
  ];

  for (const pol of policiesSeed) {
    batch1.set(doc(db, 'remediation_policies', pol.id), {
      ownerUid: uid,
      name: pol.name,
      triggerType: pol.triggerType,
      actionType: pol.actionType,
      enabled: pol.enabled,
      maxAttempts: pol.maxAttempts,
      cooldownSeconds: pol.cooldownSeconds,
      blockDurationMinutes: pol.blockDurationMinutes,
      description: pol.description,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await batch1.commit().catch((err) =>
    handleFirestoreError(err, OperationType.WRITE, 'workspace_seed_batch_1')
  );

  // Batch 2: Incidents and Scan Runs (referencing Applications)
  const batch2 = writeBatch(db);

  batch2.set(doc(db, 'incidents', inc1Id), {
    ownerUid: uid,
    applicationId: app2Id,
    applicationName: 'auth-gateway-service',
    title: 'Credential brute-force surge on /api/auth/login',
    description: '24 consecutive failed login attempts detected from 185.220.101.42 within 45 seconds.',
    incidentType: 'BRUTE_FORCE',
    severity: 'HIGH',
    status: 'RESOLVED',
    source: 'AuthFilter Rule 1',
    sourceIp: '185.220.101.42',
    remediationAction: 'BLOCK_IP (60m temporary ban)',
    remediationResult: 'Blocked 185.220.101.42 at Nginx security gateway in 320ms.',
    detectedAt: serverTimestamp(),
    resolvedAt: 'Auto-resolved in 0.3s',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch2.set(doc(db, 'incidents', inc2Id), {
    ownerUid: uid,
    applicationId: app1Id,
    applicationName: 'orders-core-api',
    title: 'ModSecurity CRS 942100 SQL injection probe blocked',
    description: 'Matched OWASP CRS rule 942100 on query parameter orderRef against orders-core-api.',
    incidentType: 'WEB_ATTACK',
    severity: 'CRITICAL',
    status: 'MITIGATING',
    source: 'ModSecurity OWASP CRS',
    sourceIp: '91.132.147.88',
    remediationAction: 'GATEWAY_BLOCK',
    remediationResult: 'Malicious payload dropped at reverse proxy; source IP under active watch.',
    detectedAt: serverTimestamp(),
    resolvedAt: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch2.set(doc(db, 'incidents', inc3Id), {
    ownerUid: uid,
    applicationId: app3Id,
    applicationName: 'billing-ledger-worker',
    title: 'Sustained JVM heap utilization above 84% threshold',
    description: 'Prometheus alert HighJvmHeapPressure fired for sf-billing-ledger in Staging.',
    incidentType: 'INFRASTRUCTURE_FAILURE',
    severity: 'HIGH',
    status: 'INVESTIGATING',
    source: 'Alertmanager / Prometheus',
    sourceIp: '',
    remediationAction: 'Manual review required (policy disabled)',
    remediationResult: 'Auto-restart policy is currently disabled for high-memory triggers.',
    detectedAt: serverTimestamp(),
    resolvedAt: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch2.set(doc(db, 'incidents', inc4Id), {
    ownerUid: uid,
    applicationId: app4Id,
    applicationName: 'inventory-sync-svc',
    title: 'Readiness probe timeout recovered via container restart',
    description: 'Actuator health probe failed 3 consecutive checks before restricted Docker controller restarted container.',
    incidentType: 'INFRASTRUCTURE_FAILURE',
    severity: 'MEDIUM',
    status: 'RESOLVED',
    source: 'Docker Health Monitor',
    sourceIp: '',
    remediationAction: 'RESTART_CONTAINER',
    remediationResult: 'Container sf-inventory-sync restarted and passed /actuator/health in 6.4s.',
    detectedAt: serverTimestamp(),
    resolvedAt: 'Auto-resolved in 6.4s',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const scansSeed = [
    {
      id: scan1Id,
      applicationId: app1Id,
      applicationName: 'orders-core-api',
      scanner: 'SonarCloud',
      status: 'PASSED',
      branch: 'main',
      commitSha: 'a4f92c1',
      findingsCount: 1,
      durationSec: 42,
    },
    {
      id: scan2Id,
      applicationId: app3Id,
      applicationName: 'billing-ledger-worker',
      scanner: 'Trivy',
      status: 'BLOCKED',
      branch: 'release/2.4',
      commitSha: '9c18e04',
      findingsCount: 2,
      durationSec: 29,
    },
    {
      id: scan3Id,
      applicationId: app2Id,
      applicationName: 'auth-gateway-service',
      scanner: 'Gitleaks',
      status: 'PASSED',
      branch: 'main',
      commitSha: '7d31b5e',
      findingsCount: 0,
      durationSec: 11,
    },
    {
      id: scan4Id,
      applicationId: app1Id,
      applicationName: 'orders-core-api',
      scanner: 'OWASP ZAP',
      status: 'WARNING',
      branch: 'staging',
      commitSha: 'f820d1a',
      findingsCount: 2,
      durationSec: 88,
    },
  ];

  for (const sr of scansSeed) {
    batch2.set(doc(db, 'scan_runs', sr.id), {
      ownerUid: uid,
      applicationId: sr.applicationId,
      applicationName: sr.applicationName,
      scanner: sr.scanner,
      status: sr.status,
      branch: sr.branch,
      commitSha: sr.commitSha,
      findingsCount: sr.findingsCount,
      durationSec: sr.durationSec,
      createdAt: serverTimestamp(),
    });
  }

  await batch2.commit().catch((err) =>
    handleFirestoreError(err, OperationType.WRITE, 'workspace_seed_batch_2')
  );
  }

  // Batch 3: Security Events, Remediation Executions, IP Blocks, Scan Findings, Audit Logs
  const batch3 = writeBatch(db);

  const eventsSeed = [
    {
      id: makeId('ev'),
      applicationId: app2Id,
      applicationName: 'auth-gateway-service',
      incidentId: inc1Id,
      eventType: 'AUTH_BRUTE_FORCE',
      sourceIp: '185.220.101.42',
      endpoint: '/api/auth/login',
      severity: 'HIGH',
      detectionRule: 'Rule 1: Failed Login Window (>10/60s)',
      blocked: true,
    },
    {
      id: makeId('ev'),
      applicationId: app1Id,
      applicationName: 'orders-core-api',
      incidentId: inc2Id,
      eventType: 'OWASP_CRS_SQLI',
      sourceIp: '91.132.147.88',
      endpoint: '/api/v1/orders?orderRef=1%27%20OR%201=1--',
      severity: 'CRITICAL',
      detectionRule: 'ModSecurity CRS 942100',
      blocked: true,
    },
    {
      id: makeId('ev'),
      applicationId: app1Id,
      applicationName: 'orders-core-api',
      incidentId: '',
      eventType: 'API_RATE_SPIKE',
      sourceIp: '203.0.113.77',
      endpoint: '/api/v1/orders/export',
      severity: 'MEDIUM',
      detectionRule: 'Rule 2: Sensitive Endpoint Burst',
      blocked: true,
    },
    {
      id: makeId('ev'),
      applicationId: app3Id,
      applicationName: 'billing-ledger-worker',
      incidentId: inc3Id,
      eventType: 'PROMETHEUS_ALERT',
      sourceIp: '',
      endpoint: '/actuator/prometheus',
      severity: 'HIGH',
      detectionRule: 'Rule 5: JVM Heap > 80% Sustained',
      blocked: false,
    },
  ];

  for (const { id, ...evData } of eventsSeed) {
    batch3.set(doc(db, 'security_events', id), {
      ownerUid: uid,
      ...evData,
      createdAt: serverTimestamp(),
    });
  }

  const execsSeed = [
    {
      id: makeId('exec'),
      incidentId: inc1Id,
      policyId: pol1Id,
      policyName: 'Auto-Block Brute-Force Source IPs',
      actionType: 'BLOCK_IP',
      status: 'SUCCEEDED',
      target: '185.220.101.42',
      summary: 'Inserted temporary 60-minute deny rule into Nginx gateway blocklist.',
      durationMs: 320,
    },
    {
      id: makeId('exec'),
      incidentId: inc2Id,
      policyId: pol3Id,
      policyName: 'OWASP CRS Gateway Request Block',
      actionType: 'GATEWAY_BLOCK',
      status: 'SUCCEEDED',
      target: '91.132.147.88',
      summary: 'Blocked SQLi signature at ModSecurity edge and flagged source IP.',
      durationMs: 145,
    },
    {
      id: makeId('exec'),
      incidentId: inc4Id,
      policyId: pol4Id,
      policyName: 'Health-Based Container Recovery',
      actionType: 'RESTART_CONTAINER',
      status: 'SUCCEEDED',
      target: 'sf-inventory-sync',
      summary: 'Restricted Docker controller restarted container; readiness verified.',
      durationMs: 6410,
    },
  ];

  for (const { id, ...exData } of execsSeed) {
    batch3.set(doc(db, 'remediation_executions', id), {
      ownerUid: uid,
      ...exData,
      createdAt: serverTimestamp(),
    });
  }

  batch3.set(doc(db, 'ip_blocks', makeId('blk')), {
    ownerUid: uid,
    ipAddress: '185.220.101.42',
    reason: 'Brute-force threshold exceeded on /api/auth/login',
    incidentId: inc1Id,
    active: true,
    expiresAtLabel: 'Expires in 58m',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch3.set(doc(db, 'ip_blocks', makeId('blk')), {
    ownerUid: uid,
    ipAddress: '91.132.147.88',
    reason: 'ModSecurity OWASP CRS 942100 SQL injection payload',
    incidentId: inc2Id,
    active: true,
    expiresAtLabel: 'Expires in 1h 45m',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const findingsSeed = [
    {
      id: makeId('fnd'),
      scanRunId: scan2Id,
      applicationId: app3Id,
      scanner: 'Trivy',
      title: 'CVE-2024-38816: Spring Framework Path Traversal in WebMvc',
      severity: 'CRITICAL',
      category: 'Dependency Vulnerability',
      description: 'Upgrade spring-webmvc to patched 6.1.14+ release before production promotion.',
      component: 'org.springframework:spring-webmvc:6.1.10',
      fixed: false,
    },
    {
      id: makeId('fnd'),
      scanRunId: scan2Id,
      applicationId: app3Id,
      scanner: 'Trivy',
      title: 'OpenSSL base image package out of date in billing-ledger',
      severity: 'HIGH',
      category: 'Container Image',
      description: 'Rebuild container against eclipse-temurin:21-jre-alpine latest digest.',
      component: 'alpine:3.19 / openssl 3.1.4',
      fixed: false,
    },
    {
      id: makeId('fnd'),
      scanRunId: scan4Id,
      applicationId: app1Id,
      scanner: 'OWASP ZAP',
      title: 'Missing Strict-Transport-Security header on staging route',
      severity: 'MEDIUM',
      category: 'Security Misconfiguration',
      description: 'Add HSTS header in Nginx reverse proxy server block.',
      component: 'nginx/conf.d/orders-core.conf',
      fixed: false,
    },
    {
      id: makeId('fnd'),
      scanRunId: scan1Id,
      applicationId: app1Id,
      scanner: 'SonarCloud',
      title: 'Cognitive complexity exceeds threshold in OrderRetryHandler',
      severity: 'LOW',
      category: 'Code Maintainability',
      description: 'Refactor nested retry loop into dedicated backoff strategy method.',
      component: 'OrderRetryHandler.java:84',
      fixed: true,
    },
  ];

  for (const { id, ...fndData } of findingsSeed) {
    batch3.set(doc(db, 'scan_findings', id), {
      ownerUid: uid,
      ...fndData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch3.set(doc(db, 'audit_logs', makeId('aud')), {
    ownerUid: uid,
    actorUid: uid,
    actorLabel: clip(actorLabel, 100),
    action: 'WORKSPACE_INITIALIZED',
    resourceType: 'PLATFORM',
    resourceId: settingsId,
    details: 'Initialized SentinelForge X baseline services, policies, and telemetry targets.',
    createdAt: serverTimestamp(),
  });

  await batch3.commit().catch((err) =>
    handleFirestoreError(err, OperationType.WRITE, 'workspace_seed_batch_3')
  );

  return true;
}

export async function toggleGlobalAutomation(
  settings: PlatformSettings,
  actorUid: string,
  actorLabel: string
): Promise<void> {
  const nextVal = !settings.automationEnabled;
  try {
    await updateDoc(doc(db, 'platform_settings', settings.id), {
      automationEnabled: nextVal,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      ownerUid: settings.ownerUid,
      actorUid,
      actorLabel,
      action: nextVal ? 'AUTOMATION_ENABLED' : 'AUTOMATION_KILL_SWITCH_TRIGGERED',
      resourceType: 'PLATFORM_SETTINGS',
      resourceId: settings.id,
      details: nextVal
        ? 'Re-enabled automated remediation response engine.'
        : 'Activated emergency global automation kill-switch; auto-remediations paused.',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `platform_settings/${settings.id}`);
  }
}

export async function updatePlatformThresholds(
  settings: PlatformSettings,
  updates: Pick<
    PlatformSettings,
    'maxRestartAttempts' | 'defaultCooldownSeconds' | 'bruteForceThreshold' | 'retentionDays'
  >,
  actorUid: string,
  actorLabel: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'platform_settings', settings.id), {
      maxRestartAttempts: Math.min(10, Math.max(1, Number(updates.maxRestartAttempts))),
      defaultCooldownSeconds: Math.min(3600, Math.max(10, Number(updates.defaultCooldownSeconds))),
      bruteForceThreshold: Math.min(100, Math.max(2, Number(updates.bruteForceThreshold))),
      retentionDays: Math.min(365, Math.max(7, Number(updates.retentionDays))),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      ownerUid: settings.ownerUid,
      actorUid,
      actorLabel,
      action: 'SETTINGS_UPDATED',
      resourceType: 'PLATFORM_SETTINGS',
      resourceId: settings.id,
      details: `Updated safety thresholds (maxRestarts=${updates.maxRestartAttempts}, cooldown=${updates.defaultCooldownSeconds}s).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `platform_settings/${settings.id}`);
  }
}

export async function registerApplication(params: {
  ownerUid: string;
  actorUid: string;
  actorLabel: string;
  name: string;
  description: string;
  environment: AppEnvironment;
  baseUrl: string;
  healthEndpoint: string;
  containerName: string;
  prometheusTarget: string;
}): Promise<void> {
  const id = makeId('app');
  try {
    await setDoc(doc(db, 'applications', id), {
      ownerUid: params.ownerUid,
      name: clip(params.name, BLUEPRINT_LIMITS.APP_NAME_MAX),
      description: clip(params.description, BLUEPRINT_LIMITS.APP_DESC_MAX),
      environment: params.environment,
      baseUrl: clip(params.baseUrl, BLUEPRINT_LIMITS.BASE_URL_MAX),
      healthEndpoint: clip(params.healthEndpoint, BLUEPRINT_LIMITS.HEALTH_ENDPOINT_MAX),
      containerName: clip(params.containerName, BLUEPRINT_LIMITS.CONTAINER_NAME_MAX),
      prometheusTarget: clip(params.prometheusTarget, BLUEPRINT_LIMITS.PROM_TARGET_MAX),
      monitoringEnabled: true,
      healthStatus: 'HEALTHY',
      cpuPercent: 18,
      memoryPercent: 34,
      jvmHeapMb: 256,
      restartCount: 0,
      uptimeSeconds: 120,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      ownerUid: params.ownerUid,
      actorUid: params.actorUid,
      actorLabel: params.actorLabel,
      action: 'APPLICATION_REGISTERED',
      resourceType: 'APPLICATION',
      resourceId: id,
      details: `Registered ${params.name} (${params.environment}) with container ${params.containerName}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `applications/${id}`);
  }
}

export async function toggleApplicationMonitoring(
  app: MonitoredApplication,
  actorUid: string,
  actorLabel: string
): Promise<void> {
  const nextVal = !app.monitoringEnabled;
  try {
    await updateDoc(doc(db, 'applications', app.id), {
      monitoringEnabled: nextVal,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      ownerUid: app.ownerUid,
      actorUid,
      actorLabel,
      action: nextVal ? 'MONITORING_ENABLED' : 'MONITORING_PAUSED',
      resourceType: 'APPLICATION',
      resourceId: app.id,
      details: `${nextVal ? 'Enabled' : 'Disabled'} runtime monitoring for ${app.name}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `applications/${app.id}`);
  }
}

export async function restartApplicationContainer(
  app: MonitoredApplication,
  actorUid: string,
  actorLabel: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'applications', app.id), {
      healthStatus: 'HEALTHY',
      cpuPercent: 24,
      memoryPercent: 42,
      jvmHeapMb: 340,
      restartCount: app.restartCount + 1,
      uptimeSeconds: 15,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      ownerUid: app.ownerUid,
      actorUid,
      actorLabel,
      action: 'CONTAINER_RESTARTED',
      resourceType: 'APPLICATION',
      resourceId: app.id,
      details: `Restricted Docker controller restarted ${app.containerName}; health restored.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `applications/${app.id}`);
  }
}

export async function removeApplication(
  app: MonitoredApplication,
  actorUid: string,
  actorLabel: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'applications', app.id));
    await recordAuditLog({
      ownerUid: app.ownerUid,
      actorUid,
      actorLabel,
      action: 'APPLICATION_REMOVED',
      resourceType: 'APPLICATION',
      resourceId: app.id,
      details: `Deregistered application ${app.name} (${app.containerName}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `applications/${app.id}`);
  }
}

export async function toggleRemediationPolicy(
  policy: RemediationPolicy,
  actorUid: string,
  actorLabel: string
): Promise<void> {
  const nextVal = !policy.enabled;
  try {
    await updateDoc(doc(db, 'remediation_policies', policy.id), {
      enabled: nextVal,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      ownerUid: policy.ownerUid,
      actorUid,
      actorLabel,
      action: nextVal ? 'POLICY_ENABLED' : 'POLICY_DISABLED',
      resourceType: 'REMEDIATION_POLICY',
      resourceId: policy.id,
      details: `${nextVal ? 'Enabled' : 'Disabled'} policy "${policy.name}".`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `remediation_policies/${policy.id}`);
  }
}

export async function toggleIpBlock(
  blockId: string,
  ownerUid: string,
  ipAddress: string,
  active: boolean,
  actorUid: string,
  actorLabel: string
): Promise<void> {
  const nextActive = !active;
  try {
    await updateDoc(doc(db, 'ip_blocks', blockId), {
      active: nextActive,
      expiresAtLabel: nextActive ? 'Expires in 60m' : 'Released by operator',
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      ownerUid,
      actorUid,
      actorLabel,
      action: nextActive ? 'IP_REBLOCKED' : 'IP_UNBLOCKED',
      resourceType: 'IP_BLOCK',
      resourceId: blockId,
      details: `${nextActive ? 'Re-activated' : 'Revoked'} gateway IP block for ${ipAddress}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `ip_blocks/${blockId}`);
  }
}

export async function updateIncidentStatus(params: {
  incident: IncidentRecord;
  nextStatus: IncidentStatus;
  remediationAction?: string;
  remediationResult?: string;
  actorUid: string;
  actorLabel: string;
}): Promise<void> {
  const isTerminal =
    params.nextStatus === 'RESOLVED' || params.nextStatus === 'FALSE_POSITIVE';
  try {
    await updateDoc(doc(db, 'incidents', params.incident.id), {
      status: params.nextStatus,
      remediationAction: clip(
        params.remediationAction ?? params.incident.remediationAction,
        120
      ),
      remediationResult: clip(
        params.remediationResult ?? params.incident.remediationResult,
        240
      ),
      resolvedAt: isTerminal ? new Date().toLocaleTimeString() : '',
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      ownerUid: params.incident.ownerUid,
      actorUid: params.actorUid,
      actorLabel: params.actorLabel,
      action: `INCIDENT_${params.nextStatus}`,
      resourceType: 'INCIDENT',
      resourceId: params.incident.id,
      details: `Updated incident "${clip(params.incident.title, 90)}" to ${params.nextStatus}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `incidents/${params.incident.id}`);
  }
}

export async function toggleFindingFixed(
  findingId: string,
  ownerUid: string,
  title: string,
  currentFixed: boolean,
  actorUid: string,
  actorLabel: string
): Promise<void> {
  const nextFixed = !currentFixed;
  try {
    await updateDoc(doc(db, 'scan_findings', findingId), {
      fixed: nextFixed,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      ownerUid,
      actorUid,
      actorLabel,
      action: nextFixed ? 'FINDING_RESOLVED' : 'FINDING_REOPENED',
      resourceType: 'SCAN_FINDING',
      resourceId: findingId,
      details: `Marked finding "${clip(title, 90)}" as ${nextFixed ? 'resolved' : 'unresolved'}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `scan_findings/${findingId}`);
  }
}

export async function updateUserRole(
  userId: string,
  ownerUid: string,
  displayName: string,
  nextRole: UserRole,
  enabled: boolean,
  actorUid: string,
  actorLabel: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', userId), {
      role: nextRole,
      enabled,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      ownerUid,
      actorUid,
      actorLabel,
      action: 'RBAC_ROLE_UPDATED',
      resourceType: 'USER',
      resourceId: userId,
      details: `Assigned role ${nextRole} (enabled=${enabled}) to ${displayName}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
  }
}

export type SimulationScenario =
  | 'BRUTE_FORCE'
  | 'WEB_ATTACK'
  | 'API_FLOOD'
  | 'CONTAINER_FAILURE';

export async function runThreatSimulation(params: {
  scenario: SimulationScenario;
  app: MonitoredApplication;
  settings: PlatformSettings;
  policies: RemediationPolicy[];
  actorUid: string;
  actorLabel: string;
}): Promise<{ summary: string; autoRemediated: boolean }> {
  const { scenario, app, settings, policies, actorUid, actorLabel } = params;
  const ownerUid = app.ownerUid;
  const incId = makeId('inc');
  const evId = makeId('ev');
  const execId = makeId('exec');

  const sourceIpMap: Record<SimulationScenario, string> = {
    BRUTE_FORCE: `198.51.100.${Math.floor(20 + Math.random() * 200)}`,
    WEB_ATTACK: `45.155.205.${Math.floor(10 + Math.random() * 220)}`,
    API_FLOOD: `203.0.113.${Math.floor(15 + Math.random() * 210)}`,
    CONTAINER_FAILURE: '',
  };

  const sourceIp = sourceIpMap[scenario];

  const scenarioConfig: Record<
    SimulationScenario,
    {
      title: string;
      description: string;
      incidentType: IncidentRecord['incidentType'];
      severity: IncidentSeverity;
      source: string;
      eventType: string;
      endpoint: string;
      detectionRule: string;
      triggerType: RemediationPolicy['triggerType'];
      defaultAction: ActionType;
    }
  > = {
    BRUTE_FORCE: {
      title: `Brute-force login burst detected on ${app.name}`,
      description: `${settings.bruteForceThreshold + 7} failed authentication attempts from ${sourceIp} within 30s.`,
      incidentType: 'BRUTE_FORCE',
      severity: 'HIGH',
      source: 'AuthFilter Rule 1',
      eventType: 'AUTH_BRUTE_FORCE',
      endpoint: '/api/auth/login',
      detectionRule: `Rule 1: Failed Logins > ${settings.bruteForceThreshold}/60s`,
      triggerType: 'BRUTE_FORCE',
      defaultAction: 'BLOCK_IP',
    },
    WEB_ATTACK: {
      title: `OWASP CRS XSS/SQLi payload intercepted on ${app.name}`,
      description: `ModSecurity blocked crafted UNION SELECT injection attempt from ${sourceIp}.`,
      incidentType: 'WEB_ATTACK',
      severity: 'CRITICAL',
      source: 'ModSecurity OWASP CRS',
      eventType: 'OWASP_CRS_SQLI',
      endpoint: '/api/v1/search?q=%27%20UNION%20SELECT',
      detectionRule: 'ModSecurity CRS 942100',
      triggerType: 'WEB_ATTACK',
      defaultAction: 'GATEWAY_BLOCK',
    },
    API_FLOOD: {
      title: `Abnormal API request rate spike on ${app.name}`,
      description: `Sustained 420 req/s burst targeting sensitive export route from ${sourceIp}.`,
      incidentType: 'SUSPICIOUS_API',
      severity: 'MEDIUM',
      source: 'RateLimiter Filter',
      eventType: 'API_RATE_SPIKE',
      endpoint: '/api/v1/ledger/export',
      detectionRule: 'Rule 2: Sensitive Endpoint Burst',
      triggerType: 'SUSPICIOUS_API',
      defaultAction: 'APPLY_RATE_LIMIT',
    },
    CONTAINER_FAILURE: {
      title: `Actuator readiness failure on ${app.containerName}`,
      description: `Container ${app.containerName} reported 503 Service Unavailable and CPU spike to 94%.`,
      incidentType: 'INFRASTRUCTURE_FAILURE',
      severity: 'CRITICAL',
      source: 'Docker Health Monitor',
      eventType: 'HEALTH_PROBE_FAILED',
      endpoint: app.healthEndpoint,
      detectionRule: 'Rule 5: Container Unhealthy / Health Probe',
      triggerType: 'CONTAINER_UNHEALTHY',
      defaultAction: 'RESTART_CONTAINER',
    },
  };

  const cfg = scenarioConfig[scenario];
  const matchedPolicy =
    policies.find((p) => p.triggerType === cfg.triggerType) || policies[0];

  const canAutoExecute =
    settings.automationEnabled && matchedPolicy && matchedPolicy.enabled;

  const isCrashLoop =
    scenario === 'CONTAINER_FAILURE' &&
    app.restartCount >= Math.min(settings.maxRestartAttempts, matchedPolicy?.maxAttempts || 3);

  let finalStatus: IncidentStatus = 'NEW';
  let remediationAction = 'Pending operator review';
  let remediationResult = 'Global automation switch or policy is disabled.';
  let execStatus: 'SUCCEEDED' | 'ESCALATED' | 'SKIPPED_KILL_SWITCH' =
    'SKIPPED_KILL_SWITCH';
  let durationMs = 0;

  if (canAutoExecute) {
    if (isCrashLoop) {
      finalStatus = 'INVESTIGATING';
      remediationAction = 'ESCALATE_INCIDENT (Crash-Loop Guard)';
      remediationResult = `Halted restart loop after ${app.restartCount} attempts; escalated to on-call engineer.`;
      execStatus = 'ESCALATED';
      durationMs = 180;
    } else {
      finalStatus = 'RESOLVED';
      remediationAction = matchedPolicy.actionType;
      execStatus = 'SUCCEEDED';
      durationMs =
        scenario === 'CONTAINER_FAILURE'
          ? 4200
          : Math.floor(140 + Math.random() * 240);
      remediationResult =
        scenario === 'CONTAINER_FAILURE'
          ? `Restarted ${app.containerName} via restricted Docker controller; health verified.`
          : `Executed ${matchedPolicy.actionType} on ${sourceIp} at Nginx security gateway.`;
    }
  }

  // Step 1: Create Incident
  await setDoc(doc(db, 'incidents', incId), {
    ownerUid,
    applicationId: app.id,
    applicationName: app.name,
    title: clip(cfg.title, BLUEPRINT_LIMITS.INCIDENT_TITLE_MAX),
    description: clip(cfg.description, BLUEPRINT_LIMITS.INCIDENT_DESC_MAX),
    incidentType: cfg.incidentType,
    severity: cfg.severity,
    status: finalStatus,
    source: cfg.source,
    sourceIp,
    remediationAction,
    remediationResult,
    detectedAt: serverTimestamp(),
    resolvedAt: finalStatus === 'RESOLVED' ? `Auto-resolved (${durationMs}ms)` : '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `incidents/${incId}`));

  // Step 2: Create SecurityEvent + RemediationExecution (+ IpBlock / App health update)
  const batch = writeBatch(db);

  batch.set(doc(db, 'security_events', evId), {
    ownerUid,
    applicationId: app.id,
    applicationName: app.name,
    incidentId: incId,
    eventType: cfg.eventType,
    sourceIp,
    endpoint: cfg.endpoint,
    severity: cfg.severity,
    detectionRule: cfg.detectionRule,
    blocked: Boolean(canAutoExecute && scenario !== 'CONTAINER_FAILURE'),
    createdAt: serverTimestamp(),
  });

  if (matchedPolicy) {
    batch.set(doc(db, 'remediation_executions', execId), {
      ownerUid,
      incidentId: incId,
      policyId: matchedPolicy.id,
      policyName: matchedPolicy.name,
      actionType: isCrashLoop ? 'ESCALATE_INCIDENT' : matchedPolicy.actionType,
      status: execStatus,
      target: sourceIp || app.containerName,
      summary: clip(remediationResult, 240),
      durationMs,
      createdAt: serverTimestamp(),
    });
  }

  if (canAutoExecute && sourceIp && (scenario === 'BRUTE_FORCE' || scenario === 'WEB_ATTACK')) {
    const blkId = makeId('blk');
    batch.set(doc(db, 'ip_blocks', blkId), {
      ownerUid,
      ipAddress: sourceIp,
      reason: clip(cfg.title, 200),
      incidentId: incId,
      active: true,
      expiresAtLabel: `Expires in ${matchedPolicy?.blockDurationMinutes || 60}m`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (scenario === 'CONTAINER_FAILURE') {
    batch.update(doc(db, 'applications', app.id), {
      healthStatus: isCrashLoop ? 'DEGRADED' : canAutoExecute ? 'HEALTHY' : 'UNHEALTHY',
      cpuPercent: canAutoExecute && !isCrashLoop ? 26 : 94,
      memoryPercent: canAutoExecute && !isCrashLoop ? 44 : 91,
      jvmHeapMb: canAutoExecute && !isCrashLoop ? 360 : 1790,
      restartCount: canAutoExecute && !isCrashLoop ? app.restartCount + 1 : app.restartCount,
      uptimeSeconds: canAutoExecute && !isCrashLoop ? 10 : app.uptimeSeconds,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit().catch((err) =>
    handleFirestoreError(err, OperationType.WRITE, 'simulation_effects')
  );

  await recordAuditLog({
    ownerUid,
    actorUid,
    actorLabel,
    action: `SIMULATION_${scenario}`,
    resourceType: 'INCIDENT',
    resourceId: incId,
    details: `${cfg.title} -> ${execStatus}`,
  });

  return {
    summary: remediationResult,
    autoRemediated: execStatus === 'SUCCEEDED',
  };
}

export async function runSecurityScanSimulation(params: {
  scanner: ScannerType;
  app: MonitoredApplication;
  branch: string;
  actorUid: string;
  actorLabel: string;
}): Promise<{ scanRunId: string; status: 'PASSED' | 'BLOCKED' | 'WARNING' }> {
  const { scanner, app, branch, actorUid, actorLabel } = params;
  const ownerUid = app.ownerUid;
  const scanRunId = makeId('scan');
  const commitSha = Math.random().toString(16).slice(2, 9);

  const findingTemplates: Record<
    ScannerType,
    {
      status: 'PASSED' | 'BLOCKED' | 'WARNING';
      findings: Array<{
        title: string;
        severity: IncidentSeverity;
        category: string;
        description: string;
        component: string;
      }>;
    }
  > = {
    SonarCloud: {
      status: 'WARNING',
      findings: [
        {
          title: 'Unclosed InputStream in export helper',
          severity: 'MEDIUM',
          category: 'Reliability Issue',
          description: 'Wrap FileInputStream in try-with-resources to avoid descriptor leaks.',
          component: `${app.name}/ExportService.java:112`,
        },
      ],
    },
    Gitleaks: {
      status: 'PASSED',
      findings: [],
    },
    Trivy: {
      status: 'BLOCKED',
      findings: [
        {
          title: 'CVE-2025-22235: Critical Netty HTTP/2 frame vulnerability',
          severity: 'CRITICAL',
          category: 'Dependency Vulnerability',
          description: 'Upgrade io.netty:netty-codec-http2 to 4.1.118.Final; release gate blocked.',
          component: 'io.netty:netty-codec-http2:4.1.109.Final',
        },
      ],
    },
    'OWASP ZAP': {
      status: 'WARNING',
      findings: [
        {
          title: 'Cookie missing SameSite=Strict attribute on staging path',
          severity: 'MEDIUM',
          category: 'DAST Finding',
          description: 'Enforce SameSite and HttpOnly flags in Spring Security cookie serializer.',
          component: `${app.baseUrl}/api/auth/session`,
        },
      ],
    },
  };

  const tpl = findingTemplates[scanner];

  await setDoc(doc(db, 'scan_runs', scanRunId), {
    ownerUid,
    applicationId: app.id,
    applicationName: app.name,
    scanner,
    status: tpl.status,
    branch: clip(branch || 'main', 80),
    commitSha,
    findingsCount: tpl.findings.length,
    durationSec: Math.floor(14 + Math.random() * 45),
    createdAt: serverTimestamp(),
  }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `scan_runs/${scanRunId}`));

  if (tpl.findings.length > 0) {
    const batch = writeBatch(db);
    for (const f of tpl.findings) {
      const fId = makeId('fnd');
      batch.set(doc(db, 'scan_findings', fId), {
        ownerUid,
        scanRunId,
        applicationId: app.id,
        scanner,
        title: clip(f.title, 140),
        severity: f.severity,
        category: clip(f.category, 64),
        description: clip(f.description, 400),
        component: clip(f.component, 140),
        fixed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit().catch((err) =>
      handleFirestoreError(err, OperationType.WRITE, 'scan_findings')
    );
  }

  await recordAuditLog({
    ownerUid,
    actorUid,
    actorLabel,
    action: 'SECURITY_SCAN_EXECUTED',
    resourceType: 'SCAN_RUN',
    resourceId: scanRunId,
    details: `Executed ${scanner} scan on ${app.name} (${branch}@${commitSha}) -> ${tpl.status}.`,
  });

  return { scanRunId, status: tpl.status };
}
