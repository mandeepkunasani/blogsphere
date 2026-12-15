import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { Modal } from '@/components/ui/Modal';

const REASONS = [
  ['SPAM', 'Spam or advertising'],
  ['HARASSMENT', 'Harassment or bullying'],
  ['HATE_SPEECH', 'Hate speech'],
  ['MISINFORMATION', 'False or misleading information'],
  ['PLAGIARISM', 'Plagiarism'],
  ['OTHER', 'Something else'],
] as const;

export function ReportDialog({ open, onClose, articleId, commentId }: { open: boolean; onClose: () => void; articleId: string; commentId?: string }) {
  const [reason, setReason] = useState<string>('SPAM');
  const [details, setDetails] = useState('');
  const m = useMutation({
    mutationFn: () => api.post('/reports', { articleId, commentId, reason, details: details || undefined }),
    onSuccess: () => {
      toast.success('Report sent. A moderator will review it.');
      setDetails('');
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={commentId ? 'Report comment' : 'Report article'}
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-danger" disabled={m.isPending} onClick={() => m.mutate()}>Send report</button>
        </>
      }
    >
      <fieldset className="space-y-2">
        <legend className="mb-2 text-ink">What’s wrong with it?</legend>
        {REASONS.map(([value, label]) => (
          <label key={value} className="flex cursor-pointer items-center gap-2.5 text-ink">
            <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} className="accent-[var(--accent)]" />
            {label}
          </label>
        ))}
      </fieldset>
      <label className="label mt-4" htmlFor="report-details">Details {reason !== 'OTHER' && <span className="font-normal text-faint">(optional)</span>}</label>
      <textarea id="report-details" className="input min-h-20" maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
    </Modal>
  );
}
