import { useEffect, useState } from "react";

/** 空心圆倒计时：与轮询周期同步，结束时闪一下表示数据刷新。 */
export function PollRing({
  periodMs,
  tick,
  title = "数据刷新",
}: {
  periodMs: number;
  /** 每次服务端列表更新时递增，用于重置动画 */
  tick: number;
  title?: string;
}) {
  const [key, setKey] = useState(0);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    setKey((k) => k + 1);
    setFlash(true);
    const t = window.setTimeout(() => setFlash(false), 480);
    return () => window.clearTimeout(t);
  }, [tick]);

  const sec = Math.max(1, Math.round(periodMs / 1000));

  return (
    <span className={`topo-poll-ring${flash ? " flash" : ""}`} title={`${title} · ${sec}s`} aria-label={title}>
      <svg viewBox="0 0 36 36" width="22" height="22" aria-hidden>
        <circle className="topo-poll-track" cx="18" cy="18" r="14" />
        <circle
          key={key}
          className="topo-poll-prog"
          cx="18"
          cy="18"
          r="14"
          style={{ animationDuration: `${periodMs}ms` }}
        />
      </svg>
    </span>
  );
}
