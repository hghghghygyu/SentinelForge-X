import { MonitoredApplication } from '../types/sentinelforge';

export function CpuMemoryChart({ apps }: { apps: MonitoredApplication[] }) {
  const displayApps = apps.slice(0, 6);

  if (displayApps.length === 0) {
    return (
      <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
        No monitored applications available for telemetry plotting.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {displayApps.map((app) => (
        <div key={app.id} className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[200px]">
              {app.name}
            </span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              CPU {app.cpuPercent}% · Mem {app.memoryPercent}% · Heap {app.jvmHeapMb} MB
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  app.cpuPercent >= 80
                    ? 'bg-red-600'
                    : app.cpuPercent >= 65
                      ? 'bg-amber-500'
                      : 'bg-blue-600'
                }`}
                style={{ width: `${Math.min(100, Math.max(2, app.cpuPercent))}%` }}
              />
            </div>
            <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  app.memoryPercent >= 80
                    ? 'bg-red-600'
                    : app.memoryPercent >= 65
                      ? 'bg-amber-500'
                      : 'bg-emerald-600'
                }`}
                style={{ width: `${Math.min(100, Math.max(2, app.memoryPercent))}%` }}
              />
            </div>
          </div>
        </div>
      ))}
      <div className="pt-2 flex items-center gap-6 text-xs text-slate-500 dark:text-slate-400">
        <span>Left bar: CPU utilization</span>
        <span aria-hidden="true">·</span>
        <span>Right bar: Memory utilization</span>
      </div>
    </div>
  );
}

export function TrafficLatencySparkline({
  blockedCount,
  openIncidents,
}: {
  blockedCount: number;
  openIncidents: number;
}) {
  const basePoints = [18, 22, 19, 25, 31, 27, 44, 38, 29, 24, 21, 20 + openIncidents * 4];
  const width = 460;
  const height = 132;
  const padX = 12;
  const padY = 14;
  const maxVal = Math.max(60, ...basePoints);

  const coords = basePoints.map((val, idx) => {
    const x = padX + (idx / (basePoints.length - 1)) * (width - padX * 2);
    const y = height - padY - (val / maxVal) * (height - padY * 2);
    return { x, y, val };
  });

  const linePath = coords
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height - padY} L ${coords[0].x.toFixed(1)} ${height - padY} Z`;

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <div>
          <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
            {18 + openIncidents * 4} ms
          </span>
          <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
            P95 proxy latency
          </span>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {blockedCount} requests blocked
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-32 overflow-visible"
        role="img"
        aria-label="Proxy latency and anomaly trend"
      >
        <defs>
          <linearGradient id="sfLatencyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((ratio) => {
          const y = padY + ratio * (height - padY * 2);
          return (
            <line
              key={ratio}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="currentColor"
              className="text-slate-200 dark:text-slate-800"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          );
        })}
        <path d={areaPath} fill="url(#sfLatencyGrad)" />
        <path
          d={linePath}
          fill="none"
          stroke="#2563eb"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {coords.map((p, idx) => (
          <circle
            key={idx}
            cx={p.x}
            cy={p.y}
            r={idx === coords.length - 1 ? 3.5 : 2}
            fill="#2563eb"
          />
        ))}
      </svg>

      <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
        <span>-60m</span>
        <span>-45m</span>
        <span>-30m</span>
        <span>-15m</span>
        <span>Now</span>
      </div>
    </div>
  );
}
