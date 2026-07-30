import React from 'react';
import { Textarea } from '@/components/ui/textarea';
import { CommentaryRow, VillageMember } from './types';

type Props = {
  canCommentary: boolean;
  commentaryText: string;
  setCommentaryText: (value: string) => void;
  postPending: boolean;
  onPost: () => void;
  commentary: CommentaryRow[];
  villageMembers: VillageMember[];
};

export function CricketCommentary({
  canCommentary,
  commentaryText,
  setCommentaryText,
  postPending,
  onPost,
  commentary,
  villageMembers,
}: Props) {
  return (
    <div style={{ borderRadius: 16, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))' }}>
      <div style={{ padding: '16px 18px' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 800 }}>Commentary Feed</h3>
        {canCommentary && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
            <Textarea rows={3} placeholder="7.2 FOUR by Ravi through covers!" value={commentaryText} onChange={e => setCommentaryText(e.target.value)} />
            <button onClick={onPost} disabled={!commentaryText.trim() || postPending} style={{ alignSelf: 'flex-start', padding: '9px 14px', borderRadius: 10, background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', border: 'none', fontWeight: 800, cursor: 'pointer', opacity: !commentaryText.trim() ? 0.5 : 1 }}>
              {postPending ? 'Posting...' : 'Post Commentary'}
            </button>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 360, overflowY: 'auto' }}>
          {commentary.length > 0 ? commentary.slice(0, 10).map(entry => (
            <div key={entry.id} style={{ padding: '12px 14px', borderRadius: 14, background: 'hsl(var(--muted))' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: 'hsl(var(--primary))' }}>{entry.over_marker ?? '--'}</span>
                <span style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))' }}>{villageMembers.find(m => m.user_id === entry.created_by)?.full_name ?? 'Admin'}</span>
              </div>
              <div style={{ fontSize: 14, lineHeight: 1.5 }}>{entry.commentary}</div>
            </div>
          )) : <div style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13 }}>No commentary yet.</div>}
        </div>
      </div>
    </div>
  );
}
