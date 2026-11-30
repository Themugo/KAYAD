import { describe, it, expect } from 'vitest';
import { PUBLIC_ROLES, NON_SELF_REGISTRABLE, roleForIntent, roleById } from '../../components/onboarding/roles';
import { AUTH_INTENTS } from '../../utils/authIntent';

describe('public role matrix', () => {
  it('new registrations use one personal identity or a dealer business identity', () => {
    for (const r of PUBLIC_ROLES) expect(['user', 'dealer']).toContain(r.backendRole);
    expect(PUBLIC_ROLES.some((r) => (r.id as string) === 'seller')).toBe(false);
  });
  it('never offers staff or broker roles', () => {
    for (const r of PUBLIC_ROLES) {
      expect(NON_SELF_REGISTRABLE as readonly string[]).not.toContain(r.backendRole);
      expect(NON_SELF_REGISTRABLE as readonly string[]).not.toContain(r.id);
    }
  });
  it('every intent maps to exactly one real role and back', () => {
    // 'provider' and 'professional' are legacy deep-link intents: they open the chooser (two business options), they never preselect a model.
    for (const i of AUTH_INTENTS) {
      const id = roleForIntent(i);
      if (i === 'provider' || i === 'professional') { expect(id).toBeNull(); continue; }
      expect(id).toBeTruthy();
      expect(roleById(id!).intent).toBe(i === 'seller' ? 'buyer' : i);
    }
    expect(roleForIntent('admin' as never)).toBeNull();
  });
  it('privileged-approval roles do not claim instant access', () => {
    expect(roleById('dealer').afterSignIn).toBe('/dealer/onboarding');
    expect(roleById('dealer').outcome).toMatch(/verification/i);
    expect(roleForIntent('seller')).toBe('buyer');
    expect(roleById('garage_business').afterSignIn).toContain('providerType=garage_business');
    expect(roleById('inspection_company').afterSignIn).toContain('providerType=inspection_company');
  });
  it('Auto Services shows exactly two business options and no inspector/mechanic/roadside account type', () => {
    const business = PUBLIC_ROLES.filter((r) => r.route === 'account_then_provider');
    expect(business.map((r) => r.id)).toEqual(['inspection_company', 'garage_business']);
    expect(business.map((r) => r.title)).toEqual(['Vehicle Inspection Business', 'Garage & Automotive Services Business']);
    expect(PUBLIC_ROLES.map((r) => r.id)).toEqual(['buyer', 'dealer', 'inspection_company', 'garage_business']);
    for (const r of PUBLIC_ROLES) expect(r.id).not.toMatch(/inspector|mechanic|roadside|recovery|professional/i);
  });
  it('each business option explains who, services, verification, operations, staff and specialisations', () => {
    for (const id of ['inspection_company', 'garage_business'] as const) {
      expect(roleById(id).details?.map((d) => d.label)).toEqual(['Who should register', 'Services', 'Verification', 'What you get', 'Staff', 'Specialisations']);
    }
  });
});
