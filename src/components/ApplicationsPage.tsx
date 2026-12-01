import React, { useState } from 'react';
import { Plus, Trash2, Power } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { PlatformDataState } from '../hooks/usePlatformData';
import {
  registerApplication,
  removeApplication,
  toggleApplicationMonitoring,
} from '../services/platformService';
import { AppEnvironment } from '../types/sentinelforge';

export function ApplicationsPage({ data }: { data: PlatformDataState }) {
  const { firebaseUser, profile, isSuperAdmin, canOperateDevOps } = useAuth();
  const { applications } = data;

  const [envFilter, setEnvFilter] = useState<'ALL' | AppEnvironment>('ALL');
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [environment, setEnvironment] = useState<AppEnvironment>('Production');
  const [baseUrl, setBaseUrl] = useState('https://service.internal.sentinelforge.io');
  const [healthEndpoint, setHealthEndpoint] = useState('/actuator/health');
  const [containerName, setContainerName] = useState('');
  const [prometheusTarget, setPrometheusTarget] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !name.trim() || !containerName.trim()) return;
    setSubmitting(true);
    try {
      await registerApplication({
        ownerUid: firebaseUser.uid,
        actorUid: firebaseUser.uid,
        actorLabel: profile.displayName,
        name,
        description: description || 'Spring Boot microservice monitored by SentinelForge X.',
        environment,
        baseUrl,
        healthEndpoint,
        containerName,
        prometheusTarget: prometheusTarget || `${name.trim()}:8080/actuator/prometheus`,
      });
      setName('');
      setDescription('');
      setContainerName('');
      setPrometheusTarget('');
      setShowForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = applications.filter((a) =>
    envFilter === 'ALL' ? true : a.environment === envFilter
  );

  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Monitored Applications
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Register Spring Boot services, bind Docker containers, and manage Prometheus scrape targets.
          </p>
        </div>

        {(isSuperAdmin || canOperateDevOps) && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{showForm ? 'Close Form' : 'Register Application'}</span>
          </button>
        )}
      </div>

      {showForm && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
        >
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Register Protected Spring Boot Service
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Application Name
              </label>
              <input
                required
                minLength={2}
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="payments-checkout-api"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Environment
              </label>
              <select
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as AppEnvironment)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="Production">Production</option>
                <option value="Staging">Staging</option>
                <option value="Testing">Testing</option>
                <option value="Development">Development</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Docker Container Name
              </label>
              <input
                required
                minLength={2}
                maxLength={80}
                value={containerName}
                onChange={(e) => setContainerName(e.target.value)}
                placeholder="sf-payments-checkout"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Base URL
              </label>
              <input
                required
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Health Check Endpoint
              </label>
              <input
                required
                value={healthEndpoint}
                onChange={(e) => setHealthEndpoint(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Prometheus Target
              </label>
              <input
                value={prometheusTarget}
                onChange={(e) => setPrometheusTarget(e.target.value)}
                placeholder="payments-api:8080/actuator/prometheus"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Description
            </label>
            <input
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Handles card tokenization and settlement callbacks."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Save Application'}
            </button>
          </div>
        </form>
      )}

      {/* Environment Filter */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit">
        {(['ALL', 'Production', 'Staging', 'Testing', 'Development'] as const).map((env) => (
          <button
            key={env}
            type="button"
            onClick={() => setEnvFilter(env)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              envFilter === env
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {env === 'ALL' ? 'All Environments' : env}
          </button>
        ))}
      </div>

      {/* Applications List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
        {filtered.map((app) => (
          <div
            key={app.id}
            className="p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
          >
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {app.name}
                </h3>
                <span className="text-slate-400">·</span>
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {app.environment}
                </span>
                <span className="text-slate-400">·</span>
                <span
                  className={`text-xs font-semibold ${
                    app.healthStatus === 'HEALTHY'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {app.healthStatus}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {app.description}
              </p>
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-500 dark:text-slate-400 pt-1">
                <span>Container: {app.containerName}</span>
                <span>·</span>
                <span>Probe: {app.healthEndpoint}</span>
                <span>·</span>
                <span>Target: {app.prometheusTarget}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={!canOperateDevOps || !firebaseUser || !profile}
                onClick={() =>
                  firebaseUser &&
                  profile &&
                  void toggleApplicationMonitoring(app, firebaseUser.uid, profile.displayName)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Power className="w-3.5 h-3.5" />
                <span>{app.monitoringEnabled ? 'Monitoring On' : 'Monitoring Paused'}</span>
              </button>

              {isSuperAdmin && firebaseUser && profile && (
                <button
                  type="button"
                  onClick={() =>
                    void removeApplication(app, firebaseUser.uid, profile.displayName)
                  }
                  aria-label={`Remove ${app.name}`}
                  className="p-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:border-red-300 dark:hover:border-red-800 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No applications registered for this environment.
          </div>
        )}
      </div>
    </div>
  );
}
