import { useCallback, useMemo, useRef, useState } from "react";
import type { DraftDevice } from "./types";

const MAX_UNDO = 40;

function clone(list: DraftDevice[]): DraftDevice[] {
  return list.map((d) => ({
    ...d,
    status: { ...(d.status || {}) },
    config: { ...(d.config || {}) },
  }));
}

function sameWire(a: DraftDevice[], b: DraftDevice[]): boolean {
  if (a.length !== b.length) return false;
  const key = (d: DraftDevice) =>
    `${d.id}|${d.host_id || ""}|${d.name}|${d.kind}|${JSON.stringify(d.config || {})}`;
  const sa = [...a].map(key).sort().join("\n");
  const sb = [...b].map(key).sort().join("\n");
  return sa === sb;
}

export function useTopoDraft(initial: DraftDevice[]) {
  const [saved, setSaved] = useState(() => clone(initial));
  const [draft, setDraft] = useState(() => clone(initial));
  const undoRef = useRef<DraftDevice[][]>([]);
  const redoRef = useRef<DraftDevice[][]>([]);
  const [, bump] = useState(0);

  const dirty = useMemo(() => !sameWire(draft, saved), [draft, saved]);
  const canUndo = undoRef.current.length > 0;
  const canRedo = redoRef.current.length > 0;

  const resetFromServer = useCallback((items: DraftDevice[]) => {
    const next = clone(items);
    setSaved(next);
    setDraft(next);
    undoRef.current = [];
    redoRef.current = [];
    bump((n) => n + 1);
  }, []);

  /** 实时量叠在草稿上：不进撤销栈、不标脏（按 id 合并 status/online） */
  const mergeLive = useCallback((items: DraftDevice[]) => {
    setDraft((prev) => {
      const live = new Map(items.map((d) => [d.id, d]));
      return prev.map((d) => {
        const L = live.get(d.id);
        if (!L) return d;
        return {
          ...d,
          status: { ...(L.status || {}) },
          online: L.online,
          quality: L.quality,
          last_seen_at: L.last_seen_at,
          updated_at: L.updated_at,
        };
      });
    });
  }, []);

  const commit = useCallback((mutator: (prev: DraftDevice[]) => DraftDevice[]) => {
    setDraft((prev) => {
      undoRef.current = [...undoRef.current, clone(prev)].slice(-MAX_UNDO);
      redoRef.current = [];
      bump((n) => n + 1);
      return mutator(clone(prev));
    });
  }, []);

  const undo = useCallback(() => {
    const prev = undoRef.current.pop();
    if (!prev) return;
    setDraft((cur) => {
      redoRef.current = [...redoRef.current, clone(cur)].slice(-MAX_UNDO);
      bump((n) => n + 1);
      return prev;
    });
  }, []);

  const redo = useCallback(() => {
    const next = redoRef.current.pop();
    if (!next) return;
    setDraft((cur) => {
      undoRef.current = [...undoRef.current, clone(cur)].slice(-MAX_UNDO);
      bump((n) => n + 1);
      return next;
    });
  }, []);

  const markSaved = useCallback((items?: DraftDevice[]) => {
    setDraft((cur) => {
      const next = items ? clone(items) : clone(cur);
      setSaved(next);
      undoRef.current = [];
      redoRef.current = [];
      bump((n) => n + 1);
      return next;
    });
  }, []);

  return {
    draft,
    saved,
    dirty,
    canUndo,
    canRedo,
    commit,
    undo,
    redo,
    resetFromServer,
    mergeLive,
    markSaved,
  };
}
