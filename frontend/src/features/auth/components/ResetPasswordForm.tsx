import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useConfirmPasswordReset } from '../hooks/usePasswordReset';
import { resetSchema } from '../schemas';
import { isInvalidResetToken, passwordResetError } from '../errors';

export function ResetPasswordForm({ token }: { token: string }) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const mutation = useConfirmPasswordReset();
  const invalid = !token.trim() || isInvalidResetToken(mutation.error);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (invalid || mutation.isPending || mutation.isSuccess) return;
    const parsed = resetSchema.safeParse({ newPassword, confirmPassword });
    const nextErrors: Record<string, string> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (typeof key === 'string' && !nextErrors[key]) nextErrors[key] = issue.message;
      }
    }
    setErrors(nextErrors);
    if (parsed.success) mutation.mutate({ token, newPassword: parsed.data.newPassword });
  };

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold text-text-normal">Choose a new password</h2>
      {invalid ? (
        <>
          <p role="alert" className="text-sm text-danger">
            This reset link is invalid or has expired. Request a new link.
          </p>
          <Link className="text-sm text-accent hover:underline" to="/login?reset=request">
            Request a new reset link
          </Link>
        </>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          {mutation.isError && (
            <p role="alert" className="text-sm text-danger">
              {passwordResetError(mutation.error)}
            </p>
          )}
          <Input
            autoFocus
            label="New password"
            name="newPassword"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            helperText="Use at least 8 characters."
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            error={errors.newPassword}
            disabled={mutation.isPending}
          />
          <Input
            label="Confirm password"
            name="confirmPassword"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            error={errors.confirmPassword}
            disabled={mutation.isPending}
          />
          <label className="flex items-center gap-2 text-sm text-text-normal">
            <input
              type="checkbox"
              checked={showPassword}
              disabled={mutation.isPending}
              onChange={(event) => setShowPassword(event.target.checked)}
            />{' '}
            Show passwords
          </label>
          <Button type="submit" fullWidth isLoading={mutation.isPending}>
            Reset password
          </Button>
        </form>
      )}
      <Link className="text-center text-sm text-accent hover:underline" to="/login">
        Back to log in
      </Link>
    </div>
  );
}
