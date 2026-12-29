export type SpringConfig = {
  stiffness?: number;
  damping?: number;
  mass?: number;
  restDelta?: number;
  restSpeed?: number;
  onUpdate: (value: number) => void;
  onRest?: () => void;
};

/**
 * A tiny damped spring integrator for interruptible height/value motion.
 * Velocity is in units per second. The returned function cancels the flight.
 */
export function animateSpring(
  from: number,
  velocity: number,
  to: number,
  config: SpringConfig,
): () => void {
  const stiffness = config.stiffness ?? 420;
  const damping = config.damping ?? 42;
  const mass = config.mass ?? 1;
  const restDelta = config.restDelta ?? 0.4;
  const restSpeed = config.restSpeed ?? 2;

  let value = from;
  let currentVelocity = velocity;
  let last = performance.now();
  let frame = 0;
  let cancelled = false;

  if (Math.abs(from - to) <= restDelta && Math.abs(velocity) <= restSpeed) {
    config.onUpdate(to);
    config.onRest?.();
    return () => {};
  }

  function step(now: number) {
    if (cancelled) return;
    const elapsed = Math.min(Math.max(now - last, 0), 64) / 1000;
    last = now;
    // Sub-step so stiff springs stay stable even when a frame runs long.
    const steps = Math.max(1, Math.ceil(elapsed / 0.004));
    const h = elapsed / steps;
    for (let i = 0; i < steps; i += 1) {
      const acceleration = (-stiffness * (value - to) - damping * currentVelocity) / mass;
      currentVelocity += acceleration * h;
      value += currentVelocity * h;
    }
    const settled = Math.abs(value - to) <= restDelta && Math.abs(currentVelocity) <= restSpeed;
    config.onUpdate(settled ? to : value);
    if (settled) {
      config.onRest?.();
      return;
    }
    frame = requestAnimationFrame(step);
  }

  frame = requestAnimationFrame(step);
  return () => {
    cancelled = true;
    cancelAnimationFrame(frame);
  };
}

/** iOS-style rubber band resistance for overscroll past a boundary. */
export function rubberBand(overshoot: number, dimension: number, constant = 0.55): number {
  if (overshoot <= 0 || dimension <= 0) return 0;
  return (1 - 1 / ((overshoot * constant) / dimension + 1)) * dimension;
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
