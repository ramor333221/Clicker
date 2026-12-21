import { FakePhone, playCaller } from '@klikerim/call-sim';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Settings come from the environment, falling back to the repository's local .env. */
function env(name: string, fallback?: string): string {
  if (process.env[name]) return process.env[name]!;
  try {
    const line = readFileSync(resolve(__dirname, '../../../.env'), 'utf8')
      .split(/\r?\n/)
      .find((l) => l.startsWith(`${name}=`));
    if (line) return line.slice(name.length + 1).trim();
  } catch {
    // no local .env
  }
  if (fallback !== undefined) return fallback;
  throw new Error(`Set ${name}`);
}

const API_URL = env('E2E_API_URL', 'http://localhost:3001');
const TOKEN = env('YEMOT_TOKEN');
const EMAIL = env('HOST_EMAIL');
const PASSWORD = env('HOST_PASSWORD');
const SHOTS = process.env.E2E_SCREENSHOTS; // a folder, to save screenshots of each step

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: resolve(SHOTS, `${name}.png`) });
}

interface Snapshot {
  pin: string;
  status: string;
  connectedCalls: number;
  answered: number;
}

test('a host runs a quiz in the browser while callers play by phone', async ({ page, context }) => {
  const title = `חידון בדיקה ${Date.now().toString(36)}`;

  // Log in.
  await page.goto('/quizzes');
  await expect(page).toHaveURL(/\/login\?next=%2Fquizzes/);
  await page.getByLabel('אימייל').fill(EMAIL);
  await page.getByLabel('סיסמה').fill(PASSWORD);
  await shot(page, '01-login');
  await page.getByRole('button', { name: 'כניסה' }).click();
  await expect(page.getByRole('heading', { name: 'החידונים שלי' })).toBeVisible();

  // Write a two-question quiz.
  await page.getByRole('link', { name: '+ חידון חדש' }).click();
  await page.getByLabel('כותרת', { exact: true }).fill(title);
  await page.getByRole('button', { name: 'המשך לשאלות' }).click();
  await page.getByLabel('נוסח השאלה', { exact: true }).fill('כמה זה שתיים ועוד שתיים?');
  // The right answer and the wrong ones each have a place; the keys are mixed on saving.
  await page.getByLabel('התשובה הנכונה', { exact: true }).fill('ארבע');
  await page.getByLabel('תשובה שגויה 1', { exact: true }).fill('שלוש');
  await page.getByRole('button', { name: 'הוספת שאלת חידון' }).click();
  await page.getByLabel('נוסח השאלה', { exact: true }).fill('כמה ימים בשבוע?');
  await page.getByLabel('התשובה הנכונה', { exact: true }).fill('שבעה');
  await page.getByLabel('תשובה שגויה 1', { exact: true }).fill('שמונה');
  await page.getByRole('button', { name: 'הוספת תשובה שגויה' }).click();
  await page.getByLabel('תשובה שגויה 2', { exact: true }).fill('חמישה');
  await expect(page.getByText('הקישו את תשובתכם.')).toBeVisible(); // the caller preview
  await shot(page, '02-editor');
  await page.getByRole('button', { name: 'שמירת החידון' }).click();
  await expect(page).toHaveURL(/\/quizzes\/[0-9a-f-]{36}$/);
  // Where the mix put the right answers.
  const quiz = (await (
    await page.request.get(`/api/quizzes/${page.url().split('/').pop()}`)
  ).json()) as { questions: { options: string[]; correctOption: number }[] };
  expect(quiz.questions.map((x) => x.options[x.correctOption - 1])).toEqual(['ארבע', 'שבעה']);
  const right = quiz.questions.map((x) => String(x.correctOption));
  const wrongKey = (n: number) => (right[n] === '1' ? '2' : '1');

  // Start it from the list.
  await page.getByRole('button', { name: 'תפריט' }).click();
  await page.getByRole('link', { name: 'החידונים שלי' }).click();
  const card = page
    .locator('div', { has: page.getByRole('link', { name: title }) })
    .filter({ has: page.getByRole('button', { name: '▶ הפעלה' }) })
    .last();
  await card.getByRole('button', { name: '▶ הפעלה' }).click();
  await expect(page).toHaveURL(/\/games\/[0-9a-f-]{36}$/);
  const gameId = page.url().split('/').pop()!;
  const state = async () =>
    (await (await page.request.get(`/api/games/${gameId}`)).json()) as Snapshot;
  const { pin } = await state();

  // The projector, in its own tab, shows the PIN.
  const screen = await context.newPage();
  await screen.goto(`/screen/${gameId}`);
  for (const digit of pin)
    await expect(screen.getByText(digit, { exact: true }).first()).toBeVisible();

  // Three callers dial in. Two know the answers; one always gets them wrong.
  const callers = ['0521111111', '0522222222', '0523333333'].map((phone, i) =>
    playCaller(new FakePhone({ baseUrl: API_URL, token: TOKEN, phone }), pin, (_heard, n) =>
      i === 2 ? wrongKey(n) : right[n]!,
    ),
  );
  await expect.poll(async () => (await state()).connectedCalls).toBe(3);
  await expect(screen.getByText('052-111-1111').first()).toBeVisible(); // joins appear on the projector
  // The host's waiting room lists everyone who joined.
  await expect(page.getByRole('heading', { name: 'הצטרפו למשחק' })).toBeVisible();
  for (const n of ['052-111-1111', '052-222-2222', '052-333-3333'])
    await expect(page.getByText(n)).toBeVisible();
  await shot(screen, '03-lobby');
  await shot(page, '04-control-lobby');

  // Question 1: everyone answers; once the host closes it, the answer and percentages show.
  await page.getByRole('button', { name: /התחלת המשחק/ }).click();
  await expect(screen.getByRole('heading', { name: 'כמה זה שתיים ועוד שתיים?' })).toBeVisible();
  await expect.poll(async () => (await state()).answered).toBe(3);
  await expect(screen.getByText('ענה/תה').first()).toBeVisible(); // answers pop up on the side
  await expect(screen.getByText('✓ נכונה')).toHaveCount(0); // not while the question is open
  await shot(screen, '05-question-open');
  await page.getByRole('button', { name: /סגירת השאלה/ }).click();
  await expect(screen.getByText('✓ נכונה')).toBeVisible();
  await expect(screen.getByText('67%')).toBeVisible(); // two of three pressed the right key
  await expect(screen.getByRole('heading', { name: 'מובילים' })).toBeVisible();
  await shot(screen, '06-revealed');
  await shot(page, '07-control-revealed');

  // Question 2, the last: close, then end the game.
  await page.getByRole('button', { name: /לשאלה הבאה \s*שאלה 2/ }).click();
  await expect(screen.getByRole('heading', { name: 'כמה ימים בשבוע?' })).toBeVisible();
  await expect.poll(async () => (await state()).answered).toBe(3);
  await page.getByRole('button', { name: /סגירת השאלה/ }).click();
  await page.getByRole('button', { name: /הצגת המנצחים/ }).click();
  await expect(screen.getByRole('heading', { name: 'המנצחים!' })).toBeVisible();
  await shot(screen, '08-winners');

  // Every call ends with the game.
  const phones = await Promise.all(callers);
  for (const p of phones) expect(p.transcript.join(' ')).toContain('המשחק הסתיים');

  // The results page shows both questions and who answered.
  await page.getByRole('link', { name: 'לתוצאות המלאות' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText('3 ענו')).toHaveCount(2);
  await shot(page, '09-results');

  // The score check agrees with the answers and the audit log.
  await page.getByRole('button', { name: 'הרצת בדיקה' }).click();
  await expect(page.getByText('הניקוד תקין (3 משתתפים)')).toBeVisible();

  // The host names a caller; the name replaces the number on the leaderboard.
  const name = `משה ${Date.now().toString(36).slice(-4)}`;
  await page.getByRole('link', { name: 'מתקשרים' }).click();
  const field = page.getByLabel('שם עבור 052-111-1111', { exact: true });
  await field.fill(name);
  const saved = page.waitForResponse(
    (r) => r.url().includes('/api/callers/') && r.request().method() === 'PATCH' && r.ok(),
  );
  await field.press('Enter');
  await saved;
  await shot(page, '10-callers');
  await page.goBack();
  await page.reload();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
});
