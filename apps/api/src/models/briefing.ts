import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';

const articleSchema = new Schema({
  entryId: { type: String, required: true }, sourceId: { type: String, required: true },
  sourceTitle: { type: String, required: true }, title: { type: String, required: true },
  url: { type: String, required: true },
}, { _id: false });
const bulletSchema = new Schema({ text: { type: String, required: true }, entryId: { type: String, required: true } }, { _id: false });
const schema = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true, index: true, ref: 'User' },
  articleIds: { type: [String], required: true },
  subject: { type: String, required: true }, title: { type: String, required: true },
  paragraph: { type: String, required: true }, bullets: { type: [bulletSchema], required: true },
  articles: { type: [articleSchema], required: true },
  provider: { type: String, required: true }, model: { type: String, required: true },
  generatedAt: { type: Date, required: true }, readAt: { type: Date, default: null },
  // Repaired before the next run if a process exits between saving and marking entries.
  markersApplied: { type: Boolean, default: false },
}, { timestamps: true });
schema.index({ userId: 1, articleIds: 1 }, { unique: true });
schema.index({ userId: 1, generatedAt: -1, _id: -1 });
schema.index({ userId: 1, markersApplied: 1 });
export type BriefingDoc = HydratedDocument<InferSchemaType<typeof schema>>;
export const Briefing = model('Briefing', schema);
