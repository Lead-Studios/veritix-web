'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import type { EventStatus } from '@/types';

interface PublishToggleProps {
  status: EventStatus;
  tierCount: number;
  disabled?: boolean;
  onPublish: () => void;
  onUnpublish: () => void;
}

export function PublishToggle({
  status,
  tierCount,
  disabled = false,
  onPublish,
  onUnpublish,
}: PublishToggleProps) {
  const publishHintId = React.useId();
  const needsTier = tierCount === 0;

  if (status === 'published') {
    return (
      <Button variant="outline" onClick={onUnpublish} disabled={disabled}>
        Unpublish
      </Button>
    );
  }

  if (status !== 'draft') return null;

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        onClick={onPublish}
        disabled={disabled || needsTier}
        aria-describedby={needsTier ? publishHintId : undefined}
      >
        Publish
      </Button>
      {needsTier && (
        <p id={publishHintId} className="text-sm text-muted-foreground">
          Add a ticket tier before publishing
        </p>
      )}
    </div>
  );
}
