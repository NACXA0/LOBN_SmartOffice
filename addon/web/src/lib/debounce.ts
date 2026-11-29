/** 防抖：用于检索输入，避免每键击打 API / 重算表格。 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function debounce<T extends (...args: any[]) => void>(fn: T, ms: number) {
  let t: number | undefined;
  const wrapped = (...args: Parameters<T>) => {
    if (t) window.clearTimeout(t);
    t = window.setTimeout(() => fn(...args), ms);
  };
  wrapped.cancel = () => {
    if (t) window.clearTimeout(t);
  };
  return wrapped;
}

/** 节流：用于滚动/拖拽/轮询触发。 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function throttle<T extends (...args: any[]) => void>(fn: T, ms: number) {
  let last = 0;
  let pending: number | undefined;
  return (...args: Parameters<T>) => {
    const now = Date.now();
    const run = () => {
      last = Date.now();
      fn(...args);
    };
    if (now - last >= ms) {
      if (pending) window.clearTimeout(pending);
      run();
      return;
    }
    if (pending) window.clearTimeout(pending);
    pending = window.setTimeout(run, ms - (now - last));
  };
}
