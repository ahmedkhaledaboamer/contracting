import { z } from 'zod';
import { amount, choice, date, quantity, text } from '../../lib/validation';

export const campaignSchema = z
  .object({ name: text(), channel: choice(), budget: amount(1), startDate: date(), endDate: date() })
  .refine((v) => v.endDate >= v.startDate, { path: ['endDate'], message: 'validation.endAfterStart' });

export const contentPostSchema = z.object({
  title: text(),
  platform: choice(),
  campaignId: choice(),
  publishAt: date()
});

export const designRequestSchema = z.object({
  title: text(),
  kind: text(),
  campaignId: choice(),
  priority: z.enum(['low', 'medium', 'high', 'critical'], { error: 'validation.required' }),
  dueDate: date()
});

/** Results entered after a campaign runs. Clicks cannot exceed impressions. */
export const campaignMetricsSchema = z
  .object({ spent: amount(0), impressions: quantity(0), clicks: quantity(0) })
  .refine((v) => v.clicks <= v.impressions, { path: ['clicks'], message: 'campaigns.metrics.clicksAboveImpressions' });

/** Period to sync from a connected ads account. */
export const campaignSyncSchema = z
  .object({ provider: choice(), from: date(), to: date() })
  .refine((v) => v.to >= v.from, { path: ['to'], message: 'validation.endAfterStart' });
