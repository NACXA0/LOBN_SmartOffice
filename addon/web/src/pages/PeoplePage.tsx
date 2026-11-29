import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import * as Switch from "@radix-ui/react-switch";
import { type ColumnDef } from "@tanstack/react-table";
import { UserPlus } from "lucide-react";
import { api, type Person } from "@/api/client";
import { CreatePersonDrawer } from "@/components/CreatePersonDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { DataTable } from "@/components/ui/DataTable";
import { Drawer, DrawerSection } from "@/components/ui/Drawer";
import { Segmented } from "@/components/ui/Toolbar";
import { useToast } from "@/components/ui/Toast";
import { debounce } from "@/lib/debounce";

function fmtTime(ts?: number | null) {
  if (!ts) return "—";
  return new Date(ts * 1000).toLocaleString("zh-CN", { hour12: false });
}

function kindLabel(p: Person) {
  const k = p.person_kind || "staff";
  if (k === "stranger") return "陌生人";
  if (k === "student") return "学员";
  if (k === "visitor") return "访客";
  if (k === "staff") return "员工";
  return k;
}

function originHint(p: Person) {
  if (p.person_kind === "stranger") return "监控建档";
  if (p.origin === "booking" && !p.sighted) return "仅凭证·未造访";
  if (p.origin === "booking" && p.sighted) return "预约凭证·已造访";
  if (p.sighted) return "已造访";
  return p.origin === "manual" ? "手工" : "本店";
}

export function PeoplePage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const scope = params.get("scope") || "all";
  const peek = params.get("peek");

  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [items, setItems] = useState<Person[]>([]);
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<Person | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const run = debounce((v: string) => setQDebounced(v), 220);
    run(q);
    return () => run.cancel();
  }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.listPersons(qDebounced.trim(), scope);
      setItems(r.items || []);
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    } finally {
      setLoading(false);
    }
  }, [qDebounced, scope, toast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!peek) return;
    const hit = items.find((p) => p.user_id === peek);
    if (hit) setDetail(hit);
  }, [peek, items]);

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
        size: 140,
        cell: ({ row }) => <span className="strong">{row.original.display_name || "未命名"}</span>,
      },
      {
        id: "kind",
        header: "身份",
        size: 160,
        accessorFn: (p) => kindLabel(p),
        cell: ({ row }) => (
          <>
            <span className="pill">{kindLabel(row.original)}</span>
            <span className="muted" style={{ marginLeft: 6, fontSize: "0.78rem" }}>
              {originHint(row.original)}
            </span>
          </>
        ),
      },
      {
        id: "visit_count",
        accessorKey: "visit_count",
        header: "造访",
        size: 72,
        cell: ({ row }) => <span className="mono">{row.original.visit_count ?? 0}</span>,
      },
      {
        id: "face_status",
        accessorKey: "face_status",
        header: "人脸",
        size: 100,
        cell: ({ row }) => <StatusBadge status={row.original.face_status} />,
      },
      {
        id: "can_open",
        header: "可开门",
        size: 88,
        enableSorting: false,
        cell: ({ row }) => {
          const p = row.original;
          if (p.person_kind === "stranger") return <span className="muted">—</span>;
          return (
            <span
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <Switch.Root
                className="switch"
                checked={!!p.can_open}
                onCheckedChange={async (on) => {
                  try {
                    if (on) await api.enablePerson(p.user_id);
                    else await api.disablePerson(p.user_id);
                    toast.push(on ? "已启用" : "已停用");
                    load();
                  } catch {
                    toast.push("操作失败");
                  }
                }}
                aria-label="可开门"
              >
                <Switch.Thumb className="switch-thumb" />
              </Switch.Root>
            </span>
          );
        },
      },
      {
        id: "last_seen",
        header: "最近出现",
        size: 160,
        accessorFn: (p) => p.last_seen_at || p.updated_at || 0,
        cell: ({ row }) => (
          <span className="muted">{fmtTime(row.original.last_seen_at || row.original.updated_at)}</span>
        ),
      },
    ],
    [load, toast],
  );

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>人员</h1>
          <p>监控建档 · 手动录入 · 相册入库 · 预约凭证与真实造访分开</p>
        </div>
        <button type="button" className="btn primary" onClick={() => setCreating(true)}>
          <UserPlus size={16} /> 新建人员
        </button>
      </div>

      <DataTable
        data={items}
        columns={columns}
        storageKey="people-table"
        globalFilter={q}
        onGlobalFilterChange={setQ}
        searchPlaceholder="姓名 / user_id"
        getRowId={(p) => p.user_id}
        onRowClick={openPeek}
        empty={loading ? "加载中…" : "暂无人员 — 点「新建人员」手动录入，或等门口识别自动建档"}
        toolbarLeft={
          <Segmented
            value={scope}
            onChange={setScope}
            options={[
              { value: "all", label: "全部" },
              { value: "sighted", label: "已造访" },
              { value: "stranger", label: "陌生人" },
              { value: "credential", label: "仅凭证" },
            ]}
          />
        }
        toolbarRight={
          <button type="button" className="btn ghost" onClick={load} disabled={loading}>
            刷新
          </button>
        }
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
              <button type="button" className="btn" onClick={() => navigate(`/people/${detail.user_id}`)}>
                打开档案
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => navigate(`/people/${detail.user_id}/capture`)}
              >
                采集
              </button>
            </>
          ) : null
        }
      >
        {detail ? (
          <>
            <DrawerSection title="身份">
              <div className="drawer-meta" style={{ marginBottom: 0 }}>
                <StatusBadge status={detail.face_status} />
                <span className="pill">{kindLabel(detail)}</span>
              </div>
              <dl className="drawer-kv" style={{ marginTop: 12 }}>
                <dt>来源</dt>
                <dd>{originHint(detail)}</dd>
                <dt>造访</dt>
                <dd>
                  {detail.visit_count ?? 0} 次
                  {typeof detail.frame_count === "number" ? ` · 合格帧 ${detail.frame_count}` : ""}
                </dd>
                <dt>最近</dt>
                <dd>{fmtTime(detail.last_seen_at || detail.updated_at)}</dd>
              </dl>
            </DrawerSection>
            <DrawerSection title="说明">
              <p className="note" style={{ margin: 0 }}>
                预约平台录入的人脸只是凭证；只有「造访」表示监控真实见过此人。陌生人可在档案里关联到正式身份。
              </p>
              <p style={{ marginTop: 10, marginBottom: 0 }}>
                <Link className="linkish" to={`/people/${detail.user_id}`}>
                  查看完整档案 →
                </Link>
              </p>
            </DrawerSection>
          </>
        ) : null}
      </Drawer>

      <CreatePersonDrawer open={creating} onOpenChange={setCreating} onCreated={load} />
    </div>
  );
}
