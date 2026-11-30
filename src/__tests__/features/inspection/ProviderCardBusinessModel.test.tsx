import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ProviderCard from '../../../features/InspectionMarketplace/components/ProviderCard';

const base: any = {
  id: 'p1', companyName: 'Acme Inspections', contact: { email: '', phone: '' },
  location: { country: 'KE', county: 'Nairobi', town: 'Westlands' },
  businessHours: {}, operatingModel: { hasWorkshop: false, offersMobile: true, mobileFee: 0, weekendAvailable: true },
  specializations: [], packages: [], stats: {}, verification: {},
};

describe('ProviderCard canonical business model', () => {
  it('shows the server-classified canonical model label', () => {
    render(<ProviderCard provider={{ ...base, businessModel: { code: 'inspection_company', label: 'Vehicle Inspection Business' } }} />);
    expect(screen.getByTestId('provider-business-model').textContent).toBe('Vehicle Inspection Business');
  });
  it('shows nothing for an unclassified legacy row (never invents a model)', () => {
    render(<ProviderCard provider={base} />);
    expect(screen.queryByTestId('provider-business-model')).toBeNull();
  });
  it('never renders a legacy individual type as a model', () => {
    render(<ProviderCard provider={{ ...base, businessModel: { code: 'garage_business', label: 'Garage & Automotive Services Business' } }} />);
    expect(document.body.textContent).not.toMatch(/individual_inspector|individual_mechanic|Inspector or mechanic/);
  });
});
