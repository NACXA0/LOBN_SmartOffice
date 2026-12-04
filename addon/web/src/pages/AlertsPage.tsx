import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { type ColumnDef } from "@tanstack/react-table";
import { AlertTriangle, Check, RefreshCw } from "lucide-react";
import { api, type AlertRow } from "@/api/client";
import { DataTable } from "@/components/ui/DataTable";
import { PagePulse } from "@/components/ui/PagePulse";
import { Segmented } from "@/components/ui/Toolbar";
import { useToast } from "@/components/ui/Toast";

const KIND_LABEL: Record<string, string> = {
  stranger: "陌生人",
  dwell: "滞留",
  leftover: "遗留物",
  rfid: "RFID",
  door: "门禁",
  ops: "运维",
  visitor_expiry: "访客到期",
};

function fmtTime(ts?: number | null) {
  if (!ts) return "—";
  return new Date(ts * 1000).toLocaleString("zh-CN", { hour12: false });
}

export function AlertsPage() {
  const toast = useToast();
  const [items, setItems] = useState<AlertRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [scope, setScope] = useState<"open" | "all" | "acked">("open");
  const [kind, setKind] = useState("all");
  const [selected, setSelected] = useState<AlertRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const acked = scope === "open" ? false : scope === "acked" ? true : null;
      const r = await api.listAlerts(acked, { kind: kind === "all" ? undefined : kind, limit: 200 });
      setItems(r.items || []);
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    } finally {
      setLoading(false);
    }
  }, [scope, kind, toast]);

  useEffect(() => {
    load();
    const t = window.setInterval(load, 20000);
    return () => window.clearInterval(t);
  }, [load]);

  const openN = items.filter((a) => !a.acked).length;
  const warnN = items.filter((a) => !a.acked && (a.severity === "warn" || a.severity === "critical")).length;

  const columns = useMemo<ColumnDef<AlertRow, unknown>[]>(
    () => [
      {
        id: "title",
        accessorKey: "title",
        header: "告警",
        size: 220,
        cell: ({ row }) => (
          <span className="strong">
            <AlertTriangle size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
            {row.original.title || row.original.kind}
          </span>
        ),
      },
      {
        id: "kind",
        accessorKey: "kind",
        header: "类型",
        size: 100,
        cell: ({ row }) => KIND_LABEL[row.original.kind] || row.original.kind,
      },
      {
        id: "severity",
        accessorKey: "severity",
        header: "级别",
        size: 80,
        cell: ({ row }) => {
          const s = row.original.severity;
          const cls = s === "critical" || s === "warn" ? "dec drop" : s === "info" ? "muted" : "dec grant";
          return <span className={cls}>{s}</span>;
        },
      },
      {
        id: "space_id",
        accessorKey: "space_id",
        header: "空间",
        size: 120,
        cell: ({ row }) =>
          row.original.space_id ? (
            <Link className="linkish" to={`/spaces/${row.original.space_id}`} onClick={(e) => e.stopPropagation()}>
              {row.original.space_id}
            </Link>
          ) : (
            <span className="muted">—</span>
          ),
      },
      {
        id: "created_at",
        accessorKey: "created_at",
        header: "时间",
        size: 160,
        cell: ({ row }) => <span className="muted">{fmtTime(row.original.created_at)}</span>,
      },
      {
        id: "acked",
        accessorKey: "acked",
        header: "状态",
        size: 80,
        cell: ({ row }) => (
          <span className={row.original.acked ? "muted" : "dec drop"}>{row.original.acked ? "已确认" : "待处理"}</span>
        ),
      },
    ],
    [],
  );

  async function ackOne(id: number) {
    try {
      await api.ackAlert(id);
      toast.push("已确认");
      if (selected?.id === id) setSelected(null);
      load();
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>告警</h1>
        <button type="button" className="btn icon ghost" onClick={load} title="刷新" aria-label="刷新">
          <RefreshCw size={16} />
        </button>
      </div>

      <PagePulse
        storageKey="alerts"
        metrics={[
          {
            id: "open",
            label: "待处理",
            value: scope === "open" ? items.length : openN,
            tone: (scope === "open" ? items.length : openN) > 0 ? "warn" : "muted",
            onClick: () => setScope("open"),
          },
          {
            id: "warn",
            label: "警告级",
            value: warnN,
            tone: warnN > 0 ? "warn" : "muted",
          },
          {
            id: "all",
            label: "本页条数",
            value: items.length,
          },
        ]}
      />

      <DataTable
        data={items}
        columns={columns}
        storageKey="alerts-page-v1"
        searchPlaceholder="标题 / 类型 / 空间"
        getRowId={(r) => String(r.id)}
        onRowClick={setSelected}
        loading={loading}
        onRefresh={load}
        refreshing={loading}
        empty={
          <>
            <AlertTriangle size={28} strokeWidth={1.5} />
            <span>暂无告警</span>
            <span className="muted">陌生人、滞留、RFID、访客到期等会出现在此</span>
          </>
        }
        toolbarLeft={
          <>
            <Segmented
              value={scope}
              onChange={(v) => setScope(v as "open" | "all" | "acked")}
              options={[
                { value: "open", label: "待处理" },
                { value: "acked", label: "已确认" },
                { value: "all", label: "全部" },
              ]}
            />
            <Segmented
              value={kind}
              onChange={setKind}
              options={[
                { value: "all", label: "全部类型" },
                { value: "stranger", label: "陌生人" },
                { value: "visitor_expiry", label: "访客" },
                { value: "rfid", label: "RFID" },
                { value: "dwell", label: "滞留" },
                { value: "ops", label: "运维" },
              ]}
            />
          </>
        }
        rowActions={(row) =>
          !row.acked ? (
            <button
              type="button"
              className="btn icon ghost"
              title="确认"
              aria-label="确认"
              onClick={() => void ackOne(row.id)}
            >
              <Check size={15} />
            </button>
          ) : null
        }
      />

      {selected ? (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="page-head" style={{ marginBottom: 8 }}>
            <h2 style={{ fontSize: "1.05rem", margin: 0 }}>{selected.title}</h2>
            {!selected.acked ? (
              <button type="button" className="btn primary" onClick={() => void ackOne(selected.id)}>
                <Check size={15} /> 确认
              </button>
            ) : null}
          </div>
          <dl className="drawer-kv">
            <dt>类型</dt>
            <dd>{KIND_LABEL[selected.kind] || selected.kind}</dd>
            <dt>级别</dt>
            <dd>{selected.severity}</dd>
            <dt>空间</dt>
            <dd>
              {selected.space_id ? (
                <Link className="linkish" to={`/spaces/${selected.space_id}`}>
                  {selected.space_id}
                </Link>
              ) : (
                "—"
              )}
            </dd>
            <dt>时间</dt>
            <dd>{fmtTime(selected.created_at)}</dd>
          </dl>
          <pre className="code-block">{JSON.stringify(selected.detail || {}, null, 2)}</pre>
        </div>
      ) : null}
    </div>
  );
}
