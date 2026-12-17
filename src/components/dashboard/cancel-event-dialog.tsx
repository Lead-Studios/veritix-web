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
  disabled?: boolean;
  onConfirm: () => void | Promise<void>;
}

export function CancelEventDialog({
  eventTitle,
  ticketCount,
  refundValueMinor,
  currency = 'USD',
  disabled = false,
  onConfirm,
}: CancelEventDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [confirmText, setConfirmText] = React.useState('');
  const [touched, setTouched] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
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
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="destructive" disabled={disabled}>
          Cancel
        </Button>
      </DialogTrigger>
      <DialogContent closeOnOverlayClick={!submitting}>
        <DialogHeader>
          <DialogTitle>Cancel {eventTitle}?</DialogTitle>
          <DialogDescription>
            This refunds {ticketCount} {ticketCount === 1 ? 'ticket' : 'tickets'} totalling{' '}
            {formatCurrency(refundValueMinor, currency)} and cannot be undone.
          </DialogDescription>
        </DialogHeader>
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
        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={submitting}>
            Keep event
          </Button>
          <Button variant="destructive" disabled={!canConfirm || submitting} onClick={() => void handleConfirm()}>
            {submitting ? 'Cancelling…' : 'Cancel event and refund'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
