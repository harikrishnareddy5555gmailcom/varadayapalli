import React from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { CricketBallEditDraft } from './types';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: CricketBallEditDraft | null;
  onDraftChange: (draft: CricketBallEditDraft) => void;
  onSave: () => void;
  isSaving: boolean;
};

const selectStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 10,
  border: '1.5px solid hsl(var(--border))',
  background: 'hsl(var(--card))',
  color: 'hsl(var(--foreground))',
  fontSize: 14,
};

const EVENT_TYPES = [
  { value: 'run', label: 'Dot Ball / Runs' },
  { value: 'four', label: 'Four' },
  { value: 'six', label: 'Six' },
  { value: 'wide', label: 'Wide' },
  { value: 'no_ball', label: 'No Ball' },
  { value: 'bye', label: 'Bye' },
  { value: 'leg_bye', label: 'Leg Bye' },
  { value: 'wicket', label: 'Wicket' },
];

export function CricketBallEditor({ open, onOpenChange, draft, onDraftChange, onSave, isSaving }: Props) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Edit Ball</AlertDialogTitle>
          <AlertDialogDescription>Update the recent ball and the scoreboard will refresh automatically.</AlertDialogDescription>
        </AlertDialogHeader>
        {draft && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: 'hsl(var(--muted-foreground))', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Ball {draft.overMarker}
            </div>
            <Field label="Event Type">
              <select style={selectStyle} value={draft.type} onChange={(e) => onDraftChange({ ...draft, type: e.target.value })}>
                {EVENT_TYPES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </Field>
            <Field label="Runs / Value">
              <Input type="number" value={String(draft.points)} onChange={(e) => onDraftChange({ ...draft, points: Number(e.target.value || 0) })} />
            </Field>
            <Field label="Description">
              <Input value={draft.description} onChange={(e) => onDraftChange({ ...draft, description: e.target.value })} placeholder="Optional description" />
            </Field>
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onSave} disabled={!draft || isSaving}>
            {isSaving ? 'Saving...' : 'Save Ball'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label style={{ fontSize: 12, fontWeight: 700, color: 'hsl(var(--muted-foreground))', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{label}</label>
      {children}
    </div>
  );
}
