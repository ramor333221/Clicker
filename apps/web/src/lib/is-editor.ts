/** Whether a page is the quiz editor (a new quiz or a saved one), which fills one screen. */
export const isEditor = (path: string) => /^\/quizzes\/[^/]+/.test(path);
