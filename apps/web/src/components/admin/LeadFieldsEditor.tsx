"use client";
import { useState } from "react";
import {
  LEAD_FIELD_PRESETS,
  normalizeLeadFields,
  slugLeadKey,
  type LeadFieldDef,
} from "@/lib/ad-creative";

const DEFAULT_FIELDS: LeadFieldDef[] = [
  { key: "name", label: "Full name", required: true },
  { key: "phone", label: "Mobile number", required: true },
];

export function defaultLeadFields(): LeadFieldDef[] {
  return DEFAULT_FIELDS.map((f) => ({ ...f }));
}

export function parseLeadFieldsState(raw: unknown): LeadFieldDef[] {
  const n = normalizeLeadFields(raw);
  return n.length ? n : defaultLeadFields();
}

/** Toggle presets + add custom labelled fields for LEAD_FORM campaigns. */
export default function LeadFieldsEditor({
  value,
  onChange,
}: {
  value: LeadFieldDef[];
  onChange: (next: LeadFieldDef[]) => void;
}) {
  const [customLabel, setCustomLabel] = useState("");
  const selected = new Set(value.map((f) => f.key));

  function togglePreset(p: LeadFieldDef) {
    if (selected.has(p.key)) {
      if (value.length <= 1) return;
      onChange(value.filter((f) => f.key !== p.key));
      return;
    }
    if (value.length >= 8) return;
    onChange([...value, { ...p }]);
  }

  function setRequired(key: string, required: boolean) {
    onChange(value.map((f) => (f.key === key ? { ...f, required: required || undefined } : f)));
  }

  function setLabel(key: string, label: string) {
    onChange(value.map((f) => (f.key === key ? { ...f, label } : f)));
  }

  function move(key: string, dir: -1 | 1) {
    const i = value.findIndex((f) => f.key === key);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  }

  function remove(key: string) {
    if (value.length <= 1) return;
    onChange(value.filter((f) => f.key !== key));
  }

  function addCustom() {
    const label = customLabel.trim();
    if (!label || value.length >= 8) return;
    let key = slugLeadKey(label);
    const keys = new Set(value.map((f) => f.key));
    if (keys.has(key)) {
      let n = 2;
      while (keys.has(`${key}_${n}`)) n += 1;
      key = `${key}_${n}`;
    }
    onChange([...value, { key, label }]);
    setCustomLabel("");
  }

  return (
    <div className="lead-fields-editor field full">
      <span className="label">Fields to collect</span>
      <p className="help" style={{ marginTop: 0 }}>
        Choose what readers fill in on the full-bleed lead card. Order = form order. Max 8.
      </p>

      <div className="lead-field-presets" role="group" aria-label="Common fields">
        {LEAD_FIELD_PRESETS.map((p) => {
          const on = selected.has(p.key);
          return (
            <button
              key={p.key}
              type="button"
              className={`lead-preset${on ? " on" : ""}`}
              aria-pressed={on}
              onClick={() => togglePreset(p)}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <div className="lead-field-rows">
        {value.map((f, i) => (
          <div key={f.key} className="lead-field-row">
            <span className="lead-field-ord">{i + 1}</span>
            <input
              className="input"
              value={f.label}
              onChange={(e) => setLabel(f.key, e.target.value)}
              aria-label={`Label for ${f.key}`}
              placeholder="Field label shown to reader"
            />
            <label className="lead-field-req">
              <input type="checkbox" checked={!!f.required} onChange={(e) => setRequired(f.key, e.target.checked)} />
              Required
            </label>
            <div className="lead-field-moves">
              <button type="button" className="btn sm" disabled={i === 0} onClick={() => move(f.key, -1)} aria-label="Move up">
                ↑
              </button>
              <button
                type="button"
                className="btn sm"
                disabled={i === value.length - 1}
                onClick={() => move(f.key, 1)}
                aria-label="Move down"
              >
                ↓
              </button>
              <button type="button" className="btn sm danger" disabled={value.length <= 1} onClick={() => remove(f.key)}>
                Remove
              </button>
            </div>
            <span className="lead-field-key muted small">key: {f.key}</span>
          </div>
        ))}
      </div>

      <div className="lead-field-custom">
        <input
          className="input"
          value={customLabel}
          maxLength={40}
          placeholder="Custom field label (e.g. Preferred time)"
          onChange={(e) => setCustomLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addCustom();
            }
          }}
        />
        <button type="button" className="btn sm" disabled={!customLabel.trim() || value.length >= 8} onClick={addCustom}>
          Add custom field
        </button>
      </div>
    </div>
  );
}
