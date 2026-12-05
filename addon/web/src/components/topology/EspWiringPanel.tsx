import { BOARD_PRESETS, ESP_WIRING, PRESET_CLASSROOM_S3, boardLabel, type DraftDevice } from "./types";

export function EspWiringPanel({
  device,
  onChange,
}: {
  device: DraftDevice;
  onChange: (patch: Partial<DraftDevice>) => void;
}) {
  const cfg = (device.config || {}) as {
    board?: string;
    net?: string;
    preset?: string;
    pins?: Record<string, string>;
  };
  const board = String(cfg.board || "esp32-s3");
  const net = String(cfg.net || (board === "esp32-s3" ? "w5500" : "wifi"));
  const pins = { ...PRESET_CLASSROOM_S3.pins, ...(cfg.pins || {}) };
  const activeBoard = BOARD_PRESETS.find((b) => b.board === board && b.net === net)?.id
    || BOARD_PRESETS.find((b) => b.board === board)?.id
    || "esp32-s3-w5500";

  return (
    <div className="topo-wiring">
      <label className="field">板型</label>
      <div className="choice-chips">
        {BOARD_PRESETS.map((b) => (
          <button
            key={b.id}
            type="button"
            className={`choice-chip${activeBoard === b.id ? " active" : ""}`}
            title={b.note}
            onClick={() =>
              onChange({
                config: {
                  ...(device.config || {}),
                  board: b.board,
                  net: b.net,
                  preset: PRESET_CLASSROOM_S3.id,
                  pins: { ...(cfg.pins || {}), ...PRESET_CLASSROOM_S3.pins },
                },
              })
            }
          >
            {b.label}
          </button>
        ))}
      </div>
      <p className="muted topo-wiring-note">
        当前：{boardLabel({ board, net })}。改板型 / 引脚后需重新烧录，保存不会改写固件。
      </p>

      <div className="topo-wiring-board" aria-label="引脚接线示意">
        <div className="topo-wiring-chip">
          <strong>ESP</strong>
          <span className="muted">{board.toUpperCase()}</span>
        </div>
        <ul className="topo-wiring-list">
          {ESP_WIRING.gpio.map((row) => {
            const assigned =
              row.role === "dht"
                ? pins.dht
                : row.role === "contact"
                  ? pins.contact
                  : row.role === "pir"
                    ? pins.pir || pins.gpio
                    : row.role === "relay"
                      ? pins.relay
                      : row.pin;
            return (
              <li key={row.pin}>
                <span className="topo-wiring-pin mono">{assigned || row.pin}</span>
                <span className="topo-wiring-role">{row.label}</span>
                <span className="muted">{row.note}</span>
              </li>
            );
          })}
        </ul>

        {(net === "w5500" || board === "esp32-s3") && (
          <div className="topo-wiring-net">
            <div className="topo-wiring-chip eth">
              <strong>W5500</strong>
              <span className="muted">以太网模块</span>
            </div>
            <ul className="topo-wiring-list compact">
              {ESP_WIRING.w5500.map((row) => (
                <li key={row.pin}>
                  <span className="topo-wiring-pin mono">{row.pin}</span>
                  <span className="topo-wiring-role">{row.label}</span>
                </li>
              ))}
            </ul>
            <p className="muted">W5500 走 SPI；网线接到门口交换机。ESP32-ETH / C3 换板后网口脚位不同。</p>
          </div>
        )}

        <ul className="topo-wiring-list compact">
          {ESP_WIRING.power.map((row) => (
            <li key={row.pin}>
              <span className="topo-wiring-pin mono">{row.pin}</span>
              <span className="topo-wiring-role">{row.label}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
