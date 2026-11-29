/**
 * Auction countdowns must follow the SERVER's clock, not the visitor's. A phone that is minutes fast or slow would otherwise show the wrong
 * time left (and invite a bid after the auction has closed). The room payload carries `serverTime`; we keep the difference.
 */
let offsetMs = 0;

/** Record the difference between the server clock and this device. Ignores missing/invalid values. */
export function syncServerClock(serverIso?: string | null, receivedAt: number = Date.now()): number {
  const server = serverIso ? Date.parse(serverIso) : NaN;
  if (Number.isFinite(server)) offsetMs = server - receivedAt;
  return offsetMs;
}

/** The current time according to the server (falls back to the device clock until synced). */
export const serverNow = (): number => Date.now() + offsetMs;

export const getServerClockOffset = (): number => offsetMs;
export const resetServerClock = (): void => { offsetMs = 0; };
