'use client';

import { createContext, useContext } from 'react';

/** The projector's language, chosen by the host per game. Questions show as the host wrote them. */
export type ScreenLang = 'he' | 'en';

const he = {
  onLine: 'על הקו',
  code: 'קוד',
  dialNumber: 'חייגו למספר',
  enterCode: 'והקישו את הקוד',
  dialAndCode: 'חייגו לקו והקישו את הקוד',
  practiceNoScore: 'שאלת ניסיון · לא נכנסת לניקוד',
  questionOf: (n: number, total: number) => `שאלה ${n} מתוך ${total}`,
  practice: 'שאלת ניסיון',
  surveyQuestion: (n: number) => `סקר · שאלה ${n}`,
  question: 'שאלה',
  partN: (n: number) => `חלק ${n}`,
  surveyChip: '📊 סקר · אין תשובה נכונה, רק מה שאתם חושבים',
  paused: '❚❚ הפסקה',
  trial: 'משחק ניסיון',
  trialLimit: 'עד 2 שחקנים',
  notOpenYet: 'המשחק עוד לא נפתח',
  timeUp: '⏰ הזמן נגמר',
  answeredOf: 'ענו מתוך',
  winners: 'המנצחים!',
  thanks: 'תודה שהשתתפתם!',
  participants: (n: number) => `${n} משתתפים`,
  feedLabel: 'הצטרפו וענו עכשיו',
  answeredTag: '✓ ענה/תה',
  joinedTag: '+ הצטרף/ה',
  fastest: 'הכי מהירים בשאלה',
  leaders: 'מובילים',
  everyone: 'כל המשתתפים',
  top10: '10 המובילים',
  noScores: 'עדיין אין ניקוד',
  correct: '✓ נכונה',
  seconds: (n: number) => `${n} שניות`,
  contact: 'לפניות:',
  tagline: 'חידונים וסקרים בטלפון',
  numbers: 'he-IL',
};

const en: typeof he = {
  onLine: 'on the line',
  code: 'Code',
  dialNumber: 'Call',
  enterCode: 'and enter the code',
  dialAndCode: 'Call in and enter the code',
  practiceNoScore: 'Practice question · no points',
  questionOf: (n, total) => `Question ${n} of ${total}`,
  practice: 'Practice question',
  surveyQuestion: (n) => `Poll · question ${n}`,
  question: 'Question',
  partN: (n) => `Part ${n}`,
  surveyChip: '📊 Poll · no right answer, just what you think',
  paused: '❚❚ Paused',
  trial: 'Trial game',
  trialLimit: 'up to 2 players',
  notOpenYet: 'The game is not open yet',
  timeUp: "⏰ Time's up",
  answeredOf: 'answered of',
  winners: 'The winners!',
  thanks: 'Thanks for playing!',
  participants: (n) => `${n} players`,
  feedLabel: 'Just joined and answered',
  answeredTag: '✓ answered',
  joinedTag: '+ joined',
  fastest: 'Fastest on this question',
  leaders: 'Leaders',
  everyone: 'All players',
  top10: 'Top 10',
  noScores: 'No scores yet',
  correct: '✓ Correct',
  seconds: (n) => `${n} seconds`,
  contact: 'Contact:',
  tagline: 'Quizzes and polls by phone',
  numbers: 'en-US',
};

const TEXT = { he, en };

export const ScreenLangContext = createContext<ScreenLang>('he');

/** The words of the projector (and the parts it shares with the host's pages, which stay Hebrew). */
export function useScreenText() {
  return TEXT[useContext(ScreenLangContext)];
}
