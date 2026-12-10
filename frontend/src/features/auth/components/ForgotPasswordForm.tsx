import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useRequestPasswordReset } from '../hooks/usePasswordReset';
import { forgotPasswordSchema } from '../schemas';
import { passwordResetError } from '../errors';

export function ForgotPasswordForm({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string>();
  const mutation = useRequestPasswordReset();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (mutation.isPending || mutation.isSuccess) return;
    const parsed = forgotPasswordSchema.safeParse({ email });
    setError(parsed.success ? undefined : parsed.error.issues[0]?.message);
    if (parsed.success) mutation.mutate(parsed.data);
  };

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold text-text-normal">Reset your password</h2>
      {mutation.isSuccess ? (
        <p role="status" className="text-sm text-text-normal">
          If that email is registered, a reset link has been sent.
        </p>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <p className="text-sm text-text-muted">
            Enter your email to receive a password reset link.
          </p>
          {mutation.isError && (
            <p role="alert" className="text-sm text-danger">
              {passwordResetError(mutation.error)}
            </p>
          )}
          <Input
            autoFocus
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={error}
            disabled={mutation.isPending}
          />
          <Button type="submit" fullWidth isLoading={mutation.isPending}>
            Send reset link
          </Button>
        </form>
      )}
      <Button type="button" variant="ghost" onClick={onBack}>
        Back to log in
      </Button>
    </div>
  );
}
