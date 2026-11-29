import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const request = vi.fn();
vi.mock('../../api/httpRequest', () => ({ request: (...a) => request(...a) }));
const toast = vi.fn();
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ toast }) }));
const ops = vi.fn(); const retryOne = vi.fn(); const retryBatch = vi.fn();
vi.mock('../../api/api.exports', () => ({ adminAPI: { communicationOpsDeliveries: (...a) => ops(...a), retryCommunicationOps: (...a) => retryOne(...a), retryCommunicationOpsBatch: (...a) => retryBatch(...a) } }));

import AuctionBalanceMethodsCard from '../../components/auction/AuctionBalanceMethodsCard';
import DealerBalanceMethods from '../../pages/dealer/DealerBalanceMethods';
import AdminAuctionEmailOps from '../../pages/admin/AdminAuctionEmailOps';

beforeEach(() => { request.mockReset(); toast.mockReset(); ops.mockReset(); retryOne.mockReset(); retryBatch.mockReset(); });
afterEach(cleanup);

describe('winner card', () => {
  it('shows the enabled methods and the not-KAYARD-M-Pesa notice', async () => {
    request.mockResolvedValue({ dealerNotice: 'Paying here is NOT a KAYARD M-Pesa payment', methods: [{ type: 'paybill', details: { businessNumber: '123456' }, instructions: '' }] });
    render(<AuctionBalanceMethodsCard auctionId="a1" />);
    await waitFor(() => expect(screen.getByText(/123456/)).toBeTruthy());
    expect(screen.getByText(/NOT a KAYARD M-Pesa/)).toBeTruthy();
  });
  it('renders nothing when the server refuses (not the winner)', async () => {
    request.mockRejectedValue({ response: { status: 403 } });
    const { container } = render(<AuctionBalanceMethodsCard auctionId="a1" />);
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(container.innerHTML).toBe('');
  });
});

describe('dealer screen', () => {
  it('lists the four methods and saves one through the server', async () => {
    request.mockResolvedValueOnce({ methods: ['paybill', 'till', 'bank', 'cash'].map((type) => ({ type, enabled: false, configured: false, complete: false, missing: [], details: {}, instructions: '' })) });
    request.mockResolvedValue({ success: true, methods: [] });
    render(<MemoryRouter><DealerBalanceMethods /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('region', { name: 'M-Pesa Till (Buy Goods)' })).toBeTruthy());
    expect(screen.getByRole('region', { name: 'Bank transfer' })).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Save' })[0]);
    await waitFor(() => expect(request).toHaveBeenCalledWith('/api/dealer/balance-payment-methods/paybill', expect.objectContaining({ method: 'PUT' })));
  });
  it('shows the server error instead of crashing on a malformed payload', async () => {
    request.mockResolvedValue({ methods: 'nope' });
    render(<MemoryRouter><DealerBalanceMethods /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('heading', { name: /Balance payment methods/ })).toBeTruthy());
  });
});

describe('admin delivery ops', () => {
  it('shows masked rows and retries a failed delivery', async () => {
    ops.mockResolvedValue({ total: 1, deliveries: [{ id: 'd1', eventType: 'auction.won', recipient: 'ab***@e***.com', status: 'failed', attempts: 1, lastError: 'Brevo 503', createdAt: '2026-11-29T08:00:00Z', retryable: true }] });
    retryOne.mockResolvedValue({ result: { outcome: 'sent' } });
    render(<AdminAuctionEmailOps />);
    await waitFor(() => expect(screen.getByText('ab***@e***.com')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(retryOne).toHaveBeenCalledWith('d1'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/1 sent/));
  });
});
