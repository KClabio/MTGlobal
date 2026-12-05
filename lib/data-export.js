// "Tải dữ liệu của tôi" (Hồ sơ → Dữ liệu của bạn; Decree 13: a copy of your data): the account and every request the
// person sent, as PDF (to read and print), Word (to edit) or plain text (lightest). One content, three layouts, in the
// person's language. Never the password hash, the Google id, the two-step key or database ids.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const PUBLIC = path.join(__dirname, '..', 'public');
const FONTS = path.join(__dirname, 'fonts'); // Be Vietnam Pro, full .ttf files (OFL): the site's .woff2 files are split pieces
const BLUE = '#1565c0';
const INK = '#1a202c';
const MUTED = '#5b6774';
const LINE = '#e2e8f0';
const TINT = '#f5f7fa';

const FORMATS = {
  pdf: { ext: 'pdf', type: 'application/pdf' },
  docx: { ext: 'docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  txt: { ext: 'txt', type: 'text/plain; charset=utf-8' },
};
const DEFAULT_FORMAT = 'pdf';
/** The format asked for (?format=…), or the PDF for anything else (old links, format=json, a list). */
function pickFormat(value) {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FORMATS, value) ? value : DEFAULT_FORMAT;
}

// ---- Dates in Vietnam time: VI "5/12/2026, 14:30", EN "5 Dec 2026, 14:30" ----
function formatDate(value, lang) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const en = lang === 'en';
  const p = Object.fromEntries(new Intl.DateTimeFormat(en ? 'en-GB' : 'vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: 'numeric', month: en ? 'short' : 'numeric',
    year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return en ? `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute}` : `${p.day}/${p.month}/${p.year}, ${p.hour}:${p.minute}`;
}
/** YYYY-MM-DD in Vietnam time, for the file name */
function fileDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
const clean = (s) => String(s == null ? '' : s).normalize('NFC').replace(/\r\n?/g, '\n').trim();

// ---- The content, once ----
/**
 * user, requests: lean documents (requests oldest first). Returns { title, forWhom, exported, running, account, requests, closing }.
 */
function buildExport(user, requests, { lang = 'vi', t, siteBase = '', companyEmail = '', now = new Date() }) {
  const L = (key, vars) => t('dataExport.' + key, vars);
  const or = (v) => clean(v) || L('none');
  const yesNo = (v) => (v ? L('yes') : L('no'));
  const abs = (url) => (url && url.startsWith('/') ? siteBase + url : url || '');
  const account = {
    title: L('account'),
    photo: user.avatar || null,
    rows: [
      [L('name'), or(user.name)],
      [L('email'), or(user.email)],
      [L('phone'), or(user.phone)],
      [L('school'), or(user.schoolOrCompany)],
      [L('bio'), or(user.bio)],
      [L('photo'), user.avatar ? abs(user.avatar) : L('none')],
      [L('role'), t('admin.roles.' + user.role)],
      [L('google'), yesNo(user.googleId)],
      [L('hasPassword'), yesNo(user.passwordHash)],
      [L('joined'), or(formatDate(user.createdAt, lang))],
      [L('updated'), or(formatDate(user.updatedAt, lang))],
      [L('privacyAccepted'), or(formatDate(user.privacyAcceptedAt, lang))],
    ],
  };
  const items = (requests || []).map((r, i) => {
    const status = t('admin.status.' + r.status);
    const rows = [
      [L('sentAt'), or(formatDate(r.createdAt, lang))],
      [L('status'), status],
      [L('interest'), t('admin.interest.' + r.interestedIn)],
      [L('name'), or(r.name)],
      [L('phone'), or(r.phone)],
      [L('email'), or(r.email)],
      [L('school'), or(r.schoolOrCompany)],
    ];
    // Extra answers of the service's form, in the person's language (Vietnamese when there is no English)
    (r.details || []).forEach((d) => {
      const label = clean(lang === 'en' ? d.labelEn || d.labelVi : d.labelVi || d.labelEn);
      const value = clean(lang === 'en' ? d.valueEn || d.valueVi : d.valueVi || d.valueEn);
      if (label) rows.push([label, value || L('none')]);
    });
    // The pages Chính sách bảo mật says are kept with a request: the form's page and the one opened just before it
    if (clean(r.sourcePage)) rows.push([L('sentFrom'), abs(clean(r.sourcePage))]);
    if (clean(r.cameFrom)) rows.push([L('cameFrom'), abs(clean(r.cameFrom))]);
    if (r.editedAt) rows.push([L('edited'), formatDate(r.editedAt, lang)]);
    if (r.privacyAcceptedAt) rows.push([L('privacyAccepted'), formatDate(r.privacyAcceptedAt, lang)]);
    return { heading: L('request', { n: i + 1, date: formatDate(r.createdAt, lang), status }), rows, messageLabel: L('message'), message: clean(r.message) };
  });
  const closing = [L('noPassword'), L('questions', { url: siteBase + '/chinh-sach-bao-mat' }) + (clean(companyEmail) ? ' ' + L('questionsEmail', { email: clean(companyEmail) }) : '')];
  return {
    lang,
    title: L('title'),
    running: L('running'),
    forWhom: L('forWhom', { name: clean(user.name), email: clean(user.email) }),
    exported: `${L('exportedAt')}: ${formatDate(now, lang)}`,
    account,
    requests: { title: L('requests', { n: items.length }), empty: L('noRequests'), items },
    closing,
    pageOf: (n, m) => L('page', { n, m }),
    pageWord: L('pageWord'),
  };
}

// ---- Pictures (the profile photo, the logo): only from this site or the two photo hosts it uses ----
const PHOTO_HOSTS = (host) => host === 'res.cloudinary.com' || host.endsWith('.googleusercontent.com');
const MAX_PICTURE = 2 * 1024 * 1024;
async function readPicture(src) {
  if (!src || typeof src !== 'string') return null;
  try {
    const local = /^\/uploads\/images\/([^/\\]+)$/.exec(src);
    if (local) {
      const file = path.join(PUBLIC, 'uploads', 'images', path.basename(decodeURIComponent(local[1])));
      const stat = await fs.promises.stat(file);
      return stat.size <= MAX_PICTURE ? fs.promises.readFile(file) : null;
    }
    const url = new URL(src);
    if (url.protocol !== 'https:' || !PHOTO_HOSTS(url.hostname)) return null;
    const res = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: 'error' });
    if (!res.ok || Number(res.headers.get('content-length') || 0) > MAX_PICTURE) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length <= MAX_PICTURE ? buf : null;
  } catch (err) {
    return null; // the file then shows the photo's address only; a download never fails because of a picture
  }
}
/** A square PNG of the profile photo, or null */
async function photoPng(src, size = 240) {
  const buf = await readPicture(src);
  if (!buf) return null;
  try { return await sharp(buf).resize(size, size, { fit: 'cover' }).png().toBuffer(); } catch (err) { return null; }
}
/** The logo as a PNG with its size, or null */
async function logoPng(src) {
  const buf = await readPicture(src);
  if (!buf) return null;
  try {
    const { data, info } = await sharp(buf).resize({ height: 120, withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch (err) { return null; }
}

// ---- Text: UTF-8 with a BOM, Windows line ends, lines of at most 80 characters ----
const WIDTH = 80;
const chars = (s) => Array.from(s);
function wrap(text, width) {
  const out = [];
  String(text).split('\n').forEach((para) => {
    let line = '';
    para.split(/\s+/).filter(Boolean).forEach((word) => {
      let w = word;
      while (chars(w).length > width) { // a long address: cut it into pieces
        if (line) { out.push(line); line = ''; }
        out.push(chars(w).slice(0, width).join(''));
        w = chars(w).slice(width).join('');
      }
      if (!w) return;
      if (!line) line = w;
      else if (chars(line).length + 1 + chars(w).length <= width) line += ' ' + w;
      else { out.push(line); line = w; }
    });
    out.push(line);
  });
  return out;
}
function toText(c) {
  const lines = [];
  const rule = (ch) => ch.repeat(WIDTH);
  const rowsOut = (rows, indent) => {
    const labelWidth = Math.min(30, Math.max(...rows.map(([l]) => chars(l).length))); // the longest label is 29
    rows.forEach(([label, value]) => {
      const head = indent + label + ' '.repeat(Math.max(0, labelWidth - chars(label).length)) + ' : ';
      const room = WIDTH - chars(head).length;
      const pad = ' '.repeat(chars(head).length);
      // A web address too long for the space beside its label goes whole on the next line (it stays clickable)
      const under = indent + '  ';
      if (!/\s/.test(value) && chars(value).length > room && chars(under + value).length <= WIDTH) {
        lines.push(head.replace(/\s+$/, ''), under + value);
        return;
      }
      wrap(value, room).forEach((part, i) => lines.push((i ? pad : head) + part));
    });
  };
  lines.push(...wrap(c.title.toUpperCase(), WIDTH), ...wrap(c.forWhom, WIDTH), ...wrap(c.exported, WIDTH), rule('='), '');
  lines.push(c.account.title.toUpperCase(), rule('-'));
  rowsOut(c.account.rows, '');
  lines.push('', '', c.requests.title.toUpperCase(), rule('-'));
  if (!c.requests.items.length) lines.push(...wrap(c.requests.empty, WIDTH));
  c.requests.items.forEach((r, i) => {
    if (i) lines.push('');
    lines.push(...wrap(r.heading, WIDTH));
    rowsOut(r.rows, '    ');
    lines.push('    ' + r.messageLabel + ':');
    lines.push(...wrap(r.message || '—', WIDTH - 6).map((l) => (l ? '      ' + l : '')));
  });
  lines.push('', rule('='));
  c.closing.forEach((p) => lines.push(...wrap(p, WIDTH)));
  return Buffer.from('﻿' + lines.map((l) => l.replace(/\s+$/, '')).join('\r\n') + '\r\n', 'utf8');
}

// ---- PDF: A4, Be Vietnam Pro embedded, a two-column table per block, page numbers ----
async function toPdf(c, { logo, photo }) {
  const PDFDocument = require('pdfkit');
  const cm = 28.35;
  const doc = new PDFDocument({ size: 'A4', margins: { top: 2 * cm, bottom: 2.2 * cm, left: 2 * cm, right: 2 * cm }, bufferPages: true,
    lang: c.lang === 'en' ? 'en-GB' : 'vi-VN', info: { Title: `${c.title} — ${c.forWhom}`, Author: 'MTG — Mễ Trì Global', Creator: 'MTG website' } });
  doc.registerFont('Regular', path.join(FONTS, 'BeVietnamPro-Regular.ttf'));
  doc.registerFont('Semi', path.join(FONTS, 'BeVietnamPro-SemiBold.ttf'));
  const chunks = [];
  doc.on('data', (b) => chunks.push(b));
  const done = new Promise((resolve, reject) => { doc.on('end', resolve); doc.on('error', reject); });

  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  const room = (h) => { if (doc.y + h > bottom()) doc.addPage(); };

  // Top: logo (or the name in the brand colour), title, for whom, when
  if (logo) { const h = 34; doc.image(logo.data, left, doc.y, { height: h }); doc.y += h + 14; }
  else doc.font('Semi').fontSize(16).fillColor(BLUE).text('MTG', left, doc.y).moveDown(0.4);
  doc.font('Semi').fontSize(18).fillColor(INK).text(c.title, left, doc.y, { width });
  doc.moveDown(0.25);
  doc.font('Regular').fontSize(10).fillColor(MUTED).text(c.forWhom, { width }).text(c.exported, { width });
  doc.moveDown(1);

  const sectionTitle = (text) => {
    room(60);
    doc.font('Semi').fontSize(13).fillColor(BLUE).text(text, left, doc.y, { width });
    const y = doc.y + 3;
    doc.moveTo(left, y).lineTo(left + width, y).lineWidth(1).strokeColor(BLUE).stroke();
    doc.y = y + 8;
  };
  const labelW = 150;
  const pad = 5;
  const table = (rows) => {
    rows.forEach(([label, value]) => {
      doc.font('Semi').fontSize(9.5);
      const hl = doc.heightOfString(label, { width: labelW - 2 * pad });
      doc.font('Regular').fontSize(10);
      const hv = doc.heightOfString(value, { width: width - labelW - 2 * pad });
      const h = Math.max(hl, hv) + 2 * pad;
      room(h);
      const y = doc.y;
      doc.rect(left, y, labelW, h).fillColor(TINT).fill();
      doc.font('Semi').fontSize(9.5).fillColor(MUTED).text(label, left + pad, y + pad, { width: labelW - 2 * pad });
      doc.font('Regular').fontSize(10).fillColor(INK).text(value, left + labelW + pad, y + pad, { width: width - labelW - 2 * pad });
      doc.moveTo(left, y + h).lineTo(left + width, y + h).lineWidth(0.5).strokeColor(LINE).stroke();
      doc.y = y + h;
    });
    doc.x = left;
  };

  sectionTitle(c.account.title);
  if (photo) { room(84); doc.image(photo, left, doc.y, { width: 72, height: 72 }); doc.y += 80; }
  table(c.account.rows);
  doc.moveDown(1.5);

  sectionTitle(c.requests.title);
  if (!c.requests.items.length) doc.font('Regular').fontSize(10.5).fillColor(INK).text(c.requests.empty, left, doc.y, { width });
  c.requests.items.forEach((r) => {
    room(80); // the heading stays with the first rows
    doc.font('Semi').fontSize(11.5).fillColor(INK).text(r.heading, left, doc.y, { width });
    doc.moveDown(0.4);
    table(r.rows);
    doc.moveDown(0.6);
    room(30);
    doc.font('Semi').fontSize(9.5).fillColor(MUTED).text(r.messageLabel, left, doc.y, { width });
    doc.moveDown(0.2);
    doc.font('Regular').fontSize(10.5).fillColor(INK).text(r.message || '—', left, doc.y, { width, lineGap: 2 });
    doc.moveDown(1.4);
  });

  room(50);
  doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.5).strokeColor(LINE).stroke();
  doc.moveDown(0.6);
  doc.font('Regular').fontSize(9).fillColor(MUTED);
  c.closing.forEach((p) => doc.text(p, left, doc.y, { width }));

  // Footer on every page: "MTG — Dữ liệu của bạn · Trang 1/2" (written in the bottom margin, so no page is added)
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const keep = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font('Regular').fontSize(8.5).fillColor(MUTED)
      .text(`${c.running} · ${c.pageOf(i + 1, range.count)}`, left, doc.page.height - 1.4 * cm, { width, align: 'center', lineBreak: false });
    doc.page.margins.bottom = keep;
  }
  doc.end();
  await done;
  return Buffer.concat(chunks);
}

// ---- Word: Title / Heading 1 / Heading 2 styles, two-column tables with a shaded label column, Arial 11 pt ----
async function toDocx(c, { logo, photo }) {
  const d = require('docx');
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, ShadingType, ImageRun, Footer, PageNumber, AlignmentType, BorderStyle } = d;
  const twip = (cmValue) => Math.round(cmValue * 567);
  const lines = (text, opts = {}) => String(text || '—').split('\n').map((l) => new Paragraph({ children: [new TextRun({ text: l, ...opts })] }));
  const border = { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' };
  const borders = { top: border, bottom: border, left: border, right: border };
  const table = (rows) => new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map(([label, value]) => new TableRow({ children: [
      new TableCell({ width: { size: 32, type: WidthType.PERCENTAGE }, borders, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F5F7FA' },
        margins: { top: 60, bottom: 60, left: 100, right: 100 }, children: [new Paragraph({ children: [new TextRun({ text: label, bold: true, color: '5B6774' })] })] }),
      new TableCell({ width: { size: 68, type: WidthType.PERCENTAGE }, borders, margins: { top: 60, bottom: 60, left: 100, right: 100 }, children: lines(value) }),
    ] })),
  });
  const children = [];
  if (logo) children.push(new Paragraph({ children: [new ImageRun({ type: 'png', data: logo.data, transformation: { width: Math.round((logo.width / logo.height) * 44), height: 44 } })] }));
  children.push(new Paragraph({ text: c.title, heading: HeadingLevel.TITLE }));
  children.push(new Paragraph({ children: [new TextRun({ text: c.forWhom, color: '5B6774' })] }));
  children.push(new Paragraph({ children: [new TextRun({ text: c.exported, color: '5B6774' })], spacing: { after: 240 } }));
  children.push(new Paragraph({ text: c.account.title, heading: HeadingLevel.HEADING_1 }));
  if (photo) children.push(new Paragraph({ children: [new ImageRun({ type: 'png', data: photo, transformation: { width: 96, height: 96 } })], spacing: { after: 120 } }));
  children.push(table(c.account.rows));
  children.push(new Paragraph({ text: c.requests.title, heading: HeadingLevel.HEADING_1, spacing: { before: 360 } }));
  if (!c.requests.items.length) children.push(new Paragraph(c.requests.empty));
  c.requests.items.forEach((r) => {
    children.push(new Paragraph({ text: r.heading, heading: HeadingLevel.HEADING_2, spacing: { before: 240 } }));
    children.push(table(r.rows));
    children.push(new Paragraph({ children: [new TextRun({ text: r.messageLabel, bold: true, color: '5B6774' })], spacing: { before: 160 } }));
    children.push(...lines(r.message));
  });
  children.push(new Paragraph({ spacing: { before: 360 }, children: [new TextRun({ text: c.closing[0], color: '5B6774', size: 18 })] }));
  c.closing.slice(1).forEach((p) => children.push(new Paragraph({ children: [new TextRun({ text: p, color: '5B6774', size: 18 })] })));

  const doc = new Document({
    creator: 'MTG — Mễ Trì Global',
    title: `${c.title} — ${c.forWhom}`,
    styles: { default: { document: { run: { font: 'Arial', size: 22 } } } },
    sections: [{
      properties: { page: { size: { width: twip(21), height: twip(29.7) }, margin: { top: twip(2), bottom: twip(2), left: twip(2), right: twip(2) } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
        new TextRun({ text: `${c.running} · ${c.pageWord} `, color: '5B6774', size: 17 }),
        new TextRun({ children: [PageNumber.CURRENT], color: '5B6774', size: 17 }),
        new TextRun({ text: '/', color: '5B6774', size: 17 }),
        new TextRun({ children: [PageNumber.TOTAL_PAGES], color: '5B6774', size: 17 }),
      ] })] }) },
      children,
    }],
  });
  return Packer.toBuffer(doc);
}

/** The file for one format: { body, type, filename } */
async function renderExport(format, { user, requests, lang, t, siteBase, companyEmail, logoSrc, now = new Date() }) {
  const f = FORMATS[pickFormat(format)];
  const content = buildExport(user, requests, { lang, t, siteBase, companyEmail, now });
  let body;
  if (f.ext === 'txt') body = toText(content);
  else {
    const [logo, photo] = await Promise.all([logoPng(logoSrc), photoPng(user.avatar)]);
    body = f.ext === 'pdf' ? await toPdf(content, { logo, photo }) : await toDocx(content, { logo, photo });
  }
  return { body, type: f.type, filename: `mtg-du-lieu-${fileDate(now)}.${f.ext}` };
}

module.exports = { FORMATS, DEFAULT_FORMAT, pickFormat, formatDate, buildExport, renderExport, toText };
