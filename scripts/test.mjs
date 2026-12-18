// Minimal dependency-free unit tests: transpile lib/*.ts with the project's TypeScript and assert.
// Run: npm test
import ts from "typescript";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "libtest-"));
fs.symlinkSync(path.join(root, "node_modules"), path.join(tmp, "node_modules"), "dir");
async function load(rel) {
  const src = fs.readFileSync(path.join(root, rel), "utf8");
  const out = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText.replace(/from "\.\/([\w-]+)"/g, 'from "./$1.mjs"'); // lib-relative imports -> transpiled siblings
  const file = path.join(tmp, path.basename(rel).replace(/\.ts$/, ".mjs"));
  fs.writeFileSync(file, out);
  return import(pathToFileURL(file).href);
}

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log("  ✓", name); }
  catch (e) { console.error("  ✗", name, "\n", e.message); process.exitCode = 1; }
};

const tax = await load("lib/tax.ts");
const regionLib = await load("lib/region.ts");
const plan = await load("lib/plan.ts");

console.log("tax");
await test("default preset is Québec TPS+TVQ", () => {
  const p = tax.TAX_PRESETS.find((x) => x.id === tax.DEFAULT_TAX_PRESET);
  assert.deepEqual(p.components.map((c) => [c.label.fr, c.rate]), [["TPS", 5], ["TVQ", 9.975]]);
});
await test("100 $ -> TPS 5,00 + TVQ 9,98 = 114,98", () => {
  const r = tax.computeTaxes(100, tax.DEFAULT_TAX_PRESET, "fr");
  assert.deepEqual(r.lines.map((l) => [l.label, l.amount]), [["TPS", 5], ["TVQ", 9.98]]);
  assert.equal(r.totalTax, 14.98);
  assert.equal(r.total, 114.98);
});
await test("1 234,56 $ -> TPS 61,73 + TVQ 123,15 = 1 419,44", () => {
  const r = tax.computeTaxes(1234.56, tax.DEFAULT_TAX_PRESET, "fr");
  assert.deepEqual(r.lines.map((l) => l.amount), [61.73, 123.15]);
  assert.equal(r.total, 1419.44);
});
await test("TVQ is not charged on TPS", () => {
  const r = tax.computeTaxes(1000, tax.DEFAULT_TAX_PRESET, "fr");
  assert.equal(r.lines[1].amount, 99.75);
});
await test("English labels GST/QST", () => {
  const r = tax.computeTaxes(10, tax.DEFAULT_TAX_PRESET, "en");
  assert.deepEqual(r.lines.map((l) => l.label), ["GST", "QST"]);
});
await test("Ontario HST 13 % single line", () => {
  const id = tax.TAX_PRESETS.find((p) => p.components.length === 1 && p.components[0].rate === 13).id;
  const r = tax.computeTaxes(200, id, "fr");
  assert.equal(r.lines.length, 1);
  assert.equal(r.lines[0].label, "TVH");
  assert.equal(r.total, 226);
});
await test("no tax / custom / negative input", () => {
  const none = tax.TAX_PRESETS.find((p) => p.id === "none").id;
  assert.equal(tax.computeTaxes(50, none).total, 50);
  assert.equal(tax.computeTaxes(100, "custom", "fr", 8).total, 108);
  assert.equal(tax.computeTaxes(-20, tax.DEFAULT_TAX_PRESET).total, 0);
});
await test("formatRate fr/en", () => {
  assert.equal(tax.formatRate(9.975, "fr"), "9,975 %");
  assert.equal(tax.formatRate(9.975, "en"), "9.975%");
});

console.log("plan");
await test("legacy Pro migration keeps old Pro users until 2027-01-01 (Toronto)", () => {
  assert.equal(plan.migrateLegacyPlan("pro", null), "legacy");
  assert.equal(plan.migrateLegacyPlan("pro", "sub_1PqRsTuVwXyZ"), "none");
  assert.equal(plan.migrateLegacyPlan("free", null), "none");
  assert.equal(plan.migrateLegacyPlan(null, null), "none");
  assert.equal(plan.legacyProActive("1", Date.UTC(2026, 11, 31, 12)), true);
  assert.equal(plan.legacyProActive("1", Date.UTC(2027, 0, 1, 6)), false);
  assert.equal(plan.legacyProActive(null, Date.UTC(2026, 9, 1)), false);
});

await test("entitled only for this app and active-like statuses", () => {
  assert.equal(plan.isEntitled("active", "APPNAME", "APPNAME"), true);
  assert.equal(plan.isEntitled("trialing", "APPNAME", "APPNAME"), true);
  assert.equal(plan.isEntitled("canceled", "APPNAME", "APPNAME"), false);
  assert.equal(plan.isEntitled("active", "other-app", "APPNAME"), false);
  assert.equal(plan.isEntitled("active", undefined, "APPNAME"), false);
});
await test("subscription id validation", () => {
  assert.equal(plan.isValidSubscriptionId("sub_1PqRsTuVwXyZ"), true);
  assert.equal(plan.isValidSubscriptionId("pro"), false);
  assert.equal(plan.isValidSubscriptionId("sub_../../x"), false);
  assert.equal(plan.isValidSubscriptionId(null), false);
});
await test("free counter resets each month", () => {
  const oct = new Date(2026, 9, 15);
  assert.equal(plan.monthKey(oct), "2026-10");
  assert.equal(plan.countForThisMonth("2026-10", "4", oct), 4);
  assert.equal(plan.countForThisMonth("2026-09", "5", oct), 0);
  assert.equal(plan.countForThisMonth(null, "5", oct), 0);
});
await test("resolvePro: server wins, offline grace 7 days", () => {
  const now = 1_000_000_000_000;
  assert.equal(plan.resolvePro(true, null, now), true);
  assert.equal(plan.resolvePro(false, now, now), false);
  assert.equal(plan.resolvePro(null, now - 86400000, now), true);
  assert.equal(plan.resolvePro(null, now - 8 * 86400000, now), false);
  assert.equal(plan.resolvePro(null, null, now), false);
});

const rbq = await load("lib/rbq.ts");
console.log("rbq");
await test("format while typing", () => {
  assert.equal(rbq.formatRbq("1234"), "1234");
  assert.equal(rbq.formatRbq("123456"), "1234-56");
  assert.equal(rbq.formatRbq("1234567801"), "1234-5678-01");
  assert.equal(rbq.formatRbq("1234 5678 01 99"), "1234-5678-01");
});
await test("validation: exactly 10 digits", () => {
  assert.equal(rbq.isValidRbq("1234-5678-01"), true);
  assert.equal(rbq.isValidRbq("1234567801"), true);
  assert.equal(rbq.isValidRbq("1234-5678-0"), false);
  assert.equal(rbq.isValidRbq("abcd-5678-01"), false);
  assert.equal(rbq.isValidRbq(""), false);
});
await test("line printed on documents", () => {
  assert.equal(rbq.rbqLine("1234567801", "fr"), "Licence RBQ : 1234-5678-01");
  assert.equal(rbq.rbqLine("1234567801", "en"), "RBQ licence: 1234-5678-01");
  assert.equal(rbq.rbqLine("12", "fr"), "");
});

const docsLib = await load("lib/docs.ts");
const clientsLib = await load("lib/clients.ts");
const logoLib = await load("lib/logo.ts");
const statusLib = await load("lib/status.ts");
const backup = await load("lib/backup.ts");
console.log("backup");
const store = (o) => (k) => (k in o ? o[k] : null);
const oct = new Date(2026, 9, 2, 12);
const doc = (id, number, date = "2026-10-01", type = "quote", total = 100) => ({ id, type, number, clientName: "Client " + id, total, date });
const fullStore = {
  tq_history: JSON.stringify([doc("1790000000001", "S-2026-1001"), doc("1790000000002", "F-2026-2002", "2026-09-15", "invoice", 250.5)]),
  tq_company: JSON.stringify({ name: "Rénos Laurier", rbq: "1234-5678-01", gst: "123", evil: "<script>" }),
  tq_lang: "en", tq_lang_choice: "1", tq_sub: "sub_1PqRsTuVwXyZ", tq_count: "3", tq_count_month: "2026-10",
  tq_pro_confirmed_at: "1790000000000", tq_legacy_pro: "1", tq_last_export: "1", tq_plan: "pro",
};
await test("export: version, date, user keys only (no confirmed_at / legacy / last_export)", () => {
  const b = backup.buildBackup(store(fullStore), oct);
  assert.equal(b.format, "tradequote-backup");
  assert.equal(b.version, 4);
  assert.equal(b.exportedAt, oct.toISOString());
  assert.equal(b.data.history.length, 2);
  assert.deepEqual(b.data.company, { name: "Rénos Laurier", rbq: "1234-5678-01", gst: "123" });
  assert.equal(b.data.lang, "en");
  assert.equal(b.data.langChoice, true);
  assert.equal(b.data.sub, "sub_1PqRsTuVwXyZ");
  assert.deepEqual(b.data.usage, { month: "2026-10", count: 3 });
  const json = JSON.stringify(b);
  for (const k of ["pro_confirmed", "legacy", "last_export", "tq_plan"]) assert.ok(!json.includes(k), k);
});
await test("export from empty browser + file name", () => {
  const b = backup.buildBackup(store({ tq_sub: "pro", tq_history: "not json" }), oct);
  assert.deepEqual(b.data.history, []);
  assert.deepEqual(b.data.company, {});
  assert.equal(b.data.sub, undefined);
  assert.equal(backup.backupFileName("fr", oct), "tradequote-sauvegarde-2026-10-02.json");
  assert.equal(backup.backupFileName("en", oct), "tradequote-backup-2026-10-02.json");
});
await test("round trip: export -> parse", () => {
  const b = backup.buildBackup(store(fullStore), oct);
  const r = backup.parseBackup(JSON.stringify(b, null, 2));
  assert.equal(r.ok, true);
  assert.deepEqual(r.backup.data, b.data);
  assert.equal(r.skipped, 0);
});
await test("parse: clear error codes for invalid files", () => {
  const ok = { format: "tradequote-backup", version: 1, exportedAt: "2026-10-02T00:00:00Z", data: { history: [] } };
  assert.deepEqual(backup.parseBackup("{oops"), { ok: false, error: "notJson" });
  assert.deepEqual(backup.parseBackup("   "), { ok: false, error: "empty" });
  assert.deepEqual(backup.parseBackup("[]"), { ok: false, error: "wrongApp" });
  assert.deepEqual(backup.parseBackup(JSON.stringify({ format: "facturepro-backup", version: 1, data: {} })), { ok: false, error: "wrongApp" });
  assert.deepEqual(backup.parseBackup(JSON.stringify({ ...ok, version: 6 })), { ok: false, error: "newerVersion" });
  assert.deepEqual(backup.parseBackup(JSON.stringify({ ...ok, version: "1" })), { ok: false, error: "badShape" });
  assert.deepEqual(backup.parseBackup(JSON.stringify({ ...ok, data: { history: "x" } })), { ok: false, error: "badShape" });
  assert.deepEqual(backup.parseBackup(JSON.stringify({ ...ok, data: { company: [] } })), { ok: false, error: "badShape" });
  assert.deepEqual(backup.parseBackup(JSON.stringify({ ...ok, data: null })), { ok: false, error: "badShape" });
  assert.deepEqual(backup.parseBackup("{}", 9 * 1024 * 1024), { ok: false, error: "tooLarge" });
  assert.equal(backup.parseBackup("\uFEFF" + JSON.stringify(ok)).ok, true);
});
await test("parse: invalid history entries skipped, bad sub/usage dropped", () => {
  const r = backup.parseBackup(JSON.stringify({ format: "tradequote-backup", version: 1, data: {
    history: [doc("a", "S-1"), { id: "b", type: "hack", number: "x", total: 1 }, null, { id: 5, type: "invoice", number: "F-9", total: "12" }, { id: 6, type: "invoice", number: "F-6", total: 12 }],
    sub: "sub_../../x", usage: { month: "2026-10", count: -4 }, lang: "de" } }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.backup.data.history.map((d) => d.id), ["a", "6"]);
  assert.equal(r.skipped, 3);
  assert.equal(r.backup.data.sub, undefined);
  assert.equal(r.backup.data.usage, undefined);
  assert.equal(r.backup.data.lang, undefined);
});
await test("merge history: no duplicates by id or by type+number, current copy wins, newest first", () => {
  const cur = [doc("1", "S-2026-1001", "2026-10-01"), doc("2", "F-2026-2002", "2026-09-01", "invoice")];
  const inc = [doc("1", "S-2026-1001", "2026-10-01", "quote", 999), doc("99", "s-2026-1001 "), doc("3", "S-2026-3003", "2026-09-20"), doc("4", "F-2026-1001", "2026-08-01", "invoice")];
  const m = backup.mergeHistory(cur, inc);
  assert.deepEqual(m.history.map((d) => d.id), ["1", "3", "2", "4"]);
  assert.equal(m.history[0].total, 100);
  assert.equal(m.added, 2);
  assert.equal(m.duplicates, 2);
});
await test("merge history is capped", () => {
  const many = Array.from({ length: backup.MAX_HISTORY + 20 }, (_, i) => doc(String(i), "S-" + i));
  assert.equal(backup.mergeHistory([], many).history.length, backup.MAX_HISTORY);
});
const fileFrom = (data) => backup.parseBackup(JSON.stringify({ format: "tradequote-backup", version: 1, exportedAt: oct.toISOString(), data })).backup;
await test("import merge: keeps filled company fields, fills empty ones, keeps explicit lang", () => {
  const cur = store({ tq_history: JSON.stringify([doc("1", "S-1")]), tq_company: JSON.stringify({ name: "Ici", rbq: "" }), tq_lang: "fr", tq_lang_choice: "1" });
  const p = backup.planImport(cur, fileFrom({ history: [doc("2", "S-2", "2026-10-02")], company: { name: "Fichier", rbq: "1234-5678-01" }, lang: "en", langChoice: true }), "merge", oct);
  assert.deepEqual(p.history.map((d) => d.id), ["2", "1"]);
  assert.equal(p.company.name, "Ici");
  assert.equal(p.company.rbq, "1234-5678-01");
  assert.equal(p.lang, null);
  assert.equal(p.set.tq_lang, undefined);
  assert.equal(JSON.parse(p.set.tq_history).length, 2);
});
await test("import replace: file wins for history, company, lang", () => {
  const cur = store({ tq_history: JSON.stringify([doc("1", "S-1")]), tq_company: JSON.stringify({ name: "Ici", phone: "819" }), tq_lang: "fr", tq_lang_choice: "1" });
  const p = backup.planImport(cur, fileFrom({ history: [doc("2", "S-2")], company: { name: "Fichier" }, lang: "en", langChoice: true }), "replace", oct);
  assert.deepEqual(p.history.map((d) => d.id), ["2"]);
  assert.deepEqual(p.company, { name: "Fichier" });
  assert.equal(p.set.tq_lang, "en");
  assert.equal(p.set.tq_lang_choice, "1");
});
await test("import never lowers the free monthly counter", () => {
  const f = (usage) => fileFrom({ history: [], usage });
  // file says 0 / older month -> current kept
  assert.equal(backup.planImport(store({ tq_count: "4", tq_count_month: "2026-10" }), f({ month: "2026-09", count: 1 }), "replace", oct).count, 4);
  assert.equal(backup.planImport(store({ tq_count: "4", tq_count_month: "2026-10" }), f(undefined), "replace", oct).count, 4);
  assert.equal(backup.planImport(store({ tq_count: "4", tq_count_month: "2026-10" }), f({ month: "2026-10", count: 2 }), "merge", oct).count, 4);
  // file has a higher count this month -> raised (moving devices doesn't grant a fresh quota)
  const p = backup.planImport(store({}), f({ month: "2026-10", count: 5 }), "merge", oct);
  assert.equal(p.count, 5);
  assert.equal(p.set.tq_count, "5");
  assert.equal(p.set.tq_count_month, "2026-10");
  // stale current month counts as 0
  assert.equal(backup.planImport(store({ tq_count: "5", tq_count_month: "2026-09" }), f(undefined), "merge", oct).count, 0);
});
await test("import subscription id: carried over, re-verification forced, never legacy/confirmed flags", () => {
  const file = fileFrom({ history: [], sub: "sub_NEWsubscription1" });
  const p = backup.planImport(store({}), file, "merge", oct);
  assert.equal(p.set.tq_sub, "sub_NEWsubscription1");
  assert.equal(p.subChanged, true);
  assert.deepEqual(p.remove, ["tq_pro_confirmed_at"]);
  for (const k of Object.keys(p.set)) assert.ok(!["tq_pro_confirmed_at", "tq_legacy_pro", "tq_plan"].includes(k), k);
  // merge keeps an existing valid subscription; replace takes the file's
  assert.equal(backup.planImport(store({ tq_sub: "sub_OLDsubscription1" }), file, "merge", oct).subChanged, false);
  assert.equal(backup.planImport(store({ tq_sub: "sub_OLDsubscription1" }), file, "replace", oct).set.tq_sub, "sub_NEWsubscription1");
  assert.equal(backup.planImport(store({ tq_sub: "sub_NEWsubscription1" }), file, "replace", oct).subChanged, false);
});
await test("export reminder: only when data is > 30 days old and no export/snooze in 30 days", () => {
  const now = Date.UTC(2026, 9, 2);
  const day = 86400000;
  const old = [doc(String(now - 40 * day), "S-1")];
  const fresh = [doc(String(now - 5 * day), "S-1")];
  assert.equal(backup.exportReminderDue({ lastExport: null, snoozedAt: null, history: [], now }), false);
  assert.equal(backup.exportReminderDue({ lastExport: null, snoozedAt: null, history: fresh, now }), false);
  assert.equal(backup.exportReminderDue({ lastExport: null, snoozedAt: null, history: old, now }), true);
  assert.equal(backup.exportReminderDue({ lastExport: String(now - 10 * day), snoozedAt: null, history: old, now }), false);
  assert.equal(backup.exportReminderDue({ lastExport: String(now - 31 * day), snoozedAt: null, history: old, now }), true);
  assert.equal(backup.exportReminderDue({ lastExport: String(now - 31 * day), snoozedAt: String(now - day), history: old, now }), false);
});

/* ───────── full documents (backup v2) ───────── */
const accounting = await load("lib/accounting.ts");
const schedule = await load("lib/schedule.ts");
const full = (over = {}) => {
  const items = over.items ?? [{ description: "Bardeaux d'asphalte (par paquet)", quantity: 30, unitPrice: 42.5 }, { description: "Main-d'œuvre – pose (par heure)", quantity: 16, unitPrice: 65 }];
  const t = docsLib.computeTotals(items, over.discountPct ?? 0, over.taxPreset ?? "gst-qst-qc", 0, over.depositPct ?? 0, "fr");
  return { client: { name: "Jean Tremblay", address: "12 rue Principale", city: "Mont-Laurier", email: "jean@example.com" }, jobSite: "12 rue Principale, Mont-Laurier", jobDate: "2026-10-15", jobEndDate: "2026-10-16", due: "2026-10-31", notes: "Merci", items, taxPreset: over.taxPreset ?? "gst-qst-qc", customRate: 0, discountPct: over.discountPct ?? 0, depositPct: over.depositPct ?? 0, ...t };
};
const fdoc = (id, number, date, type = "invoice", over) => { const d = full(over); return { id, type, number, clientName: d.client.name, total: d.total, date, doc: d }; };
console.log("full documents / backup v2");
await test("computeTotals treats NaN quantities as zero", () => {
  const t = docsLib.computeTotals([{ description: "a", quantity: NaN, unitPrice: 10 }, { description: "b", quantity: 2, unitPrice: undefined }], 0, "gst-qst-qc", 0, 0, "fr");
  assert.equal(t.subtotal, 0);
  assert.equal(t.total, 0);
  assert.ok(t.taxLines.every((l) => Number.isFinite(l.amount)));
});
await test("computeTotals: TPS/TVQ on 2 315 $ with 10 % discount and 30 % deposit", () => {
  const t = docsLib.computeTotals([{ description: "a", quantity: 1, unitPrice: 2315 }], 10, "gst-qst-qc", 0, 30, "fr");
  assert.equal(t.subtotal, 2315); assert.equal(t.discountAmount, 231.5);
  assert.deepEqual(t.taxLines.map((l) => [l.code, l.amount]), [["gst", 104.18], ["qst", 207.83]]);
  assert.equal(t.total, 2395.51); assert.equal(t.depositAmt, 718.65); assert.equal(t.balance, 1676.86);
});
await test("v2 export/parse keeps the full document; v1 summary entries still accepted", () => {
  const h = [fdoc("1790000000003", "F-2026-0001", "2026-10-02"), doc("1790000000001", "S-2026-1001")];
  const b = backup.buildBackup(store({ tq_history: JSON.stringify(h) }), oct);
  assert.equal(b.version, 4);
  const r = backup.parseBackup(JSON.stringify(b));
  assert.equal(r.ok, true);
  assert.deepEqual(r.backup.data.history[0].doc.items, h[0].doc.items);
  assert.equal(r.backup.data.history[0].doc.taxLines[1].code, "qst");
  assert.equal(r.backup.data.history[1].doc, undefined);
  const v1 = backup.parseBackup(JSON.stringify({ format: "tradequote-backup", version: 1, exportedAt: "2026-09-01T00:00:00Z", data: { history: [doc("5", "S-2026-0005")], company: { name: "Vieux" } } }));
  assert.equal(v1.ok, true); assert.equal(v1.backup.data.history.length, 1); assert.equal(v1.backup.data.history[0].doc, undefined);
});
await test("sanitizeFullDoc drops junk and caps sizes", () => {
  assert.equal(docsLib.sanitizeFullDoc(null), undefined);
  assert.equal(docsLib.sanitizeFullDoc({ items: "x" }), undefined);
  const d = docsLib.sanitizeFullDoc({ items: [{ description: 5, quantity: "2", unitPrice: 3 }, null], jobDate: "15/10/2026", client: { name: "<b>" }, total: NaN });
  assert.deepEqual(d.items, [{ description: "", quantity: 0, unitPrice: 3 }]);
  assert.equal(d.jobDate, ""); assert.equal(d.total, 0); assert.equal(d.client.name, "<b>");
});
await test("merge: summary-only entry is completed by the file's full copy", () => {
  const cur = [doc("1", "F-2026-0001", "2026-10-01", "invoice")];
  const m = backup.mergeHistory(cur, [fdoc("1", "F-2026-0001", "2026-10-01")]);
  assert.equal(m.added, 0); assert.equal(m.duplicates, 1); assert.equal(m.upgraded, 1);
  assert.ok(m.history[0].doc);
  // a full current copy is never replaced
  const m2 = backup.mergeHistory([fdoc("1", "F-2026-0001", "2026-10-01")], [fdoc("1", "F-2026-0001", "2026-10-01", "invoice", { discountPct: 50 })]);
  assert.equal(m2.upgraded, 0); assert.equal(m2.history[0].doc.discountPct, 0);
});
await test("upsertHistory + nextDocNumber", () => {
  const h = [fdoc("1", "F-2026-0007", "2026-10-01"), doc("2", "S-2026-4821")];
  assert.equal(docsLib.nextDocNumber(h, "invoice", "fr", oct), "F-2026-0008");
  assert.equal(docsLib.nextDocNumber(h, "quote", "fr", oct), "S-2026-4822");
  assert.equal(docsLib.nextDocNumber([], "quote", "en", oct), "Q-2026-0001");
  const up = docsLib.upsertHistory(h, { ...fdoc("9", "f-2026-0007 ", "2026-10-03"), clientName: "Jean Tremblay" }, 500);
  assert.equal(up.isNew, false); assert.equal(up.history.length, 2); assert.equal(up.history[0].id, "1"); assert.equal(up.history[0].date, "2026-10-03");
  const add = docsLib.upsertHistory(h, fdoc("9", "F-2026-0008", "2026-10-03"), 500);
  assert.equal(add.isNew, true); assert.equal(add.history.length, 3);
});

/* ───────── clients + logo (backup v3) ───────── */
console.log("clients / logo / backup v3");
const { clientKey } = clientsLib;
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
await test("clientKey ignores case, accents and spacing", () => {
  assert.equal(clientKey("  Jean   TRÉMBLAY "), clientKey("jean tremblay"));
  assert.notEqual(clientKey("Jean Tremblay"), clientKey("Jeanne Tremblay"));
});
await test("upsertClient: adds, updates, empty fields never erase, most recent first, skips 'Client'", () => {
  let l = clientsLib.upsertClient([], { name: "Jean Tremblay", address: "12 rue Principale", city: "Mont-Laurier", email: "jean@example.com", phone: "819-555-0101" }, 1);
  l = clientsLib.upsertClient(l, { name: "Marie Côté", city: "Ferme-Neuve" }, 2);
  assert.deepEqual(l.map((c) => c.name), ["Marie Côté", "Jean Tremblay"]);
  const id = l[1].id;
  l = clientsLib.upsertClient(l, { name: "jean tremblay", address: "", phone: "819-555-9999" }, 3);
  assert.equal(l.length, 2); assert.equal(l[0].id, id); assert.equal(l[0].name, "jean tremblay");
  assert.equal(l[0].address, "12 rue Principale"); assert.equal(l[0].phone, "819-555-9999"); assert.equal(l[0].updatedAt, 3);
  assert.equal(clientsLib.upsertClient(l, { name: "  " }).length, 2);
  assert.equal(clientsLib.upsertClient(l, { name: "Client" }).length, 2);
  assert.equal(clientsLib.findClient(l, "MARIE COTE").city, "Ferme-Neuve");
  assert.equal(clientsLib.findClient(l, ""), undefined);
});
await test("sanitizeClients: junk dropped, duplicates removed, capped", () => {
  const l = clientsLib.sanitizeClients([{ name: "A", phone: 5 }, null, { name: "" }, { name: "a " }, "x", { name: "B", email: "b@x.ca", evil: 1 }]);
  assert.deepEqual(l.map((c) => c.name), ["A", "B"]);
  assert.equal(l[0].phone, ""); assert.equal(l[1].evil, undefined);
  assert.deepEqual(clientsLib.sanitizeClients("x"), []);
  assert.equal(clientsLib.sanitizeClients(Array.from({ length: clientsLib.MAX_CLIENTS + 5 }, (_, i) => ({ name: "C" + i }))).length, clientsLib.MAX_CLIENTS);
});
await test("mergeClients: adds new ones, fills only empty fields", () => {
  const cur = clientsLib.sanitizeClients([{ id: "1", name: "Jean Tremblay", phone: "", email: "ici@x.ca" }]);
  const inc = clientsLib.sanitizeClients([{ id: "9", name: "JEAN TREMBLAY", phone: "819", email: "fichier@x.ca" }, { id: "2", name: "Marie" }]);
  const m = clientsLib.mergeClients(cur, inc);
  assert.equal(m.added, 1); assert.equal(m.clients.length, 2);
  assert.equal(m.clients[0].phone, "819"); assert.equal(m.clients[0].email, "ici@x.ca"); assert.equal(m.clients[0].id, "1");
});
await test("logo: only PNG/JPEG data URLs within the size limit", () => {
  assert.deepEqual(logoLib.sanitizeLogo({ dataUrl: PNG, w: 1, h: 1 }), { dataUrl: PNG, w: 1, h: 1 });
  assert.equal(logoLib.sanitizeLogo({ dataUrl: PNG.replace("png", "svg+xml"), w: 1, h: 1 }), null);
  assert.equal(logoLib.sanitizeLogo({ dataUrl: "javascript:alert(1)", w: 1, h: 1 }), null);
  assert.equal(logoLib.sanitizeLogo({ dataUrl: PNG, w: 0, h: 1 }), null);
  assert.equal(logoLib.sanitizeLogo({ dataUrl: "data:image/png;base64," + "A".repeat(logoLib.MAX_LOGO_CHARS), w: 1, h: 1 }), null);
  assert.equal(logoLib.logoFormat({ dataUrl: PNG, w: 1, h: 1 }), "PNG");
  assert.equal(logoLib.logoFormat({ dataUrl: "data:image/jpeg;base64,AAAA", w: 1, h: 1 }), "JPEG");
});
await test("logo: resize target (never upscaled) and fit in the PDF box", () => {
  assert.deepEqual(logoLib.resizeTarget(2400, 1200), { w: 600, h: 300 });
  assert.deepEqual(logoLib.resizeTarget(300, 900), { w: 200, h: 600 });
  assert.deepEqual(logoLib.resizeTarget(120, 80), { w: 120, h: 80 });
  assert.deepEqual(logoLib.fitLogo({ w: 600, h: 300 }, 40, 24), { w: 40, h: 20 });
  assert.deepEqual(logoLib.fitLogo({ w: 100, h: 200 }, 40, 24), { w: 12, h: 24 });
});
const v3Store = { tq_clients: JSON.stringify([{ id: "c1", name: "Jean Tremblay", address: "12 rue Principale", city: "Mont-Laurier", email: "jean@example.com", phone: "819-555-0101", updatedAt: 1 }]), tq_logo: JSON.stringify({ dataUrl: PNG, w: 1, h: 1 }) };
await test("backup v3: clients + logo exported and parsed back", () => {
  const b = backup.buildBackup(store(v3Store), oct);
  assert.equal(b.version, 4);
  assert.equal(b.data.clients[0].phone, "819-555-0101");
  assert.equal(b.data.logo.dataUrl, PNG);
  const r = backup.parseBackup(JSON.stringify(b));
  assert.equal(r.ok, true); assert.deepEqual(r.backup.data, b.data);
  assert.deepEqual(backup.parseBackup(JSON.stringify({ ...b, data: { clients: "x" } })), { ok: false, error: "badShape" });
  const bad = backup.parseBackup(JSON.stringify({ ...b, data: { logo: { dataUrl: "data:text/html;base64,AAAA", w: 1, h: 1 } } }));
  assert.equal(bad.ok, true); assert.equal(bad.backup.data.logo, undefined);
});
await test("import v3: merge adds clients and keeps the current logo; replace takes the file's", () => {
  const file = backup.parseBackup(JSON.stringify(backup.buildBackup(store(v3Store), oct))).backup;
  const otherLogo = JSON.stringify({ dataUrl: "data:image/jpeg;base64,AAAA", w: 2, h: 2 });
  const cur = store({ tq_clients: JSON.stringify([{ id: "x", name: "Marie Côté" }]), tq_logo: otherLogo });
  const m = backup.planImport(cur, file, "merge", oct);
  assert.equal(m.clientsAdded, 1); assert.deepEqual(m.clients.map((c) => c.name), ["Marie Côté", "Jean Tremblay"]);
  assert.equal(m.logo.w, 2); assert.equal(m.set.tq_logo, undefined);
  assert.equal(JSON.parse(m.set.tq_clients).length, 2);
  const rp = backup.planImport(cur, file, "replace", oct);
  assert.deepEqual(rp.clients.map((c) => c.name), ["Jean Tremblay"]); assert.equal(rp.logo.dataUrl, PNG);
  assert.equal(JSON.parse(rp.set.tq_logo).dataUrl, PNG);
  // file without a logo in replace mode removes it; empty browser takes the file's logo on merge
  const noLogo = backup.parseBackup(JSON.stringify(backup.buildBackup(store({ tq_clients: v3Store.tq_clients }), oct))).backup;
  assert.ok(backup.planImport(cur, noLogo, "replace", oct).remove.includes("tq_logo"));
  assert.equal(backup.planImport(store({}), file, "merge", oct).logo.dataUrl, PNG);
});
await test("import v1/v2 files: still accepted, replace keeps this browser's clients and logo", () => {
  const cur = store(v3Store);
  for (const version of [1, 2]) {
    const f = backup.parseBackup(JSON.stringify({ format: "tradequote-backup", version, exportedAt: "2026-09-01T00:00:00Z", data: { history: [doc("5", "S-2026-0005")], company: { name: "Vieux" } } }));
    assert.equal(f.ok, true);
    const p = backup.planImport(cur, f.backup, "replace", oct);
    assert.deepEqual(p.clients.map((c) => c.name), ["Jean Tremblay"]); assert.equal(p.logo.dataUrl, PNG);
    assert.ok(!p.remove.includes("tq_logo")); assert.equal(p.history.length, 1); assert.equal(p.company.name, "Vieux");
  }
});
await test("client phone kept in full documents", () => {
  const d = docsLib.sanitizeFullDoc({ ...full(), client: { name: "Jean", phone: "819-555-0101" } });
  assert.equal(d.client.phone, "819-555-0101");
  assert.equal(docsLib.sanitizeFullDoc({ ...full(), client: { name: "Jean" } }).client.phone, "");
});

console.log("accounting export");
await test("selectDocs: date range, invoices only, summary entries counted as skipped", () => {
  const h = [fdoc("1", "F-2026-0002", "2026-10-02"), fdoc("2", "F-2026-0001", "2026-09-30"), fdoc("3", "S-2026-0001", "2026-10-01", "quote"), doc("4", "F-2026-0900", "2026-10-01", "invoice"), fdoc("5", "F-2025-0001", "2025-12-31")];
  const r = accounting.selectDocs(h, { from: "2026-09-30", to: "2026-10-31" });
  assert.deepEqual(r.docs.map((d) => d.number), ["F-2026-0001", "F-2026-0002"]);
  assert.equal(r.skippedSummary, 1);
  assert.equal(accounting.selectDocs(h, { from: "2026-10-01" }, ["invoice", "quote"]).docs.length, 2);
});
const qboOpts = { product: "Services", sitePrefix: "Chantier : ", discountNote: (p) => `(remise ${p} % incluse)` };
await test("QBO CSV: headers, one row per line, DD/MM/YYYY, no BOM, tax code", () => {
  const { csv, invoices, rows } = accounting.buildQboCsv([fdoc("1", "F-2026-0001", "2026-10-02")], qboOpts);
  const lines = csv.trimEnd().split("\r\n");
  assert.equal(csv.charCodeAt(0), "I".charCodeAt(0));
  assert.equal(lines[0], "InvoiceNo,Customer,InvoiceDate,DueDate,Terms,Location,Memo,Item(Product/Service),ItemDescription,ItemQuantity,ItemRate,ItemAmount,ItemTaxCode");
  assert.equal(invoices, 1); assert.equal(rows, 2);
  assert.equal(lines[1], "F-2026-0001,Jean Tremblay,02/10/2026,31/10/2026,,,\"Chantier : 12 rue Principale, Mont-Laurier\",Services,Bardeaux d'asphalte (par paquet),30,42.5,1275.00,TPS/TVQ QC");
  assert.equal(lines[2].split(",").slice(-4).join(","), "16,65,1040.00,TPS/TVQ QC");
});
await test("QBO CSV: discount folded into line amounts, sum = pre-tax amount", () => {
  const d = fdoc("1", "F-2026-0003", "2026-10-02", "invoice", { discountPct: 7.5, items: [{ description: "A", quantity: 3, unitPrice: 33.33 }, { description: "B", quantity: 1, unitPrice: 0.05 }, { description: "", quantity: 0, unitPrice: 0 }] });
  const lines = accounting.netLines(d.doc);
  assert.equal(lines.length, 2);
  const sum = Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
  assert.equal(sum, Math.round((d.doc.subtotal - d.doc.discountAmount) * 100) / 100);
  assert.ok(lines.every((l) => l.quantity === 1 && l.rate === l.amount));
  const { csv } = accounting.buildQboCsv([d], qboOpts);
  assert.ok(csv.includes("A (remise 7.5 % incluse)"));
  assert.ok(!/,-\d/.test(csv));
});
await test("QBO tax codes per preset", () => {
  assert.equal(accounting.qboTaxCode({ taxPreset: "hst-on", customRate: 0 }), "TVH ON");
  assert.equal(accounting.qboTaxCode({ taxPreset: "none", customRate: 0 }), "Exonéré");
  assert.equal(accounting.qboTaxCode({ taxPreset: "custom", customRate: 8.5 }), "Taxe 8,5 %");
});
await test("Excel CSV (fr): BOM, ';' separator, ',' decimals, TPS/TVQ columns add up", () => {
  const d = fdoc("1", "F-2026-0001", "2026-10-02", "invoice", { depositPct: 30 });
  const csv = accounting.buildSheetCsv([d, fdoc("2", "=HYPERLINK(1)", "2026-10-03", "quote")], "fr");
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const [head, row, row2] = csv.slice(1).trimEnd().split("\r\n").map((l) => l.split(";"));
  const col = (n) => row[head.indexOf(n)];
  assert.equal(col("TPS"), "115,75"); assert.equal(col("TVQ"), "230,92"); assert.equal(col("Montant avant taxes"), "2315,00");
  assert.equal(col("Total"), "2661,67"); assert.equal(col("Acompte demandé"), "798,50"); assert.equal(col("Solde dû"), "1863,17");
  assert.equal(col("TVH"), "0,00"); assert.equal(col("Taxes appliquées"), "TPS 5 % + TVQ 9,975 %");
  assert.equal(row2[0], "Soumission"); assert.equal(row2[1], "'=HYPERLINK(1)");
  const en = accounting.buildSheetCsv([d], "en").slice(1).split("\r\n")[1].split(",");
  assert.ok(en.includes("115.75") && en.includes("2661.67"));
});

console.log("statuses / lines at 0 $ / backup v4");
await test("printableItems drops empty 0 $ lines only; zeroLines finds described 0 $ lines", () => {
  const items = [{ description: "", quantity: 1, unitPrice: 0 }, { description: "  ", quantity: 0, unitPrice: 0 }, { description: "Solins", quantity: 1, unitPrice: 0 }, { description: "", quantity: 2, unitPrice: 10 }, { description: "Bardeaux", quantity: 0, unitPrice: 42.5 }, { description: "Pose", quantity: 16, unitPrice: 65 }];
  assert.deepEqual(docsLib.printableItems(items).map((i) => i.description), ["Solins", "", "Bardeaux", "Pose"]);
  assert.deepEqual(docsLib.zeroLines(items).map((i) => i.description), ["Solins", "Bardeaux"]);
  assert.deepEqual(docsLib.zeroLines([{ description: "x", quantity: 1, unitPrice: 0.001 }]).length, 1);
});
await test("statuses per type, labels, default 'sent' for old entries", () => {
  assert.deepEqual(statusLib.statusesFor("quote"), ["draft", "sent", "accepted", "invoiced", "refused"]);
  assert.deepEqual(statusLib.statusesFor("invoice"), ["sent", "paid"]);
  assert.equal(statusLib.statusOf({ type: "quote" }), "sent");
  assert.equal(statusLib.statusOf({ type: "invoice", status: "accepted" }), "sent");
  assert.equal(statusLib.statusOf({ type: "quote", status: "refused" }), "refused");
  assert.equal(statusLib.STATUS_LABELS.fr.accepted, "Acceptée"); assert.equal(statusLib.STATUS_LABELS.fr.paid, "Payée");
  assert.equal(statusLib.STATUS_LABELS.fr.invoiced, "Facturée");
  assert.equal(statusLib.isStatusFor("quote", "invoiced"), true);
  assert.equal(statusLib.isStatusFor("invoice", "invoiced"), false);
});
await test("statusAfterSave: new quote downloaded = draft, shared = sent, existing kept", () => {
  assert.equal(statusLib.statusAfterSave(undefined, "quote", "download"), "draft");
  assert.equal(statusLib.statusAfterSave(undefined, "quote", "share"), "sent");
  assert.equal(statusLib.statusAfterSave(undefined, "invoice", "download"), "sent");
  assert.equal(statusLib.statusAfterSave({ type: "quote", status: "draft" }, "quote", "share"), "sent");
  assert.equal(statusLib.statusAfterSave({ type: "quote", status: "accepted" }, "quote", "download"), "accepted");
  assert.equal(statusLib.statusAfterSave({ type: "quote" }, "quote", "download"), "sent");
  assert.equal(statusLib.statusAfterSave({ type: "invoice", status: "paid" }, "invoice", "share"), "paid");
});
await test("setStatus: paid sets/keeps the payment date, other statuses clear it, invalid ignored", () => {
  const h = [{ ...doc("1", "F-1", "2026-10-01", "invoice") }, { ...doc("2", "S-1") }];
  let x = statusLib.setStatus(h, "1", "paid", "2026-10-03");
  assert.equal(x[0].status, "paid"); assert.equal(x[0].paidAt, "2026-10-03");
  x = statusLib.setStatus(x, "1", "paid", "2026-10-09", "2026-10-05");
  assert.equal(x[0].paidAt, "2026-10-05");
  x = statusLib.setStatus(x, "1", "paid", "2026-10-09");
  assert.equal(x[0].paidAt, "2026-10-05");
  x = statusLib.setStatus(x, "1", "sent", "2026-10-09");
  assert.equal(x[0].status, "sent"); assert.equal("paidAt" in x[0], false);
  assert.equal(statusLib.setStatus(x, "2", "paid", "2026-10-09")[1].status, undefined);
  assert.equal(statusLib.setStatus(x, "2", "accepted", "2026-10-09")[1].status, "accepted");
});
await test("filters", () => {
  const h = [{ type: "quote", status: "accepted" }, { type: "quote" }, { type: "invoice", status: "paid" }, { type: "invoice" }];
  assert.equal(h.filter((d) => statusLib.matchesFilter(d, "all")).length, 4);
  assert.equal(h.filter((d) => statusLib.matchesFilter(d, "quote:accepted")).length, 1);
  assert.equal(h.filter((d) => statusLib.matchesFilter(d, "quote:sent")).length, 1);
  assert.equal(h.filter((d) => statusLib.matchesFilter(d, "invoice:sent")).length, 1);
  assert.equal(h.filter((d) => statusLib.matchesFilter(d, "invoice")).length, 2);
});
await test("upsertHistory keeps the status chosen in the history when re-saved without one", () => {
  const h = [{ ...fdoc("1", "F-2026-0001", "2026-10-01"), status: "paid", paidAt: "2026-10-02" }];
  const up = docsLib.upsertHistory(h, fdoc("9", "F-2026-0001", "2026-10-03"), 500);
  assert.equal(up.history[0].status, "paid"); assert.equal(up.history[0].paidAt, "2026-10-02");
  const up2 = docsLib.upsertHistory(h, { ...fdoc("9", "F-2026-0001", "2026-10-03"), status: "paid" }, 500);
  assert.equal(up2.history[0].paidAt, "2026-10-02");
});
await test("backup v4: status + paidAt round trip, junk dropped, v3 file without status accepted", () => {
  const h = [{ ...fdoc("1", "F-2026-0001", "2026-10-01"), status: "paid", paidAt: "2026-10-02" }, { ...doc("2", "S-2026-0001"), status: "refused" }, { ...doc("3", "S-2026-0002"), status: "paid", paidAt: "x" }, { ...doc("4", "F-2026-0002", "2026-10-01", "invoice"), status: "sent", paidAt: "2026-10-02" }];
  const b = backup.buildBackup(store({ tq_history: JSON.stringify(h) }), oct);
  assert.equal(b.version, 4);
  const r = backup.parseBackup(JSON.stringify(b));
  const hs = r.backup.data.history;
  assert.equal(hs[0].status, "paid"); assert.equal(hs[0].paidAt, "2026-10-02");
  assert.equal(hs[1].status, "refused");
  assert.equal(hs[2].status, undefined); assert.equal(hs[2].paidAt, undefined);
  assert.equal(hs[3].status, "sent"); assert.equal(hs[3].paidAt, undefined);
  const v3 = backup.parseBackup(JSON.stringify({ format: "tradequote-backup", version: 3, exportedAt: "2026-10-01T00:00:00Z", data: { history: [doc("5", "S-2026-0005")] } }));
  assert.equal(v3.ok, true); assert.equal(v3.backup.data.history[0].status, undefined);
});
await test("merge: a status from the file fills an entry without one; this browser's status wins", () => {
  const cur = [doc("1", "S-2026-0001"), { ...doc("2", "S-2026-0002"), status: "refused" }];
  const inc = [{ ...doc("1", "S-2026-0001"), status: "accepted" }, { ...doc("2", "S-2026-0002"), status: "accepted" }];
  const m = backup.mergeHistory(cur, inc);
  assert.equal(m.history.find((d) => d.id === "1").status, "accepted");
  assert.equal(m.history.find((d) => d.id === "2").status, "refused");
});
await test("Excel CSV: Statut and Date de paiement columns", () => {
  const paid = { ...fdoc("1", "F-2026-0001", "2026-10-02"), status: "paid", paidAt: "2026-10-05" };
  const csv = accounting.buildSheetCsv([paid, fdoc("2", "F-2026-0002", "2026-10-03"), { ...fdoc("3", "S-2026-0001", "2026-10-03", "quote"), status: "accepted" }], "fr");
  const [head, r1, r2, r3] = csv.slice(1).trimEnd().split("\r\n").map((l) => l.split(";"));
  const st = head.indexOf("Statut"), pd = head.indexOf("Date de paiement");
  assert.ok(st > 0 && pd === st + 1);
  assert.deepEqual([r1[st], r1[pd]], ["Payée", "2026-10-05"]);
  assert.deepEqual([r2[st], r2[pd]], ["Envoyée", ""]);
  assert.equal(r3[st], "Acceptée");
  const en = accounting.buildSheetCsv([paid], "en").slice(1).split("\r\n");
  assert.ok(en[0].endsWith("Status,Payment date") && en[1].endsWith("Paid,2026-10-05"));
});

console.log("share / calendar");
const si = { lang: "fr", docType: "quote", number: "S-2026-0001", clientName: "Jean Tremblay", clientEmail: "jean@example.com", clientAddress: "12 rue Principale, Mont-Laurier", jobSite: "45, ch. du Lac; Ferme-Neuve", jobDate: "2026-10-15", jobEndDate: "2026-10-16", total: "2 661,67 $", companyName: "Toitures Nord", companyPhone: "819-555-0000" };
await test("mailto: recipient, subject, body with CRLF, no attachment text in the message", () => {
  const m = schedule.mailtoLink(si);
  assert.ok(m.startsWith("mailto:jean%40example.com?subject="));
  const q = new URLSearchParams(m.split("?")[1]);
  assert.equal(q.get("subject"), "Soumission n° S-2026-0001 – Toitures Nord");
  const body = q.get("body");
  assert.ok(body.includes("Bonjour Jean Tremblay,\r\n"));
  assert.ok(body.includes("au montant de 2 661,67 $ (taxes incluses)"));
  assert.ok(body.includes("Date prévue des travaux : jeudi 15 octobre 2026 au vendredi 16 octobre 2026"));
  assert.ok(!/joindre|attach/i.test(body));
});
await test("Google Calendar link: all-day span with exclusive end, location, Toronto tz", () => {
  const u = new URL(schedule.googleCalendarUrl(si));
  assert.equal(u.origin + u.pathname, "https://calendar.google.com/calendar/render");
  assert.equal(u.searchParams.get("action"), "TEMPLATE");
  assert.equal(u.searchParams.get("dates"), "20261015/20261017");
  assert.equal(u.searchParams.get("location"), "45, ch. du Lac; Ferme-Neuve");
  assert.equal(u.searchParams.get("text"), "Travaux – Jean Tremblay (S-2026-0001)");
  assert.equal(schedule.googleCalendarUrl({ ...si, jobDate: "" }), null);
  assert.equal(new URL(schedule.googleCalendarUrl({ ...si, jobEndDate: "2026-10-01" })).searchParams.get("dates"), "20261015/20261016");
  assert.equal(new URL(schedule.googleCalendarUrl({ ...si, jobDate: "2026-12-31", jobEndDate: "" })).searchParams.get("dates"), "20261231/20270101");
});
await test(".ics: RFC 5545 structure, escaping, CRLF, folding at 75 octets", () => {
  const ics = schedule.buildIcs({ ...si, clientName: "Jean Tremblay ".repeat(6).trim() }, new Date(Date.UTC(2026, 9, 3, 17, 5, 9)));
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"));
  assert.ok(ics.endsWith("END:VEVENT\r\nEND:VCALENDAR\r\n"));
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20261015\r\nDTEND;VALUE=DATE:20261017\r\n"));
  assert.ok(ics.includes("DTSTAMP:20261003T170509Z"));
  assert.ok(ics.includes("LOCATION:45\\, ch. du Lac\\; Ferme-Neuve"));
  assert.ok(!/\r(?!\n)|(?<!\r)\n/.test(ics), "only CRLF");
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  const unfolded = ics.replace(/\r\n /g, "");
  assert.ok(unfolded.includes("SUMMARY:Travaux – " + "Jean Tremblay ".repeat(6).trim() + " (S-2026-0001)"));
  assert.equal(schedule.icsFileName(si), "travaux-S-2026-0001.ics");
  assert.equal(schedule.buildIcs({ ...si, jobDate: "" }), null);
});


console.log("regions: taxes");
const ct = (items, disc, preset, opts = {}, custom = 0) => docsLib.computeTotals(items, disc, preset, custom, 0, "fr", opts);
const one = (amt) => [{ description: "a", quantity: 1, unitPrice: amt }];
await test("QC unchanged: TPS 5 % + TVQ 9.975 %, each rounded to the cent", () => {
  const t = ct(one(1234.56), 0, "gst-qst-qc");
  assert.deepEqual(t.taxLines.map((l) => [l.code, l.label, l.rate, l.amount]), [["gst", "TPS", 5, 61.73], ["qst", "TVQ", 9.975, 123.15]]);
  assert.equal(t.total, 1419.44);
  assert.equal(t.taxLines[0].base, undefined);
});
await test("ON HST 13 %, NS HST 14 %, NB/NL/PE HST 15 %", () => {
  assert.deepEqual(ct(one(999.99), 0, "hst-on").taxLines.map((l) => [l.code, l.rate, l.amount]), [["hst", 13, 130]]);
  assert.equal(ct(one(999.99), 0, "hst-on").total, 1129.99);
  assert.deepEqual(ct(one(100.05), 0, "hst-ns").taxLines.map((l) => [l.rate, l.amount]), [[14, 14.01]]);
  assert.deepEqual(ct(one(100.1), 0, "hst-nb").taxLines.map((l) => [l.rate, l.amount]), [[15, 15.02]]);
  for (const sub of ["NB", "NL", "PE"]) assert.equal(regionLib.defaultTaxPreset({ country: "CA", sub }), "hst-nb");
  assert.equal(regionLib.defaultTaxPreset({ country: "CA", sub: "NS" }), "hst-ns");
});
await test("BC GST+PST 7 %, SK GST+PST 6 %, MB GST+RST 7 %, AB/territories GST only (each tax rounded)", () => {
  assert.deepEqual(ct(one(333.33), 0, "gst-pst-bc").taxLines.map((l) => [l.code, l.amount]), [["gst", 16.67], ["pst", 23.33]]);
  assert.equal(ct(one(333.33), 0, "gst-pst-bc").total, 373.33);
  assert.deepEqual(ct(one(333.33), 0, "gst-pst-sk").taxLines.map((l) => l.amount), [16.67, 20]);
  assert.deepEqual(ct(one(333.33), 0, "gst-rst-mb").taxLines.map((l) => [l.code, l.amount]), [["gst", 16.67], ["rst", 23.33]]);
  for (const sub of ["AB", "YT", "NT", "NU"]) assert.equal(regionLib.defaultTaxPreset({ country: "CA", sub }), "gst");
});
await test("US: user-entered state rate + optional local tax", () => {
  const t = ct(one(1000), 10, "us-sales", { localRate: 2.25 }, 6.25);
  assert.deepEqual(t.taxLines.map((l) => [l.code, l.label, l.rate, l.amount]), [["sales", "Taxe de vente", 6.25, 56.25], ["local", "Taxe locale", 2.25, 20.25]]);
  assert.equal(t.total, 976.5);
  assert.deepEqual(ct(one(1000), 0, "us-sales", {}, 0).taxLines, []);
  assert.equal(docsLib.computeTotals(one(10), 0, "us-sales", 7, 0, "en").taxLines[0].label, "Sales tax");
});
await test("FR: TVA per line (20 / 10 / 5,5 %), discount pro rata, base then TVA rounded", () => {
  const items = [{ description: "Fourniture", quantity: 1, unitPrice: 1000, vatRate: 20 }, { description: "Pose", quantity: 3, unitPrice: 333.33, vatRate: 10 }, { description: "Isolation", quantity: 1, unitPrice: 500, vatRate: 5.5 }];
  const t = ct(items, 5, "fr-tva");
  assert.equal(t.subtotal, 2499.99); assert.equal(t.discountAmount, 125);
  assert.deepEqual(t.taxLines.map((l) => [l.label, l.rate, l.base, l.amount]), [["TVA", 20, 950, 190], ["TVA", 10, 949.99, 95], ["TVA", 5.5, 475, 26.13]]);
  assert.equal(t.total, 2686.12);
  // no line rate -> the document rate, else 20 %; invalid rates ignored
  assert.deepEqual(ct(one(100), 0, "fr-tva", { docVat: 10 }).taxLines.map((l) => l.rate), [10]);
  assert.deepEqual(ct([{ description: "x", quantity: 1, unitPrice: 100, vatRate: 7 }], 0, "fr-tva").taxLines.map((l) => [l.rate, l.amount]), [[20, 20]]);
});
await test("FR franchise (293 B / CIBS): no VAT lines, legal mention", () => {
  const t = ct(one(1500), 0, "fr-franchise-293b");
  assert.deepEqual(t.taxLines, []); assert.equal(t.total, 1500);
  assert.match(tax.presetOf("fr-franchise-293b").mention.fr, /293 B du CGI/);
  assert.match(tax.presetOf("fr-franchise-cibs").mention.fr, /CIBS/);
});
await test("BE TVA 21 / 12 / 6 % and CH TVA 8,1 / 2,6 / 3,8 %", () => {
  assert.deepEqual(tax.presetOf("be-tva").vat.rates, [21, 12, 6]);
  assert.deepEqual(ct([{ description: "a", quantity: 1, unitPrice: 100, vatRate: 6 }, { description: "b", quantity: 1, unitPrice: 50 }], 0, "be-tva").taxLines.map((l) => [l.rate, l.amount]), [[21, 10.5], [6, 6]]);
  assert.deepEqual(tax.presetOf("ch-tva").vat.rates, [8.1, 2.6, 3.8]);
  assert.deepEqual(ct(one(123.45), 0, "ch-tva").taxLines.map((l) => [l.rate, l.amount]), [[8.1, 10]]);
  assert.equal(ct(one(123.45), 0, "ch-tva").total, 133.45);
});
await test("formatRate / presetLabelOf in fr, en, zh, ar", () => {
  assert.equal(tax.formatRate(9.975, "fr"), "9,975 %"); assert.equal(tax.formatRate(9.975, "en"), "9.975%");
  assert.equal(tax.formatRate(5.5, "zh"), "5.5%"); assert.equal(tax.formatRate(5.5, "ar"), "5.5%");
  const qc = tax.presetOf("gst-qst-qc");
  assert.equal(tax.presetLabelOf(qc, "fr"), qc.label.fr);
  assert.match(tax.presetLabelOf(qc, "zh"), /魁北克/); assert.match(tax.presetLabelOf(qc, "ar"), /كيبيك/);
  assert.equal(docsLib.computeTotals(one(10), 0, "gst-qst-qc", 0, 0, "zh").taxLines[0].amount, 0.5);
});

console.log("regions: helpers");
await test("sanitizeRegion: absent/invalid -> Québec; defaultLang never zh/ar", () => {
  for (const v of [undefined, null, "x", {}, { country: "XX", sub: "QC" }, { country: "CA", sub: "ZZ" }]) assert.deepEqual(regionLib.sanitizeRegion(v), { country: "CA", sub: "QC" });
  assert.deepEqual(regionLib.sanitizeRegion({ country: "US", sub: "TX" }), { country: "US", sub: "TX" });
  assert.deepEqual(regionLib.sanitizeRegion({ country: "FR", sub: "75" }), { country: "FR", sub: "" });
  assert.equal(regionLib.defaultLang(regionLib.DEFAULT_REGION), "fr");
  assert.equal(regionLib.defaultLang({ country: "CA", sub: "ON" }), "en");
  assert.equal(regionLib.defaultLang({ country: "FR", sub: "" }), "fr");
  assert.equal(regionLib.defaultTaxPreset(regionLib.DEFAULT_REGION), "gst-qst-qc");
  assert.equal(regionLib.taxPresetsFor(regionLib.DEFAULT_REGION)[0], "gst-qst-qc");
});
await test("formatDate / formatMoney per region (Québec unchanged)", () => {
  assert.equal(regionLib.formatDate("2026-10-03", { country: "CA", sub: "QC" }), "2026-10-03");
  assert.equal(regionLib.formatDate("2026-10-03", { country: "US", sub: "NY" }), "10/03/2026");
  assert.equal(regionLib.formatDate("2026-10-03", { country: "FR", sub: "" }), "03/10/2026");
  assert.equal(regionLib.formatDate("2026-10-03", { country: "CH", sub: "" }), "03.10.2026");
  const qc = regionLib.formatMoney(1234.5, regionLib.DEFAULT_REGION, "fr");
  assert.equal(qc, new Intl.NumberFormat("fr-CA", { style: "currency", currency: "CAD" }).format(1234.5));
  assert.match(regionLib.formatMoney(1234.5, { country: "FR", sub: "" }, "fr"), /€/);
  assert.match(regionLib.formatMoney(1234.5, { country: "US", sub: "NY" }, "en"), /^\$1,234\.50$/);
  const zero = regionLib.formatMoney(0, regionLib.DEFAULT_REGION, "fr");
  for (const bad of [NaN, undefined, null, Infinity]) assert.equal(regionLib.formatMoney(bad, regionLib.DEFAULT_REGION, "fr"), zero);
  assert.equal(regionLib.formatDate("", regionLib.DEFAULT_REGION), "");
  assert.equal(regionLib.formatDate("null", regionLib.DEFAULT_REGION), "");
  assert.equal(regionLib.formatDate("not-a-date", { country: "US", sub: "NY" }), "");
});
await test("bizFields / registrationLines: Québec identical to before, RBQ only in Québec", () => {
  assert.deepEqual(regionLib.bizFields(regionLib.DEFAULT_REGION, "fr").map((f) => f.key), ["bn", "gst", "qst", "rbq", "interac"]);
  const c = { bn: "1170000000", gst: "123456789 RT0001", qst: "1234567890 TQ0001", licence: "X" };
  assert.deepEqual(regionLib.registrationLines(c, regionLib.DEFAULT_REGION, "fr"), ["NEQ : 1170000000", "N° TPS/TVH : 123456789 RT0001", "N° TVQ : 1234567890 TQ0001"]);
  assert.deepEqual(regionLib.registrationLines(c, regionLib.DEFAULT_REGION, "en"), ["BN : 1170000000", "GST/HST # : 123456789 RT0001", "QST # : 1234567890 TQ0001"]);
  for (const r of [{ country: "CA", sub: "ON" }, { country: "US", sub: "CA" }, { country: "FR", sub: "" }, { country: "BE", sub: "" }, { country: "CH", sub: "" }]) {
    const keys = regionLib.bizFields(r, "en").map((f) => f.key);
    assert.ok(!keys.includes("rbq") && keys.includes("licence"), JSON.stringify(r));
  }
  assert.deepEqual(regionLib.registrationLines({ regNo: "123 456 789 00012", vatNo: "FR12123456789" }, { country: "FR", sub: "" }, "fr"), ["SIRET : 123 456 789 00012", "N° TVA intracommunautaire : FR12123456789"]);
  assert.equal(regionLib.paymentLabel(regionLib.DEFAULT_REGION, "fr"), "Virement Interac :");
});

console.log("regions: exports");
const rdoc = (id, number, preset, items, opts = {}, custom = 0) => {
  const t = docsLib.computeTotals(items, 0, preset, custom, 0, "fr", opts);
  const d = { client: { name: "Client", address: "", city: "", email: "" }, jobSite: "", jobDate: "", due: "2026-10-31", notes: "", items, taxPreset: preset, customRate: custom, discountPct: 0, depositPct: 0, ...opts, ...t };
  return { id, type: "invoice", number, clientName: "Client", total: d.total, date: "2026-10-02", doc: d };
};
await test("Excel CSV: Québec default columns unchanged (TPS/TVQ/TVH/Autre)", () => {
  const csv = accounting.buildSheetCsv([fdoc("1", "F-2026-0001", "2026-10-02")], "fr");
  assert.equal(csv, accounting.buildSheetCsv([fdoc("1", "F-2026-0001", "2026-10-02")], "fr", { country: "CA", sub: "QC" }));
  assert.ok(csv.split("\r\n")[0].includes(";TPS;TVQ;TVH;Autre taxe (TVP/TVD);Total des taxes;Total;"));
});
await test("Excel CSV: US sales/local columns, FR base HT + TVA per rate", () => {
  const us = accounting.buildSheetCsv([rdoc("1", "INV-1", "us-sales", one(100), { localRate: 1 }, 8)], "en", { country: "US", sub: "NY" }).split("\r\n");
  assert.ok(us[0].includes(",Sales tax,Local tax,Other tax,Total tax,Total,"));
  assert.ok(us[1].includes(",100.00,8.00,1.00,0.00,9.00,109.00,"));
  const fr = accounting.buildSheetCsv([rdoc("1", "F-1", "fr-tva", [{ description: "a", quantity: 1, unitPrice: 100, vatRate: 20 }, { description: "b", quantity: 1, unitPrice: 200, vatRate: 5.5 }])], "fr", { country: "FR", sub: "" }).split("\r\n");
  assert.ok(fr[0].includes(";Montant HT;Base HT 20 %;TVA 20 %;Base HT 10 %;TVA 10 %;Base HT 5,5 %;TVA 5,5 %;Autre taxe;Total TVA;Total TTC;"));
  assert.ok(fr[1].includes(";300,00;100,00;20,00;0,00;0,00;200,00;11,00;0,00;31,00;331,00;"));
});
await test("QBO: tax codes per region; US dates M/D/YYYY; Québec codes unchanged", () => {
  assert.equal(accounting.qboTaxCode({ taxPreset: "gst-qst-qc", customRate: 0 }), "TPS/TVQ QC");
  assert.equal(accounting.qboTaxCode({ taxPreset: "hst-ns", customRate: 0 }), "TVH 14");
  assert.equal(accounting.qboTaxCode({ taxPreset: "hst-on", customRate: 0 }, "en"), "HST ON");
  assert.equal(accounting.qboTaxCode({ taxPreset: "fr-tva", customRate: 0 }, "fr", { vatRate: 5.5 }), "TVA 5,5 %");
  assert.equal(accounting.qboTaxCode({ taxPreset: "us-sales", customRate: 6 }, "en"), "TAX");
  assert.equal(accounting.qboTaxCode({ taxPreset: "us-sales", customRate: 0 }, "en"), "NON");
  const { csv } = accounting.buildQboCsv([rdoc("1", "INV-1", "us-sales", one(100), {}, 8)], { ...qboOpts, region: { country: "US", sub: "NY" }, codeLang: "en" });
  assert.ok(csv.split("\r\n")[1].startsWith("INV-1,Client,10/02/2026,10/31/2026,"));
});

console.log("regions: backup v5");
await test("backup: Québec still writes v4 (no region key); other regions v5 with region; old file replace -> Québec; merge keeps this browser's region", () => {
  const b = backup.buildBackup(store({ tq_region: JSON.stringify({ country: "FR", sub: "" }) }), oct);
  assert.equal(b.version, 5); assert.deepEqual(b.data.region, { country: "FR", sub: "" });
  const qcB = backup.buildBackup(store({}), oct);
  assert.equal(qcB.version, 4); assert.equal("region" in qcB.data, false);
  assert.equal(backup.buildBackup(store({ tq_region: JSON.stringify({ country: "CA", sub: "QC" }) }), oct).version, 4);
  const parsed = backup.parseBackup(JSON.stringify(b)).backup;
  assert.deepEqual(parsed.data.region, { country: "FR", sub: "" });
  const old = backup.parseBackup(JSON.stringify({ format: "tradequote-backup", version: 4, exportedAt: oct.toISOString(), data: { history: [], company: { name: "Vieux", rbq: "1234-5678-01" } } })).backup;
  assert.equal(old.data.region, undefined);
  const rep = backup.planImport(store({ tq_region: JSON.stringify({ country: "US", sub: "TX" }) }), old, "replace", oct);
  assert.deepEqual(rep.region, { country: "CA", sub: "QC" }); assert.equal(rep.set.tq_region, undefined); assert.ok(rep.remove.includes("tq_region"));
  assert.equal(rep.company.rbq, "1234-5678-01");
  const mOld = backup.planImport(store({}), old, "merge", oct);
  assert.equal(mOld.region, null); assert.equal(mOld.set.tq_region, undefined);
  assert.equal(backup.planImport(store({ tq_region: JSON.stringify({ country: "CA", sub: "QC" }) }), parsed, "merge", oct).region, null);
  assert.deepEqual(backup.planImport(store({}), parsed, "merge", oct).region, { country: "FR", sub: "" });
  assert.equal(backup.planImport(store({ tq_company: JSON.stringify({ name: "Toitures QC" }) }), parsed, "merge", oct).region, null);
  // Québec: the key is removed rather than written (storage identical to before)
  const toQc = backup.planImport(store({ tq_region: JSON.stringify({ country: "US", sub: "TX" }) }), old, "replace", oct);
  assert.ok(toQc.remove.includes("tq_region")); assert.equal(toQc.set.tq_region, undefined);
  assert.equal(backup.planImport(store({}), old, "replace", oct).remove.includes("tq_region"), false);
  // region-specific company fields only kept when filled
  assert.deepEqual(Object.keys(backup.sanitizeCompany({ name: "A", rbq: "", pst: "", licence: "L-1" })), ["name", "rbq", "licence"]);
  const zh = backup.parseBackup(JSON.stringify({ ...b, data: { ...b.data, lang: "zh" } })).backup;
  assert.equal(zh.data.lang, "zh");
});

const offline = await load("lib/offline.ts");
const i18nMod = await load("lib/i18n.ts");
console.log("offline");
const nowMs = Date.UTC(2026, 10, 9, 12);
const day = 86400000;
await test("service worker version is shared with public/sw.js and names the cache", () => {
  const sw = fs.readFileSync(path.join(root, "public/sw.js"), "utf8");
  const found = sw.match(/const SW_VERSION = "([^"]+)"/);
  assert.ok(found, "SW_VERSION in public/sw.js");
  assert.equal(found[1], offline.SW_VERSION);
  assert.match(offline.SW_VERSION, /^tq-offline-\d+$/);
  assert.equal(offline.CACHE_NAME, "tradequote-" + offline.SW_VERSION);
  assert.equal(offline.serviceWorkerUrl(), `/sw.js?v=${encodeURIComponent(offline.SW_VERSION)}`);
  assert.ok(sw.includes("skipWaiting"));
  assert.ok(sw.includes('startsWith("/api/")'));
  assert.ok(sw.includes('pathname === "/sw.js"'));
  for (const pathName of offline.SHELL_URLS) assert.ok(sw.includes(`"${pathName}"`), pathName);
  assert.equal(/sk_live|sk_test|whsec_|STRIPE_SECRET|STRIPE_WEBHOOK/.test(sw), false);
  assert.equal(/sk_live|sk_test|whsec_/.test(fs.readFileSync(path.join(root, "lib/offline.ts"), "utf8")), false);
});
await test("installable manifest and icons", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "public/manifest.webmanifest"), "utf8"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/");
  assert.ok(manifest.icons.some((icon) => icon.sizes === "192x192"));
  assert.ok(manifest.icons.some((icon) => icon.sizes === "512x512" && icon.purpose === "maskable"));
  for (const icon of manifest.icons) {
    const buf = fs.readFileSync(path.join(root, "public", icon.src.replace(/^\//, "")));
    assert.equal(buf.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  }
});
await test("offline gate: only a confirmed Pro plan works without a network", () => {
  assert.equal(offline.offlineGate(false, false), "locked");
  assert.equal(offline.offlineGate(true, false), "open");
  assert.equal(offline.offlineGate(false, true), "open");
  assert.equal(offline.offlineGate(true, true), "open");
  assert.equal(offline.shouldRegisterServiceWorker(false), false);
  assert.equal(offline.shouldRegisterServiceWorker(true), true);
  assert.equal(offline.shouldPurgeServiceWorker(false), true);
  assert.equal(offline.shouldPurgeServiceWorker(true), false);
});
await test("unpaid users cannot turn a failed or stale Stripe check into offline Pro", () => {
  const unpaid = { serverPro: null, lastConfirmedAt: null, legacyFlag: null, now: nowMs };
  assert.equal(offline.proForOffline(unpaid), false);
  assert.equal(offline.offlineGate(false, offline.proForOffline(unpaid)), "locked");
  // Server "no" wins over a fresh confirmation. A stored plan label is not an input.
  assert.equal(offline.proForOffline({ serverPro: false, lastConfirmedAt: nowMs, legacyFlag: null, now: nowMs }), false);
  assert.equal(offline.proForOffline({ serverPro: false, lastConfirmedAt: nowMs, legacyFlag: "pro", now: nowMs }), false);
  assert.equal(offline.proForOffline({ serverPro: null, lastConfirmedAt: nowMs - 8 * day, legacyFlag: null, now: nowMs }), false);
  // Grace and a live subscription do unlock offline.
  assert.equal(offline.proForOffline({ serverPro: null, lastConfirmedAt: nowMs - day, legacyFlag: null, now: nowMs }), true);
  assert.equal(offline.proForOffline({ serverPro: true, lastConfirmedAt: null, legacyFlag: null, now: nowMs }), true);
  assert.equal(offline.proForOffline({ serverPro: null, lastConfirmedAt: null, legacyFlag: "1", now: Date.UTC(2026, 11, 1) }), true);
  assert.equal(offline.proForOffline({ serverPro: null, lastConfirmedAt: null, legacyFlag: "1", now: Date.UTC(2027, 0, 1, 6) }), false);
});
await test("service worker never caches the API, the worker, or another origin", () => {
  const origin = "https://tradequote.faitle.net";
  assert.equal(offline.isCacheableRequest({ url: origin + "/api/subscription-status", origin }), false);
  assert.equal(offline.isCacheableRequest({ url: origin + "/api/webhook", origin }), false);
  assert.equal(offline.isCacheableRequest({ url: origin + "/api/create-checkout-session", method: "POST", origin }), false);
  assert.equal(offline.isCacheableRequest({ url: origin + "/api/verify-session", method: "POST", origin }), false);
  assert.equal(offline.isCacheableRequest({ url: origin + "/sw.js?v=tq-offline-1", origin }), false);
  assert.equal(offline.isCacheableRequest({ url: "https://js.stripe.com/v3/", origin }), false);
  assert.equal(offline.isCacheableRequest({ url: origin + "/", origin }), true);
  assert.equal(offline.isCacheableRequest({ url: origin + "/_next/static/chunks/app.js", origin }), true);
  assert.equal(offline.isCacheableRequest({ url: origin + "/fonts/tq-zh.ttf", origin }), true);
  const shell = offline.shellUrlsFromDocument(
    [origin + "/_next/static/chunks/main.js", "https://js.stripe.com/v3", origin + "/api/webhook"],
    origin,
  );
  assert.ok(shell.includes(origin + "/"));
  assert.ok(shell.includes(origin + "/_next/static/chunks/main.js"));
  assert.equal(shell.some((url) => url.includes("/api/")), false);
  assert.equal(shell.some((url) => url.includes("stripe.com")), false);
});
await test("reconnect confirms the local snapshot and does not accept a remote document payload", () => {
  let state = { phase: "idle", offlineEdits: false };
  state = offline.onNetworkChange(state, false);
  assert.deepEqual(state, { phase: "offline", offlineEdits: false });
  assert.equal(offline.noteLocalWrite(state, true), state);
  state = offline.noteLocalWrite(state, false);
  assert.equal(offline.noteLocalWrite(state, false), state);
  assert.deepEqual(state, { phase: "offline", offlineEdits: true });
  state = offline.onNetworkChange(state, true);
  assert.deepEqual(state, { phase: "pending", offlineEdits: true });
  const broken = offline.flushLocalSync(state, false);
  assert.deepEqual(broken, { phase: "error", offlineEdits: true });
  assert.equal(offline.flushLocalSync(broken, true), broken);
  state = offline.retryFlush(broken);
  assert.equal(state.phase, "pending");
  // flushLocalSync only takes the local readability flag — there is no remote list to merge in.
  state = offline.flushLocalSync(state, true);
  assert.deepEqual(state, { phase: "synced", offlineEdits: true });
  assert.deepEqual(offline.ackSync(state), { phase: "idle", offlineEdits: false });
  assert.equal(offline.localSnapshotOk({ history: null, clients: null }), true);
  assert.equal(offline.localSnapshotOk({ history: "[]", clients: "[]" }), true);
  assert.equal(offline.localSnapshotOk({ history: "{", clients: "[]" }), false);
  assert.equal(offline.localSnapshotOk({ history: "[]", clients: "{}" }), false);
  assert.equal(offline.localSnapshotOk({ history: '{"docs":[]}', clients: "[]" }), false);
  assert.equal(offline.countLineItems([{ doc: { items: [{}, {}, {}] } }, { doc: null }, {}]), 3);
});
await test("offline mode is listed on the paid plan in every language", () => {
  assert.ok(i18nMod.i18n.en.featurePro.some((line) => /offline/i.test(line)));
  assert.ok(i18nMod.i18n.fr.featurePro.some((line) => line.includes("hors ligne")));
  assert.ok(i18nMod.i18n.en.offlineLockedTitle.includes("Pro"));
  assert.ok(i18nMod.i18n.fr.offlineLockedBody.includes("Pro"));
  assert.ok(i18nMod.i18n.zh.offlineStatus);
  const zh = fs.readFileSync(path.join(root, "lib/i18n-zh.ts"), "utf8");
  const ar = fs.readFileSync(path.join(root, "lib/i18n-ar.ts"), "utf8");
  const pricing = fs.readFileSync(path.join(root, "components/PricingPage.tsx"), "utf8");
  assert.ok(zh.includes("离线模式：无网络也可使用报价单、客户和项目"));
  assert.ok(ar.includes("وضع بدون اتصال: عروض الأسعار والعملاء والبنود بدون شبكة"));
  for (const phrase of ["Mode hors ligne", "Offline mode", "离线模式", "وضع بدون اتصال"]) {
    assert.ok(pricing.includes(phrase), phrase);
  }
  assert.equal(pricing.match(/export const PRICE_MONTHLY = (\d+)/)[1], "19");
  assert.equal(pricing.match(/export const PRICE_YEARLY = (\d+)/)[1], "190");
});

console.log("pdf / sample quotes");
await load("lib/rbq.ts");
await load("lib/logo.ts");
const pdfLib = await load("lib/pdf.ts");
const samples = await load("lib/samples.ts");
const pdfText = (doc) => Buffer.from(doc.output("arraybuffer")).toString("latin1");
const labels = { description: "Description", qty: "Qté", rate: "Prix unitaire", subtotal: "Sous-total", total: "Total", depositAmt: "Montant acompte", balance: "Solde dû", discount: "Remise" };
await test("roofing sample: TPS 5 % and TVQ 9,975 % on a real total, PDF names the document", () => {
  const s = samples.sampleById("roofing");
  const items = s.items.map((it) => ({ description: it.description.fr, quantity: it.quantity, unitPrice: it.unitPrice }));
  const totals = docsLib.computeTotals(items, 0, "gst-qst-qc", 0, s.depositPct, "fr");
  assert.equal(totals.subtotal, 8819);
  assert.deepEqual(totals.taxLines.map((l) => [l.label, l.amount]), [["TPS", 440.95], ["TVQ", 879.7]]);
  assert.equal(totals.total, 10139.65);
  const doc = pdfLib.buildTradeQuotePDF({
    docType: "quote", lang: "fr", plan: "pro",
    meta: { number: "S-2026-0007", date: "2026-12-18", due: "2027-01-17", notes: s.notes.fr },
    company: s.company, client: s.client, jobSite: s.jobSite.fr, items,
    subtotal: totals.subtotal, discountPct: 0, discountAmount: totals.discountAmount,
    taxLines: totals.taxLines, total: totals.total, depositPct: s.depositPct,
    depositAmt: totals.depositAmt, balance: totals.balance, labels,
    region: { country: "CA", sub: "QC" }, taxPreset: "gst-qst-qc",
  });
  const raw = pdfText(doc);
  for (const word of ["SOUMISSION", "Licence RBQ", "Acceptation", "NEQ", "TPS", "TVQ", "S-2026-0007"]) assert.ok(raw.includes(word), word);
  assert.equal(raw.includes("NaN"), false);
  assert.equal(raw.includes("$null"), false);
  assert.equal(/\bundefined\b/.test(raw), false);
  assert.equal(doc.getNumberOfPages() >= 1, true);
});
await test("a long invoice paginates and does not print NaN", () => {
  const items = Array.from({ length: 36 }, (_, i) => ({ description: `Travaux ${i + 1} — description assez longue pour occuper la largeur de la colonne`, quantity: i === 3 ? NaN : 2, unitPrice: 48.5 }));
  const totals = docsLib.computeTotals(items, 0, "gst-qst-qc", 0, 0, "fr");
  assert.ok(Number.isFinite(totals.total));
  const doc = pdfLib.buildTradeQuotePDF({
    docType: "invoice", lang: "fr", plan: "free",
    meta: { number: "F-2026-0003", date: "2026-12-18", due: "2027-01-02", notes: "Paiement à la réception de la facture, par virement Interac. ".repeat(12) },
    company: { name: "Électricité Rive-Nord inc.", address: "16 avenue du Parc", city: "Blainville (Québec)  J7C 3K8", email: "a@example.com", phone: "450 555-0100", bn: "1145678901", gst: "123456789 RT0001", qst: "1234567890 TQ0001", rbq: "5678-1234-01", interac: "paiements@example.com" },
    client: { name: "Sophie Lavoie", address: "16, avenue du Parc", city: "Blainville", email: "c@example.com", phone: "450 555-0160" },
    jobSite: "16, avenue du Parc, Blainville", items,
    subtotal: totals.subtotal, discountPct: 0, discountAmount: 0, taxLines: totals.taxLines,
    total: totals.total, depositPct: 0, depositAmt: 0, balance: totals.total, labels,
    region: { country: "CA", sub: "QC" }, taxPreset: "gst-qst-qc",
  });
  assert.ok(doc.getNumberOfPages() >= 2, `pages=${doc.getNumberOfPages()}`);
  const raw = pdfText(doc);
  assert.equal(raw.includes("NaN"), false);
  assert.ok(raw.includes("FACTURE"));
  assert.ok(raw.includes("TRADEQUOTE GRATUIT"));
});

try { fs.unlinkSync(path.join(tmp, "node_modules")); } catch {}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(process.exitCode ? "FAILED" : `\n${passed} tests passed`);
