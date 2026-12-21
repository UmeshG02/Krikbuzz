import { z } from 'zod';
import {
  ALLOWED_SIMULATE_ACTIONS,
  ASK_MAX_QUESTION_LENGTH,
  CHAT_MAX_LENGTH,
  PREDICTION_BUCKETS,
  T20_OVERS_PER_INNINGS,
} from '@krikbuzz/config';

export const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address').max(254),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long')
    .max(128, 'Password is too long'),
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters long')
    .max(80, 'Name is too long'),
});
export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address').max(254),
  password: z.string().min(1, 'Password is required').max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const predictionSchema = z.object({
  innings: z.number().int().positive('Innings must be a positive integer'),
  over: z
    .number()
    .int()
    .min(1, 'Over must be at least 1')
    .max(T20_OVERS_PER_INNINGS, `Over cannot exceed ${T20_OVERS_PER_INNINGS}`),
  bucket: z.enum(PREDICTION_BUCKETS, {
    errorMap: () => ({ message: 'Bucket must be one of: 0-5, 6-10, 11+' }),
  }),
});
export type PredictionInput = z.infer<typeof predictionSchema>;

export const chatMessageSchema = z.object({
  text: z
    .string()
    .transform((s) => s.replace(/\s+/g, ' ').trim())
    .pipe(
      z
        .string()
        .min(1, 'Message cannot be empty')
        .max(CHAT_MAX_LENGTH, `Message cannot exceed ${CHAT_MAX_LENGTH} characters`),
    ),
});
export type ChatMessageInput = z.infer<typeof chatMessageSchema>;

export const askQuestionSchema = z.object({
  question: z
    .string()
    .transform((s) => s.replace(/\s+/g, ' ').trim())
    .pipe(
      z
        .string()
        .min(2, 'Question is too short')
        .max(ASK_MAX_QUESTION_LENGTH, `Question cannot exceed ${ASK_MAX_QUESTION_LENGTH} characters`),
    ),
});
export type AskQuestionInput = z.infer<typeof askQuestionSchema>;

export const simulateActionSchema = z
  .object({
    action: z.enum(ALLOWED_SIMULATE_ACTIONS).optional().default('step'),
  })
  .optional()
  .default({ action: 'step' });
export type SimulateActionInput = z.infer<typeof simulateActionSchema>;

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(1024),
  keys: z.object({
    p256dh: z.string().min(10).max(512),
    auth: z.string().min(6).max(256),
  }),
  anonymousId: z.string().max(128).optional(),
});
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;

export const moderationResultSchema = z.object({
  allowed: z.boolean(),
  category: z.string().min(1).max(64),
  reason: z.string().min(1).max(240),
});
