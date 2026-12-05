/** 将 API / 浏览器原始错误转成可操作的中文提示（不改业务语义）。 */

const REASON_ZH: Record<string, string> = {
  mqtt_unavailable: "门禁总线未连接（MQTT 关闭或不可用）",
  publish_failed: "开门指令发送失败，请检查 MQTT / HA 链路",
  empty_needs_force: "白名单为空，需确认后强制发布",
  ai_not_configured: "AI 未配置，请到设置填写接口",
  not_found: "未找到该资源",
  staff_admin_required: "需要管理员权限",
  admin_required: "需要管理员权限",
  ha_auth_required: "未通过 HA 鉴权：请从 Home Assistant 侧边栏打开 SmartOffice，或在插件选项开启「局域网鉴权」",
  ha_auth_request: "未通过 HA 鉴权：请从 Home Assistant 侧边栏打开 SmartOffice，或在插件选项开启「局域网鉴权」",
  unauthorized: "未登录或凭证失效",
  request_failed: "请求失败",
  rate_limited: "请求过于频繁，请稍后再试",
  no_valid_face: "未检测到有效人脸",
  space_restricted: "该空间不允许通行",
  disk_full: "磁盘已满，无法继续写入",
  bad_image: "图片无效",
  too_large_or_empty: "文件过大或为空",
  embed_fail: "人脸特征提取失败",
};

const HTTP_ZH: Record<number, string> = {
  400: "请求无效",
  401: "未登录或凭证失效",
  403: "没有权限",
  404: "接口或资源不存在",
  408: "请求超时",
  429: "请求过于频繁",
  500: "服务内部错误",
  502: "网关错误，服务可能未启动",
  503: "服务暂不可用",
  504: "网关超时",
};

function looksNetwork(msg: string): boolean {
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed|econnrefused|enotfound|err_connection/i.test(
    msg,
  );
}

export function humanizeError(err: unknown, status?: number): string {
  if (typeof err === "string" && err.trim()) {
    const raw = err.trim();
    if (REASON_ZH[raw]) return REASON_ZH[raw];
    if (looksNetwork(raw)) {
      return !navigator.onLine
        ? "网络已断开，请检查连接后重试"
        : "无法连接 SmartOffice 服务（网络、跨域或插件未启动），请确认 API 地址";
    }
    if (/^internal server error$/i.test(raw)) return HTTP_ZH[500];
    if (/^not found$/i.test(raw)) return HTTP_ZH[404];
    if (/^forbidden$/i.test(raw)) return HTTP_ZH[403];
    if (/^unauthorized$/i.test(raw)) return HTTP_ZH[401];
    if (/^bad gateway$/i.test(raw)) return HTTP_ZH[502];
    if (/^service unavailable$/i.test(raw)) return HTTP_ZH[503];
    if (/^gateway timeout$/i.test(raw)) return HTTP_ZH[504];
    return raw;
  }

  if (err instanceof Error) return humanizeError(err.message, status);

  if (status && HTTP_ZH[status]) return HTTP_ZH[status];
  return "操作失败，请稍后重试";
}
