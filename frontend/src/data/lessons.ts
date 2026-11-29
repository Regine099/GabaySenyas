// Shape of one sign as the lesson and practice screens use it.
// The content itself lives in the database (seeded from seed/signs/signs.json) and is loaded by api/lessons.ts.
export interface Lesson {
  id: number;
  letter: string;
  type: 'static' | 'dynamic';
  steps: string[];
  tip?: string;
  image: string;
}
