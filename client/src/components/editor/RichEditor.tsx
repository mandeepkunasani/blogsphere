import { useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Image } from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import clsx from 'clsx';
import { toast } from 'sonner';
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Code2, Columns3, Heading2, Heading3, ImagePlus, Italic, Link2, List,
  ListOrdered, Minus, Quote, Redo2, Rows3, Strikethrough, Table, Trash2, Underline, Undo2,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { Modal } from '@/components/ui/Modal';

export const editorExtensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    link: { openOnClick: false, autolink: true, protocols: ['http', 'https', 'mailto'], HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' } },
  }),
  Image.configure({ inline: false, allowBase64: false }),
  TableKit.configure({ table: { resizable: true } }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  Placeholder.configure({ placeholder: 'Tell your story…' }),
  CharacterCount,
];

function Btn({ on, active, label, children, disabled }: { on: () => void; active?: boolean; label: string; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={on}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={clsx('inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors disabled:opacity-30', active ? 'bg-ink text-paper' : 'text-muted hover:bg-sunken hover:text-ink')}
    >
      {children}
    </button>
  );
}

const Sep = () => <span className="mx-1 h-5 w-px bg-line" aria-hidden />;

function Toolbar({ editor }: { editor: Editor }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), strike: e.isActive('strike'),
      h2: e.isActive('heading', { level: 2 }), h3: e.isActive('heading', { level: 3 }),
      bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'), quote: e.isActive('blockquote'), code: e.isActive('codeBlock'),
      link: e.isActive('link'), table: e.isActive('table'),
      left: e.isActive({ textAlign: 'left' }), center: e.isActive({ textAlign: 'center' }), right: e.isActive({ textAlign: 'right' }),
      canUndo: e.can().undo(), canRedo: e.can().redo(),
    }),
  });

  const upload = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) return toast.error('Images must be 5 MB or smaller');
    const form = new FormData();
    form.append('image', file);
    setUploading(true);
    try {
      const { data } = await api.post('/uploads/image', form);
      editor.chain().focus().setImage({ src: data.url, alt: file.name.replace(/\.[^.]+$/, '') }).run();
    } catch (e) {
      toast.error(errorMessage(e, 'Image upload failed'));
    } finally {
      setUploading(false);
    }
  };

  const openLink = () => {
    setLinkUrl(editor.getAttributes('link').href ?? '');
    setLinkOpen(true);
  };
  const applyLink = () => {
    const url = linkUrl.trim();
    if (!url) editor.chain().focus().extendMarkRange('link').unsetLink().run();
    else if (!/^(https?:\/\/|mailto:)/i.test(url)) return toast.error('Links must start with https://, http:// or mailto:');
    else editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
    setLinkOpen(false);
  };

  const c = () => editor.chain().focus();
  return (
    <div role="toolbar" aria-label="Formatting" className="sticky top-14 z-20 -mx-1 flex flex-wrap items-center gap-0.5 rounded-xl border border-line bg-surface/95 p-1 backdrop-blur">
      <Btn label="Heading" active={s.h2} on={() => c().toggleHeading({ level: 2 }).run()}><Heading2 className="h-4 w-4" /></Btn>
      <Btn label="Subheading" active={s.h3} on={() => c().toggleHeading({ level: 3 }).run()}><Heading3 className="h-4 w-4" /></Btn>
      <Sep />
      <Btn label="Bold" active={s.bold} on={() => c().toggleBold().run()}><Bold className="h-4 w-4" /></Btn>
      <Btn label="Italic" active={s.italic} on={() => c().toggleItalic().run()}><Italic className="h-4 w-4" /></Btn>
      <Btn label="Underline" active={s.underline} on={() => c().toggleUnderline().run()}><Underline className="h-4 w-4" /></Btn>
      <Btn label="Strikethrough" active={s.strike} on={() => c().toggleStrike().run()}><Strikethrough className="h-4 w-4" /></Btn>
      <Btn label="Link" active={s.link} on={openLink}><Link2 className="h-4 w-4" /></Btn>
      <Sep />
      <Btn label="Bulleted list" active={s.bullet} on={() => c().toggleBulletList().run()}><List className="h-4 w-4" /></Btn>
      <Btn label="Numbered list" active={s.ordered} on={() => c().toggleOrderedList().run()}><ListOrdered className="h-4 w-4" /></Btn>
      <Btn label="Quote" active={s.quote} on={() => c().toggleBlockquote().run()}><Quote className="h-4 w-4" /></Btn>
      <Btn label="Code block" active={s.code} on={() => c().toggleCodeBlock().run()}><Code2 className="h-4 w-4" /></Btn>
      <Btn label="Divider" on={() => c().setHorizontalRule().run()}><Minus className="h-4 w-4" /></Btn>
      <Sep />
      <Btn label="Align left" active={s.left} on={() => c().setTextAlign('left').run()}><AlignLeft className="h-4 w-4" /></Btn>
      <Btn label="Align center" active={s.center} on={() => c().setTextAlign('center').run()}><AlignCenter className="h-4 w-4" /></Btn>
      <Btn label="Align right" active={s.right} on={() => c().setTextAlign('right').run()}><AlignRight className="h-4 w-4" /></Btn>
      <Sep />
      <Btn label={uploading ? 'Uploading image…' : 'Insert image'} disabled={uploading} on={() => fileRef.current?.click()}><ImagePlus className={clsx('h-4 w-4', uploading && 'animate-pulse')} /></Btn>
      <Btn label="Insert table" on={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table className="h-4 w-4" /></Btn>
      {s.table && (
        <>
          <Btn label="Add row" on={() => c().addRowAfter().run()}><Rows3 className="h-4 w-4" /></Btn>
          <Btn label="Add column" on={() => c().addColumnAfter().run()}><Columns3 className="h-4 w-4" /></Btn>
          <Btn label="Delete table" on={() => c().deleteTable().run()}><Trash2 className="h-4 w-4" /></Btn>
        </>
      )}
      <span className="ml-auto flex">
        <Btn label="Undo" disabled={!s.canUndo} on={() => c().undo().run()}><Undo2 className="h-4 w-4" /></Btn>
        <Btn label="Redo" disabled={!s.canRedo} on={() => c().redo().run()}><Redo2 className="h-4 w-4" /></Btn>
      </span>
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) upload(f);
          e.target.value = '';
        }}
      />
      <Modal
        open={linkOpen}
        onClose={() => setLinkOpen(false)}
        title="Link"
        footer={
          <>
            {s.link && <button className="btn-ghost mr-auto" onClick={() => { setLinkUrl(''); editor.chain().focus().extendMarkRange('link').unsetLink().run(); setLinkOpen(false); }}>Remove link</button>}
            <button className="btn-ghost" onClick={() => setLinkOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={applyLink}>Apply</button>
          </>
        }
      >
        <label className="label" htmlFor="link-url">Address</label>
        <input id="link-url" className="input" autoFocus placeholder="https://" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && applyLink()} />
      </Modal>
    </div>
  );
}

export function useArticleEditor(initial: unknown, onUpdate: (e: Editor) => void) {
  return useEditor({
    extensions: editorExtensions,
    content: (initial as string) ?? '',
    immediatelyRender: true,
    editorProps: { attributes: { class: 'article-body tiptap', 'aria-label': 'Article body', role: 'textbox', 'aria-multiline': 'true' } },
    onUpdate: ({ editor }) => onUpdate(editor),
  });
}

export function RichEditor({ editor }: { editor: Editor | null }) {
  if (!editor) return null;
  return (
    <div>
      <Toolbar editor={editor} />
      <EditorContent editor={editor} className="mt-6" />
    </div>
  );
}
