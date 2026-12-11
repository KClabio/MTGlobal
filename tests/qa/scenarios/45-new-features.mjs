// 45, 46, 47 · What came after the first campaign (version 1.2.13): "Quên mật khẩu", "Tải dữ liệu của tôi" and the
// Robotics student form (Đào tạo thi đấu Robotics cho học sinh). Accounts qa-reset-… and requests marked [QA-NEW] are
// removed by cleanup(); the QA site writes its emails to tests/output/qa/mail, never sends them.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { Client } from '../lib/http.mjs';
import { QA_ACCOUNTS } from '../lib/data.mjs';
import { QA_DIR, QA_PASSWORD } from '../lib/infra.mjs';

const MAIL_DIR = path.join(QA_DIR, 'mail');
const MARK = '[QA-NEW]';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errorsIn = (html) => [...html.matchAll(/class="(?:form-error|field-error|form-alert error)[^"]*"[^>]*>([^<]+)</g)].map((m) => m[1].trim());
const isErrorPage = (r) => r.status >= 500 || /Đã xảy ra lỗi|Something went wrong/i.test((r.text.match(/<title>([^<]*)/) || [])[1] || '');

/** Emails the QA site wrote since `since` (ms) to this address */
function mailsTo(address, since) {
  let files = [];
  try { files = readdirSync(MAIL_DIR); } catch { return []; }
  return files.filter((f) => f.endsWith('.json') && statSync(path.join(MAIL_DIR, f)).mtimeMs >= since - 1000).map((f) => {
    try { return JSON.parse(readFileSync(path.join(MAIL_DIR, f), 'utf8')); } catch { return null; }
  }).filter((m) => m && [].concat(m.to || []).some((t) => String(t.address || t).toLowerCase() === address.toLowerCase()));
}
async function waitForMail(address, since, count = 1, ms = 8000) {
  for (let waited = 0; waited < ms; waited += 250) {
    const found = mailsTo(address, since);
    if (found.length >= count) return found;
    await sleep(250);
  }
  return mailsTo(address, since);
}
const linkIn = (mail) => ((mail && mail.text) || '').match(/\/dat-lai-mat-khau\/([a-f0-9]{64})/);
const visibleText = (html) => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

async function clearResetLimits(db) { await db.collection('loginthrottles').deleteMany({ _id: /^(reset-ip|reset-to):/ }); }

export const scenarios = [
  {
    id: 45,
    name: '"Quên mật khẩu": the emailed link works once, expires, never tells which emails exist, and is limited',
    types: ['Security', 'Functional', 'Session Management', 'Error Message'],
    async run(ctx) {
      const db = await ctx.infra.db();
      await clearResetLimits(db);
      const stamp = Date.now();
      const email = `qa-reset-${stamp}@example.com`;
      const reg = await new Client().post('/dang-ky', { name: 'QA Quên mật khẩu', email, password: QA_PASSWORD, confirmPassword: QA_PASSWORD });
      if (reg.status !== 303) throw new Error(`sign-up for the reset test failed: HTTP ${reg.status}`);
      ctx.track('users', email);
      const out = {};

      // Another device stays logged in: a reset must log it out
      const other = new Client(); await other.login(email, QA_PASSWORD);
      out.otherDeviceBefore = (await other.get('/ho-so')).status;

      // Known and unknown emails get the same page
      const guest = new Client();
      let since = Date.now();
      const known = await guest.post('/quen-mat-khau', { email });
      const unknown = await guest.post('/quen-mat-khau', { email: `qa-reset-nobody-${stamp}@example.com` });
      const strip = (r) => visibleText(r.text).replace(/qa-reset[^\s]*@example\.com/g, 'EMAIL');
      out.knownVsUnknown = { known: known.status, unknown: unknown.status, samePage: strip(known) === strip(unknown), knownMs: Math.round(known.ms), unknownMs: Math.round(unknown.ms) };
      const first = await waitForMail(email, since);
      const m = linkIn(first[0]);
      out.linkEmailed = !!m;
      if (!m) {
        ctx.result('reset', out);
        ctx.finding({ severity: 'high', title: '"Quên mật khẩu" sends no link', detail: `No email with a reset link reached ${email} within 8 s.`, fix: 'Check lib/password-reset.js and the mail settings.' });
        return;
      }
      const token = m[1];
      const link = `/dat-lai-mat-khau/${token}`;
      out.mailSaysMinutes = /60/.test(first[0].text);

      // The link page, then wrong passwords, then the right one
      out.open = (await guest.get(link)).status;
      const weak = await guest.post(link, { newPassword: '12345678', confirmPassword: '12345678' });
      const mismatch = await guest.post(link, { newPassword: 'qa-Reset-New-2026', confirmPassword: 'qa-Reset-New-2027' });
      out.weak = { status: weak.status, message: errorsIn(weak.text)[0] || null };
      out.mismatch = { status: mismatch.status, message: errorsIn(mismatch.text)[0] || null };
      since = Date.now();
      const done = await guest.post(link, { newPassword: 'qa-Reset-New-2026', confirmPassword: 'qa-Reset-New-2026' });
      out.reset = { status: done.status, location: done.location };
      out.changedEmail = (await waitForMail(email, since)).some((x) => !linkIn(x));

      // The same link a second time, and the other device
      out.reuseOpen = (await guest.get(link)).status;
      out.reusePost = (await guest.post(link, { newPassword: 'qa-Reset-Again-2026', confirmPassword: 'qa-Reset-Again-2026' })).status;
      const otherAfter = await other.get('/ho-so');
      out.otherDeviceAfter = { status: otherAfter.status, location: otherAfter.location };
      const old = await new Client().post('/dang-nhap', { email, password: QA_PASSWORD });
      out.oldPasswordRefused = old.status !== 303;
      let newWorks = true;
      try { await new Client().login(email, 'qa-Reset-New-2026'); } catch { newWorks = false; }
      out.newPasswordWorks = newWorks;

      // An expired link
      since = Date.now();
      await guest.post('/quen-mat-khau', { email });
      const second = linkIn((await waitForMail(email, since))[0]);
      if (second) {
        await db.collection('users').updateOne({ email }, { $set: { 'passwordReset.expiresAt': new Date(Date.now() - 60000) } });
        out.expired = (await guest.get(`/dat-lai-mat-khau/${second[1]}`)).status;
      }

      // Made-up links: refused, never the error page
      const made = {};
      for (const t of ['abc', 'a'.repeat(64), 'g'.repeat(64), `${token}x`, '..%2F..%2Fadmin', '%00']) {
        const r = await guest.get(`/dat-lai-mat-khau/${t}`);
        made[t.slice(0, 12)] = r.status + (isErrorPage(r) ? ' (error page)' : '');
      }
      out.madeUpLinks = made;

      // Limits: at most 3 links an hour to one email, at most 10 asks an hour from one address, also when sent together
      since = Date.now();
      await Promise.all(Array.from({ length: 6 }, () => new Client().post('/quen-mat-khau', { email })));
      await sleep(2000);
      const sameEmail = mailsTo(email, stamp).filter((x) => linkIn(x)).length;
      const extra = [];
      for (let i = 0; i < 6; i++) {
        const e = `qa-reset-extra-${stamp}-${i}@example.com`;
        await new Client().post('/dang-ky', { name: 'QA Quên mật khẩu', email: e, password: QA_PASSWORD, confirmPassword: QA_PASSWORD });
        ctx.track('users', e);
        extra.push(e);
      }
      await Promise.all(extra.map((e) => new Client().post('/quen-mat-khau', { email: e })));
      await sleep(2000);
      const extraWithLink = extra.filter((e) => mailsTo(e, stamp).some((x) => linkIn(x))).length;
      // Asks from this address before the 6 extra ones: known, unknown, the expired-link one and the 6 sent together = 9
      out.limits = { linksToOneEmail: sameEmail, asksBeforeExtra: 9, extraAsks: extra.length, extraWithLink, limitEmail: 3, limitAddress: 10 };
      ctx.result('reset', out);

      const f = (severity, title, detail, fix) => ctx.finding({ severity, title, detail, fix });
      if (!out.knownVsUnknown.samePage || out.knownVsUnknown.known !== out.knownVsUnknown.unknown) f('medium', '"Quên mật khẩu" shows whether an email has an account', JSON.stringify(out.knownVsUnknown), 'Answer every valid email with the same page.');
      if (out.open !== 200) f('high', 'The emailed reset link does not open', `HTTP ${out.open}`, 'Check /dat-lai-mat-khau/:token.');
      if (out.weak.status !== 400 || out.mismatch.status !== 400) f('medium', 'The reset page accepts a weak or mistyped password', JSON.stringify({ weak: out.weak, mismatch: out.mismatch }), 'Use the same password rules as sign-up.');
      if (out.reset.status !== 303) f('high', 'Setting a new password through the link fails', JSON.stringify(out.reset), 'Investigate.');
      if (out.reuseOpen !== 410 || out.reusePost !== 410) f('high', 'A reset link works more than once', JSON.stringify({ open: out.reuseOpen, post: out.reusePost }), 'Remove the token when it is used.');
      if (out.otherDeviceAfter.status === 200) f('high', 'A password reset leaves other devices logged in', JSON.stringify(out.otherDeviceAfter), 'End every session of the account after a reset.');
      if (!out.oldPasswordRefused || !out.newPasswordWorks) f('high', 'After a reset the passwords are wrong', JSON.stringify({ oldRefused: out.oldPasswordRefused, newWorks: out.newPasswordWorks }), 'Investigate.');
      if (out.expired !== undefined && out.expired !== 410) f('high', 'An expired reset link still works', `HTTP ${out.expired}`, 'Check expiresAt.');
      const badMade = Object.entries(made).filter(([, s]) => !/^(404|410|400)$/.test(String(s)));
      if (badMade.length) f('medium', 'A made-up reset link gives the wrong answer', JSON.stringify(Object.fromEntries(badMade)), 'Answer 410 (or 404) for anything that is not a working link.');
      if (sameEmail > 3) f('medium', 'More than 3 reset emails an hour to one person', `${sameEmail} links reached one address.`, 'Check the resetEmail limit when asks arrive together.');
      if (extraWithLink > 10 - 9) f('medium', 'One address can ask for more than 10 reset emails an hour', `After 9 asks from one address, ${extraWithLink} of 6 more still sent a link (at most 1 should).`, 'Check the resetAddress limit when asks arrive together.');
      if (!out.changedEmail) f('low', 'No "your password was changed" email after a reset', `${email} got no second email.`, 'Send tellPasswordChanged after a reset.');
    },
    async cleanup(ctx) {
      const db = await ctx.infra.db();
      await db.collection('users').deleteMany({ email: /^qa-reset/ });
      await clearResetLimits(db);
    },
  },
  {
    id: 46,
    name: '"Tải dữ liệu của tôi": PDF, Word and text, only your own data, everything the privacy policy lists',
    types: ['Privacy', 'Access control', 'File Download', 'Functional'],
    async run(ctx) {
      const db = await ctx.infra.db();
      const me = QA_ACCOUNTS.customer(21);
      const someoneElse = await db.collection('users').findOne({ email: QA_ACCOUNTS.customer(22) });
      const c = new Client(); await c.login(me, QA_PASSWORD);
      // A request of mine with a student, sent from the Robotics page after opening Về MTG
      const student = `Học Sinh QA ${Date.now()}`;
      const form = { name: 'Khách hàng QA 21', email: me, phone: '0901234567', schoolOrCompany: 'Trường QA', message: `${MARK} Cho con học Robotics.`, cameFrom: '/gioi-thieu', 'q_sender': '0', 'q_student-name': student, 'q_student-age': '9', 'q_grade': '4', 'q_student-school': 'Tiểu học QA', 'q_need': '0' };
      const sent = await c.post('/dich-vu/dao-tao-thi-dau-robotics/yeu-cau', form);
      const out = { requestSent: sent.status };

      const files = {};
      for (const format of ['pdf', 'docx', 'txt']) {
        const res = await fetch(`${c.base}/ho-so/du-lieu?format=${format}`, { headers: { cookie: c.cookieHeader() }, redirect: 'manual' });
        const bytes = Buffer.from(await res.arrayBuffer());
        files[format] = {
          status: res.status, type: res.headers.get('content-type'), name: (res.headers.get('content-disposition') || '').replace(/^.*filename\*?=/, ''),
          cache: res.headers.get('cache-control'), bytes: bytes.length,
          looksRight: format === 'pdf' ? bytes.subarray(0, 5).toString() === '%PDF-' : format === 'docx' ? bytes.subarray(0, 2).toString() === 'PK' : bytes.length > 0,
        };
        if (format === 'txt') {
          const text = bytes.toString('utf8');
          files.txt.has = {
            myEmail: text.includes(me), student: text.includes(student), studentSchool: text.includes('Tiểu học QA'),
            sentFromPage: text.includes('/dich-vu/dao-tao-thi-dau-robotics'), pageBefore: text.includes('/gioi-thieu'),
            someoneElsesEmail: text.includes(QA_ACCOUNTS.customer(22)), passwordHash: /\$2[aby]\$\d\d\$/.test(text), databaseId: someoneElse && text.includes(String(someoneElse._id)),
          };
        }
      }
      out.files = files;
      // Someone else's data through the address: there is no id in it, so extra values must change nothing
      const tryOther = await fetch(`${c.base}/ho-so/du-lieu?format=txt&user=${someoneElse._id}&id=${someoneElse._id}&email=${encodeURIComponent(QA_ACCOUNTS.customer(22))}`, { headers: { cookie: c.cookieHeader() }, redirect: 'manual' });
      const otherText = await tryOther.text();
      out.otherPersonViaAddress = { status: tryOther.status, containsTheirEmail: otherText.includes(QA_ACCOUNTS.customer(22)) };
      const g = await new Client().get('/ho-so/du-lieu?format=txt');
      out.guest = { status: g.status, location: g.location };
      out.unknownFormat = (await fetch(`${c.base}/ho-so/du-lieu?format=exe`, { headers: { cookie: c.cookieHeader() }, redirect: 'manual' })).headers.get('content-type');
      ctx.result('export', out);

      const f = (severity, title, detail, fix) => ctx.finding({ severity, title, detail, fix });
      const broken = Object.entries(files).filter(([, v]) => v.status !== 200 || !v.looksRight);
      if (broken.length) f('high', '"Tải dữ liệu của tôi" gives a broken file', JSON.stringify(Object.fromEntries(broken)), 'Investigate lib/data-export.js.');
      const h = files.txt.has || {};
      const missing = ['myEmail', 'student', 'studentSchool', 'sentFromPage', 'pageBefore'].filter((k) => !h[k]);
      if (missing.length) f('medium', 'The data copy leaves out something the privacy policy lists', `Missing from the text file: ${missing.join(', ')}.`, 'Add it to lib/data-export.js.');
      if (h.someoneElsesEmail || h.passwordHash || h.databaseId || out.otherPersonViaAddress.containsTheirEmail) f('critical', 'The data copy holds someone else\'s data or a secret', JSON.stringify({ ...h, otherPersonViaAddress: out.otherPersonViaAddress }), 'Build the copy from the logged-in account only, without hashes or ids.');
      if (out.guest.status === 200) f('critical', 'A guest can download account data', JSON.stringify(out.guest), 'requireAuth on /ho-so/du-lieu.');
      if (!/no-store/.test(files.txt.cache || '')) f('low', 'The data copy may be kept in a shared cache', `Cache-Control: ${files.txt.cache}`, 'Send Cache-Control: no-store.');
    },
    async cleanup(ctx) { await (await ctx.infra.db()).collection('quoterequests').deleteMany({ message: { $regex: '\\[QA-NEW\\]' } }); },
  },
  {
    id: 47,
    name: 'Robotics student form: correct, empty, wrong, very long, emoji and accents, a repeated field',
    types: ['Form Validation', 'Error Message', 'Database', 'Integration'],
    async run(ctx) {
      const db = await ctx.infra.db();
      const service = await db.collection('services').findOne({ slug: 'dao-tao-thi-dau-robotics' });
      if (!service) {
        ctx.finding({ severity: 'high', title: 'The Robotics training service is missing from the copied content', detail: 'No service with the address dao-tao-thi-dau-robotics in the database copied from the development one.', fix: 'Run scripts/add-dao-tao-thi-dau-robotics.js on that database.' });
        return;
      }
      const page = await new Client().get('/dich-vu/dao-tao-thi-dau-robotics');
      const fieldsOnPage = (service.questions || []).map((q) => q.key).filter((k) => page.text.includes(`name="q_${k}"`));
      const c = new Client(); await c.login(QA_ACCOUNTS.customer(23), QA_PASSWORD);
      const base = { name: 'Phụ Huynh QA', email: 'phuhuynh@example.com', phone: '0901234567', schoolOrCompany: 'Gia đình QA', message: `${MARK} Đăng ký học.`, 'q_sender': '0', 'q_student-name': 'Nguyễn Minh QA', 'q_student-age': '9', 'q_grade': '4', 'q_need': '0' };
      const cases = [
        ['correct', {}, 303],
        ['no student name', { 'q_student-name': '   ' }, 400],
        ['no class chosen', { q_grade: '' }, 400],
        ['class that is not in the list', { q_grade: '99' }, 400],
        ['age written as words', { 'q_student-age': 'chín' }, 400],
        ['a negative age', { 'q_student-age': '-3' }, 400],
        ['student name of 201 characters', { 'q_student-name': 'x'.repeat(201) }, 400],
        ['student name of 200 characters', { 'q_student-name': 'y'.repeat(200) }, 303],
        ['emoji and accents', { 'q_student-name': 'Trần Thị Ánh 🤖', 'q_competition': 'VEX IQ “Robotics” 2027 – Hà Nội' }, 303],
        ['the student name sent twice', { 'q_student-name': ['Tên Một', 'Tên Hai'] }, null],
        ['all choices at their last option', { q_sender: '2', q_grade: '12', q_need: '3', q_experience: '4', q_schedule: '4' }, 303],
      ];
      const out = [];
      for (const [label, patch, want] of cases) {
        const body = new URLSearchParams({ agreePrivacy: '1' });
        for (const [k, v] of Object.entries({ ...base, ...patch })) for (const one of [].concat(v)) body.append(k, one);
        const r = await c.post('/dich-vu/dao-tao-thi-dau-robotics/yeu-cau', body);
        out.push({ label, status: r.status, want, messages: errorsIn(r.text).slice(0, 3), errorPage: isErrorPage(r) });
      }
      const saved = await db.collection('quoterequests').find({ message: { $regex: '\\[QA-NEW\\] Đăng ký' } }).toArray();
      const emoji = saved.find((x) => (x.details || []).some((d) => d.valueVi === 'Trần Thị Ánh 🤖'));
      const a = new Client(); await a.login(QA_ACCOUNTS.admin, QA_PASSWORD);
      const adminList = emoji ? await a.get('/admin/yeu-cau') : null;
      const adminPage = emoji ? await a.get(`/admin/yeu-cau/${emoji._id}/xac-nhan`) : null;
      const result = {
        fieldsOnPage, questionCount: (service.questions || []).length, cases: out,
        saved: saved.length, topic: [...new Set(saved.map((x) => x.interestedIn))], emojiKept: !!emoji,
        studentDetails: emoji ? emoji.details.map((d) => d.labelVi) : [],
        adminShowsStudent: adminPage ? { list: adminList.text.includes('Trần Thị Ánh 🤖'), confirmPage: adminPage.status, onConfirmPage: adminPage.text.includes('Trần Thị Ánh 🤖') } : null,
      };
      ctx.result('robotics', result);

      const wrong = out.filter((o) => o.want !== null && o.status !== o.want);
      if (wrong.length) ctx.finding({ severity: 'medium', title: 'The Robotics student form answers wrongly', detail: wrong.map((w) => `${w.label}: ${w.status} (expected ${w.want})`).join('; '), fix: 'Check readServiceAnswers in lib/service-content.js.' });
      const crashed = out.filter((o) => o.errorPage);
      if (crashed.length) ctx.finding({ severity: 'high', title: 'The Robotics student form shows the error page', detail: crashed.map((w) => `${w.label}: ${w.status}`).join('; '), fix: 'Handle that value.' });
      if (result.topic.some((tp) => tp !== 'dao-tao-thi-dau-robotics')) ctx.finding({ severity: 'medium', title: 'Robotics requests are saved under another topic', detail: result.topic.join(', '), fix: 'Add the service to QuoteRequest.INTERESTED_IN.' });
      if (fieldsOnPage.length !== result.questionCount) ctx.finding({ severity: 'medium', title: 'Some Robotics form questions are not on the page', detail: `${fieldsOnPage.length} of ${result.questionCount} shown.`, fix: 'Check views/partials/quote-form.ejs.' });
      if (result.adminShowsStudent && (!result.adminShowsStudent.list || !result.adminShowsStudent.onConfirmPage)) ctx.finding({ severity: 'medium', title: 'The admin does not show the student\'s details', detail: JSON.stringify(result.adminShowsStudent), fix: 'Show the request\'s details in Admin → Yêu cầu.' });
    },
    async cleanup(ctx) { await (await ctx.infra.db()).collection('quoterequests').deleteMany({ message: { $regex: '\\[QA-NEW\\]' } }); },
  },
];
