'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { QuizEditor } from '@/components/QuizEditor';
import { TopBar } from '@/components/TopBar';
import { ErrorNote, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import type { QuizDetail } from '@/lib/types';

export default function EditQuizPage() {
  const { id } = useParams<{ id: string }>();
  const [quiz, setQuiz] = useState<QuizDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setQuiz(null);
    api<QuizDetail>(`/api/quizzes/${id}`).then(setQuiz, (e: Error) => setError(e.message));
  }, [id]);

  if (error) {
    return (
      <div className="flex flex-col gap-4">
        <TopBar />
        <ErrorNote>{error}</ErrorNote>
      </div>
    );
  }
  if (!quiz) return <Spinner />;
  return <QuizEditor key={quiz.id} initial={quiz} />;
}
