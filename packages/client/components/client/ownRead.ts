/**
 * Whether a newly arrived message should move the channel's read marker
 */
export function marksOwnRead(
  authorId: string | undefined,
  userId: string | undefined,
  messageId: string,
  readUpTo: string | undefined,
) {
  // ids are ULIDs, so lexicographic order is chronological
  return !!authorId && authorId === userId && (readUpTo ?? "") < messageId;
}
