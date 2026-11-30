export interface Point {
  x: number;
  y: number;
}
export type Material = "plaster" | "curtain" | "glass" | "wood";
export type ItemKind = "radio" | "clock" | "toy" | "jar";
export type ProbeMode = "short" | "long";
export interface ProbeContributor {
  sourceId: string;
  kind: ItemKind;
  energy: number;
}
export interface ProbeBandObservation {
  band: number;
  present: boolean;
  energy: number;
  mixed: boolean;
  labelKinds: ItemKind[];
  contributors: ProbeContributor[];
  sampleId: string;
  replaced: boolean;
}
export interface ProbeSample {
  id: string;
  time: number;
  mode: ProbeMode;
  center: number;
  bands: number[];
  position: Point;
  observations: ProbeBandObservation[];
}
export interface ProbeState {
  chargesTotal: number;
  chargesUsed: number;
  samples: ProbeSample[];
  retained: ProbeBandObservation[];
}
export interface Wall {
  id: string;
  a: Point;
  b: Point;
  material: Material;
  door: boolean;
  open: boolean;
}
export interface SoundSource {
  id: string;
  name: string;
  kind: ItemKind;
  position: Point;
  radius: number;
  interval: number;
  duration: number;
  phase: number;
  active: boolean;
  found: boolean;
  color: string;
  pitch: number;
  volume: number;
}
export interface Room {
  id: string;
  name: string;
  width: number;
  height: number;
  walls: Wall[];
  sources: SoundSource[];
  listener: Point;
  heading: number;
}
export interface Challenge {
  id: string;
  title: string;
  roomId: string;
  targetIds: string[];
  timeLimit: number;
  hintAfter: number;
  seed: number;
}
export interface SearchEvent {
  id: string;
  type: "move" | "turn" | "sound" | "found" | "hint" | "probe";
  time: number;
  position: Point;
  heading: number;
  sourceId?: string;
  detail: string;
}
export interface SearchSession {
  id: string;
  challengeId: string;
  startedAt: number;
  endedAt: number | null;
  events: SearchEvent[];
  foundIds: string[];
  status: "active" | "won" | "timeout" | "abandoned";
  probe?: ProbeState;
}
export interface GameDocument {
  version: 1;
  rooms: Room[];
  challenges: Challenge[];
}
