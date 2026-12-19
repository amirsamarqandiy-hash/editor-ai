import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { BEAT } from "./types";

/** Oxirida biroz yaqinlashib, qora rangga so'nadi. */
export function useOutro() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const fade = interpolate(frame, [BEAT.outro, durationInFrames - 1], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return { scale: 1 + fade * 0.08, black: fade };
}
