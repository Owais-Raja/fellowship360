import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApplicationsApi } from './ApplicationsApiContext.jsx';
import { applicationKeys } from './queryKeys.js';

// Retry network/server errors briefly; never retry 4xx (not found, forbidden, validation, conflict).
const retryTransient = (failureCount, error) => !(error?.status >= 400 && error?.status < 500) && failureCount < 2;

export function useMyApplications() {
  const api = useApplicationsApi();
  return useQuery({ queryKey: applicationKeys.mine(), queryFn: ({ signal }) => api.listMine({ signal }), retry: retryTransient });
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

/** Upload returns only { document, application }, so the detail is refetched afterwards. */
export function useUploadDocument(id) {
  const api = useApplicationsApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input) => api.upload(id, input),
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey: applicationKeys.detail(id) }),
      client.invalidateQueries({ queryKey: applicationKeys.mine() })
    ])
  });
}
