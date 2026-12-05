export const applicationKeys = {
  all: ['applications'],
  mine: () => ['applications', 'mine'],
  detail: (id) => ['applications', 'detail', id],
  openSchemes: () => ['applications', 'open-schemes'],
  // Kept outside detail(id) so a detail refetch does not also refetch the AI report.
  aiCheck: (id) => ['applications', 'ai-check', id]
};
