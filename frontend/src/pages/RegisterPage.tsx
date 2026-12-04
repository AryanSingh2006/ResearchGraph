import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authApi } from '../api/auth';
import { ApiError } from '../api/client';
import { Button, ErrorText, Field, Input } from '../components/ui';
import { useAuthStore } from '../store/authStore';
import AuthLayout from './AuthLayout';

export default function RegisterPage() {
  const [form, setForm] = useState({ displayName: '', email: '', password: '' });
  const signIn = useAuthStore((s) => s.signIn);
  const navigate = useNavigate();
  const register = useMutation({
    mutationFn: () => authApi.register(form.email.trim(), form.password, form.displayName.trim()),
    onSuccess: (tokens) => {
      signIn(tokens);
      navigate('/', { replace: true });
    },
  });
  const details = register.error instanceof ApiError ? register.error.details : {};
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    register.mutate();
  };

  return (
    <AuthLayout title="Create an account" subtitle="One workspace per research question, with its own team of agents.">
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Display name" error={details.displayName}>
          <Input required maxLength={100} value={form.displayName} onChange={set('displayName')} />
        </Field>
        <Field label="Email" error={details.email}>
          <Input type="email" autoComplete="email" required value={form.email} onChange={set('email')} />
        </Field>
        <Field label="Password (at least 8 characters)" error={details.password}>
          <Input type="password" autoComplete="new-password" required minLength={8} maxLength={72}
            value={form.password} onChange={set('password')} />
        </Field>
        {Object.keys(details).length === 0 && <ErrorText error={register.error} />}
        <Button type="submit" className="w-full" loading={register.isPending}>
          {register.isPending ? 'Creating…' : 'Create account'}
        </Button>
      </form>
      <p className="mt-6 text-center text-body-sm text-fg-subtle">
        Already registered? <Link className="font-medium text-accent-text hover:underline" to="/login">Sign in</Link>
      </p>
    </AuthLayout>
  );
}
