import { User } from '../models/user.js';
import { Source } from '../models/source.js';
import { Entry } from '../models/entry.js';
import { Category } from '../models/category.js';
import { ReadReceipt } from '../models/readReceipt.js';
import { AuthToken } from '../models/authToken.js';
import { unschedulePoll } from './agendaService.js';

/**
 * Removes an account and every document stored for it: sources, their entries (articles and
 * summaries), read receipts, categories, sessions and sign-in links, and the user itself,
 * which holds the encrypted provider keys.
 *
 * The user goes last. Each step is a delete by `userId`, so if one fails the account still
 * exists, the caller is still signed in, and running the whole thing again finishes the job.
 * Sources go first and their queued polls are cancelled, so nothing new is fetched for the
 * account while the rest is removed. A poll already running at that moment can still insert
 * a few entries after the sweep; they belong to no account and no query can reach them.
 *
 * Cached images are left in object storage, as they are when a source is deleted: they are
 * copies of publishers' pictures, filed under the id of an entry that no longer exists.
 */
export async function deleteAccountData(userId: string): Promise<void> {
  const sourceIds = await Source.distinct('_id', { userId });
  await Source.deleteMany({ userId });
  for (const sourceId of sourceIds) await unschedulePoll(String(sourceId));
  await Entry.deleteMany({ userId });
  await ReadReceipt.deleteMany({ userId });
  await Category.deleteMany({ userId });
  await AuthToken.deleteMany({ userId });
  await User.deleteOne({ _id: userId });
}
