'use server';

import { createClient } from '@/lib/supabase/server';

export type ProcessRoyaltyInput = {
  organisationId: string;
  assetId: string;
  sourceName: string;
  trackTitle: string;
  artistName?: string;
  isrc?: string;
  rightsCategory: 'master' | 'publishing';
  territory?: string;
  periodStart: string;
  periodEnd: string;
  amount: number;
  currency: string;
};

export type ProcessRoyaltyResult = {
  ok: boolean;
  message: string;
  data?: {
    report_id: string;
    import_line_id: string;
    calculation_run_id: string;
    run_reference: string;
    status: 'calculated' | 'review_required';
    source_total: number;
    allocated_total: number;
    held_total: number;
  };
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function processRoyaltyLine(input: ProcessRoyaltyInput): Promise<ProcessRoyaltyResult> {
  if (!input || !uuidPattern.test(input.organisationId) || !uuidPattern.test(input.assetId)) {
    return { ok: false, message: 'Select a valid organisation and catalogue asset.' };
  }
  if (!input.trackTitle?.trim() || !input.sourceName?.trim()) {
    return { ok: false, message: 'Enter the track title and royalty source.' };
  }
  if (!['master', 'publishing'].includes(input.rightsCategory)) {
    return { ok: false, message: 'Choose Master or Publishing rights.' };
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0 || !/^[A-Z]{3}$/.test(input.currency)) {
    return { ok: false, message: 'Enter a positive amount and a valid three-letter currency code.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.periodStart) || !/^\d{4}-\d{2}-\d{2}$/.test(input.periodEnd) || input.periodStart > input.periodEnd) {
    return { ok: false, message: 'Enter a valid reporting period.' };
  }

  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return { ok: false, message: 'Your session has expired. Sign in again.' };

    const { data, error } = await supabase.rpc('process_reidar_royalty_line', {
      p_organisation_id: input.organisationId,
      p_asset_id: input.assetId,
      p_source_name: input.sourceName.trim(),
      p_track_title: input.trackTitle.trim(),
      p_artist_name: input.artistName?.trim() || null,
      p_isrc: input.isrc?.trim() || null,
      p_rights_category: input.rightsCategory,
      p_territory: input.territory?.trim() || 'Worldwide',
      p_period_start: input.periodStart,
      p_period_end: input.periodEnd,
      p_amount: input.amount,
      p_currency: input.currency.toUpperCase(),
    });
    if (error) {
      console.error('[REIDAR ROYALTY PROCESSING]', { code: error.code, message: error.message });
      return { ok: false, message: error.message || 'Unable to save this royalty line.' };
    }
    const result = data as ProcessRoyaltyResult['data'];
    if (!result?.calculation_run_id) return { ok: false, message: 'The royalty operation did not return a calculation reference.' };
    return {
      ok: true,
      message: result.status === 'calculated'
        ? 'Royalty report and contributor allocations saved in Supabase.'
        : 'Royalty report saved and held for rights review. No contributor allocations were created.',
      data: result,
    };
  } catch (error) {
    console.error('[REIDAR ROYALTY ACTION]', error instanceof Error ? error.message : 'Unknown error');
    return { ok: false, message: 'Unable to process the royalty line. Check your Supabase configuration and migration status.' };
  }
}
