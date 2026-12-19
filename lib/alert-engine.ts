import { parseRule, type RuleInput } from '@/lib/alert-rules';

// All times are Unix seconds. The caller supplies the instrument's actual
// regular session, including the exchange calendar's holidays and early closes.
type TradingSession = Readonly<{ opensAt: number; closesAt: number }>;
type Quote = Readonly<{ quotedAt: number; price: number; previousClose?: number }>;
type EvaluationRule = Readonly<RuleInput | { kind: 'volume' }>;

// Keep one state per rule version and instrument.
export type AlertEvaluationState = Readonly<{
  quotedAt: number;
  sessionOpenedAt: number;
  previousClose?: number;
  inside: boolean;
  triggeredAt?: number;
}>;

type Decision = {
  status: 'triggered' | 'baseline' | 'no-crossing' | 'cooldown' | 'unsupported' |
    'invalid-rule' | 'market-closed' | 'missing-quote' | 'invalid-quote' |
    'stale-quote' | 'outside-session' | 'out-of-order' | 'invalid-reference';
  state: AlertEvaluationState | null;
};

function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function timestamp(value: number) {
  return Number.isSafeInteger(value) && value > 0;
}

export function evaluateAlert({
  rule, session, quote, now, state = null,
}: {
  rule: EvaluationRule;
  session?: TradingSession | null;
  quote?: Quote | null;
  now: number;
  state?: AlertEvaluationState | null;
}): Decision {
  if (rule.kind === 'volume') return { status: 'unsupported', state };
  const settings = parseRule(rule);
  if (!settings) return { status: 'invalid-rule', state };

  if (!session || !timestamp(now) || !timestamp(session.opensAt) || !timestamp(session.closesAt) ||
      now < session.opensAt || now >= session.closesAt) return { status: 'market-closed', state };
  if (!quote) return { status: 'missing-quote', state };
  const { price, quotedAt } = quote;
  if (!positive(price) || !timestamp(quotedAt) || quotedAt > now) return { status: 'invalid-quote', state };
  if (quotedAt < session.opensAt) return { status: 'outside-session', state };
  if (now - quotedAt > 15 * 60) return { status: 'stale-quote', state };
  if (state && quotedAt <= state.quotedAt) return { status: 'out-of-order', state };

  const { kind, direction, threshold, cooldownMinutes } = settings;
  let boundary = threshold;
  let previousClose: number | undefined;
  if (kind === 'percent') {
    previousClose = quote.previousClose;
    if (!positive(previousClose)) return { status: 'invalid-reference', state };
    const percentOfClose = direction === 'above' ? 100 + threshold : 100 - threshold;
    boundary = previousClose * percentOfClose / 100;
    if (!Number.isFinite(boundary) || (boundary === 0 && percentOfClose > 0)) {
      return { status: 'invalid-reference', state };
    }
  }

  const inside = direction === 'above' ? price < boundary : price > boundary;
  const next = { quotedAt, sessionOpenedAt: session.opensAt, previousClose, inside, triggeredAt: state?.triggeredAt };
  if (!state || state.sessionOpenedAt !== session.opensAt || state.previousClose !== previousClose) {
    return { status: 'baseline', state: next };
  }
  if (!state.inside || inside) return { status: 'no-crossing', state: next };
  if (state.triggeredAt !== undefined && quotedAt - state.triggeredAt < cooldownMinutes * 60) {
    return { status: 'cooldown', state: next };
  }
  return { status: 'triggered', state: { ...next, triggeredAt: quotedAt } };
}
