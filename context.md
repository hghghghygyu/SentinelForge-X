# SentinelForge X — Project Context, Architecture & Presentation Guide

This document explains **what SentinelForge X does**, **which tools and technologies power each layer**, **how every module works**, and **how to present and demonstrate the platform step by step**.

---

## 1. How to Introduce the Project (30-Second Pitch)

> **SentinelForge X** is an Intelligent Cybersecurity & Self-Healing DevSecOps Platform built to monitor containerized services, detect runtime threats (brute-force logins, SQLi/XSS, API floods, and container failures), trigger automated self-healing responses with safety guardrails, and enforce security gates across the CI/CD lifecycle—backed by real-time Firebase persistence, Dockerized Prometheus/Grafana observability, and automated GitHub Actions pipelines.

### Core Problems It Solves
1. **Fragmented security & ops visibility**: Unifies application inventory, runtime threat detection, vulnerability/CI-CD findings, infrastructure telemetry, and incident response in one console.
2. **Slow manual incident reaction**: Automates containment (IP blocking, rate limiting, circuit breaking, container restarts) with a **crash-loop protection guard** and a **global automation kill switch**.
3. **Unverified deployments**: Enforces automated TypeScript checks, Firestore rules linting, secret scanning (Gitleaks), dependency/container CVE scanning (Trivy), and DAST baseline scanning (OWASP ZAP) before code or images ship.

---

## 2. High-Level System Architecture

```text
[ Developer Push / PR to GitHub ]
        │
        ├──▶ CI & Security Gates (.github/workflows/ci-security.yml)
        │       ├─ TypeScript (`tsc --noEmit`) + ESLint Firestore Rules Audit
        │       ├─ Vite Production Build
        │       ├─ Gitleaks Secret Scan (.gitleaks.toml)
        │       └─ Trivy FS Vulnerability Scan (CRITICAL gate + HIGH report)
        │
        └──▶ Docker Build & Push (.github/workflows/docker-build.yml)
                ├─ Multi-stage build (node:22-alpine ──▶ nginx:1.27-alpine + apk upgrade)
                ├─ Trivy Container Image Scan (CRITICAL gate)
                └─ Push verified image to GitHub Container Registry (ghcr.io)

[ Local / Runtime Stack (docker-compose.yml) ]
        ├── sentinelforge-web (:3000) ──▶ Nginx serving React 19 SPA + Security Headers
        │        │
        │        └──▶ Firebase Auth (Google Workspace Sign-In + RBAC)
        │        └──▶ Cloud Firestore (11 real-time collections + strict security rules)
        │
        ├── prometheus (:9090) ───────▶ Scrapes targets & evaluates alerts.yml every 15s
        ├── alertmanager (:9093) ─────▶ Groups/routes alerts to webhook receiver
        └── grafana (:3001) ──────────▶ Pre-provisioned Prometheus dashboards (admin/admin)
```

---

## 3. Step-by-Step Breakdown of Tools Used in Each Layer

### Part A — Frontend Web Console (`/src`)
| Tool / Library | Role in SentinelForge X | Why It Is Used |
| :--- | :--- | :--- |
| **React 19** | Component-based SPA UI (`src/App.tsx`, `src/components/*`) | Reactive real-time dashboards driven by Firestore live listeners. |
| **TypeScript** | Strict static typing (`src/types/sentinelforge.ts`) | Prevents schema mismatches across events, policies, incidents, and telemetry. |
| **Vite** | Development server & production bundler (`vite.config.ts`) | Fast HMR builds and optimized static assets served by Nginx in production. |
| **Tailwind CSS v4** | Utility-first styling (`src/index.css`) | Supports light/dark mode (`dark:` variant), responsive grids, and crisp typography (`Plus Jakarta Sans`, `DM Sans`, `JetBrains Mono`). |
| **Lucide React & Motion** | Crisp iconography and subtle transitions | Clear operational indicators without clutter. |

**How it works**: On login, `usePlatformData.ts` subscribes to 11 owner-scoped Firestore collections via `onSnapshot`. Any threat simulation, remediation policy toggle, or incident status update immediately persists to Firestore and updates every view in real time.

---

### Part B — Identity, RBAC & Persistent Database (`Firebase`)
| Tool / Library | Role in SentinelForge X | Why It Is Used |
| :--- | :--- | :--- |
| **Firebase Authentication** | Google Sign-In (`src/contexts/AuthContext.tsx`) | Real OAuth account selection (`prompt: 'select_account'`), no hardcoded credentials. |
| **Cloud Firestore** | Persistent multi-collection database (`firebase-blueprint.json`) | Stores users, applications, threat events, incidents, IP blocks, policies, vulnerabilities, CI/CD scans, remediations, audit logs, and platform settings. |
| **Firestore Security Rules** | Server-side authorization & schema enforcement (`firestore.rules`) | Validates required fields (`hasAll`/`hasOnly`), server timestamps, owner isolation, and strict RBAC (`SUPER_ADMIN`, `SECURITY_ADMIN`, `DEVOPS_ENGINEER`, `VIEWER`). |
| **`@firebase/eslint-plugin-security-rules`** | Automated rules auditing (`eslint.config.mjs`) | Catches permissive wildcards or invalid rule patterns during CI and local verification. |

**Key security detail to highlight**:
- User PII (`email`) is isolated in `/users/{uid}/private/info` while public role metadata lives in `/users/{uid}`.
- Non-admin accounts default to read-only `VIEWER` mode; bootstrapped `SUPER_ADMIN` emails are automatically promoted and authorized in both `AuthContext.tsx` and `firestore.rules`.

---

### Part C — Containerization & Web Serving (`Dockerfile`, `nginx.conf`)
| Tool / Library | Role in SentinelForge X | Why It Is Used |
| :--- | :--- | :--- |
| **Docker (Multi-Stage Build)** | `node:22-alpine` builder ➔ `nginx:1.27-alpine` runtime | Keeps the final runtime image tiny (no Node/build tools in production). |
| **Alpine Package Patching** | `RUN apk update && apk upgrade --no-cache` in `Dockerfile` | Patches base image CVEs (such as OpenSSL and Brotli vulnerabilities) at build time. |
| **Nginx (`nginx.conf`)** | Serves SPA routes (`try_files`) + HTTP headers | Enforces `X-Content-Type-Options: nosniff`, `Referrer-Policy`, static asset caching, and `Cross-Origin-Opener-Policy: same-origin-allow-popups` so Google Sign-In popups work cleanly. |

---

### Part D — Observability & Self-Healing Telemetry (`docker-compose.yml`, `/monitoring`)
| Tool / Library | Port | Role in SentinelForge X | Why It Is Used |
| :--- | :--- | :--- | :--- |
| **Docker Compose** | Orchestration | Runs Web Console, Metrics Exporter, Nginx Exporter, Prometheus, Alertmanager, and Grafana | Single-command local stack (`docker compose up --build`). |
| **Metrics Exporter (`metrics-bridge.mjs`)** | `9101` | Receives live workspace snapshots (`/metrics-api/ingest`) and exposes `sentinelforge_*` metrics (`/metrics`) | Mirrors live threats, open incidents, blocked IPs, remediations, and app CPU/memory/heap straight into Prometheus every 5s. |
| **Nginx Exporter (`v1.4.2`)** | `9113` | Scrapes Nginx internal `stub_status` (`:8081/stub_status`) | Tracks real live HTTP requests/sec and active connections on the web console. |
| **Prometheus (`v2.55.1`)** | `9090` | Scrapes `metrics-exporter`, `nginx-exporter`, and self-metrics every 5s; evaluates `alerts.yml` | Stores 15-day TSDB metrics, serves live PromQL queries back to the **Infrastructure** page via `/prometheus-api/`, and triggers alerts. |
| **Alertmanager (`v0.27.0`)** | `9093` | Groups alerts (`group_by: ['alertname']`) & dispatches webhooks (`monitoring/alertmanager/alertmanager.yml`) | Prevents alert storms and forwards firing/resolved alerts to the webhook receiver. |
| **Grafana (`11.3.0`)** | `3001` | Auto-provisioned Prometheus datasource (`prometheus-ds`) and home dashboard (`sentinelforge-x-live`) | Opens directly (`admin` / `admin`) to live graphs of app CPU/memory/heap, Nginx traffic, threats, incidents, and scrape health. |

---

### Part E — CI/CD & DevSecOps Pipelines (`/.github/workflows`, `.gitleaks.toml`)
| Workflow / Tool | Trigger | What It Does |
| :--- | :--- | :--- |
| **`ci-security.yml`** | Push (`main`, `develop`) & PR (`main`) | Runs 4 automated checks: **Quality & Build** (`tsc`, `eslint firestore.rules`, `vite build`), **Gitleaks** secret scan (with `.gitleaks.toml` allowlisting public client config), **Trivy FS** (`CRITICAL` blocking gate + `HIGH` dependency visibility report), and optional **SonarQube Cloud** (`SONAR_ENABLED=true`). |
| **`docker-build.yml`** | Push (`main`) & manual dispatch | Builds the Docker image with Buildx, scans the image with **Trivy** (`CRITICAL` gate), and pushes tagged images (`latest` + commit SHA) to **GitHub Container Registry (`ghcr.io`)**. |
| **`owasp-zap-staging.yml`** | Manual (`workflow_dispatch`) | Runs an **OWASP ZAP Baseline** DAST scan against a provided staging URL. |

---

## 4. What Each Console Screen Does (10 Modules)

1. **Dashboard (`OverviewPage.tsx`)**: Executive posture KPIs, active threats, open incidents, telemetry charts (`TelemetryCharts.tsx`), and one-click Quick Threat Simulation.
2. **Security Ops (`SecurityOpsPage.tsx`)**: Runtime threat feed, active IP blocklist management, and **4 interactive threat/failure simulators** (`Simulate Brute-Force`, `Simulate SQLi / XSS`, `Simulate API Rate Spike`, `Simulate Container Failure`).
3. **Infrastructure (`InfrastructurePage.tsx`)**: Service/container health, CPU/memory/error-rate telemetry charts, PromQL Explorer, and one-click downloads for `prometheus.yml`, `alerts.yml`, `alertmanager.yml`, and `grafana-dashboard.json`.
4. **Applications (`ApplicationsPage.tsx`)**: Register and manage monitored services (ports, health endpoints, Docker service names, environment tags, risk tiers).
5. **Vulnerabilities (`VulnerabilitiesCicdPage.tsx`)**: Track SAST/SCA/DAST CVEs with severity filters and resolution workflows.
6. **Incidents (`IncidentsRemediationsPage.tsx`)**: Full incident lifecycle (`OPEN` ➔ `INVESTIGATING` ➔ `MITIGATED` ➔ `RESOLVED`), ownership assignment, and root-cause notes.
7. **Auto-Response (`IncidentsRemediationsPage.tsx`)**: Configure self-healing policies (`AUTO_BLOCK_IP`, `RATE_LIMIT`, `RESTART_CONTAINER`, `CIRCUIT_BREAKER`), inspect remediation executions, and toggle the **Global Automation Kill Switch**.
8. **CI/CD Gates (`VulnerabilitiesCicdPage.tsx`)**: Trigger and inspect simulated pipeline security scans alongside real GitHub Actions pipeline configurations.
9. **Audit Logs (`AuditSettingsPage.tsx`)**: Immutable trail of user sign-ins, policy edits, simulations, IP blocks, and role changes.
10. **System Settings (`AuditSettingsPage.tsx`)**: Manage user RBAC roles, alert/CPU/memory/5xx thresholds, and workspace reset/seeding controls.

---

## 5. Step-by-Step Presentation & Live Demo Script

Follow this sequence when presenting SentinelForge X:

1. **Start the Stack Locally**
   ```bash
   docker compose up --build
   ```
   - Show the 4 running services: Web Console (`http://localhost:3000` or `http://localtest.me:3000`), Prometheus (`http://localhost:9090`), Alertmanager (`http://localhost:9093`), and Grafana (`http://localhost:3001`).

2. **Authenticate & Show RBAC Security**
   - Sign in with Google Workspace (`SignInView.tsx`).
   - Point out the active account email + role badge (`SUPER_ADMIN` vs read-only `VIEWER` protection) enforced both in UI and in `firestore.rules`.

3. **Walk Through the Dashboard & Application Inventory**
   - Open **Dashboard** to explain overall posture metrics and real-time charts.
   - Open **Applications** to show monitored Spring Boot / microservice targets and how new services are registered.

4. **Trigger a Live Attack & Self-Healing Demo**
   - Go to **Security Ops** and click **Simulate Brute-Force** or **Simulate SQLi / XSS**.
   - Show that in real time:
     1. A threat event is logged.
     2. An **Incident** is opened.
     3. The **Auto-Response** engine blocks the offending IP and records an automated remediation execution.
     4. Every step is recorded in **Audit Logs**.
   - Next, click **Simulate Container Failure** multiple times to demonstrate the **crash-loop protection guard** (prevents infinite container restarts) and show the **Global Automation Kill Switch** in **Auto-Response**.

5. **Show Real Observability Integration**
   - Open **Infrastructure** to run queries in the PromQL Explorer and show the downloadable `prometheus.yml`, `alerts.yml`, `alertmanager.yml`, and `grafana-dashboard.json`.
   - Switch to **Prometheus (`:9090`)** to show active scrape targets/alert rules, then **Grafana (`:3001`)** (`admin` / `admin`) to show the provisioned Prometheus datasource.

6. **Close with DevSecOps CI/CD Automation**
   - Open **Vulnerabilities** and **CI/CD Gates** in the console, then show the **Actions** tab on GitHub:
     - `CI & Security Gates` passing TypeScript, Firestore rules linting, Vite build, Gitleaks secret scanning, and Trivy vulnerability checks.
     - `Docker Build, Trivy Image Scan & Push` building a patched Alpine Nginx image, verifying zero `CRITICAL` CVEs, and publishing to `ghcr.io`.
     - `OWASP ZAP Baseline DAST Scan` ready for staging URL audits.

---

## 6. Key Engineering Highlights (For Technical Q&A)

- **Zero Secrets in Frontend or Repo**: Private secrets never ship in `VITE_*` variables; public Firebase client config is explicitly allowlisted in `.gitleaks.toml` and skipped from secret false-positives in Trivy FS while preserving real secret detection across all source files.
- **Deterministic Multi-Batch Seeding**: Initial workspace data seeds in 3 topological Firestore batches (`platform_settings` & `applications` ➔ `policies` & `incidents` ➔ `events`, `executions`, `findings`) with partial-seed recovery and explicit field validation.
- **Defense-in-Depth**: Combines compile-time TypeScript checks, CI secret/dependency/container gates, hardened Alpine runtime images, Nginx security headers, and strict Firestore server-side authorization rules.
