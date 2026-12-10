import { useSearchParams } from 'react-router-dom';
import AuthLayout from '@/layouts/AuthLayout';
import { ResetPasswordForm } from '@/features/auth/components/ResetPasswordForm';

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  return (
    <AuthLayout>
      <ResetPasswordForm key={token} token={token} />
    </AuthLayout>
  );
}
