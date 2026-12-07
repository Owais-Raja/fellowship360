// Real dashboard record source backed by M3's applications repository.
function toDashboardRecord(app, documents) {
  return {
    applicationId: app.id,
    ownerId: app.ownerId,
    schemeCode: app.schemeCode,
    cycleId: app.cycleId,
    status: app.status,
    revision: app.revision,
    updatedAt: new Date(app.updatedAt).toISOString(),
    deficiencies: (app.deficiencies || []).map((item) => ({ status: item.status })),
    currentDocuments: (documents || []).map((doc) => ({
      verificationStatus: doc.versions.find((version) => version.version === doc.currentVersion).verificationStatus
    }))
  };
}

export function createApplicationsDashboardSource(repository) {
  if (!repository?.listApplicationsByOwner || !repository?.listApplications || !repository?.listDocuments) {
    throw new TypeError('createApplicationsDashboardSource needs an applications repository');
  }

  async function mapApplications(applications) {
    return Promise.all(
      applications.map(async (app) => toDashboardRecord(app, await repository.listDocuments(app.id)))
    );
  }

  return {
    async listApplicantRecords(userId) {
      return mapApplications(await repository.listApplicationsByOwner(userId));
    },

    async listReviewerRecords() {
      return mapApplications(await repository.listApplications({}));
    }
  };
}
