import { useEffect, useRef, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { neutral } from "../lib/calibration";
import type { Adjustments } from "../types/calibration";

type Props = {
  value: Adjustments;
  onChange: (next: Adjustments) => void;
  resolution: number;
  onResolution: (size: number) => void;
};

export function AdjustPanel({ value, onChange, resolution, onResolution }: Props) {
  const [open, setOpen] = useState(false);
  const parent = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (!parent.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);

  return (
    <div
      className="adjust"
      ref={parent}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setOpen(false);
          button.current?.focus();
        }
      }}
    >
      <button ref={button} className="tool" aria-expanded={open} onClick={() => setOpen(!open)}>
        <SlidersHorizontal />
        Adjust
      </button>
      {open && (
        <section className="adjust-panel" aria-label="Image settings">
          <div className="row">
            <h3>Image settings</h3>
            <button
              className="icon"
              aria-label="Close settings"
              onClick={() => {
                setOpen(false);
                button.current?.focus();
              }}
            >
              <X />
            </button>
          </div>
          <label className="row">
            Filter
            <select
              value={value.filter}
              onChange={(event) =>
                onChange({ ...value, filter: event.target.value as Adjustments["filter"] })
              }
            >
              <option value="color">Color</option>
              <option value="grayscale">Grayscale</option>
              <option value="ink">Ink (black &amp; white)</option>
            </select>
          </label>
          {(
            [
              ["threshold", "Ink threshold", 1, 99],
              ["brightness", "Brightness", -50, 50],
              ["contrast", "Contrast", -50, 100],
              ["sharpen", "Sharpen", 0, 100],
            ] as const
          ).map(([control, label, min, max]) =>
            control === "threshold" && value.filter !== "ink" ? null : (
              <label className="slider" key={control}>
                <span className="row">
                  {label}
                  <span>{value[control]}%</span>
                </span>
                <input
                  aria-label={label}
                  type="range"
                  min={min}
                  max={max}
                  value={value[control]}
                  onChange={(event) => onChange({ ...value, [control]: event.target.valueAsNumber })}
                />
              </label>
            ),
          )}
          <label className="row">
            Long edge
            <select value={resolution} onChange={(event) => onResolution(Number(event.target.value))}>
              {[720, 1080, 1440, 1920].map((n) => (
                <option value={n} key={n}>
                  {n} px
                </option>
              ))}
            </select>
          </label>
          <button
            className="tool"
            onClick={() => {
              onChange(neutral);
              onResolution(1440);
            }}
          >
            Reset settings
          </button>
        </section>
      )}
    </div>
  );
}
