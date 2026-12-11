import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApplicationsApi } from './ApplicationsApiContext.jsx';
import { applicationKeys } from './queryKeys.js';

// Retry network/server errors briefly; never retry 4xx (not found, forbidden, validation, conflict).
const retryTransient = (failureCount, error) => !(error?.status >= 400 && error?.status < 500) && failureCount < 2;

export function useMyApplications({ enabled = true } = {}) {
  const api = useApplicationsApi();
  return useQuery({ queryKey: applicationKeys.mine(), queryFn: ({ signal }) => api.listMine({ signal }), enabled, retry: retryTransient });
}

export function useApplication(id) {
  const api = useApplicationsApi();
  return useQuery({
    queryKey: applicationKeys.detail(id),
    queryFn: ({ signal }) => api.get(id, { signal }),
    enabled: Boolean(id),
    retry: retryTransient
  });
}

export function useOpenSchemes() {
  const api = useApplicationsApi();
  return useQuery({ queryKey: applicationKeys.openSchemes(), queryFn: ({ signal }) => api.listOpenSchemes({ signal }), retry: retryTransient });
}

/** Shared bookkeeping for writes that return the full application detail. */
function useDetailWrite(id, mutationFn) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (detail) => {
      client.setQueryData(applicationKeys.detail(id), detail);
      client.invalidateQueries({ queryKey: applicationKeys.mine() });
      // The saved source changed, so the server recalculates whether the AI report is stale.
      client.invalidateQueries({ queryKey: applicationKeys.aiCheck(id) });
    }
  });
}

export function useCreateApplication() {
  const api = useApplicationsApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input) => api.create(input),
    onSuccess: (detail) => {
      client.setQueryData(applicationKeys.detail(detail.id), detail);
      client.invalidateQueries({ queryKey: applicationKeys.mine() });
    }
  });
}

export function useSaveApplication(id) {
  const api = useApplicationsApi();
  return useDetailWrite(id, (input) => api.save(id, input));
}

export function useSubmitApplication(id) {
  const api = useApplicationsApi();
  return useDetailWrite(id, (input) => api.submit(id, input));
}

export function useResubmitApplication(id) {
  const api = useApplicationsApi();
  return useDetailWrite(id, (input) => api.resubmit(id, input));
}

/** Result is { outcome: 'DELETED' | 'REQUESTED', application }. A request keeps the application and flags it. */
export function useDeleteApplication(id) {
  const api = useApplicationsApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input) => api.remove(id, input),
    onSuccess: (result) => {
      // A deleted application is left alone here: the page navigates away, and a fetch for it would only 404.
      if (result.outcome !== 'DELETED') client.setQueryData(applicationKeys.detail(id), result.application);
      client.invalidateQueries({ queryKey: applicationKeys.mine() });
    }
  });
}

/** Upload returns only { document, application }, so the detail is refetched afterwards. */
export function useUploadDocument(id) {
  const api = useApplicationsApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input) => api.upload(id, input),
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey: applicationKeys.detail(id) }),
      client.invalidateQueries({ queryKey: applicationKeys.mine() }),
      client.invalidateQueries({ queryKey: applicationKeys.aiCheck(id) })
    ])
  });
}

/**
 * Latest applicant AI report, or null. GET recalculates isStale on the server.
 * Errors are reported to the panel but never block the application screens.
 */
export function useAiCheck(id, { enabled = true } = {}) {
  const api = useApplicationsApi();
  return useQuery({
    queryKey: applicationKeys.aiCheck(id),
    queryFn: ({ signal }) => api.getAiCheck(id, { signal }),
    enabled: Boolean(id) && enabled,
    retry: retryTransient
  });
}

/** POST runs the check on the saved revision. Never retried automatically (quota, 30 s budget). */
export function useRunAiCheck(id) {
  const api = useApplicationsApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ expectedRevision }) => api.runAiCheck(id, { expectedRevision }),
    onSuccess: (report) => client.setQueryData(applicationKeys.aiCheck(id), report)
  });
}

/**
 * Scheme names by code, from the published scheme list (shared cache with the
 * "Start an application" page). Returns undefined while loading or on error,
 * so callers fall back to the scheme code.
 */
export function useSchemeNames() {
  const { data } = useOpenSchemes();
  const names = new Map((Array.isArray(data) ? data : []).map((scheme) => [scheme.code, scheme.name]));
  return (code) => names.get(code);
}
