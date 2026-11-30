// CI-ONLY harness: mounts the REAL R16 portal components in a real browser, with the API stubbed by Playwright. It is not shipped to
// users (lives under ci/ and is excluded from the production build, which only builds index.html). It proves the UI contract
// (labels, roles, keyboard, no overflow at 320-1440px), NOT the backend (journey 49 certifies that against a real database).
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/index.css';
import { OrganizationWorkspace } from '../../../src/features/InspectionMarketplace/organization/OrganizationWorkspace';
import { MyServiceRequests } from '../../../src/features/InspectionMarketplace/garage/MyServiceRequests';
import { RequestServiceForm } from '../../../src/features/InspectionMarketplace/garage/RequestServiceForm';
import { ProfessionalPortal } from '../../../src/features/InspectionMarketplace/professional/ProfessionalPortal';
import AdminProfessionalVerification from '../../../src/features/AdminProfessionalVerification';

const view = new URLSearchParams(location.search).get('view');
const App = () => (
  <main style={{ maxWidth: 1100, margin: '0 auto', padding: '16px' }}>
    {view === 'workspace' && <OrganizationWorkspace organizationId="00000000-0000-4000-8000-0000000000a1" />}
    {view === 'customer' && <MyServiceRequests />}
    {view === 'form' && <div style={{ maxWidth: 420 }}><RequestServiceForm providerId="p1" garageName="Alpha Garage" categories={[{ code: 'mechanical_repair', label: 'Mechanical repair' }, { code: 'roadside_recovery', label: 'Roadside recovery' }]} /></div>}
    {view === 'professional' && <ProfessionalPortal />}
    {view === 'admin' && <AdminProfessionalVerification />}
  </main>
);
createRoot(document.getElementById('root')!).render(<App />);
