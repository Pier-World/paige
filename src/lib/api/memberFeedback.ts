import { supabase } from '../supabase';
import type { FeedbackInsert } from '../memberFeedback';

/**
 * Insert one feedback row. No `.select()` afterwards: members have INSERT but
 * not SELECT on their own rows, so asking for the row back would fail RLS.
 */
export async function submitMemberFeedback(row: FeedbackInsert): Promise<void> {
  const { error } = await supabase.from('member_feedback').insert(row);
  if (error) throw new Error(error.message);
}
