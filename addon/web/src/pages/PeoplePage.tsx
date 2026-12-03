import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import * as Switch from "@radix-ui/react-switch";
import { type ColumnDef } from "@tanstack/react-table";
import { Camera, ChevronDown, FileUser, UserPlus } from "lucide-react";
import { api, type Dashboard, type Person, type VisitRow } from "@/api/client";
import { CreatePersonDrawer } from "@/components/CreatePersonDrawer";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { DataTable } from "@/components/ui/DataTable";
import { Drawer, DrawerSection } from "@/components/ui/Drawer";
import { PagePulse } from "@/components/ui/PagePulse";
import { Segmented } from "@/components/ui/Toolbar";
import { useToast } from "@/components/ui/Toast";
import { debounce } from "@/lib/debounce";

function fmtTime(ts?: number | null) {
  if (!ts) return "—";
  return new Date(ts * 1000).toLocaleString("zh-CN", { hour12: false });
}

function kindLabel(p: Person | string) {
  const k = typeof p === "string" ? p : p.person_kind || "staff";
  if (k === "stranger") return "陌生人";
  if (k === "student") return "学员";
  if (k === "visitor") return "访客";
  if (k === "staff") return "员工";
  return k;
}

function rosterStatus(p: Person) {
  if (p.person_kind === "stranger") return "未识别";
  return p.enabled === false ? "停用" : "在册";
}

function originHint(p: Person) {
  if (p.person_kind === "stranger") return "自动";
  if (p.origin === "booking" && !p.sighted) return "未到访";
  if (p.origin === "booking" && p.sighted) return "已到访";
  if (p.sighted) return "已到访";
  return p.origin === "manual" ? "手工" : "本店";
}

const SCOPE_LABEL: Record<string, string> = {
  sighted: "已到访",
  stranger: "陌生人",
  credential: "未到访",
};

const KIND_LABEL: Record<string, string> = {
  staff: "员工",
  student: "学员",
  visitor: "访客",
  stranger: "陌生人",
};

export function PeoplePage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const kind = params.get("kind") || "all";
  const scope = params.get("scope") || "all";
  const peek = params.get("peek");

  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [items, setItems] = useState<Person[]>([]);
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<Person | null>(null);
  const [visits, setVisits] = useState<VisitRow[]>([]);
  const [creating, setCreating] = useState(false);
  const [batchDisable, setBatchDisable] = useState<Person[] | null>(null);

  useEffect(() => {
    const run = debounce((v: string) => setQDebounced(v), 220);
    run(q);
    return () => run.cancel();
  }, [q]);

  const loadPulse = useCallback(async () => {
    try {
      setDash(await api.stats());
    } catch {
      /* ignore */
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.listPersons(qDebounced.trim(), scope, kind);
      setItems(r.items || []);
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    } finally {
      setLoading(false);
    }
  }, [qDebounced, scope, kind, toast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadPulse();
    const t = window.setInterval(loadPulse, 30000);
    return () => window.clearInterval(t);
  }, [loadPulse]);

  useEffect(() => {
    if (!peek) return;
    const hit = items.find((p) => p.user_id === peek);
    if (hit) setDetail(hit);
  }, [peek, items]);

  useEffect(() => {
    if (!detail) {
      setVisits([]);
      return;
    }
    let cancelled = false;
    api
      .personVisits(detail.user_id, 12)
      .then((r) => {
        if (!cancelled) setVisits(r.items || []);
      })
      .catch(() => {
        if (!cancelled) setVisits([]);
      });
    return () => {
      cancelled = true;
    };
  }, [detail]);

  const setKind = (v: string) => {
    const next = new URLSearchParams(params);
    if (!v || v === "all") next.delete("kind");
    else next.set("kind", v);
    setParams(next, { replace: true });
  };

  const setScope = (v: string) => {
    const next = new URLSearchParams(params);
    if (!v || v === "all") next.delete("scope");
    else next.set("scope", v);
    setParams(next, { replace: true });
  };

  const openPeek = (p: Person) => {
    setDetail(p);
    const next = new URLSearchParams(params);
    next.set("peek", p.user_id);
    setParams(next, { replace: true });
  };

  const closePeek = () => {
    setDetail(null);
    const next = new URLSearchParams(params);
    next.delete("peek");
    setParams(next, { replace: true });
  };

  const columns = useMemo<ColumnDef<Person, unknown>[]>(
    () => [
      {
        id: "display_name",
        accessorKey: "display_name",
        header: "姓名",
        size: 160,
        enableSorting: true,
        enableHiding: false,
        meta: { align: "left", pin: "left", tier: "core" },
        cell: ({ row }) => <span className="strong">{row.original.display_name || "未命名"}</span>,
      },
      {
        id: "kind",
        header: "身份",
        size: 88,
        enableSorting: true,
        meta: { align: "left", tier: "core" },
        accessorFn: (p) => kindLabel(p),
        cell: ({ row }) => <span className="pill">{kindLabel(row.original)}</span>,
      },
      {
        id: "roster_status",
        header: "状态",
        size: 80,
        enableSorting: true,
        meta: { align: "center", tier: "core" },
        accessorFn: (p) => rosterStatus(p),
        cell: ({ row }) => {
          const s = rosterStatus(row.original);
          return <span className={`pill${s === "停用" ? " warn" : ""}`}>{s}</span>;
        },
      },
      {
        id: "phone",
        accessorKey: "phone",
        header: "电话",
        size: 120,
        enableSorting: true,
        meta: { align: "left", tier: "aux" },
        cell: ({ getValue }) => <span className="mono">{String(getValue() || "—")}</span>,
      },
      {
        id: "last_seen",
        header: "最近出现",
        size: 150,
        enableSorting: true,
        meta: { align: "left", tier: "aux" },
        accessorFn: (p) => p.last_seen_at || p.updated_at || 0,
        cell: ({ row }) => (
          <span className="muted">{fmtTime(row.original.last_seen_at || row.original.updated_at)}</span>
        ),
      },
      {
        id: "notes",
        accessorKey: "notes",
        header: "备注",
        size: 140,
        enableSorting: false,
        meta: { align: "left", tier: "aux" },
        cell: ({ getValue }) => {
          const v = String(getValue() || "").trim();
          return <span className="muted">{v || "—"}</span>;
        },
      },
      {
        id: "user_id",
        accessorKey: "user_id",
        header: "ID",
        size: 120,
        enableSorting: true,
        meta: { align: "left", tier: "secondary" },
        cell: ({ getValue }) => <span className="mono muted">{String(getValue())}</span>,
      },
      {
        id: "face_status",
        accessorKey: "face_status",
        header: "人脸",
        size: 100,
        enableSorting: true,
        meta: { align: "center", tier: "secondary" },
        cell: ({ row }) => <StatusBadge status={row.original.face_status} />,
      },
      {
        id: "visit_count",
        accessorKey: "visit_count",
        header: "到访",
        size: 72,
        enableSorting: true,
        meta: { align: "right", tier: "secondary" },
        cell: ({ row }) => <span className="mono">{row.original.visit_count ?? 0}</span>,
      },
      {
        id: "can_open",
        header: "可开门",
        size: 80,
        enableSorting: false,
        meta: { align: "center", tier: "secondary" },
        cell: ({ row }) => {
          const p = row.original;
          if (p.person_kind === "stranger") return <span className="muted">—</span>;
          return <span className="muted">{p.can_open ? "是" : "否"}</span>;
        },
      },
    ],
    [],
  );

  const byKind = dash?.persons.by_kind || {};
  const expiring = dash?.office?.visitors_expiring || [];
  const filterChips = [
    ...(kind !== "all"
      ? [{ id: "kind", label: KIND_LABEL[kind] || kind, onClear: () => setKind("all") }]
      : []),
    ...(scope !== "all"
      ? [{ id: "scope", label: SCOPE_LABEL[scope] || scope, onClear: () => setScope("all") }]
      : []),
  ];

  return (
    <div className="page">
      <div className="page-head">
        <h1>人员</h1>
        <button type="button" className="btn primary" onClick={() => setCreating(true)} title="新建">
          <UserPlus size={16} />
          <span className="btn-label">新建</span>
        </button>
      </div>

      <PagePulse
        storageKey="people"
        metrics={[
          { id: "total", label: "档案", value: dash?.persons.total ?? "—" },
          {
            id: "staff",
            label: "员工",
            value: byKind.staff ?? 0,
            onClick: () => setKind("staff"),
          },
          {
            id: "incomplete",
            label: "待完善",
            value: dash?.persons.incomplete ?? "—",
            tone: (dash?.persons.incomplete || 0) > 0 ? "warn" : "muted",
          },
          {
            id: "expiring",
            label: "即将到期",
            value: expiring.length,
            tone: expiring.length > 0 ? "warn" : "muted",
            onClick: () => setKind("visitor"),
          },
        ]}
        actions={
          <button type="button" className="btn primary" onClick={() => setCreating(true)}>
            <UserPlus size={15} /> 建档
          </button>
        }
      >
        <div className="page-pulse-grid">
          {(["staff", "student", "visitor"] as const).map((k) => (
            <button key={k} type="button" className="pulse-stat" onClick={() => setKind(k)}>
              <div className="n">{byKind[k] ?? 0}</div>
              <div className="l">{KIND_LABEL[k]}</div>
            </button>
          ))}
          <button type="button" className="pulse-stat" onClick={() => setScope("stranger")}>
            <div className="n">{dash?.persons.strangers ?? 0}</div>
            <div className="l">陌生人</div>
          </button>
        </div>
        {expiring.length > 0 ? (
          <div className="choice-chips">
            {expiring.slice(0, 6).map((p) => (
              <button
                key={p.user_id}
                type="button"
                className="choice-chip"
                onClick={() => navigate(`/people/${p.user_id}`)}
              >
                到期 · {p.display_name || p.user_id}
              </button>
            ))}
          </div>
        ) : null}
      </PagePulse>

      <DataTable
        data={items}
        columns={columns}
        storageKey="people-table-v2"
        globalFilter={q}
        onGlobalFilterChange={setQ}
        searchPlaceholder="姓名 / 电话 / ID"
        getRowId={(p) => p.user_id}
        onRowClick={openPeek}
        loading={loading}
        onRefresh={() => {
          load();
          loadPulse();
        }}
        refreshing={loading}
        empty={
          <>
            暂无人员
            <button type="button" className="btn primary" onClick={() => setCreating(true)}>
              <UserPlus size={15} /> 新建
            </button>
          </>
        }
        emptyFiltered="无匹配人员"
        hasExternalFilter={kind !== "all" || scope !== "all"}
        filterChips={filterChips}
        onClearAllFilters={() => {
          setKind("all");
          setScope("all");
        }}
        enableSelection
        batchActions={(selected, clear) => (
          <>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                const ok = selected.filter((p) => p.person_kind !== "stranger");
                await Promise.all(ok.map((p) => api.enablePerson(p.user_id)));
                toast.push(`已启用档案 ${ok.length} 人`);
                clear();
                load();
                loadPulse();
              }}
            >
              启用档案
            </button>
            <button type="button" className="btn danger" onClick={() => setBatchDisable(selected)}>
              停用档案
            </button>
          </>
        )}
        toolbarLeft={
          <>
            <Segmented
              value={kind === "stranger" ? "all" : kind}
              onChange={setKind}
              options={[
                { value: "all", label: "全部" },
                { value: "staff", label: "员工" },
                { value: "student", label: "学员" },
                { value: "visitor", label: "访客" },
              ]}
            />
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button type="button" className="btn">
                  更多筛选
                  {scope !== "all" ? ` · ${SCOPE_LABEL[scope] || scope}` : ""}
                  <ChevronDown size={14} />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content className="rdx-content" align="start" sideOffset={6}>
                  <DropdownMenu.Item className="rdx-item" onSelect={() => setScope("all")}>
                    清除到访筛选
                  </DropdownMenu.Item>
                  <DropdownMenu.Item className="rdx-item" onSelect={() => setScope("sighted")}>
                    已到访
                  </DropdownMenu.Item>
                  <DropdownMenu.Item className="rdx-item" onSelect={() => setScope("credential")}>
                    未到访
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    className="rdx-item"
                    onSelect={() => {
                      setKind("all");
                      setScope("stranger");
                    }}
                  >
                    陌生人
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </>
        }
        rowActions={(p) => (
          <>
            <button
              type="button"
              className="btn icon ghost"
              title="档案"
              aria-label="档案"
              onClick={() => navigate(`/people/${p.user_id}`)}
            >
              <FileUser size={15} />
            </button>
            <button
              type="button"
              className="btn icon ghost"
              title="采集"
              aria-label="采集"
              onClick={() => navigate(`/people/${p.user_id}/capture`)}
            >
              <Camera size={15} />
            </button>
          </>
        )}
        rowMoreActions={(p) => [
          {
            label: p.can_open ? "停用开门" : "启用开门",
            onClick: async () => {
              if (p.can_open) await api.disablePerson(p.user_id);
              else await api.enablePerson(p.user_id);
              load();
              loadPulse();
            },
          },
          {
            label: "打开档案",
            onClick: () => navigate(`/people/${p.user_id}`),
          },
        ]}
      />

      <Drawer
        open={!!detail}
        onOpenChange={(o) => !o && closePeek()}
        title={detail?.display_name || detail?.user_id || "人员"}
        subtitle={detail ? <span className="mono">{detail.user_id}</span> : undefined}
        wide
        footer={
          detail ? (
            <>
              <button
                type="button"
                className="btn icon"
                title="档案"
                aria-label="档案"
                onClick={() => navigate(`/people/${detail.user_id}`)}
              >
                <FileUser size={16} />
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => navigate(`/people/${detail.user_id}/capture`)}
              >
                <Camera size={16} />
                <span className="btn-label">采集</span>
              </button>
            </>
          ) : null
        }
      >
        {detail ? (
          <>
            <DrawerSection title="身份卡">
              <div className="drawer-meta" style={{ marginBottom: 0 }}>
                <span className="pill">{kindLabel(detail)}</span>
                <span className="pill">{rosterStatus(detail)}</span>
                <span className="muted">{originHint(detail)}</span>
              </div>
              <dl className="drawer-kv" style={{ marginTop: 12 }}>
                <dt>姓名</dt>
                <dd>{detail.display_name || "未命名"}</dd>
                <dt>电话</dt>
                <dd className="mono">{detail.phone || "—"}</dd>
                <dt>人脸</dt>
                <dd>
                  <StatusBadge status={detail.face_status} />
                </dd>
                <dt>备注</dt>
                <dd>{detail.notes || "—"}</dd>
              </dl>
            </DrawerSection>
            {detail.person_kind !== "stranger" ? (
              <DrawerSection title="能力">
                <div className="row-gap" style={{ alignItems: "center" }}>
                  <span>可开门</span>
                  <Switch.Root
                    className="switch"
                    checked={!!detail.can_open}
                    onCheckedChange={async (on) => {
                      try {
                        if (on) await api.enablePerson(detail.user_id);
                        else await api.disablePerson(detail.user_id);
                        const next = { ...detail, can_open: on, enabled: on };
                        setDetail(next);
                        load();
                        loadPulse();
                      } catch {
                        toast.push("操作失败");
                      }
                    }}
                    aria-label="开门权限"
                  >
                    <Switch.Thumb className="switch-thumb" />
                  </Switch.Root>
                </div>
              </DrawerSection>
            ) : null}
            <DrawerSection title="最近到访">
              {visits.length === 0 ? (
                <p className="muted">暂无到访</p>
              ) : (
                <ul className="timeline">
                  {visits.map((v) => (
                    <li key={v.id}>
                      <span className="muted">{fmtTime(v.created_at)}</span>
                      <span>
                        {v.space_id || v.camera || "—"} · {v.kind}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </DrawerSection>
          </>
        ) : null}
      </Drawer>

      <CreatePersonDrawer open={creating} onOpenChange={setCreating} onCreated={load} />

      <ConfirmDialog
        open={!!batchDisable}
        onOpenChange={(o) => !o && setBatchDisable(null)}
        title="停用档案"
        description={`将停用 ${batchDisable?.length || 0} 人的档案（含开门权限），可随时再启用。`}
        confirmLabel="停用"
        onConfirm={async () => {
          const list = batchDisable || [];
          await Promise.all(
            list.filter((p) => p.person_kind !== "stranger").map((p) => api.disablePerson(p.user_id)),
          );
          toast.push("已停用");
          setBatchDisable(null);
          load();
          loadPulse();
        }}
      />
    </div>
  );
}
