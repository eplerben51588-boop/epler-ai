export function getTransitionState(elapsed, duration, transitionDuration, mode, isLast = false) {
  const safeDuration = Math.max(0, Number(duration) || 0);
  const safeTransition = Math.min(Math.max(0, Number(transitionDuration) || 0), safeDuration / 2);
  if (isLast || mode === "cut" || safeTransition <= 0) return { active: false, progress: 0, mode: "cut" };
  const start = safeDuration - safeTransition;
  const progress = Math.max(0, Math.min(1, ((Number(elapsed) || 0) - start) / safeTransition));
  return { active: progress > 0, progress, mode: ["crossfade", "fade", "wipe"].includes(mode) ? mode : "cut" };
}
