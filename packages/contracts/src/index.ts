import { z } from 'zod';

export const QuizModeSchema = z.enum(['QUIZ', 'POLL']);

/** The looks a part divider can have, each a colour and an emblem on the projector. */
export const PART_THEMES = ['violet', 'sun', 'mint', 'coral', 'sky', 'rose'] as const;
export type PartTheme = (typeof PART_THEMES)[number];

export const PART_TITLE_MAX = 160;
export const FINAL_MESSAGE_MAX = 300;

/** The message shown at the end of the game; empty means none. */
const FinalMessageSchema = z
  .string()
  .trim()
  .max(FINAL_MESSAGE_MAX)
  .nullable()
  .default(null)
  .transform((v) => (v ? v : null));

/** Marks a question as the first of a new part: a title and a look for its divider. */
export const QuestionPartSchema = z
  .object({
    /** May run over several lines; the projector shrinks long titles to fit. */
    title: z.string().trim().min(1).max(PART_TITLE_MAX),
    theme: z.enum(PART_THEMES),
  })
  .strict();
export type QuestionPart = z.infer<typeof QuestionPartSchema>;

export const QuestionInputSchema = z
  .object({
    text: z.string().trim().min(1).max(300),
    options: z.array(z.string().trim().min(1).max(80)).min(2).max(4),
    /** 1-based key of the correct option. Required in a quiz, absent in a poll. */
    correctOption: z.number().int().min(1).max(4).nullable().default(null),
    timeLimitSec: z.number().int().min(5).max(60).default(20),
    /** A practice round: callers hear if they were right, but it scores nothing. First question only. */
    practice: z.boolean().default(false),
    /** Set on the first question of a part; the part runs until the next question that has one. */
    part: QuestionPartSchema.nullable().default(null),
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
    finalMessage: FinalMessageSchema,
  })
  .strict()
  .superRefine((quiz, ctx) => {
    // In a quiz, a question without a correct option is a survey question: it earns no points.
    // At least one question must be scored, or it is really a poll.
    if (
      quiz.mode === 'QUIZ' &&
      quiz.questions.every((q) => q.correctOption === null || q.practice)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['questions'],
        message: 'A quiz needs at least one question with a correct option',
      });
    }
    quiz.questions.forEach((q, i) => {
      if (q.practice && (i > 0 || quiz.mode !== 'QUIZ' || q.correctOption === null)) {
        ctx.addIssue({
          code: 'custom',
          path: ['questions', i, 'practice'],
          message: "Only a quiz's first question, with a correct option, can be a practice round",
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
/**
 * Only the parts of a quiz, by question id: questions not listed open no part. Changes no question,
 * so it is allowed on a quiz that has been played.
 */
export const QuizPartsSchema = z
  .object({
    parts: z
      .array(z.object({ questionId: z.string().uuid() }).merge(QuestionPartSchema).strict())
      .max(100),
    /** The end-of-game message; left out = unchanged. */
    finalMessage: FinalMessageSchema.optional(),
  })
  .strict()
  .refine((p) => new Set(p.parts.map((x) => x.questionId)).size === p.parts.length, {
    message: 'A question can open only one part',
    path: ['parts'],
  });
export type QuizParts = z.infer<typeof QuizPartsSchema>;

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

/** Same minimum as the API's password rule. */
export const MIN_PASSWORD = 10;

/** A new person asks to join; the account waits for the admin. */
export const SignupSchema = z
  .object({
    name: z.string().trim().min(2).max(60),
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(MIN_PASSWORD).max(200),
  })
  .strict();
export type Signup = z.infer<typeof SignupSchema>;

/** The admin adds an account directly: it is active at once. */
export const CreateUserSchema = SignupSchema;
export type CreateUser = Signup;

/** The admin's contact phone: digits, spaces and dashes; empty clears it. */
export const ContactPhoneSchema = z
  .object({
    phone: z
      .string()
      .trim()
      .regex(/^[0-9 +-]{0,20}$/, 'digits only')
      .transform((v) => (v ? v : null)),
  })
  .strict();
export type ContactPhone = z.infer<typeof ContactPhoneSchema>;

/** A list of callers from Excel or CSV: a name and a phone number per row. */
export const ImportCallersSchema = z
  .object({
    rows: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(40),
            phone: z.string().trim().min(7).max(20),
          })
          .strict(),
      )
      .min(1)
      .max(2000),
  })
  .strict();
export type ImportCallers = z.infer<typeof ImportCallersSchema>;

/** One caller added by hand: to the host's list, and into a game when `gameId` is given. */
export const AddCallerSchema = z
  .object({
    name: z.string().trim().min(1).max(40),
    phone: z.string().trim().min(7).max(20),
    gameId: z.string().uuid().optional(),
  })
  .strict();
export type AddCaller = z.infer<typeof AddCallerSchema>;

export interface ImportCallersResult {
  added: number;
  updated: number;
  /** Rows that were skipped: 1-based row number and the number as given. */
  invalid: { row: number; phone: string }[];
}

/** What the projector shows over the game: nothing extra, the top 10, or everyone. */
export const ScreenBoardSchema = z.object({ board: z.enum(['NONE', 'TOP10', 'ALL']) }).strict();
export type ScreenBoard = z.infer<typeof ScreenBoardSchema>;

/**
 * Puts a part's divider on the projector (part = its number in this game) for `seconds`, or until
 * hidden (seconds null). part null takes it off.
 */
export const PartScreenSchema = z
  .object({
    part: z.number().int().min(1).max(100).nullable(),
    seconds: z.number().int().min(3).max(600).nullable().default(null),
  })
  .strict();
export type PartScreen = z.infer<typeof PartScreenSchema>;

/** The projector's language for a game. The questions show as the host wrote them. */
export const ScreenLangSchema = z.object({ lang: z.enum(['he', 'en']) }).strict();
export type ScreenLang = z.infer<typeof ScreenLangSchema>;

/** Fixes a question's right answer during a game: its answers are scored again. */
export const CorrectOptionSchema = z.object({ option: z.number().int().min(1).max(4) }).strict();
export type CorrectOption = z.infer<typeof CorrectOptionSchema>;

/** The question order for one game: every question id of the quiz, once each. */
export const QuestionOrderSchema = z
  .object({ order: z.array(z.string().uuid()).min(1).max(100) })
  .strict();
export type QuestionOrder = z.infer<typeof QuestionOrderSchema>;

/** A person's display name, shown instead of the email. */
export const UserNameSchema = z.object({ name: z.string().trim().min(2).max(60) }).strict();
export type UserName = z.infer<typeof UserNameSchema>;

/** The admin sets a new password for an account. */
export const ResetPasswordSchema = z
  .object({ password: z.string().min(MIN_PASSWORD).max(200) })
  .strict();
export type ResetPassword = z.infer<typeof ResetPasswordSchema>;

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

/** A trial game needs no approval: it runs this many minutes, for this many players. */
export const TRIAL_MINUTES = 5;
export const TRIAL_PLAYERS = 2;
/** A trial's results are kept this many hours after it, then deleted. */
export const TRIAL_KEEP_HOURS = 24;

export const StartGameSchema = z
  .object({ quizId: z.string().uuid(), trial: z.boolean().default(false) })
  .strict();
export type StartGame = z.infer<typeof StartGameSchema>;
