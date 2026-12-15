import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Monitor } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useAuth } from '@/stores/auth';
import { timeAgo } from '@/lib/format';
import { PageHeader } from '@/components/ui/PageHeader';
import { Avatar } from '@/components/ui/Avatar';
import { useLogout } from '@/components/layout/UserMenu';
import { NewsletterForm } from '@/components/layout/NewsletterForm';

function Card({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-6 border-b border-line py-8 first:pt-0 md:grid-cols-[240px_1fr]">
      <div>
        <h2 className="font-semibold">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

interface ProfileForm {
  name: string; username: string; bio: string; website: string; location: string; twitter: string; github: string;
}

function ProfileSection() {
  const user = useAuth((s) => s.user)!;
  const setUser = useAuth((s) => s.setUser);
  const { register, handleSubmit, formState, setError } = useForm<ProfileForm>({
    defaultValues: {
      name: user.name, username: user.username, bio: user.profile?.bio ?? '', website: user.profile?.website ?? '',
      location: user.profile?.location ?? '', twitter: user.profile?.twitter ?? '', github: user.profile?.github ?? '',
    },
  });
  const onSubmit = handleSubmit(async (v) => {
    try {
      const res = await api.patch('/users/me', v);
      setUser(res.data.user);
      toast.success('Profile saved');
    } catch (e) {
      const fe = fieldErrors(e);
      Object.entries(fe).forEach(([k, m]) => setError(k as keyof ProfileForm, { message: m }));
      if (!Object.keys(fe).length) toast.error(errorMessage(e));
    }
  });
  const avatar = useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.append('image', file);
      return (await api.post('/users/me/avatar', form)).data.user;
    },
    onSuccess: (u) => {
      setUser(u);
      toast.success('Photo updated');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const err = (k: keyof ProfileForm) => formState.errors[k] && <p className="field-error">{formState.errors[k]?.message}</p>;

  return (
    <Card title="Profile" description="Shown on your public page and next to everything you write.">
      <div className="mb-6 flex items-center gap-4">
        <Avatar name={user.name} src={user.profile?.avatarUrl} size={72} />
        <label className="btn-outline cursor-pointer">
          {avatar.isPending ? 'Uploading…' : 'Change photo'}
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => e.target.files?.[0] && avatar.mutate(e.target.files[0])} />
        </label>
      </div>
      <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <div><label className="label" htmlFor="s-name">Name</label><input id="s-name" className="input" {...register('name', { required: 'Enter your name', minLength: { value: 2, message: 'Name is too short' } })} />{err('name')}</div>
        <div><label className="label" htmlFor="s-user">Username</label><input id="s-user" className="input" {...register('username')} />{err('username')}</div>
        <div className="sm:col-span-2"><label className="label" htmlFor="s-bio">Bio</label><textarea id="s-bio" className="input min-h-20" maxLength={500} {...register('bio')} />{err('bio')}</div>
        <div><label className="label" htmlFor="s-web">Website</label><input id="s-web" className="input" placeholder="https://" {...register('website')} />{err('website')}</div>
        <div><label className="label" htmlFor="s-loc">Location</label><input id="s-loc" className="input" {...register('location')} />{err('location')}</div>
        <div><label className="label" htmlFor="s-tw">X / Twitter handle</label><input id="s-tw" className="input" {...register('twitter')} />{err('twitter')}</div>
        <div><label className="label" htmlFor="s-gh">GitHub username</label><input id="s-gh" className="input" {...register('github')} />{err('github')}</div>
        <div className="sm:col-span-2"><button className="btn-ink" disabled={formState.isSubmitting}>Save profile</button></div>
      </form>
    </Card>
  );
}

function NotificationsSection() {
  const user = useAuth((s) => s.user)!;
  const setUser = useAuth((s) => s.setUser);
  const m = useMutation({
    mutationFn: (emailNotifications: boolean) => api.patch('/users/me', { emailNotifications }),
    onSuccess: (res) => {
      setUser(res.data.user);
      toast.success('Preference saved');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const nl = useQuery({ queryKey: ['newsletter-me'], queryFn: async () => (await api.get<{ status: string | null; unsubscribeToken: string | null }>('/newsletter/me')).data });
  const qc = useQueryClient();
  const unsub = useMutation({
    mutationFn: () => api.post('/newsletter/unsubscribe', { token: nl.data?.unsubscribeToken }),
    onSuccess: () => {
      toast.success('Unsubscribed from the newsletter');
      qc.invalidateQueries({ queryKey: ['newsletter-me'] });
    },
  });
  return (
    <Card title="Email" description={`Sent to ${user.email}`}>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 accent-[var(--accent)]" checked={user.profile?.emailNotifications ?? true} disabled={m.isPending} onChange={(e) => m.mutate(e.target.checked)} />
        <span>
          <span className="font-medium">Email me about activity</span>
          <span className="block text-sm text-muted">New followers, likes, comments, replies and review decisions. You’ll always see them in the app.</span>
        </span>
      </label>
      <div className="mt-6 rounded-lg bg-surface p-4">
        <p className="font-medium">Newsletter</p>
        {nl.data?.status === 'ACTIVE' ? (
          <div className="mt-1 flex items-center justify-between gap-3 text-sm">
            <span className="text-muted">You’re subscribed to the weekly newsletter.</span>
            <button className="btn-outline" onClick={() => unsub.mutate()} disabled={unsub.isPending}>Unsubscribe</button>
          </div>
        ) : nl.data?.status === 'PENDING' ? (
          <p className="mt-1 text-sm text-muted">Check your inbox to confirm your subscription.</p>
        ) : (
          <div className="mt-3"><NewsletterForm compact /></div>
        )}
      </div>
    </Card>
  );
}

function SecuritySection() {
  const user = useAuth((s) => s.user)!;
  const logout = useLogout();
  const qc = useQueryClient();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const change = useMutation({
    mutationFn: () => api.patch('/auth/password', { currentPassword: current || undefined, newPassword: next }),
    onSuccess: () => {
      toast.success('Password changed. Other devices were signed out.');
      setCurrent('');
      setNext('');
      qc.invalidateQueries({ queryKey: ['sessions'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const sessions = useQuery({
    queryKey: ['sessions'],
    queryFn: async () => (await api.get<{ sessions: { id: string; userAgent: string | null; createdAt: string; current: boolean }[] }>('/auth/sessions')).data.sessions,
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api.delete(`/auth/sessions/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sessions'] }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const everywhere = useMutation({ mutationFn: () => api.post('/auth/logout-all'), onSuccess: logout });

  return (
    <>
      <Card title={user.hasPassword ? 'Password' : 'Set a password'} description={user.hasPassword ? 'Changing it signs out your other devices.' : 'You signed up with Google. Add a password to sign in with email too.'}>
        <form className="max-w-sm space-y-3" onSubmit={(e) => { e.preventDefault(); change.mutate(); }}>
          {user.hasPassword && (
            <div><label className="label" htmlFor="cur-pw">Current password</label><input id="cur-pw" type="password" autoComplete="current-password" className="input" value={current} onChange={(e) => setCurrent(e.target.value)} /></div>
          )}
          <div><label className="label" htmlFor="new-pw">New password</label><input id="new-pw" type="password" autoComplete="new-password" className="input" value={next} onChange={(e) => setNext(e.target.value)} /><p className="mt-1 text-xs text-faint">At least 8 characters, with a letter and a number.</p></div>
          <button className="btn-ink" disabled={!next || change.isPending}>{user.hasPassword ? 'Change password' : 'Set password'}</button>
        </form>
      </Card>
      <Card title="Signed-in devices" description="Sign out of sessions you don’t recognise.">
        <ul className="divide-y divide-line rounded-lg border border-line">
          {sessions.data?.map((s) => (
            <li key={s.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <Monitor className="h-4 w-4 shrink-0 text-faint" />
              <div className="min-w-0 flex-1">
                <p className="truncate">{s.userAgent?.replace(/\(.*?\)/g, '').slice(0, 60) || 'Unknown device'}</p>
                <p className="text-xs text-faint">Signed in {timeAgo(s.createdAt)}</p>
              </div>
              {s.current ? <span className="chip">This device</span> : <button className="btn-ghost px-3 py-1 text-xs" onClick={() => revoke.mutate(s.id)}>Sign out</button>}
            </li>
          ))}
        </ul>
        <button className="btn-outline mt-4" onClick={() => everywhere.mutate()} disabled={everywhere.isPending}>Sign out everywhere</button>
      </Card>
    </>
  );
}

export default function SettingsPage() {
  return (
    <div>
      <PageHeader title="Settings" />
      <ProfileSection />
      <NotificationsSection />
      <SecuritySection />
    </div>
  );
}
