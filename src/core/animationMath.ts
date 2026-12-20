import { AnimationEasing, CompositeAnimationSpec } from './types';

export function applyEasing(t: number, easing: AnimationEasing): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'EaseInOut':
      return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    case 'EaseOutCubic':
      return 1 - Math.pow(1 - x, 3);
    case 'EaseOutBack': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
    }
    default:
      return x;
  }
}

export interface AnimatedTransformDelta {
  dx: number;
  dy: number;
  scaleMulX: number;
  scaleMulY: number;
  dAngle: number;
}

export function evaluateSubPartAnimations(
  subPartIndex: number,
  animations: CompositeAnimationSpec[],
  progress01: number,
  elapsedSec: number
): AnimatedTransformDelta {
  let dx = 0;
  let dy = 0;
  let scaleMulX = 1;
  let scaleMulY = 1;
  let dAngle = 0;

  for (const anim of animations) {
    if (anim.targetSubPartIndex !== -1 && anim.targetSubPartIndex !== subPartIndex) continue;

    if (anim.type === 'Pulse') {
      const phase = anim.trigger === 'Loop' ? elapsedSec : progress01 * anim.durationSeconds;
      const wave = Math.sin((phase / Math.max(0.15, anim.durationSeconds)) * Math.PI * 2);
      const amp = anim.pulseAmplitude || 0.08;
      scaleMulX *= 1 + wave * amp;
      scaleMulY *= 1 + wave * amp;
      continue;
    }

    const effective = anim.startDeployed ? 1 - progress01 : progress01;
    const eased = applyEasing(effective, anim.easing);

    if (anim.type === 'Extend') {
      dx += anim.extendOffset.x * eased;
      dy += anim.extendOffset.y * eased;
    } else if (anim.type === 'Grow') {
      const sx = anim.fromScale.x + (anim.toScale.x - anim.fromScale.x) * eased;
      const sy = anim.fromScale.y + (anim.toScale.y - anim.fromScale.y) * eased;
      scaleMulX *= sx;
      scaleMulY *= sy;
    } else if (anim.type === 'Rotate') {
      dAngle += anim.rotateDegrees * eased;
    }
  }

  return { dx, dy, scaleMulX, scaleMulY, dAngle };
}
