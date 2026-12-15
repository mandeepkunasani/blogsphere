import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { GoogleLogin } from '@react-oauth/google';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useAuth } from '@/stores/auth';
import type { User } from '@/lib/types';
import { Spinner } from '@/components/ui/States';
import { Seo } from '@/components/ui/Seo';

const googleEnabled = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

const password = z
  .string()
  .min(8, 'Use at least 8 characters')
  .regex(/[a-z]/i, 'Include at least one letter')
  .regex(/\d/, 'Include at least one number');

function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[calc(100vh-12rem)] max-w-md flex-col justify-center px-4 py-14">
      <Seo title={title} noindex />
      <h1 className="font-serif text-4xl font-semibold tracking-tight">{title}</h1>
      {subtitle && <p className="mt-2 text-muted">{subtitle}</p>}
      <div className="mt-8">{children}</div>
      {footer && <p className="mt-8 text-center text-sm text-muted">{footer}</p>}
    </div>
  );
}

function Field({ label, error, children, hint }: { label: string; error?: string; children: ReactNode; hint?: string }) {
  return (
    <div>
      <label className="label">
        {label}
        <div className="mt-1.5 font-normal">{children}</div>
      </label>
      {hint && !error && <p className="mt-1 text-xs text-faint">{hint}</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}

function useFinishSignIn() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  return (user: User, accessToken: string, fallback = '/') => {
    useAuth.getState().setSession(user, accessToken);
    const next = params.get('next');
    // Only allow same-site relative redirects.
    navigate(next && next.startsWith('/') && !next.startsWith('//') ? next : fallback, { replace: true });
  };
}

function GoogleButton() {
  const finish = useFinishSignIn();
  if (!googleEnabled) return null;
  return (
    <>
      <div className="flex justify-center">
        <GoogleLogin
          onSuccess={async (cred) => {
            try {
              const res = await api.post('/auth/google', { credential: cred.credential });
              finish(res.data.user, res.data.accessToken);
              toast.success(`Welcome, ${res.data.user.name.split(' ')[0]}`);
            } catch (e) {
              toast.error(errorMessage(e));
            }
          }}
          onError={() => toast.error('Google sign-in was cancelled or failed')}
          width="360"
          shape="pill"
        />
      </div>
      <div className="my-6 flex items-center gap-3 text-xs text-faint">
        <span className="h-px flex-1 bg-line" /> or with email <span className="h-px flex-1 bg-line" />
      </div>
    </>
  );
}

// ───────── Login ─────────
const loginSchema = z.object({ email: z.string().email('Enter a valid email'), password: z.string().min(1, 'Enter your password') });

export function LoginPage() {
  const finish = useFinishSignIn();
  const { register, handleSubmit, formState } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  const [error, setError] = useState<string | null>(null);
  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      const res = await api.post('/auth/login', values);
      finish(res.data.user, res.data.accessToken);
      toast.success(`Welcome back, ${res.data.user.name.split(' ')[0]}`);
    } catch (e) {
      setError(errorMessage(e));
    }
  });
  return (
    <AuthShell title="Sign in" subtitle="Pick up where you left off." footer={<>New to BlogSphere? <Link className="font-medium text-accent underline" to="/register">Create an account</Link></>}>
      <GoogleButton />
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
        <Field label="Email" error={formState.errors.email?.message}>
          <input type="email" autoComplete="email" className="input" {...register('email')} />
        </Field>
        <Field label="Password" error={formState.errors.password?.message}>
          <input type="password" autoComplete="current-password" className="input" {...register('password')} />
        </Field>
        <div className="text-right text-sm">
          <Link to="/forgot-password" className="text-muted underline hover:text-ink">Forgot your password?</Link>
        </div>
        <button className="btn-ink w-full py-2.5" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? <Spinner className="h-4 w-4 text-paper" /> : 'Sign in'}
        </button>
      </form>
      <details className="mt-8 rounded-lg border border-dashed border-line px-4 py-3 text-xs text-muted">
        <summary className="cursor-pointer font-medium text-ink">Demo accounts</summary>
        <p className="mt-2">Password for all: <code>Password123</code></p>
        <ul className="mt-1 space-y-0.5">
          <li>admin@blogsphere.dev (administrator)</li>
          <li>editor@blogsphere.dev (editor)</li>
          <li>maya@blogsphere.dev (author)</li>
          <li>reader@blogsphere.dev (reader)</li>
        </ul>
      </details>
    </AuthShell>
  );
}

// ───────── Register ─────────
const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name'),
  email: z.string().email('Enter a valid email'),
  password,
  wantsToWrite: z.boolean(),
});

export function RegisterPage() {
  const finish = useFinishSignIn();
  const { register, handleSubmit, formState, setError } = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: { wantsToWrite: true },
  });
  const [error, setFormError] = useState<string | null>(null);
  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const res = await api.post('/auth/register', values);
      finish(res.data.user, res.data.accessToken, values.wantsToWrite ? '/dashboard' : '/');
      toast.success('Account created. Check your inbox to verify your email.');
    } catch (e) {
      const fields = fieldErrors(e);
      Object.entries(fields).forEach(([k, v]) => setError(k as 'email', { message: v }));
      if (!Object.keys(fields).length) setFormError(errorMessage(e));
    }
  });
  return (
    <AuthShell title="Create your account" subtitle="Read, follow writers, and publish your own work." footer={<>Already have an account? <Link className="font-medium text-accent underline" to="/login">Sign in</Link></>}>
      <GoogleButton />
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
        <Field label="Name" error={formState.errors.name?.message}>
          <input autoComplete="name" className="input" {...register('name')} />
        </Field>
        <Field label="Email" error={formState.errors.email?.message}>
          <input type="email" autoComplete="email" className="input" {...register('email')} />
        </Field>
        <Field label="Password" error={formState.errors.password?.message} hint="At least 8 characters, with a letter and a number.">
          <input type="password" autoComplete="new-password" className="input" {...register('password')} />
        </Field>
        <label className="flex items-start gap-2.5 rounded-lg bg-surface p-3 text-sm">
          <input type="checkbox" className="mt-0.5 accent-[var(--accent)]" {...register('wantsToWrite')} />
          <span>
            <span className="font-medium">I want to write</span>
            <span className="block text-muted">You’ll get a writer’s dashboard. You can switch this on later, too.</span>
          </span>
        </label>
        <button className="btn-ink w-full py-2.5" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? <Spinner className="h-4 w-4 text-paper" /> : 'Create account'}
        </button>
      </form>
    </AuthShell>
  );
}

// ───────── Forgot / reset ─────────
export function ForgotPasswordPage() {
  const { register, handleSubmit, formState } = useForm<{ email: string }>({ resolver: zodResolver(z.object({ email: z.string().email('Enter a valid email') })) });
  const [sent, setSent] = useState<string | null>(null);
  const onSubmit = handleSubmit(async (values) => {
    try {
      const res = await api.post('/auth/forgot-password', values);
      setSent(res.data.message);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  });
  return (
    <AuthShell title="Reset your password" subtitle="We’ll email you a link to choose a new one." footer={<Link className="underline" to="/login">Back to sign in</Link>}>
      {sent ? (
        <p className="rounded-lg bg-accent-soft px-4 py-3 text-sm">{sent}.</p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Field label="Email" error={formState.errors.email?.message}>
            <input type="email" autoComplete="email" className="input" {...register('email')} />
          </Field>
          <button className="btn-ink w-full py-2.5" disabled={formState.isSubmitting}>Send reset link</button>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const schema = z.object({ password, confirm: z.string() }).refine((v) => v.password === v.confirm, { message: 'Passwords don’t match', path: ['confirm'] });
  const { register, handleSubmit, formState } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const onSubmit = handleSubmit(async (values) => {
    try {
      await api.post('/auth/reset-password', { token, password: values.password });
      useAuth.getState().clear();
      toast.success('Password updated. Sign in with your new password.');
      navigate('/login', { replace: true });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  });
  if (!token) return <AuthShell title="Reset link missing" subtitle="Open the link from your email again, or request a new one." footer={<Link className="underline" to="/forgot-password">Request a new link</Link>}>{null}</AuthShell>;
  return (
    <AuthShell title="Choose a new password">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="New password" error={formState.errors.password?.message} hint="At least 8 characters, with a letter and a number.">
          <input type="password" autoComplete="new-password" className="input" {...register('password')} />
        </Field>
        <Field label="Confirm password" error={formState.errors.confirm?.message}>
          <input type="password" autoComplete="new-password" className="input" {...register('confirm')} />
        </Field>
        <button className="btn-ink w-full py-2.5" disabled={formState.isSubmitting}>Update password</button>
      </form>
    </AuthShell>
  );
}

// ───────── Verify email ─────────
export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [state, setState] = useState<'loading' | 'done' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    if (!token) {
      setState('error');
      setMessage('This link is missing its token.');
      return;
    }
    api.post('/auth/verify-email', { token }).then(
      () => {
        setState('done');
        const user = useAuth.getState().user;
        if (user) useAuth.getState().setUser({ ...user, emailVerified: true });
      },
      (e) => {
        setState('error');
        setMessage(errorMessage(e));
      },
    );
  }, [token]);
  return (
    <AuthShell title="Email verification">
      {state === 'loading' && <Spinner />}
      {state === 'done' && (
        <div>
          <p className="rounded-lg bg-success/10 px-4 py-3 text-sm text-success">Your email is verified. You can now publish and comment.</p>
          <Link to="/dashboard" className="btn-ink mt-6">Go to your dashboard</Link>
        </div>
      )}
      {state === 'error' && (
        <div>
          <p role="alert" className="rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">{message}</p>
          <p className="mt-4 text-sm text-muted">Signed in? You can send a new link from your dashboard.</p>
        </div>
      )}
    </AuthShell>
  );
}
