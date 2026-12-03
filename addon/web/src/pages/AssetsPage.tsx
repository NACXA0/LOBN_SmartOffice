import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { type ColumnDef } from "@tanstack/react-table";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ChevronDown, PackagePlus, Pencil, Radio, Trash2 } from "lucide-react";
import { api, type AssetEvent, type AssetRow, type Space } from "@/api/client";
import { ChoiceChips } from "@/components/ui/ChoiceChips";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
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

const STATUS_LABEL: Record<string, string> = {
  active: "在用",
  idle: "闲置",
  lost: "遗失",
  retired: "退役",
};

const ACTION_LABEL: Record<string, string> = {
  create: "登记",
  update: "更新",
  delete: "删除",
  publish_allowlist: "发布白名单",
};

const emptyForm = {
  tag_id: "",
  name: "",
  space_id: "",
  custodian: "",
  status: "active",
  category: "",
  serial: "",
};

export function AssetsPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const peek = params.get("peek");
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [status, setStatus] = useState("all");
  const [items, setItems] = useState<AssetRow[]>([]);
  const [allItems, setAllItems] = useState<AssetRow[]>([]);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<AssetRow | null>(null);
  const [events, setEvents] = useState<AssetEvent[]>([]);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [publishRoom, setPublishRoom] = useState("");
  const [pendingDelete, setPendingDelete] = useState<AssetRow[] | null>(null);
  const [batchSpace, setBatchSpace] = useState<AssetRow[] | null>(null);
  const [batchSpaceId, setBatchSpaceId] = useState("");
  const [showTagFields, setShowTagFields] = useState(false);

  useEffect(() => {
    const run = debounce((v: string) => setQDebounced(v), 220);
    run(q);
    return () => run.cancel();
  }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [a, all, s] = await Promise.all([
        api.listAssets({
          q: qDebounced.trim() || undefined,
          status: status === "all" ? undefined : status,
          limit: 500,
        }),
        api.listAssets({ limit: 500 }),
        api.listSpaces(),
      ]);
      setItems(a.items || []);
      setAllItems(all.items || []);
      setSpaces(s.items || []);
      if (!publishRoom && s.items?.[0]) setPublishRoom(s.items[0].id);
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    } finally {
      setLoading(false);
    }
  }, [qDebounced, status, toast, publishRoom]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!peek) return;
    const hit = items.find((a) => a.tag_id === peek) || allItems.find((a) => a.tag_id === peek);
    if (hit) setSelected(hit);
  }, [peek, items, allItems]);

  useEffect(() => {
    if (!selected) {
      setEvents([]);
      return;
    }
    let cancelled = false;
    api
      .assetEvents(selected.tag_id, 12)
      .then((r) => {
        if (!cancelled) setEvents(r.items || []);
      })
      .catch(() => {
        if (!cancelled) setEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const counts = useMemo(() => {
    const c = { total: allItems.length, active: 0, idle: 0, lost: 0, retired: 0, spaces: 0 };
    const spaceSet = new Set<string>();
    for (const a of allItems) {
      if (a.status === "active") c.active += 1;
      else if (a.status === "idle") c.idle += 1;
      else if (a.status === "lost") c.lost += 1;
      else if (a.status === "retired") c.retired += 1;
      if (a.space_id) spaceSet.add(a.space_id);
    }
    c.spaces = spaceSet.size;
    return c;
  }, [allItems]);

  const columns = useMemo<ColumnDef<AssetRow, unknown>[]>(
    () => [
      {
        id: "name",
        accessorKey: "name",
        header: "名称",
        size: 160,
        enableSorting: true,
        enableHiding: false,
        meta: { align: "left", pin: "left", tier: "core" },
        cell: ({ row }) => <span className="strong">{row.original.name || row.original.tag_id}</span>,
      },
      {
        id: "category",
        accessorKey: "category",
        header: "类别",
        size: 100,
        enableSorting: true,
        meta: { align: "left", tier: "core" },
        cell: ({ getValue }) => String(getValue() || "—"),
      },
      {
        id: "space_id",
        accessorKey: "space_id",
        header: "位置",
        size: 110,
        enableSorting: true,
        meta: { align: "left", tier: "core" },
        cell: ({ getValue }) => <span className="mono">{String(getValue() || "—")}</span>,
      },
      {
        id: "custodian",
        accessorKey: "custodian",
        header: "保管",
        size: 100,
        enableSorting: true,
        meta: { align: "left", tier: "core" },
        cell: ({ getValue }) => String(getValue() || "—"),
      },
      {
        id: "status",
        accessorKey: "status",
        header: "状态",
        size: 88,
        enableSorting: true,
        meta: { align: "center", tier: "core" },
        cell: ({ getValue }) => (
          <span className="pill">{STATUS_LABEL[String(getValue())] || String(getValue())}</span>
        ),
      },
      {
        id: "tag_id",
        accessorKey: "tag_id",
        header: "标签 ID",
        size: 140,
        enableSorting: true,
        meta: { align: "left", tier: "secondary" },
        cell: ({ getValue }) => <span className="mono muted">{String(getValue())}</span>,
      },
      {
        id: "updated_at",
        accessorKey: "updated_at",
        header: "更新",
        size: 150,
        enableSorting: true,
        meta: { align: "left", tier: "secondary" },
        cell: ({ row }) => <span className="muted">{fmtTime(row.original.updated_at)}</span>,
      },
    ],
    [],
  );

  function openEdit(row: AssetRow) {
    setForm({
      tag_id: row.tag_id,
      name: row.name,
      space_id: row.space_id,
      custodian: row.custodian,
      status: row.status,
      category: row.category || "",
      serial: row.serial || "",
    });
    setShowTagFields(!!row.tag_id);
    setSelected(null);
    setCreating(true);
  }

  async function saveAsset() {
    if (!form.tag_id.trim() && !form.name.trim()) {
      toast.push("需要名称或标签");
      return;
    }
    const tag = form.tag_id.trim() || `asset-${Date.now().toString(36)}`;
    try {
      await api.upsertAsset({
        tag_id: tag,
        name: form.name.trim() || tag,
        space_id: form.space_id,
        custodian: form.custodian.trim(),
        status: form.status,
        category: form.category.trim(),
        serial: form.serial.trim(),
      });
      toast.push("已保存");
      setCreating(false);
      setForm(emptyForm);
      setShowTagFields(false);
      load();
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    }
  }

  async function publish() {
    try {
      const r = await api.publishAllowlist(publishRoom, false);
      toast.push(r.ok ? `已发布 rev ${r.rev}` : r.reason || "失败");
    } catch (e) {
      toast.push(String(e instanceof Error ? e.message : e));
    }
  }

  async function batchSetStatus(rows: AssetRow[], nextStatus: string, clear: () => void) {
    await Promise.all(
      rows.map((r) =>
        api.upsertAsset({
          tag_id: r.tag_id,
          name: r.name,
          space_id: r.space_id,
          custodian: r.custodian,
          status: nextStatus,
          category: r.category,
          serial: r.serial,
        }),
      ),
    );
    toast.push(`已更新 ${rows.length} 条`);
    clear();
    load();
  }

  const spaceOpts = spaces.map((s) => ({ value: s.id, label: s.name || s.id }));
  const roomLabel = spaceOpts.find((o) => o.value === publishRoom)?.label || publishRoom;
  const filterChips =
    status !== "all"
      ? [{ id: "status", label: STATUS_LABEL[status] || status, onClear: () => setStatus("all") }]
      : [];

  return (
    <div className="page">
      <div className="page-head">
        <h1>资产</h1>
        <button type="button" className="btn primary" onClick={() => setCreating(true)} title="登记">
          <PackagePlus size={16} />
          <span className="btn-label">登记</span>
        </button>
      </div>

      <PagePulse
        storageKey="assets"
        metrics={[
          { id: "active", label: "在用", value: counts.active, tone: "ok", onClick: () => setStatus("active") },
          { id: "idle", label: "闲置", value: counts.idle, onClick: () => setStatus("idle") },
          {
            id: "lost",
            label: "异常",
            value: counts.lost,
            tone: counts.lost > 0 ? "bad" : "muted",
            onClick: () => setStatus("lost"),
          },
          { id: "spaces", label: "位置数", value: counts.spaces },
        ]}
        actions={
          <button type="button" className="btn primary" onClick={() => setCreating(true)}>
            <PackagePlus size={15} /> 登记
          </button>
        }
      >
        <div className="page-pulse-grid">
          <div className="pulse-stat">
            <div className="n">{counts.total}</div>
            <div className="l">台账</div>
          </div>
          <div className="pulse-stat">
            <div className="n">{counts.retired}</div>
            <div className="l">退役</div>
          </div>
        </div>
        <div className="row-gap" style={{ marginTop: 10, flexWrap: "wrap" }}>
          {spaceOpts.length > 0 && spaceOpts.length <= 7 ? (
            <ChoiceChips ariaLabel="发布目标" value={publishRoom} onChange={setPublishRoom} options={spaceOpts} />
          ) : spaceOpts.length > 7 ? (
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button type="button" className="btn">
                  {roomLabel || "选择空间"} <ChevronDown size={14} />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content className="rdx-content" align="start" sideOffset={6}>
                  {spaceOpts.map((o) => (
                    <DropdownMenu.Item key={o.value} className="rdx-item" onSelect={() => setPublishRoom(o.value)}>
                      {o.label}
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          ) : null}
          <button type="button" className="btn" onClick={publish}>
            <Radio size={15} /> 发布白名单
          </button>
        </div>
      </PagePulse>

      <DataTable
        data={items}
        columns={columns}
        storageKey="assets-table-v2"
        globalFilter={q}
        onGlobalFilterChange={setQ}
        searchPlaceholder="名称 / 类别 / 标签"
        getRowId={(r) => r.tag_id}
        onRowClick={setSelected}
        loading={loading}
        onRefresh={load}
        refreshing={loading}
        empty={
          <>
            暂无资产
            <button type="button" className="btn primary" onClick={() => setCreating(true)}>
              <PackagePlus size={15} /> 登记
            </button>
          </>
        }
        emptyFiltered="无匹配资产"
        hasExternalFilter={status !== "all"}
        filterChips={filterChips}
        onClearAllFilters={() => setStatus("all")}
        enableSelection
        batchActions={(rows, clear) => (
          <>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button type="button" className="btn">
                  改状态 <ChevronDown size={14} />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content className="rdx-content" align="start" sideOffset={6}>
                  {(["active", "idle", "lost", "retired"] as const).map((s) => (
                    <DropdownMenu.Item
                      key={s}
                      className="rdx-item"
                      onSelect={() => void batchSetStatus(rows, s, clear)}
                    >
                      {STATUS_LABEL[s]}
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setBatchSpace(rows);
                setBatchSpaceId(rows[0]?.space_id || "");
              }}
            >
              改位置
            </button>
            <button type="button" className="btn danger" onClick={() => setPendingDelete(rows)}>
              批量删除
            </button>
          </>
        )}
        toolbarLeft={
          <Segmented
            value={status}
            onChange={setStatus}
            options={[
              { value: "all", label: "全部" },
              { value: "active", label: "在用" },
              { value: "idle", label: "闲置" },
              { value: "lost", label: "遗失" },
              { value: "retired", label: "退役" },
            ]}
          />
        }
        rowActions={(row) => (
          <button
            type="button"
            className="btn icon ghost"
            title="编辑"
            aria-label="编辑"
            onClick={() => openEdit(row)}
          >
            <Pencil size={15} />
          </button>
        )}
        rowMoreActions={(row) => [
          {
            label: "发布白名单",
            onClick: () => {
              if (row.space_id) setPublishRoom(row.space_id);
              void publish();
            },
          },
          {
            label: "删除",
            danger: true,
            onClick: () => setPendingDelete([row]),
          },
        ]}
      />

      <Drawer
        open={!!selected}
        onOpenChange={(o) => {
          if (!o) {
            setSelected(null);
            if (peek) {
              const next = new URLSearchParams(params);
              next.delete("peek");
              setParams(next, { replace: true });
            }
          }
        }}
        title={selected?.name || selected?.tag_id || "资产"}
        subtitle={selected?.category || undefined}
        footer={
          selected ? (
            <>
              <button
                type="button"
                className="btn icon danger"
                title="删除"
                aria-label="删除"
                onClick={() => setPendingDelete([selected])}
              >
                <Trash2 size={16} />
              </button>
              <button type="button" className="btn primary" onClick={() => openEdit(selected)}>
                <Pencil size={16} />
                <span className="btn-label">编辑</span>
              </button>
            </>
          ) : null
        }
      >
        {selected ? (
          <>
            <DrawerSection title="主信息">
              <dl className="drawer-kv">
                <dt>名称</dt>
                <dd>{selected.name || "—"}</dd>
                <dt>类别</dt>
                <dd>{selected.category || "—"}</dd>
                <dt>位置</dt>
                <dd className="mono">{selected.space_id || "—"}</dd>
                <dt>保管</dt>
                <dd>{selected.custodian || "—"}</dd>
                <dt>状态</dt>
                <dd>{STATUS_LABEL[selected.status] || selected.status}</dd>
                <dt>序列号</dt>
                <dd className="mono">{selected.serial || "—"}</dd>
              </dl>
            </DrawerSection>
            <DrawerSection title="通道标签">
              <dl className="drawer-kv">
                <dt>标签 ID</dt>
                <dd className="mono">{selected.tag_id}</dd>
                <dt>更新</dt>
                <dd>{fmtTime(selected.updated_at)}</dd>
              </dl>
            </DrawerSection>
            <DrawerSection title="最近变更">
              {events.length === 0 ? (
                <p className="muted">暂无变更记录</p>
              ) : (
                <ul className="timeline">
                  {events.map((ev) => (
                    <li key={ev.id}>
                      <span className="muted">{fmtTime(ev.created_at)}</span>
                      <span>
                        {ACTION_LABEL[ev.action] || ev.action}
                        {ev.actor ? ` · ${ev.actor}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </DrawerSection>
          </>
        ) : null}
      </Drawer>

      <Drawer
        open={creating}
        onOpenChange={(o) => {
          if (!o) {
            setCreating(false);
            setForm(emptyForm);
            setShowTagFields(false);
          }
        }}
        title={allItems.some((i) => i.tag_id === form.tag_id) ? "编辑资产" : "登记资产"}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setCreating(false)}>
              取消
            </button>
            <button type="button" className="btn primary" onClick={saveAsset}>
              保存
            </button>
          </>
        }
      >
        <DrawerSection title="资产">
          <label className="field">名称</label>
          <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <label className="field">类别</label>
          <input
            className="input"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            placeholder="电脑 / 家具 / 教具…"
          />
          <label className="field">位置</label>
          {spaceOpts.length <= 7 ? (
            <ChoiceChips
              value={form.space_id || ""}
              onChange={(v) => setForm({ ...form, space_id: v })}
              options={[{ value: "", label: "未指定" }, ...spaceOpts]}
            />
          ) : (
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button type="button" className="btn" style={{ width: "100%", justifyContent: "space-between" }}>
                  {form.space_id
                    ? spaceOpts.find((o) => o.value === form.space_id)?.label || form.space_id
                    : "未指定"}
                  <ChevronDown size={14} />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content className="rdx-content" align="start" sideOffset={6}>
                  <DropdownMenu.Item className="rdx-item" onSelect={() => setForm({ ...form, space_id: "" })}>
                    未指定
                  </DropdownMenu.Item>
                  {spaceOpts.map((o) => (
                    <DropdownMenu.Item
                      key={o.value}
                      className="rdx-item"
                      onSelect={() => setForm({ ...form, space_id: o.value })}
                    >
                      {o.label}
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          )}
          <label className="field">保管人</label>
          <input
            className="input"
            value={form.custodian}
            onChange={(e) => setForm({ ...form, custodian: e.target.value })}
          />
          <label className="field">状态</label>
          <Segmented
            value={form.status}
            onChange={(v) => setForm({ ...form, status: v })}
            options={[
              { value: "active", label: "在用" },
              { value: "idle", label: "闲置" },
              { value: "lost", label: "遗失" },
              { value: "retired", label: "退役" },
            ]}
          />
          <label className="field">序列号</label>
          <input
            className="input"
            value={form.serial}
            onChange={(e) => setForm({ ...form, serial: e.target.value })}
          />
        </DrawerSection>
        <DrawerSection title="通道标签">
          {!showTagFields && !form.tag_id ? (
            <button type="button" className="btn" onClick={() => setShowTagFields(true)}>
              添加 RFID 标签
            </button>
          ) : (
            <>
              <label className="field">标签 ID</label>
              <input
                className="input"
                value={form.tag_id}
                onChange={(e) => setForm({ ...form, tag_id: e.target.value })}
                disabled={allItems.some((i) => i.tag_id === form.tag_id && form.tag_id !== "")}
              />
            </>
          )}
        </DrawerSection>
      </Drawer>

      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(o) => !o && setPendingDelete(null)}
        title="删除资产"
        description={`将删除 ${pendingDelete?.length || 0} 条台账，此操作不可恢复。`}
        confirmLabel="删除"
        onConfirm={async () => {
          const list = pendingDelete || [];
          await Promise.all(list.map((r) => api.deleteAsset(r.tag_id)));
          toast.push("已删除");
          setPendingDelete(null);
          setSelected(null);
          load();
        }}
      />

      <ConfirmDialog
        open={!!batchSpace}
        onOpenChange={(o) => !o && setBatchSpace(null)}
        title="批量改位置"
        description={`将 ${batchSpace?.length || 0} 条资产改到所选位置。`}
        confirmLabel="确认"
        onConfirm={async () => {
          const list = batchSpace || [];
          await Promise.all(
            list.map((r) =>
              api.upsertAsset({
                tag_id: r.tag_id,
                name: r.name,
                space_id: batchSpaceId,
                custodian: r.custodian,
                status: r.status,
                category: r.category,
                serial: r.serial,
              }),
            ),
          );
          toast.push("已更新位置");
          setBatchSpace(null);
          load();
        }}
      >
        <label className="field">位置</label>
        <ChoiceChips
          value={batchSpaceId}
          onChange={setBatchSpaceId}
          options={[{ value: "", label: "未指定" }, ...spaceOpts]}
        />
      </ConfirmDialog>
    </div>
  );
}
