import { RefreshCw, Search } from "lucide-react";
import type { ReactNode } from "react";

export function Toolbar({
  q,
  onQ,
  placeholder = "搜索",
  onRefresh,
  refreshing,
  children,
}: {
  q: string;
  onQ: (v: string) => void;
  placeholder?: string;
  onRefresh?: () => void;
  refreshing?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="toolbar">
      <div className="search-wrap">
        <Search size={14} className="search-ico" aria-hidden />
        <input
          className="input search-input"
          type="search"
          value={q}
          placeholder={placeholder}
          onChange={(e) => onQ(e.target.value)}
          aria-label={placeholder}
        />
      </div>
      {children}
      {onRefresh ? (
        <button
          type="button"
          className="btn icon ghost"
          disabled={refreshing}
          onClick={onRefresh}
          aria-label="刷新"
          title="刷新"
        >
          <RefreshCw size={16} className={refreshing ? "spin" : undefined} />
        </button>
      ) : null}
    </div>
  );
}

export function Segmented({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string; icon?: ReactNode }[];
}) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          title={o.label}
          className={`seg-btn${value === o.value ? " active" : ""}${o.icon ? " seg-ico" : ""}`}
          onClick={() => onChange(o.value)}
        >
          {o.icon ? <span className="seg-ico-wrap">{o.icon}</span> : null}
          <span className="seg-label">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
