// Dealer balance payment methods (Paybill, Till, Bank, Cash) on a disposable stack, through the real API.
import { makeUser, q, check, finish, uid } from './lib.mjs';
const phone = () => '254711000' + Math.floor(100 + Math.random() * 899);
const row = (sql) => q(sql).split('\n')[0];
const mkDealer = async (tag) => { const d = await makeUser({ tag, role: 'dealer', extra: { businessName: `${tag} Motors ${uid()}`, phone: phone(), location: 'Nairobi', city: 'Nairobi' } }); q(`update users set status='approved', email_verified=true where id='${d.id}'`); q(`update dealers set approved=true, verified_at=now(), onboarding_complete=true where "user"='${d.id}'`); return d; };
const A = await mkDealer('bma'); const B = await mkDealer('bmb');
const mgr = await makeUser({ tag: 'bmmgr' }); const sales = await makeUser({ tag: 'bmsales' }); const buyer = await makeUser({ tag: 'bmbuyer' }); const winner = await makeUser({ tag: 'bmwin' });
q(`insert into dealer_teams(dealer,member,role,status,invite_email,invited_by,permissions) values ('${A.id}','${mgr.id}','manager','active','${mgr.email}','${A.id}','{"canEditSettings":true}'::jsonb)`);
q(`insert into dealer_teams(dealer,member,role,status,invite_email,invited_by,permissions) values ('${A.id}','${sales.id}','sales_agent','active','${sales.email}','${A.id}','{"canListCars":true}'::jsonb)`);
const put = (u, t, body, headers) => u.raw(`/api/dealer/balance-payment-methods/${t}`, { method: 'PUT', body, ...(headers ? { headers } : {}) });

const first = await A.raw('/api/dealer/balance-payment-methods');
check('owner sees all four methods, none enabled yet, none configured', first.status === 200 && first.j.methods.map((m) => m.type).join() === 'paybill,till,bank,cash' && first.j.methods.every((m) => !m.enabled && !m.configured), first.j);
check('responses are not cacheable', /no-store/.test(first.headers.get('cache-control') || ''));

check('cannot enable an incomplete Paybill', (await put(A, 'paybill', { enabled: true, details: {} })).status === 422);
check('invalid Paybill number is refused', (await put(A, 'paybill', { enabled: true, details: { businessNumber: '12ab' } })).status === 400);
check('invalid bank account is refused', (await put(A, 'bank', { enabled: true, details: { bankName: 'X', accountName: 'Y', accountNumber: '12-34' } })).status === 400);
check('unknown method type is refused', (await put(A, 'crypto', { enabled: true, details: {} })).status === 404);
const okPay = await put(A, 'paybill', { enabled: true, details: { businessNumber: '123456', accountReference: 'AUC-123', accountName: 'Ace Motors', evil: '<script>' }, instructions: 'Use the auction ref <b>' });
check('owner enables a complete Paybill', okPay.status === 200 && okPay.j.method.enabled && okPay.j.method.details.businessNumber === '123456' && !JSON.stringify(okPay.j).includes('evil') && !/[<>]/.test(okPay.j.method.instructions), okPay.j);
check('Till, Bank and Cash can be saved', (await put(A, 'till', { enabled: true, details: { tillNumber: '654321' } })).status === 200 && (await put(A, 'bank', { enabled: false, details: { bankName: 'Journey Bank' } })).status === 200 && (await put(A, 'cash', { enabled: true, details: { collectionPoint: 'Ngong Road showroom, 9-5' } })).status === 200);
const afterBank = (await A.raw('/api/dealer/balance-payment-methods')).j.methods.find((m) => m.type === 'bank');
check('an incomplete saved Bank draft stays disabled and reports what is missing', !afterBank.enabled && !afterBank.complete && afterBank.missing.includes('accountNumber'), afterBank);

check('a manager with canEditSettings can manage the methods', (await put(mgr, 'till', { enabled: false, details: { tillNumber: '654321' } })).status === 200);
check('staff without canEditSettings are refused (read and write)', (await sales.raw('/api/dealer/balance-payment-methods')).status === 403 && (await put(sales, 'till', { enabled: true, details: { tillNumber: '111111' } })).status === 403);
check('a buyer account is refused', (await buyer.raw('/api/dealer/balance-payment-methods')).status === 403);

// tenant isolation: dealer B cannot see or influence A, even by naming A
const bView = await B.raw('/api/dealer/balance-payment-methods');
check('dealer B sees none of A\'s methods', bView.status === 200 && bView.j.methods.every((m) => !m.configured), bView.j);
await put(B, 'paybill', { enabled: true, details: { businessNumber: '999999' }, dealerId: A.id }, { 'x-dealer-id': A.id });
check('a dealerId in body or header cannot target another dealership', row(`select details->>'businessNumber' from dealer_balance_payment_methods where dealer_id='${A.id}' and method_type='paybill'`) === '123456' && row(`select details->>'businessNumber' from dealer_balance_payment_methods where dealer_id='${B.id}' and method_type='paybill'`) === '999999');
check('a member of A cannot act as B through X-Dealer-Org', (await mgr.raw('/api/dealer/balance-payment-methods', { headers: { 'x-dealer-org': B.id } })).status === 403);

check('every change is audited with actor and method, and no account numbers in the audit', Number(q(`select count(*) from audit_logs where action='DEALER_BALANCE_METHOD_UPDATED' and entity_id='${A.id}'`)) >= 5 && Number(q(`select count(*) from audit_logs where action='DEALER_BALANCE_METHOD_UPDATED' and details::text like '%123456%'`)) === 0);

// buyer view: only the winner with a balance due, only enabled+complete methods of THE ORGANISING dealer
const car = row(`insert into cars(title,brand,model,year,price,mileage,fuel,transmission,location_city,status,approved,dealer_id,sold,images,escrow_enabled) values ('Methods Prado ${uid()}','Toyota','Prado',2019,3000000,1,'Diesel','Automatic','Nairobi','available',true,'${A.id}',false,'{}',false) returning id`);
const setup = row(`insert into auction_setups(car_id, organizer_id, publication_status, config) values ('${car}','${A.id}','published','{}') returning id`);
q(`insert into auction_outcomes(car_id,auction_setup_id,organizer_id,status,winner_user_id,winning_amount,reserve_met,settlement_mode) values ('${car}','${setup}','${A.id}','payment_due','${winner.id}',2500000,true,'direct')`);
const w = await winner.raw(`/api/auctions/${car}/balance-payment-methods`);
const types = (w.j?.methods || []).map((m) => m.type).sort().join();
check('the winner sees only enabled and complete methods (paybill, cash), with a notice that this is not KAYARD M-Pesa', w.status === 200 && types === 'cash,paybill' && /NOT a KAYARD M-Pesa/.test(w.j.dealerNotice) && !/updatedAt|enabled|configured|missing/.test(JSON.stringify(w.j.methods)), w.j);
check('the winner response carries no other dealer\'s methods', !JSON.stringify(w.j).includes('999999'));
check('another buyer cannot read the winner view', (await buyer.raw(`/api/auctions/${car}/balance-payment-methods`)).status === 403);
q(`update dealer_balance_payment_methods set enabled=false where dealer_id='${A.id}' and method_type='cash'`);
check('a disabled method disappears from the buyer view immediately', (await winner.raw(`/api/auctions/${car}/balance-payment-methods`)).j.methods.map((m) => m.type).join() === 'paybill');
q(`update auction_outcomes set status='completed' where car_id='${car}'`);
check('once the auction is settled the winner view closes', (await winner.raw(`/api/auctions/${car}/balance-payment-methods`)).status === 403);
check('saving methods never changes any amount (payments and outcomes untouched)', row(`select winning_amount::int from auction_outcomes where car_id='${car}'`) === '2500000' && Number(q(`select count(*) from payments where user_id='${winner.id}'`)) === 0);
finish('41_dealer_balance_methods');
