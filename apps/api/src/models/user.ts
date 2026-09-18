import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { llmProviderId, DEFAULT_SPEECH_MODEL, DEFAULT_SPEECH_VOICE } from '@a-rss/shared';

// One entry per provider the user has configured. Keys are AES-256-GCM encrypted with
// USER_SECRETS_KEY (see services/userSecrets.ts); model/baseUrl are optional overrides.
const llmCredentialSchema = new Schema(
  {
    apiKeyEnc: { type: String, default: null },
    model: { type: String, default: null },
    baseUrl: { type: String, default: null },
  },
  { _id: false },
);

const llmSettingsSchema = new Schema(
  {
    provider: { type: String, enum: llmProviderId.options, default: 'anthropic' },
    credentials: { type: Map, of: llmCredentialSchema, default: () => new Map() },
  },
  { _id: false },
);

const speechSettingsSchema = new Schema({
  provider: { type: String, enum: ['system', 'elevenlabs'], default: 'system' },
  apiKeyEnc: { type: String, default: null },
  voiceId: { type: String, default: DEFAULT_SPEECH_VOICE },
  modelId: { type: String, default: DEFAULT_SPEECH_MODEL },
}, { _id: false });

const briefingValidationSchema = new Schema({
  fingerprint: { type: String, required: true },
  status: { type: String, enum: ['valid', 'invalid'], required: true },
  tokenParameter: { type: String, enum: ['max_tokens', 'max_completion_tokens'], default: 'max_tokens' },
  checkedAt: { type: Date, required: true },
  error: { type: new Schema({ code: String, message: String, retryable: Boolean }, { _id: false }), default: null },
}, { _id: false });

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, default: null },
    googleSub: { type: String, default: null, index: true, sparse: true },
    appleSub: { type: String, default: null, index: true, sparse: true },
    displayName: { type: String, default: null },
    llm: { type: llmSettingsSchema, default: () => ({}) },
    llmRevision: { type: Number, default: 0 },
    briefingsEnabled: { type: Boolean, default: true },
    briefingValidation: { type: briefingValidationSchema, default: null },
    speech: { type: speechSettingsSchema, default: () => ({}) },
  },
  { timestamps: true },
);

export type UserDoc = HydratedDocument<InferSchemaType<typeof userSchema>>;
export const User = model('User', userSchema);
