import { ButtonLink } from './ui';

/** On the public pages: to the quizzes, or to the login page for who is not logged in. */
export function BackToMain({ className = '' }: { className?: string }) {
  return (
    <ButtonLink href="/" className={className}>
      <span aria-hidden="true">→</span> חזרה לדף הראשי
    </ButtonLink>
  );
}
