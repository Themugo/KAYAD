import { describe, it, expect, beforeEach } from 'vitest';
import { syncServerClock, serverNow, resetServerClock, getServerClockOffset } from '../../utils/serverClock';

describe('serverClock', () => {
  beforeEach(resetServerClock);
  it('defaults to the device clock', () => { expect(Math.abs(serverNow() - Date.now())).toBeLessThan(50); });
  it('corrects a device that is 5 minutes fast', () => {
    const device = Date.now();
    syncServerClock(new Date(device - 300_000).toISOString(), device);
    expect(getServerClockOffset()).toBe(-300_000);
    expect(Math.abs(serverNow() - (Date.now() - 300_000))).toBeLessThan(50);
  });
  it('ignores a missing or invalid server time', () => {
    syncServerClock('nonsense'); syncServerClock(undefined); syncServerClock(null);
    expect(getServerClockOffset()).toBe(0);
  });
});
