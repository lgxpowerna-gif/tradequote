import { jsPDF } from "jspdf";
import autoTableMod from "jspdf-autotable";

/** Webpack hands over the function; Node's CJS interop hands over `{ default: fn }`. */
const autoTable: (doc: jsPDF, options: Record<string, unknown>) => void =
  typeof autoTableMod === "function"
    ? autoTableMod
    : (autoTableMod as { default: (doc: jsPDF, options: Record<string, unknown>) => void }).default;
import { formatRate, lineVatRate, presetOf, type TaxLine } from "./tax";
import { DEFAULT_REGION, formatDate, formatMoney as regionMoney, isQuebec, paymentLabel, registrationLines, type Region } from "./region";
import { rbqLine } from "./rbq";
import { fitLogo, logoFormat, type Logo } from "./logo";
import { printableItems } from "./docs";

export type PdfLang = "en" | "fr" | "zh" | "ar";

export type PdfArgs = {
  docType: "quote" | "invoice";
  lang: PdfLang;
  plan: "free" | "pro";
  meta: { number: string; date: string; notes: string; due?: string };
  /** Optional business logo (printed in the header). */
  logo?: Logo | null;
  company: { name: string; address: string; city: string; email: string; phone: string; bn: string; gst: string; qst?: string; rbq?: string; interac: string; pst?: string; licence?: string; regNo?: string; vatNo?: string };
  /** Business region (absent = Québec): currency, date format, registration lines, VAT column. */
  region?: Region;
  /** Tax preset id: VAT column per line and franchise mention. */
  taxPreset?: string;
  /** VAT presets: document rate for lines without their own rate. */
  docVat?: number;
  client: { name: string; address: string; city: string; email: string; phone?: string };
  jobSite: string;
  /** Optional job dates (YYYY-MM-DD), printed under the job site. */
  jobDate?: string;
  jobEndDate?: string;
  items: { description: string; quantity: number; unitPrice: number; vatRate?: number }[];
  subtotal: number;
  discountPct: number;
  discountAmount: number;
  taxLines: TaxLine[];
  total: number;
  depositPct: number;
  depositAmt: number;
  balance: number;
  labels: { description: string; qty: string; rate: string; subtotal: string; total: string; depositAmt: string; balance: string; discount: string };
};

/** PDF words per language (fr/en: the exact wording used before zh/ar were added). */
const W = {
  fr: { quote: "SOUMISSION", invoice: "FACTURE", from: "DE", billTo: "CLIENT", yourBiz: "Votre entreprise", site: "Chantier", job: "Travaux", to: " au ", valid: "Valide jusqu'au", due: "Échéance", terms: "Conditions", wm: "TRADEQUOTE GRATUIT", genPro: "Généré avec TradeQuote Pro", genFree: "Généré avec TradeQuote Gratuit – tradequote.faitle.net", vat: "TVA", net: "Montant HT", subHT: "Sous-total HT", ttc: "Total TTC", sep: " : ", amount: "Montant", num: "N°", accept: "Acceptation", acceptBody: "Le client accepte la présente soumission, les travaux décrits et les conditions ci-dessus.", sign: "Signature", signDate: "Date", signName: "Nom en lettres moulées" },
  en: { quote: "QUOTE", invoice: "INVOICE", from: "FROM", billTo: "BILL TO", yourBiz: "Your Business", site: "Site", job: "Job date", to: " to ", valid: "Valid until", due: "Due date", terms: "Terms", wm: "TRADEQUOTE FREE", genPro: "Generated with TradeQuote Pro", genFree: "Generated with TradeQuote Free", vat: "VAT", net: "Amount excl. VAT", subHT: "Subtotal excl. VAT", ttc: "Total incl. VAT", sep: " : ", amount: "Amount", num: "No.", accept: "Acceptance", acceptBody: "The client accepts this quote, the work described and the terms above.", sign: "Signature", signDate: "Date", signName: "Name in block letters" },
  zh: { quote: "报价单", invoice: "发票", from: "开票方", billTo: "客户", yourBiz: "您的企业", site: "工地", job: "施工日期", to: " 至 ", valid: "有效期至", due: "付款截止日", terms: "条款", wm: "TRADEQUOTE 免费版", genPro: "由 TradeQuote Pro 生成", genFree: "由 TradeQuote 免费版生成 – tradequote.faitle.net", vat: "增值税", net: "不含税金额", subHT: "不含税小计", ttc: "含税总计", sep: "：", amount: "金额", num: "编号", accept: "客户确认", acceptBody: "客户接受本报价单、所述工程及上述条款。", sign: "签名", signDate: "日期", signName: "姓名（正楷）" },
  ar: { quote: "عرض سعر", invoice: "فاتورة", from: "من", billTo: "العميل", yourBiz: "شركتك", site: "موقع العمل", job: "تاريخ العمل", to: " إلى ", valid: "صالح حتى", due: "تاريخ الاستحقاق", terms: "الشروط", wm: "TRADEQUOTE FREE", genPro: "أُنشئ باستخدام TradeQuote Pro", genFree: "أُنشئ باستخدام TradeQuote المجاني – tradequote.faitle.net", vat: "ض.ق.م", net: "المبلغ دون الضريبة", subHT: "المجموع الفرعي دون الضريبة", ttc: "الإجمالي شامل الضريبة", sep: ": ", amount: "المبلغ", num: "رقم", accept: "قبول", acceptBody: "يقبل العميل عرض السعر هذا والأعمال الموصوفة والشروط أعلاه.", sign: "التوقيع", signDate: "التاريخ", signName: "الاسم" },
} as const;

export function pdfFileName(a: Pick<PdfArgs, "lang" | "docType" | "meta">): string {
  const fr = a.lang === "fr";
  const safe = a.meta.number.replace(/[\\/:*?"<>|]+/g, "-");
  return `${fr ? (a.docType === "quote" ? "soumission" : "facture") : a.docType}-${safe}.pdf`;
}

/* ───── Embedded fonts for Chinese and Arabic (jsPDF core fonts only cover Latin). ─────
 * public/fonts/tq-zh.ttf: Noto Sans SC subset (GB2312 characters + Latin), public/fonts/tq-ar.ttf: Noto Sans Arabic
 * + Noto Sans Latin (SIL Open Font License, public/fonts/OFL.txt). Built by scripts/build-fonts.py. jsPDF embeds
 * only the glyphs used in each PDF (font subset). Loaded on demand, only for zh / ar documents. */
const FONT_NAME: Record<PdfLang, string> = { fr: "helvetica", en: "helvetica", zh: "TQZH", ar: "TQAR" };
const fontCache: Partial<Record<PdfLang, Promise<string>>> = {};
const fontData: Partial<Record<PdfLang, string>> = {};
export const needsFont = (l: PdfLang) => l === "zh" || l === "ar";

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  return btoa(bin);
}
/** Loads (once) the font needed by a zh / ar PDF. Resolves immediately for fr / en. */
export function ensurePdfFont(l: PdfLang): Promise<void> {
  if (!needsFont(l) || fontData[l]) return Promise.resolve();
  if (!fontCache[l]) {
    fontCache[l] = fetch(`/fonts/tq-${l}.ttf`).then((r) => { if (!r.ok) throw new Error("font"); return r.arrayBuffer(); }).then(toBase64);
    fontCache[l]!.then((b) => { fontData[l] = b; }, () => { delete fontCache[l]; });
  }
  return fontCache[l]!.then(() => undefined);
}
/** For tests / Node: provide the font bytes directly (base64). */
export function setPdfFont(l: PdfLang, base64: string) { fontData[l] = base64; }

/** Downloads the PDF (unchanged behaviour for fr / en). */
export async function generateTradeQuotePDF(a: PdfArgs) {
  await ensurePdfFont(a.lang);
  buildTradeQuotePDF(a).save(pdfFileName(a));
}

/** Builds the PDF as a File (for the Web Share API). */
export async function tradeQuotePdfFile(a: PdfArgs): Promise<File> {
  await ensurePdfFont(a.lang);
  const blob = buildTradeQuotePDF(a).output("blob");
  return new File([blob], pdfFileName(a), { type: "application/pdf" });
}

const AR = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
/** jsPDF bidi options for a right-to-left paragraph (logical input, visual output, mirrored brackets). */
/** A left-to-right run inside an Arabic line: Latin letters, digits, amounts, dates, ids, e-mails. */
const LTR_RUN = /[($€#A-Za-z0-9][^\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]*[A-Za-z0-9)$€%]|[A-Za-z0-9]/g;
const RTL_OPTS = { isInputVisual: false, isOutputVisual: true, isInputRtl: true, isOutputRtl: false, isSymmetricSwapping: true };

export function buildTradeQuotePDF(a: PdfArgs): jsPDF {
  const doc = new jsPDF();
  const w = doc.internal.pageSize.getWidth();
  const lang = a.lang;
  const fr = lang === "fr";
  const rtl = lang === "ar";
  const S = W[lang];
  const F = FONT_NAME[lang];
  if (needsFont(lang)) {
    const data = fontData[lang];
    if (!data) throw new Error("PDF font not loaded");
    doc.addFileToVFS(`${F}.ttf`, data);
    doc.addFont(`${F}.ttf`, F, "normal");
    doc.addFont(`${F}.ttf`, F, "bold");
  }
  if (rtl) {
    // Arabic: shaping is done by jsPDF; strings containing Arabic are laid out right-to-left. Multi-line text is
    // drawn line by line so Latin-only lines (names, emails, numbers) keep their left-to-right order.
    const orig = doc.text.bind(doc) as (t: string | string[], x: number, y: number, o?: Record<string, unknown>) => jsPDF;
    // A line mixing Arabic with Latin / digits ("صالح حتى: 2026-11-02", "RBQ …", amounts, tax ids) is split into
    // runs: Arabic runs are shaped right-to-left, Latin / number runs are drawn as-is (so dates, amounts and ids keep
    // their order), and the runs are placed right to left in logical order.
    const line = (s: string, x: number, y: number, o?: Record<string, unknown>) => {
      if (!AR.test(s)) return orig(s, x, y, o);
      const parts: [string, boolean][] = [];
      let last = 0;
      for (const m of Array.from(s.matchAll(LTR_RUN))) {
        if ((m.index ?? 0) > last) parts.push([s.slice(last, m.index), true]);
        parts.push([m[0], false]);
        last = (m.index ?? 0) + m[0].length;
      }
      if (last < s.length) parts.push([s.slice(last), true]);
      if (parts.length < 2) return orig(s, x, y, { ...o, ...RTL_OPTS });
      const widths = parts.map(([t]) => doc.getTextWidth(t));
      const total = widths.reduce((a, b) => a + b, 0);
      const al = (o?.align as string) || "left";
      let right = al === "right" ? x : al === "center" ? x + total / 2 : x + total;
      parts.forEach(([t, ar], i) => { orig(t, right, y, { ...o, align: "right", ...(ar ? RTL_OPTS : {}) }); right -= widths[i]; });
      return doc;
    };
    const patched = (t: string | string[], x: number, y: number, o?: Record<string, unknown>) => {
      const lines = Array.isArray(t) ? t : [t];
      const lh = doc.getLineHeight() / doc.internal.scaleFactor;
      lines.forEach((ln, i) => line(ln ?? "", x, y + i * lh, o));
      return doc;
    };
    (doc as unknown as { text: typeof patched }).text = patched;
  }
  /** Text helper: unchanged for fr / en / zh; mirrored (x and alignment) for Arabic. */
  const T = (s: string | string[], x: number, y: number, o?: { align?: "left" | "right" | "center"; angle?: number }) => {
    if (!rtl) return o ? doc.text(s, x, y, o) : doc.text(s, x, y);
    const al = o?.align === "right" ? "left" : o?.align === "center" ? "center" : "right";
    return doc.text(s, o?.align === "center" ? x : w - x, y, { ...o, align: al });
  };
  const setFont = (style: "normal" | "bold") => doc.setFont(F, style);
  const region = a.region || DEFAULT_REGION;
  const preset = presetOf(a.taxPreset || "");
  const vat = !!preset?.vat;
  // jsPDF core fonts are WinAnsi: replace the narrow no-break spaces used by fr number formatting.
  const formatMoney = (n: number) => regionMoney(n, region, lang).replace(/[\u202f\u00a0]/g, " ");
  const fd = (d: string) => formatDate(d, region);
  // RBQ licence: Québec only (elsewhere the optional licence is printed with the registration lines).
  const rbq = isQuebec(region) ? rbqLine(a.company.rbq || "", lang) : "";
  const subtotalLabel = vat ? S.subHT : a.labels.subtotal;
  const totalLabel = vat ? S.ttc : a.labels.total;

  const title = a.docType === "quote" ? S.quote : S.invoice;
  const ink: [number, number, number] = [23, 33, 28];
  const spruce: [number, number, number] = [15, 76, 58];
  const copper: [number, number, number] = [166, 90, 42];
  const mute: [number, number, number] = [90, 99, 94];
  const rule: [number, number, number] = [220, 214, 204];
  const paper: [number, number, number] = [247, 244, 239];
  const pageH = doc.internal.pageSize.getHeight();
  const bottom = 16;
  const contentW = w - 28;

  /** Light free-plan watermark, drawn before page content so amounts stay readable. */
  const paintMark = () => {
    if (a.plan !== "free") return;
    doc.setFontSize(34);
    doc.setTextColor(214, 214, 214);
    setFont("bold");
    doc.text(S.wm, w / 2, 168, { align: "center", angle: 32 });
  };
  const runningHeader = () => {
    doc.setFillColor(...spruce);
    doc.rect(0, 0, w, 2.4, "F");
    doc.setFontSize(8);
    doc.setTextColor(...ink);
    setFont("bold");
    const who = doc.splitTextToSize(a.company.name || S.yourBiz, 110)[0] as string;
    T(who, 14, 9);
    setFont("normal");
    doc.setTextColor(...mute);
    T(`${title}  ${a.meta.number}`, w - 14, 9, { align: "right" });
  };
  /** Starts a new page when the next block would collide with the footer. */
  const room = (y: number, h: number) => {
    if (y + h <= pageH - bottom) return y;
    doc.addPage();
    paintMark();
    runningHeader();
    return 16;
  };

  paintMark();
  doc.setFillColor(...spruce);
  doc.rect(0, 0, w, 3.2, "F");
  doc.setFillColor(...copper);
  doc.rect(0, 3.2, w, 0.7, "F");

  let textX = 14;
  if (a.logo) {
    try {
      const box = fitLogo(a.logo, 32, 16);
      doc.addImage(a.logo.dataUrl, logoFormat(a.logo), rtl ? w - 14 - box.w : 14, 8, box.w, box.h, undefined, "FAST");
      textX = 14 + box.w + 5;
    } catch { /* unreadable image: PDF without logo */ }
  }

  const nameMax = 96;
  doc.setTextColor(...ink);
  setFont("bold");
  doc.setFontSize(13);
  const nameLines = doc.splitTextToSize(a.company.name || S.yourBiz, nameMax) as string[];
  nameLines.slice(0, 2).forEach((ln, i) => T(ln, textX, 14 + i * 5.2));
  let ly = 14 + Math.min(nameLines.length, 2) * 5.2 + 1.2;
  setFont("normal");
  doc.setFontSize(8);
  doc.setTextColor(...mute);
  const sep = S.sep;
  const idLines = [
    a.company.address,
    a.company.city,
    [a.company.phone, a.company.email].filter(Boolean).join("  ·  "),
  ].filter(Boolean) as string[];
  idLines.forEach((ln) => {
    const parts = doc.splitTextToSize(ln, nameMax) as string[];
    parts.slice(0, 2).forEach((p) => { T(p, textX, ly); ly += 3.6; });
  });
  if (rbq) {
    setFont("bold");
    doc.setTextColor(...ink);
    T(rbq, textX, ly);
    ly += 4;
    setFont("normal");
  }
  doc.setTextColor(...mute);
  registrationLines(a.company, region, lang).forEach((ln) => {
    T(ln, textX, ly);
    ly += 3.6;
  });

  doc.setTextColor(...spruce);
  setFont("bold");
  doc.setFontSize(15);
  T(title, w - 14, 14, { align: "right" });
  doc.setFontSize(9);
  doc.setTextColor(...ink);
  setFont("normal");
  let ry = 20;
  const metaRight = [
    a.meta.number ? `${S.num} ${a.meta.number}` : "",
    fd(a.meta.date),
    a.meta.due ? `${a.docType === "quote" ? S.valid : S.due}${sep}${fd(a.meta.due)}` : "",
  ].filter(Boolean) as string[];
  metaRight.forEach((ln) => { T(ln, w - 14, ry, { align: "right" }); ry += 4.2; });

  let y = Math.max(ly, ry) + 4;
  doc.setDrawColor(...rule);
  doc.setLineWidth(0.3);
  doc.line(14, y, w - 14, y);
  y += 6;

  const clientLines = [a.client.name || "—", a.client.address, a.client.city, a.client.email, a.client.phone || ""].filter(Boolean) as string[];
  const jobLines = [
    a.jobSite || "",
    a.jobDate ? `${S.job}${sep}${fd(a.jobDate)}${a.jobEndDate && a.jobEndDate > a.jobDate ? S.to + fd(a.jobEndDate) : ""}` : "",
  ].filter(Boolean) as string[];
  const blockRows = Math.max(clientLines.length, jobLines.length, 1);
  const blockH = 7 + blockRows * 3.8;
  doc.setFillColor(...paper);
  doc.roundedRect(14, y - 1, contentW, blockH, 1.2, 1.2, "F");
  doc.setFontSize(7);
  setFont("bold");
  doc.setTextColor(...spruce);
  T(S.billTo, 18, y + 3);
  T(lang === "zh" || lang === "ar" ? S.site : S.site.toUpperCase(), w / 2 + 4, y + 3);
  setFont("normal");
  doc.setFontSize(8);
  doc.setTextColor(...ink);
  clientLines.forEach((ln, i) => {
    setFont(i === 0 ? "bold" : "normal");
    T(ln, 18, y + 8 + i * 3.8);
  });
  setFont("normal");
  doc.setTextColor(...ink);
  jobLines.forEach((ln, i) => T(doc.splitTextToSize(ln, 80)[0] as string, w / 2 + 4, y + 8 + i * 3.8));

  const startY = y + blockH + 4;
  type Cell = { cellWidth: number; halign?: "left" | "center" | "right" };
  const head = vat
    ? [a.labels.description, a.labels.qty, S.vat, a.labels.rate, S.net]
    : [a.labels.description, a.labels.qty, a.labels.rate, S.amount];
  const qtyOf = (n: number) => (typeof n === "number" && Number.isFinite(n) ? n : 0);
  const body = printableItems(a.items).map((i) => {
    const qty = qtyOf(i.quantity);
    const price = qtyOf(i.unitPrice);
    return vat
      ? [i.description || "—", String(qty), formatRate(lineVatRate(a.taxPreset || "", i.vatRate, a.docVat), lang), formatMoney(price), formatMoney(qty * price)]
      : [i.description || "—", String(qty), formatMoney(price), formatMoney(qty * price)];
  });
  const cols: Cell[] = vat
    ? [{ cellWidth: 78 }, { cellWidth: 16, halign: "center" }, { cellWidth: 20, halign: "center" }, { cellWidth: 34, halign: "right" }, { cellWidth: 34, halign: "right" }]
    : [{ cellWidth: 96 }, { cellWidth: 18, halign: "center" }, { cellWidth: 34, halign: "right" }, { cellWidth: 34, halign: "right" }];
  const flip = (c: Cell): Cell => ({ ...c, halign: c.halign === "center" ? "center" : c.halign === "right" ? "left" : "right" });
  const order = rtl ? cols.map((_, k) => cols.length - 1 - k) : cols.map((_, k) => k);
  const columnStyles: Record<number, Cell> = {};
  order.forEach((src, k) => { columnStyles[k] = rtl ? flip(cols[src]) : cols[src]; });
  const fontStyles = needsFont(lang) ? { font: F } : {};
  autoTable(doc, {
    startY,
    head: [order.map((k) => head[k])],
    body: body.length ? body.map((r) => order.map((k) => r[k])) : [order.map(() => "—")],
    theme: "plain",
    headStyles: { fillColor: spruce, textColor: 255, fontStyle: "bold", fontSize: 8, cellPadding: 1.8, ...fontStyles, ...(rtl ? { halign: "right" } : {}) },
    bodyStyles: { fontSize: 8.5, textColor: ink, cellPadding: 1.6, ...fontStyles },
    alternateRowStyles: { fillColor: paper },
    columnStyles,
    margin: { left: 14, right: 14, top: 16, bottom },
    willDrawPage: (data: { pageNumber: number }) => { if (data.pageNumber > 1) { paintMark(); runningHeader(); } },
  });

  let fy = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  if (needsFont(lang)) setFont("normal");

  const totalRows: [string, string, boolean][] = [[subtotalLabel, formatMoney(a.subtotal), false]];
  if (a.discountPct > 0) totalRows.push([`${a.labels.discount} (${a.discountPct} %)`, `−${formatMoney(a.discountAmount)}`, false]);
  for (const line of a.taxLines) totalRows.push([`${line.label} (${formatRate(line.rate, lang)})`, formatMoney(line.amount), false]);
  totalRows.push([totalLabel, formatMoney(a.total), true]);
  if (a.depositPct > 0) {
    totalRows.push([`${a.labels.depositAmt} (${a.depositPct} %)`, formatMoney(a.depositAmt), false]);
    totalRows.push([a.labels.balance, formatMoney(a.balance), true]);
  }
  const boxW = 88;
  const boxX = w - 14 - boxW;
  let boxH = 6 + totalRows.length * 5.2;
  if (preset?.mention) boxH += 10;
  fy = room(fy, boxH + 2);
  doc.setFillColor(...paper);
  doc.roundedRect(boxX, fy - 3, boxW, boxH, 1.2, 1.2, "F");
  let ty = fy + 1;
  totalRows.forEach(([lab, amt, strong]) => {
    setFont(strong ? "bold" : "normal");
    doc.setFontSize(strong ? 11 : 9);
    doc.setTextColor(...(strong ? spruce : mute));
    T(lab, boxX + 3, ty);
    doc.setTextColor(...(strong ? spruce : ink));
    T(amt, w - 17, ty, { align: "right" });
    ty += strong ? 6 : 5;
  });
  fy = ty;
  if (preset?.mention) {
    setFont("bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...ink);
    const m = doc.splitTextToSize(presetMention(preset.mention, lang), boxW - 6) as string[];
    T(m, w - 17, fy, { align: "right" });
    fy += m.length * 3.4;
  }

  fy += 4;
  if (a.company.interac) {
    const pl = paymentLabel(region, lang);
    const pay = doc.splitTextToSize(`${pl} ${a.company.interac}`, contentW) as string[];
    fy = room(fy, pay.length * 4 + 2);
    setFont("bold");
    doc.setFontSize(8);
    doc.setTextColor(...ink);
    pay.forEach((ln, i) => { if (i) setFont("normal"); T(ln, 14, fy); fy += 3.8; });
  }

  if (a.meta.notes.trim()) {
    fy += 2;
    fy = room(fy, 8);
    setFont("bold");
    doc.setFontSize(8);
    doc.setTextColor(...spruce);
    T(S.terms, 14, fy);
    fy += 4;
    setFont("normal");
    doc.setTextColor(...mute);
    const noteLines = doc.splitTextToSize(a.meta.notes.trim(), contentW) as string[];
    for (const ln of noteLines) {
      fy = room(fy, 4);
      T(ln, 14, fy);
      fy += 3.6;
    }
  }

  if (a.docType === "quote") {
    const sigH = 30;
    fy = room(fy + 3, sigH);
    doc.setDrawColor(...rule);
    doc.setLineWidth(0.3);
    doc.roundedRect(14, fy, contentW, sigH, 1.2, 1.2, "S");
    setFont("bold");
    doc.setFontSize(8);
    doc.setTextColor(...spruce);
    T(S.accept, 18, fy + 4.5);
    setFont("normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...mute);
    const bodyLines = doc.splitTextToSize(S.acceptBody, contentW - 10) as string[];
    bodyLines.slice(0, 2).forEach((ln, i) => T(ln, 18, fy + 8.4 + i * 3.2));
    doc.setTextColor(...ink);
    doc.setFontSize(7);
    T(S.sign, 18, fy + 16.5);
    T(S.signDate, w / 2 + 4, fy + 16.5);
    doc.setDrawColor(120, 114, 104);
    doc.setLineWidth(0.3);
    doc.line(18, fy + 20.2, w / 2 - 6, fy + 20.2);
    doc.line(w / 2 + 4, fy + 20.2, w - 18, fy + 20.2);
    doc.setTextColor(...mute);
    T(S.signName, 18, fy + 24.2);
    doc.line(18, fy + 27.6, w - 18, fy + 27.6);
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...rule);
    doc.setLineWidth(0.2);
    doc.line(14, pageH - 11, w - 14, pageH - 11);
    doc.setFontSize(7);
    doc.setTextColor(130, 130, 130);
    setFont("normal");
    const foot = doc.splitTextToSize(a.plan === "pro" ? S.genPro : S.genFree, contentW - 24)[0] as string;
    T(foot, 14, pageH - 6.5);
    T(`${i} / ${pages}`, w - 14, pageH - 6.5, { align: "right" });
  }
  return doc;
}

function presetMention(m: { en: string; zh?: string; ar?: string; fr: string }, lang: PdfLang): string {
  return m[lang] ?? m.en;
}
