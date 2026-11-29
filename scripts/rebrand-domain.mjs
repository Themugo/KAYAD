#!/usr/bin/env node
// Swap the public domain across config/code in one reviewed step.
//   node scripts/rebrand-domain.mjs --to newdomain.co.ke            (dry run: lists what would change)
//   node scripts/rebrand-domain.mjs --to newdomain.co.ke --apply    (writes the changes)
// Historical migrations, docs, reports, node_modules, dist and .git are never touched.
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const val = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const from = val("--from") || "kayad.space";
const to = val("--to");
const apply = args.includes("--apply");
if (!to || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(to) || to === from) {
  console.error("Usage: node scripts/rebrand-domain.mjs --to <new-domain> [--from kayad.space] [--apply]");
  process.exit(2);
}
const SKIP_DIRS = new Set(["node_modules", "dist", ".git", "docs", "reports", "audit-screenshots", "migrations", "out", "logs"]);
const TEXT = /\.(js|jsx|ts|tsx|mjs|cjs|json|yaml|yml|html|md|txt|xml|sh|bat|conf|env|example|toml|cfg)$|(^|\/)\.env[^/]*$/;
const re = new RegExp(from.replace(/\./g, "\\."), "gi");
let files = 0, hits = 0;
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name)); continue; }
    const f = path.join(dir, e.name);
    if (!TEXT.test(f) || fs.statSync(f).size > 2_000_000) continue;
    const t = fs.readFileSync(f, "utf8");
    const n = (t.match(re) || []).length;
    if (!n) continue;
    files++; hits += n;
    console.log(`${apply ? "updated" : "would update"} ${path.relative(process.cwd(), f)} (${n})`);
    if (apply) fs.writeFileSync(f, t.replace(re, to));
  }
})(process.cwd());
console.log(`\n${apply ? "Applied" : "Dry run"}: ${hits} occurrence(s) in ${files} file(s). ${apply ? "Now run: npm run typecheck && npm test && node scripts/validate-deployment-runtime-drift.mjs" : "Re-run with --apply to write."}`);
