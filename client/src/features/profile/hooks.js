import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.js';

export const profileKey = ['profile'];

// 4xx answers are final (not allowed, not found); only network and server errors are worth a retry.
const retryTransient = (count, error) => !(error?.status >= 400 && error?.status < 500) && count < 2;

/** The signed-in applicant's profile and how complete it is. Pass enabled=false for other roles. */
export function useProfile({ enabled = true } = {}) {
  return useQuery({
    queryKey: profileKey,
    queryFn: async ({ signal }) => (await apiRequest('/profile', { signal })).data,
    enabled,
    retry: retryTransient
  });
}

/** Saves name/phone and/or whole sections. The answer is the full updated profile. */
export function useSaveProfile() {
  const client = useQueryClient();
  const auth = useAuth();
  return useMutation({
    mutationFn: async (patch) => (await apiRequest('/profile', { method: 'PATCH', body: patch })).data,
    onSuccess: (profile) => {
      client.setQueryData(profileKey, profile);
      client.invalidateQueries({ queryKey: ['dashboard'] });
      if (auth?.user && profile?.contact) auth.updateUser?.({ ...auth.user, name: profile.contact.name, phone: profile.contact.phone || null });
    }
  });
}
