import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Editor } from '@tiptap/react';
import { toast } from 'sonner';
import clsx from 'clsx';
import { ArrowLeft, Check, Eye, History, ImagePlus, PenLine, X } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { ArticleFull, ArticleStatus, TagLite } from '@/lib/types';
import { useAuth, hasRole } from '@/stores/auth';
import { dateTime, readingTime, timeAgo } from '@/lib/format';
import { safeHtml } from '@/lib/sanitize';
import { useCategories } from '@/components/layout/PublicLayout';
import { RichEditor, useArticleEditor } from '@/components/editor/RichEditor';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ErrorState, PageLoader } from '@/components/ui/States';
import { ConfirmDialog } from '@/components/ui/Modal';
import { useDebounce } from '@/hooks/useDebounce';

type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

interface Fields {
  title: string;
  excerpt: string;
  categoryId: string;
  tags: string[];
  slug: string;
  metaTitle: string;
  metaDescription: string;
  canonicalUrl: string;
  scheduledAt: string; // datetime-local value
}

const toLocalInput = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

function TagInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState('');
  const q = useDebounce(text.trim(), 200);
  const { data } = useQuery({
    queryKey: ['tags', q],
    queryFn: async () => (await api.get<{ items: TagLite[] }>('/tags', { params: { q, limit: 6 } })).data.items,
    enabled: q.length > 0,
  });
  const add = (t: string) => {
    const tag = t.trim().replace(/^#/, '').slice(0, 30);
    if (!tag || value.some((v) => v.toLowerCase() === tag.toLowerCase())) return setText('');
    if (value.length >= 5) return toast.error('Use at most 5 tags');
    onChange([...value, tag]);
    setText('');
  };
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {value.map((t) => (
          <span key={t} className="chip pr-1 text-ink">
            #{t}
            <button type="button" className="rounded-full p-0.5 hover:bg-line" aria-label={`Remove tag ${t}`} onClick={() => onChange(value.filter((v) => v !== t))}>
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
      <input
        id="tags"
        className="input mt-2"
        placeholder={value.length >= 5 ? 'Tag limit reached' : 'Add a tag and press Enter'}
        disabled={value.length >= 5}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add(text);
          } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
        }}
      />
      {data && data.length > 0 && text && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {data.filter((t) => !value.includes(t.name)).map((t) => (
            <button key={t.id} type="button" className="chip hover:text-ink" onClick={() => add(t.name)}>#{t.name}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-line py-5 last:border-0">
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function EditorForm({ initial }: { initial: ArticleFull | null }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user)!;
  const staff = hasRole(user, 'EDITOR');
  const { data: categories } = useCategories();

  const [articleId, setArticleId] = useState<string | null>(initial?.id ?? null);
  const [status, setStatus] = useState<ArticleStatus>(initial?.status ?? 'DRAFT');
  const [cover, setCover] = useState<string | null>(initial?.coverImageUrl ?? null);
  const [f, setF] = useState<Fields>({
    title: initial?.title === 'Untitled' ? '' : initial?.title ?? '',
    excerpt: initial?.excerpt ?? '',
    categoryId: initial?.categoryId ?? '',
    tags: initial?.tags.map((t) => t.name) ?? [],
    slug: initial?.slug ?? '',
    metaTitle: initial?.metaTitle ?? '',
    metaDescription: initial?.metaDescription ?? '',
    canonicalUrl: initial?.canonicalUrl ?? '',
    scheduledAt: toLocalInput(initial?.scheduledAt),
  });
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [savedAt, setSavedAt] = useState<string | null>(initial?.updatedAt ?? null);
  const [words, setWords] = useState(initial?.wordCount ?? 0);
  const [preview, setPreview] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [tick, setTick] = useState(0); // bumps on every content change, drives autosave

  const fieldsRef = useRef(f);
  fieldsRef.current = f;
  const editorRef = useRef<Editor | null>(null);
  const idRef = useRef(articleId);
  idRef.current = articleId;
  const saving = useRef<Promise<string | null> | null>(null);
  const queued = useRef(false);

  const onUpdate = useCallback((e: Editor) => {
    setWords(e.storage.characterCount.words());
    setSaveState('dirty');
    setTick((t) => t + 1);
  }, []);
  const editor = useArticleEditor(initial?.content ?? initial?.contentHtml ?? '', onUpdate);
  editorRef.current = editor;

  const set = <K extends keyof Fields>(k: K, v: Fields[K]) => {
    setF((prev) => ({ ...prev, [k]: v }));
    setSaveState('dirty');
    setTick((t) => t + 1);
  };

  /** Saves the current state. Creates the draft on the first save. Returns the article id. */
  const save = useCallback(
    async (mode: 'auto' | 'manual'): Promise<string | null> => {
      if (saving.current) {
        queued.current = true;
        return saving.current;
      }
      const ed = editorRef.current;
      const v = fieldsRef.current;
      if (!idRef.current && !v.title.trim() && (ed?.isEmpty ?? true)) return null; // nothing to save yet
      const body = {
        title: v.title.trim(),
        content: ed?.getJSON(),
        contentHtml: ed?.getHTML() ?? '',
        excerpt: v.excerpt.trim() || null,
        categoryId: v.categoryId || null,
        tags: v.tags,
        metaTitle: v.metaTitle.trim() || null,
        metaDescription: v.metaDescription.trim() || null,
        canonicalUrl: v.canonicalUrl.trim() || '',
        ...(idRef.current && v.slug && { slug: v.slug }),
        autosave: mode === 'auto',
      };
      setSaveState('saving');
      saving.current = (async () => {
        try {
          const res = idRef.current ? await api.patch(`/articles/${idRef.current}`, body) : await api.post('/articles', body);
          const a = res.data.article as ArticleFull;
          if (!idRef.current) {
            idRef.current = a.id;
            setArticleId(a.id);
            // Update the address bar without remounting the editor.
            window.history.replaceState(window.history.state, '', `/dashboard/editor/${a.id}`);
          }
          setF((prev) => ({ ...prev, slug: a.slug }));
          setStatus(a.status);
          setSavedAt(new Date().toISOString());
          setSaveState('saved');
          qc.invalidateQueries({ queryKey: ['my-articles'] });
          return a.id;
        } catch (e) {
          setSaveState('error');
          if (mode === 'manual') toast.error(errorMessage(e));
          return null;
        } finally {
          saving.current = null;
        }
      })();
      const id = await saving.current;
      if (queued.current) {
        queued.current = false;
        void save('auto');
      }
      return id;
    },
    [qc],
  );

  // Autosave 2.5 s after the last change.
  useEffect(() => {
    if (tick === 0) return;
    const t = setTimeout(() => void save('auto'), 2500);
    return () => clearTimeout(t);
  }, [tick, save]);

  // Warn before leaving with unsaved changes; save with Ctrl/Cmd+S.
  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (saveState === 'dirty' || saveState === 'saving') e.preventDefault();
    };
    const keys = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        save('manual').then((id) => id && toast.success('Draft saved'));
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('keydown', keys);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('keydown', keys);
    };
  }, [saveState, save]);

  const coverUpload = useMutation({
    mutationFn: async (file: File) => {
      const id = idRef.current ?? (await save('manual'));
      if (!id) throw new Error('Add a title before uploading a cover');
      const form = new FormData();
      form.append('image', file);
      return (await api.post(`/articles/${id}/cover`, form)).data.coverImageUrl as string;
    },
    onSuccess: (url) => {
      setCover(url);
      toast.success('Cover image updated');
    },
    onError: (e) => toast.error(e instanceof Error && !('isAxiosError' in e) ? e.message : errorMessage(e, 'Upload failed')),
  });
  const coverRemove = useMutation({
    mutationFn: () => api.delete(`/articles/${idRef.current}/cover`),
    onSuccess: () => setCover(null),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = useMutation({
    mutationFn: async () => {
      const id = await save('manual');
      if (!id) throw new Error('Add a title and some text first');
      const scheduledAt = fieldsRef.current.scheduledAt ? new Date(fieldsRef.current.scheduledAt).toISOString() : null;
      return (await api.post(`/articles/${id}/submit`, { scheduledAt })).data.article as { status: ArticleStatus; slug: string };
    },
    onSuccess: (a) => {
      setConfirmSubmit(false);
      setStatus(a.status);
      qc.invalidateQueries({ queryKey: ['my-articles'] });
      const msg = { PUBLISHED: 'Published', SCHEDULED: 'Scheduled', PENDING_REVIEW: 'Submitted for review' } as Record<string, string>;
      toast.success(msg[a.status] ?? 'Submitted');
      navigate(a.status === 'PUBLISHED' ? `/article/${a.slug}` : `/dashboard/articles?status=${a.status}`);
    },
    onError: (e) => {
      setConfirmSubmit(false);
      toast.error(e instanceof Error && !('isAxiosError' in e) ? e.message : errorMessage(e));
    },
  });
  const withdraw = useMutation({
    mutationFn: () => api.post(`/articles/${idRef.current}/withdraw`),
    onSuccess: () => {
      setStatus('DRAFT');
      toast.success('Moved back to drafts');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const revisions = useQuery({
    queryKey: ['revisions', articleId, savedAt],
    queryFn: async () => (await api.get<{ revisions: { id: string; version: number; title: string; createdAt: string; createdBy: { name: string } }[] }>(`/articles/${articleId}/revisions`)).data.revisions,
    enabled: Boolean(articleId),
  });
  const restoreRevision = useMutation({
    mutationFn: (revId: string) => api.post(`/articles/${articleId}/revisions/${revId}/restore`),
    onSuccess: async () => {
      const { data } = await api.get<{ article: ArticleFull }>(`/articles/${articleId}/edit`);
      editor?.commands.setContent((data.article.content as object) ?? data.article.contentHtml);
      setF((p) => ({ ...p, title: data.article.title, excerpt: data.article.excerpt ?? '' }));
      setSaveState('saved');
      setSavedAt(new Date().toISOString());
      toast.success('Revision restored');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const editableStatus = status === 'DRAFT' || status === 'REJECTED';
  const scheduled = Boolean(f.scheduledAt);
  const submitLabel = staff ? (scheduled ? 'Schedule' : 'Publish') : 'Submit for review';
  const saveLabel = { idle: '', dirty: 'Unsaved changes', saving: 'Saving…', saved: savedAt ? `Saved ${timeAgo(savedAt)}` : 'Saved', error: 'Couldn’t save. Retrying on next change.' }[saveState];
  const minutes = readingTime(words);
  const seoTitle = f.metaTitle || f.title || 'Untitled';
  const seoDesc = f.metaDescription || f.excerpt || 'Add an excerpt or meta description to control how this article appears in search results.';

  return (
    <div>
      {/* Top bar */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Link to="/dashboard/articles" className="btn-ghost -ml-3"><ArrowLeft className="h-4 w-4" /> Articles</Link>
        <StatusBadge status={status} />
        <span className={clsx('text-xs', saveState === 'error' ? 'text-danger' : 'text-muted')} aria-live="polite">
          {saveState === 'saved' && <Check className="mr-1 inline h-3.5 w-3.5" />}
          {saveLabel}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <button className="btn-outline" onClick={() => setPreview((p) => !p)} aria-pressed={preview}>
            {preview ? <><PenLine className="h-4 w-4" /> Edit</> : <><Eye className="h-4 w-4" /> Preview</>}
          </button>
          <button className="btn-outline" disabled={saveState === 'saving'} onClick={() => save('manual').then((id) => id && toast.success('Draft saved'))}>
            Save draft
          </button>
          {editableStatus && (
            <button className="btn-primary" disabled={submit.isPending} onClick={() => setConfirmSubmit(true)}>
              {submitLabel}
            </button>
          )}
          {(status === 'PENDING_REVIEW' || status === 'SCHEDULED') && (
            <button className="btn-outline" disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>
              {status === 'SCHEDULED' ? 'Unschedule' : 'Withdraw'}
            </button>
          )}
        </div>
      </div>

      {status === 'REJECTED' && initial?.rejectionReason && (
        <div className="mb-6 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm">
          <p className="font-semibold text-danger">Changes requested by an editor</p>
          <p className="mt-1">{initial.rejectionReason}</p>
        </div>
      )}
      {status === 'PENDING_REVIEW' && <p className="mb-6 rounded-xl bg-warn/10 px-4 py-3 text-sm">This article is waiting for an editor. You can keep editing; the editor will see your latest version.</p>}
      {status === 'PUBLISHED' && <p className="mb-6 rounded-xl bg-success/10 px-4 py-3 text-sm">This article is live. Saved changes appear to readers straight away.</p>}

      <div className="grid gap-10 xl:grid-cols-[1fr_300px]">
        <div className="min-w-0">
          {preview ? (
            <article className="mx-auto max-w-3xl">
              <p className="mb-4 text-xs text-muted">Preview, as readers will see it</p>
              <h1 className="font-serif text-4xl font-semibold leading-tight sm:text-5xl">{f.title || 'Untitled'}</h1>
              {f.excerpt && <p className="mt-4 font-serif text-xl text-muted">{f.excerpt}</p>}
              <p className="mt-4 text-sm text-muted">{user.name}, {minutes} min read</p>
              {cover && <img src={cover} alt="" className="mt-8 aspect-[16/9] w-full rounded-xl object-cover" />}
              <div className="article-body mt-8" dangerouslySetInnerHTML={{ __html: safeHtml(editor?.getHTML() ?? '') }} />
            </article>
          ) : (
            <div className="mx-auto max-w-3xl">
              <label htmlFor="title" className="sr-only">Title</label>
              <textarea
                id="title"
                rows={1}
                value={f.title}
                maxLength={200}
                placeholder="Title"
                onChange={(e) => set('title', e.target.value.replace(/\n/g, ''))}
                onInput={(e) => {
                  const el = e.currentTarget;
                  el.style.height = 'auto';
                  el.style.height = `${el.scrollHeight}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    editor?.commands.focus('start');
                  }
                }}
                className="w-full resize-none overflow-hidden bg-transparent font-serif text-4xl font-semibold leading-tight tracking-tight placeholder:text-faint/70 focus:outline-none sm:text-5xl"
              />
              <div className="mt-6">
                <RichEditor editor={editor} />
              </div>
            </div>
          )}
          <p className="sticky bottom-0 mt-8 border-t border-line bg-paper/90 py-2 text-xs text-muted backdrop-blur">
            {words.toLocaleString()} words, {minutes} min read
          </p>
        </div>

        <aside className="xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto">
          <Section title="Schedule">
            <label className="text-xs text-muted" htmlFor="schedule">Publish at (leave empty to publish on approval)</label>
            <input
              id="schedule"
              type="datetime-local"
              className="input mt-1"
              disabled={!editableStatus}
              min={toLocalInput(new Date(Date.now() + 5 * 60_000).toISOString())}
              value={f.scheduledAt}
              onChange={(e) => set('scheduledAt', e.target.value)}
            />
            {initial?.scheduledAt && status === 'SCHEDULED' && <p className="mt-2 text-xs text-muted">Goes live {dateTime(initial.scheduledAt)}</p>}
          </Section>

          <Section title="Cover image">
            {cover ? (
              <div className="relative">
                <img src={cover} alt="Cover" className="aspect-[16/9] w-full rounded-lg object-cover" />
                <div className="mt-2 flex gap-2">
                  <label className="btn-outline flex-1 cursor-pointer px-3 py-1.5 text-xs">
                    Replace
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => e.target.files?.[0] && coverUpload.mutate(e.target.files[0])} />
                  </label>
                  <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => coverRemove.mutate()}>Remove</button>
                </div>
              </div>
            ) : (
              <label className={clsx('flex aspect-[16/9] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-line text-sm text-muted hover:border-ink/40', coverUpload.isPending && 'animate-pulse')}>
                <ImagePlus className="h-5 w-5" />
                {coverUpload.isPending ? 'Uploading…' : 'Upload a cover'}
                <span className="text-xs text-faint">JPEG, PNG, WebP or GIF, up to 5 MB</span>
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => e.target.files?.[0] && coverUpload.mutate(e.target.files[0])} />
              </label>
            )}
          </Section>

          <Section title="Category and tags">
            <label className="label" htmlFor="category">Category</label>
            <select id="category" className="input" value={f.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
              <option value="">No category</option>
              {categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <label className="label mt-4" htmlFor="tags">Tags</label>
            <TagInput value={f.tags} onChange={(v) => set('tags', v)} />
          </Section>

          <Section title="Excerpt">
            <label htmlFor="excerpt" className="sr-only">Excerpt</label>
            <textarea id="excerpt" className="input min-h-24" maxLength={400} placeholder="A one- or two-sentence summary shown on cards. Left empty, the opening lines are used." value={f.excerpt} onChange={(e) => set('excerpt', e.target.value)} />
            <p className="mt-1 text-right text-xs text-faint">{f.excerpt.length}/400</p>
          </Section>

          <Section title="Search and sharing">
            <div className="mb-4 rounded-lg bg-surface p-3 text-sm">
              <p className="truncate text-xs text-success">{window.location.host}/article/{f.slug || 'your-title'}</p>
              <p className="mt-0.5 line-clamp-1 font-medium text-accent">{seoTitle}</p>
              <p className="mt-0.5 line-clamp-2 text-xs text-muted">{seoDesc}</p>
            </div>
            <label className="label" htmlFor="slug">URL slug</label>
            <input id="slug" className="input" value={f.slug} disabled={!articleId} placeholder="generated from the title" onChange={(e) => set('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-'))} />
            {status === 'PUBLISHED' && <p className="mt-1 text-xs text-warn">Changing the slug of a live article breaks existing links.</p>}
            <label className="label mt-4" htmlFor="meta-title">Meta title</label>
            <input id="meta-title" className="input" maxLength={70} value={f.metaTitle} placeholder={f.title} onChange={(e) => set('metaTitle', e.target.value)} />
            <p className="mt-1 text-right text-xs text-faint">{f.metaTitle.length}/70</p>
            <label className="label mt-2" htmlFor="meta-desc">Meta description</label>
            <textarea id="meta-desc" className="input min-h-20" maxLength={170} value={f.metaDescription} onChange={(e) => set('metaDescription', e.target.value)} />
            <p className="mt-1 text-right text-xs text-faint">{f.metaDescription.length}/170</p>
            <label className="label mt-2" htmlFor="canonical">Canonical URL</label>
            <input id="canonical" className="input" placeholder="Only if first published elsewhere" value={f.canonicalUrl} onChange={(e) => set('canonicalUrl', e.target.value)} />
          </Section>

          {articleId && (
            <Section title="Revisions">
              {revisions.data?.length ? (
                <ul className="space-y-2 text-sm">
                  {revisions.data.slice(0, 8).map((r, i) => (
                    <li key={r.id} className="flex items-center justify-between gap-2">
                      <span className="min-w-0">
                        <History className="mr-1.5 inline h-3.5 w-3.5 text-faint" />
                        Version {r.version}
                        <span className="block truncate pl-5 text-xs text-faint">{dateTime(r.createdAt)}, {r.createdBy.name}</span>
                      </span>
                      {i > 0 && (
                        <button className="btn-ghost shrink-0 px-2 py-1 text-xs" disabled={restoreRevision.isPending || !editableStatus && status !== 'PUBLISHED'} onClick={() => restoreRevision.mutate(r.id)}>
                          Restore
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted">Each manual save keeps a version you can go back to.</p>
              )}
            </Section>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={confirmSubmit}
        onClose={() => setConfirmSubmit(false)}
        title={staff ? (scheduled ? 'Schedule this article?' : 'Publish this article?') : 'Submit for review?'}
        body={
          staff
            ? scheduled
              ? `It will go live on ${dateTime(new Date(f.scheduledAt))}.`
              : 'It will be visible to readers immediately.'
            : scheduled
              ? `An editor will review it. Once approved, it goes live on ${dateTime(new Date(f.scheduledAt))}.`
              : 'An editor will review it before it goes live. You’ll get a notification when it’s approved.'
        }
        confirmLabel={submitLabel}
        busy={submit.isPending}
        onConfirm={() => submit.mutate()}
      />
    </div>
  );
}

export default function EditorPage() {
  const { id } = useParams();
  const q = useQuery({
    queryKey: ['edit', id],
    queryFn: async () => (await api.get<{ article: ArticleFull }>(`/articles/${id}/edit`)).data.article,
    enabled: Boolean(id),
    staleTime: 0,
    gcTime: 0,
  });
  if (!id) return <EditorForm key="new" initial={null} />;
  if (q.isPending) return <PageLoader />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  if (q.data.status === 'ARCHIVED') {
    return <ErrorState message="This article is archived. Restore it from your articles list to edit it." />;
  }
  return <EditorForm key={q.data.id} initial={q.data} />;
}
