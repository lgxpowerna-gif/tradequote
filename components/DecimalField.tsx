"use client";
import { useState } from "react";

/**
 * Quantity / price field. The typed text (including a leading "0,5") is kept until blur.
 * A controlled number input that treats 0 as empty used to wipe the zero and made decimals impossible to type.
 */
export function DecimalField({ value, onChange, className, testId, label }: {
  value: number;
  onChange: (n: number) => void;
  className?: string;
  testId?: string;
  label?: string;
}) {
  const [text, setText] = useState<string | null>(null);
  const safe = typeof value === "number" && Number.isFinite(value) ? value : 0;
  const shown = text !== null ? text : (safe === 0 ? "" : String(safe));
  return (
    <label className="block sm:contents min-w-0">
      {label ? <span className="sm:hidden text-[10px] uppercase tracking-wide text-slate-400">{label}</span> : null}
      <input
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="next"
        aria-label={label}
        placeholder="0"
        value={shown}
        data-testid={testId}
        className={className}
        onFocus={() => setText(safe === 0 ? "" : String(safe).replace(".", ","))}
        onChange={(e) => {
          const raw = e.target.value.replace(/\s/g, "");
          if (raw !== "" && !/^\d*[.,]?\d{0,2}$/.test(raw)) return;
          setText(raw);
          if (raw === "" || raw === "." || raw === ",") { onChange(0); return; }
          const n = Number(raw.replace(",", "."));
          onChange(Number.isFinite(n) ? n : 0);
        }}
        onBlur={() => setText(null)}
      />
    </label>
  );
}
