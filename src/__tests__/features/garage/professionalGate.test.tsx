// R16B (owner decision 1) — the UI explains the verification gate; the SERVER and DATABASE enforce it (see journeys 49 and 51).
import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const { org, garage, pro } = vi.hoisted(() => { const f = () => vi.fn(); return {
  org: { get: f(), listBranches: f(), listMembers: f(), listBookings: f(), myMemberships: f(), myWorklist: f() },
  garage: { dashboard: f(), jobs: f(), job: f(), assignable: f(), saveEstimate: f(), act: f(), createRequest: f(), myRequests: f(), myRequest: f(), customerAct: f() },
  pro: { mine: f(), save: f(), addQualification: f(), removeQualification: f(), submit: f(), adminQueue: f(), adminGet: f(), adminDecide: f(), adminDecideQualification: f() },
}; });
vi.mock('../../../features/InspectionMarketplace/services/organizationApi', () => ({ organizationApi: org, default: org }));
vi.mock('../../../features/InspectionMarketplace/garage/garageApi', async (orig) => { const real = await orig<any>(); return { ...real, garageApi: garage, default: garage }; });
vi.mock('../../../features/InspectionMarketplace/professional/professionalApi', async (orig) => { const real = await orig<any>(); return { ...real, professionalApi: pro, default: pro }; });

import { OrganizationWorkspace } from '../../../features/InspectionMarketplace/organization/OrganizationWorkspace';
import { GarageJobsPanel } from '../../../features/InspectionMarketplace/garage/GarageJobsPanel';

const ORG = 'g-1';
const summary = (role: string, businessType: string, professional: unknown = null) => ({ id: ORG, name: 'Alpha Garage', status: 'active', verificationStatus: 'verified', lifecycleStage: 'ACTIVE', businessType,
  you: { role, branchId: null, staffId: 's1', isOwner: role === 'owner', professional } });

beforeEach(() => {
  cleanup();
  for (const g of [org, garage, pro]) Object.values(g).forEach((m) => (m as any).mockReset());
  org.listBranches.mockResolvedValue({ branches: [] }); org.listMembers.mockResolvedValue({ members: [] });
  garage.dashboard.mockResolvedValue({ role: 'mechanic', assigned: 0, jobs: [] }); garage.jobs.mockResolvedValue({ items: [] });
  org.listBookings.mockResolvedValue({ items: [], total: 0 }); org.myWorklist.mockResolvedValue({ items: [] });
});
afterEach(() => cleanup());

describe('the member sees why no work can be assigned yet', () => {
  it.each([
    ['mechanic', 'garage_business', 'none', 'not started'],
    ['mechanic', 'garage_business', 'submitted', 'submitted'],
    ['mechanic', 'garage_business', 'suspended', 'suspended'],
    ['inspector', 'inspection_company', 'under_review', 'under review'],
    ['inspector', 'inspection_company', 'expired', 'expired'],
  ])('%s in %s with status %s shows the banner', async (profession, bt, status, phrase) => {
    org.get.mockResolvedValue(summary(profession, bt, { profession, status, eligible: false }));
    render(<OrganizationWorkspace organizationId={ORG} />);
    const banner = await screen.findByTestId('professional-standing-banner');
    expect(banner.textContent).toContain(phrase);
    expect(banner.textContent).toMatch(profession === 'mechanic' ? /repair work/ : /inspection work/);
    expect(banner.textContent).toMatch(/stay in this business/);
  });
  it('no banner for an approved member, for the owner, or for roles that are not a verified profession', async () => {
    for (const [role, prof] of [['mechanic', { profession: 'mechanic', status: 'approved', eligible: true }], ['owner', null], ['service_adviser', null]] as const) {
      org.get.mockResolvedValue(summary(role, 'garage_business', prof)); const r = render(<OrganizationWorkspace organizationId={ORG} />);
      await screen.findAllByRole('tab'); expect(screen.queryByTestId('professional-standing-banner')).toBeNull(); r.unmount();
    }
  });
  it('the banner carries status only: no reasons, notes or documents', async () => {
    org.get.mockResolvedValue(summary('mechanic', 'garage_business', { profession: 'mechanic', status: 'rejected', eligible: false, reason: 'forged certificate' } as any));
    render(<OrganizationWorkspace organizationId={ORG} />);
    expect((await screen.findByTestId('professional-standing-banner')).textContent).not.toMatch(/forged/);
  });
});

describe('the owner sees each field member\'s verification status in the team list', () => {
  it('shows verified / not verified / suspended badges for field roles only', async () => {
    org.get.mockResolvedValue(summary('owner', 'garage_business'));
    org.listMembers.mockResolvedValue({ members: [
      { id: 'm1', name: 'Wanjiru', title: 'workshop_technician', accessRole: 'mechanic', branchId: null, status: 'confirmed', isActive: true, isAvailable: true, professional: { profession: 'mechanic', status: 'approved', eligible: true } },
      { id: 'm2', name: 'Otieno', title: 'workshop_technician', accessRole: 'mechanic', branchId: null, status: 'confirmed', isActive: true, isAvailable: true, professional: { profession: 'mechanic', status: 'none', eligible: false } },
      { id: 'm3', name: 'Achieng', title: 'workshop_technician', accessRole: 'mechanic', branchId: null, status: 'confirmed', isActive: true, isAvailable: true, professional: { profession: 'mechanic', status: 'suspended', eligible: false } },
      { id: 'm4', name: 'Kamau', title: 'workshop_technician', accessRole: 'service_adviser', branchId: null, status: 'confirmed', isActive: true, isAvailable: true, professional: null },
    ] });
    render(<OrganizationWorkspace organizationId={ORG} />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Team' }));
    expect(await screen.findByText('mechanic verified')).toBeTruthy();
    expect(screen.getByText('mechanic not verified')).toBeTruthy();
    expect(screen.getByText('mechanic suspended')).toBeTruthy();
    expect(screen.queryAllByText(/service adviser.*verified/i)).toHaveLength(0);
  });
});

describe('assigning repair work', () => {
  it('explains that unverified members are not offered, without naming reasons', async () => {
    garage.jobs.mockResolvedValue({ items: [{ id: 'j1', providerId: ORG, status: 'accepted', category: 'mechanical_repair', title: 'Brake noise', description: 'x', createdAt: '2026-11-01T00:00:00Z' }] });
    garage.job.mockResolvedValue({ id: 'j1', providerId: ORG, status: 'accepted', category: 'mechanical_repair', title: 'Brake noise', description: 'x', createdAt: '2026-11-01T00:00:00Z', estimates: [], timeline: [], jobCard: null, acceptedEstimateId: 'e1' });
    garage.dashboard.mockResolvedValue({ role: 'service_adviser', awaitingReview: 0, awaitingEstimate: 0, awaitingCustomer: 0, inProgress: 0, completed: 0 });
    garage.assignable.mockResolvedValue({ staff: [{ staffId: 's9', role: 'mechanic', name: 'Wanjiru' }], unverified: [{ staffId: 's8', role: 'mechanic', name: 'Otieno', verification: 'none' }, { staffId: 's7', role: 'mechanic', name: 'Achieng', verification: 'suspended' }] });
    render(<GarageJobsPanel org={summary('service_adviser', 'garage_business') as any} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
    const note = await screen.findByText(/2 team members are not shown/);
    expect(note.textContent).toMatch(/mechanic verification is not approved or no longer current/);
    expect(note.textContent).not.toMatch(/Otieno|Achieng|suspended/);
    expect(screen.getByRole('option', { name: /Wanjiru/ })).toBeTruthy(); expect(screen.queryByRole('option', { name: /Otieno/ })).toBeNull();
  });
});
