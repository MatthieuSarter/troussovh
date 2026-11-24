/** Apply `task` to every item with at most `limit` running at once, keeping the input order. */
export async function mapWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = Array.from({ length: items.length });
  let next = 0;
  // Each worker takes the next item once its previous one is done.
  async function worker(): Promise<void> {
    if (next >= items.length) {
      return;
    }
    const index = next++;
    results[index] = await task(items[index] as T);
    return worker();
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
