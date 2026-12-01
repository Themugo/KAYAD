import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Regression: below 600px the shortcut-rail hero is a single-column stack
 * (headline, lead, photograph, information panel, shortcuts, controls). The legacy
 * 04B/04C compact blocks set a fixed `height` on `.kk-hero__inner`; with the hero clipping its
 * overflow that cut the photograph out of view at 390px. The composition now lives in
 * premium-hero-showcase.css (single source). Geometry is verified in Chromium by
 * scripts/browser-certify-hero-20261201.mjs; this guards the rules.
 */
const css = readFileSync(resolve(__dirname, '../../components/home/premium-hero-showcase.css'), 'utf8');

function block(query: string): string {
  const start = css.indexOf(query);
  expect(start, `missing ${query}`).toBeGreaterThan(-1);
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}' && --depth === 0) return css.slice(open, i + 1);
  }
  throw new Error('unbalanced css');
}

/** Every top-level declaration block for a selector, concatenated (a selector is styled by several rules). */
function rules(selector: string): string {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const at = css.indexOf(selector + ' {', from);
    if (at < 0) break;
    out.push(css.slice(css.indexOf('{', at), css.indexOf('}', at) + 1));
    from = at + selector.length;
  }
  expect(out.length, `missing ${selector}`).toBeGreaterThan(0);
  return out.join('\n');
}

describe('PremiumHero single-column mobile layout', () => {
  it('lets the shortcut-rail hero grow instead of using a fixed height', () => {
    const rule = rules('.kk-hero--showcase .kk-hero__inner');
    expect(rule).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)|grid-template-columns:\s*1fr/);
    expect(rule).toMatch(/height:\s*auto/);
    expect(rule).toMatch(/grid-template-areas:\s*'copy'\s*'trust'\s*'frame'\s*'panel'\s*'ctl'\s*'actions'/);
  });
  it('keeps the photograph frame and information panel in the mobile layout', () => {
    expect(css).toMatch(/--kk-frame-h:\s*196px/);
    expect(css).toMatch(/max-width: 359\.98px\) \{[\s\S]*--kk-frame-h:\s*168px/);
    expect(rules('.kk-hero--showcase .kk-hero__panel')).toMatch(/display:\s*flex/);
  });
});

describe('PremiumHero photograph preservation (contain-fit, never altered)', () => {
  it('fits the photograph with object-fit: contain and applies no mask, filter or transform', () => {
    const rule = rules('.kk-hero--showcase .kk-hero__img');
    expect(rule).toMatch(/object-fit:\s*contain/);
    expect(rule).toMatch(/mask-image:\s*none/);
    expect(rule).toMatch(/filter:\s*none/);
    expect(rule).toMatch(/transform:\s*none/);
    expect(rule).not.toMatch(/object-fit:\s*cover/);
    expect(css).not.toMatch(/scale\(/);
  });
  it('reserves a fixed-height frame so a photograph can never resize the hero', () => {
    const frame = rules('.kk-hero--showcase .kk-hero__frame');
    expect(frame).toMatch(/height:\s*var\(--kk-frame-h\)/);
    expect(frame).toMatch(/overflow:\s*hidden/);
    expect(rules('.kk-hero--showcase .kk-hero__vehicle')).toMatch(/position:\s*absolute/);
  });
  it('clips the hero (never a scroll container) so controls cannot shift its content', () => {
    expect(css).toMatch(/\.kk-hero\.kk-hero--showcase \{[^}]*overflow:\s*clip/);
  });
  it('keeps every carousel control at least 44px', () => {
    expect(css).toMatch(/\.kk-hero__ctl \{ width: 44px; height: 44px; \}/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__dot \{ width: 44px; height: 44px; \}/);
    expect(rules('.kk-hero--showcase .kk-hero__arrow')).toMatch(/(width|min-width):\s*44px/);
  });
});

describe('PremiumHero compact composition (details card under the photo)', () => {
  it('places the details card directly below the photograph in the same column on tablet and desktop', () => {
    expect(css).toMatch(/grid-template-areas:\s*'copy frame' 'trust frame' 'ctl panel' 'actions actions'/);
  });
  it('keeps the details card as wide as the photograph above it on desktop', () => {
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__frame, \.kk-hero--showcase \.kk-hero__panel \{ width: min\(100%, calc\(var\(--kk-frame-h\) \* 1\.75\)\)/);
  });
  it('renders the trust indicators as small outlined cards, not a large block', () => {
    const li = rules('.kk-hero--showcase .kk-hero__trust li');
    expect(li).toMatch(/border:\s*1px solid/);
    expect(li).toMatch(/border-radius:\s*10px/);
    expect(rules('.kk-hero--showcase .kk-hero__trust svg')).toMatch(/width:\s*16px/);
  });
  it('keeps the desktop hero compact (frame <= 260px, tiles <= 92px)', () => {
    for (const m of css.matchAll(/--kk-frame-h:\s*(\d+)px/g)) expect(Number(m[1])).toBeLessThanOrEqual(260);
    for (const m of css.matchAll(/--kk-tile-h:\s*(\d+)px/g)) expect(Number(m[1])).toBeLessThanOrEqual(92);
  });
  it('joins the photograph and details card into one sectioned card (shared edge, no gap)', () => {
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__frame \{ border-bottom-left-radius: 0; border-bottom-right-radius: 0; border-bottom: 0; \}/);
    const panel = css.slice(css.indexOf('one unified card in two sections'));
    expect(panel).toMatch(/margin-top:\s*calc\(-1 \* var\(--kk-gap, 10px\)\)/);
    expect(css).toMatch(/max-width: 359\.98px\) \{[\s\S]*--kk-gap:\s*8px/);
    expect(panel).toMatch(/border-top-left-radius:\s*0/);
  });
  it('stretches the photo section to the copy beside it so the sections always touch, and hides crowded dots on narrow split layouts', () => {
    expect(css).toMatch(/@media \(min-width: 600px\) \{\s*\.kk-hero--showcase \.kk-hero__frame \{ height: auto; min-height: var\(--kk-frame-h\); align-self: stretch; \}/);
    expect(css).toMatch(/@media \(max-width: 899\.98px\) \{ \.kk-hero--showcase \.kk-hero__dots\[data-many='true'\] \{ display: none; \} \}/);
  });
});
