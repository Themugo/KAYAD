import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

// Current contract: the dealer storefront /showroom/:id IS implemented and advertised; the bare /showroom is not a route.
const robots = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8');
const knownRoutes = readFileSync(new URL('../src/utils/knownRoutes.ts', import.meta.url), 'utf8');
const publicSweep = readFileSync(new URL('../src/__tests__/pages/PublicSweep1105.test.tsx', import.meta.url), 'utf8');

assert.match(robots, /^Allow:\s*\/showroom\/\s*$/m, 'robots.txt advertises the implemented /showroom/:id storefront prefix');
assert.doesNotMatch(robots, /^Allow:\s*\/showroom\s*$/m, 'robots.txt must not advertise the bare /showroom route');
assert.match(knownRoutes, /['"]\/showroom\/['"]/, 'the route registry knows the /showroom/ prefix');
assert.doesNotMatch(knownRoutes, /['"]\/showroom['"]/, 'the bare /showroom stays unknown');
assert.match(publicSweep, /advertises the showroom storefront only as the implemented \/showroom\/:id path/, 'the public test must assert crawler/route alignment');
console.log('Showroom route/crawler alignment: 5/5 PASS');
