import type { StashEntry } from '../models/stash.model';

/** PUT /stash/entries: sets one entry's quantity (0 removes it). */
export type UpsertStashEntryRequest = StashEntry;

/**
 * POST /stash/merge: adds these quantities to what is already saved. Used
 * once when someone signs in with a stash kept in this browser, and by
 * "move what I bought into my stash".
 */
export interface MergeStashRequest {
  entries: StashEntry[];
}
