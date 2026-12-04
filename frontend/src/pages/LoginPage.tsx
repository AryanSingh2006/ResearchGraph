import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { authApi } from '../api/auth';
import { Button, ErrorText, Field, Input } from '../components/ui';
import { useAuthStore } from '../store/authStore';
import AuthLayout from './AuthLayout';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const signIn = useAuthStore((s) => s.signIn);
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/';
  const login = useMutation({
    mutationFn: () => authApi.login(email.trim(), password),
    onSuccess: (tokens) => {
      signIn(tokens);
      navigate(from, { replace: true });
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate();
  };

  return (
    <AuthLayout title="Sign in to ResearchGraph" subtitle="Your maps, agent feed and experiment runs are where you left them.">
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Email">
          <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password">
          <Input type="password" autoComplete="current-password" required value={password}
            onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <ErrorText error={login.error} />
        <Button type="submit" className="w-full" loading={login.isPending}>
          {login.isPending ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
      <p className="mt-6 text-center text-body-sm text-fg-subtle">
        No account yet? <Link className="font-medium text-accent-text hover:underline" to="/register">Create one</Link>
      </p>
    </AuthLayout>
  );
}
