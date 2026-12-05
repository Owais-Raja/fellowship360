export const applicationKeys = {
  all: ['applications'],
  mine: () => ['applications', 'mine'],
  detail: (id) => ['applications', 'detail', id],
  openSchemes: () => ['applications', 'open-schemes']
};
