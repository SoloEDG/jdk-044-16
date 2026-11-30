import { useMemo, useState } from "react";
import type { ProbeMode, SearchSession } from "../../../shared/types";
import {
  assessLabels,
  BAND_COUNT,
  chargesLeft,
  ITEM_PROFILES,
  planGaps,
  PROBE_BANDS,
  PROBE_CHARGES,
  PROBE_WINDOW_SECONDS,
  windowBands,
} from "../model/spectrum";
import "./probe.css";

const VERDICT_TEXT: Record<string, string> = {
  identified: "可锁定",
  possible: "待取证",
  missing: "证据不足",
  excluded: "可排除",
};

export function ProbePanel({
  session,
  onCapture,
  disabled,
}: {
  session: SearchSession | null;
  onCapture: (mode: ProbeMode, center: number) => void;
  disabled: boolean;
}) {
  const [mode, setMode] = useState<ProbeMode>("short");
  const [center, setCenter] = useState(2);
  const probe = session?.probe;
  const left = probe ? chargesLeft(probe) : PROBE_CHARGES;
  const assessments = useMemo(
    () => (probe ? assessLabels(probe) : []),
    [probe],
  );
  const gaps = useMemo(
    () => (probe ? planGaps(probe, center) : []),
    [probe, center],
  );
  const planned = windowBands(mode, center);
  const capturing = disabled || !probe || left <= 0;

  return (
    <section className="card probe-card">
      <div className="card-heading">
        <div>
          <div className="eyebrow">定量取样 / PROBE</div>
          <h2>频带取样探针</h2>
        </div>
        <span className="probe-battery" aria-label={`剩余电量 ${left} 格`}>
          {Array.from({ length: PROBE_CHARGES }, (_, i) => (
            <i key={i} className={i < left ? "charged" : "spent"} />
          ))}
          <b>{left}</b>
        </span>
      </div>

      <p className="caption probe-intro">
        对刚才没听清的短音，可在当前位置采一支定长频带样本。每次采样耗 1
        格电；新样本会覆盖同频带的旧读数。
      </p>

      <div className="probe-mode">
        {(["short", "long"] as const).map((m) => (
          <button
            key={m}
            className={mode === m ? "probe-mode-btn active" : "probe-mode-btn"}
            onClick={() => setMode(m)}
            disabled={disabled}
          >
            <b>{m === "short" ? "短采样" : "长采样"}</b>
            <small>
              {PROBE_WINDOW_SECONDS[m]}s ·{" "}
              {m === "short" ? "中心 1 段" : "中心 ±1 共 3 段"}
            </small>
          </button>
        ))}
      </div>

      <div className="probe-band-picker">
        <span className="caption">中心频带</span>
        <div>
          {PROBE_BANDS.map((band, i) => (
            <button
              key={band.label}
              className={
                center === i
                  ? "band-chip selected"
                  : planned.includes(i)
                    ? "band-chip in-window"
                    : "band-chip"
              }
              disabled={disabled}
              onClick={() => setCenter(i)}
              title={band.label}
            >
              B{i}
            </button>
          ))}
        </div>
      </div>

      <button
        className="probe-capture"
        disabled={capturing}
        onClick={() => onCapture(mode, center)}
      >
        {!probe
          ? "开始挑战后启用探针"
          : left <= 0
            ? "探针电量已耗尽"
            : `◎ 在当前位置取样（覆盖 B${planned.join("、B")}）`}
      </button>

      <div className="probe-retained">
        <div className="probe-subhead">
          <span>手头保留的样本</span>
          <small>{probe?.samples.length ?? 0} 支样本</small>
        </div>
        {!probe || probe.retained.length === 0 ? (
          <p className="caption probe-empty">尚无样本，频带轴为空。</p>
        ) : (
          <div className="band-track">
            {Array.from({ length: BAND_COUNT }, (_, band) => {
              const observation = probe.retained.find(
                (o) => o.band === band,
              );
              return (
                <div className="band-cell" key={band}>
                  <span className="mono">B{band}</span>
                  <div
                    className={
                      observation
                        ? observation.present
                          ? observation.mixed
                            ? "band-bar mixed"
                            : "band-bar hit"
                          : "band-bar empty"
                        : "band-bar unknown"
                    }
                    style={{
                      height: observation?.present
                        ? `${Math.max(12, Math.round(observation.energy * 100))}%`
                        : undefined,
                    }}
                    title={PROBE_BANDS[band].label}
                  />
                  <small>
                    {!observation
                      ? "未采"
                      : !observation.present
                        ? "空"
                        : observation.mixed
                          ? `混合×${observation.contributors.length}`
                          : "单一"}
                  </small>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {probe && probe.retained.some((o) => o.mixed) && (
        <p className="probe-ambiguity" role="status">
          ⚠ 重叠频带保留混淆范围：
          {probe.retained
            .filter((o) => o.mixed)
            .map(
              (o) =>
                `B${o.band}（${o.labelKinds
                  .map((k) => ITEM_PROFILES[k].name)
                  .join(" / ")} 同时命中）`,
            )
            .join("；")}
        </p>
      )}
      {probe && probe.retained.some((o) => o.replaced) && (
        <p className="probe-overwrite caption">
          ↻ 已发生覆盖：
          {probe.retained
            .filter((o) => o.replaced)
            .map((o) => `B${o.band}`)
            .join("、")}{" "}
          的旧样本被新读数替换。
        </p>
      )}

      <div className="probe-labels">
        <div className="probe-subhead">
          <span>证据能排除 / 锁定哪些标签</span>
        </div>
        {assessments.length === 0 ? (
          <p className="caption probe-empty">取样后此处会列出每个标签的判断。</p>
        ) : (
          assessments.map((a) => (
            <div
              key={a.kind}
              className={`label-row verdict-${a.verdict}`}
            >
              <span className="label-verdict">{VERDICT_TEXT[a.verdict]}</span>
              <b>{a.name}</b>
              <small>
                {a.verdict === "excluded"
                  ? `B${a.contradicting.join("、B")} 采样为空，特征矛盾`
                  : a.verdict === "identified"
                    ? `B${a.covered.join("、B")} 整组特征已覆盖`
                    : a.missing.length
                      ? `仍缺 B${a.missing.join("、B")}`
                      : "全部特征均有命中"}
              </small>
            </div>
          ))
        )}
      </div>

      <div className="probe-plan">
        <div className="probe-subhead">
          <span>取证方案对比 · 中心 B{center}</span>
        </div>
        {gaps.length === 0 ? (
          <p className="caption probe-empty">取样后显示两种方案各还缺哪段。</p>
        ) : (
          gaps.map((g) => (
            <div className="plan-row" key={g.kind}>
              <b>{g.name}</b>
              <div>
                <small>
                  一次长采样
                  {g.missingAfterLong.length
                    ? `：还缺 B${g.missingAfterLong.join("、B")}`
                    : "：特征可凑齐"}
                </small>
                <small>
                  两次分采样
                  {g.missingAfterTwoShorts.length
                    ? `：还缺 B${g.missingAfterTwoShorts.join("、B")}`
                    : "：特征可凑齐"}
                </small>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
