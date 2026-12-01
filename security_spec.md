# SentinelForge X Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity & Email Verification**: All database reads and writes require `request.auth != null` and `request.auth.token.email_verified == true`.
2. **Self-Assigned Role Prevention**: Users registering their own `/users/{userId}` document cannot assign themselves `SUPER_ADMIN`, `SECURITY_ADMIN`, or `DEVOPS_ENGINEER` unless they are the verified bootstrapped Super Admin (`wlalaw289@gmail.com`). Regular first-time users can only create their profile with `role == 'VIEWER'`.
3. **PII Isolation**: Operator email addresses reside solely in `/users/{userId}/private/info` and are readable/writable only by the owning user or the bootstrapped Super Admin.
4. **Workspace Ownership & Query Enforcement**: Every operational document carries `ownerUid` matching `request.auth.uid` on creation and immutable across updates. All `list` rules explicitly validate `resource.data.ownerUid == request.auth.uid` (or bootstrapped Super Admin) without performing `get()`/`exists()` lookups.
5. **Relational Integrity**: Incidents, security events, and scan runs must reference an existing `/applications/{applicationId}` owned by the same `ownerUid`. Scan findings must reference an existing `/scan_runs/{scanRunId}`. Remediation executions must reference existing `/incidents/{incidentId}` and `/remediation_policies/{policyId}`.
6. **Temporal Integrity & Immutability**: `createdAt` must equal `request.time` on creation and remain unchanged on updates. `updatedAt` must equal `request.time` on updates. Audit logs, security events, remediation executions, and scan runs are append-only (no client `update` or `delete` except by bootstrapped Super Admin if cleanup is needed; standard users cannot tamper with audit history).
7. **Strict Key & Size Bounds**: Every `create` checks `hasAll` and `hasOnly`, every `update` checks `affectedKeys().hasOnly(...)`, and every string enforces explicit `.size()` bounds.

## 2. "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read**: `get(/applications/app_1)` with `auth == null`.
2. **Unverified Email Write**: `create(/applications/app_2, ...)` with `auth.token.email_verified == false`.
3. **Self-Assigned Admin Escalation**: Non-admin creates `/users/attacker` with `{ role: "SUPER_ADMIN" }`.
4. **Role Escalation Update**: Non-admin updates `/users/attacker` changing `role` from `"VIEWER"` to `"SECURITY_ADMIN"`.
5. **PII Cross-Tenant Read**: User B attempts `get(/users/userA/private/info)`.
6. **Shadow Field Injection**: Create `/applications/app_1` with an extra undeclared field `{ isVerifiedAdmin: true }`.
7. **ID Poisoning**: Create `/incidents/<1500-char-invalid-id>` with characters outside `^[a-zA-Z0-9_-]+$`.
8. **Cross-Tenant Query Scraping**: User B runs `list(/incidents)` without filtering by `ownerUid == userB`.
9. **Orphaned Incident Creation**: Create `/incidents/inc_bad` referencing a non-existent `applicationId: "missing_app"`.
10. **Immutable Audit Log Tampering**: Non-admin attempts `update` or `delete` on `/audit_logs/log_1`.
11. **Backdated Timestamp Spoofing**: Create `/security_events/ev_1` with client-supplied `createdAt` instead of `request.time`.
12. **OwnerUid Reassignment**: Update `/remediation_policies/pol_1` attempting to modify `ownerUid` to another UID.
