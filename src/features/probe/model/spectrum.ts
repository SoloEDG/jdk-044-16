import type {
  ItemKind,
  Point,
  ProbeBandObservation,
  ProbeContributor,
  ProbeMode,
  ProbeSample,
  ProbeState,
  Room,
  SoundSource,
} from "../../../shared/types";
import { listenAt } from "../../rooms";

/** 探针总电量：一次采样消耗一格。 */
export const PROBE_CHARGES = 4;
/** 定长样本时长（秒）：短窗只取中心频带，长窗取中心 ±1 共三段。 */
export const PROBE_WINDOW_SECONDS: Record<ProbeMode, number> = {
  short: 0.6,
  long: 1.4,
};
/** 定长频带：等宽 180Hz，覆盖 200–1100Hz。 */
export const PROBE_BANDS: { lo: number; hi: number; label: string }[] = [
  { lo: 200, hi: 380, label: "B0 · 200–380Hz" },
  { lo: 380, hi: 560, label: "B1 · 380–560Hz" },
  { lo: 560, hi: 740, label: "B2 · 560–740Hz" },
  { lo: 740, hi: 920, label: "B3 · 740–920Hz" },
  { lo: 920, hi: 1100, label: "B4 · 920–1100Hz" },
];
export const BAND_COUNT = PROBE_BANDS.length;
/** 能量低于该阈值视为该频带没有可报告的信号。 */
export const ENERGY_FLOOR = 0.03;

/** 每件物品“规定的整组特征频带”，最终提交需要共同覆盖。 */
export interface ItemProfile {
  kind: ItemKind;
  name: string;
  requiredBands: number[];
  /** 该物品在各频带的典型能量权重，用于合成探针读数。 */
  weights: number[];
}

export const ITEM_PROFILES: Record<ItemKind, ItemProfile> = {
  radio: {
    kind: "radio",
    name: "旧收音机",
    requiredBands: [0, 1, 2],
    weights: [0.9, 0.55, 0.3, 0, 0],
  },
  clock: {
    kind: "clock",
    name: "黄铜钟",
    requiredBands: [2, 3, 4],
    weights: [0, 0, 0.25, 0.6, 0.95],
  },
  toy: {
    kind: "toy",
    name: "发条玩具",
    requiredBands: [0, 1, 2, 3],
    weights: [0.7, 0.75, 0.6, 0.45, 0],
  },
  jar: {
    kind: "jar",
    name: "玻璃罐",
    requiredBands: [1, 2],
    weights: [0, 0.75, 0.55, 0, 0],
  },
};

export const ITEM_KINDS: ItemKind[] = ["radio", "clock", "toy", "jar"];

/**
 * 某个声源在指定频带对当前位置贡献的能量（复用声学遮挡 / 距离模型）。
 * 物品的频谱签名由 ITEM_PROFILES 的权重定义：可听距离内，
 * 其整组特征频带都会按典型权重出现在探针读数里。
 */
function sourceEnergyAt(
  room: Room,
  source: SoundSource,
  listener: Point,
  band: number,
): number {
  const sample = listenAt(room, source, listener, room.heading);
  if (!sample.heard) return 0;
  const profile = ITEM_PROFILES[source.kind];
  return sample.gain * (profile.weights[band] || 0);
}

/** 在当前位置对单个频带取样；多声源同时越阈时保留完整混淆范围。 */
export function observeBand(
  room: Room,
  listener: Point,
  band: number,
  sampleId: string,
  replaced: boolean,
): ProbeBandObservation {
  const contributors: ProbeContributor[] = room.sources
    .filter((s) => s.active && !s.found)
    .map((s) => ({
      sourceId: s.id,
      kind: s.kind,
      energy: sourceEnergyAt(room, s, listener, band),
    }))
    .filter((c) => c.energy >= ENERGY_FLOOR)
    .sort((a, b) => b.energy - a.energy);
  const present = contributors.length > 0;
  const labelKinds = [...new Set(contributors.map((c) => c.kind))];
  return {
    band,
    present,
    energy: present
      ? Math.min(1, contributors.reduce((sum, c) => sum + c.energy, 0))
      : 0,
    // 同段采样同时包含两件物品的重叠频带时，必须保留混淆范围。
    mixed: contributors.length >= 2,
    labelKinds,
    contributors,
    sampleId,
    replaced,
  };
}

/** 采样窗覆盖的频带：短窗只取中心，长窗取中心 ±1（到边界截断）。 */
export function windowBands(mode: ProbeMode, center: number): number[] {
  const centerBand = Math.max(0, Math.min(BAND_COUNT - 1, center));
  if (mode === "short") return [centerBand];
  return [centerBand - 1, centerBand, centerBand + 1].filter(
    (b) => b >= 0 && b < BAND_COUNT,
  );
}

export function createProbeState(): ProbeState {
  return {
    chargesTotal: PROBE_CHARGES,
    chargesUsed: 0,
    samples: [],
    retained: [],
  };
}

/** 在当前位置采一支定长样本，并把新读数覆盖到已保留频带上。 */
export function captureSample(
  room: Room,
  probe: ProbeState,
  mode: ProbeMode,
  center: number,
  time: number,
): { state: ProbeState; sample: ProbeSample } {
  if (probe.chargesUsed >= probe.chargesTotal)
    throw new Error("探针电量不足，无法继续采样");
  const id = crypto.randomUUID();
  const retainedByBand = new Map(probe.retained.map((o) => [o.band, o]));
  const observations = windowBands(mode, center).map((band) => {
    const replaced = retainedByBand.has(band);
    const observation = observeBand(
      room,
      room.listener,
      band,
      id,
      replaced,
    );
    retainedByBand.set(band, observation);
    return observation;
  });
  const sample: ProbeSample = {
    id,
    time,
    mode,
    center,
    bands: observations.map((o) => o.band),
    position: { ...room.listener },
    observations,
  };
  return {
    sample,
    state: {
      ...probe,
      chargesUsed: probe.chargesUsed + 1,
      samples: [...probe.samples, sample],
      retained: [...retainedByBand.values()].sort((a, b) => a.band - b.band),
    },
  };
}

export function chargesLeft(probe: ProbeState): number {
  return probe.chargesTotal - probe.chargesUsed;
}

export function retainedObservation(
  probe: ProbeState,
  band: number,
): ProbeBandObservation | undefined {
  return probe.retained.find((o) => o.band === band);
}

export type LabelVerdict =
  | "identified"
  | "possible"
  | "missing"
  | "excluded";

export interface LabelAssessment {
  kind: ItemKind;
  name: string;
  verdict: LabelVerdict;
  covered: number[];
  missing: number[];
  /** 与该标签特征矛盾的频带（采样为空、但标签要求有特征）。 */
  contradicting: number[];
}

/** 用手头真实保留的证据评估每个标签：能排除、能锁定、还是仍缺证据。 */
export function assessLabels(probe: ProbeState): LabelAssessment[] {
  return ITEM_KINDS.map((kind) => {
    const profile = ITEM_PROFILES[kind];
    const covered: number[] = [];
    const missing: number[] = [];
    const contradicting: number[] = [];
    for (const band of profile.requiredBands) {
      const observation = retainedObservation(probe, band);
      if (observation && observation.present) covered.push(band);
      else if (observation && !observation.present) contradicting.push(band);
      else missing.push(band);
    }
    const verdict: LabelVerdict = contradicting.length
      ? "excluded"
      : covered.length === profile.requiredBands.length
        ? "identified"
        : missing.length
          ? "missing"
          : "possible";
    return {
      kind,
      name: profile.name,
      verdict,
      covered,
      missing,
      contradicting,
    };
  });
}

export type ProbeVerdictStatus =
  | "identified"
  | "ambiguous"
  | "insufficient"
  | "contradiction";

export interface ProbeVerdict {
  status: ProbeVerdictStatus;
  candidates: LabelAssessment[];
  explanation: string;
}

/**
 * 结算核对：只依据真实保留的样本给出结论。
 * 无法唯一确定时给出候选集合的共同解释，绝不替玩家猜一个物件。
 */
export function verdictFromEvidence(probe: ProbeState): ProbeVerdict {
  const assessments = assessLabels(probe);
  const candidates = assessments.filter((a) => a.verdict !== "excluded");
  if (candidates.length === 0) {
    return {
      status: "contradiction",
      candidates: [],
      explanation:
        "所有标签的规定特征频带都出现了空采样，现有样本无法支撑任何物件，建议重新取证。",
    };
  }
  const identified = candidates.filter((a) => a.verdict === "identified");
  if (identified.length === 1) {
    const only = identified[0];
    const mixedBands = probe.retained
      .filter((o) => o.present && o.mixed && only.covered.includes(o.band))
      .map((o) => o.band);
    return {
      status: "identified",
      candidates: [only],
      explanation: mixedBands.length
        ? `${only.name} 的整组特征频带（${only.covered
            .map((b) => `B${b}`)
            .join("、")}）均已覆盖，但 ${mixedBands
            .map((b) => `B${b}`)
            .join("、")} 为多声源混合段，归属仍以该候选的共同解释为准。`
        : `${only.name} 的整组特征频带（${only.covered
            .map((b) => `B${b}`)
            .join("、")}）已由保留样本共同覆盖，可以确定。`,
    };
  }
  if (identified.length > 1) {
    return {
      status: "ambiguous",
      candidates: identified,
      explanation: `多个标签的整组特征都被现有样本覆盖且无法区分：${identified
        .map((a) => a.name)
        .join("、")}。重叠频带保留了混淆范围，不能替玩家选定其中一个。`,
    };
  }
  return {
    status: "insufficient",
    candidates,
    explanation: `证据尚不能确定物件。共同可解释的候选为：${candidates
      .map((a) => {
        const gap = a.missing.length
          ? `，仍缺 ${a.missing.map((b) => `B${b}`).join("、")}`
          : "";
        return `${a.name}${gap}`;
      })
      .join("；")}。`,
  };
}

export interface StrategyGap {
  kind: ItemKind;
  name: string;
  missingAfterLong: number[];
  missingAfterTwoShorts: number[];
}

/**
 * 预演两种取证方案对每个仍可能的标签各还缺哪段：
 * 一次长采样（中心 ±1）对比两次分采样（中心两侧各一支短窗）。
 */
export function planGaps(probe: ProbeState, center: number): StrategyGap[] {
  const longBands = new Set(windowBands("long", center));
  const shortBands = new Set(
    [center - 1, center + 1].filter((b) => b >= 0 && b < BAND_COUNT),
  );
  const hasEvidence = (band: number, planned: Set<number>) => {
    if (planned.has(band)) return true;
    const observation = retainedObservation(probe, band);
    return Boolean(observation && observation.present);
  };
  return assessLabels(probe)
    .filter((a) => a.verdict !== "excluded")
    .map((a) => {
      const profile = ITEM_PROFILES[a.kind];
      return {
        kind: a.kind,
        name: a.name,
        missingAfterLong: profile.requiredBands.filter(
          (b) => !hasEvidence(b, longBands),
        ),
        missingAfterTwoShorts: profile.requiredBands.filter(
          (b) => !hasEvidence(b, shortBands),
        ),
      };
    });
}
