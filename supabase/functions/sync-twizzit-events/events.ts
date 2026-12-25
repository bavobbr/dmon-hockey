/** A refused request must stop the sync, not look like an empty calendar. */
export async function readEvents<T>(res: Response): Promise<T[]> {
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`Twizzit request failed: ${res.status}`);
  }
  const data = await res.json();
  return Array.isArray(data) ? data : (data?.events ?? []);
}
