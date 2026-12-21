import type { ReactNode, SVGProps } from 'react';
import {
  CapIcon,
  ChartIcon,
  ClockIcon,
  EyeIcon,
  LayersIcon,
  ListIcon,
  MessageIcon,
  MonitorIcon,
  NewWindowIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  ShuffleIcon,
  SkipIcon,
  SoundIcon,
  StopIcon,
  TrophyIcon,
  UserPlusIcon,
  UsersIcon,
  XIcon,
} from '@/components/Icons';
import type { GameSnapshot } from './types';

/**
 * The explanations of a game's buttons, in one place: the panel beside a running game and the help
 * page show the same words. When a button is renamed or added, change it here too.
 */
export interface Explained {
  Icon: (p: SVGProps<SVGSVGElement>) => ReactNode;
  /** As written on the button. */
  name: string;
  what: string;
}

const start: Explained = {
  Icon: PlayIcon,
  name: 'התחלת המשחק',
  what: 'פותח את שאלה 1. אם השאלה הראשונה פותחת חלק, קודם מוצגת הפתיחה של החלק, ולחיצה נוספת פותחת את השאלה.',
};
const startElsewhere: Explained = {
  Icon: ListIcon,
  name: 'התחלה משאלה אחרת',
  what: 'בוחרים מהרשימה מאיזו שאלה להתחיל.',
};
const add: Explained = {
  Icon: UserPlusIcon,
  name: 'הוספת שחקן',
  what: 'כותבים שם וטלפון. כשהשחקן יתקשר, הוא ייכנס בלי להקיש קוד.',
};
const rename: Explained = {
  Icon: PencilIcon,
  name: 'העיפרון ליד שחקן',
  what: 'כותבים או משנים את השם שמופיע על המסך. מי שאין לו שם מופיע כמספר טלפון.',
};
const order: Explained = {
  Icon: ShuffleIcon,
  name: 'סדר השאלות',
  what: 'החצים מזיזים שאלה, ו"ערבוב הסדר" מערבב. הסדר משתנה רק במשחק הזה, ורק לפני שמתחילים.',
};
const close: Explained = {
  Icon: StopIcon,
  name: 'סגירת השאלה והצגת התוצאות',
  what: 'עוצר את התשובות ומציג את התוצאות על המסך. אם לא לוחצים, השאלה נסגרת לבד כשהזמן נגמר.',
};
const next: Explained = {
  Icon: PlayIcon,
  name: 'לשאלה הבאה',
  what: 'פותח את השאלה הבאה, והשעון מתחיל מיד. אחרי השאלה האחרונה הכפתור הופך לסיום המשחק.',
};
const skipOpen: Explained = {
  Icon: SkipIcon,
  name: 'דילוג לשאלה הבאה',
  what: 'סוגר את השאלה בלי להציג תוצאות, ועובר הלאה. התשובות שהתקבלו נשמרות.',
};
const skipTo: Explained = {
  Icon: SkipIcon,
  name: 'דילוג לשאלה אחרת',
  what: 'בוחרים מהרשימה איזו שאלה לפתוח עכשיו.',
};
const fix: Explained = {
  Icon: PencilIcon,
  name: 'תיקון התשובה הנכונה',
  what: 'סומנה תשובה לא נכונה? בוחרים את הנכונה, והניקוד של כולם מחושב מחדש.',
};
const pause: Explained = {
  Icon: PauseIcon,
  name: 'יציאה להפסקה',
  what: 'השעון עוצר ואי אפשר לענות. המתקשרים נשארים על הקו.',
};
const resume: Explained = {
  Icon: PlayIcon,
  name: 'סיום ההפסקה והמשך המשחק',
  what: 'ממשיכים בדיוק מהמקום שבו עצרתם, עם הזמן שנשאר.',
};
const voided: Explained = {
  Icon: XIcon,
  name: 'ביטול השאלה הזו',
  what: 'התשובות לשאלה לא ייספרו, והניקוד מחושב מחדש. מתאים כשהשאלה הייתה לא ברורה.',
};
const sound: Explained = {
  Icon: SoundIcon,
  name: 'הפעלת הצלילים',
  what: 'מוזיקה וצלילים מהרמקולים של המחשב הזה. לחיצה נוספת משתיקה.',
};
const end: Explained = {
  Icon: StopIcon,
  name: 'סיום המשחק עכשיו',
  what: 'מסיים את המשחק לכולם ומציג את הסיכום על המסך. אי אפשר לחזור אליו אחר כך.',
};
const cancel: Explained = {
  Icon: StopIcon,
  name: 'ביטול המשחק',
  what: 'סוגר את המשחק לפני שהתחיל. הקוד מפסיק לעבוד, והחידון עצמו נשאר.',
};
const openScreen: Explained = {
  Icon: NewWindowIcon,
  name: 'הצגת המסך למשתתפים בחלון חדש',
  what: 'פותח את המסך שהקהל רואה. גוררים את החלון למקרן, ולחיצה כפולה עליו פותחת מסך מלא.',
};
const shown: Explained = {
  Icon: MonitorIcon,
  name: 'מה מוצג להם במסך',
  what: '"המשחק" מציג את השאלות. "10 המובילים" ו"כל השחקנים" מציגים את הניקוד במקומן, עד השאלה הבאה.',
};
const language: Explained = {
  Icon: EyeIcon,
  name: 'באיזו שפה',
  what: 'הכיתוב במסך של המשתתפים בעברית או באנגלית. השאלות נשארות כמו שכתבתם.',
};
const lists: Explained = {
  Icon: UsersIcon,
  name: 'מובילים / שחקנים על הקו',
  what: 'הרשימה ליד המשחק: מי מוביל, מי כבר ענה, מי צדק ומי טעה.',
};

/** All of them, for the help page, by when they are used. */
export const BUTTON_GROUPS: { title: string; items: Explained[] }[] = [
  { title: 'לפני שמתחילים', items: [start, startElsewhere, order, add, rename, cancel] },
  { title: 'בזמן שאלה ואחריה', items: [close, next, skipOpen, skipTo, fix, pause, voided, end] },
  { title: 'המסך, הצלילים והשחקנים', items: [openScreen, shown, language, lists, sound] },
];

/** Making a quiz: what can be put in it, by the names in the editor. */
export const EDITOR_ITEMS: Explained[] = [
  {
    Icon: TrophyIcon,
    name: 'שאלת חידון',
    what: 'שאלה עם תשובה נכונה אחת. מי שצודק מקבל נקודות, ומי שמהיר יותר מקבל יותר.',
  },
  {
    Icon: ChartIcon,
    name: 'שאלת סקר',
    what: 'אין תשובה נכונה ואין נקודות. רואים כמה בחרו בכל תשובה.',
  },
  {
    Icon: CapIcon,
    name: 'שאלת ניסיון',
    what: 'שאלה ראשונה לחימום, כדי שכולם יתרגלו להקיש. היא לא נכנסת לניקוד.',
  },
  {
    Icon: LayersIcon,
    name: 'חלק חדש',
    what: 'מחלק את המשחק לסבבים. לכל חלק יש שם וצבע, והוא מוצג על המסך לפני השאלות שלו.',
  },
  {
    Icon: ClockIcon,
    name: 'שניות לתשובה',
    what: 'כמה זמן יש לענות על כל שאלה.',
  },
  {
    Icon: MessageIcon,
    name: 'הודעה בסוף המשחק',
    what: 'משפט שלכם שיופיע על המסך כשהמשחק נגמר.',
  },
];

export interface Guide {
  now: string;
  /** What to do, in order. */
  todo: string[];
  /** The buttons that are on the page now. */
  buttons: Explained[];
}

/** What is happening in a game now, what to press, and what each button on the page does. */
export function guideFor(game: GameSnapshot, playable: boolean): Guide {
  const { status, question: q } = game;
  const quiz = game.mode === 'QUIZ';
  const screen = [openScreen, ...(quiz ? [shown] : []), language];
  if (status === 'ENDED') {
    return {
      now: 'המשחק הסתיים, והסיכום מוצג על המסך.',
      todo: ['בכפתור התוצאות רואים מה ענו בכל שאלה.', 'המשחק נשמר גם בתפריט, תחת "היסטוריה".'],
      buttons: screen,
    };
  }
  if (!playable) {
    return {
      now: 'המשחק מחכה לאישור המנהל. עד אז אין קוד, ואי אפשר להתקשר אליו.',
      todo: [
        'הדף יתעדכן לבד כשהמשחק יאושר.',
        'בינתיים אפשר לסדר את השאלות ולהוסיף שחקנים.',
        'אפשר גם ללחוץ על "משחק ניסיון" ולתרגל כבר עכשיו.',
      ],
      buttons: [...(game.questionCount > 1 ? [order] : []), add, sound, cancel],
    };
  }
  if (status === 'LOBBY') {
    return {
      now: 'חדר ההמתנה: מחכים שהמשתתפים יתקשרו.',
      todo: [
        'פותחים את המסך למשתתפים. מוצגים בו מספר הטלפון והקוד.',
        'המשתתפים מתקשרים ומקישים את הקוד. כל מי שנכנס מופיע ברשימה.',
        'כשכולם בפנים, לוחצים על הכפתור הסגול הגדול.',
      ],
      buttons: [
        start,
        ...screen.slice(0, 1),
        add,
        rename,
        ...(game.questionCount > 1 ? [order, startElsewhere] : []),
        ...screen.slice(1),
        sound,
        cancel,
      ],
    };
  }
  const about = q?.correctOption != null && quiz ? [fix] : [];
  if (status === 'PAUSED') {
    return {
      now: 'הפסקה: השעון עצר, ואי אפשר לענות.',
      todo: ['כשרוצים להמשיך, לוחצים על הכפתור הירוק הגדול.'],
      buttons: [resume, ...screen, lists, sound, end],
    };
  }
  if (status === 'QUESTION_OPEN') {
    return {
      now: 'השאלה על המסך, והמשתתפים עונים במקשי הטלפון.',
      todo: [
        'מחכים שיענו. ליד השאלה כתוב כמה כבר ענו.',
        'כשהזמן נגמר התוצאות מוצגות לבד. אפשר לסגור קודם, בכפתור הצהוב הגדול.',
      ],
      buttons: [close, skipOpen, ...about, pause, voided, ...screen, lists, sound, end],
    };
  }
  const last = (q?.position ?? 0) >= game.questionCount;
  return {
    now: 'השאלה נסגרה, והתוצאות מוצגות על המסך.',
    todo: [
      last
        ? 'זו הייתה השאלה האחרונה. לוחצים על הכפתור הסגול הגדול, והמשחק מסתיים.'
        : 'כשמוכנים, לוחצים על הכפתור הסגול הגדול לשאלה הבאה.',
    ],
    buttons: [
      ...(last ? [] : [next]),
      skipTo,
      ...about,
      pause,
      voided,
      ...screen,
      lists,
      sound,
      end,
    ],
  };
}
