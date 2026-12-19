export type RuleInput = {
  kind: 'price' | 'percent';
  direction: 'above' | 'below';
  threshold: number;
  cooldownMinutes?: number;
};

export const percentPreset = [
  { kind: 'percent', direction: 'above', threshold: 3 },
  { kind: 'percent', direction: 'below', threshold: 3 },
] as const satisfies readonly RuleInput[];

export const rulesPerSymbol = 10;
export const maxCooldown = 10080;

export function validThreshold(kind: RuleInput['kind'], direction: RuleInput['direction'], value: number) {
  const max = kind === 'price' ? 1_000_000_000 : direction === 'below' ? 100 : 10000;
  return Number.isFinite(value) && value > 0 && value <= max;
}

export function parseRule(input: RuleInput): Required<RuleInput> | null {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(k => !['kind', 'direction', 'threshold', 'cooldownMinutes'].includes(k))) return null;
  const { kind, direction, threshold, cooldownMinutes = 60 } = input;
  if ((kind !== 'price' && kind !== 'percent') || (direction !== 'above' && direction !== 'below') ||
      !validThreshold(kind, direction, threshold) || !Number.isInteger(cooldownMinutes) ||
      cooldownMinutes < 1 || cooldownMinutes > maxCooldown) return null;
  return { kind, direction, threshold, cooldownMinutes };
}
