import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import { confirmPasswordReset, requestPasswordReset } from '../api';

export function useRequestPasswordReset() {
  return useMutation({ mutationFn: requestPasswordReset, retry: false, gcTime: 0 });
}

export function useConfirmPasswordReset() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: confirmPasswordReset,
    retry: false,
    // Do not retain the submitted password/token after this form unmounts.
    gcTime: 0,
    onSuccess: async () => {
      useAuthStore.getState().clear();
      await queryClient.cancelQueries();
      queryClient.clear();
      await navigate('/login', { replace: true, state: { passwordReset: true } });
    },
  });
}
