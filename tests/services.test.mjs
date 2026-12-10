// Request forms (Liên hệ, robot pages: checks in the browser, saved category, success message, admin label)
// and the Dịch vụ landing page with its single home-slider card.
import { suite, part, check, db, BASE, ROOT, appRequire, removeLater, restoreLater, stamp, createUser } from './lib/index.mjs';

const ejs = appRequire('ejs');
const { makeTranslator } = appRequire('./lib/i18n.js');
const { isProductLine } = appRequire('./models/QuoteRequest.js');

await suite(async (b) => {
  const { send, ev, sleep } = b;
  const MARK = `ZZTEST-forms-${stamp}`;
  removeLater('quoterequests', { name: { $regex: '^' + MARK } });
  removeLater('loginthrottles', { _id: { $regex: '^(request-ip|confirm-to|ip):' } }); // the guest and confirmation limits (lib/request-throttle.js), and the wrong-login count of the empty login below
  // Most checks send logged in, as a customer whose profile has a phone and an organisation (guests: their own part)
  const requester = await createUser('requester', 'customer');
  const PROFILE = { name: `ZZ requester`, email: requester.email, phone: '0912 000 111', schoolOrCompany: 'ZZ Trường Thử' };
  await (await db()).collection('users').updateOne({ _id: requester.id }, { $set: { phone: PROFILE.phone, schoolOrCompany: PROFILE.schoolOrCompany } });
  const asRequester = (lang = 'vi') => ({ cookie: `lang=${lang}; connect.sid=${requester.sid}` });

  await part(b, 'form checks in the browser', async () => {
    await b.login(requester.sid);
    // The form opens with the profile filled in: empty it to test the checks
    const navigate = async (url) => { await b.nav(url, 150); await ev(`(() => { const f = document.querySelector('[data-quote-form]'); ['name', 'phone', 'email', 'schoolOrCompany'].forEach((n) => { f.elements[n].value = ''; }); })()`); };
    const setField = async (name, text) => {
      await ev(`(() => { const f = document.querySelector('[data-quote-form]').elements[${JSON.stringify(name)}]; f.focus(); f.select && f.select(); })()`);
      if (text === '') await b.key('Backspace', 'Backspace', 8);
      else await send('Input.insertText', { text });
    };
    const clickSubmit = async () => {
      const p = await ev(`(() => { const b = document.querySelector('[data-quote-form] button[type=submit]'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      let navigated = false;
      const l = b.waitLoad(3000).then(() => { navigated = true; });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await Promise.race([l.catch(() => {}), sleep(1200)]); await sleep(150);
      return navigated;
    };
    const formState = () => ev(`(() => {
      const f = document.querySelector('[data-quote-form]');
      const errs = {}; f.querySelectorAll('[data-error-for]').forEach(e => { errs[e.dataset.errorFor] = e.textContent; });
      const hint = f.querySelector('[data-contact-hint]');
      return { errs, contactError: hint.classList.contains('is-error') ? hint.textContent : null,
        invalid: [...f.querySelectorAll('.is-invalid')].map(e => e.name), focused: document.activeElement && document.activeElement.name };
    })()`);

    // --- Liên hệ (VI) ---
    await navigate(`${BASE}/lien-he?lang=vi`);
    const unlabelled = await ev(`[...document.querySelectorAll('[data-quote-form] input, [data-quote-form] select, [data-quote-form] textarea')]
      .filter((el) => el.type !== 'hidden' && !el.labels.length).map((el) => el.name)`);
    check('every field of the request form has a connected label (screen readers name it)', unlabelled.length === 0, unlabelled);
    check('clicking "Số điện thoại" puts the cursor in its box', await ev(`(() => { document.querySelector('label[for="qf-phone"]').click(); return document.activeElement && document.activeElement.name === 'phone'; })()`));
    check('the "Tôi đồng ý với Chính sách bảo mật" tick starts empty and links the policy (new tab)', await ev(`(() => { const c = document.getElementById('qf-agree'); const a = document.querySelector('label[for="qf-agree"] a'); return !c.checked && a.getAttribute('href') === '/chinh-sach-bao-mat' && a.target === '_blank'; })()`));
    let nav = await clickSubmit(); let s = await formState();
    check('VI empty submit is blocked (no page load)', !nav);
    check('VI empty: name + message errors, contact hint red', !!(s.errs.name && s.errs.message && s.contactError), s);
    check('VI empty: phone & email outlined, focus on name', s.invalid.includes('phone') && s.invalid.includes('email') && s.focused === 'name', { invalid: s.invalid, focused: s.focused });
    await b.shot('form-error-vi');

    await setField('email', 'an@example.com'); s = await formState();
    check('typing an email clears the contact error', !s.contactError && !s.invalid.includes('phone') && !s.invalid.includes('email'), s);

    await setField('name', '   '); await setField('message', 'Xin chào'); await setField('email', '');
    await setField('phone', 'abc');
    nav = await clickSubmit(); s = await formState();
    check('whitespace-only name rejected', !nav && !!s.errs.name, s.errs);
    check('bad phone "abc" rejected', s.errs.phone === 'Số điện thoại không hợp lệ.', s.errs);

    await setField('phone', ''); await setField('email', 'a@b');
    nav = await clickSubmit(); s = await formState();
    check('bad email "a@b" rejected', !nav && s.errs.email === 'Email không hợp lệ.', s.errs);

    check('the consent tick is required: unticked → its own message', s.errs.agreePrivacy === 'Vui lòng đánh dấu đồng ý với Chính sách bảo mật.', s.errs);
    await ev(`document.getElementById('qf-agree').click()`); await sleep(100); s = await formState();
    check('… ticking it clears that message', !s.errs.agreePrivacy && !s.invalid.includes('agreePrivacy'), s);

    await setField('name', MARK); await setField('email', ''); await setField('phone', '0912345678');
    nav = await clickSubmit();
    const success = await ev(`(() => { const c = document.querySelector('[data-request-sent]'); return c && { path: location.pathname + location.search, text: c.querySelector('.request-sent-text').textContent,
      back: c.querySelector('[data-back-to-form]').getAttribute('href'), backText: c.querySelector('[data-back-to-form]').textContent.trim(), mine: c.querySelector('[data-see-requests]').getAttribute('href'), form: !!document.querySelector('[data-quote-form]') }; })()`);
    check('valid name + phone submits: the thank-you card at /lien-he?da-gui=1', nav && success && success.path === '/lien-he?da-gui=1' && /Cảm ơn bạn/.test(success.text) && !success.form, success);
    check('… with "← Quay lại biểu mẫu" (/lien-he) and "Xem yêu cầu của tôi" (/tai-khoan)', success && success.back === '/lien-he' && success.backText === '← Quay lại biểu mẫu' && success.mine === '/tai-khoan', success);
    await b.shot('contact-sent');
    const countSent = async () => (await db()).collection('quoterequests').countDocuments({ name: MARK });
    const before = await countSent();
    await b.nav('/lien-he?da-gui=1', 200);
    check('reloading the thank-you page sends nothing again', (await countSent()) === before && before === 1, before);
    { const l = b.waitLoad(); await ev(`document.querySelector('[data-back-to-form]').click()`); await l; await sleep(200); }
    check('"← Quay lại biểu mẫu" opens the empty form again', await ev(`location.pathname === '/lien-he' && !!document.querySelector('[data-quote-form]') && document.querySelector('[data-quote-form] [name=message]').value === ''`));

    // --- Product page sidebar (EN) ---
    await navigate(`${BASE}/san-pham/robot-leo-cau-thang?lang=en`);
    nav = await clickSubmit(); s = await formState();
    check('EN sidebar empty submit is blocked', !nav);
    const pos = await ev(`({ field: document.querySelector('aside [name=name]').getBoundingClientRect().top, header: document.getElementById('siteHeader').getBoundingClientRect().bottom })`);
    check('focused field lands below the sticky header', pos.field >= pos.header, pos);
    check('EN messages', s.errs.name === 'Please enter your full name.' && /phone number or an email/.test(s.contactError || ''), s);
    await b.shot('form-error-en-sidebar');
  });

  await part(b, 'robot request form (HTTP)', async () => {
    const col = (await db()).collection('quoterequests');
    const ROBOTS = ['robot-leo-cau-thang', 'robot-di-theo-nguoi', 'robot-cat-co', 'robot-gia-dinh'];
    // Sent with the consent tick unless a test leaves it out on purpose
    const post = (path, fields, lang = 'vi') => fetch(BASE + path, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ agreePrivacy: '1', ...fields }), headers: asRequester(lang) });
    const get = async (path, lang = 'vi') => (await fetch(BASE + path, { headers: asRequester(lang) })).text();
    for (const robot of ROBOTS) {
      const page = await get(`/san-pham/${robot}`);
      check(`[${robot}] no "interested in" dropdown, form posts to robot route`,
        !page.includes('name="interestedIn"') && page.includes(`action="/san-pham/${robot}/yeu-cau"`));
      const name = `${MARK}-${robot}`;
      const r = await post(`/san-pham/${robot}/yeu-cau`, { name, phone: '0912345678', message: 'Tôi muốn báo giá', interestedIn: 'khac' });
      check(`[${robot}] valid submit -> 303 back to the robot page`, r.status === 303 && r.headers.get('location') === `/san-pham/${robot}?da-gui=1#yeu-cau`, { status: r.status, location: r.headers.get('location') });
      const saved = await col.findOne({ name });
      check(`[${robot}] saved as san-pham-robot even with tampered interestedIn=khac`, saved && saved.interestedIn === 'san-pham-robot', saved && saved.interestedIn);
      const product = await (await db()).collection('products').findOne({ category: robot });
      const line = saved && (saved.details || [])[0];
      check(`[${robot}] the request names the robot ("Sản phẩm: ${product.nameVi}")`, line && line.kind === 'product' && line.labelVi === 'Sản phẩm' && line.valueVi === product.nameVi && line.labelEn === 'Product' && line.valueEn === product.nameEn, saved && saved.details);
      const after = await get(`/san-pham/${robot}?da-gui=1`, 'en');
      check(`[${robot}] success message shown on the robot page, "Back to the form" leads to its own form`, after.includes('Your request has been sent') && after.includes('id="yeu-cau"') && after.includes(`href="/san-pham/${robot}#yeu-cau" data-back-to-form`));
    }
    // Validation error stays on the robot page with values kept
    let r = await post('/san-pham/robot-cat-co/yeu-cau', { name: '', email: 'an@example.com', message: 'Giữ lại nội dung' }, 'en');
    let html = await r.text();
    check('empty name -> 400 on the robot page with field error and values kept',
      r.status === 400 && html.includes('Please enter your full name.') && html.includes('value="an@example.com"') && html.includes('>Giữ lại nội dung</textarea>') && html.includes('action="/san-pham/robot-cat-co/yeu-cau"') && !html.includes('name="interestedIn"'), r.status);
    check('nothing saved for the rejected request', (await col.countDocuments({ message: 'Giữ lại nội dung' })) === 0);
    r = await post('/san-pham/khong-ton-tai/yeu-cau', { name: 'X', phone: '0912345678', message: 'x' });
    check('unknown robot -> 404', r.status === 404, r.status);
    // Liên hệ keeps its dropdown and the chosen category
    html = await get('/lien-he');
    check('Liên hệ still shows the dropdown and posts to /lien-he', html.includes('name="interestedIn"') && html.includes('action="/lien-he"'));
    const groups = [...html.matchAll(/<optgroup label="([^"]+)">([\s\S]*?)<\/optgroup>/g)].map((m) => [m[1], [...m[2].matchAll(/value="([^"]+)"/g)].map((v) => v[1])]);
    check('"Bạn quan tâm đến": Giải pháp STEM (5) · Sản phẩm (robots) · Dịch vụ (3), then Khác',
      JSON.stringify(groups) === JSON.stringify([['Giải pháp STEM', ['giai-phap-stem-lab', 'thiet-bi-stem', 'workshop-stem', 'dao-tao-stem', 'tap-huan-stem']], ['Sản phẩm', ['san-pham-robot']], ['Dịch vụ', ['tu-van-du-hoc', 'trai-nghiem-stem', 'dao-tao-thi-dau-robotics']]])
      && /<\/optgroup>\s*<option value="khac"/.test(html), groups);
    for (const [topic, label] of [['workshop-stem', 'Workshop trải nghiệm STEM'], ['dao-tao-stem', 'Đào tạo STEM'], ['tap-huan-stem', 'Tập huấn &amp; triển khai'], ['nonsense', 'Khác']]) {
      const pre = await get(`/lien-he?quan_tam=${topic}`);
      check(`?quan_tam=${topic} pre-selects "${label.replace('&amp;', '&')}"`, (pre.match(/<option value="[^"]+" selected>([^<]+)/) || [])[1] === label);
    }
    r = await post('/lien-he', { name: `${MARK}-workshop`, email: 'an@example.com', message: 'Workshop', interestedIn: 'workshop-stem' });
    check('Liên hệ: sending → 303 to the thank-you page (/lien-he?da-gui=1)', r.status === 303 && r.headers.get('location') === '/lien-he?da-gui=1', { status: r.status, at: r.headers.get('location') });
    check('a new choice is saved as chosen (workshop-stem)', r.status === 303 && (await col.findOne({ name: `${MARK}-workshop` })).interestedIn === 'workshop-stem');
    const consent = (await col.findOne({ name: `${MARK}-workshop` })).privacyAcceptedAt;
    check('… with the time of consent to the Chính sách bảo mật', consent instanceof Date && Date.now() - consent < 60000, consent);
    for (const path of ['/lien-he', '/san-pham/robot-cat-co/yeu-cau']) {
      r = await post(path, { name: `${MARK}-no-tick`, email: 'an@example.com', message: 'Không đánh dấu', interestedIn: 'khac', agreePrivacy: '' });
      html = await r.text();
      check(`${path} without the consent tick → 400, only the tick named, nothing saved`, r.status === 400 && /data-error-for="agreePrivacy">Vui lòng đánh dấu đồng ý với Chính sách bảo mật\./.test(html)
        && (html.match(/data-error-for="/g) || []).length === 1 && !(await col.findOne({ name: `${MARK}-no-tick` })), r.status);
    }
    r = await post('/lien-he', { name: `${MARK}-contact`, email: 'an@example.com', message: 'Hỏi về du học', interestedIn: 'tu-van-du-hoc' });
    const contactSaved = await col.findOne({ name: `${MARK}-contact` });
    check('Liên hệ keeps the chosen category (tu-van-du-hoc)', r.status === 303 && contactSaved && contactSaved.interestedIn === 'tu-van-du-hoc', contactSaved && contactSaved.interestedIn);
    // Admin list label: render the admin view with the saved test records
    const requests = await col.find({ name: { $regex: '^' + MARK } }).sort({ createdAt: -1 }).toArray();
    const adminHtml = await ejs.renderFile(`${ROOT}views/admin/requests.ejs`, { requests, statusFilter: '', statuses: ['moi', 'da_lien_he', 'hoan_tat'], active: 'yeu-cau', user: { name: 'Admin' }, lang: 'vi', theme: 'light', t: makeTranslator('vi'), adminLangUrl: () => '#', flash: null, isProductLine, cspNonce: 'test', asset: (u) => u }, { root: `${ROOT}views` });
    check('admin shows "Sản phẩm Robot thông minh" (4 robot requests)', (adminHtml.match(/>Sản phẩm Robot thông minh</g) || []).length === 4);
    check('admin shows "Tư vấn du học" for the contact request', adminHtml.includes('>Tư vấn du học<') && !adminHtml.includes('>san-pham-robot<'));
    check('admin shows "Workshop trải nghiệm STEM" for the new choice', adminHtml.includes('>Workshop trải nghiệm STEM<'));
    const lawn = (await (await db()).collection('products').findOne({ category: 'robot-cat-co' })).nameVi;
    const lawnRow = [...adminHtml.matchAll(/<tr data-id="[^"]+" data-search="([^"]*)"/g)].map((m) => m[1]).filter((x) => x.includes(`${MARK}-robot-cat-co`));
    check(`admin search text of a robot request includes the robot ("${lawn}")`, lawnRow.length === 1 && lawnRow[0].includes(lawn), lawnRow);
    // The robot's name sits with the category ("Quan tâm"), not with the message ("Nội dung")
    const rowHtml = adminHtml.slice(adminHtml.indexOf(`${MARK}-robot-cat-co`), adminHtml.indexOf('</tr>', adminHtml.indexOf(`${MARK}-robot-cat-co`)));
    const cell = (col) => (rowHtml.match(new RegExp(`data-col="${col}"[^>]*>([\\s\\S]*?)</td>`)) || [])[1] || '';
    check('admin: "Sản phẩm: …" is under the "Quan tâm" tag, not in "Nội dung"', cell('interest').includes('>Sản phẩm</dt>') && cell('interest').includes(`>${lawn}</dd>`) && !cell('message').includes('request-details'), { interest: cell('interest'), message: cell('message') });
  });

  await part(b, 'robot request form (browser)', async () => {
    await b.login(requester.sid);
    await b.nav('/san-pham/robot-leo-cau-thang?lang=vi', 300);
    await b.shot('robot-form-sidebar');
    const name = `${MARK}-browser`;
    await ev(`(() => { const f = document.querySelector('#yeu-cau form');
      f.elements.name.value = ${JSON.stringify(name)}; f.elements.phone.value = '0912345678'; f.elements.message.value = 'Báo giá robot leo cầu thang'; f.elements.agreePrivacy.checked = true; })()`);
    const l = b.waitLoad();
    await ev(`document.querySelector('#yeu-cau button[type=submit]').click()`);
    await l; await sleep(500);
    const s = await ev(`({ path: location.pathname + location.search + location.hash, success: !!document.querySelector('#yeu-cau [data-request-sent]'),
      formTop: Math.round(document.querySelector('#yeu-cau').getBoundingClientRect().top), scrollY: Math.round(scrollY) })`);
    check('lands back on the same robot page', s.path === '/san-pham/robot-leo-cau-thang?da-gui=1#yeu-cau', s.path);
    check('success message shown in the sidebar', s.success);
    check('page scrolled to the form (form just below the sticky header)', s.scrollY > 0 && s.formTop >= 76 && s.formTop < 400, s);
    const saved = await (await db()).collection('quoterequests').findOne({ name });
    check('saved with category san-pham-robot', saved && saved.interestedIn === 'san-pham-robot', saved && saved.interestedIn);
  });

  await part(b, 'requests without an account; the form starts from the profile when logged in', async () => {
    const d = await db();
    const col = d.collection('quoterequests');
    const svc = await d.collection('services').findOne({});
    const clearLimit = () => d.collection('loginthrottles').deleteMany({ _id: { $regex: '^request-ip:' } });
    const guest = (path, init = {}) => fetch(BASE + path, { redirect: 'manual', ...init, headers: { cookie: 'lang=vi', ...(init.headers || {}) } });
    const send = (path, fields) => guest(path, { method: 'POST', body: new URLSearchParams({ phone: '0912345678', message: 'Hỏi thử', agreePrivacy: '1', ...fields }) });
    await clearLimit();

    // Logged out: the form is there, with a "log in to fill this in" line that comes back to the same form
    let r = await guest('/lien-he?quan_tam=workshop-stem');
    let html = await r.text();
    const loginHref = (h) => ((h.match(/data-guest-login>[^<]*<a href="([^"]+)"/) || [])[1] || '').replace(/&amp;/g, '&');
    check('logged out: Liên hệ shows the form (200), "Workshop" already chosen', r.status === 200 && html.includes('data-quote-form') && /<option value="workshop-stem" selected>/.test(html), r.status);
    check('… with the line "Đã có tài khoản? Đăng nhập để điền sẵn thông tin…" leading back to the form', loginHref(html) === '/dang-nhap?yeu-cau=1&ve=%2Flien-he%3Fquan_tam%3Dworkshop-stem', loginHref(html));
    check('… and no login box any more', !html.includes('data-login-needed'));
    for (const lang of ['vi', 'en']) {
      const page = await (await fetch(`${BASE}/dang-nhap?yeu-cau=1`, { headers: { cookie: `lang=${lang}` } })).text();
      const note = (page.match(/data-need-login>([^<]*)</) || [])[1];
      check(`login page says what logging in gives (${lang}): "${note}"`, note === (lang === 'vi' ? 'Đăng nhập để điền sẵn thông tin của bạn vào biểu mẫu; sau đó bạn sẽ quay lại biểu mẫu.' : 'Log in to have your details filled in; you&#39;ll then come back to the form.'), note);
    }
    check('the plain login page has no such note', !(await (await fetch(`${BASE}/dang-nhap`)).text()).includes('data-need-login'));

    // Sending without an account, from the three kinds of form
    const sends = [['/lien-he', '/lien-he?da-gui=1', '/lien-he'], ['/san-pham/robot-cat-co/yeu-cau', '/san-pham/robot-cat-co?da-gui=1#yeu-cau', '/san-pham/robot-cat-co'], [`/dich-vu/${svc.slug}/yeu-cau`, `/dich-vu/${svc.slug}?da-gui=1#yeu-cau`, `/dich-vu/${svc.slug}`]];
    // The service's required questions answered (a choice: its first option)
    const answers = Object.fromEntries((svc.questions || []).filter((q) => q.required).map((q) => [`q_${q.key}`, q.type === 'choice' ? '0' : q.type === 'number' ? '1' : 'ZZ']));
    for (const [path, to, page] of sends) {
      const name = `${MARK}-guest-${page.split('/').pop()}`;
      r = await send(path, { name, cameFrom: '/giai-phap/stem-lab', ...(path.startsWith('/dich-vu/') ? answers : {}) });
      const saved = await col.findOne({ name });
      check(`logged out: sending ${path} → saved, back on the page with the thank-you`, r.status === 303 && r.headers.get('location') === to && !!saved, { status: r.status, at: r.headers.get('location') });
      check('… as a guest request, with the page it came from and the page before', saved && saved.user === null && saved.sourcePage === page && saved.cameFrom === '/giai-phap/stem-lab', saved && { user: saved.user, sourcePage: saved.sourcePage, cameFrom: saved.cameFrom });
    }
    r = await send('/lien-he', { name: `${MARK}-guest-far`, cameFrom: 'https://evil.example/x' });
    check('a "page before" from another site is not stored', ((await col.findOne({ name: `${MARK}-guest-far` })) || {}).cameFrom === '');
    html = await (await guest('/lien-he?da-gui=1')).text();
    check('guest thank-you: "MTG sẽ liên hệ với bạn qua số điện thoại hoặc email…", no "Xem yêu cầu của tôi"', html.includes('data-guest-sent') && html.includes('MTG sẽ liên hệ với bạn qua số điện thoại hoặc email bạn đã gửi.') && !html.includes('data-see-requests'));
    html = await (await fetch(`${BASE}/lien-he?da-gui=1`, { headers: asRequester() })).text();
    check('logged in, the thank-you still offers "Xem yêu cầu của tôi"', html.includes('data-see-requests') && !html.includes('data-guest-sent'));

    // The robots' trap: a filled hidden box looks sent but saves nothing
    r = await send('/lien-he', { name: `${MARK}-trap`, website: 'http://spam.example' });
    check('a filled hidden "website" box (robots) → answered as sent, nothing saved', r.status === 303 && r.headers.get('location') === '/lien-he?da-gui=1' && !(await col.findOne({ name: `${MARK}-trap` })));
    check('the trap box is out of sight, out of Tab and hidden from screen readers', /<div class="form-trap" aria-hidden="true">[\s\S]*?name="website" tabindex="-1" autocomplete="off"/.test(await (await guest('/lien-he')).text()));

    // At most 5 requests an hour from one address without an account
    await clearLimit();
    for (let i = 1; i <= 5; i++) await send('/lien-he', { name: `${MARK}-limit-${i}` });
    r = await send('/lien-he', { name: `${MARK}-limit-6` });
    html = await r.text();
    check('6th guest request within an hour → 429 with "Bạn đã gửi nhiều yêu cầu trong một giờ qua…", what was typed kept', r.status === 429 && html.includes('Bạn đã gửi nhiều yêu cầu trong một giờ qua.') && html.includes(`value="${MARK}-limit-6"`), r.status);
    check('… 5 saved, the 6th not', (await col.countDocuments({ name: { $regex: `^${MARK}-limit-` } })) === 5);
    r = await fetch(BASE + '/lien-he', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ name: `${MARK}-limit-account`, phone: '0912345678', message: 'x', agreePrivacy: '1' }), headers: asRequester() });
    check('… an account is not limited', r.status === 303 && !!(await col.findOne({ name: `${MARK}-limit-account` })));
    await clearLimit();

    // "Đăng nhập" from a form comes back to that form (and only to a form page)
    const loginBack = async (ve) => {
      const first = await fetch(`${BASE}/dang-nhap?yeu-cau=1&ve=${encodeURIComponent(ve)}`, { redirect: 'manual' });
      const cookie = first.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
      const res = await fetch(BASE + '/dang-nhap', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ email: requester.email, password: requester.password, forRequest: '1' }), headers: { cookie } });
      return res.headers.get('location');
    };
    check('logging in from a robot page\'s form → back on that form', (await loginBack('/san-pham/robot-cat-co')) === '/san-pham/robot-cat-co#yeu-cau');
    check('… from Liên hệ with a chosen topic → back with it', (await loginBack('/lien-he?quan_tam=workshop-stem')) === '/lien-he?quan_tam=workshop-stem#yeu-cau');
    check('… another address (another site, or a non-form page) → Trang chủ', (await loginBack('//evil.example')) === '/' && (await loginBack('https://evil.example/')) === '/' && (await loginBack('/admin')) === '/');
    await b.nav('/san-pham/robot-cat-co', 300);
    check('logged out in the browser: the robot page shows the form with the login line', await ev(`!!document.querySelector('#yeu-cau [data-quote-form]') && !!document.querySelector('#yeu-cau [data-guest-login] a')`));
    await b.shot('robot-guest-form');
    let l = b.waitLoad(); await ev(`document.querySelector('#yeu-cau [data-guest-login] a').click()`); await l; await sleep(200);
    check('its "Đăng nhập…" link opens the login page with the note', await ev(`location.pathname === '/dang-nhap' && !!document.querySelector('[data-need-login]')`));
    await b.nav('/giai-phap/workshop', 300);
    l = b.waitLoad(); await ev(`document.querySelector('.next-steps .cta-band-btn').click()`); await l; await sleep(200);
    check('a "Đăng ký workshop" / "Yêu cầu tư vấn" button while logged out → the Liên hệ form', await ev(`location.pathname === '/lien-he' && !!document.querySelector('[data-quote-form]')`));
    // Logged in: every form starts from the profile, still editable
    await b.login(requester.sid);
    const filled = () => ev(`(() => { const f = document.querySelector('[data-quote-form]'); return { name: f.elements.name.value, email: f.elements.email.value, phone: f.elements.phone.value, schoolOrCompany: f.elements.schoolOrCompany.value, locked: [...f.elements].some((e) => e.readOnly || e.disabled) }; })()`);
    for (const path of ['/lien-he', '/san-pham/robot-cat-co', `/dich-vu/${svc.slug}`]) {
      await b.nav(path, 300);
      const v = await filled();
      check(`logged in: ${path} opens with the profile filled in (name, email, phone, organisation), nothing locked`, JSON.stringify({ ...v, locked: undefined }) === JSON.stringify({ ...PROFILE, locked: undefined }) && !v.locked, v);
    }
    await b.nav('/lien-he', 300);
    await ev(`(() => { const f = document.querySelector('[data-quote-form]'); f.elements.name.value = '${MARK}-own'; f.elements.email.value = 'other.zz@example.com'; f.elements.message.value = 'Email khác'; f.elements.agreePrivacy.checked = true; })()`);
    l = b.waitLoad(); await ev(`document.querySelector('[data-quote-form] button[type=submit]').click()`); await l; await sleep(200);
    const own = await col.findOne({ name: `${MARK}-own` });
    check('a changed email is sent as typed (and the request belongs to the account)', own && own.email === 'other.zz@example.com' && own.phone === PROFILE.phone && String(own.user) === String(requester.id), own && { email: own.email, phone: own.phone });
    await b.shot('contact-prefilled');
  });

  await part(b, 'changing a sent request ("Yêu cầu của tôi" → Sửa)', async () => {
    const col = (await db()).collection('quoterequests');
    const other = await createUser('other-customer', 'customer');
    const as = (who) => ({ cookie: `lang=vi; connect.sid=${who.sid}` });
    const get = async (path, who = requester) => { const r = await fetch(BASE + path, { redirect: 'manual', headers: as(who) }); return { status: r.status, at: r.headers.get('location'), html: await r.text() }; };
    const post = async (path, fields, who = requester) => { const r = await fetch(BASE + path, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ agreePrivacy: '1', ...fields }), headers: as(who) }); return { status: r.status, at: r.headers.get('location'), html: await r.text() }; };

    const NAME = `${MARK}-edit`;
    await post('/lien-he', { name: NAME, phone: '0912345678', email: '', message: 'Nội dung cũ', interestedIn: 'workshop-stem' });
    const sent = await col.findOne({ name: NAME });
    const EDIT = `/tai-khoan/yeu-cau/${sent._id}/sua`;
    let r = await get('/tai-khoan');
    check('"Yêu cầu của tôi": a "Sửa" button for the new ("Mới") request', r.html.includes(`href="${EDIT}" data-edit-request`));

    r = await get(EDIT);
    check('the edit page: the Liên hệ form filled with the request', r.status === 200 && r.html.includes(`action="${EDIT}"`) && r.html.includes(`value="${NAME}"`) && r.html.includes('>Nội dung cũ</textarea>')
      && /<option value="workshop-stem" selected>/.test(r.html) && />Cập nhật yêu cầu<\/button>/.test(r.html) && r.html.includes('href="/tai-khoan">Hủy</a>') && r.html.includes('data-back>&larr; Quay lại'));
    check('… the consent tick starts ticked (given when the request was sent)', /id="qf-agree" name="agreePrivacy" value="1"\s+checked>/.test(r.html));

    r = await post(EDIT, { name: NAME, phone: '0912345678', message: '   ', interestedIn: 'workshop-stem' });
    check('an empty message is refused like a new request (400, values kept, nothing saved)', r.status === 400 && r.html.includes('data-error-for="message"') && r.html.includes(`value="${NAME}"`)
      && (await col.findOne({ _id: sent._id })).message === 'Nội dung cũ', r.status);

    r = await post(EDIT, { name: NAME, phone: '0912345678', schoolOrCompany: 'ZZ Trường Mới', message: 'Nội dung mới', interestedIn: 'dao-tao-stem' });
    let saved = await col.findOne({ _id: sent._id });
    check('a good change: 303 back to "Yêu cầu của tôi"', r.status === 303 && r.at === `/tai-khoan?da-sua=${sent._id}`, r);
    check('… saved: new message, organisation and category, "edited" time set, still the same account', saved.message === 'Nội dung mới' && saved.schoolOrCompany === 'ZZ Trường Mới' && saved.interestedIn === 'dao-tao-stem'
      && saved.editedAt && Date.now() - new Date(saved.editedAt) < 60000 && String(saved.user) === String(requester.id) && saved.status === 'moi', saved);
    r = await get(r.at);
    check('… "Đã cập nhật yêu cầu.", that row highlighted, "Đã sửa" under its date', r.html.includes('Đã cập nhật yêu cầu.') && r.html.includes(`data-request-id="${sent._id}" class="is-just-edited"`) && r.html.includes('>Đã sửa</span>'));

    // A robot request keeps its category and its "Sản phẩm" line
    const robotReq = await col.findOne({ name: `${MARK}-robot-cat-co` });
    r = await get(`/tai-khoan/yeu-cau/${robotReq._id}/sua`);
    check('robot request: its "Sản phẩm" line shown read only, no category list', r.html.includes('data-request-fixed') && r.html.includes('>Sản phẩm</dt>') && !r.html.includes('name="interestedIn"'));
    r = await post(`/tai-khoan/yeu-cau/${robotReq._id}/sua`, { name: robotReq.name, phone: '0912345678', message: 'Đổi nội dung', interestedIn: 'khac' });
    saved = await col.findOne({ _id: robotReq._id });
    check('… changing it keeps san-pham-robot and the robot line (even with interestedIn=khac sent)', r.status === 303 && saved.message === 'Đổi nội dung' && saved.interestedIn === 'san-pham-robot' && JSON.stringify(saved.details) === JSON.stringify(robotReq.details), saved);

    // Only the sender
    r = await get(EDIT, other);
    check('another customer: the edit page is "not found"', r.status === 404);
    r = await post(EDIT, { name: 'ZZ hijack', phone: '0912345678', message: 'hijack' }, other);
    check('… and their change is refused, nothing saved', r.status === 404 && (await col.findOne({ _id: sent._id })).message === 'Nội dung mới');
    check('a wrong address is "not found" too', (await get('/tai-khoan/yeu-cau/not-an-id/sua')).status === 404);
    const guest = await fetch(BASE + EDIT, { redirect: 'manual' });
    check('logged out: to the login page', guest.status === 302 && guest.headers.get('location') === '/dang-nhap', guest.status);

    // Staff mark it "Đã liên hệ": locked
    await col.updateOne({ _id: sent._id }, { $set: { status: 'da_lien_he' } });
    r = await get('/tai-khoan');
    check('once staff act on it: no "Sửa", "Đang xử lý" instead', !r.html.includes(`href="${EDIT}"`) && /data-request-id="[^"]+"[^>]*>[\s\S]*?data-request-in-progress>Đang xử lý/.test(r.html));
    r = await get(EDIT);
    check('… its edit page sends you back with the reason', r.status === 303 && r.at === '/tai-khoan?khoa=1');
    r = await post(EDIT, { name: NAME, phone: '0912345678', message: 'Quá muộn' });
    check('… a change sent anyway is refused', r.status === 303 && r.at === '/tai-khoan?khoa=1' && (await col.findOne({ _id: sent._id })).message === 'Nội dung mới');
    check('… and the list says why', (await get('/tai-khoan?khoa=1')).html.includes('đang được MTG xử lý nên không sửa được nữa'));
    // "Hoàn tất": the row says "Đã xử lý", not "Đang xử lý"
    await col.updateOne({ _id: sent._id }, { $set: { status: 'hoan_tat' } });
    r = await get('/tai-khoan');
    const doneRow = r.html.slice(r.html.indexOf(`data-request-id="${sent._id}"`), r.html.indexOf('</tr>', r.html.indexOf(`data-request-id="${sent._id}"`)));
    check('a "Hoàn tất" request: "Đã xử lý" (not "Đang xử lý"), no "Sửa"', doneRow.includes('data-request-done>Đã xử lý<') && !doneRow.includes('Đang xử lý') && !doneRow.includes('data-edit-request'), doneRow.slice(-300));
    r = await get(EDIT);
    check('… and its edit page still sends you back', r.status === 303 && r.at === '/tai-khoan?khoa=1');

    // Staff see "Đã sửa lúc …"
    const requests = await col.find({ name: { $regex: '^' + MARK } }).sort({ createdAt: -1 }).toArray();
    const adminHtml = await ejs.renderFile(`${ROOT}views/admin/requests.ejs`, { requests, statusFilter: '', statuses: ['moi', 'da_lien_he', 'hoan_tat'], active: 'yeu-cau', user: { name: 'Admin' }, lang: 'vi', theme: 'light', t: makeTranslator('vi'), adminLangUrl: () => '#', flash: null, isProductLine, cspNonce: 'test', asset: (u) => u }, { root: `${ROOT}views` });
    check('admin list: "Đã sửa lúc HH:MM dd/mm" on the changed requests (2)', (adminHtml.match(/data-edited-at title="[^"]+">Đã sửa lúc \d{2}:\d{2} \d{2}\/\d{2}</g) || []).length === 2);

    // In the browser
    await b.login(requester.sid);
    await b.nav('/tai-khoan', 300);
    await b.shot('my-requests-edit');
    await b.nav(`/tai-khoan/yeu-cau/${robotReq._id}/sua`, 300);
    check('edit page in the browser: form ready, "Cập nhật yêu cầu" next to "Hủy"', await ev(`!!document.querySelector('[data-quote-form] .form-actions-row .btn-primary') && document.querySelector('[data-quote-form] [name=message]').value === 'Đổi nội dung'`));
    await b.shot('request-edit');
  });

  await part(b, 'a form sent without any data (robots) gets the normal answer, not a server error', async () => {
    const logs = (await db()).collection('errorlogs');
    const before = await logs.countDocuments();
    const empty = async (path) => (await fetch(BASE + path, { method: 'POST', redirect: 'manual', headers: { cookie: 'lang=vi' } })).status;
    const got = {};
    for (const path of ['/lien-he', '/san-pham/robot-cat-co/yeu-cau', '/dich-vu/tu-van-du-hoc/yeu-cau', '/dang-ky']) got[path] = await empty(path);
    check('Liên hệ, a robot page, a service page and Đăng ký answer 400 ("please fill in")', Object.values(got).every((s) => s === 400), got);
    const login = await fetch(BASE + '/dang-nhap', { method: 'POST', redirect: 'manual', headers: { cookie: 'lang=vi' } });
    const loginHtml = await login.text();
    check('Đăng nhập answers 400 with its form and "Email hoặc mật khẩu không đúng."', login.status === 400 && loginHtml.includes('Email hoặc mật khẩu không đúng.'), login.status);
    check('… and nothing lands in Nhật ký lỗi', (await logs.countDocuments()) === before);
  });

  await part(b, 'message limit (3,000 characters) and a form too big for the server', async () => {
    const col = (await db()).collection('quoterequests');
    const post = async (path, fields, extra = {}) => {
      const r = await fetch(BASE + path, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ agreePrivacy: '1', ...fields }), headers: { ...asRequester(), ...extra } });
      return { status: r.status, at: r.headers.get('location'), html: await r.text() };
    };
    const form = await (await fetch(BASE + '/lien-he', { headers: asRequester() })).text();
    check('the message box stops at 3,000 characters and shows a "0/3000" counter',
      /<textarea[^>]*name="message"[^>]*maxlength="3000"[^>]*data-count="qf-messageCount"/.test(form) && /<span id="qf-messageCount">0<\/span>\/3000/.test(form));

    const exact = await post('/lien-he', { name: `${MARK}-max`, phone: '0912345678', message: 'á'.repeat(2999) + '\r\n', interestedIn: 'khac' });
    check('3,000 characters (a line break counted once, as the box does) are accepted', exact.status === 303 && !!(await col.findOne({ name: `${MARK}-max` })), exact.status);
    const over = await post('/lien-he', { name: `${MARK}-over`, phone: '0912345678', message: 'b'.repeat(3001), interestedIn: 'khac' });
    check('3,001 characters: refused with the reason under the box, the text kept, nothing saved',
      over.status === 400 && /data-error-for="message">Nội dung tối đa 3\.000 ký tự/.test(over.html) && over.html.includes('b'.repeat(3001) + '</textarea>') && !(await col.findOne({ name: `${MARK}-over` })), over.status);
    const robot = await post('/san-pham/robot-cat-co/yeu-cau', { name: `${MARK}-over-robot`, phone: '0912345678', message: 'c'.repeat(3001) });
    check('… the same limit on a robot page', robot.status === 400 && !(await col.findOne({ name: `${MARK}-over-robot` })), robot.status);
    const sent = await col.findOne({ name: `${MARK}-max` });
    const edit = await post(`/tai-khoan/yeu-cau/${sent._id}/sua`, { name: `${MARK}-max`, phone: '0912345678', message: 'd'.repeat(3001), interestedIn: 'khac' });
    check('… and when changing a sent request', edit.status === 400 && (await col.findOne({ _id: sent._id })).message.startsWith('á'), edit.status);

    const huge = await post('/lien-he', { name: `${MARK}-huge`, phone: '0912345678', message: 'e'.repeat(200000), interestedIn: 'khac' }, { referer: `${BASE}/lien-he` });
    check('200,000 characters: 413 with "Nội dung gửi quá dài", not the general error page',
      huge.status === 413 && /<h1>Nội dung gửi quá dài<\/h1>/.test(huge.html) && !/Đã có lỗi xảy ra/.test(huge.html) && !(await col.findOne({ name: `${MARK}-huge` })), huge.status);
    check('… with "← Quay lại" to the form it came from (the browser steps back, keeping the typed text)', /<a class="btn btn-primary" href="\/lien-he" data-history-back>← Quay lại<\/a>/.test(huge.html));
    // This site's Origin with an outside Referer (a post from another site is refused earlier: security.test.mjs)
    const outside = await post('/lien-he', { message: 'e'.repeat(200000) }, { origin: BASE, referer: 'https://example.com/x' });
    check('… never back to another website', /href="\/" data-history-back/.test(outside.html));
    const en = await fetch(BASE + '/lien-he', { method: 'POST', body: new URLSearchParams({ message: 'e'.repeat(200000) }), headers: asRequester('en') });
    check('… in English on the English site', en.status === 413 && /<h1>What you sent is too long<\/h1>/.test(await en.text()));

    // In the browser: the counter follows the typing
    await b.login(requester.sid);
    await b.nav('/lien-he', 200);
    await ev(`document.querySelector('[data-quote-form] [name=message]').focus()`);
    await send('Input.insertText', { text: 'Xin chào MTG' });
    check('the counter follows the typing (12/3000)', (await ev(`document.getElementById('qf-messageCount').textContent`)) === '12');
  });

  await part(b, 'choice boxes slide open; Dịch vụ questions slide (Liên hệ, Dịch vụ pages)', async () => {
    await b.login(requester.sid);
    await b.nav('/lien-he?lang=vi', 300);
    const SEL = '[data-quote-form] select[name=interestedIn]';
    const boxState = () => ev(`(() => {
      const sel = document.querySelector('${SEL}'); const box = sel.closest('.choice-box'); const btn = box.querySelector('.choice-box-button'); const list = box.querySelector('.choice-box-list');
      const act = list.querySelector('.is-active'); const lr = list.getBoundingClientRect(); const br = btn.getBoundingClientRect();
      return { value: sel.value, text: btn.textContent.trim(), expanded: btn.getAttribute('aria-expanded'), hidden: list.hidden, opacity: +getComputedStyle(list).opacity,
        below: lr.top >= br.bottom, focus: document.activeElement === btn, active: act && act.textContent, chosen: (list.querySelector('[aria-selected=true]') || {}).textContent }; })()`);
    const look = await ev(`(() => {
      const sel = document.querySelector('${SEL}'); const btn = sel.closest('.choice-box').querySelector('.choice-box-button'); const list = btn.nextElementSibling;
      const other = document.querySelector('[data-quote-form] [name=email]');
      return { selHidden: +getComputedStyle(sel).opacity === 0 && sel.tabIndex === -1, role: btn.getAttribute('role'), named: (btn.getAttribute('aria-labelledby') || '').split(' ').every((id) => document.getElementById(id)),
        h: Math.round(btn.getBoundingClientRect().height), otherH: Math.round(other.getBoundingClientRect().height), font: getComputedStyle(btn).fontFamily === getComputedStyle(other).fontFamily,
        groups: [...list.querySelectorAll('.choice-box-group')].map((g) => g.textContent), rows: list.querySelectorAll('[role=option]').length, options: sel.options.length }; })()`);
    check('Liên hệ "Bạn quan tâm đến": a box over the real (hidden) list, same height and font as the other boxes, named by its label',
      look.selHidden && look.role === 'combobox' && look.named && Math.abs(look.h - look.otherH) <= 2 && look.font, look);
    check('… its list has the same options, under the group headings', look.rows === look.options && JSON.stringify(look.groups) === JSON.stringify(['Giải pháp STEM', 'Sản phẩm', 'Dịch vụ']), look);
    let st = await boxState();
    check('… closed, showing the chosen "Khác"', st.hidden && st.expanded === 'false' && st.text === 'Khác' && st.value === 'khac', st);
    await b.clickAt(`${SEL} ~ .choice-box-button`); await sleep(40);
    const mid = await boxState(); await sleep(500); st = await boxState();
    check('a click opens the list under the box, fading in (not at once)', !mid.hidden && mid.opacity > 0 && mid.opacity < 1 && st.opacity === 1 && st.expanded === 'true' && st.below && st.active === 'Khác', { mid, st });
    await b.shot('choice-box-open');
    // Clicks the option of the open list with this text
    const clickOption = async (text) => { const p = await ev(`(() => { const o = [...document.querySelectorAll('.choice-box-list:not([hidden]) [role=option]')].find((x) => x.textContent === ${JSON.stringify(text)}); o.scrollIntoView({ block: 'nearest' }); const r = o.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      await b.mouse('mouseMoved', p); await b.mouse('mousePressed', p, { button: 'left', clickCount: 1 }); await b.mouse('mouseReleased', p, { button: 'left', clickCount: 1 }); };
    await clickOption('Workshop trải nghiệm STEM');
    const picked = await ev(`document.querySelectorAll('${SEL} option')[2].textContent`);
    await sleep(40); const closing = await boxState(); await sleep(500); st = await boxState();
    check('clicking an option chooses it (the real list too) and the list fades out, focus stays on the box',
      st.value === 'workshop-stem' && st.text === picked && picked === 'Workshop trải nghiệm STEM' && !closing.hidden && closing.opacity < 1 && st.hidden && st.focus, { closing, st });
    await b.key('ArrowDown', 'ArrowDown', 40); await sleep(450); st = await boxState();
    check('keyboard: ↓ opens it at the chosen option', st.expanded === 'true' && st.active === 'Workshop trải nghiệm STEM', st);
    await b.key('ArrowDown', 'ArrowDown', 40); await b.key('Enter', 'Enter', 13); await sleep(450); st = await boxState();
    check('… ↓ then Enter chooses the next one and closes', st.value === 'dao-tao-stem' && st.hidden, st);
    await b.key('ArrowDown', 'ArrowDown', 40); await b.key('ArrowDown', 'ArrowDown', 40); await b.key('Escape', 'Escape', 27); await sleep(450); st = await boxState();
    check('… Esc closes without changing it', st.value === 'dao-tao-stem' && st.hidden && st.focus, st);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'k', code: 'KeyK', text: 'k' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'k', code: 'KeyK' }); await sleep(100); st = await boxState();
    check('… typing a letter jumps to the option starting with it ("k" → Khác)', st.value === 'khac' && st.hidden, st);
    await b.clickAt(`${SEL} ~ .choice-box-button`); await sleep(450);
    await b.mouse('mousePressed', { x: 5, y: 300 }, { button: 'left', clickCount: 1 }); await b.mouse('mouseReleased', { x: 5, y: 300 }, { button: 'left', clickCount: 1 }); await sleep(450); st = await boxState();
    check('a click outside closes it', st.hidden && st.expanded === 'false', st);
    await b.reducedMotion();
    await b.clickAt(`${SEL} ~ .choice-box-button`); await sleep(30);
    const rmMid = await boxState(); await sleep(350); const rmEnd = await boxState();
    check('reduced motion: it still fades, just quicker', rmMid.opacity < 1 && rmEnd.opacity === 1, { rmMid, rmEnd });
    await b.key('Escape', 'Escape', 27); await b.reducedMotion(false); await sleep(300);
    // Sent with the box's choice
    await ev(`(() => { const f = document.querySelector('[data-quote-form]'); f.elements.name.value = ${JSON.stringify(MARK + '-choice')}; f.elements.message.value = 'Chọn qua hộp'; f.elements.agreePrivacy.checked = true; })()`);
    await b.clickAt(`${SEL} ~ .choice-box-button`); await sleep(450);
    await clickOption('Tư vấn, thiết kế & triển khai phòng Lab STEM'); await sleep(450);
    { const l = b.waitLoad(); await ev(`document.querySelector('[data-quote-form] button[type=submit]').click()`); await l; await sleep(200); }
    const sent = await (await db()).collection('quoterequests').findOne({ name: MARK + '-choice' });
    check('the request is saved with the option chosen in the box', sent && sent.interestedIn === 'giai-phap-stem-lab', sent && sent.interestedIn);
    // Dark mode: the list keeps the dark card colours
    await b.setCookie('theme', 'dark');
    await b.nav('/lien-he?lang=vi', 300);
    await b.clickAt(`${SEL} ~ .choice-box-button`); await sleep(450);
    const dark = await ev(`(() => { const list = document.querySelector('.choice-box-list'); const o = list.querySelector('[role=option]');
      const lum = (c) => { const [r, g, b] = c.match(/\\d+/g).map(Number).map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
      const bg = getComputedStyle(list).backgroundColor; const fg = getComputedStyle(o).color; const a = lum(bg), c = lum(fg);
      return { bg, fg, ratio: +((Math.max(a, c) + .05) / (Math.min(a, c) + .05)).toFixed(2) }; })()`);
    check('dark mode: a dark list with readable options', dark.ratio >= 4.5 && dark.bg !== 'rgb(255, 255, 255)', dark);
    await b.shot('choice-box-dark');
    await b.key('Escape', 'Escape', 27);
    await b.setCookie('theme', 'light');

    // A Dịch vụ page with packages, a required choice question and questions (FAQ), on a service put back afterwards
    const services = (await db()).collection('services');
    const svc = await services.findOne({ slug: 'tu-van-du-hoc' }) || await services.findOne({});
    await restoreLater('services', { _id: svc._id });
    await services.updateOne({ _id: svc._id }, { $set: {
      packages: [{ nameVi: 'ZZ Gói A', nameEn: 'ZZ Package A', featuresVi: ['Một'], featuresEn: ['One'], highlighted: false }, { nameVi: 'ZZ Gói B', nameEn: 'ZZ Package B', featuresVi: ['Hai'], featuresEn: ['Two'], highlighted: true }],
      questions: [{ key: 'zzcountry', labelVi: 'ZZ Quốc gia', labelEn: 'ZZ Country', type: 'choice', options: [{ vi: 'Úc', en: 'Australia' }, { vi: 'Nhật Bản', en: 'Japan' }], required: true }],
      faqs: [{ questionVi: 'ZZ Câu hỏi một?', questionEn: 'ZZ Question one?', answerVi: 'ZZ Trả lời một.\n\nĐoạn thứ hai của câu trả lời.', answerEn: 'ZZ Answer one.' }],
    } });
    await b.nav(`/dich-vu/${svc.slug}?lang=vi`, 300);
    const boxes = await ev(`[...document.querySelectorAll('[data-quote-form] .choice-box')].map((x) => x.querySelector('select').name)`);
    check(`Dịch vụ page (${svc.slug}): the package and its own question are choice boxes`, ['q__package', 'q_zzcountry'].every((n) => boxes.includes(n)), boxes);
    // Real clicks: focus only moves while the page has the focus, as it does for a visitor
    await b.clickAt('[data-choose-package]'); await ev(`document.querySelectorAll('[data-choose-package]')[1].click()`); await sleep(300);
    const pkg = await ev(`(() => { const s = document.getElementById('q__package'); const btn = s.closest('.choice-box').querySelector('.choice-box-button'); return { value: s.value, text: btn.textContent.trim(), focus: document.activeElement === btn }; })()`);
    check('"Chọn gói này" shows the package in its box and puts the focus there', pkg.value === '1' && pkg.text === 'ZZ Gói B' && pkg.focus, pkg);
    await ev(`(() => { const f = document.querySelector('[data-quote-form]'); f.elements.name.value = 'ZZ'; f.elements.phone.value = '0912345678'; f.elements.message.value = 'x'; })()`);
    await b.clickAt('[data-quote-form] button[type=submit]'); await sleep(300);
    const req = await ev(`(() => { const s = document.getElementById('q_zzcountry'); const btn = s.closest('.choice-box').querySelector('.choice-box-button');
      return { invalid: s.classList.contains('is-invalid'), border: getComputedStyle(btn).borderTopColor, focus: document.activeElement === btn, error: (s.closest('.form-group').querySelector('[data-error-for=q_zzcountry]') || {}).textContent, inBox: !!s.closest('.choice-box').querySelector('.field-error') }; })()`);
    check('a required question left empty: its box turns red, gets the focus, the message shows under it', req.invalid && req.border === 'rgb(192, 57, 43)' && req.focus && !!req.error && !req.inBox, req);
    await b.key('ArrowDown', 'ArrowDown', 40); await b.key('ArrowDown', 'ArrowDown', 40); await b.key('Enter', 'Enter', 13); await sleep(450);
    const fixed = await ev(`(() => { const s = document.getElementById('q_zzcountry'); return { value: s.value, invalid: s.classList.contains('is-invalid'), error: !!s.closest('.form-group').querySelector('[data-error-for=q_zzcountry]') }; })()`);
    check('… choosing an answer clears the red box and the message', fixed.value === '0' && !fixed.invalid && !fixed.error, fixed);
    // The questions (FAQ) slide open and shut
    const faq = () => ev(`(() => { const d = document.querySelector('.faq-item'); const a = d.querySelector('.prose-text'); return { open: d.open, h: Math.round(a.getBoundingClientRect().height), full: a.scrollHeight, seen: a.checkVisibility() }; })()`);
    await b.clickAt('.faq-item summary'); await sleep(90);
    const fMid = await faq(); await sleep(500); const fEnd = await faq();
    check('a question (FAQ) slides open: part way after a moment, then the whole answer', fMid.open && fMid.h > 0 && fMid.h < fEnd.h && fEnd.h === fEnd.full, { fMid, fEnd });
    await b.clickAt('.faq-item summary'); await sleep(90);
    const fShut = await faq(); await sleep(500); const fGone = await faq();
    check('… and slides shut, leaving nothing showing', fShut.open && fShut.h < fEnd.h && fShut.h > 0 && !fGone.open && !fGone.seen, { fShut, fGone });
  });

  await part(b, 'Dịch vụ landing page', async () => {
    const { nav, shot } = b;
    await nav('/dich-vu', 200);
    const svc = await ev(`({ cards: [...document.querySelectorAll('.service-cards .card')].map((c) => ({ href: c.getAttribute('href'), art: !!c.querySelector('.card-media.is-art svg'), img: !!c.querySelector('.card-media img'), title: c.querySelector('h3').textContent })), band: !!document.querySelector('.cta-band .cta-band-btn[href="/lien-he"]'), banner: (document.querySelector('.page-banner p, .page-hero p') || {}).textContent })`);
    // Study abroad shows its card picture (or main picture) once it has one, else colour art; Trải nghiệm STEM its card picture
    const studyAbroad = await (await db()).collection('services').findOne({ slug: 'tu-van-du-hoc' });
    const hasPicture = !!(studyAbroad && (studyAbroad.cardImage || studyAbroad.heroImage));
    const serviceCount = await (await db()).collection('services').countDocuments();
    check(`/dich-vu: a card per service (${serviceCount}; study abroad: picture or colour art, as saved; the Robotics training card has its picture) and the consultation band`, svc.cards.length === serviceCount
      && svc.cards.some((c) => c.href === '/dich-vu/dao-tao-thi-dau-robotics' && c.img)
      && svc.cards.some((c) => c.href === '/dich-vu/tu-van-du-hoc' && (hasPicture ? c.img && !c.art : c.art)) && svc.cards.some((c) => c.href === '/dich-vu/trai-nghiem-stem' && c.img) && svc.band, { hasPicture, svc });
    await shot('dich-vu-1280', true);
    await b.setCookie('theme', 'dark'); await nav('/dich-vu', 200); await shot('dich-vu-dark'); await b.setCookie('theme', 'light');
    await nav('/', 300);
    const dom = await ev(`[...document.querySelectorAll('.domain-item:not([data-domain-clone]) .domain-card')].map((a) => a.getAttribute('href'))`);
    check('home "Lĩnh vực hoạt động": 7 cards, one "Dịch vụ" card for both services', dom.length === 7 && dom.includes('/dich-vu?from=home') && !dom.some((h) => h.startsWith('/dich-vu/')), dom);
    const svcCard = await ev(`(() => { const a = document.querySelector('.domain-item:not([data-domain-clone]) .domain-card[href="/dich-vu?from=home"]'); return { title: a.querySelector('h3').textContent, text: (a.querySelector('p') || {}).textContent, art: !!a.querySelector('.domain-media.is-art'), img: !!a.querySelector('.domain-media img') }; })()`);
    check('the "Dịch vụ" card has its title, line and a service picture (else art)', svcCard.title === 'Dịch vụ' && svcCard.text && svcCard.text.length > 10 && (hasPicture ? svcCard.img && !svcCard.art : svcCard.art), { hasPicture, svcCard });
    await nav('/dich-vu?from=home', 200);
    check('opened from the home card, /dich-vu offers the way back to the slider', await ev(`!!document.querySelector('a[href="/#linh-vuc"]')`));
  });

  await part(b, 'Dịch vụ steps: a vertical trail; the poster does not open larger', async () => {
    const { nav, shot } = b;
    // Tư vấn du học with its 5 steps (the program's own, put back afterwards)
    const services = (await db()).collection('services');
    const { DU_HOC_CONTENT } = appRequire('./lib/service-content.js');
    const svc = await services.findOne({ slug: 'tu-van-du-hoc' });
    await restoreLater('services', { _id: svc._id });
    await services.updateOne({ _id: svc._id }, { $set: { steps: DU_HOC_CONTENT.steps, stepsTitleVi: DU_HOC_CONTENT.stepsTitleVi, stepsTitleEn: DU_HOC_CONTENT.stepsTitleEn, heroImage: DU_HOC_CONTENT.heroImage } });
    const look = () => ev(`(() => { const t = document.querySelector('.process-trail.is-vertical'); if (!t) return null;
      const nodes = [...t.querySelectorAll('.trail-node')].map((n) => n.getBoundingClientRect());
      const step = t.querySelector('.trail-step'); const line = getComputedStyle(step, '::after');
      return { n: nodes.length, xs: [...new Set(nodes.map((r) => Math.round(r.left)))], down: nodes.every((r, i) => !i || r.top > nodes[i - 1].bottom), nodeLeftOfText: nodes[0].right <= step.querySelector('.trail-body').getBoundingClientRect().left,
        lineTall: parseFloat(line.height) > parseFloat(line.width), wide: document.documentElement.scrollWidth > innerWidth,
        drawn: t.classList.contains('is-drawn'), settled: t.classList.contains('is-settled'), lineDone: line.transform === 'none',
        heroLink: !!document.querySelector('.service-hero a, .service-hero figcaption'), heroImg: !!document.querySelector('.service-hero img') }; })()`);
    const waitSettled = () => ev(`new Promise((r) => { const t = document.querySelector('.process-trail.is-vertical'); const go = () => (t.classList.contains('is-settled') ? r(true) : setTimeout(go, 100)); go(); setTimeout(() => r(false), 6000); })`);
    for (const [w, h, motion] of [[1280, 900, false], [390, 844, false], [1280, 900, true]]) {
      await b.reducedMotion(motion);
      await b.viewport(w, h);
      await nav('/dich-vu/tu-van-du-hoc?lang=vi', 300);
      const label = `${w} px${motion ? ', reduced motion' : ''}`;
      const before = await look();
      check(`${label}: the 5 steps are one trail running down (stops in one column, left of their text, the line vertical)`,
        before && before.n === 5 && before.xs.length === 1 && before.down && before.nodeLeftOfText && before.lineTall && !before.wide, before);
      check(`${label}: the poster shows whole, with no link or caption to open it larger`, before.heroImg && !before.heroLink, before);
      await ev(`document.querySelector('.process-trail.is-vertical').scrollIntoView({ block: 'center' })`);
      const settled = await waitSettled();
      const after = await look();
      check(`${label}: scrolled into view, the line fills to the last step and settles`, settled && after.drawn && after.lineDone, after);
      if (w === 390 && !motion) await shot('du-hoc-trail-390', true);
      if (w === 1280 && !motion) await shot('du-hoc-trail-1280', true);
    }
    await b.reducedMotion(false);
    await b.viewport(1280, 900);
  });

  await part(b, 'Trải nghiệm STEM: programmes in tabs, their photos, the old address', async () => {
    const { nav, shot, clickAt, key } = b;
    const services = (await db()).collection('services');
    const { TRAI_NGHIEM_CONTENT } = appRequire('./lib/service-content.js');
    const svc = await services.findOne({ slug: 'trai-nghiem-stem' });
    check('the service exists under its new address', !!svc);
    if (!svc) return;
    await restoreLater('services', { _id: svc._id });
    // The three programmes as shipped, plus a fourth with a long name and long words (phone width with real data)
    const LONG = { uid: 'zzlong', tabVi: 'ZZ Trải nghiệm STEM thủ công mỹ nghệ kết hợp khoa học kỹ thuật và robotics nâng cao', tabEn: '',
      titleVi: 'ZZ Chương trình trải nghiệm STEM thủ công mỹ nghệ kết hợp khoa học kỹ thuật và robotics dành cho học sinh trung học',
      titleEn: '', textVi: 'ZZ Mô tả dài: https://www.example.com/trai-nghiem-stem/thu-cong-my-nghe-khoa-hoc-ky-thuat-robotics\n\n- Hoạt động một\n- Hoạt động hai',
      textEn: '', images: TRAI_NGHIEM_CONTENT.modules[1].images.slice(0, 2) };
    const MODULES = [...TRAI_NGHIEM_CONTENT.modules, LONG];
    await services.updateOne({ _id: svc._id }, { $set: { modules: MODULES, modulesTitleVi: TRAI_NGHIEM_CONTENT.modulesTitleVi, modulesTitleEn: TRAI_NGHIEM_CONTENT.modulesTitleEn } });
    const farm = MODULES[2];

    // The old address moves along (301), with its query
    const old = await fetch(`${BASE}/dich-vu/phan-phoi-san-pham?lang=en`, { redirect: 'manual' });
    check('old address /dich-vu/phan-phoi-san-pham: 301 to /dich-vu/trai-nghiem-stem (query kept)', old.status === 301 && old.headers.get('location') === '/dich-vu/trai-nghiem-stem?lang=en', { status: old.status, location: old.headers.get('location') });
    const menu = await (await fetch(`${BASE}/?lang=vi`)).text();
    check('menu: "Trải nghiệm STEM, Robotics & AI" links the new address, nothing links the old one', menu.includes('href="/dich-vu/trai-nghiem-stem">Trải nghiệm STEM, Robotics &amp; AI</a>') && !menu.includes('phan-phoi-san-pham'));

    const state = () => ev(`(() => {
      const wrap = document.querySelector('.service-modules [data-media-tabs]');
      const tabs = [...wrap.querySelectorAll('[role="tab"]')];
      const panels = [...wrap.querySelectorAll('[role="tabpanel"]')];
      const shown = panels.filter((p) => !p.hidden && p.getBoundingClientRect().height > 0);
      const p = shown[0];
      // Chrome still measures what sits in a closed <details>, so photos in a closed "Xem thêm" don't count as shown
      const visiblePhotos = p ? [...p.querySelectorAll('.module-photos .media-figure')].filter((f) => f.getBoundingClientRect().height > 0 && !f.closest('details:not([open])')) : [];
      const list = wrap.querySelector('[role="tablist"]');
      return { heading: document.querySelector('.service-modules h2').textContent.trim(), listShown: !list.hidden && list.getBoundingClientRect().height > 0,
        tabs: tabs.map((t) => t.textContent.trim()), selected: tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true'),
        focused: tabs.indexOf(document.activeElement), shown: shown.map((s) => panels.indexOf(s)),
        title: p && p.querySelector('.module-title').textContent.trim(), photos: visiblePhotos.length,
        cols: p && p.querySelector('.module-photos') ? getComputedStyle(p.querySelector('.module-photos')).gridTemplateColumns.split(' ').length : 0,
        more: p && p.querySelector('.module-more summary') ? p.querySelector('.module-more summary').textContent.trim() : null,
        wide: document.documentElement.scrollWidth > innerWidth,
        overflow: [...document.querySelectorAll('.service-modules *')].filter((el) => el.getBoundingClientRect().right > innerWidth + 1).length };
    })()`);

    await b.viewport(1280, 900);
    await nav('/dich-vu/trai-nghiem-stem?lang=vi', 300);
    let s = await state();
    const robo = MODULES[0];
    check(`1280 px: heading, 4 tabs with the short names, the first open ("Trải nghiệm Robotics AI, IoT tại NIC Hòa Lạc": 6 of its ${robo.images.length} photos, "Xem thêm ${robo.images.length - 6} ảnh")`,
      s.heading === 'Các chương trình trải nghiệm' && s.listShown && s.tabs.length === 4 && s.tabs[0] === 'Robotics & AI (VEX AIM)' && s.tabs[1] === 'Trải nghiệm Maker' && s.tabs[2] === 'Nông nghiệp thông minh IoT'
      && s.selected === 0 && s.shown.join() === '0' && s.title === 'Trải nghiệm Robotics AI, IoT tại NIC Hòa Lạc' && s.photos === 6 && s.cols === 3 && s.more === `Xem thêm ${robo.images.length - 6} ảnh`, s);
    await shot('trai-nghiem-robotics-1280');
    const roboPhotos = await ev(`[...document.querySelectorAll('.service-modules [role="tabpanel"]:not([hidden]) .module-photos img')].map((i) => i.getAttribute('src'))`);
    check('the Robotics programme\'s photos come from the NIC Hòa Lạc folder, none of them twice', roboPhotos.length === robo.images.length && new Set(roboPhotos).size === roboPhotos.length
      && roboPhotos.every((p) => p.includes('/robotics-ai-iot-nic-hoa-lac/')), roboPhotos);
    const banner = await ev(`(() => { const img = document.querySelector('.service-hero-media img'); return img ? (img.currentSrc || img.src) : null; })()`);
    check('the page\'s main picture is the Robot Lab photo, from the NIC Hòa Lạc folder', /robotics-ai-iot-nic-hoa-lac\/ca-lop-quanh-san-robot/.test(banner || ''), banner);

    // A real click on the farm tab: its panel, 6 photos in 3 columns and "Xem thêm 5 ảnh", which opens the other 5
    await clickAt('.service-modules [role="tab"]:nth-child(3)'); await sleep(400);
    s = await state();
    check('click "Nông nghiệp thông minh IoT": only its panel, 6 photos in 3 columns, "Xem thêm 5 ảnh"',
      s.selected === 2 && s.shown.join() === '2' && s.title === farm.titleVi && s.photos === 6 && s.cols === 3 && s.more === 'Xem thêm 5 ảnh', s);
    await shot('trai-nghiem-farm-1280');
    await clickAt('.service-modules [role="tabpanel"]:not([hidden]) .module-more summary'); await sleep(300);
    s = await state();
    check('"Xem thêm 5 ảnh" shows all 11 farm photos', s.photos === 11, s);

    // Keyboard: arrows and Home/End move between tabs (real key presses on the focused tab)
    await ev(`document.querySelector('.service-modules [role="tab"][aria-selected="true"]').focus()`);
    await key('ArrowRight', 'ArrowRight', 39); await sleep(200);
    s = await state();
    check('→ on a tab: the next programme, focus on its tab', s.selected === 3 && s.focused === 3 && s.shown.join() === '3', s);
    await key('ArrowRight', 'ArrowRight', 39); await sleep(200);
    const wrapped = await state();
    await key('End', 'End', 35); await sleep(200);
    const end = await state();
    await key('Home', 'Home', 36); await sleep(200);
    s = await state();
    check('→ on the last tab wraps to the first; End / Home go to the last / first', wrapped.selected === 0 && end.selected === 3 && s.selected === 0 && s.focused === 0, { wrapped, end, s });

    // A photo opens larger in the page's picture box
    await clickAt('.service-modules [role="tab"]:nth-child(2)'); await sleep(400);
    await clickAt('.service-modules [role="tabpanel"]:not([hidden]) .module-photos .media-zoom');
    await sleep(500);
    const box = await ev(`(() => { const d = document.querySelector('dialog.plan-zoom[open]'); return d ? { title: d.querySelector('.plan-zoom-title').textContent, src: (d.querySelector('img') || {}).getAttribute && d.querySelector('img').getAttribute('src') } : null; })()`);
    check('a click on a programme photo opens it larger, titled with the programme and the photo number', !!box && box.title.startsWith('Trải nghiệm STEM thủ công mỹ nghệ') && /ảnh 1$/.test(box.title) && /phu-huynh-cung-be/.test(box.src || ''), box);
    await key('Escape', 'Escape', 27); await sleep(300);

    // Phone width, with the long programme open: nothing wider than the screen, photos two by two
    await b.viewport(390, 844);
    await nav('/dich-vu/trai-nghiem-stem?lang=vi', 300);
    await clickAt('.service-modules [role="tab"]:nth-child(4)'); await sleep(400);
    s = await state();
    check('390 px, long programme name and text: nothing wider than the screen, photos two by two', s.selected === 3 && !s.wide && s.overflow === 0 && s.cols === 2 && s.photos === 2, s);
    await shot('trai-nghiem-390', true);

    // Dark: the title and text stay readable on the panel
    const contrast = () => ev(`(() => {
      const lum = (c) => { const v = c.match(/[\\d.]+/g).slice(0, 3).map(Number).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
      const p = document.querySelector('.service-modules [role="tabpanel"]:not([hidden])');
      const bg = getComputedStyle(p).backgroundColor;
      return { title: ratio(getComputedStyle(p.querySelector('.module-title')).color, bg), text: ratio(getComputedStyle(p.querySelector('.module-text p, .module-text li')).color, bg) };
    })()`);
    await b.viewport(1280, 900);
    for (const theme of ['light', 'dark']) {
      await b.setCookie('theme', theme);
      await nav('/dich-vu/trai-nghiem-stem?lang=vi', 300);
      const c = await contrast();
      check(`${theme}: programme title and text readable on the panel (contrast ≥ 4.5)`, c.title >= 4.5 && c.text >= 4.5, c);
      if (theme === 'dark') await shot('trai-nghiem-dark');
    }
    await b.setCookie('theme', 'light');

    // English
    await nav('/dich-vu/trai-nghiem-stem?lang=en', 300);
    s = await state();
    check('EN: the first programme\'s English heading', s.title === 'Robotics, AI & IoT Experience at NIC Hoa Lac', s.title);
    await clickAt('.service-modules [role="tab"]:nth-child(3)'); await sleep(400);
    s = await state();
    check('EN: "Our programmes", English tab names, "See 5 more photos" (an untranslated programme falls back to Vietnamese)',
      s.heading === 'Our programmes' && s.tabs[0] === 'Robotics & AI (VEX AIM)' && s.tabs[1] === 'Maker Experience' && s.tabs[2] === 'Smart Farming IoT' && s.tabs[3] === LONG.tabVi && s.more === 'See 5 more photos', s);
    await nav('/dich-vu/trai-nghiem-stem?lang=vi', 100);

    // Printing: every programme and every photo, no tabs or "Xem thêm"
    await ev(`window.dispatchEvent(new Event('beforeprint'))`);
    await b.printMedia(true);
    const printed = await ev(`({ panels: [...document.querySelectorAll('.service-modules [role="tabpanel"]')].filter((p) => p.getBoundingClientRect().height > 0).length,
      photos: [...document.querySelectorAll('.service-modules .media-figure')].filter((f) => f.getBoundingClientRect().height > 0).length,
      tabs: [...document.querySelectorAll('.service-modules [role="tab"]')].some((t) => t.getBoundingClientRect().height > 0),
      more: [...document.querySelectorAll('.module-more summary')].some((t) => t.getBoundingClientRect().height > 0) })`);
    await b.printMedia(false);
    await ev(`window.dispatchEvent(new Event('afterprint'))`);
    const allPhotos = MODULES.reduce((n, m) => n + m.images.length, 0);
    check(`print: all 4 programmes and all ${allPhotos} photos, without the tabs or "Xem thêm"`, printed.panels === 4 && printed.photos === allPhotos && !printed.tabs && !printed.more, printed);

    // Without JavaScript (the page as the server sends it): the tab row is hidden and no programme is
    const html = await (await fetch(`${BASE}/dich-vu/trai-nghiem-stem?lang=vi`)).text();
    const panelTags = html.match(/<div class="module-panel[^>]*>/g) || [];
    check('without JavaScript: the tab row stays hidden and all 4 programmes are on the page',
      /<div class="media-tablist" role="tablist"[^>]* hidden>/.test(html) && panelTags.length === 4 && panelTags.every((tag) => !/\shidden/.test(tag)), panelTags);
    await nav('about:blank', 0);
  });
  await part(b, 'Đào tạo thi đấu Robotics cho học sinh: the page, its student form, sending a request', async () => {
    const { nav, shot } = b;
    const { ROBOTICS_TRAINING_CONTENT: RT, STARTER_QUESTIONS } = appRequire('./lib/service-content.js');
    const SLUG = 'dao-tao-thi-dau-robotics';
    const QUESTIONS = STARTER_QUESTIONS[SLUG];
    const services = (await db()).collection('services');
    const col = (await db()).collection('quoterequests');
    const svc = await services.findOne({ slug: SLUG });
    check('the service exists (scripts/add-dao-tao-thi-dau-robotics.js)', !!svc);
    if (!svc) return;
    await restoreLater('services', { _id: svc._id });
    // The page as shipped, whatever an earlier run or an admin left
    await services.updateOne({ _id: svc._id }, { $set: { titleVi: 'Đào tạo thi đấu Robotics cho học sinh', titleEn: 'Robotics Training & Competition Coaching for Students',
      cards: RT.cards, cardsTitleVi: RT.cardsTitleVi, cardsTitleEn: RT.cardsTitleEn, steps: RT.steps, stepsTitleVi: RT.stepsTitleVi, stepsTitleEn: RT.stepsTitleEn,
      gallery: RT.gallery, heroImage: RT.heroImage, cardImage: RT.cardImage, packages: [], questions: QUESTIONS } });

    const state = () => ev(`(() => {
      const form = document.querySelector('#yeu-cau form[data-quote-form]');
      const boxes = form ? [...form.querySelectorAll('[name^="q_"]')] : [];
      return { title: document.querySelector('h1').textContent.trim(),
        menu: [...document.querySelectorAll('.main-nav .nav-dropdown-menu a')].filter((a) => a.getAttribute('href') === '/dich-vu/${SLUG}').map((a) => a.textContent.trim()),
        cardTitles: [...document.querySelectorAll('.profile-cards .profile-card h3')].map((h) => h.textContent.trim()),
        steps: document.querySelectorAll('.process-trail .trail-step').length,
        gallery: document.querySelectorAll('.service-gallery img').length,
        hero: (() => { const img = document.querySelector('.service-hero-media img'); return img ? (img.currentSrc || img.src) : null; })(),
        questions: boxes.map((el) => el.name),
        labels: boxes.map((el) => (form.querySelector('label[for="' + el.id + '"]') || {}).textContent.trim()),
        grades: form ? form.querySelectorAll('[name="q_grade"] option:not([value=""])').length : 0,
        interestBox: !!(form && form.querySelector('[name="interestedIn"]')),
        wide: document.documentElement.scrollWidth > innerWidth,
        overflow: [...document.querySelectorAll('main *')].filter((el) => el.getBoundingClientRect().right > innerWidth + 1).length };
    })()`);

    await b.viewport(1280, 900);
    await nav(`/dich-vu/${SLUG}?lang=vi`, 300);
    let s = await state();
    check('VI: the page has its name, and the Dịch vụ menu links to it',
      s.title === 'Đào tạo thi đấu Robotics cho học sinh' && s.menu.length === 1 && s.menu[0] === 'Đào tạo thi đấu Robotics cho học sinh', { title: s.title, menu: s.menu });
    check(`VI: ${RT.cards.length} level cards (Mầm non … Đội tuyển thi đấu), ${RT.steps.length} steps, ${RT.gallery.length} gallery photos, the classroom photo as main picture`,
      s.cardTitles.join('|') === RT.cards.map((c) => c.titleVi).join('|') && s.steps === RT.steps.length && s.gallery === RT.gallery.length && /dao-tao-thi-dau-robotics\/hoc-sinh-lap-trinh-robot/.test(s.hero || ''), s);
    check(`VI: the form asks the ${QUESTIONS.length} student questions in order (Người đăng ký, Họ và tên học sinh, Tuổi, Lớp …), Lớp has Mầm non + Lớp 1–12, no "Quan tâm đến" box`,
      s.questions.join() === QUESTIONS.map((q) => 'q_' + q.key).join() && s.labels[1] === 'Họ và tên học sinh (hoặc tên đội) *' && s.labels[2] === 'Tuổi của học sinh' && s.grades === 13 && !s.interestBox, s);
    await shot('dao-tao-robotics-1280');

    // A guest sends a request: saved under the new topic, with the student's answers in the form's order
    await (await db()).collection('loginthrottles').deleteMany({ _id: { $regex: '^request-ip:' } }); // the guests' 5-an-hour count
    const guestPost = (fields) => fetch(`${BASE}/dich-vu/${SLUG}/yeu-cau`, { method: 'POST', redirect: 'manual', headers: { cookie: 'lang=vi' },
      body: new URLSearchParams({ phone: '0912345678', message: 'Con tôi muốn học Robotics', agreePrivacy: '1', ...fields }) });
    const name = `${MARK}-robotics-guest`;
    const answers = { q_sender: '0', 'q_student-name': 'ZZ Nguyễn Văn An', 'q_student-age': '9', q_grade: '4', 'q_student-school': 'ZZ Tiểu học Thử', q_need: '2', q_experience: '1',
      q_competition: '', q_students: '1', q_schedule: '1' };
    let r = await guestPost({ name, ...answers });
    const saved = await col.findOne({ name });
    check('a guest sends it: 303 back to the page\'s thank-you card', r.status === 303 && r.headers.get('location') === `/dich-vu/${SLUG}?da-gui=1#yeu-cau`, { status: r.status, at: r.headers.get('location') });
    check('saved under its own topic "dao-tao-thi-dau-robotics", with the student\'s answers (empty ones left out)', saved && saved.interestedIn === SLUG
      && JSON.stringify((saved.details || []).map((d) => `${d.labelVi}=${d.valueVi}`)) === JSON.stringify(['Người đăng ký=Phụ huynh', 'Họ và tên học sinh (hoặc tên đội)=ZZ Nguyễn Văn An', 'Tuổi của học sinh=9',
        'Lớp đang học=Lớp 4', 'Trường đang học=ZZ Tiểu học Thử', 'Nhu cầu=Luyện thi đấu, vào đội tuyển', 'Kinh nghiệm Robotics=Dưới 6 tháng', 'Số học sinh đăng ký=1', 'Thời gian học mong muốn=Sau giờ học'])
      && saved.details[3].valueEn === 'Grade 4', saved && saved.details);

    // Required answers: without the student's name and class nothing is saved, and the form says why
    const missing = `${MARK}-robotics-missing`;
    r = await guestPost({ name: missing, q_sender: '0', q_need: '0' });
    const html = await r.text();
    check('without the student\'s name and class: refused (400), nothing saved, both boxes marked', r.status === 400 && !(await col.findOne({ name: missing }))
      && /data-error-for="q_student-name"/.test(html) && /data-error-for="q_grade"/.test(html), r.status);

    // English
    await nav(`/dich-vu/${SLUG}?lang=en`, 300);
    s = await state();
    check('EN: English name, card titles and form labels', s.title === 'Robotics Training & Competition Coaching for Students' && s.cardTitles.join('|') === RT.cards.map((c) => c.titleEn).join('|')
      && s.labels[0] === 'You are *' && s.labels[3] === 'Current class *', { title: s.title, cards: s.cardTitles, labels: s.labels });

    // Phone width: nothing wider than the screen
    await b.viewport(390, 844);
    await nav(`/dich-vu/${SLUG}?lang=vi`, 300);
    s = await state();
    check('390 px: nothing wider than the screen', !s.wide && s.overflow === 0, { wide: s.wide, overflow: s.overflow });
    await shot('dao-tao-robotics-390', true);
    await b.viewport(1280, 900);
    await nav('about:blank', 0);
  });
});
