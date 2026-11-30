import type { ProbeState, Room } from "../../../shared/types";
import {
  assessLabels,
  BAND_COUNT,
  PROBE_BANDS,
  verdictFromEvidence,
} from "../model/spectrum";

const STATUS_LABEL: Record<string, string> = {
  identified: "可以确定",
  ambiguous: "存在混淆，无法二选一",
  insufficient: "证据不足，无法确定",
  contradiction: "证据互相矛盾",
};

/**
 * 结算核对：只读取真实保留下来的样本（retained），
 * 不能确定时给出候选集合的共同解释，不替玩家猜一个物件。
 */
export function ProbeVerdictPanel({
  probe,
  room,
}: {
  probe: ProbeState | undefined;
  room: Room;
}) {
  if (!probe || probe.samples.length === 0) {
    return (
      <div className="probe-verdict">
        <div className="probe-subhead">
          <span>探针核对</span>
        </div>
        <p className="caption">本局没有保留任何探针样本，无法做频带核对。</p>
      </div>
    );
  }
  const verdict = verdictFromEvidence(probe);
  const assessments = assessLabels(probe);
  return (
    <div className="probe-verdict">
      <div className="probe-subhead">
        <span>探针核对 · 按真实保留样本</span>
        <small>
          {probe.chargesUsed}/{probe.chargesTotal} 格电 · {probe.samples.length}{" "}
          支样本
        </small>
      </div>

      <div className="verdict-band-track">
        {Array.from({ length: BAND_COUNT }, (_, band) => {
          const observation = probe.retained.find((o) => o.band === band);
          return (
            <div className="verdict-band" key={band}>
              <span className="mono">B{band}</span>
              <i
                className={
                  !observation
                    ? "unknown"
                    : !observation.present
                      ? "empty"
                      : observation.mixed
                        ? "mixed"
                        : "hit"
                }
              />
              <small>
                {!observation
                  ? "未采"
                  : !observation.present
                    ? "空采样"
                    : observation.mixed
                      ? `混合 ${observation.contributors
                          .map((c) => room.sources.find((s) => s.id === c.sourceId)?.name ?? c.kind)
                          .join("＋")}`
                      : room.sources.find(
                            (s) => s.id === observation.contributors[0]?.sourceId,
                          )?.name ?? "单一信号"}
              </small>
            </div>
          );
        })}
      </div>

      <div className={`verdict-banner status-${verdict.status}`}>
        <b>{STATUS_LABEL[verdict.status]}</b>
        <p>{verdict.explanation}</p>
      </div>

      <div className="verdict-labels">
        {assessments.map((a) => (
          <div key={a.kind} className={`label-row verdict-${a.verdict}`}>
            <b>{a.name}</b>
            <small>
              {a.verdict === "excluded"
                ? `已排除：B${a.contradicting.join("、B")} 为空采样`
                : a.verdict === "identified"
                  ? `候选：B${a.covered.join("、B")} 已覆盖`
                  : `候选：缺 B${a.missing.join("、B")}`}
            </small>
          </div>
        ))}
      </div>

      <p className="caption verdict-note">
        频段说明：{PROBE_BANDS.map((b) => b.label).join(" / ")}。结论仅依据局内保留的样本，
        混合频带不做单一归属推断。
      </p>
    </div>
  );
}
