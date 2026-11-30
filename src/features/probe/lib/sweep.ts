import { PROBE_BANDS, PROBE_WINDOW_SECONDS } from "../model/spectrum";
import type { ProbeMode } from "../../../shared/types";

/**
 * 合成探针扫描音：在采样时长内沿频率轴扫过窗口覆盖的频带，
 * 让玩家把“取样”与一段可听的定长频带扫描对应起来。
 */
export function sweepForWindow(
  mode: ProbeMode,
  center: number,
  sampleRate: number,
) {
  const duration = PROBE_WINDOW_SECONDS[mode];
  const n = Math.max(1, Math.floor(duration * sampleRate));
  const data = new Float32Array(n);
  const bands =
    mode === "short"
      ? [center]
      : [center - 1, center, center + 1].filter(
          (b) => b >= 0 && b < PROBE_BANDS.length,
        );
  const lo = PROBE_BANDS[Math.min(...bands)].lo;
  const hi = PROBE_BANDS[Math.max(...bands)].hi;
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const progress = t / duration;
    const freq = lo + (hi - lo) * progress;
    const envelope =
      Math.min(1, t * 40) * Math.max(0, 1 - (t / duration) * 0.9);
    data[i] = Math.sin(2 * Math.PI * freq * t) * envelope * 0.16;
  }
  return { data, duration };
}
