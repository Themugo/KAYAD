// R16 unit tests: strict schemas, role/capability matrix, domain error mapping, and the single inspector-standing policy.
import { jest } from '@jest/globals';
import { createFakeSupabase } from '../helpers/fakeSupabase.js';

let fake;
let rpcImpl = async () => ({ data: null, error: null });
jest.unstable_mockModule('../../utils/supabase.js', () => ({ getSupabase: () => ({ ...fake, rpc: (...a) => rpcImpl(...a) }), isSupabaseConnected: () => true }));
jest.unstable_mockModule('../../utils/logger.js', () => ({ logInfo: jest.fn(), logWarn: jest.fn(), logError: jest.fn() }));

const garage = await import('../../validation/garageOperations.schema.js');
const prof = await import('../../validation/professional.schema.js');
const org = await import('../../inspection/services/organizationService.js');
const { makeDomainRpc } = await import('../../utils/domainRpc.js');
const workforce = await import('../../inspection/services/workforceService.js');
const U = '11111111-1111-4111-8111-111111111111';

describe('garage request schemas are strict', () => {
  const ok = { providerId: U, category: 'mechanical_repair', title: 'Brakes', description: 'Squeaks when braking' };
  test('accepts a valid request', () => expect(garage.requestCreateSchema.safeParse(ok).success).toBe(true));
  test.each(['status', 'total', 'requesterId', 'amount'])('rejects a browser-supplied %s', (k) => expect(garage.requestCreateSchema.safeParse({ ...ok, [k]: 1 }).success).toBe(false));
  const item = { kind: 'part', description: 'Pads', quantity: 2, unitPrice: 3333.33 };
  test('estimate lines: 2-decimal money and quantity only; no total from the client', () => {
    expect(garage.estimateSaveSchema.safeParse({ items: [item], taxBps: 1600 }).success).toBe(true);
    expect(garage.estimateSaveSchema.safeParse({ items: [{ ...item, quantity: 1.005 }] }).success).toBe(false);
    expect(garage.estimateSaveSchema.safeParse({ items: [{ ...item, unitPrice: 10.123 }] }).success).toBe(false);
    expect(garage.estimateSaveSchema.safeParse({ items: [{ ...item, unitPrice: -1 }] }).success).toBe(false);
    expect(garage.estimateSaveSchema.safeParse({ items: [{ ...item, quantity: 0 }] }).success).toBe(false);
    expect(garage.estimateSaveSchema.safeParse({ items: [item], total: 5 }).success).toBe(false);
    expect(garage.estimateSaveSchema.safeParse({ items: [item], taxBps: 3001 }).success).toBe(false);
    expect(garage.estimateSaveSchema.safeParse({ items: [] }).success).toBe(false);
    expect(garage.estimateSaveSchema.safeParse({ items: [{ ...item, unitPrice: Number.NaN }] }).success).toBe(false);
  });
  test('provider action payload cannot carry actor, status override or provider authority', () => {
    expect(garage.providerActionSchema.safeParse({ note: 'x', assignedStaffId: U }).success).toBe(true);
    for (const k of ['actorId', 'providerId', 'role', 'accessRole']) expect(garage.providerActionSchema.safeParse({ [k]: U }).success).toBe(false);
    expect(garage.providerActionSchema.safeParse({ status: 'completed' }).success).toBe(false);
  });
  test('action lists never overlap (a customer cannot use a provider action name)', () => {
    expect(garage.CUSTOMER_ACTIONS.filter((a) => garage.PROVIDER_ACTIONS.includes(a))).toEqual([]);
  });
});

describe('professional schemas', () => {
  test('the person cannot set status, reviewer, expiry or user id', () => {
    for (const k of ['status', 'decidedBy', 'expiresAt', 'userId']) expect(prof.profileUpsertSchema.safeParse({ headline: 'Master tech', [k]: 'x' }).success).toBe(false);
    expect(prof.profileUpsertSchema.safeParse({}).success).toBe(false);
  });
  test('qualification dates are plain days; decisions are enumerated', () => {
    expect(prof.qualificationSchema.safeParse({ title: 'NITA', issuer: 'NITA', expiresOn: '2031-01-01' }).success).toBe(true);
    expect(prof.qualificationSchema.safeParse({ title: 'NITA', issuer: 'NITA', expiresOn: 'tomorrow' }).success).toBe(false);
    expect(prof.adminProfileDecisionSchema.safeParse({ decision: 'approve' }).success).toBe(true);
    expect(prof.adminProfileDecisionSchema.safeParse({ decision: 'delete' }).success).toBe(false);
    expect(prof.adminQualificationDecisionSchema.safeParse({ decision: 'verify' }).success).toBe(true);
  });
});

describe('role and capability matrix', () => {
  const st = (accessRole, isOwner = false) => ({ isOwner, accessRole });
  test('garage roles exist and are the only garage-only roles', () => {
    expect(org.GARAGE_ONLY_ROLES).toEqual(['garage_admin', 'service_adviser', 'mechanic', 'recovery_operator']);
    for (const r of org.GARAGE_ONLY_ROLES) expect(org.ORG_ACCESS_ROLES).toContain(r);
  });
  test.each([
    ['owner', true, 'garage.review', true], [null, true, 'garage.execute', true],
    ['garage_admin', false, 'garage.review', true], ['service_adviser', false, 'garage.review', true],
    ['service_adviser', false, 'garage.execute', false], ['mechanic', false, 'garage.read', true], ['mechanic', false, 'garage.review', false],
    ['recovery_operator', false, 'garage.execute', true], ['recovery_operator', false, 'member.manage', false], ['mechanic', false, 'member.read', false],
    ['finance', false, 'garage.read', false], ['inspector', false, 'garage.read', false], ['garage_admin', false, 'member.manage', true],
    ['service_adviser', false, 'member.manage', false],
  ])('%s owner=%s %s -> %s', (role, owner, cap, allowed) => expect(org.can(st(role, owner), cap)).toBe(allowed));
  test('the new roles never gain inspection booking authority', () => {
    for (const r of org.GARAGE_ONLY_ROLES) for (const c of ['booking.read', 'booking.manage', 'booking.execute', 'report.read']) expect(org.can(st(r), c)).toBe(false);
  });
});

describe('domain RPC error mapping', () => {
  const rpc = makeDomainRpc({ prefix: 'GARAGE', statusByCode: { GARAGE_NOT_FOUND: 404, GARAGE_FORBIDDEN: 403 }, unavailable: 'down' });
  test('maps GARAGE_* to the status and never leaks database text', async () => {
    rpcImpl = async () => ({ data: null, error: { message: 'GARAGE_NOT_FOUND: service request not found\nCONTEXT: PL/pgSQL function x', code: 'P0001' } });
    fake = createFakeSupabase({});
    await expect(rpc('f', {})).rejects.toMatchObject({ statusCode: 404, message: 'service request not found' });
    rpcImpl = async () => ({ data: null, error: { message: 'relation "secret_table" does not exist', code: '42P01' } });
    await expect(rpc('f', {})).rejects.toMatchObject({ statusCode: 500, message: 'down' });
  });
  test('an in-band ok:false result becomes an error with its code', async () => {
    rpcImpl = async () => ({ data: { ok: false, code: 'GARAGE_FORBIDDEN', message: 'nope' }, error: null });
    await expect(rpc('f', {})).rejects.toMatchObject({ statusCode: 403, message: 'nope' });
  });
});

describe('single inspector-standing policy (R16B: approved, current professional profile only; no legacy fallback)', () => {
  const set = (rows) => { fake = createFakeSupabase({ professional_profiles: rows }); rpcImpl = async () => ({ data: null, error: null }); };
  const future = new Date(Date.now() + 86400000 * 30).toISOString(), past = new Date(Date.now() - 86400000).toISOString();
  test('the legacy ghost_checker role alone is NOT enough', async () => { set([]); expect(await workforce.inspectorStanding(U, 'ghost_checker')).toBe(false); });
  test('a plain user with no profile is denied', async () => { set([]); expect(await workforce.inspectorStanding(U, 'user')).toBe(false); });
  test('an approved, unexpired profile allows a plain user account', async () => { set([{ user_id: U, profession: 'inspector', status: 'approved', expires_at: future }]); expect(await workforce.inspectorStanding(U, 'user')).toBe(true); });
  test('an approved profile with no expiry allows', async () => { set([{ user_id: U, profession: 'inspector', status: 'approved', expires_at: null }]); expect(await workforce.inspectorStanding(U)).toBe(true); });
  test('an approved but EXPIRED profile does not allow', async () => { set([{ user_id: U, profession: 'inspector', status: 'approved', expires_at: past }]); expect(await workforce.inspectorStanding(U, 'user')).toBe(false); });
  test.each(['draft', 'submitted', 'under_review', 'more_information_required', 'rejected', 'suspended', 'revoked', 'expired'])('a %s profile DENIES, even with the legacy ghost_checker role', async (status) => {
    set([{ user_id: U, profession: 'inspector', status, expires_at: null }]);
    expect(await workforce.inspectorStanding(U, 'ghost_checker')).toBe(false);
  });
  test('an approved MECHANIC profile does not qualify a person as an inspector', async () => {
    set([{ user_id: U, profession: 'mechanic', status: 'approved', expires_at: null }]);
    expect(await workforce.inspectorStanding(U)).toBe(false);
  });
});
