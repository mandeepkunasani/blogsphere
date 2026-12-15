import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Pencil, Trash2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { Category } from '@/lib/types';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState, ErrorState, RowSkeleton } from '@/components/ui/States';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { useDebounce } from '@/hooks/useDebounce';

const blank = { name: '', description: '', color: '#2563eb' };

export function CategoriesPage() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['categories'], queryFn: async () => (await api.get<{ items: Category[] }>('/categories')).data.items });
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [form, setForm] = useState(blank);
  const [deleting, setDeleting] = useState<Category | null>(null);

  const open = (c: Category | 'new') => {
    setEditing(c);
    setForm(c === 'new' ? blank : { name: c.name, description: c.description ?? '', color: c.color });
  };
  const save = useMutation({
    mutationFn: () => (editing === 'new' ? api.post('/categories', form) : api.patch(`/categories/${(editing as Category).id}`, form)),
    onSuccess: () => {
      toast.success(editing === 'new' ? 'Category created' : 'Category saved');
      setEditing(null);
      qc.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/categories/${id}`),
    onSuccess: () => {
      toast.success('Category deleted');
      setDeleting(null);
      qc.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div>
      <PageHeader title="Categories" description="The sections readers browse by. Each article has at most one." actions={<button className="btn-primary" onClick={() => open('new')}>New category</button>} />
      {list.isPending ? <RowSkeleton /> : list.isError ? <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} /> : list.data.length === 0 ? (
        <EmptyState title="No categories yet" action={<button className="btn-ink" onClick={() => open('new')}>Create the first one</button>} />
      ) : (
        <ul className="panel divide-y divide-line">
          {list.data.map((c) => (
            <li key={c.id} className="flex items-center gap-4 px-5 py-3.5">
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden />
              <div className="min-w-0 flex-1">
                <Link to={`/category/${c.slug}`} className="font-semibold hover:underline">{c.name}</Link>
                <p className="truncate text-xs text-muted">{c.description || 'No description'}, {c.articleCount} published</p>
              </div>
              <button className="btn-ghost px-2" aria-label={`Edit ${c.name}`} onClick={() => open(c)}><Pencil className="h-4 w-4" /></button>
              <button className="btn-ghost px-2 text-danger" aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c)}><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'New category' : 'Edit category'}
        footer={<><button className="btn-ghost" onClick={() => setEditing(null)}>Cancel</button><button className="btn-primary" disabled={form.name.trim().length < 2 || save.isPending} onClick={() => save.mutate()}>{editing === 'new' ? 'Create' : 'Save'}</button></>}
      >
        <div className="space-y-3 text-ink">
          <div><label className="label" htmlFor="cat-name">Name</label><input id="cat-name" className="input" maxLength={40} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="label" htmlFor="cat-desc">Description</label><textarea id="cat-desc" className="input" maxLength={240} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="flex items-center gap-3"><label className="label mb-0" htmlFor="cat-color">Colour</label><input id="cat-color" type="color" className="h-9 w-14 cursor-pointer rounded border border-line" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} /></div>
        </div>
      </Modal>
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={`Delete “${deleting?.name}”?`}
        body="Articles in this category stay published but lose their category."
        confirmLabel="Delete"
        danger
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </div>
  );
}

interface Tag { id: string; name: string; slug: string; articleCount: number }

export function TagsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const q = useDebounce(search.trim(), 300);
  const list = useQuery({ queryKey: ['admin-tags', q], queryFn: async () => (await api.get<{ items: Tag[] }>('/tags', { params: { q: q || undefined, limit: 200 } })).data.items });
  const [renaming, setRenaming] = useState<Tag | null>(null);
  const [merging, setMerging] = useState<Tag | null>(null);
  const [name, setName] = useState('');
  const [into, setInto] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-tags'] });
  const rename = useMutation({ mutationFn: () => api.patch(`/tags/${renaming!.id}`, { name }), onSuccess: () => { toast.success('Tag renamed'); setRenaming(null); refresh(); }, onError: (e) => toast.error(errorMessage(e)) });
  const merge = useMutation({ mutationFn: () => api.post(`/tags/${merging!.id}/merge`, { intoId: into }), onSuccess: () => { toast.success('Tags merged'); setMerging(null); refresh(); }, onError: (e) => toast.error(errorMessage(e)) });
  const remove = useMutation({ mutationFn: (id: string) => api.delete(`/tags/${id}`), onSuccess: () => { toast.success('Tag deleted'); refresh(); }, onError: (e) => toast.error(errorMessage(e)) });

  return (
    <div>
      <PageHeader title="Tags" description="Writers create tags as they publish. Rename typos and merge duplicates here." />
      <input type="search" aria-label="Search tags" className="input mb-4 max-w-xs" placeholder="Search tags" value={search} onChange={(e) => setSearch(e.target.value)} />
      {list.isPending ? <RowSkeleton /> : list.isError ? <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} /> : list.data.length === 0 ? (
        <EmptyState title="No tags found" />
      ) : (
        <ul className="panel divide-y divide-line">
          {list.data.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-5 py-3">
              <Link to={`/tag/${t.slug}`} className="flex-1 font-medium hover:underline">#{t.name}</Link>
              <span className="text-xs text-muted">{t.articleCount} articles</span>
              <button className="btn-ghost px-3 py-1 text-xs" onClick={() => { setRenaming(t); setName(t.name); }}>Rename</button>
              <button className="btn-ghost px-3 py-1 text-xs" onClick={() => { setMerging(t); setInto(''); }}>Merge</button>
              <button className="btn-ghost px-3 py-1 text-xs text-danger" disabled={remove.isPending} onClick={() => remove.mutate(t.id)}>Delete</button>
            </li>
          ))}
        </ul>
      )}
      <Modal open={Boolean(renaming)} onClose={() => setRenaming(null)} title="Rename tag" footer={<><button className="btn-ghost" onClick={() => setRenaming(null)}>Cancel</button><button className="btn-primary" disabled={!name.trim() || rename.isPending} onClick={() => rename.mutate()}>Rename</button></>}>
        <label className="label" htmlFor="tag-name">Name</label>
        <input id="tag-name" className="input" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
      </Modal>
      <Modal open={Boolean(merging)} onClose={() => setMerging(null)} title={`Merge #${merging?.name}`} footer={<><button className="btn-ghost" onClick={() => setMerging(null)}>Cancel</button><button className="btn-primary" disabled={!into || merge.isPending} onClick={() => merge.mutate()}>Merge</button></>}>
        <p className="mb-3">Its articles move to the tag you choose, then #{merging?.name} is removed.</p>
        <label className="label" htmlFor="merge-into">Merge into</label>
        <select id="merge-into" className="input" value={into} onChange={(e) => setInto(e.target.value)}>
          <option value="">Choose a tag</option>
          {list.data?.filter((t) => t.id !== merging?.id).map((t) => <option key={t.id} value={t.id}>#{t.name}</option>)}
        </select>
      </Modal>
    </div>
  );
}
