import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';

const issue = new Schema({ code: String, message: String, retryable: Boolean }, { _id: false });
const schema = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  active: { type: Boolean, default: true },
  trigger: { type: String, enum: ['scheduled', 'enabled', 'manual', 'test'], required: true },
  status: { type: String, enum: ['queued', 'running', 'completed', 'partial', 'failed', 'interrupted', 'stopped'], default: 'queued' },
  phase: { type: String, enum: ['validation', 'classification', 'generation', 'finished'], default: 'validation' },
  cutoff: { type: Date, default: null }, startedAt: { type: Date, default: null }, finishedAt: { type: Date, default: null },
  leaseToken: { type: String, default: null }, leaseUntil: { type: Date, default: null },
  fingerprint: { type: String, default: null }, provider: String, model: String,
  inputs: { type: [{ _id: false, id: String, title: String }], default: [] },
  classification: { type: Schema.Types.Mixed, default: null },
  bucketMarkersApplied: { type: Boolean, default: false },
  outcomes: { type: [Schema.Types.Mixed], default: [] },
  counts: {
    candidates: { type: Number, default: 0 }, created: { type: Number, default: 0 },
    vague: { type: Number, default: 0 }, promotional: { type: Number, default: 0 },
    deferred: { type: Number, default: 0 }, failed: { type: Number, default: 0 },
  },
  error: { type: issue, default: null },
}, { timestamps: true });
// Mongo's partial unique index serializes manual, enable and scheduled requests.
schema.index({ userId: 1 }, { unique: true, partialFilterExpression: { active: true } });
schema.index({ userId: 1, createdAt: -1 });
schema.index({ active: 1, status: 1, leaseUntil: 1 });
export type BriefingRunData = InferSchemaType<typeof schema>;
export type BriefingRunDoc = HydratedDocument<BriefingRunData>;
export const BriefingRun = model('BriefingRun', schema);
