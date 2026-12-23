import mongoose, { Schema, type Model } from 'mongoose';
import { type RuleInput, maxCooldown, validThreshold } from '@/lib/alert-rules';

export type AlertRecord = Required<RuleInput> & {
  userId: string;
  symbol: string;
  state: 'active' | 'paused';
  version: number;
  createdAt: Date;
  updatedAt: Date;
};

const schema = new Schema<AlertRecord>({
  userId: { type: String, required: true, immutable: true },
  symbol: { type: String, required: true, uppercase: true, trim: true, immutable: true,
    match: /^[A-Z0-9][A-Z0-9.-]{0,23}$/ },
  kind: { type: String, required: true, enum: ['price', 'percent'] },
  direction: { type: String, required: true, enum: ['above', 'below'] },
  threshold: { type: Number, required: true, validate(this: AlertRecord, value: number) {
    return validThreshold(this.kind, this.direction, value);
  } },
  cooldownMinutes: { type: Number, required: true, min: 1, max: maxCooldown, validate: Number.isInteger },
  state: { type: String, required: true, enum: ['active', 'paused'], default: 'active' },
  version: { type: Number, required: true, min: 1, default: 1, validate: Number.isSafeInteger },
// This model can compile while the unbuffered connection is opening.
// WriteTrace prepares the indexes after connection, before starting a session.
}, { timestamps: true, versionKey: false, autoCreate: false, autoIndex: false });

schema.index({ userId: 1, symbol: 1, kind: 1, direction: 1, threshold: 1 }, {
  name: 'unique_active_rule', unique: true, partialFilterExpression: { state: 'active' },
});
schema.index({ userId: 1, symbol: 1, state: 1 }, { name: 'owner_symbol_state' });

export const Alert: Model<AlertRecord> = mongoose.models.Alert || mongoose.model('Alert', schema);
