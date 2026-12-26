#!/usr/bin/env node
// Offline replay of venue fields only. No Scholar pages, titles or author IDs needed.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import vm from "node:vm";

const help = `Usage: node tools/audit_scholar.mjs [--baseline FILE] [--limit N] [venues.txt|-]

Read one UTF-8 Scholar venue field per line from a local file or stdin.
Do not include authors, paper titles or URLs. Output is JSON.
  --baseline FILE  Run a trusted older content.js against the same three catalogs.
  --limit N        Show up to N common unmatched venue groups (default 8, 0 hides all).

Rows include repeats. Distinct fields ignore blank lines and normalize whitespace
but preserve case. Duplicates count nonblank occurrences after the first.
Matched means a definite catalog result. Unmatched includes unranked venues and
preprints. These counts measure coverage, not accuracy.
Gained and lost count transitions into and out of definite matches. Changed counts
different venues or rankings when both results were definite.`;

const extension = new URL("../WebExtension/", import.meta.url);
const catalogs = ["catalog.js", "core_catalog.js", "th_catalog.js"].map(name => new URL(name, extension));

function matcher(path = new URL("content.js", extension)) {
  const context = vm.createContext({ __CCF_LENS_TEST__: true, location: { hostname: "example.test" } });
  for (const file of [...catalogs, path]) {
    vm.runInContext(readFileSync(file, "utf8"), context, { filename: String(file) });
  }
  const find = context.__CCF_LENS_API__?.findRankings;
  if (!find) throw new Error("Expected a content.js with the findRankings test API");
  return field => {
    const result = find(field, true);
    const groups = [result.ccf, result.core, result.th];
    if (result.ambiguous) return { status: "ambiguous" };
    if (!groups.some(entries => entries.length)) return { status: "unmatched" };
    const signature = groups.map(entries => entries.map(e =>
      JSON.stringify([e.kind, e.abbreviation, e.name, e.rank])).sort());
    return { status: "matched", key: JSON.stringify(signature) };
  };
}

// Only group display samples. Never strip metadata before calling the matcher.
// Keep qualifiers such as "ACL (2)", "ACL 2", workshops and short papers.
const venuePrefix = /^(?:proceedings|journal|conference|symposium|workshop|international conference|international journal|acm|ieee|usenix|siam|advances in|communications of)\b/i;
const acronym = /^[A-Z][A-Z0-9&/-]{2,15}(?: \(?(?:\d+|[A-Z]+)\)?)?$/;
function sample(field) {
  if (/^arxiv\b/i.test(field)) return "arXiv";
  if (/@|https?:|www\.|\bet al\b|[\p{Cc}\p{Cf}]| [-–—] /iu.test(field)) return;
  const name = field.normalize("NFKC")
    .replace(/,\s*(?:19|20)\d{2}$/, "")
    .replace(/,\s*\d+\s*[-–—]\s*\d+$/, "")
    .replace(/\s+\d+\s*\(\d+(?:[-–—]\d+)?\)(?:,\s*\d+)?$/, "")
    .replace(/^(.{10,})\s+\d{1,3}(?:,\s*\d+)?$/, "$1");
  // Suppress unknown free text, including accidentally supplied bylines.
  const stem = name.replace(/^(?:(?:the|\d{4}|\d+(?:st|nd|rd|th)) )+/i, "");
  if (name.length <= 180 && (venuePrefix.test(stem) || acronym.test(name))) return name;
}

function counts(keys) {
  return Object.fromEntries(keys.map(key => [key, { rows: 0, distinct: 0 }]));
}
function add(count, n) {
  count.rows += n;
  count.distinct++;
}

function audit(input, baseline, limit) {
  const lines = input.split(/\r\n?|\n/);
  if (lines.at(-1) === "") lines.pop();
  const fields = new Map();
  let empty = 0;
  for (const line of lines) {
    const field = line.trim().replace(/\s+/gu, " ");
    if (!field) empty++;
    else fields.set(field, (fields.get(field) ?? 0) + 1);
  }
  const current = matcher();
  const previous = baseline && matcher(baseline);
  const statuses = ["matched", "ambiguous", "unmatched"];
  const report = {
    rows: lines.length, empty, distinct: fields.size, duplicates: lines.length - empty - fields.size,
    current: counts(statuses)
  };
  if (previous) {
    report.baseline = counts(statuses);
    report.changes = counts(["gained", "lost", "changed"]);
  }
  const samples = new Map();
  for (const [field, n] of fields) {
    const now = current(field);
    add(report.current[now.status], n);
    if (previous) {
      const before = previous(field);
      add(report.baseline[before.status], n);
      if (now.key !== before.key) {
        const change = !before.key ? "gained" : !now.key ? "lost" : "changed";
        add(report.changes[change], n);
      }
    }
    if (limit && now.status === "unmatched") {
      const name = sample(field);
      if (!name) continue;
      const key = name.toLowerCase();
      if (!samples.has(key)) samples.set(key, { name, rows: 0, distinct: 0 });
      add(samples.get(key), n);
    }
  }
  if (limit) report.unmatchedSamples = [...samples.values()]
    .sort((a, b) => b.rows - a.rows || a.name.localeCompare(b.name, "en")).slice(0, limit);
  return report;
}

try {
  const { values, positionals } = parseArgs({
    options: {
      baseline: { type: "string" }, limit: { type: "string", default: "8" },
      help: { type: "boolean", short: "h" }
    },
    allowPositionals: true
  });
  if (values.help) console.log(help);
  else {
    if (positionals.length > 1 || !/^\d+$/.test(values.limit)) throw new Error(help);
    const [file = "-"] = positionals;
    const input = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(file === "-" ? 0 : file));
    console.log(JSON.stringify(audit(input, values.baseline, Number(values.limit)), null, 2));
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
