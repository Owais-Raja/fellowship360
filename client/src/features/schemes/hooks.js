import { useMutation, useQuery } from '@tanstack/react-query';
import { useSchemesApi } from './SchemesApiContext.jsx';
import { schemeKeys } from './queryKeys.js';

// Published scheme versions never change, so cached data stays valid for a while.
const STALE_MS = 5 * 60 * 1000;

// Retry network/server errors briefly; never retry 4xx (not found, unauthenticated, validation).
const retryTransient = (failureCount, error) => !(error?.status >= 400 && error?.status < 500) && failureCount < 2;

export function useSchemes() {
  const api = useSchemesApi();
  return useQuery({
    queryKey: schemeKeys.list(),
    queryFn: ({ signal }) => api.listSchemes({ signal }),
    staleTime: STALE_MS,
    retry: retryTransient,
  });
}

export function useScheme(code) {
  const api = useSchemesApi();
  return useQuery({
    queryKey: schemeKeys.detail(code),
    queryFn: ({ signal }) => api.getScheme(code, { signal }),
    enabled: Boolean(code),
    staleTime: STALE_MS,
    retry: retryTransient,
  });
}

/**
 * Evaluates declared inputs against a cycle's scheme version. Used by M3's
 * application screens: mutate({ code, cycleId, inputs }) then render
 * <EligibilityResult result={data} />.
 */
export function useEvaluateEligibility() {
  const api = useSchemesApi();
  return useMutation({
    mutationFn: ({ code, cycleId, inputs }) => api.evaluateEligibility(code, { cycleId, inputs }),
  });
}
