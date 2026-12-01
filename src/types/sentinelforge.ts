export type UserRole = 'SUPER_ADMIN' | 'SECURITY_ADMIN' | 'DEVOPS_ENGINEER' | 'VIEWER';

export type AppEnvironment = 'Development' | 'Testing' | 'Staging' | 'Production';
export type HealthStatus = 'HEALTHY' | 'DEGRADED' | 'UNHEALTHY' | 'RECOVERING';

export type IncidentSeverity = 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type IncidentStatus = 'NEW' | 'INVESTIGATING' | 'MITIGATING' | 'RESOLVED' | 'FALSE_POSITIVE';
export type IncidentType =
  | 'BRUTE_FORCE'
  | 'SUSPICIOUS_API'
  | 'WEB_ATTACK'
  | 'AUTH_ANOMALY'
  | 'INFRASTRUCTURE_FAILURE'
  | 'VULNERABILITY_GATE';

export type TriggerType =
  | 'BRUTE_FORCE'
  | 'SUSPICIOUS_API'
  | 'WEB_ATTACK'
  | 'CONTAINER_UNHEALTHY'
  | 'HIGH_MEMORY'
  | 'CRASH_LOOP';

export type ActionType =
  | 'BLOCK_IP'
  | 'APPLY_RATE_LIMIT'
  | 'GATEWAY_BLOCK'
  | 'REVOKE_SESSION'
  | 'RESTART_CONTAINER'
  | 'ESCALATE_INCIDENT';

export type ExecutionStatus = 'SUCCEEDED' | 'FAILED' | 'ESCALATED' | 'SKIPPED_KILL_SWITCH';
export type ScannerType = 'SonarCloud' | 'Gitleaks' | 'Trivy' | 'OWASP ZAP';
export type ScanStatus = 'PASSED' | 'BLOCKED' | 'WARNING' | 'RUNNING';

export type NavSection =
  | 'overview'
  | 'security'
  | 'infrastructure'
  | 'applications'
  | 'vulnerabilities'
  | 'incidents'
  | 'remediations'
  | 'cicd'
  | 'audit'
  | 'settings';

export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DISPLAY_NAME_MAX: 100,
  APP_NAME_MAX: 80,
  APP_DESC_MAX: 300,
  BASE_URL_MAX: 200,
  HEALTH_ENDPOINT_MAX: 120,
  CONTAINER_NAME_MAX: 80,
  PROM_TARGET_MAX: 120,
  INCIDENT_TITLE_MAX: 140,
  INCIDENT_DESC_MAX: 500,
  POLICY_DESC_MAX: 240,
  AUDIT_DETAILS_MAX: 300,
} as const;

export interface UserAccount {
  id: string;
  uid: string;
  displayName: string;
  role: UserRole;
  enabled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlatformSettings {
  id: string;
  ownerUid: string;
  automationEnabled: boolean;
  maxRestartAttempts: number;
  defaultCooldownSeconds: number;
  bruteForceThreshold: number;
  retentionDays: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MonitoredApplication {
  id: string;
  ownerUid: string;
  name: string;
  description: string;
  environment: AppEnvironment;
  baseUrl: string;
  healthEndpoint: string;
  containerName: string;
  prometheusTarget: string;
  monitoringEnabled: boolean;
  healthStatus: HealthStatus;
  cpuPercent: number;
  memoryPercent: number;
  jvmHeapMb: number;
  restartCount: number;
  uptimeSeconds: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IncidentRecord {
  id: string;
  ownerUid: string;
  applicationId: string;
  applicationName: string;
  title: string;
  description: string;
  incidentType: IncidentType;
  severity: IncidentSeverity;
  status: IncidentStatus;
  source: string;
  sourceIp: string;
  remediationAction: string;
  remediationResult: string;
  detectedAt?: unknown;
  resolvedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SecurityEventRecord {
  id: string;
  ownerUid: string;
  applicationId: string;
  applicationName: string;
  incidentId: string;
  eventType: string;
  sourceIp: string;
  endpoint: string;
  severity: IncidentSeverity;
  detectionRule: string;
  blocked: boolean;
  createdAt?: unknown;
}

export interface RemediationPolicy {
  id: string;
  ownerUid: string;
  name: string;
  triggerType: TriggerType;
  actionType: ActionType;
  enabled: boolean;
  maxAttempts: number;
  cooldownSeconds: number;
  blockDurationMinutes: number;
  description: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RemediationExecution {
  id: string;
  ownerUid: string;
  incidentId: string;
  policyId: string;
  policyName: string;
  actionType: ActionType;
  status: ExecutionStatus;
  target: string;
  summary: string;
  durationMs: number;
  createdAt?: unknown;
}

export interface IpBlockRecord {
  id: string;
  ownerUid: string;
  ipAddress: string;
  reason: string;
  incidentId: string;
  active: boolean;
  expiresAtLabel: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ScanRunRecord {
  id: string;
  ownerUid: string;
  applicationId: string;
  applicationName: string;
  scanner: ScannerType;
  status: ScanStatus;
  branch: string;
  commitSha: string;
  findingsCount: number;
  durationSec: number;
  createdAt?: unknown;
}

export interface ScanFindingRecord {
  id: string;
  ownerUid: string;
  scanRunId: string;
  applicationId: string;
  scanner: ScannerType;
  title: string;
  severity: IncidentSeverity;
  category: string;
  description: string;
  component: string;
  fixed: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLogRecord {
  id: string;
  ownerUid: string;
  actorUid: string;
  actorLabel: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details: string;
  createdAt?: unknown;
}
