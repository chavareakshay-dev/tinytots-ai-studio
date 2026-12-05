export type ProjectSummary = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  language: string;
  targetAge: string | null;
  updatedAt: Date;
  sceneCount: number;
  characterCount: number;
};
