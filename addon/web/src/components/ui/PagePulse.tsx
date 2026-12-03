import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export type PulseMetric = {
  id: string;
  label: string;
  value: string | number;
  /** ok | warn | bad | muted */
  tone?: "ok" | "warn" | "bad" | "muted";
  onClick?: () => void;
};

/**
 * 列表页上半区：默认折叠的经营/实时脉冲。
 * 折叠 = 缩略指示；展开 = 统计、分析、快捷操作。
 */
export function PagePulse({
  storageKey,
  metrics,
  children,
  actions,
  defaultCollapsed = true,
}: {
  storageKey: string;
  metrics: PulseMetric[];
  children?: ReactNode;
  actions?: ReactNode;
  defaultCollapsed?: boolean;
}) {
  const key = `pulse:${storageKey}`;
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const v = localStorage.getItem(key);
      if (v === "0") return false;
      if (v === "1") return true;
    } catch {
      /* ignore */
    }
    return defaultCollapsed;
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [key, collapsed]);

  return (
    <section className={`page-pulse${collapsed ? " is-collapsed" : ""}`}>
      <button
        type="button"
        className="page-pulse-bar"
        onClick={() => setCollapsed((c) => !c)}
        aria-expanded={!collapsed}
      >
        <div className="page-pulse-metrics">
          {metrics.map((m) => (
            <span
              key={m.id}
              className={`pulse-chip tone-${m.tone || "muted"}`}
              onClick={(e) => {
                if (!m.onClick) return;
                e.stopPropagation();
                m.onClick();
              }}
              onKeyDown={(e) => {
                if (!m.onClick) return;
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  m.onClick();
                }
              }}
              role={m.onClick ? "button" : undefined}
              tabIndex={m.onClick ? 0 : undefined}
            >
              <span className="pulse-val">{m.value}</span>
              <span className="pulse-lab">{m.label}</span>
            </span>
          ))}
        </div>
        <ChevronDown size={16} className="page-pulse-chevron" aria-hidden />
      </button>
      {!collapsed && (children || actions) ? (
        <div className="page-pulse-body">
          {children}
          {actions ? <div className="page-pulse-actions">{actions}</div> : null}
        </div>
      ) : null}
    </section>
  );
}
