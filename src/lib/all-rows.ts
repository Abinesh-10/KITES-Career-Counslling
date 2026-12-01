type Page<T> = { data: T[] | null; error: { message: string } | null };

/**
 * Supabase returns at most 1,000 rows per request, and a month of 15-minute
 * times is more than that, so long lists are read a page at a time. The query
 * must have a stable order.
 */
export async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<Page<T>>, size = 1000, maxPages = 20,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const rows: T[] = [];
  for (let index = 0; index < maxPages; index++) {
    const { data, error } = await page(index * size, (index + 1) * size - 1);
    if (error) return { data: [], error };
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < size) return { data: rows, error: null };
  }
  return { data: [], error: { message: "Too many rows to read." } };
}
