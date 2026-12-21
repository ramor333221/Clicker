/**
 * Everything callers hear, in Hebrew. Plain words only: the telephony adapter
 * strips characters its text format reserves.
 */
export const he = {
  welcome: 'ברוכים הבאים לקליקר',
  /** Said on every new call, before the PIN: going on with the call is the caller's consent. */
  privacyNotice: 'מספר הטלפון והתשובות שלכם נשמרים במערכת אם תמשיכו בשיחה אתם מאשרים זאת',
  welcomeBack: 'ברוכים השבים',
  sayName: 'אנא אמרו את שמכם לאחר הצליל',
  enterPin: 'הקישו את קוד המשחק בן שש הספרות',
  pinNotFound: 'הקוד לא נמצא',
  tryAgain: 'נסו שוב',
  tooManyAttempts: 'לא הצלחנו למצוא את המשחק להתראות',
  joined: 'נכנסתם למשחק',
  trialFull: 'זה משחק ניסיון וכבר יש בו שני שחקנים',
  waiting: 'השאלה הבאה תתחיל בקרוב אנא הישארו על הקו',
  paused: 'הפסקה קצרה אנא הישארו על הקו',
  question: 'שאלה',
  practiceQuestion: 'שאלת ניסיון',
  forAnswer: 'לתשובה',
  press: 'הקישו',
  pressNow: 'הקישו את תשובתכם',
  invalidKey: 'מקש לא תקין',
  timeUp: 'הזמן עבר',
  /** After a quiz answer: never says whether it was right, only that it was saved. */
  answerReceived: 'תשובתכם התקבלה',
  points: 'נקודות',
  voteReceived: 'הצבעתכם התקבלה',
  gameOver: 'המשחק הסתיים',
  youScored: 'צברתם',
  finishedPlace: 'וסיימתם במקום',
  thanksForVoting: 'תודה שהשתתפתם',
  goodbye: 'להתראות',
  lineClosed: 'הקו סגור כרגע אנא נסו שוב מאוחר יותר',
  tooManyCalls: 'התקשרתם פעמים רבות בזמן קצר אנא נסו שוב מאוחר יותר',
  technicalProblem: 'יש תקלה טכנית אנא התקשרו שוב בעוד מספר דקות',
} as const;
