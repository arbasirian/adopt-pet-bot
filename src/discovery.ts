import type { Animal, AnimalsPage } from './verhuisdieren.ts';
import type { State } from './state.ts';

const DAY = 24 * 60 * 60 * 1000;
const MAX_PAGES = 200;

export function needsFullScan(state: State, now: number): boolean {
  const full = Date.parse(state.lastFullScan ?? '');
  const last = Date.parse(state.lastSuccessfulCheck ?? '');
  return !Number.isFinite(full) || !Number.isFinite(last) ||
    now - full >= DAY || now - last >= DAY || (state.pendingIds?.length ?? 0) > 0;
}

export function shouldAlert(
  animal: Animal,
  seen: ReadonlySet<number>,
  status: Readonly<Record<string, boolean>>,
  pending: ReadonlySet<number>,
): boolean {
  return !animal.isReserved && (!seen.has(animal.id) || status[animal.id] === true || pending.has(animal.id));
}

export async function scanDogs(
  read: (page: number) => Promise<AnimalsPage>,
  minimumPages: number,
  full: boolean,
  checkpoint?: string,
): Promise<{ dogs: Map<number, { animal: Animal; page: number }>; complete: boolean }> {
  const dogs = new Map<number, { animal: Animal; page: number }>();
  // Overlap the last successful scan by one hour to tolerate ordering changes.
  const cutoff = Date.parse(checkpoint ?? '') - 60 * 60 * 1000;
  let lastPage = 1;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await read(page);
    lastPage = result.lastPage;
    for (const animal of result.animals) dogs.set(animal.id, { animal, page });
    if (page >= lastPage) return { dogs, complete: true };
    const older = result.animals.length > 0 && result.animals.every(a =>
      a.publishedAt !== null && Number.isFinite(Date.parse(a.publishedAt)) && Date.parse(a.publishedAt) < cutoff);
    if (!full && page >= minimumPages && older) return { dogs, complete: false };
  }
  throw new Error('Search exceeded safety page limit; checkpoint not advanced');
}
