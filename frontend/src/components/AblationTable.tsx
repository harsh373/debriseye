import { useState } from "react";

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Layers3,
} from "lucide-react";

import {
  METHODS,
  num,
  pct,
  type Benchmarks,
  type MethodKey,
  type MethodResult,
} from "../lib/benchmarks";

interface Column {
  id: string;
  label: string;
  get: (method: MethodResult) => number | null;
  format: (value: number) => string;
  lower?: boolean;
}

const COLUMNS: Column[] = [
  {
    id: "f1",
    label: "F1",
    get: (m) => m.overall.f1,
    format: (v) => num(v),
  },
  {
    id: "precision",
    label: "Precision",
    get: (m) => m.overall.precision,
    format: (v) => pct(v),
  },
  {
    id: "recall",
    label: "Recall",
    get: (m) => m.overall.recall,
    format: (v) => pct(v),
  },
  {
    id: "low",
    label: "Recall < 3",
    get: (m) =>
      m.by_snr["snr<3"]?.recall ?? null,
    format: (v) => pct(v),
  },
  {
    id: "far",
    label: "Cosmic FAR",
    get: (m) => m.overall.fpr_cosmic,
    format: (v) => pct(v, 2),
    lower: true,
  },
  {
    id: "roc",
    label: "ROC-AUC",
    get: (m) => m.overall.roc_auc,
    format: (v) => num(v),
  },
  {
    id: "pr",
    label: "PR-AUC",
    get: (m) => m.overall.pr_auc,
    format: (v) => num(v),
  },
  {
    id: "ece",
    label: "ECE",
    get: (m) => m.overall.ece,
    format: (v) => num(v),
    lower: true,
  },
  {
    id: "mee",
    label: "MEE (px)",
    get: (m) => m.overall.mee_px,
    format: (v) => num(v, 2),
    lower: true,
  },
  {
    id: "angle",
    label: "Angle error",
    get: (m) => m.overall.angle_deg,
    format: (v) => `${num(v, 2)}°`,
    lower: true,
  },
  {
    id: "latency",
    label: "Latency (ms)",
    get: (m) => m.latency?.total_ms ?? null,
    format: (v) => num(v, 1),
    lower: true,
  },
];

function ComparisonMetric({
  label,
  value,
  lower = false,
}: {
  label: string;
  value: number;
  lower?: boolean;
}) {
  const improved = lower ? value < 0 : value > 0;

  const color =
    value === 0
      ? "var(--text-secondary)"
      : improved
        ? "var(--alert)"
        : "var(--reject)";

  return (
    <div>
      <span>{label}</span>

      <strong style={{ color }}>
        {value > 0 ? "+" : ""}
        {value.toFixed(4)}
      </strong>
    </div>
  );
}

export default function AblationTable({
  data,
}: {
  data: Benchmarks;
}) {
  const [selected, setSelected] =
    useState<MethodKey>("debriseye");

  const [sortId, setSortId] = useState("f1");

  const [descending, setDescending] =
    useState(true);

  const column =
    COLUMNS.find(
      (item) => item.id === sortId,
    ) ?? COLUMNS[0];

  const rows = METHODS.filter(
    (method) => data.methods[method.key],
  ).sort((a, b) => {
    const first = column.get(
      data.methods[a.key],
    );

    const second = column.get(
      data.methods[b.key],
    );

    if (first === null && second === null) {
      return 0;
    }

    if (first === null) return 1;
    if (second === null) return -1;

    return descending
      ? second - first
      : first - second;
  });

  function sortBy(next: Column) {
    if (next.id === sortId) {
      setDescending((previous) => !previous);
    } else {
      setSortId(next.id);
      setDescending(!next.lower);
    }
  }

  function isBest(
    item: Column,
    value: number | null,
  ) {
    if (value === null || !Number.isFinite(value)) {
      return false;
    }

    const values = rows
      .map((row) =>
        item.get(data.methods[row.key]),
      )
      .filter(
        (v): v is number =>
          v !== null && Number.isFinite(v),
      );

    if (!values.length) return false;

    return item.lower
      ? value === Math.min(...values)
      : value === Math.max(...values);
  }

  const full = data.methods.debriseye.overall;

  const current =
    data.methods[selected]?.overall;

  const currentName = METHODS.find(
    (method) => method.key === selected,
  )?.label;

  return (
    <section className="ablation-section">
      <div className="ablation-heading">
        <div>
          <div className="benchmark-section-title">
            <Layers3
              size={19}
              strokeWidth={1.6}
            />

            <h3>Ablations & baselines</h3>
          </div>

          <p>
            Select a method to compare it with
            the complete architecture.
          </p>
        </div>

        <span className="ablation-count">
          {rows.length} methods
        </span>
      </div>

      {current && selected !== "debriseye" && (
        <div className="ablation-comparison page-in">
          <div className="ablation-comparison-title">
            <span>Selected method − full model</span>

            <strong>{currentName}</strong>
          </div>

          <ComparisonMetric
            label="Δ F1"
            value={current.f1 - full.f1}
          />

          <ComparisonMetric
            label="Δ Recall"
            value={current.recall - full.recall}
          />

          <ComparisonMetric
            label="Δ ROC-AUC"
            value={
              current.roc_auc - full.roc_auc
            }
          />

          <ComparisonMetric
            label="Δ ECE"
            value={current.ece - full.ece}
            lower
          />
        </div>
      )}

      <div className="ablation-scroll">
        <table className="ablation-table">
          <thead>
            <tr>
              <th>Method</th>

              {COLUMNS.map((item) => (
                <th
                  key={item.id}
                  aria-sort={
                    sortId === item.id
                      ? descending
                        ? "descending"
                        : "ascending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => sortBy(item)}
                  >
                    {item.label}

                    {sortId === item.id ? (
                      descending ? (
                        <ArrowDown size={12} />
                      ) : (
                        <ArrowUp size={12} />
                      )
                    ) : (
                      <ArrowUpDown
                        size={11}
                        opacity={0.35}
                      />
                    )}
                  </button>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {rows.map((method) => {
              const model =
                data.methods[method.key];

              return (
                <tr
                  key={method.key}
                  data-selected={
                    selected === method.key
                  }
                  onClick={() =>
                    setSelected(method.key)
                  }
                >
                  <td>
                    <button
                      type="button"
                      className="ablation-method"
                      aria-pressed={
                        selected === method.key
                      }
                      onClick={() =>
                        setSelected(method.key)
                      }
                    >
                      <i
                        style={{
                          background: method.color,
                        }}
                      />

                      <div>
                        <strong>
                          {method.label}
                        </strong>

                        <span>
                          {method.kind}
                        </span>
                      </div>
                    </button>
                  </td>

                  {COLUMNS.map((item) => {
                    const value = item.get(model);

                    return (
                      <td
                        key={item.id}
                        data-best={isBest(
                          item,
                          value,
                        )}
                      >
                        {value === null ||
                        !Number.isFinite(value)
                          ? "–"
                          : item.format(value)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="ablation-footnote">
        <span>
          <i />
          Best recorded value
        </span>

        <span>Click headers to sort</span>

        <span>– Unavailable measurement</span>
      </div>
    </section>
  );
}