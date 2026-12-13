// Classes: teachers create them and deploy lesson packages; signers join them with a code.
import { apiDelete, apiGet, apiPost, apiPut } from './client';
import type { ExamProgress } from './progress';

export type DeployedLesson = { id: number; title: string; signs_total: number; deployed_at: string };

/** A class as a signer sees it after joining. */
export type JoinedClass = {
  id: number;
  name: string;
  description: string;
  lessons: (DeployedLesson & LessonProgress)[];
  /** Progress by strength over the whole class, 0-100 (100 only when every sign is mastered). */
  mastery: number;
};

/** signs_completed: learned (unlocks the exam). mastery: progress by strength, 0-100. */
export type LessonProgress = { signs_completed: number; signs_mastered: number; mastery: number };

/** A class as its teacher sees it. */
export type ClassRoom = Omit<JoinedClass, 'lessons'> & {
  lessons: DeployedLesson[];
  join_code: string;
  members_total: number;
  created_at: string;
};

export function listClasses(signal?: AbortSignal) {
  return apiGet<ClassRoom[]>('/classes', signal);
}

export function createClass(body: { name: string; lesson_id: number | null }) {
  return apiPost<ClassRoom>('/classes', body);
}

export function deployLesson(classId: number, lessonId: number) {
  return apiPut<ClassRoom>(`/classes/${classId}/lessons/${lessonId}`);
}

export function undeployLesson(classId: number, lessonId: number) {
  return apiDelete<ClassRoom>(`/classes/${classId}/lessons/${lessonId}`);
}

export function listJoinedClasses(signal?: AbortSignal) {
  return apiGet<JoinedClass[]>('/classes/joined', signal);
}

export function joinClass(code: string) {
  return apiPost<JoinedClass>('/classes/join', { code });
}

export function deleteClass(classId: number) {
  return apiDelete<null>(`/classes/${classId}`);
}

export type StudentProgress = {
  id: number;
  name: string;
  joined_at: string;
  signs_completed: number;
  signs_mastered: number;
  mastery: number;
  lessons: ({ id: number; exam: ExamProgress } & LessonProgress)[];
};

export type ClassProgress = {
  lessons: { id: number; title: string; signs_total: number }[];
  signs_total: number;
  students: StudentProgress[];
};

export function getClassProgress(classId: number, signal?: AbortSignal) {
  return apiGet<ClassProgress>(`/classes/${classId}/progress`, signal);
}
