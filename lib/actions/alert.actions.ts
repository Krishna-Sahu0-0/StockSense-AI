'use server';

import { revalidatePath } from 'next/cache';
import { Alert, type AlertRecord } from '@/database/models/alert.model';
import { Watchlist } from '@/database/models/watchlist.model';
import { normalizeSymbol, requireOwner } from '@/lib/access';
import { parseRule, rulesPerSymbol, type RuleInput } from '@/lib/alert-rules';
import { WriteTrace } from '@/lib/alert-store';
import { safeError } from '@/lib/safe-error';

function view(row: AlertRecord & { _id: unknown }) {
  const { symbol, kind, direction, threshold, state, cooldownMinutes, version, createdAt, updatedAt } = row;
  return { id: String(row._id), symbol, kind, direction, threshold, state, cooldownMinutes,
    version, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}

function failure(code: 'INVALID_INPUT' | 'STALE_OR_MISSING' | 'NOT_WATCHED' | 'LIMIT' | 'CONFLICT') {
  return { ok: false, code } as const;
}

export async function listAlerts(input?: string) {
  const userId = await requireOwner('read');
  const symbol = normalizeSymbol(input);
  if (input !== undefined && !symbol) throw safeError('alert.list', 'INVALID_INPUT');
  try {
    const rows = await Alert.find(symbol ? { userId, symbol } : { userId }).sort({ _id: 1 }).lean();
    return rows.map(view);
  } catch {
    throw safeError('alert.list', 'READ_FAILED');
  }
}

type Change =
  | { op: 'create'; symbol: string; rule: RuleInput }
  | { op: 'update'; id: string; version: number; rule: RuleInput }
  | { op: 'pause' | 'resume' | 'delete'; id: string; version: number };

async function change(request: Change) {
  const userId = await requireOwner('alerts');
  const rule = 'rule' in request ? parseRule(request.rule) : null;
  if ('rule' in request && !rule) return failure('INVALID_INPUT');
  if (request.op !== 'create' && (typeof request.id !== 'string' || !/^[a-f0-9]{24}$/.test(request.id) ||
      !Number.isSafeInteger(request.version) || request.version < 1)) return failure('INVALID_INPUT');

  const trace = new WriteTrace(Alert.db);
  try {
    const result = await trace.transaction(async session => {
      trace.stage = 'rule_read';
      const current = request.op === 'create' ? null :
        await Alert.findOne({ _id: request.id, userId, version: request.version }).session(session);
      if (request.op !== 'create' && !current) return failure('STALE_OR_MISSING');
      const symbol = request.op === 'create' ? normalizeSymbol(request.symbol) : current?.symbol;
      if (!symbol) return failure('INVALID_INPUT');
      const key = { userId, symbol };

      if (request.op !== 'pause' && request.op !== 'delete') {
        // A real write makes concurrent watchlist deletion conflict and retry.
        trace.stage = 'membership_lock';
        const locked = await Watchlist.updateOne(key, { $inc: { alertRevision: 1 } }, { session });
        if (!locked.matchedCount) return failure('NOT_WATCHED');
      }
      if (!current) {
        trace.stage = 'rule_read';
        if (await Alert.countDocuments(key).session(session) >= rulesPerSymbol) return failure('LIMIT');
        trace.stage = 'rule_write';
        const created = new Alert({ ...key, ...rule });
        await created.save({ session });
        return { ok: true, alert: view(created), symbol } as const;
      }

      trace.stage = 'rule_write';
      const filter = { ...key, _id: current._id, version: current.version };
      if (request.op === 'delete') {
        await Alert.deleteOne(filter, { session });
        return { ok: true, alert: null, symbol } as const;
      }
      if (request.op === 'pause' || request.op === 'resume') {
        const state = request.op === 'pause' ? 'paused' : 'active';
        if (current.state === state) return { ok: true, alert: view(current), symbol } as const;
        current.state = state;
      } else if (rule) {
        current.set(rule);
      }
      current.version++;
      await current.save({ session });
      return { ok: true, alert: view(current), symbol } as const;
    });
    trace.stage = 'refresh';
    if (result.ok) {
      revalidatePath('/watchlist');
      revalidatePath('/stocks/' + result.symbol);
    }
    return result;
  } catch (error) {
    if (trace.stage === 'rule_write' && (error as { code?: number })?.code === 11000) return failure('CONFLICT');
    return { ok: false, code: 'WRITE_FAILED', reference: trace.failure('alert.write', error) } as const;
  }
}

export async function createAlert(symbol: string, rule: RuleInput) {
  return change({ op: 'create', symbol, rule });
}

export async function updateAlert(id: string, version: number, rule: RuleInput) {
  return change({ op: 'update', id, version, rule });
}

export async function pauseAlert(id: string, version: number) {
  return change({ op: 'pause', id, version });
}

export async function resumeAlert(id: string, version: number) {
  return change({ op: 'resume', id, version });
}

export async function deleteAlert(id: string, version: number) {
  return change({ op: 'delete', id, version });
}
