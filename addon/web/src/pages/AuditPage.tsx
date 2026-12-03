import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { type ColumnDef } from "@tanstack/react-table";
import { Check, Sparkles } from "lucide-react";
import { api, type ActivityRow, type Dashboard, type MatchAuditRow } from "@/api/client";
import { DataTable } from "@/components/ui/DataTable";
import { Drawer, DrawerSection } from "@/components/ui/Drawer";
import { PagePulse } from "@/components/ui/PagePulse";
import { Segmented } from "@/components/ui/Toolbar";
import { useToast } from "@/components/ui/Toast";
import { debounce } from "@/lib/debounce";

function fmtTime(ts: number) {
  return new Date(ts * 1000).toLocaleString("zh-CN", { hour12: false });
}

const KIND_LABEL: Record<string, string> = {
  access: "通行",
  alert: "告警",
  asset: "资产",
};

const ACTION_LABEL: Record<string, string> = {
  face_match: "刷脸",
  schedule: "预约",
  staff_manual: "手动",
  create: "登记",
  update: "更新",
  delete: "删除",
  publish_allowlist: "发布白名单",
  stranger: "陌生人",
  motion: "移动",
  intrusion: "入侵",
};

const RESULT_LABEL: Record<string, string> = {
  grant: "放行",
  drop: "拒绝",
  deny: "拒绝",
  open: "未确认",
  acked: "已确认",
  active: "在用",
  idle: "闲置",
  lost: "遗失",
  retired: "退役",
  ok: "完成",
};

export function AuditPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "all";
  const resultFilter = params.get("result") || "all";

  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [items, setItems] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<ActivityRow | null>(null);
  const [matchHint, setMatchHint] = useState<MatchAuditRow | null>(null);
  const [aiOk, setAiOk] = useState(false);
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [alertCount, setAlertCount] = useState(0);
  const [pulseCounts, setPulseCounts] = useState({ total: 0, grant: 0, anomaly: 0 });

  useEffect(() => {
    const run = debounce((v: string) => setQDebounced(v), 200);
    run(q);
    return () => run.cancel();
  }, [q]);

  const loadPulse = useCallback(async () => {
    try {
      const [d, a, act] = await Promise.all([
        api.stats(),
        api.listAlerts(false),
        api.activity({ limit: 200 }),
      ]);
      setDash(d);
      setAlertCount((a.items || []).length);
      const list = act.items || [];
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const todayTs = todayStart.getTime() / 1000;
      const today = list.filter((r) => r.created_at >= todayTs);
      setPulseCounts({
        total: today.length || list.length,
        grant: today.filter((r) => r.kind === "access" && r.result === "grant").length,
        anomaly: today.filter(
          (r) =>
            (r.kind === "access" && (r.result === "drop" || r.result === "deny")) ||
            (r.kind === "alert" && r.result === "open") ||
            (r.kind === "asset" && r.result === "lost"),
        ).length,
      });
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    loadPulse();
    const t = window.setInterval(loadPulse, 30000);
    return () => window.clearInterval(t);
  }, [loadPulse]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      api.aiStatus().then((s) => setAiOk(!!s.configured)).catch(() => undefined);
      const kind = tab === "all" ? undefined : tab;
      const a = await api.activity({ kind, limit: 200 });
      let list = a.items || [];
      if (resultFilter === "grant") {
        list = list.filter((r) => r.result === "grant");
      } else if (resultFilter === "anomaly") {
        list = list.filter(
          (r) =>
            r.result === "drop" ||
            r.result === "deny" ||
            r.result === "open" ||
            r.result === "lost",
        );
      } else if (resultFilter === "open") {
        list = list.filter((r) => r.kind === "alert" && r.result === "open");
      }
      if (qDebounced.trim()) {
        const needle = qDebounced.trim().toLowerCase();
        list = list.filter(
          (r) =>
            (r.actor || "").toLowerCase().includes(needle) ||
            (r.actor_id || "").toLowerCase().includes(needle) ||
            (r.object || "").toLowerCase().includes(needle) ||
            (r.object_ref || "").toLowerCase().includes(needle) ||
            (r.action || "").toLowerCase().includes(needle) ||
            (r.space_id || "").toLowerCase().includes(needle),
        );
      }
      setItems(list);
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    } finally {
      setLoading(false);
    }
  }, [tab, resultFilter, qDebounced, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const setTab = (v: string) => {
    const next = new URLSearchParams(params);
    if (!v || v === "all") next.delete("tab");
    else next.set("tab", v);
    setParams(next, { replace: true });
  };

  const setResultFilter = (v: string) => {
    const next = new URLSearchParams(params);
    if (!v || v === "all") next.delete("result");
    else next.set("result", v);
    setParams(next, { replace: true });
  };

  const openRow = async (row: ActivityRow) => {
    setSelected(row);
    setMatchHint(null);
    if (row.kind === "access" && row.action === "face_match" && row.actor_id) {
      try {
        const m = await api.matchAudit(row.actor_id, "", 5);
        const near = (m.items || []).find((x) => Math.abs(x.created_at - row.created_at) < 120);
        setMatchHint(near || m.items?.[0] || null);
      } catch {
        /* ignore */
      }
    }
  };

  const columns = useMemo<ColumnDef<ActivityRow, unknown>[]>(
    () => [
      {
        id: "created_at",
        accessorKey: "created_at",
        header: "时间",
        size: 168,
        enableSorting: true,
        enableHiding: false,
        meta: { align: "left", pin: "left", tier: "core" },
        cell: ({ row }) => <span className="muted">{fmtTime(row.original.created_at)}</span>,
      },
      {
        id: "actor",
        header: "主体",
        size: 140,
        enableSorting: true,
        meta: { align: "left", tier: "core" },
        accessorFn: (r) => r.actor || r.actor_id || "",
        cell: ({ row }) => (
          <span className="strong">{row.original.actor || row.original.actor_id || "—"}</span>
        ),
      },
      {
        id: "action",
        header: "动作",
        size: 100,
        enableSorting: true,
        meta: { align: "left", tier: "core" },
        accessorFn: (r) => ACTION_LABEL[r.action] || r.action,
        cell: ({ row }) => ACTION_LABEL[row.original.action] || row.original.action,
      },
      {
        id: "object",
        header: "对象",
        size: 140,
        enableSorting: true,
        meta: { align: "left", tier: "core" },
        accessorFn: (r) => r.object || r.object_ref || "",
        cell: ({ row }) => <span className="mono">{row.original.object || row.original.object_ref || "—"}</span>,
      },
      {
        id: "result",
        accessorKey: "result",
        header: "结果",
        size: 88,
        enableSorting: true,
        meta: { align: "center", tier: "core" },
        cell: ({ row }) => {
          const r = row.original.result;
          const label = RESULT_LABEL[r] || r;
          const tone =
            r === "grant" || r === "acked" || r === "ok"
              ? "grant"
              : r === "drop" || r === "deny" || r === "lost" || r === "open"
                ? "drop"
                : "";
          return <span className={`dec ${tone}`}>{label}</span>;
        },
      },
      {
        id: "space",
        header: "空间",
        size: 110,
        enableSorting: true,
        meta: { align: "left", tier: "aux" },
        accessorFn: (r) => r.space_id || "",
        cell: ({ getValue }) => <span className="mono muted">{String(getValue() || "—")}</span>,
      },
      {
        id: "kind",
        header: "来源",
        size: 80,
        enableSorting: true,
        meta: { align: "left", tier: "aux" },
        accessorFn: (r) => KIND_LABEL[r.kind] || r.kind,
        cell: ({ row }) => KIND_LABEL[row.original.kind] || row.original.kind,
      },
      {
        id: "command_id",
        accessorKey: "command_id",
        header: "指令",
        size: 120,
        enableSorting: false,
        meta: { align: "left", tier: "secondary" },
        cell: ({ getValue }) => <span className="mono muted">{String(getValue() || "—")}</span>,
      },
      {
        id: "reason",
        accessorKey: "reason",
        header: "原因",
        size: 120,
        enableSorting: false,
        meta: { align: "left", tier: "secondary" },
        cell: ({ getValue }) => <span className="mono muted">{String(getValue() || "—")}</span>,
      },
    ],
    [],
  );

  const filterChips = [
    ...(tab !== "all"
      ? [{ id: "tab", label: KIND_LABEL[tab] || tab, onClear: () => setTab("all") }]
      : []),
    ...(resultFilter !== "all"
      ? [
          {
            id: "result",
            label:
              resultFilter === "grant"
                ? "通行成功"
                : resultFilter === "anomaly"
                  ? "异常"
                  : resultFilter === "open"
                    ? "未确认告警"
                    : resultFilter,
            onClear: () => setResultFilter("all"),
          },
        ]
      : []),
  ];

  return (
    <div className="page">
      <div className="page-head">
        <h1>记录</h1>
      </div>

      <PagePulse
        storageKey="audit"
        metrics={[
          {
            id: "today",
            label: "今日事件",
            value: pulseCounts.total,
            onClick: () => {
              setTab("all");
              setResultFilter("all");
            },
          },
          {
            id: "alerts",
            label: "未确认告警",
            value: alertCount,
            tone: alertCount > 0 ? "warn" : "muted",
            onClick: () => {
              setTab("alert");
              setResultFilter("open");
            },
          },
          {
            id: "grant",
            label: "通行成功",
            value: pulseCounts.grant,
            tone: "ok",
            onClick: () => {
              setTab("access");
              setResultFilter("grant");
            },
          },
          {
            id: "anomaly",
            label: "异常",
            value: pulseCounts.anomaly,
            tone: pulseCounts.anomaly > 0 ? "bad" : "muted",
            onClick: () => {
              setTab("all");
              setResultFilter("anomaly");
            },
          },
        ]}
      >
        <div className="page-pulse-grid">
          <div className="pulse-stat">
            <div className="n">{dash?.access.h24.grant ?? 0}</div>
            <div className="l">今日放行</div>
          </div>
          <div className="pulse-stat">
            <div className="n">{dash?.access.h24.drop ?? 0}</div>
            <div className="l">今日拒绝</div>
          </div>
          <div className="pulse-stat">
            <div className="n">{dash?.office?.open_alerts ?? alertCount}</div>
            <div className="l">开放告警</div>
          </div>
        </div>
      </PagePulse>

      <DataTable
        data={items}
        columns={columns}
        storageKey="audit-activity-v2"
        globalFilter={q}
        onGlobalFilterChange={setQ}
        searchPlaceholder="主体 / 对象 / 动作"
        getRowId={(r) => r.id}
        onRowClick={(row) => void openRow(row)}
        loading={loading}
        onRefresh={() => {
          load();
          loadPulse();
        }}
        refreshing={loading}
        empty={
          <>
            暂无行为记录
            <span className="muted">通行、告警与资产变更会汇集于此</span>
          </>
        }
        emptyFiltered={
          <>
            无匹配记录
            <span className="muted">可清空筛选或换个关键词</span>
          </>
        }
        hasExternalFilter={tab !== "all" || resultFilter !== "all"}
        filterChips={filterChips}
        onClearAllFilters={() => {
          setTab("all");
          setResultFilter("all");
        }}
        toolbarLeft={
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: "all", label: "全部" },
              { value: "access", label: "通行" },
              { value: "alert", label: "告警" },
              { value: "asset", label: "资产" },
            ]}
          />
        }
        rowActions={(row) =>
          row.kind === "alert" && row.result === "open" && row.alert_id ? (
            <button
              type="button"
              className="btn icon ghost"
              title="确认"
              aria-label="确认"
              onClick={async () => {
                await api.ackAlert(row.alert_id!);
                load();
                loadPulse();
              }}
            >
              <Check size={15} />
            </button>
          ) : null
        }
        rowMoreActions={(row) => {
          const actions: { label: string; onClick: () => void }[] = [];
          if (row.actor_id) {
            actions.push({
              label: "打开人员",
              onClick: () => navigate(`/people/${row.actor_id}`),
            });
          }
          if (row.kind === "asset" && row.tag_id) {
            actions.push({
              label: "查看资产",
              onClick: () => navigate(`/assets?peek=${encodeURIComponent(row.tag_id!)}`),
            });
          }
          if (row.kind === "alert" && aiOk && row.alert_id) {
            actions.push({
              label: "AI 解释",
              onClick: async () => {
                try {
                  const r = await api.vlmAlert(row.alert_id!);
                  toast.push(r.text || r.reason || "完成");
                } catch (e) {
                  toast.push(String(e instanceof Error ? e.message : e));
                }
              },
            });
          }
          return actions;
        }}
      />

      <Drawer
        open={!!selected}
        onOpenChange={(o) => !o && setSelected(null)}
        title="事件明细"
        subtitle={selected ? KIND_LABEL[selected.kind] || selected.kind : undefined}
        wide
        footer={
          selected?.kind === "alert" && selected.alert_id && selected.result === "open" ? (
            <button
              type="button"
              className="btn primary"
              onClick={async () => {
                await api.ackAlert(selected.alert_id!);
                setSelected(null);
                load();
                loadPulse();
              }}
            >
              <Check size={16} />
              <span className="btn-label">确认告警</span>
            </button>
          ) : null
        }
      >
        {selected ? (
          <>
            <DrawerSection title="行为">
              <dl className="drawer-kv">
                <dt>主体</dt>
                <dd>
                  {selected.actor_id ? (
                    <Link className="linkish" to={`/people/${selected.actor_id}`}>
                      {selected.actor || selected.actor_id}
                    </Link>
                  ) : (
                    selected.actor || "—"
                  )}
                </dd>
                <dt>动作</dt>
                <dd>{ACTION_LABEL[selected.action] || selected.action}</dd>
                <dt>对象</dt>
                <dd>
                  {selected.kind === "asset" && selected.tag_id ? (
                    <Link className="linkish" to={`/assets?peek=${encodeURIComponent(selected.tag_id)}`}>
                      {selected.object || selected.tag_id}
                    </Link>
                  ) : (
                    <span className="mono">{selected.object || selected.object_ref || "—"}</span>
                  )}
                </dd>
                <dt>结果</dt>
                <dd>{RESULT_LABEL[selected.result] || selected.result}</dd>
                <dt>空间</dt>
                <dd className="mono">{selected.space_id || "—"}</dd>
                <dt>时间</dt>
                <dd>{fmtTime(selected.created_at)}</dd>
                {selected.reason ? (
                  <>
                    <dt>原因</dt>
                    <dd className="mono">{selected.reason}</dd>
                  </>
                ) : null}
                {selected.command_id ? (
                  <>
                    <dt>指令</dt>
                    <dd className="mono">{selected.command_id}</dd>
                  </>
                ) : null}
              </dl>
            </DrawerSection>
            {matchHint ? (
              <DrawerSection title="比对明细">
                <dl className="drawer-kv">
                  <dt>相似度</dt>
                  <dd className="mono">{matchHint.similarity.toFixed(3)}</dd>
                  <dt>判定</dt>
                  <dd>{matchHint.decision}</dd>
                  <dt>摄像头</dt>
                  <dd className="mono">{matchHint.camera}</dd>
                </dl>
              </DrawerSection>
            ) : null}
            {selected.kind === "alert" && aiOk && selected.alert_id ? (
              <DrawerSection title="辅助">
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    try {
                      const r = await api.vlmAlert(selected.alert_id!);
                      toast.push(r.text || r.reason || "完成");
                    } catch (e) {
                      toast.push(String(e instanceof Error ? e.message : e));
                    }
                  }}
                >
                  <Sparkles size={15} /> AI 解释
                </button>
              </DrawerSection>
            ) : null}
          </>
        ) : null}
      </Drawer>
    </div>
  );
}
