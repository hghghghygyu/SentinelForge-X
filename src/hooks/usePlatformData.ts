import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, toMillis } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { seedWorkspaceIfNeeded } from '../services/platformService';
import { pushTelemetrySnapshot } from '../services/prometheusClient';
import {
  AuditLogRecord,
  IncidentRecord,
  IpBlockRecord,
  MonitoredApplication,
  PlatformSettings,
  RemediationExecution,
  RemediationPolicy,
  ScanFindingRecord,
  ScanRunRecord,
  SecurityEventRecord,
  UserAccount,
} from '../types/sentinelforge';

export interface PlatformDataState {
  loading: boolean;
  seeding: boolean;
  settings: PlatformSettings | null;
  applications: MonitoredApplication[];
  incidents: IncidentRecord[];
  securityEvents: SecurityEventRecord[];
  policies: RemediationPolicy[];
  executions: RemediationExecution[];
  ipBlocks: IpBlockRecord[];
  scanRuns: ScanRunRecord[];
  scanFindings: ScanFindingRecord[];
  auditLogs: AuditLogRecord[];
  users: UserAccount[];
}

export function usePlatformData(): PlatformDataState {
  const { firebaseUser, profile, isSuperAdmin } = useAuth();
  const [seeding, setSeeding] = useState(false);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [applications, setApplications] = useState<MonitoredApplication[]>([]);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEventRecord[]>([]);
  const [policies, setPolicies] = useState<RemediationPolicy[]>([]);
  const [executions, setExecutions] = useState<RemediationExecution[]>([]);
  const [ipBlocks, setIpBlocks] = useState<IpBlockRecord[]>([]);
  const [scanRuns, setScanRuns] = useState<ScanRunRecord[]>([]);
  const [scanFindings, setScanFindings] = useState<ScanFindingRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [readyCount, setReadyCount] = useState(0);

  useEffect(() => {
    if (!firebaseUser || !profile) {
      setReadyCount(0);
      return;
    }

    let cancelled = false;
    setSeeding(true);

    seedWorkspaceIfNeeded(firebaseUser.uid, profile.displayName)
      .catch((err) => {
        console.error('Seed error:', err);
      })
      .finally(() => {
        if (!cancelled) setSeeding(false);
      });

    const uid = firebaseUser.uid;
    const ownerFilter = where('ownerUid', '==', uid);

    const markReady = (() => {
      const seen = new Set<string>();
      return (key: string) => {
        if (!seen.has(key)) {
          seen.add(key);
          setReadyCount(seen.size);
        }
      };
    })();

    const sortByCreatedDesc = <T extends { createdAt?: unknown }>(rows: T[]) =>
      [...rows].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));

    const unsubs = [
      onSnapshot(
        query(collection(db, 'platform_settings'), ownerFilter),
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PlatformSettings, 'id'>),
          }));
          setSettings(items[0] || null);
          markReady('settings');
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'platform_settings')
      ),
      onSnapshot(
        query(collection(db, 'applications'), ownerFilter),
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MonitoredApplication, 'id'>),
          }));
          setApplications(sortByCreatedDesc(items));
          markReady('applications');
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'applications')
      ),
      onSnapshot(
        query(collection(db, 'incidents'), ownerFilter),
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<IncidentRecord, 'id'>),
          }));
          setIncidents(sortByCreatedDesc(items));
          markReady('incidents');
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'incidents')
      ),
      onSnapshot(
        query(collection(db, 'security_events'), ownerFilter),
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<SecurityEventRecord, 'id'>),
          }));
          setSecurityEvents(sortByCreatedDesc(items));
          markReady('security_events');
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'security_events')
      ),
      onSnapshot(
        query(collection(db, 'remediation_policies'), ownerFilter),
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<RemediationPolicy, 'id'>),
          }));
          setPolicies(items);
          markReady('remediation_policies');
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'remediation_policies')
      ),
      onSnapshot(
        query(collection(db, 'remediation_executions'), ownerFilter),
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<RemediationExecution, 'id'>),
          }));
          setExecutions(sortByCreatedDesc(items));
          markReady('remediation_executions');
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'remediation_executions')
      ),
      onSnapshot(
        query(collection(db, 'ip_blocks'), ownerFilter),
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<IpBlockRecord, 'id'>),
          }));
          setIpBlocks(sortByCreatedDesc(items));
          markReady('ip_blocks');
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'ip_blocks')
      ),
      onSnapshot(
        query(collection(db, 'scan_runs'), ownerFilter),
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ScanRunRecord, 'id'>),
          }));
          setScanRuns(sortByCreatedDesc(items));
          markReady('scan_runs');
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'scan_runs')
      ),
      onSnapshot(
        query(collection(db, 'scan_findings'), ownerFilter),
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ScanFindingRecord, 'id'>),
          }));
          setScanFindings(sortByCreatedDesc(items));
          markReady('scan_findings');
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'scan_findings')
      ),
      onSnapshot(
        query(collection(db, 'audit_logs'), ownerFilter),
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AuditLogRecord, 'id'>),
          }));
          setAuditLogs(sortByCreatedDesc(items));
          markReady('audit_logs');
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'audit_logs')
      ),
      onSnapshot(
        isSuperAdmin
          ? collection(db, 'users')
          : query(collection(db, 'users'), where('uid', '==', uid)),
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<UserAccount, 'id'>),
          }));
          setUsers(items);
          markReady('users');
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      ),
    ];

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, profile, isSuperAdmin]);

  useEffect(() => {
    if (!firebaseUser || !profile || readyCount < 11) return;

    const sendSnapshot = () => {
      void pushTelemetrySnapshot({
        applications,
        incidents,
        securityEvents,
        ipBlocks,
        executions,
        scanFindings,
      });
    };

    const debounceTimer = setTimeout(sendSnapshot, 350);
    const heartbeatTimer = setInterval(sendSnapshot, 10000);

    return () => {
      clearTimeout(debounceTimer);
      clearInterval(heartbeatTimer);
    };
  }, [
    firebaseUser,
    profile,
    readyCount,
    applications,
    incidents,
    securityEvents,
    ipBlocks,
    executions,
    scanFindings,
  ]);

  return {
    loading: Boolean(firebaseUser && readyCount < 11),
    seeding,
    settings,
    applications,
    incidents,
    securityEvents,
    policies,
    executions,
    ipBlocks,
    scanRuns,
    scanFindings,
    auditLogs,
    users,
  };
}
