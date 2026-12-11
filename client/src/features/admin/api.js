const enc = (value) => encodeURIComponent(value);

/** API client for /admin endpoints. Expects shared apiRequest. */
export function createAdminApi(request) {
  const data = async (path, options) => (await request(path, options)).data;
  const query = (params = {}) => {
    const search = new URLSearchParams(
      Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '')
    ).toString();
    return search ? `?${search}` : '';
  };

  return {
    listApplications: (filters = {}) => data(`/admin/applications${query(filters)}`),
    deleteApplication: (applicationId) => data(`/admin/applications/${enc(applicationId)}`, { method: 'DELETE' }),
    listSchemes: () => data('/admin/schemes'),
    publishScheme: (scheme) => data('/admin/schemes', { method: 'POST', body: scheme }),
    createCycle: (cycle) => data('/admin/cycles', { method: 'POST', body: cycle }),
    setCycleStatus: (cycleId, status) => data(`/admin/cycles/${enc(cycleId)}/status`, { method: 'PATCH', body: { status } }),
    listUsers: () => data('/admin/users'),
    createUser: (user) => data('/admin/users', { method: 'POST', body: user }),
    updateUser: (userId, patch) => data(`/admin/users/${enc(userId)}`, { method: 'PATCH', body: patch }),
    listAudit: (filters = {}) => data(`/admin/audit${query(filters)}`)
  };
}
