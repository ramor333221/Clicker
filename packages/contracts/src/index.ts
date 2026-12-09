import { z } from 'zod';

export const QuizModeSchema = z.enum(['QUIZ', 'POLL']);

export const QuestionInputSchema = z
  .object({
    text: z.string().trim().min(1).max(300),
    options: z.array(z.string().trim().min(1).max(80)).min(2).max(4),
    /** 1-based key of the correct option. Required in a quiz, absent in a poll. */
    correctOption: z.number().int().min(1).max(4).nullable().default(null),
    timeLimitSec: z.number().int().min(5).max(60).default(20),
  })
  .strict()
  .refine((q) => q.correctOption === null || q.correctOption <= q.options.length, {
    message: 'correctOption must point at one of the options',
    path: ['correctOption'],
  });

export const CreateQuizSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    mode: QuizModeSchema,
    questions: z.array(QuestionInputSchema).min(1).max(100),
  })
  .strict()
  .superRefine((quiz, ctx) => {
    quiz.questions.forEach((q, i) => {
      if (quiz.mode === 'QUIZ' && q.correctOption === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['questions', i, 'correctOption'],
          message: 'A quiz question needs a correct option',
        });
      }
      if (quiz.mode === 'POLL' && q.correctOption !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['questions', i, 'correctOption'],
          message: 'A poll question has no correct option',
        });
      }
    });
  });

export type QuizMode = z.infer<typeof QuizModeSchema>;
export type QuestionInput = z.infer<typeof QuestionInputSchema>;
export type CreateQuizInput = z.input<typeof CreateQuizSchema>;
export type CreateQuiz = z.infer<typeof CreateQuizSchema>;

/** Host action on a live game. `version` is the optimistic lock the dashboard last saw. */
export const GameActionSchema = z
  .object({
    action: z.enum(['OPEN_NEXT', 'OPEN_AT', 'CLOSE', 'REVEAL', 'VOID', 'PAUSE', 'RESUME', 'END']),
    version: z.number().int().min(0),
    /** OPEN_AT only: the 1-based position of the question to open. */
    position: z.number().int().min(1).max(100).optional(),
  })
  .strict()
  .refine((a) => (a.action === 'OPEN_AT') === (a.position !== undefined), {
    message: 'position is required with OPEN_AT, and only with it',
    path: ['position'],
  });
export type GameAction = z.infer<typeof GameActionSchema>;

export const LoginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(1).max(200),
  })
  .strict();
export type Login = z.infer<typeof LoginSchema>;

/** The host names a caller; an empty name clears it (the number is shown instead). */
export const RenameCallerSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .max(40)
      .nullable()
      .transform((v) => (v ? v : null)),
  })
  .strict();
export type RenameCaller = z.infer<typeof RenameCallerSchema>;

export const SafeModeSchema = z.object({ on: z.boolean() }).strict();
export type SafeMode = z.infer<typeof SafeModeSchema>;

/** Block a caller's number (by caller ID, from the callers page). */
export const BlockCallerSchema = z.object({ note: z.string().trim().max(200).optional() }).strict();
export type BlockCaller = z.infer<typeof BlockCallerSchema>;

export const StartGameSchema = z.object({ quizId: z.string().uuid() }).strict();
export type StartGame = z.infer<typeof StartGameSchema>;
