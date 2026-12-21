/**
 * The pages that fill exactly one screen, with the main menu hidden at the side: the quiz editor
 * (a new quiz or a saved one) and a game's control page.
 */
export const isOneScreen = (path: string) => /^\/(quizzes|games)\/[^/]+/.test(path);
