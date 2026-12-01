import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const { org, garage, pro } = vi.hoisted(() => { const f = () => vi.fn(); return {
  org: { get: f(), listBranches: f(), listMembers: f(), listBookings: f(), myMemberships: f(), myWorklist: f() },
  garage: { dashboard: f(), jobs: f(), job: f(), assignable: f(), saveEstimate: f(), act: f(), createRequest: f(), myRequests: f(), myRequest: f(), customerAct: f() },
  pro: { mine: f(), save: f(), addQualification: f(), removeQualification: f(), submit: f(), adminQueue: f(), adminAttention: f(), adminGet: f(), adminDecide: f(), adminDecideQualification: f() },
}; });
vi.mock('../../../features/InspectionMarketplace/services/organizationApi', () => ({ organizationApi: org, default: org }));
vi.mock('../../../features/InspectionMarketplace/garage/garageApi', async (orig) => { const real = await orig<any>(); return { ...real, garageApi: garage, default: garage }; });
vi.mock('../../../features/InspectionMarketplace/professional/professionalApi', async (orig) => { const real = await orig<any>(); return { ...real, professionalApi: pro, default: pro }; });

import { OrganizationWorkspace } from '../../../features/InspectionMarketplace/organization/OrganizationWorkspace';
import { GarageJobsPanel } from '../../../features/InspectionMarketplace/garage/GarageJobsPanel';
import { MyServiceRequests } from '../../../features/InspectionMarketplace/garage/MyServiceRequests';
import { RequestServiceForm } from '../../../features/InspectionMarketplace/garage/RequestServiceForm';
import { ProfessionalPortal } from '../../../features/InspectionMarketplace/professional/ProfessionalPortal';
import AdminProfessionalVerification from '../../../features/AdminProfessionalVerification';
import { previewTotals } from '../../../features/InspectionMarketplace/garage/garageApi';
import { invitableRoles, can } from '../../../features/InspectionMarketplace/organization/orgAccess';

const ORG = 'g-1';
const summary = (role: string, businessType: string | null = 'garage_business') => ({ id: ORG, name: 'Alpha Garage', status: 'active', verificationStatus: 'verified', lifecycleStage: 'ACTIVE', businessType, you: { role, branchId: null, staffId: 's-1', isOwner: role === 'owner' } });
const job = (o: Record<string, unknown> = {}) => ({ id: 'j1', providerId: ORG, status: 'requested', category: 'mechanical_repair', title: 'Brake noise', description: 'Squeaks', createdAt: '2026-11-01T10:00:00Z', updatedAt: '2026-11-01T10:00:00Z', ...o });
const detail = (o: Record<string, unknown> = {}) => ({ ...job(), estimates: [], timeline: [], jobCard: null, ...o });

beforeEach(() => {
  cleanup();
  for (const g of [org, garage, pro]) Object.values(g).forEach((m) => (m as any).mockReset());
  org.listBranches.mockResolvedValue({ branches: [] }); org.listMembers.mockResolvedValue({ members: [] });
  garage.dashboard.mockResolvedValue({ role: 'owner', awaitingReview: 1, awaitingEstimate: 0, awaitingCustomer: 0, inProgress: 0, completed: 0 });
  garage.jobs.mockResolvedValue({ items: [job()] }); garage.job.mockResolvedValue(detail()); garage.assignable.mockResolvedValue({ staff: [] });
});
afterEach(() => cleanup());

describe('garage role -> screens', () => {
  it.each([
    ['owner', ['Service requests', 'Branches', 'Team', 'Report']], ['garage_admin', ['Service requests', 'Branches', 'Team']],
    ['service_adviser', ['Service requests', 'Branches']], ['mechanic', ['My jobs', 'Branches']], ['recovery_operator', ['My jobs', 'Branches']],
  ])('%s sees exactly %j', async (role, labels) => {
    org.get.mockResolvedValue(summary(role));
    render(<OrganizationWorkspace organizationId={ORG} />);
    await screen.findByRole('tablist');
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(labels);
  });
  it('a garage never shows the inspection bookings tab; an inspection business never shows service requests', async () => {
    org.get.mockResolvedValue(summary('owner')); org.listBookings.mockResolvedValue({ items: [], total: 0 });
    const a = render(<OrganizationWorkspace organizationId={ORG} />); await screen.findByRole('tablist');
    expect(screen.queryByRole('tab', { name: 'Bookings' })).toBeNull(); a.unmount();
    org.get.mockResolvedValue(summary('owner', 'inspection_company')); render(<OrganizationWorkspace organizationId={ORG} />); await screen.findByRole('tablist');
    expect(screen.queryByRole('tab', { name: 'Service requests' })).toBeNull(); expect(screen.getByRole('tab', { name: 'Bookings' })).toBeTruthy();
  });
  it('invitable roles never mix the two business models', () => {
    const g = invitableRoles('owner', 'garage_business'); const i = invitableRoles('owner', 'inspection_company');
    expect(g).toEqual(expect.arrayContaining(['garage_admin', 'service_adviser', 'mechanic', 'recovery_operator'])); expect(g).not.toContain('inspector'); expect(g).not.toContain('report_reviewer');
    expect(i).toContain('inspector'); expect(i.filter((r) => ['garage_admin', 'service_adviser', 'mechanic', 'recovery_operator'].includes(r))).toEqual([]);
    expect(invitableRoles('garage_admin', 'garage_business')).not.toContain('garage_admin'); expect(invitableRoles('mechanic', 'garage_business')).toEqual([]);
    expect(can('mechanic', 'team')).toBe(false); expect(can('garage_admin', 'teamManage')).toBe(true);
  });
});

describe('garage jobs panel', () => {
  it('an adviser can accept; decline and question need a note', async () => {
    render(<GarageJobsPanel org={summary('service_adviser') as any} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
    const accept = await screen.findByRole('button', { name: 'Accept request' });
    expect((screen.getByRole('button', { name: 'Decline' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Ask a question' }) as HTMLButtonElement).disabled).toBe(true);
    garage.act.mockResolvedValue({ job: job({ status: 'garage_accepted' }) });
    fireEvent.click(accept);
    await waitFor(() => expect(garage.act).toHaveBeenCalledWith(ORG, 'j1', 'review_accept', {}));
  });
  it('a mechanic does not get review, estimate or money controls', async () => {
    garage.job.mockResolvedValue(detail({ status: 'in_progress', jobCard: { id: 'c1', kind: 'repair', status: 'in_progress', assignedStaffId: 's-1', checklist: [{ item: 'Torque nuts', done: false }], internalNotes: 'note' } }));
    render(<GarageJobsPanel org={summary('mechanic') as any} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
    await screen.findByText('Job card');
    expect(screen.queryByRole('button', { name: 'Accept request' })).toBeNull();
    expect(screen.queryByRole('heading', { name: /Estimate/ })).toBeNull();
    expect(document.body.textContent).not.toMatch(/KES/);
    expect(screen.queryByRole('button', { name: /Cancel this job/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Mark completed' })).toBeTruthy();
    expect(screen.queryByText('Open the job card')).toBeNull();
  });
  it('the estimate editor previews decimal-safe totals and sends line inputs only (never a total)', async () => {
    garage.job.mockResolvedValue(detail({ status: 'garage_accepted' }));
    render(<GarageJobsPanel org={summary('service_adviser') as any} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
    fireEvent.change(await screen.findByLabelText('Line 1 description'), { target: { value: 'Brake pads' } });
    fireEvent.change(screen.getByLabelText('Line 1 type'), { target: { value: 'part' } });
    fireEvent.change(screen.getByLabelText('Line 1 quantity'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Line 1 unit price'), { target: { value: '3333.33' } });
    fireEvent.change(screen.getByLabelText(/Tax rate/), { target: { value: '16' } });
    expect(screen.getByText(/KES 7,733\.33/)).toBeTruthy();   // 6666.66 + 1066.67 tax = 7733.33
    garage.saveEstimate.mockResolvedValue({}); fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(garage.saveEstimate).toHaveBeenCalled());
    const body = garage.saveEstimate.mock.calls[0][2];
    expect(body).toEqual({ items: [{ kind: 'part', description: 'Brake pads', quantity: 2, unitPrice: 3333.33 }], taxBps: 1600 });
    expect(JSON.stringify(body)).not.toMatch(/total|status/i);
  });
  it('over-precise numbers disable saving', async () => {
    garage.job.mockResolvedValue(detail({ status: 'garage_accepted' }));
    render(<GarageJobsPanel org={summary('owner') as any} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
    fireEvent.change(await screen.findByLabelText('Line 1 description'), { target: { value: 'Labour' } });
    fireEvent.change(screen.getByLabelText('Line 1 unit price'), { target: { value: '10.005' } });
    expect((screen.getByRole('button', { name: 'Save draft' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('previewTotals uses integer arithmetic', () => {
    expect(previewTotals([{ quantity: 2, unitPrice: 3333.33 }, { quantity: 1.5, unitPrice: 1000 }], 1600)).toEqual({ subtotal: 8166.66, tax: 1306.67, total: 9473.33 });
    expect(previewTotals([{ quantity: 3, unitPrice: 0.1 }], 0).total).toBe(0.3);
  });
});

describe('customer service requests', () => {
  it('a sent estimate can be accepted with its id; no internal text is shown', async () => {
    garage.myRequests.mockResolvedValue({ items: [job({ status: 'quoted' })] });
    garage.myRequest.mockResolvedValue(detail({ status: 'quoted', estimates: [{ id: 'e1', version: 1, status: 'sent', currency: 'KES', subtotal: 100, taxBps: 0, taxAmount: 0, total: 100, items: [{ kind: 'labour', description: 'Fitting', quantity: 1, unitPrice: 100, lineTotal: 100 }] }], timeline: [{ id: 't', type: 'estimate_sent', at: '2026-11-02T10:00:00Z' }] }));
    garage.customerAct.mockResolvedValue(job({ status: 'accepted' }));
    render(<MyServiceRequests />);
    fireEvent.click(await screen.findByRole('button', { name: 'View' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Accept estimate' }));
    await waitFor(() => expect(garage.customerAct).toHaveBeenCalledWith('j1', 'estimate_accept', { estimateId: 'e1' }));
    expect(document.body.textContent).not.toMatch(/internal/i);
  });
  it('a clarification question can be answered', async () => {
    garage.myRequests.mockResolvedValue({ items: [job({ status: 'clarification_requested' })] });
    garage.myRequest.mockResolvedValue(detail({ status: 'clarification_requested', decisionNote: 'Which axle?' }));
    garage.customerAct.mockResolvedValue(job());
    render(<MyServiceRequests />);
    fireEvent.click(await screen.findByRole('button', { name: 'View' }));
    expect(await screen.findByText(/Which axle\?/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'Front' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send answer' }));
    await waitFor(() => expect(garage.customerAct).toHaveBeenCalledWith('j1', 'clarify_reply', { note: 'Front' }));
  });
  it('the request form reuses ONE idempotency key across a retry, sends no price/status, and needs a location for recovery', async () => {
    garage.createRequest.mockRejectedValueOnce({ response: { status: 503, data: { message: 'try again' } } }).mockResolvedValueOnce({});
    render(<RequestServiceForm providerId="p1" garageName="Alpha" categories={[{ code: 'mechanical_repair', label: 'Repairs' }, { code: 'roadside_recovery', label: 'Recovery' }]} />);
    fireEvent.change(screen.getByLabelText('Short title'), { target: { value: 'Brake noise' } });
    fireEvent.change(screen.getByLabelText('What do you need?'), { target: { value: 'Squeaks when braking' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await screen.findByText(/Request sent to Alpha/);
    const [b1, k1] = garage.createRequest.mock.calls[0]; const [, k2] = garage.createRequest.mock.calls[1];
    expect(k1).toBe(k2); expect(k1.length).toBeGreaterThanOrEqual(8);
    expect(Object.keys(JSON.parse(JSON.stringify(b1))).sort()).toEqual(['category', 'description', 'providerId', 'title']);
    cleanup();
    render(<RequestServiceForm providerId="p1" garageName="Alpha" categories={[{ code: 'roadside_recovery', label: 'Recovery' }]} />);
    fireEvent.change(screen.getByLabelText('Short title'), { target: { value: 'Tow needed' } });
    fireEvent.change(screen.getByLabelText('What do you need?'), { target: { value: 'Will not start' } });
    expect((screen.getByRole('button', { name: 'Send request' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Where are you?'), { target: { value: 'Mombasa Rd km 12' } });
    expect((screen.getByRole('button', { name: 'Send request' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('professional portal', () => {
  const prof = (o: Record<string, unknown> = {}) => ({ id: 'p1', profession: 'mechanic', headline: 'Master tech', bio: null, yearsExperience: 10, specialisations: [], status: 'draft', qualifications: [], ...o });
  it('a draft cannot be submitted until a qualification exists; declared is not shown as verified', async () => {
    pro.mine.mockResolvedValue({ profiles: [prof()] });
    const a = render(<ProfessionalPortal />);
    expect((await screen.findByRole('button', { name: 'Submit for verification' }) as HTMLButtonElement).disabled).toBe(true); a.unmount();
    pro.mine.mockResolvedValue({ profiles: [prof({ qualifications: [{ id: 'q1', title: 'NITA II', issuer: 'NITA', status: 'declared', hasDocument: true }] })] });
    render(<ProfessionalPortal />);
    expect((await screen.findByRole('button', { name: 'Submit for verification' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText(/Declared by you — not yet verified/)).toBeTruthy();
  });
  it('an approved profile is locked, labelled verified, and approval is not presented as business access', async () => {
    pro.mine.mockResolvedValue({ profiles: [prof({ status: 'approved', expiresAt: '2031-01-01T00:00:00Z', qualifications: [{ id: 'q1', title: 'NITA II', issuer: 'NITA', status: 'verified', hasDocument: true }] })] });
    render(<ProfessionalPortal />);
    await screen.findByText('Verified');
    expect(screen.queryByRole('button', { name: 'Save profile' })).toBeNull(); expect(screen.queryByRole('button', { name: 'Submit for verification' })).toBeNull();
    expect(screen.getByText(/does not by itself let you work for a business/)).toBeTruthy();
  });
  it('shows the reviewer reason when more information is needed and re-opens editing', async () => {
    pro.mine.mockResolvedValue({ profiles: [prof({ status: 'more_information_required', decisionReason: 'Add the certificate scan' })] });
    render(<ProfessionalPortal />);
    expect(await screen.findByText(/Add the certificate scan/)).toBeTruthy(); expect(screen.getByRole('button', { name: 'Save profile' })).toBeTruthy();
  });
});

describe('admin professional verification', () => {
  it('approval and rejection need a reason where required; qualification verify is offered while reviewing', async () => {
    const p = { id: 'p1', profession: 'mechanic', headline: 'Tech', status: 'under_review', specialisations: [], applicant: { name: 'Jo', email: 'jo@example.test' }, qualifications: [{ id: 'q1', title: 'NITA II', issuer: 'NITA', status: 'declared', hasDocument: true, documentRef: 'uploads/cert.pdf' }], history: [] };
    pro.adminQueue.mockResolvedValue({ items: [p] }); pro.adminGet.mockResolvedValue(p); pro.adminDecide.mockResolvedValue({}); pro.adminDecideQualification.mockResolvedValue({});
    render(<AdminProfessionalVerification />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    expect(await screen.findByText(/uploads\/cert\.pdf/)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Reject' }).every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    expect((screen.getByRole('button', { name: 'Ask for more information' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await waitFor(() => expect(pro.adminDecideQualification).toHaveBeenCalledWith('q1', 'verify', undefined));
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(pro.adminDecide).toHaveBeenCalledWith('p1', 'approve', undefined));
  });
});

describe('R17: assignments needing attention (admin)', () => {
  it('lists active work whose assignee lost eligibility, with the reason, and says nothing is deleted', async () => {
    pro.adminQueue.mockResolvedValue({ items: [] });
    pro.adminAttention.mockResolvedValue({ total: 2, items: [
      { kind: 'inspection_booking', workId: 'b1', providerId: 'x', profession: 'inspector', workStatus: 'inspector_assigned', profileStatus: 'revoked', reason: 'revoked' },
      { kind: 'garage_job', workId: 'g1', providerId: 'y', profession: 'mechanic', workStatus: 'in_progress', profileStatus: 'approved', reason: 'expired' }] });
    render(<AdminProfessionalVerification />);
    const box = await screen.findByTestId('pv-attention');
    await waitFor(() => expect(within(box).getByText(/Assignments needing attention \(2\)/)).toBeTruthy());
    expect(within(box).getByText('revoked')).toBeTruthy();
    expect(within(box).getByText('expired')).toBeTruthy();
    expect(box.textContent).toMatch(/Nothing is deleted/);
  });
  it('shows a calm empty state', async () => {
    pro.adminQueue.mockResolvedValue({ items: [] }); pro.adminAttention.mockResolvedValue({ total: 0, items: [] });
    render(<AdminProfessionalVerification />);
    expect(await screen.findByText(/No active work is assigned to an ineligible person/)).toBeTruthy();
  });
});

describe('R17: a listed business without an eligible professional is told it is not accepting work', () => {
  it('owner sees the banner when capacity is zero, and not when it is positive', async () => {
    org.get.mockResolvedValue({ ...summary('owner'), capacity: { eligibleProfessionals: 0, acceptingAssignments: false } });
    const { unmount } = render(<OrganizationWorkspace organizationId={ORG} />);
    expect((await screen.findByTestId('org-no-capacity')).textContent).toMatch(/not accepting new work/);
    expect(screen.getByTestId('org-no-capacity').textContent).toMatch(/mechanic/);
    unmount(); cleanup();
    org.get.mockResolvedValue({ ...summary('owner'), capacity: { eligibleProfessionals: 2, acceptingAssignments: true } });
    render(<OrganizationWorkspace organizationId={ORG} />);
    await screen.findByRole('tablist');
    expect(screen.queryByTestId('org-no-capacity')).toBeNull();
  });
});
