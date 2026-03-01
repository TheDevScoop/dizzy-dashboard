import { useApi } from "../../hooks/useApi.ts";
import { formatBytes, formatUptime } from "../../lib/format.ts";

interface SystemStats {
  hostname: string;
  uptime: string;
  uptimeSeconds: number;
  cpu: { model: string; cores: number; load: number[] };
  memory: { total: number; used: number; free: number; percent: number };
  disk: { total: string; used: string; available: string; percent: string };
}

interface GaugeProps {
  value: number;      // 0–100
  label: string;
  sublabel: string;
  color: string;      // CSS color
  size?: number;
}

function Gauge({ value, label, sublabel, color, size = 96 }: GaugeProps) {
  const radius = 36;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * radius;
  // We only draw 270° of the circle (leaving a gap at the bottom)
  const arcLength = circumference * 0.75;
  const filled = (value / 100) * arcLength;
  // Start at 135° (bottom-left gap start)
  const startAngle = 135;
  const startRad = (startAngle * Math.PI) / 180;
  // SVG: rotation offset so arc starts at correct position
  const strokeDashoffset = arcLength - filled;

  // Determine color by value if not overridden
  function valueColor(v: number, base: string): string {
    if (v < 60) return base;
    if (v < 80) return "var(--color-yellow)";
    if (v < 90) return "var(--color-orange)";
    return "var(--color-red)";
  }

  const strokeColor = valueColor(value, color);

  return (
    <div className="flex flex-col items-center gap-1">
      <div style={{ width: size, height: size }} className="relative">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          style={{ transform: "rotate(0deg)" }}
        >
          {/* Track arc */}
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="var(--color-bg-dark)"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeDashoffset={0}
            style={{ transform: `rotate(${startAngle}deg)`, transformOrigin: `${cx}px ${cy}px` }}
          />
          {/* Filled arc */}
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeDashoffset={strokeDashoffset}
            style={{
              transform: `rotate(${startAngle}deg)`,
              transformOrigin: `${cx}px ${cy}px`,
              transition: "stroke-dashoffset 0.6s ease, stroke 0.3s ease",
            }}
          />
          {/* Value text */}
          <text
            x={cx}
            y={cy + 5}
            textAnchor="middle"
            fontSize="14"
            fontWeight="bold"
            fontFamily="inherit"
            fill={strokeColor}
            style={{ transition: "fill 0.3s" }}
          >
            {value}%
          </text>
        </svg>
      </div>
      <div className="text-center">
        <p className="text-xs font-medium text-fg">{label}</p>
        <p className="text-[10px] text-fg-dark truncate max-w-[100px]">{sublabel}</p>
      </div>
    </div>
  );
}

export function HealthGauges() {
  const { data: stats } = useApi<SystemStats>("/system/stats", 5000);

  if (!stats) {
    return (
      <div className="grid grid-cols-4 gap-4">
        {["CPU", "Memory", "Disk", "Uptime"].map((label) => (
          <div key={label} className="bg-bg rounded-lg border border-border p-4 flex flex-col items-center gap-2">
            <div className="w-24 h-24 rounded-full border-8 border-bg-dark animate-pulse" />
            <p className="text-xs text-fg-dim">{label}</p>
          </div>
        ))}
      </div>
    );
  }

  const diskPct = parseInt(stats.disk.percent, 10) || 0;
  const load1 = stats.cpu.load[0] ?? 0;
  // Normalize CPU load: load per core (load > cores = 100%)
  const cpuPct = Math.min(Math.round((load1 / stats.cpu.cores) * 100), 100);

  return (
    <div className="grid grid-cols-4 gap-4">
      <div className="bg-bg rounded-lg border border-border p-4">
        <Gauge
          value={cpuPct}
          label="CPU"
          sublabel={`${stats.cpu.cores} cores · ${load1.toFixed(2)} load`}
          color="var(--color-blue)"
        />
      </div>
      <div className="bg-bg rounded-lg border border-border p-4">
        <Gauge
          value={stats.memory.percent}
          label="Memory"
          sublabel={`${formatBytes(stats.memory.used)} / ${formatBytes(stats.memory.total)}`}
          color="var(--color-magenta)"
        />
      </div>
      <div className="bg-bg rounded-lg border border-border p-4">
        <Gauge
          value={diskPct}
          label="Disk"
          sublabel={`${stats.disk.used} / ${stats.disk.total}`}
          color="var(--color-orange)"
        />
      </div>
      <div className="bg-bg rounded-lg border border-border p-4 flex flex-col items-center justify-center gap-1">
        <p className="text-2xl font-bold text-green">{formatUptime(stats.uptimeSeconds)}</p>
        <p className="text-xs text-fg">Uptime</p>
        <p className="text-[10px] text-fg-dark">{stats.hostname}</p>
      </div>
    </div>
  );
}
