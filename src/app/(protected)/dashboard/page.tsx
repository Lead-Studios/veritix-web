'use client';

import * as React from 'react';
import useSWR from 'swr';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { CheckInRate } from '@/components/analytics/check-in-rate';
import { SALES_CHART_HEIGHT, SalesChart } from '@/components/analytics/sales-chart';
import { Skeleton } from '@/components/ui/skeleton';
import { StatCard } from '@/components/dashboard/stat-card';
import { ErrorState } from '@/components/feedback/error-state';
import { formatCurrency, formatNumber } from '@/lib/format';
import type { AnalyticsSnapshot } from '@/lib/analytics';

export default function DashboardOverviewPage() {
  const { data, error, isLoading, mutate } = useSWR<AnalyticsSnapshot>('/analytics');

  const heading = <h1 className="mb-4 text-2xl font-semibold">Dashboard</h1>;

  if (isLoading) {
    return (
      <div>
        {heading}
        <p role="status" className="sr-only">
          Loading your dashboard
        </p>
        <div className="grid grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        {heading}
        <ErrorState
          title="We could not load your dashboard"
          description="Your dashboard numbers are unavailable right now. Try again."
          onRetry={() => void mutate()}
        />
      </div>
    );
  }

  const { totals, salesOverTime, currency } = data ?? {
    totals: {
      ticketsSold: 0,
      checkedIn: 0,
      grossMinor: 0,
      feesMinor: 0,
      refundedMinor: 0,
      netMinor: 0,
      checkInRate: null,
      eventCount: 0,
    },
    salesOverTime: [],
    currency: 'USD',
  };

  return (
    <div className="space-y-6">
      {heading}
      <div className="grid grid-cols-2 gap-4">
        <StatCard label="Events" value={totals.eventCount} />
        <StatCard label="Tickets sold" value={formatNumber(totals.ticketsSold)} />
        <StatCard
          label="Gross revenue"
          value={formatCurrency(totals.grossMinor, currency)}
        />
        <StatCard
          label="Check-in rate"
          value={
            totals.checkInRate === null
              ? '—'
              : `${(totals.checkInRate * 100).toFixed(1)}%`
          }
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Sales over time</CardTitle>
          <CardDescription>Tickets sold and gross revenue per day.</CardDescription>
        </CardHeader>
        <CardContent>
          <SalesChart
            points={salesOverTime}
            currency={currency}
            height={SALES_CHART_HEIGHT}
          />
        </CardContent>
      </Card>

      <CheckInRate
        range={data?.range}
        salesOverTime={salesOverTime}
        currency={currency}
      />
    </div>
  );
}
