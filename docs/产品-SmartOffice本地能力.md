# 产品设计：SmartOffice 本地能力闭环

> 目标：补全未完成表面，使 Ingress 工作台能独立完成「管人管物 → 门禁布防 → 告警处理 → 场景拓扑」。  
> 不做第二套模块、不做企微原生、AI 不进开门热路径。详见下文「明确不做」。

## 产品定位

SmartOffice 是 HAOS 上的办公室总管：对人/空间/门/资产/告警做唯一判断，经 MQTT 把意图交给 HA 执行。本轮以**补洞**为主，词汇复用 `spaces` · `scenes` · `scene_devices` · `access_mode` · `grant` · `arm` · `presence` · `AlertBus`。

## 能力蓝图（摘要）

| 能力 | 优先级 | 功能点 |
|------|--------|--------|
| 人员台账 + 访客到期告警 | P0 | `visitor_expiry`；身份筛选；到期不 grant |
| `access_mode` 真正生效 | P0 | `schedule` / `armed_only` 在刷脸路径强制 |
| Embedder 就绪 | P0 | onnx 可加载；否则明确未就绪 |
| 资产 RFID 闭环 | P0 | 台账→白名单→事件→告警可验收 |
| 独立告警页 | P0 | `#/alerts`；总览深链 |
| 场景↔空间绑定 UI | P0 | 创建场景、勾选空间；空状态 CTA |
| 通知 outbox | P1 | `business/notify/outbox` → HA |
| AI 问询/VLM | P1 | 仅离线解释；未配置隐藏 |
| 拓扑可视化增强 | P1 | 只读空间/设备图；侧栏设置 |

## 职能 → 应有功能（完整本地 SmartOffice）

### 1. 人员与资产管理

| 职能 | 产品功能 |
|------|----------|
| 人员台账 | 员工/学员/访客/陌生人；人脸状态；启用停用；允许空间 |
| 访客生命周期 | `valid_until`；即将到期 info 告警；到期自动停用 + warn 告警 |
| 通行权限 | `access_mode`：face / schedule / armed_only / always_open |
| 资产台账 | RFID 标签、保管人、空间、状态、序列号 |
| 资产闭环 | 发布白名单 → 读写器事件 → 异常告警 → 记录页可追溯 |

### 2. 通知系统

| 职能 | 产品功能 |
|------|----------|
| 统一出口 | Addon 只发 MQTT `business/notify/outbox`（含 alert_id/kind/title） |
| HA 侧投递 | HA automation 订阅读出箱，再转通知组/企微/邮件 |
| 工作台 | `#/alerts` 确认闭环；总览 KPI 深链 |

### 3. 办公室行为与 AI 预警

| 职能 | 产品功能 |
|------|----------|
| 行为感知 | presence：占用、滞留、遗留物、陌生人；布防联动 |
| 告警总线 | AlertBus 去抖 + latch；种类：stranger/dwell/leftover/rfid/door/ops/visitor_expiry |
| AI | 仅解释帧/空间（VLM/assist）；**不参与 grant/arm**；未配置则隐藏入口 |

### 4. 现场设备拓扑

| 职能 | 产品功能 |
|------|----------|
| 场景容器 | 创建消防教室等场景；绑定多个空间 |
| 只读拓扑 | 按空间分组展示设备在线状态；点击侧栏设置 |
| 设备登记 | 智能屏/控制器/传感；绑定空间；心跳在线 |
| 不做 | 自由连线编辑器、拖拽布线画布 |

## 明确不做

- Addon 内企微推送（走 MQTT→HA）
- 云端「教师在场」同步进本地 presence
- AI 参与开门 / 改 arm
- 自由连线图编辑器、第二套人员库、收款/排课

## 验收清单

- [ ] 访客到期：维护任务停用并产生 `visitor_expiry` 告警；告警页可见可确认
- [ ] 四种 `access_mode` 在刷脸路径生效（单测 + 手测）
- [ ] `#/alerts` 导航与总览深链
- [ ] 场景可创建、可勾选绑定空间、拓扑按空间分组
- [ ] 告警落库后 MQTT `business/notify/outbox` 有消息（MQTT 开启时）
- [ ] 无云端时本地可运营（人员/资产/门禁/告警/拓扑）
