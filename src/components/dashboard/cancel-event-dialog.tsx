'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatCurrency } from '@/lib/format';

interface CancelEventDialogProps {
  eventTitle: string;
  ticketCount: number;
  refundValueMinor: number;
  currency?: string;
  onConfirm: () => void;
}

export function CancelEventDialog({
  eventTitle,
  ticketCount,
  refundValueMinor,
  currency = 'USD',
  onConfirm,
}: CancelEventDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [confirmText, setConfirmText] = React.useState('');
  const [touched, setTouched] = React.useState(false);
  const canConfirm = confirmText.trim() === eventTitle;
  const invalid = touched && confirmText.trim() !== eventTitle;
  const inputId = React.useId();
  const hintId = `${inputId}-hint`;

  const handleOpenChange = (next: boolean) => {
    if (!next && submitting) return;
    setOpen(next);
    if (!next) {
      setConfirmText('');
      setTouched(false);
    }
  };

  const handleConfirm = async () => {
    if (!canConfirm || submitting) return;
    setSubmitting(true);
    try {
      await onConfirm();
      handleOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3 rounded-lg border border-border p-4">
      <p className="text-sm text-muted-foreground">
        This refunds {ticketCount} {ticketCount === 1 ? 'ticket' : 'tickets'} totalling{' '}
        {formatCurrency(refundValueMinor, currency)} and cannot be undone.
      </p>
      <div className="space-y-1.5">
        <Label htmlFor={inputId} required>
          Type “{eventTitle}” to confirm
        </Label>
        <Input
          id={inputId}
          value={confirmText}
          onChange={(e) => {
            setTouched(true);
            setConfirmText(e.target.value);
          }}
          required
          aria-invalid={invalid || undefined}
          aria-describedby={hintId}
        />
        <p id={hintId} className="text-sm text-muted-foreground">
          {canConfirm
            ? 'Confirmed. The button below is now enabled.'
            : `The text must match “${eventTitle}” exactly.`}
        </p>
      </div>
      <Button variant="destructive" disabled={!canConfirm} onClick={onConfirm}>
        Cancel event and refund
      </Button>
    </div>
  );
}
