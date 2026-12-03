/**
 * ≤7 同级选项用 chip；超过时调用方应改搜索/分组（希克定律）。
 * 禁止用原生 select 承载短选项列表。
 */
export function ChoiceChips({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  ariaLabel?: string;
}) {
  return (
    <div className="choice-chips" role="listbox" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="option"
          aria-selected={value === o.value}
          className={`choice-chip${value === o.value ? " active" : ""}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
