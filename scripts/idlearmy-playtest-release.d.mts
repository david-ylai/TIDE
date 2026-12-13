export function formatPlaytestCompletion(date: Date): { playtestVersion: string; completedAt: string };
export function readPlaytestRelease(): ReturnType<typeof formatPlaytestCompletion> & {
  rulesVersion: string;
  summary: string;
} | null;
