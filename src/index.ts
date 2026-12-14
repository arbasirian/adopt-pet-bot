import { fetchPage, listingUrl, type Animal, type AnimalsPage } from './verhuisdieren.ts';
import { isWantedBreed } from './match.ts';
import { loadState, saveState, type State } from './state.ts';
import { sendDogAlert, sendText, type TelegramConfig } from './telegram.ts';
import { scanDogs, shouldAlert, needsFullScan } from './discovery.ts';

const STATE_FILE = process.env.STATE_FILE || 'state/seen.json';
const DRY_RUN = ['1', 'true'].includes(process.env.DRY_RUN || '');
const configuredPages = Number(process.env.PAGES_PER_RUN || 3);
const PAGES_PER_RUN = Number.isSafeInteger(configuredPages) && configuredPages > 0 ? Math.min(configuredPages, 200) : 3;

function telegramConfig(): TelegramConfig | null {
  if (DRY_RUN) return null;
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) throw new Error('Telegram secrets missing');
  return { token, chatId };
}

async function main(): Promise<number> {
  const telegram = telegramConfig();
  const existing = await loadState(STATE_FILE);
  const startedAt = new Date().toISOString();
  const state: State = existing ?? { initializedAt: startedAt, seenIds: [] };
  const full = !existing || needsFullScan(state, Date.parse(startedAt));
  const read = async (page: number): Promise<AnimalsPage> => {
    await new Promise(resolve => setTimeout(resolve, 300));
    return fetchPage(page);
  };
  let scan: Awaited<ReturnType<typeof scanDogs>>;
  try {
    scan = await scanDogs(read, PAGES_PER_RUN, full, state.lastSuccessfulCheck);
  } catch (err) {
    console.error('::warning::Discovery failed: ' + String(err));
    if (existing && !DRY_RUN) {
      state.consecutiveFailures = (state.consecutiveFailures ?? 0) + 1;
      await saveState(STATE_FILE, state);
      if (telegram && state.consecutiveFailures === 3) {
        await sendText(telegram, '⚠️ Dog search has failed three consecutive times. Check GitHub Actions.');
      }
    }
    return 1;
  }
  const matches = [...scan.dogs.values()].filter(({ animal }) => isWantedBreed(animal.race));
  console.log('Fetched ' + scan.dogs.size + ' dogs, ' + matches.length + ' matching breed.');
  const seen = new Set(state.seenIds);
  const pending = new Set(state.pendingIds ?? []);
  const status = { ...state.reservationStatus };
  if (!existing) {
    for (const { animal } of matches) {
      seen.add(animal.id);
      status[animal.id] = animal.isReserved;
    }
  } else {
    // Capture candidates before updating previous reservation status.
    for (const { animal } of matches) {
      if (animal.isReserved) pending.delete(animal.id);
      else if (shouldAlert(animal, seen, status, pending)) pending.add(animal.id);
      status[animal.id] = animal.isReserved;
    }
  }
  const persist = async () => {
    if (!DRY_RUN) await saveState(STATE_FILE, { ...state, seenIds: [...seen], pendingIds: [...pending], reservationStatus: status });
  };
  state.lastSuccessfulCheck = startedAt;
  if (scan.complete) state.lastFullScan = startedAt;
  state.consecutiveFailures = 0;
  // Save candidates first so interrupted or failed notifications can be retried.
  await persist();
  if (!existing) {
    if (telegram) await sendText(telegram, '✅ <b>adopt-pet-bot is running</b>\nTracking ' + matches.length + ' existing matching dogs.');
    return 0;
  }
  let failures = 0;
  for (const { animal, page } of matches.reverse()) {
    if (!pending.has(animal.id) || animal.isReserved) continue;
    if (!telegram) {
      console.log('[dry run] Would recheck and alert: ' + listingUrl(animal));
      continue;
    }
    try {
      // Re-read the listing's page immediately before sending. If it moved or
      // disappeared, leave it pending for a subsequent complete scan.
      const fresh = (await read(page)).animals.find(a => a.id === animal.id);
      if (!fresh) continue;
      status[fresh.id] = fresh.isReserved;
      if (fresh.isReserved || !isWantedBreed(fresh.race)) {
        pending.delete(fresh.id);
        await persist();
        continue;
      }
      await sendDogAlert(telegram, fresh);
      seen.add(fresh.id);
      pending.delete(fresh.id);
      await persist();
    } catch (err) {
      failures++;
      console.error('::error::Alert failed for #' + animal.id + ': ' + String(err));
    }
  }
  // An absent pending dog may have been withdrawn. Retain its pending status
  // for future reconciliation rather than silently marking it notified.
  return failures ? 1 : 0;
}

main().then(code => process.exit(code), err => {
  console.error('::error::' + String(err));
  process.exit(1);
});
