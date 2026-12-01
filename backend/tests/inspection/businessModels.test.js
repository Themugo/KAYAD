import { jest } from '@jest/globals';
import { createFakeSupabase } from '../helpers/fakeSupabase.js';

let fake;
jest.unstable_mockModule('../../utils/supabase.js', () => ({ getSupabase: () => fake, isSupabaseConnected: () => true }));
jest.unstable_mockModule('../../utils/logger.js', () => ({ logInfo: jest.fn(), logWarn: jest.fn(), logError: jest.fn() }));

const bm = await import('../../inspection/config/businessModels.js');
const gov = await import('../../inspection/services/providerGovernanceService.js');
const tax = await import('../../inspection/config/serviceTaxonomy.js');

const OWNER = 'bbbbbbbb-0000-4000-8000-000000000002';
const row = (id, business_type) => ({ id, user_id: OWNER, company_name: 'X', business_type, status: 'active', verification_status: 'verified', lifecycle_stage: 'ACTIVE' });

describe('two canonical Auto Services business models', () => {
  test('exactly two models; inspectors, mechanics and roadside are not models', () => {
    expect(bm.CANONICAL_BUSINESS_CODES).toEqual(['inspection_company', 'garage_business']);
    for (const bad of ['individual_inspector', 'individual_mechanic', 'roadside_recovery', 'mechanic', 'inspector', 'towing']) expect(bm.isCanonicalBusinessType(bad)).toBe(false);
  });
  test('normalizeBusinessType accepts canonical, maps the two legacy values, rejects everything else', () => {
    expect(bm.normalizeBusinessType('garage_business')).toEqual({ type: 'garage_business', legacy: null });
    expect(bm.normalizeBusinessType('inspection_company')).toEqual({ type: 'inspection_company', legacy: null });
    expect(bm.normalizeBusinessType('individual_inspector')).toEqual({ type: 'inspection_company', legacy: 'individual_inspector' });
    expect(bm.normalizeBusinessType('individual_mechanic')).toEqual({ type: 'garage_business', legacy: 'individual_mechanic' });
    for (const bad of [undefined, null, '', 'roadside_recovery', 'admin', 'GARAGE_BUSINESS', {}, 42]) expect(() => bm.normalizeBusinessType(bad)).toThrow(/Choose Vehicle Inspection Business/);
  });
  test('every taxonomy category belongs to exactly one model (no gaps, no overlap)', () => {
    const all = tax.getTaxonomy().categories.map((c) => c.code);
    const a = new Set(bm.getBusinessModel('inspection_company').allowedCategories);
    const g = new Set(bm.getBusinessModel('garage_business').allowedCategories);
    for (const c of all) expect([a.has(c), g.has(c)].filter(Boolean)).toHaveLength(1);
    expect([...a, ...g].sort()).toEqual([...all].sort());
  });
  test('roadside/recovery is a garage capability, never a model', () => {
    expect(bm.modelAllowsCategory('garage_business', 'roadside_recovery')).toBe(true);
    expect(bm.modelAllowsCategory('inspection_company', 'roadside_recovery')).toBe(false);
  });
});

describe('capability declaration is limited by the canonical model (server-enforced)', () => {
  beforeEach(() => {
    fake = createFakeSupabase({
      inspection_providers: [row('insp', 'inspection_company'), row('gar', 'garage_business'), row('legacy-null', null)],
      provider_service_capabilities: [], inspection_staff: [], provider_credentials: [], inspection_status_history: [],
    });
  });
  test('an inspection business cannot declare garage services (no automatic garage privileges)', async () => {
    await expect(gov.declareCapability(OWNER, 'insp', { category: 'diagnostics' })).rejects.toThrow(/not available to your business type/);
    await expect(gov.declareCapability(OWNER, 'insp', { category: 'roadside_recovery' })).rejects.toThrow(/not available/);
    expect((await gov.declareCapability(OWNER, 'insp', { category: 'pre_purchase_inspection' })).status).toBe('declared');
  });
  test('a garage cannot declare pre-purchase inspection (no automatic inspection certification)', async () => {
    await expect(gov.declareCapability(OWNER, 'gar', { category: 'pre_purchase_inspection' })).rejects.toThrow(/not available to your business type/);
    for (const category of ['diagnostics', 'engine_mechanical', 'roadside_recovery']) expect((await gov.declareCapability(OWNER, 'gar', { category })).status).toBe('declared');
  });
  test('an unclassified legacy row is not locked out by the rule (it is queued for admin review instead)', async () => {
    expect((await gov.declareCapability(OWNER, 'legacy-null', { category: 'diagnostics' })).status).toBe('declared');
  });
});

const disc = await import('../../inspection/services/providerDiscoveryService.js');
describe('public discovery classifies by canonical model and never widens eligibility', () => {
  const live = (id, business_type, o = {}) => ({ id, company_name: id, business_type, status: 'active', verification_status: 'verified', lifecycle_stage: 'ACTIVE', county: 'Nairobi', town: 'Nairobi', total_reviews: 0, average_rating: 0, ...o });
  beforeEach(() => {
    fake = createFakeSupabase({
      inspection_providers: [live('i1', 'inspection_company'), live('g1', 'garage_business'), live('legacy', null),
        live('pending-g', 'garage_business', { status: 'pending', verification_status: 'unverified', lifecycle_stage: 'UNDER_REVIEW' }),
        live('susp-i', 'inspection_company', { lifecycle_stage: 'SUSPENDED', status: 'suspended' })],
      provider_service_capabilities: [], inspection_staff: [],
    });
  });
  test('filters accept only canonical models; anything else is ignored, not trusted', () => {
    expect(disc.normaliseFilters({ businessType: 'garage_business' }).businessType).toBe('garage_business');
    for (const bad of ['individual_mechanic', 'roadside_recovery', "x' or 1=1", undefined]) expect(disc.normaliseFilters({ businessType: bad }).businessType).toBeNull();
  });
  // R16B (owner decision 2): only the two canonical business models are ever published; an unclassified legacy row is not.
  test('only verified, active businesses of the two canonical models appear, each tagged with its public model', async () => {
    const res = await disc.searchEligibleProviders({});
    const items = res.providers || res.items || res;
    const byId = Object.fromEntries(items.map((p) => [p.id, p]));
    expect(Object.keys(byId).sort()).toEqual(['g1', 'i1']);
    expect(byId.i1.businessModel).toEqual({ code: 'inspection_company', label: 'Vehicle Inspection Business' });
    expect(byId.g1.businessModel).toEqual({ code: 'garage_business', label: 'Garage & Automotive Services Business' });
    expect(byId.legacy).toBeUndefined();
  });
  test('public items carry no private fields', async () => {
    const res = await disc.searchEligibleProviders({});
    const items = res.providers || res.items || res;
    for (const p of items) for (const k of ['email', 'phone', 'user_id', 'registration_number', 'tax_id', 'legacy_business_type', 'business_type_review_required']) expect(JSON.stringify(p)).not.toContain(`"${k}"`);
  });
});
