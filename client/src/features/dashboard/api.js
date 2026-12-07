// M6 D4 — dashboard API client. Pass the shared apiRequest (it adds the sign-in token and parses errors).
export function createDashboardApi(request) {
  const data = async (path, options) => (await request(path, options)).data;
  return {
    applicant: (options) => data('/dashboard/applicant', options),
    officer: (options) => data('/dashboard/officer', options)
  };
}
