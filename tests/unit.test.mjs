// Unit tests: the small helpers in lib/ on their own (no browser, no database)
import { check, result } from './lib/check.mjs';
import { appRequire, ROOT } from './lib/index.mjs';

const { isValidEmail, isValidPhone, isNonEmpty } = appRequire('./lib/validators.js');
const { escapeHtml, excerpt, slugify, parseContacts, toPlainText } = appRequire('./lib/text.js');
const { isStaff, canDeleteUser, canChangeRole } = appRequire('./lib/roles.js');
const { levelFromSchool, projectLevel, groupProjectsByLevel } = appRequire('./lib/project-levels.js');

// validators
check('email: a normal address is valid', isValidEmail('an.nguyen@truong.edu.vn'));
check('email: missing @ / domain / spaces are refused', !isValidEmail('an.nguyen') && !isValidEmail('an@') && !isValidEmail('an @a.vn') && !isValidEmail(''));
check('phone: Vietnamese and international formats are valid', isValidPhone('0901 234 567') && isValidPhone('+84 90-123-4567') && isValidPhone('(024) 3999 8888'));
check('phone: too short, letters or too long are refused', !isValidPhone('12345') && !isValidPhone('09abc12345') && !isValidPhone('0'.repeat(21)));
check('non-empty: spaces only count as empty', !isNonEmpty('   ') && !isNonEmpty('') && isNonEmpty(' a '));

// text
check('escapeHtml turns markup characters into plain text', escapeHtml('<b a="1">&\'') === '&lt;b a=&quot;1&quot;&gt;&amp;&#39;');
check('slugify: Vietnamese letters, đ and symbols', slugify('Đối tác: Kidscode Education (KC)') === 'doi-tac-kidscode-education-kc');
check('slugify: at most 80 characters, no dash at the end', slugify('a b '.repeat(60)).length <= 80 && !slugify('a b '.repeat(60)).endsWith('-'));
check('excerpt: cut at a word with …', (() => { const e = excerpt('Một hai ba bốn năm sáu bảy tám chín mười '.repeat(5), 40); return e.endsWith('…') && e.length <= 41 && !/\s…$/.test(e); })());
check('excerpt: short text unchanged', excerpt('Ngắn gọn.') === 'Ngắn gọn.');
check('toPlainText removes markup', !/</.test(toPlainText('<p>Xin <b>chào</b></p>')));
const contacts = parseContacts('Điện thoại: 0901 234 567\nEmail: info@mtg.vn\nFax: 024 3999 8888\nWebsite: https://mtg.vn', 'en');
check('contacts: phone → tel:, email → mailto:, fax stays text, label translated', contacts[0].href === 'tel:0901234567' && contacts[0].label === 'Phone' && contacts[1].href === 'mailto:info@mtg.vn' && contacts[2].href === null && contacts[3].href === 'https://mtg.vn', contacts);

// roles
const owner = { _id: 1, role: 'owner' }; const owner2 = { _id: 2, role: 'owner' }; const admin = { _id: 3, role: 'admin' }; const admin2 = { _id: 4, role: 'admin' }; const cust = { _id: 5, role: 'customer' };
check('staff = owner or admin', isStaff('owner') && isStaff('admin') && !isStaff('customer') && !isStaff(undefined));
check('owner deletes admins and customers, never owners or self', canDeleteUser(owner, admin) && canDeleteUser(owner, cust) && !canDeleteUser(owner, owner2) && !canDeleteUser(owner, owner));
check('admin deletes customers only', canDeleteUser(admin, cust) && !canDeleteUser(admin, admin2) && !canDeleteUser(admin, owner) && !canDeleteUser(admin, admin));
check('customer deletes nobody', !canDeleteUser(cust, { _id: 6, role: 'customer' }));
check('only an owner changes roles, never an owner\'s or their own', canChangeRole(owner, admin) && canChangeRole(owner, cust) && !canChangeRole(owner, owner2) && !canChangeRole(owner, owner) && !canChangeRole(admin, cust));

// project school levels
check('school level from the name', levelFromSchool('THCS Cầu Giấy') === 'thcs' && levelFromSchool('Trường Trung học phổ thông Kim Liên') === 'thpt' && levelFromSchool('Đại học Bách khoa') === 'dai-hoc' && levelFromSchool('') === 'khac');
check('a level chosen in the admin wins over the name', projectLevel({ level: 'thpt', schoolName: 'THCS A' }) === 'thpt' && projectLevel({ level: 'x', schoolName: 'THCS A' }) === 'thcs');
const groups = groupProjectsByLevel([{ schoolName: 'THCS A' }, { schoolName: 'THPT B' }]);
check('groups in level order; only the levels that have projects (no empty Đại học, no empty Khác)', groups.map((g) => g.key).join() === 'thcs,thpt' && groups[0].items.length === 1);
check('an empty level comes back once a project is at that level', groupProjectsByLevel([{ schoolName: 'Đại học Bách khoa' }, { schoolName: '' }]).map((g) => g.key).join() === 'dai-hoc,khac');

// TRUST_PROXY from .env (text) → what Express expects
const { parseTrustProxy } = appRequire('./lib/trust-proxy.js');
check('TRUST_PROXY empty or missing → not set', parseTrustProxy('') === undefined && parseTrustProxy('  ') === undefined && parseTrustProxy(undefined) === undefined);
check('TRUST_PROXY "1", "2" → number of proxies', parseTrustProxy('1') === 1 && parseTrustProxy(' 2 ') === 2);
check('TRUST_PROXY "true" / "false" → true / false', parseTrustProxy('true') === true && parseTrustProxy('false') === false);
check('TRUST_PROXY names and address lists stay as text', parseTrustProxy('loopback') === 'loopback' && parseTrustProxy('10.0.0.0/8, 127.0.0.1') === '10.0.0.0/8, 127.0.0.1');
{
  // Through Express itself: TRUST_PROXY=1 trusts the proxy in front, so its "this visit is HTTPS" is believed
  const express = appRequire('express');
  const app = express();
  app.set('trust proxy', parseTrustProxy('1'));
  const fn = app.get('trust proxy fn');
  check('Express with TRUST_PROXY=1 trusts the host\'s proxy (it didn\'t when given the text "1")', fn('127.0.0.1', 0) === true && fn('::1', 0) === true);
}

// Login secret (lib/session-secret.js)
const { resolveSessionSecret, PLACEHOLDER } = appRequire('./lib/session-secret.js');
const strong = 'x'.repeat(40);
check('production: no secret → refuses to start', !!resolveSessionSecret({ NODE_ENV: 'production' }).error);
check('production: the .env.example value → refuses to start', !!resolveSessionSecret({ NODE_ENV: 'production', SESSION_SECRET: PLACEHOLDER }).error);
check('production: shorter than 32 characters → refuses to start', /too short/.test(resolveSessionSecret({ NODE_ENV: 'production', SESSION_SECRET: 'abc123' }).error || ''));
check('production: 32+ characters → used as given', resolveSessionSecret({ NODE_ENV: 'production', SESSION_SECRET: strong }).secret === strong);
{
  const a = resolveSessionSecret({}); const b = resolveSessionSecret({});
  check('own computer without a secret: a random one each start, with a warning (never a value from the code)', a.secret && a.secret !== b.secret && a.secret.length >= 64 && !!a.warning && !/mtglobal-dev-secret/.test(a.secret));
  check('own computer with a secret: used as given', resolveSessionSecret({ SESSION_SECRET: 'abc' }).secret === 'abc');
}

// Login attempt limit: lock arithmetic (lib/login-throttle.js; the counting itself is checked through the site in accounts.test.mjs)
const lt = appRequire('./lib/login-throttle.js');
check('login limit: 5 per account, 30 per address, 15 minutes', lt.LIMITS.email === 5 && lt.LIMITS.ip === 30 && lt.WINDOW_MS === 900000 && lt.LOCK_MS === 900000);
check('login limit: minutes left on a lock (rounded up), 0 when free or expired', lt.minutesLeft({ lockedUntil: new Date(Date.now() + 61000) }) === 2 && lt.minutesLeft({ lockedUntil: new Date(Date.now() - 1000) }) === 0 && lt.minutesLeft(null) === 0 && lt.minutesLeft({ lockedUntil: null }) === 0);
check('login limit: keys are case-insensitive', lt.keyFor('email', ' An@Truong.VN ') === 'email:an@truong.vn');

// Cloudinary uploads without the old package (lib/cloudinary-storage.js), with a stand-in for Cloudinary
{
  const { cloudinaryStorage } = appRequire('./lib/cloudinary-storage.js');
  const { Readable, Writable } = await import('node:stream');
  const calls = { upload: null, destroyed: null, bytes: 0 };
  const uploader = {
    upload_stream(options, done) {
      calls.upload = options;
      return new Writable({ write(chunk, enc, cb) { calls.bytes += chunk.length; cb(); }, final(cb) { cb(); done(null, { secure_url: 'https://res.cloudinary.com/demo/image/upload/abc.jpg', public_id: 'mtglobal/images/abc', bytes: calls.bytes, resource_type: 'image' }); } });
    },
    destroy(id, opts, cb) { calls.destroyed = [id, opts.resource_type]; cb(null); },
  };
  const storage = cloudinaryStorage({ uploader, params: () => ({ folder: 'mtglobal/images', resource_type: 'image', public_id: 'abc' }) });
  const stored = await new Promise((resolve, reject) => storage._handleFile({}, { stream: Readable.from([Buffer.alloc(1000, 1)]) }, (err, info) => (err ? reject(err) : resolve(info))));
  check('Cloudinary upload: streamed with the folder, type and name; file gets its https address', calls.upload.folder === 'mtglobal/images' && calls.bytes === 1000 && stored.path.startsWith('https://res.cloudinary.com/') && stored.filename === 'mtglobal/images/abc' && stored.size === 1000, { calls, stored });
  await new Promise((resolve) => storage._removeFile({}, stored, resolve));
  check('Cloudinary upload: a rejected file is deleted from Cloudinary again', calls.destroyed && calls.destroyed[0] === 'mtglobal/images/abc' && calls.destroyed[1] === 'image', calls.destroyed);
  let failed = null;
  const broken = cloudinaryStorage({ uploader: { upload_stream: (o, done) => new Writable({ write(c, e, cb) { cb(); }, final(cb) { cb(); done(new Error('Cloudinary down')); } }) }, params: () => ({}) });
  await new Promise((resolve) => broken._handleFile({}, { stream: Readable.from([Buffer.from('x')]) }, (err) => { failed = err; resolve(); }));
  check('Cloudinary upload: an error from Cloudinary reaches the form (no silent loss)', failed && failed.message === 'Cloudinary down');
}

// Speed: picture sizes (lib/picture.js), fingerprints and the joined style file (lib/assets.js)
{
  const { picture, resized } = appRequire('./lib/picture.js');
  const { WIDTHS } = appRequire('./lib/images.js');
  check('picture widths: only 320, 480, 800, 1200, 1600 are made', JSON.stringify(WIDTHS) === '[320,480,800,1200,1600]');
  const html = picture('/uploads/images/a.jpg', 'Phòng "STEM"', { sizes: '100vw' });
  check('picture(): a site photo gets srcset 480–1600, sizes, lazy loading and an escaped alt',
    html.includes('src="/uploads/images/a.jpg?w=800"') && html.includes('/uploads/images/a.jpg?w=480 480w') && html.includes('/uploads/images/a.jpg?w=1600 1600w') && html.includes('sizes="100vw"') && html.includes('loading="lazy"') && html.includes('alt="Phòng &quot;STEM&quot;"'), html);
  check('picture(): the first picture of a page is not lazy (fetchpriority high)', /fetchpriority="high"/.test(picture('/assets/x.png', '', { eager: true })) && !/loading=/.test(picture('/assets/x.png', '', { eager: true })));
  const cloud = picture('https://res.cloudinary.com/demo/image/upload/v1/mtglobal/images/abc.jpg', '');
  check('picture(): a Cloudinary photo gets Cloudinary\'s own resizing in its address', cloud.includes('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_480/v1/mtglobal/images/abc.jpg 480w'), cloud);
  check('picture(): icons, SVG, GIF and other sites stay plain; no picture → nothing', !/srcset/.test(picture('/images/logo.svg', '')) && !/srcset/.test(picture('https://lh3.googleusercontent.com/a/x=s256-c', '')) && picture('', 'x') === '' && resized(null, 320) === '');
  check('resized(): one address at a width (an unknown width becomes 800)', resized('/assets/a.jpg', 1600) === '/assets/a.jpg?w=1600' && resized('/assets/a.jpg', 999) === '/assets/a.jpg?w=800');

  const fs = await import('node:fs'); const path = await import('node:path'); const os = await import('node:os');
  const { createAssets, minify } = appRequire('./lib/assets.js');
  const a = createAssets({ production: false });
  const v1 = a.asset('/js/theme.js');
  check('asset(): a fingerprint of the content is added to the address', /^\/js\/theme\.js\?v=[0-9a-f]{10}$/.test(v1), v1);
  check('asset(): files outside public/ or missing stay unchanged', a.asset('/../server.js') === '/../server.js' && a.asset('/js/nope.js') === '/js/nope.js');
  const site = a.bundle('/css/site.css').text;
  const order = ['fonts', 'theme', 'base', 'layout', 'components', 'home', 'pages'].map((n) => site.indexOf(`/* ${n}.css */`));
  check('site.css joins fonts, theme, base, layout, components, home and pages, in that order', order.every((x, i) => x >= 0 && (i === 0 || x > order[i - 1])), order);
  check('admin-all.css adds admin.css after the website\'s styles', a.bundle('/css/admin-all.css').text.indexOf('/* admin.css */') > a.bundle('/css/admin-all.css').text.indexOf('/* pages.css */'));
  check('production minifying keeps the rules and drops comments and spaces', minify('/* x */ a > b ,  c { color : red ; }\n') === 'a>b,c{color : red}');
  // The fingerprint follows the content: a temporary file in public/js, changed, then removed
  void os;
  const tmp = path.join(appRequire.resolve('./server.js'), '..', 'public', 'js', `zz-fingerprint-${Date.now()}.js`);
  try {
    fs.writeFileSync(tmp, 'var a = 1;');
    const url = '/js/' + path.basename(tmp);
    const before = a.asset(url);
    fs.writeFileSync(tmp, 'var a = 2;');
    fs.utimesSync(tmp, new Date(), new Date(Date.now() + 5000));
    check('asset(): editing a file changes its fingerprint (so browsers fetch the new one)', before !== a.asset(url) && /\?v=/.test(before), [before, a.asset(url)]);
  } finally { try { fs.unlinkSync(tmp); } catch { /* gone */ } }
}

// Database down: pages answer at once with the 503 page (lib/db-guard.js; the real outage is measured by npm run qa -- --only 32)
{
  const { dbGuard, isDbUnavailable, RETRY_AFTER_SECONDS } = appRequire('./lib/db-guard.js');
  const run = (readyState) => {
    const out = { next: false, status: null, headers: {}, view: null };
    const res = { status(s) { out.status = s; return this; }, set(k, v) { out.headers[k] = v; return this; }, render(v) { out.view = v; } };
    dbGuard({ readyState })({}, res, () => { out.next = true; });
    return out;
  };
  check('database connected: the page is answered normally', run(1).next && run(1).status === null);
  const down = run(0); const reconnecting = run(2);
  check('database down or reconnecting: "temporarily unavailable" page at once (503, retry in 30 s, not cached)', !down.next && down.status === 503 && down.view === '503' && down.headers['Retry-After'] === '30' && down.headers['Cache-Control'] === 'no-store' && reconnecting.status === 503 && RETRY_AFTER_SECONDS === 30, down);
  const sel = new Error('Server selection timed out after 5000 ms'); sel.name = 'MongooseServerSelectionError';
  check('"database unreachable" errors get the 503 page; other errors keep the 500 page', isDbUnavailable(sel) && isDbUnavailable(new Error('Operation `users.findOne()` buffering timed out after 10000ms')) && !isDbUnavailable(new Error('Cannot read properties of undefined')) && !isDbUnavailable(null));
}

// Search engines: robots.txt and the sitemap (lib/sitemap.js; the live list is checked in nav.test.mjs and npm run qa)
{
  const { siteBase, robotsText, buildSitemap } = appRequire('./lib/sitemap.js');
  const req = { protocol: 'https', get: () => 'mtg.example' };
  check('site address: SITE_URL wins (slash at the end dropped); otherwise the visit\'s own address', siteBase(req, 'https://mtg.vn/') === 'https://mtg.vn' && siteBase(req, '') === 'https://mtg.example' && siteBase(req, 'not a url') === 'https://mtg.example');
  const robots = robotsText('https://mtg.vn');
  check('robots.txt: admin, account and profile pages are off limits; points to the sitemap', ['/admin', '/tai-khoan', '/ho-so'].every((p) => robots.includes(`Disallow: ${p}\n`)) && robots.includes('Sitemap: https://mtg.vn/sitemap.xml') && /^User-agent: \*/.test(robots), robots);
  const xml = buildSitemap('https://mtg.vn', [{ path: '/' }, { path: '/dich-vu/a&b', lastmod: new Date('2026-10-01T10:00:00Z') }]);
  check('sitemap: each page in Vietnamese and English, linked to each other (hreflang vi / en / x-default)',
    (xml.match(/<url>/g) || []).length === 4 && xml.includes('<loc>https://mtg.vn/?lang=en</loc>') && xml.includes('hreflang="en" href="https://mtg.vn/?lang=en"') && xml.includes('hreflang="x-default" href="https://mtg.vn/"'), xml);
  check('sitemap: last change date and escaped characters', xml.includes('<lastmod>2026-10-01</lastmod>') && xml.includes('/dich-vu/a&amp;b?lang=en') && !/a&b/.test(xml));
}

// Page description and link preview (lib/seo.js; the tags on real pages are checked in nav.test.mjs)
{
  const { pageMeta, DESCRIPTION_MAX } = appRequire('./lib/seo.js');
  const base = 'https://mtg.vn';
  const vi = pageMeta({ base, path: '/giai-phap/du-an', lang: 'vi', description: '<p>Phòng Lab <b>STEM</b> trọn gói</p>\n- cho trường học ở mọi cấp, từ THCS đến đại học', image: '/uploads/images/a.jpg' });
  check('preview: description is plain text on one line', vi.description === 'Phòng Lab STEM trọn gói cho trường học ở mọi cấp, từ THCS đến đại học', vi.description);
  check('preview: Vietnamese page → its own address, both languages as alternates, vi_VN', vi.url === 'https://mtg.vn/giai-phap/du-an' && vi.alternates.en === 'https://mtg.vn/giai-phap/du-an?lang=en' && vi.locale === 'vi_VN' && vi.altLocale === 'en_US');
  const en = pageMeta({ base, path: '/giai-phap/du-an', lang: 'en' });
  check('preview: English page → the ?lang=en address, en_US', en.url === 'https://mtg.vn/giai-phap/du-an?lang=en' && en.locale === 'en_US');
  check('preview: picture → its full 1200 px address', vi.image === 'https://mtg.vn/uploads/images/a.jpg?w=1200', vi.image);
  const long = pageMeta({ base, path: '/', description: 'Robot thông minh '.repeat(30) });
  check('preview: a long description is cut at a word, at most 160 characters', long.description.length <= DESCRIPTION_MAX + 1 && long.description.endsWith('…'), long.description.length);
  const none = pageMeta({ base, path: '/', description: '', fallbackDescription: 'Mô tả chung', image: '/uploads/images/logo.svg' });
  check('preview: no text → the site description; a picture a preview can\'t show (SVG) → the default picture', none.description === 'Mô tả chung' && none.image === 'https://mtg.vn/images/og-default.jpg?w=1200', none);
  const cloud = pageMeta({ base, path: '/', image: 'https://res.cloudinary.com/demo/image/upload/v1/x.jpg', type: 'article' });
  check('preview: Cloudinary picture stays absolute (resized by Cloudinary); news articles are "article"', cloud.image.startsWith('https://res.cloudinary.com/demo/image/upload/') && cloud.image.includes('w_1200') && cloud.type === 'article', cloud.image);

  // Use case 43: descriptions under 50 characters, titles over 65
  const line = 'Một dòng giới thiệu của trang, đủ dài để làm mô tả trên Google.';
  const fall = 'Mô tả chung của cả website';
  const pick = (description) => pageMeta({ base, path: '/', description, fallbackDescription: fall }).description;
  check('description: a short own text gives way to the banner line', pick(['Noi dung tin tuc', line]) === line, pick(['Noi dung tin tuc', line]));
  check('description: own text first when it is long enough', pick([line + ' Riêng.', 'Dòng khác của banner đủ dài để có thể làm một mô tả.']) === line + ' Riêng.');
  check('description: both too short → the site description, whatever its length', pick(['Ngắn', 'Cũng ngắn']) === fall);
  check('description: nothing given → the site description', pick(undefined) === fall && pick([false, '']) === fall);
  check('description: exactly 50 characters is enough, 49 is not', pick('x'.repeat(50)) === 'x'.repeat(50) && pick('x'.repeat(49)) === fall);

  const { searchTitle, TITLE_MAX } = appRequire('./lib/seo.js');
  const titleCases = [
    ['a short title stays as it is', 'Thiết bị - MTG', 'Thiết bị - MTG'],
    ['exactly 65 characters stays', `${'x'.repeat(59)} - MTG`, `${'x'.repeat(59)} - MTG`],
    ['too long: the final (…) goes, " - MTG" stays', 'Hệ thống kỹ thuật phòng học (điện, chiếu sáng, thông gió, điều hòa) - MTG', 'Hệ thống kỹ thuật phòng học - MTG'],
    ['still too long: " - MTG" goes too', 'VEX CTE Workcell – Robot công nghiệp cho giáo dục nghề nghiệp (từ 14 tuổi) - MTG', 'VEX CTE Workcell – Robot công nghiệp cho giáo dục nghề nghiệp'],
    ['English, fits exactly once the (…) is gone', 'VEX CTE Workcell – Industrial robotics for career education (ages 14+) - MTG', 'VEX CTE Workcell – Industrial robotics for career education - MTG'],
    ['a (…) in the middle stays', `Robot (mới) ${'x'.repeat(36)} cho trường học - MTG`, `Robot (mới) ${'x'.repeat(36)} cho trường học`],
    ['nothing given', undefined, ''],
  ];
  for (const [name, input, want] of titleCases) {
    const got = searchTitle(input);
    check(`title: ${name}`, got === want && got.length <= TITLE_MAX, got);
  }
  const cutTitle = searchTitle(`${'Robot thông minh '.repeat(8).trim()} - MTG`);
  check('title: no (…) and far too long → cut at a word, "…", " - MTG" kept', cutTitle.length <= TITLE_MAX && cutTitle.endsWith('… - MTG') && /(Robot|thông|minh)… - MTG$/.test(cutTitle), cutTitle);
  const onlyBrackets = searchTitle(`(${'x'.repeat(70)})`);
  check('title: a name that is all brackets is still cut, never left empty', onlyBrackets.length > 0 && onlyBrackets.length <= TITLE_MAX, onlyBrackets);
}

// Requests are deleted 24 months after their last change (lib/retention.js); a stand-in replaces the database call
{
  const QuoteRequest = appRequire('./models/QuoteRequest.js');
  const { REQUEST_KEEP_MONTHS, requestCutoff, deleteOldRequests } = appRequire('./lib/retention.js');
  const cut = requestCutoff(new Date('2026-10-22T10:00:00Z'));
  check('retention: requests are kept 24 months; the cut-off is the same day 24 months back', REQUEST_KEEP_MONTHS === 24 && cut.toISOString() === '2024-10-22T10:00:00.000Z', cut);
  const real = QuoteRequest.deleteMany;
  let asked = null;
  QuoteRequest.deleteMany = async (filter) => { asked = filter; return { deletedCount: 3 }; };
  try {
    const count = await deleteOldRequests(new Date('2026-10-22T10:00:00Z'));
    check('retention: deletes by last change (updatedAt) before the cut-off, and says how many', count === 3 && asked && asked.updatedAt && asked.updatedAt.$lt.toISOString() === '2024-10-22T10:00:00.000Z' && Object.keys(asked).length === 1, asked);
  } finally {
    QuoteRequest.deleteMany = real;
  }
}

// Personal photos stored on Cloudinary are deleted with the account (middleware/upload.js removeUpload)
{
  const { cloudinaryPublicId } = appRequire('./lib/cloudinary-storage.js');
  check('Cloudinary id: our photo address gives its id and type', JSON.stringify(cloudinaryPublicId('https://res.cloudinary.com/mtg/image/upload/v1712/mtglobal/images/4b1c-9f.jpg', 'mtg')) === JSON.stringify({ publicId: 'mtglobal/images/4b1c-9f', resourceType: 'image' }));
  check('Cloudinary id: another cloud, a folder that is not ours, a Google photo or a local file give nothing',
    cloudinaryPublicId('https://res.cloudinary.com/other/image/upload/v1/mtglobal/images/a.jpg', 'mtg') === null
    && cloudinaryPublicId('https://res.cloudinary.com/mtg/image/upload/v1/samples/a.jpg', 'mtg') === null
    && cloudinaryPublicId('https://lh3.googleusercontent.com/a/abc=s256-c', 'mtg') === null
    && cloudinaryPublicId('/uploads/images/a.jpg', 'mtg') === null && cloudinaryPublicId(null, 'mtg') === null);
}

// Photo order after an admin save (product / project / service photos dragged into place)
{
  const { orderMedia } = appRequire('./lib/media-order.js');
  const [a, b, c] = ['/a.jpg', '/b.jpg', '/c.jpg'];
  const eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  check('orderMedia: the order the form sent', eq(orderMedia([a, b, c], [c, a, b]), [c, a, b]));
  check('orderMedia: addresses not on the record, and repeats, are ignored', eq(orderMedia([a, b], ['https://evil.example/x.jpg', b, b, a]), [b, a]));
  check('orderMedia: photos the form left out stay, after the others, in their old order', eq(orderMedia([a, b, c], [c]), [c, a, b]));
  check('orderMedia: ticked photos are dropped; one value or none works too', eq(orderMedia([a, b, c], [c, b, a], [b]), [c, a]) && eq(orderMedia([a, b], b, a), [b]) && eq(orderMedia([a, b]), [a, b]) && eq(orderMedia(undefined, [a]), []));
}

// Visit counts are deleted with the same 24-month cut-off (lib/retention.js); a stand-in replaces the database call
{
  const PageView = appRequire('./models/PageView.js');
  const { deleteOldPageViews } = appRequire('./lib/retention.js');
  const real = PageView.deleteMany;
  let asked = null;
  PageView.deleteMany = async (filter) => { asked = filter; return { deletedCount: 2 }; };
  try {
    const count = await deleteOldPageViews(new Date('2026-10-22T10:00:00Z'));
    check('retention: visit counts of days before 2024-10-22 are deleted', count === 2 && asked && asked.day && asked.day.$lt === '2024-10-22', asked);
  } finally {
    PageView.deleteMany = real;
  }
}

// Which page views count (lib/page-views.js): public pages shown to a real browser, not staff, robots or the admin
{
  const { shouldCount, cleanPath, dayOf } = appRequire('./lib/page-views.js');
  const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
  const view = ({ method = 'GET', path = '/ve-mtg', status = 200, type = 'text/html; charset=utf-8', agent = CHROME, user = null, purpose = '' } = {}) => shouldCount(
    { method, path, user, get: (h) => ({ 'User-Agent': agent, 'Sec-Purpose': purpose })[h] || '' },
    { statusCode: status, get: () => type },
  );
  check('counted: a public page shown in a browser, to a visitor or a customer', view() && view({ user: { role: 'customer' } }));
  check('not counted: staff, the admin and account pages, errors and redirects, files, HEAD',
    !view({ user: { role: 'admin' } }) && !view({ user: { role: 'owner' } }) && !view({ path: '/admin/yeu-cau' }) && !view({ path: '/tai-khoan' }) && !view({ path: '/dang-nhap' })
    && !view({ status: 404 }) && !view({ status: 303 }) && !view({ type: 'application/json' }) && !view({ method: 'HEAD' }));
  check('not counted: search engines, link previews, headless browsers, scripts, prefetches',
    !view({ agent: 'Mozilla/5.0 (compatible; Googlebot/2.1)' }) && !view({ agent: 'facebookexternalhit/1.1' }) && !view({ agent: 'Mozilla/5.0 HeadlessChrome/130' }) && !view({ agent: 'curl/8.4' }) && !view({ agent: 'node' }) && !view({ purpose: 'prefetch' }));
  check('pages are counted by their address in small letters, without a trailing slash', cleanPath('/San-Pham/Robot-Cat-Co/') === '/san-pham/robot-cat-co' && cleanPath('/') === '/' && cleanPath('') === '/');
  check("the day is Vietnam's: 17:30 UTC on 30 Oct is already 31 Oct", dayOf(new Date('2026-10-30T17:30:00Z')) === '2026-10-31' && dayOf(new Date('2026-10-30T16:30:00Z')) === '2026-10-30');
}

// Chat button links (lib/chat-links.js): Zalo as digits, the Facebook page as its name (stored in contactInfo.messenger)
{
  const { cleanZalo, cleanFacebook, chatLinks } = appRequire('./lib/chat-links.js');
  check('Zalo: spaces, dots and + are dropped; too short or not a number → empty', cleanZalo('0912 345.678') === '0912345678' && cleanZalo('+84 912 345 678') === '84912345678' && cleanZalo('123') === '' && cleanZalo('abc') === '');
  check('Facebook page: a page name, an m.me or facebook.com link (with ?locale=…) all give the name; anything else → empty',
    cleanFacebook('mtg.vn') === 'mtg.vn' && cleanFacebook('https://m.me/mtg.vn') === 'mtg.vn' && cleanFacebook('https://www.facebook.com/mtg.vn/?ref=x') === 'mtg.vn'
    && cleanFacebook('https://www.facebook.com/MTGlobal.vn?locale=vi_VN') === 'MTGlobal.vn'
    && cleanFacebook('javascript:alert(1)') === '' && cleanFacebook('https://evil.example/x/y') === '' && cleanFacebook('') === '');
  check('chat links: only the filled ones, Zalo first, the Facebook page as a facebook.com link', JSON.stringify(chatLinks({ zalo: '0912345678', messenger: 'mtg.vn' })) === JSON.stringify([{ kind: 'zalo', url: 'https://zalo.me/0912345678' }, { kind: 'facebook', url: 'https://www.facebook.com/mtg.vn' }])
    && JSON.stringify(chatLinks({ messenger: 'mtg.vn' })) === JSON.stringify([{ kind: 'facebook', url: 'https://www.facebook.com/mtg.vn' }]) && chatLinks({}).length === 0 && chatLinks(undefined).length === 0);
}

// The sender's confirmation never carries what was typed into the form (lib/request-mail.js)
{
  const { senderMail, staffMail } = appRequire('./lib/request-mail.js');
  const request = { name: 'Visit evil.example now', email: 'x@example.com', phone: '', schoolOrCompany: 'Spam Co', message: 'Click http://evil.example', interestedIn: 'khac', details: [], createdAt: new Date('2026-10-30T03:00:00Z') };
  const mine = senderMail(request, { lang: 'vi', settings: { contactInfo: { phone: '1900 1234', email: 'info@mtg.vn' } }, base: 'https://mtg.vn' });
  check("confirmation: no name, school or message, only the category label, the time and the company's own contacts",
    !/evil|Spam/.test(mine.text + mine.subject) && mine.text.includes('"Khác"') && mine.text.includes('10:00 30/10/2026') && mine.text.includes('Điện thoại: 1900 1234') && mine.text.includes('Email: info@mtg.vn'), mine.text);
  const staff = staffMail({ ...request, name: 'An\r\nBcc: x@evil.example' }, { base: 'https://mtg.vn', user: null, changed: false });
  check("staff email: a line break typed in the name can't reach the subject line", !/[\r\n]/.test(staff.subject) && staff.subject.includes('An Bcc: x@evil.example'), staff.subject);
  check('confirmation HTML: no name, school or message either', !/evil|Spam/.test(mine.html) && mine.html.includes('1900 1234') && mine.html.includes('href="https://mtg.vn"'));
}

// One layout for every email (lib/mail-layout.js)
{
  const { renderMail } = appRequire('./lib/mail-layout.js');
  const { alertMail } = appRequire('./lib/error-log.js');
  const m = renderMail({ title: 'T', intro: ['Một', 'Hai'], fields: [['Tên', '<img src=x onerror=alert(1)>'], ['Trống', ''], ['Không có', null], ['Số', 0]],
    block: { label: 'Nội dung', text: 'a\n"b" & c' }, button: { label: 'Mở', url: 'https://mtg.vn/a?x=1&y="2"' }, notes: ['ghi chú', ''], footer: 'cuối', siteUrl: 'https://mtg.vn' });
  check('layout: typed values are escaped, never HTML', !m.html.includes('<img') && m.html.includes('&lt;img src=x onerror=alert(1)&gt;') && m.html.includes('a<br>&quot;b&quot; &amp; c') && m.html.includes('href="https://mtg.vn/a?x=1&amp;y=&quot;2&quot;"'));
  check('layout: empty details are left out, 0 is kept', !m.html.includes('Trống') && !m.html.includes('Không có') && m.text.includes('Số: 0') && !m.text.includes('Trống'));
  check('layout: the text copy has the same parts in the same order',
    m.text === ['Một', '', 'Hai', '', 'Tên: <img src=x onerror=alert(1)>', 'Số: 0', '', 'Nội dung:', 'a\n"b" & c', '', 'Mở: https://mtg.vn/a?x=1&y="2"', '', 'ghi chú', '', '--', 'cuối', 'https://mtg.vn'].join('\n'), m.text);
  const twice = [renderMail({ title: 'T', notes: 'n' }), renderMail({ title: 'T', notes: 'n' })];
  const tail = (h) => h.slice(h.lastIndexOf('</table>'));
  check("layout: two identical emails still end differently in HTML (Gmail doesn't trim the end), same text copy",
    tail(twice[0].html) !== tail(twice[1].html) && twice[0].text === twice[1].text && /<div style="display:none[^"]*" aria-hidden="true">[0-9a-z]{16,}<\/div>\s*<\/body>/.test(twice[0].html));
  const two = renderMail({ buttons: [{ label: 'A <b>', url: 'https://x/a' }, { label: 'B', url: 'https://x/b?c=1&d=2', tone: 'ok' }, { label: 'none', url: '' }] });
  check('layout: buttons side by side (escaped, the green one, an empty one left out), one text line each',
    two.html.includes('>A &lt;b&gt;</a><a href="https://x/b?c=1&amp;d=2"') && two.html.includes('background:#1e7b34') && !two.html.includes('>none<')
    && two.text === ['', 'A <b>: https://x/a', 'B: https://x/b?c=1&d=2'].join('\n'), two.text);
  const bare = renderMail({ intro: 'Một', notes: 'ghi chú' });
  check('layout: no footer given → no footer row and no "--" line', bare.text === 'Một\n\nghi chú' && !bare.html.includes('border-top:1px solid #e2e8f0;font-size:12px'), bare.text);
  const { staffMail, pageName } = appRequire('./lib/request-mail.js');
  const named = staffMail({ name: 'An', message: 'x', interestedIn: 'khac', sourcePage: '/san-pham/robot-cat-co', createdAt: new Date() }, { base: 'https://mtg.vn', pageName: 'Sản phẩm/Robot cắt cỏ' });
  const unnamed = staffMail({ name: 'An', message: 'x', interestedIn: 'khac', sourcePage: '/khac', createdAt: new Date() }, { base: 'https://mtg.vn' });
  check('staff email: "Gửi từ trang" shows the page name, else the address', named.text.includes('Gửi từ trang: Sản phẩm/Robot cắt cỏ\n') && unnamed.text.includes('Gửi từ trang: /khac\n'));
  check('page names without the database: Liên hệ, and "(không rõ)" for none', (await pageName('/lien-he')) === 'Liên hệ' && (await pageName('')) === '(không rõ)');
  const alert = alertMail({ name: 'Error', message: 'Boom\r\nBcc: x@evil.example <b>', where: 'GET /x', status: 500, count: 2, firstAt: new Date('2026-11-01T01:00:00Z') }, { base: 'https://mtg.vn', at: new Date('2026-11-02T01:00:00Z'), account: '' });
  check('error alert: one-line subject, escaped HTML, no empty "Tài khoản" for a background job, first time seen in Vietnam time',
    !/[\r\n]/.test(alert.subject) && alert.html.includes('Boom<br>Bcc: x@evil.example &lt;b&gt;') && !alert.text.includes('Tài khoản') && alert.text.includes('Lần đầu gặp: 08:00:00 1/11/2026') && alert.text.includes('Mã trạng thái: 500'), alert.text);
}

// Staff two-step login codes (lib/two-factor.js)
{
  const tf = appRequire('./lib/two-factor.js');
  const { canResetTwoStep } = appRequire('./lib/roles.js');
  // RFC 6238 Appendix B (HMAC-SHA1, 8 digits, key "12345678901234567890")
  const rfcKey = Buffer.from('12345678901234567890');
  const rfc = [[59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'], [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130']];
  const got = rfc.map(([s]) => tf.codeFor(rfcKey, Math.floor(s / 30), { digits: 8 }));
  check('TOTP: the 6 official RFC 6238 test values', rfc.every(([, want], i) => got[i] === want), got);
  check('Base32: RFC 4648 example and round trip', tf.base32Encode(Buffer.from('foobar')) === 'MZXW6YTBOI' && tf.base32Decode('mzxw 6ytb oi').toString() === 'foobar');
  const secret = tf.newSecret();
  check('a new app key: 32 Base32 letters (160 bits), different each time', /^[A-Z2-7]{32}$/.test(secret) && secret !== tf.newSecret(), secret);
  const now = Date.UTC(2026, 9, 31, 8, 0, 15);
  const at = (ms) => tf.codeFor(tf.base32Decode(secret), tf.stepAt(ms));
  const ok = tf.checkCode(secret, at(now), { now, allowReuse: false });
  check('the current code is accepted, also typed with a space ("123 456")', ok.ok && tf.checkCode(secret, at(now).replace(/^(\d{3})/, '$1 '), { now, allowReuse: false }).ok);
  check('a phone clock 30 s off still works; 90 s off does not', tf.checkCode(secret, at(now - 30000), { now, allowReuse: false }).ok && tf.checkCode(secret, at(now + 30000), { now, allowReuse: false }).ok
    && !tf.checkCode(secret, at(now - 90000), { now, allowReuse: false }).ok);
  const behind = tf.checkCode(secret, at(now - 90000), { now, allowReuse: false });
  const ahead = tf.checkCode(secret, at(now + 90000), { now, allowReuse: false });
  check('a code from 90 s earlier or later: refused, and the gap is told (phone behind −90, ahead +90)', !behind.ok && behind.offBy === -90 && !ahead.ok && ahead.offBy === 90, { behind, ahead });
  const far = tf.checkCode(secret, at(now + 11 * 60000), { now, allowReuse: false });
  check('a code from more than 10 minutes away: just wrong (no clock hint)', !far.ok && far.offBy === undefined || [-1, 0, 1].some((d) => at(now + d * 30000) === at(now + 11 * 60000)), far);
  check('the 10-minute hint never accepts a code', [2, 5, 20].every((n) => !tf.checkCode(secret, at(now + n * 30000), { now, allowReuse: true }).ok));
  const again = tf.checkCode(secret, at(now), { now, lastStep: ok.step, allowReuse: false });
  check('a code already used is refused (and said so); an older one too', !again.ok && again.reused && !tf.checkCode(secret, at(now - 30000), { now, lastStep: ok.step, allowReuse: false }).ok);
  check('the next code after a used one is accepted', tf.checkCode(secret, at(now + 30000), { now: now + 30000, lastStep: ok.step, allowReuse: false }).ok);
  const wrong = at(now).replace(/^\d/, (d) => String((Number(d) + 1) % 10));
  check('a wrong code is refused', !tf.checkCode(secret, wrong, { now, allowReuse: false }).ok || [at(now - 30000), at(now + 30000)].includes(wrong));
  check('… and letters, 5 digits, empty', !tf.checkCode(secret, 'abcdef', { now }).ok && !tf.checkCode(secret, '12345', { now }).ok && !tf.checkCode(secret, '', { now }).ok);
  check('code reuse is allowed only on a test server (TWO_STEP_TEST_REUSE=1), never with NODE_ENV=production',
    tf.reuseAllowed({ TWO_STEP_TEST_REUSE: '1' }) && !tf.reuseAllowed({ TWO_STEP_TEST_REUSE: '1', NODE_ENV: 'production' }) && !tf.reuseAllowed({}));
  tf.init('a'.repeat(40));
  const sealed = tf.seal(secret);
  check('the stored key is locked: not readable, opens back, a changed copy is refused', !sealed.includes(secret) && tf.open(sealed) === secret && tf.open(sealed.slice(0, -2) + 'xx') === null && tf.open('plain') === null);
  tf.init('b'.repeat(40));
  check('after SESSION_SECRET changes, the old key can\'t be opened (staff set up again)', tf.open(sealed) === null && !tf.isEnabled({ twoFactor: { secret: sealed, enabledAt: new Date() } }));
  tf.init('a'.repeat(40));
  const { codes, hashes } = tf.newBackupCodes();
  check('10 backup codes like "abcd-2345", all different, stored only as hashes', codes.length === 10 && new Set(codes).size === 10 && codes.every((c) => /^[a-z2-9]{4}-[a-z2-9]{4}$/.test(c)) && hashes.every((h, i) => /^[0-9a-f]{64}$/.test(h) && !h.includes(codes[i])), codes);
  check('a backup code is found with or without the dash, in capitals or with spaces; others are not', tf.findBackup(hashes, codes[4]) === 4 && tf.findBackup(hashes, codes[4].replace('-', '').toUpperCase()) === 4
    && tf.findBackup(hashes, ` ${codes[4].replace('-', ' ')} `) === 4 && tf.findBackup(hashes, 'zzzz-zzzz') === -1 && tf.findBackup(hashes, '123456') === -1);
  check('the QR address names MTG and the email, with the key', tf.otpauthUri('an@mtg.vn', secret) === `otpauth://totp/MTG%3Aan%40mtg.vn?secret=${secret}&issuer=MTG&algorithm=SHA1&digits=6&period=30`);
  const withTwoStep = { ...admin, twoFactor: { enabledAt: new Date() } };
  check('"Đặt lại 2 bước": an owner, for an admin with it on; never an owner, a customer, oneself or by an admin',
    canResetTwoStep(owner, withTwoStep) && !canResetTwoStep(owner, admin) && !canResetTwoStep(owner, { ...owner2, twoFactor: { enabledAt: new Date() } })
    && !canResetTwoStep(admin2, withTwoStep) && !canResetTwoStep({ ...admin, role: 'owner' }, withTwoStep) && !canResetTwoStep(owner, { ...cust, twoFactor: { enabledAt: new Date() } }));
}

// Trang chủ's data kept in memory (lib/memo-cache.js)
{
  const { memo, clearMemo, homeCacheSeconds } = appRequire('./lib/memo-cache.js');
  check('memory time: 60 s on the live server, off elsewhere, HOME_CACHE_SECONDS wins',
    homeCacheSeconds({ NODE_ENV: 'production' }) === 60 && homeCacheSeconds({}) === 0 && homeCacheSeconds({ NODE_ENV: 'production', HOME_CACHE_SECONDS: '0' }) === 0
    && homeCacheSeconds({ HOME_CACHE_SECONDS: '30' }) === 30 && homeCacheSeconds({ HOME_CACHE_SECONDS: 'abc' }) === 0);
  let reads = 0;
  const load = () => { reads += 1; return new Promise((r) => setTimeout(() => r(reads), 20)); };
  clearMemo();
  const [a, b] = await Promise.all([memo('u1', 60, load), memo('u1', 60, load)]);
  check('two visits at the same moment share one read', reads === 1 && a === 1 && b === 1, { reads, a, b });
  check('a fresh value is reused', (await memo('u1', 60, load)) === 1 && reads === 1);
  clearMemo();
  check('after clearMemo the next visit reads again', (await memo('u1', 60, load)) === 2 && reads === 2);
  await memo('u2', 0.05, load);
  await new Promise((r) => setTimeout(r, 80));
  check('an expired value is read again', (await memo('u2', 0.05, load)) === 4 && reads === 4, reads);
  check('0 seconds: every visit reads', (await memo('u3', 0, load)) === 5 && (await memo('u3', 0, load)) === 6);
  let fail = true;
  const flaky = async () => { if (fail) { fail = false; throw new Error('db down'); } return 'ok'; };
  const first = await memo('u4', 60, flaky).catch((e) => e.message);
  check('a failed read is not kept: the next visit tries again', first === 'db down' && (await memo('u4', 60, flaky)) === 'ok');
  clearMemo();
}

// Minified scripts (lib/assets.js)
{
  const fs = await import('node:fs');
  const vm = await import('node:vm');
  const { createAssets, minifyJs, JS_FILES } = appRequire('./lib/assets.js');
  for (const url of JS_FILES) {
    const src = fs.readFileSync(new URL(`../public${url}`, import.meta.url), 'utf8');
    const min = await minifyJs(src);
    let parses = true;
    try { new vm.Script(min); } catch { parses = false; }
    check(`${url}: minified, still valid JavaScript, at most 60% of the size`, parses && min.length <= src.length * 0.6, { from: src.length, to: min.length });
  }
  // A route call with fake req/res: what it sends, or whether it hands over to express.static (next)
  const call = (route, url, query = {}) => new Promise((resolve) => {
    const res = { headers: {}, type() { return this; }, set(k, v) { this.headers[k] = v; return this; }, status() { return this; },
      end() { resolve({ sent: '' }); }, send(body) { resolve({ sent: body, headers: this.headers }); } };
    route({ path: url, query, fresh: false }, res, () => resolve({ next: true }));
  });
  const on = createAssets({ production: false, minifyScripts: true });
  const sent = await call(on.scriptRoute, '/js/main.js');
  check('minifying on: main.js is sent minified, browsers re-check it on a test computer', !!sent.sent && sent.sent.length < 60000 && sent.headers['Cache-Control'] === 'no-cache', sent.headers);
  check('minifying on: other files go on to express.static', (await call(on.scriptRoute, '/js/nope.js')).next && (await call(on.scriptRoute, '/css/site.css')).next);
  const off = createAssets({ production: false, minifyScripts: false });
  check('minifying off: main.js is sent as written', (await call(off.scriptRoute, '/js/main.js')).next);
  const live = createAssets({ production: true });
  const hash = live.asset('/js/main.js').split('v=')[1];
  check('live server: minified by default, kept a year with its fingerprint', (await call(live.scriptRoute, '/js/main.js', { v: hash })).headers['Cache-Control'].includes('31536000'));
  const broken = createAssets({ production: false, minifyScripts: true, minifier: async () => { throw new Error('test'); } });
  const origError = console.error; console.error = () => {};
  const fallback = await call(broken.scriptRoute, '/js/theme.js');
  console.error = origError;
  check('minifying fails: the original file is sent instead (express.static)', fallback.next === true);
}

// Form posts from another website (lib/same-origin.js)
{
  const { crossSiteReason } = appRequire('./lib/same-origin.js');
  const req = (method, headers, host = 'mtg.vn') => ({ method, protocol: 'http', get: (n) => ({ host, ...headers })[n.toLowerCase()] });
  check('GET from anywhere is fine (links from other sites)', crossSiteReason(req('GET', { origin: 'https://evil.example' })) === '');
  check('POST with this site\'s Origin: fine, also https behind a proxy that reports http', crossSiteReason(req('POST', { origin: 'http://mtg.vn' })) === '' && crossSiteReason(req('POST', { origin: 'https://mtg.vn' })) === '');
  check('POST from another site, a look-alike host or Origin "null": refused', !!crossSiteReason(req('POST', { origin: 'https://evil.example' })) && !!crossSiteReason(req('POST', { origin: 'https://mtg.vn.evil.example' })) && !!crossSiteReason(req('POST', { origin: 'null' })));
  check('no Origin: the Referer decides; neither: fine (not a browser on a hostile page)', !!crossSiteReason(req('POST', { referer: 'https://evil.example/x' })) && crossSiteReason(req('POST', { referer: 'https://mtg.vn/lien-he' })) === '' && crossSiteReason(req('POST', {})) === '');
  check('SITE_URL counts as this site (the request came in on another host name)', crossSiteReason(req('POST', { origin: 'https://www.mtg.vn' }, 'internal:3000'), 'https://www.mtg.vn') === '' && !!crossSiteReason(req('POST', { origin: 'https://www.mtg.vn' }, 'internal:3000')));
}

// Structured data for Google (lib/structured-data.js)
{
  const { structuredData, jsonForScript } = appRequire('./lib/structured-data.js');
  const vi = appRequire('./locales/vi.json');
  const t = (k) => k.split('.').reduce((o, x) => (o ? o[x] : undefined), vi) || k;
  const base = 'https://mtg.vn';
  const settings = { logo: '/uploads/logo.png', contactInfo: { address: 'Số 1, Mễ Trì, Hà Nội', phone: '0901 234 567', email: 'info@mtg.vn', zalo: '0901234567', messenger: 'mtg.vn' } };
  const [org] = structuredData({ base, path: '/', lang: 'vi', t, settings, pageTitle: 'MTG - Smart Solutions for Life' });
  check('Trang chủ: an Organization with name, legal name, address link, logo, phone, email, address and chat links',
    org['@type'] === 'Organization' && org.legalName === 'Công ty TNHH Công nghệ Mễ Trì Global' && org.url === 'https://mtg.vn/' && org.logo === 'https://mtg.vn/uploads/logo.png'
    && org.telephone === '0901 234 567' && org.email === 'info@mtg.vn' && org.address.streetAddress === 'Số 1, Mễ Trì, Hà Nội' && org.address.addressCountry === 'VN'
    && org.sameAs.includes('https://zalo.me/0901234567') && org.sameAs.includes('https://www.facebook.com/mtg.vn'), org);
  const bare = structuredData({ base, path: '/', lang: 'vi', t, settings: {}, pageTitle: '' })[0];
  const [org2] = structuredData({ base, path: '/', lang: 'vi', t, settings: { contactInfo: { phone: '0988460556 - 0333601279' } }, pageTitle: '' });
  check('… two phone numbers in the box: telephone is a list of both', JSON.stringify(org2.telephone) === '["0988460556","0333601279"]', org2.telephone);
  check('… empty company fields are left out, and the MTG logo is used when none is uploaded', !('telephone' in bare) && !('address' in bare) && !('sameAs' in bare) && bare.logo === 'https://mtg.vn/images/mtg-logo-transparent.png', bare);
  const [crumbs] = structuredData({ base, path: '/giai-phap/du-an/abc', lang: 'vi', t, settings, pageTitle: 'Lab STEM THCS Cầu Giấy - MTG' });
  const names = crumbs.itemListElement.map((x) => x.name);
  check('a project page: Trang chủ › Giải pháp › Dự án tham khảo › the project (without " - MTG")', crumbs['@type'] === 'BreadcrumbList' && JSON.stringify(names) === JSON.stringify(['Trang chủ', 'Giải pháp', 'Dự án tham khảo', 'Lab STEM THCS Cầu Giấy'])
    && crumbs.itemListElement[2].item === 'https://mtg.vn/giai-phap/du-an' && crumbs.itemListElement.every((x, i) => x.position === i + 1), names);
  const [en] = structuredData({ base, path: '/tin-tuc/x', lang: 'en', t: (k) => k, settings, pageTitle: 'News item - MTG' });
  check('English pages link the English addresses (?lang=en)', en.itemListElement.every((x) => x.item.endsWith('?lang=en')), en.itemListElement.map((x) => x.item));
  check('noindex pages (account, errors) get no structured data', structuredData({ base, path: '/ho-so', lang: 'vi', t, settings, pageTitle: 'Hồ sơ - MTG', noindex: true }).length === 0);
  check('JSON-LD can\'t end its <script> early ("</script>" in a company name)', !jsonForScript({ name: '</script><script>alert(1)</script>' }).includes('</script>'));
}

// ---- Live server: missing settings, how long the settings stay in memory, stopping cleanly ----
{
  const { productionWarnings } = appRequire('./lib/production-checks.js');
  const { settingsCacheSeconds } = appRequire('./lib/settings.js');
  const { gracefulStop, stopOnSignals } = appRequire('./lib/graceful-stop.js');
  const http = await import('node:http');
  const { EventEmitter } = await import('node:events');

  check('no warnings off the live server', productionWarnings({}).length === 0);
  const complete = { NODE_ENV: 'production', TRUST_PROXY: '1', SESSION_COOKIE_SECURE: 'true', SITE_URL: 'https://mtg.vn', MONGO_URI: 'mongodb+srv://u:p@c.mongodb.net/mtglobal_db?retryWrites=true', CLOUDINARY_CLOUD_NAME: 'x', CLOUDINARY_API_KEY: 'k', CLOUDINARY_API_SECRET: 's', SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: '465', SMTP_USER: 'u@gmail.com', SMTP_PASS: 'p', SMTP_FROM: 'MTG <u@gmail.com>', ALERT_EMAIL_TO: 'a@example.com, b@example.com', GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's', GOOGLE_REDIRECT_URL: 'https://mtg.vn/dang-nhap/google/callback' };
  check('no warnings with everything set', productionWarnings(complete).length === 0, productionWarnings(complete));
  for (const key of ['TRUST_PROXY', 'SESSION_COOKIE_SECURE', 'SITE_URL', 'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'ALERT_EMAIL_TO', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']) {
    const got = productionWarnings({ ...complete, [key]: '' });
    check(`a warning when ${key} is blank`, got.length >= 1, got);
  }
  check('a Secure cookie without TRUST_PROXY gets its own warning', productionWarnings({ ...complete, TRUST_PROXY: '' }).some((w) => w.includes('logging in fails')));
  // Values the site would quietly misread (the demo's SITE_URL once read https://mtglobal=demo.onrender.com)
  const warnsAbout = (patch, words) => { const got = productionWarnings({ ...complete, ...patch }); return { ok: got.some((w) => words.every((x) => w.includes(x))), got }; };
  const quiet = (patch) => productionWarnings({ ...complete, ...patch });
  for (const [label, url, words] of [
    ['a "=" in the host', 'https://mtglobal=demo.onrender.com', ['mtglobal=demo.onrender.com', 'not a valid host name']],
    ['an underscore in the host', 'https://mtg_vn.com', ['not a valid host name']],
    ['a host without a dot', 'https://mtgvn', ['not a valid host name']],
    ['a space', 'https://mtg.vn /', ['holds a space']],
    ['no https://', 'mtg.vn', ['not a web address']],
    ['another scheme', 'ftp://mtg.vn', ['instead of https://']],
    ['http:// on a real address', 'http://mtg.vn', ['https://mtg.vn']],
    ['a page after the address', 'https://mtg.vn/trang-chu', ['without a page']],
    ['a "?" after the address', 'https://mtg.vn/?lang=vi', ['without a page']],
  ]) { const r = warnsAbout({ SITE_URL: url }, ['SITE_URL', ...words]); check(`SITE_URL with ${label} is named`, r.ok, r.got); }
  check('SITE_URL with a slash at the end, or http://localhost for a trial on this computer, is fine', quiet({ SITE_URL: 'https://mtg.vn/' }).length === 0 && quiet({ SITE_URL: 'http://localhost:3003', GOOGLE_REDIRECT_URL: '' }).length === 0, [quiet({ SITE_URL: 'https://mtg.vn/' }), quiet({ SITE_URL: 'http://localhost:3003', GOOGLE_REDIRECT_URL: '' })]);
  const hideTrue = warnsAbout({ HIDE_FROM_SEARCH: 'true' }, ['HIDE_FROM_SEARCH is "true"', 'NOT hidden']);
  check('HIDE_FROM_SEARCH=true (not 1) is named: the site is not hidden', hideTrue.ok, hideTrue.got);
  check('… HIDE_FROM_SEARCH=1 and no setting are not called mistakes', !quiet({ HIDE_FROM_SEARCH: '1' }).some((w) => w.includes('NOT hidden')) && !quiet({}).some((w) => w.includes('HIDE_FROM_SEARCH')));
  for (const [value, bad] of [['yes', true], ['on', true], ['1', false], ['2', false], ['true', false], ['loopback, 10.0.0.0/8', false], ['127.0.0.1', false]]) {
    check(`TRUST_PROXY="${value}" ${bad ? 'is' : 'is not'} called a typo`, quiet({ TRUST_PROXY: value }).some((w) => w.includes('does not understand')) === bad, quiet({ TRUST_PROXY: value }));
  }
  const secureWord = warnsAbout({ SESSION_COOKIE_SECURE: 'True' }, ['"True"', 'exact word true']);
  check('SESSION_COOKIE_SECURE=True names the value and the exact word', secureWord.ok, secureWord.got);
  const halfCloud = warnsAbout({ CLOUDINARY_API_SECRET: '' }, ['CLOUDINARY_API_SECRET', 'local disk']);
  check('Cloudinary with its name but no secret is named: uploads go to the disk', halfCloud.ok, halfCloud.got);
  const noHost = warnsAbout({ SMTP_HOST: '' }, ['SMTP_HOST', 'no emails']);
  check('an email account without SMTP_HOST is named: no emails', noHost.ok, noHost.got);
  check('… and with no email account at all, the old message stays', quiet({ SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' }).some((w) => w.startsWith('SMTP_USER / SMTP_PASS are not set')));
  const badPort = warnsAbout({ SMTP_PORT: '465a' }, ['SMTP_PORT', 'not a number']);
  check('SMTP_PORT that is not a number is named', badPort.ok, badPort.got);
  const gmailFrom = warnsAbout({ SMTP_FROM: 'MTG <other@gmail.com>' }, ['other@gmail.com', 'u@gmail.com']);
  check('Gmail with SMTP_FROM another address than SMTP_USER is named', gmailFrom.ok, gmailFrom.got);
  check('… another mail host may send from another address', quiet({ SMTP_HOST: 'mail.mtg.vn', SMTP_FROM: 'info@mtg.vn' }).length === 0, quiet({ SMTP_HOST: 'mail.mtg.vn', SMTP_FROM: 'info@mtg.vn' }));
  const badAlert = warnsAbout({ ALERT_EMAIL_TO: 'a@example.com, mtg.ltd68' }, ['"mtg.ltd68"', 'not an email address']);
  check('ALERT_EMAIL_TO with something that is not an email address is named', badAlert.ok, badAlert.got);
  const oneGoogle = warnsAbout({ GOOGLE_CLIENT_SECRET: '' }, ['Only GOOGLE_CLIENT_ID', 'stays hidden']);
  check('only one of the two Google keys is named: the button stays hidden', oneGoogle.ok, oneGoogle.got);
  check('… no Google keys at all is not a mistake (the button is simply off)', quiet({ GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', GOOGLE_REDIRECT_URL: '' }).length === 0);
  const googleElsewhere = warnsAbout({ GOOGLE_REDIRECT_URL: 'https://localhost:3001/dang-nhap/google/callback' }, ['localhost:3001', 'mtg.vn', '/dang-nhap/google/callback']);
  check('a Google return address on another host than SITE_URL is named', googleElsewhere.ok, googleElsewhere.got);
  for (const [label, uri, words] of [
    ['no database name', 'mongodb+srv://u:p@c.mongodb.net/?retryWrites=true', ['names no database', '"test"']],
    ['no database name and no slash', 'mongodb://h1:27017,h2:27017?replicaSet=rs0', ['names no database']],
    ['another kind of address', 'https://c.mongodb.net/mtglobal_db', ['does not start with mongodb://']],
  ]) { const r = warnsAbout({ MONGO_URI: uri }, ['MONGO_URI', ...words]); check(`MONGO_URI with ${label} is named`, r.ok, r.got); }
  check('… the long Atlas form with a database name is fine', quiet({ MONGO_URI: 'mongodb://h1:27017,h2:27017,h3:27017/mtglobal_demo?tls=true&replicaSet=atlas-x&authSource=admin' }).length === 0);
  check('none of this is checked off the live server', productionWarnings({ SITE_URL: 'https://mtglobal=demo', HIDE_FROM_SEARCH: 'true', TRUST_PROXY: 'yes' }).length === 0);

  check('settings memory: 60 s on the live server', settingsCacheSeconds({ NODE_ENV: 'production' }) === 60);
  check('… until the next save on a test computer', settingsCacheSeconds({}) === Infinity);
  check('… SETTINGS_CACHE_SECONDS chooses another time', settingsCacheSeconds({ NODE_ENV: 'production', SETTINGS_CACHE_SECONDS: '5' }) === 5);
  check('… a wrong value keeps the default', settingsCacheSeconds({ NODE_ENV: 'production', SETTINGS_CACHE_SECONDS: 'abc' }) === 60 && settingsCacheSeconds({ NODE_ENV: 'production', SETTINGS_CACHE_SECONDS: '0' }) === 60);

  // A real small server with a slow page: the visit being answered must finish
  const exited = () => { let done; const seen = new Promise((resolve) => { done = resolve; }); return { seen, exit: done }; };
  const listening = (handler) => new Promise((resolve) => { const s = http.createServer(handler); s.listen(0, () => resolve(s)); });
  {
    const server = await listening((req, res) => setTimeout(() => res.end('finished'), 300));
    const { seen, exit } = exited();
    let dbClosed = false;
    const stop = gracefulStop({ server, closeDb: async () => { dbClosed = true; }, exit });
    const visit = fetch(`http://localhost:${server.address().port}/`).then((r) => r.text());
    await new Promise((resolve) => setTimeout(resolve, 100));
    stop();
    stop(); // a second signal changes nothing
    check('a stop lets the visit in progress finish', (await visit) === 'finished');
    check('… exits with 0', (await seen) === 0);
    check('… and closes the database', dbClosed);
  }
  {
    const server = await listening(() => {}); // never answers
    const { seen, exit } = exited();
    const stop = gracefulStop({ server, timeoutMs: 150, exit });
    fetch(`http://localhost:${server.address().port}/`).catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 100));
    stop();
    check('a visit that hangs can\'t block the stop: the time limit ends it with 1', (await seen) === 1);
    server.closeAllConnections();
  }
  {
    const proc = new EventEmitter();
    let calls = 0;
    stopOnSignals(() => { calls += 1; }, proc);
    proc.emit('SIGTERM');
    check('SIGTERM stops the site', calls === 1);
    const pm2 = Object.assign(new EventEmitter(), { send() {} });
    let pm2Calls = 0;
    stopOnSignals(() => { pm2Calls += 1; }, pm2);
    pm2.emit('message', 'something else');
    pm2.emit('message', 'shutdown');
    check('PM2\'s "shutdown" message stops it; other messages don\'t', pm2Calls === 1);
  }
}

// ---- Hỗ trợ's starter answers follow the password rule ----
{
  const { DEFAULT_HELP_ITEMS } = appRequire('./lib/help-topics.js');
  const { PASSWORD_MIN } = appRequire('./lib/passwords.js');
  const mentions = DEFAULT_HELP_ITEMS.flatMap((item) => [item.answerVi, item.answerEn]).filter((text) => /(tối thiểu|at least) \d+ (ký tự|characters)/.test(text));
  check('starter answers that mention the password length exist', mentions.length === 4, mentions.length);
  check('… and all give the real minimum', mentions.every((text) => text.includes(`tối thiểu ${PASSWORD_MIN} ký tự`) || text.includes(`at least ${PASSWORD_MIN} characters`)));
}

// ---- "Quên mật khẩu": when the link can be sent, and where it points ----
{
  const reset = appRequire('./lib/password-reset.js');
  const smtp = { SMTP_HOST: 'h', SMTP_USER: 'u', SMTP_PASS: 'p' };
  check('no email account: no link can be sent', !reset.canSend({}));
  check('a test computer with email: it can', reset.canSend(smtp));
  check('live server without SITE_URL: it can not', !reset.canSend({ ...smtp, NODE_ENV: 'production' }));
  check('… nor with a SITE_URL that is no address', !reset.canSend({ ...smtp, NODE_ENV: 'production', SITE_URL: 'mtg.vn' }));
  check('live server with SITE_URL: it can', reset.canSend({ ...smtp, NODE_ENV: 'production', SITE_URL: 'https://mtg.vn' }));
  const forged = { protocol: 'http', get: () => 'evil.example' };
  check('the link uses SITE_URL, not the address the request claims', reset.resetLink(forged, 'abc', { SITE_URL: 'https://mtg.vn/' }) === 'https://mtg.vn/dat-lai-mat-khau/abc');
  const vi = reset.resetMail({ link: 'https://mtg.vn/x', lang: 'vi' });
  const en = reset.resetMail({ link: 'https://mtg.vn/x', lang: 'en' });
  check('the email holds the link and its time limit, VI + EN', vi.text.includes('https://mtg.vn/x') && vi.text.includes('60 phút') && en.text.includes('60 minutes'));
  check('a token is stored as its hash', reset.hashToken('abc') !== 'abc' && reset.hashToken('abc').length === 64);
}

// The map on Liên hệ (lib/map-embed.js): only a Google Maps embed address is kept
{
  const { cleanMapEmbed } = appRequire('./lib/map-embed.js');
  const url = 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3724!2d105.8!3d21.0!2m3!1f0!2f0!3f0';
  const code = `<iframe src="${url.replace(/&/g, '&amp;')}" width="600" height="450" style="border:0;" allowfullscreen="" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`;
  check('map: the embed address is kept as it is', cleanMapEmbed(url) === url, cleanMapEmbed(url));
  check('map: the whole "Embed a map" code gives its address (&amp; undone)', cleanMapEmbed(code) === url && cleanMapEmbed(`  ${code}\n`) === url, cleanMapEmbed(code));
  check('map: & inside the address survives', cleanMapEmbed(`<iframe src="https://www.google.com/maps/embed?pb=a&amp;hl=vi">`) === 'https://www.google.com/maps/embed?pb=a&hl=vi');
  check('map: empty, spaces or nothing → ""', cleanMapEmbed('') === '' && cleanMapEmbed('   ') === '' && cleanMapEmbed(undefined) === '' && cleanMapEmbed(null) === '');
  check('map: a normal Google Maps link (not an embed) is refused', cleanMapEmbed('https://maps.app.goo.gl/abc123') === '' && cleanMapEmbed('https://www.google.com/maps/place/Hà+Nội') === '');
  check('map: other websites are refused, also look-alikes', ['https://evil.example/maps/embed?pb=1', 'https://www.google.com.evil.example/maps/embed?pb=1', 'https://google.com/maps/embed?pb=1',
    'https://www.google.com@evil.example/maps/embed', 'https://user:pw@www.google.com/maps/embed?pb=1', 'https://www.google.com:8443/maps/embed?pb=1'].every((u) => cleanMapEmbed(u) === ''));
  check('map: http, javascript: and data: are refused', cleanMapEmbed('http://www.google.com/maps/embed?pb=1') === '' && cleanMapEmbed('javascript:alert(1)') === '' && cleanMapEmbed('data:text/html,<p>x</p>') === '');
  check('map: other markup, or an iframe of another site, is refused', cleanMapEmbed('<script src="https://www.google.com/maps/embed?pb=1"></script>') === '' && cleanMapEmbed('<iframe src="https://evil.example/x"></iframe>') === '');
  check('map: an address that is far too long is refused', cleanMapEmbed(url + 'a'.repeat(3000)) === '');

  // Về MTG: Google's map of the written address when no map is pasted
  const { addressMapEmbed, directionsUrl, mapFor } = appRequire('./lib/map-embed.js');
  const ADDR = 'Số 4A, ngõ 148 Hoàng Ngân, Phường Yên Hòa, Thành phố Hà Nội, Việt Nam';
  const am = addressMapEmbed(ADDR);
  const amUrl = new URL(am);
  check('address map: Google\'s own embed on www.google.com, the address encoded whole (commas, Vietnamese letters), Vietnamese by default',
    amUrl.origin === 'https://www.google.com' && amUrl.pathname === '/maps' && amUrl.searchParams.get('q') === ADDR && amUrl.searchParams.get('output') === 'embed' && amUrl.searchParams.get('hl') === 'vi' && !/[ ,]/.test(am), am);
  check('address map: English page → English map; spaces and line breaks tidied', new URL(addressMapEmbed('  Số 4A,\n  Hà Nội ', 'en')).searchParams.get('q') === 'Số 4A, Hà Nội' && addressMapEmbed('x', 'en').includes('hl=en'));
  check('address map: no address → none', addressMapEmbed('') === '' && addressMapEmbed('   ') === '' && addressMapEmbed(null) === '' && directionsUrl('') === '');
  check('address map: markup or a link typed as the address stays plain text inside Google\'s address', (() => { const u = new URL(addressMapEmbed('"><script>x</script> https://evil.example')); return u.origin === 'https://www.google.com' && u.searchParams.get('q') === '"><script>x</script> https://evil.example'; })());
  const dir = new URL(directionsUrl(ADDR));
  check('"Open in Google Maps": a Google Maps search of the address', dir.origin === 'https://www.google.com' && dir.pathname === '/maps/search/' && dir.searchParams.get('api') === '1' && dir.searchParams.get('query') === ADDR);
  check('mapFor: the pasted embed wins; else the address map; else none; a bad pasted value falls back to the address',
    mapFor({ address: ADDR, mapEmbedUrl: url }) === url && mapFor({ address: ADDR }) === am && mapFor({}) === '' && mapFor(null) === ''
    && mapFor({ address: ADDR, mapEmbedUrl: 'https://evil.example/maps/embed' }) === am);
}

// The tax code in the legal texts (lib/privacy-policy.js, lib/terms-of-use.js)
{
  const { defaultPolicy, registrationText } = appRequire('./lib/privacy-policy.js');
  const { defaultTerms } = appRequire('./lib/terms-of-use.js');
  const none = { contactInfo: { address: 'Số 4A' } };
  const withCode = { contactInfo: { address: 'Số 4A', taxCode: '0109876543', registration: 'do Sở KH&ĐT TP. Hà Nội cấp ngày 01/01/2020.' } };
  check('tax code: none set → no line, no "Mã số" anywhere', registrationText({}, 'vi') === '' && !defaultPolicy('vi', none).includes('Mã số') && !defaultTerms('en', none).includes('registration no.'));
  check('tax code: shown after the address in the privacy policy (VI) and terms (EN), the ending dot not doubled',
    defaultPolicy('vi', withCode).includes('Địa chỉ: Số 4A. Mã số doanh nghiệp: 0109876543, do Sở KH&ĐT TP. Hà Nội cấp ngày 01/01/2020. Liên hệ')
    && defaultTerms('en', withCode).includes('Số 4A. Business registration no.: 0109876543, do Sở KH&ĐT TP. Hà Nội cấp ngày 01/01/2020. Contact:'));
  check('tax code without "issued by": just the number', registrationText({ taxCode: '0109876543' }, 'en') === ' Business registration no.: 0109876543.');
  // Về MTG shows a Google map whenever an address is set; Liên hệ once a map is pasted (lib/map-embed.js)
  check('privacy policy: Google Maps named for Về MTG once an address is set, for Liên hệ too once a map is pasted; never without either',
    !defaultPolicy('vi', { contactInfo: {} }).includes('Google Maps')
    && defaultPolicy('vi', none).includes('trang Về MTG có bản đồ do Google Maps hiển thị')
    && defaultPolicy('en', none).includes('open the About page, whose map is shown by Google Maps')
    && defaultPolicy('vi', { contactInfo: { address: 'Số 4A', mapEmbedUrl: 'https://www.google.com/maps/embed?pb=1' } }).includes('trang Về MTG hoặc Liên hệ có bản đồ do Google Maps hiển thị'));
}

// The company phone box with one or more numbers (lib/text.js phoneList)
{
  const { phoneList } = appRequire('./lib/text.js');
  const two = phoneList('0988460556 - 0333601279');
  check('phones: "0988460556 - 0333601279" → two numbers, each with its own call address', two.length === 2 && two[0].text === '0988460556' && two[0].tel === '0988460556' && two[1].tel === '0333601279', two);
  check('phones: a dash inside one number keeps it one number (and a leading + stays)', phoneList('024-3999-8888').length === 1 && phoneList('+84 90-123-4567')[0].tel === '+84901234567');
  check('phones: commas and slashes also separate numbers', phoneList('0901 234 567, 0912 000 111').length === 2 && phoneList('1900 1234 / 0988 111 222')[1].tel === '0988111222');
  check('phones: empty box → no numbers', [null, '', ' - '].every((v) => phoneList(v).length === 0));
}

// Trang chủ's large picture: the uploaded one, else the built-in photo (lib/home-domains.js)
{
  const { homeHeroImage, DEFAULT_HOME_HERO } = appRequire('./lib/home-domains.js');
  check('home hero: an uploaded picture wins', homeHeroImage({ heroImages: { home: '/uploads/images/x.jpg' } }) === '/uploads/images/x.jpg');
  check('home hero: nothing uploaded (or no settings) → the built-in photo', DEFAULT_HOME_HERO === '/assets/home/hero-vex-iq.jpg'
    && [null, {}, { heroImages: {} }, { heroImages: { home: null } }, { heroImages: { home: '' } }].every((s) => homeHeroImage(s) === DEFAULT_HOME_HERO));
}

// Service editor "Thẻ nội dung" and block headings (lib/service-content.js parseServiceSections)
{
  const { parseServiceSections, LIMITS, DU_HOC_CONTENT } = appRequire('./lib/service-content.js');
  const { CARD_ICONS } = appRequire('./models/Service.js');
  const t = (key, vars) => key + (vars ? ' ' + JSON.stringify(vars) : '');
  const parse = (body) => parseServiceSections(body, t);
  const none = parse({});
  check('service cards: a form without the cards panel leaves cards and headings out (the saved ones stay)',
    !('cards' in none.data) && !['cardsTitleVi', 'cardsTitleEn', 'stepsTitleVi', 'stepsTitleEn'].some((k) => k in none.data) && none.errors.length === 0, Object.keys(none.data));
  const ok = parse({ cardsPosted: '1', cardTitleVi: ['A', 'B', ''], cardTitleEn: ['', 'Bee', ''], cardItemsVi: ['- một\r\n✓ hai\n\n• ba', '', ''], cardItemsEn: ['', 'x', ''], cardIcon: ['trophy', 'bad', 'cpu'] });
  check('service cards: rows read in order, "- " / "✓ " / "• " dropped, empty lines and rows skipped, unknown icon → tick',
    JSON.stringify(ok.data.cards) === JSON.stringify([{ titleVi: 'A', titleEn: '', itemsVi: ['một', 'hai', 'ba'], itemsEn: [], icon: 'trophy' }, { titleVi: 'B', titleEn: 'Bee', itemsVi: [], itemsEn: ['x'], icon: 'check-circle' }]) && ok.errors.length === 0, ok);
  check('service cards: a panel with no rows means "no cards" (all removed)', JSON.stringify(parse({ cardsPosted: '1' }).data.cards) === '[]');
  const noTitle = parse({ cardsPosted: '1', cardTitleVi: '', cardItemsVi: 'x' });
  check('service cards: a card with a list but no title is refused, on the cards tab', noTitle.errors.length === 1 && noTitle.errors[0].tab === 'cards' && noTitle.errors[0].text.startsWith('admin.services.errCardTitle'), noTitle.errors);
  const many = parse({ cardsPosted: '1', cardTitleVi: Array(LIMITS.cards + 1).fill('t'), cardItemsVi: ['l\n'.repeat(LIMITS.cardItems + 1)] });
  check(`service cards: at most ${LIMITS.cards} cards and ${LIMITS.cardItems} lines a list`, many.errors.some((e) => e.text.startsWith('admin.services.errTooManyCards')) && many.errors.some((e) => e.text.startsWith('admin.services.errTooManyCardItems')), many.errors);
  const odd = parse({ cardsPosted: '1', cardTitleVi: { x: 'y' }, cardsTitleVi: ['  Đầu  ', 'hai'], stepsTitleEn: { a: 'b' }, stepsTitleVi: 'x'.repeat(LIMITS.heading + 1) });
  check('service headings: trimmed, a repeated field keeps its first value, an object becomes empty, too long is refused',
    odd.data.cardsTitleVi === 'Đầu' && odd.data.stepsTitleEn === '' && JSON.stringify(odd.data.cards) === '[]' && odd.errors.some((e) => e.tab === 'steps' && e.text.startsWith('admin.services.errHeadingTooLong')), odd);
  check('Tư vấn du học content: 5 cards with known icons and both languages, 5 steps, the three pictures in /assets',
    DU_HOC_CONTENT.cards.length === 5 && DU_HOC_CONTENT.cards.every((c) => CARD_ICONS.includes(c.icon) && c.titleVi && c.titleEn && c.itemsVi.length === c.itemsEn.length && c.itemsVi.length <= LIMITS.cardItems)
    && DU_HOC_CONTENT.steps.length === 5 && DU_HOC_CONTENT.steps.every((s) => s.titleVi && s.titleEn && s.textVi && s.textEn)
    && ['heroImage', 'heroImageEn', 'cardImage'].every((k) => DU_HOC_CONTENT[k].startsWith('/assets/dich-vu/du-hoc/')));
}

// Service editor "Chương trình": programmes with their own photos (lib/service-content.js parseServiceSections)
{
  const { parseServiceSections, LIMITS, TRAI_NGHIEM_CONTENT, STARTER_QUESTIONS } = appRequire('./lib/service-content.js');
  const { existsSync } = await import('node:fs');
  const t = (key, vars) => `${key} ${JSON.stringify(vars || {})}`;
  const photos = { abc: ['/a.jpg', '/b.jpg'], def: ['/c.jpg'] };
  const parse = (body) => parseServiceSections(body, t, { modulePhotos: (uid) => photos[uid] || [] });
  const rows = (list) => Object.fromEntries(['Uid', 'TabVi', 'TabEn', 'TitleVi', 'TitleEn', 'TextVi', 'TextEn'].map((f) => ['module' + f, list.map((r) => r[f] || '')]));

  check('programmes: not read unless the panel was sent (an older form keeps them)', !('modules' in parse({ moduleTitleVi: 'x' }).data));
  check('programmes: a panel with no rows means "no programmes"', JSON.stringify(parse({ modulesPosted: '1' }).data.modules) === '[]');
  const ok = parse({ modulesPosted: '1', ...rows([{ Uid: 'abc', TitleVi: ' A ', TextVi: 'x\r\n- y' }, { Uid: 'zz', TitleVi: '' }, { Uid: 'def', TabVi: 'Ngắn', TitleVi: 'B', TitleEn: 'Bee' }]) });
  check('programmes: rows in order with their photos, text kept as plain text, an empty row skipped',
    JSON.stringify(ok.data.modules) === JSON.stringify([
      { uid: 'abc', tabVi: '', tabEn: '', titleVi: 'A', titleEn: '', textVi: 'x\n- y', textEn: '', images: ['/a.jpg', '/b.jpg'] },
      { uid: 'def', tabVi: 'Ngắn', tabEn: '', titleVi: 'B', titleEn: 'Bee', textVi: '', textEn: '', images: ['/c.jpg'] }]) && ok.errors.length === 0, ok);
  const dup = parse({ modulesPosted: '1', ...rows([{ Uid: 'abc', TitleVi: 'A' }, { Uid: 'abc', TitleVi: 'A2' }, { Uid: 'Bad id!', TitleVi: 'C' }]) });
  check('programmes: a repeated or malformed id gets a new one, and no photos it doesn\'t own',
    dup.data.modules.length === 3 && new Set(dup.data.modules.map((m) => m.uid)).size === 3 && dup.data.modules[0].uid === 'abc'
      && dup.data.modules.slice(1).every((m) => /^[a-z0-9]{1,16}$/.test(m.uid) && m.images.length === 0), dup.data.modules);
  const noTitle = parse({ modulesPosted: '1', ...rows([{ Uid: 'abc' }]) });
  check('programmes: one with photos but no title is refused, on the "Chương trình" tab', noTitle.errors.length === 1 && noTitle.errors[0].tab === 'modules' && noTitle.errors[0].text.startsWith('admin.services.errModuleTitle'), noTitle.errors);
  const many = parse({ modulesPosted: '1', ...rows(Array.from({ length: LIMITS.modules + 1 }, (_, i) => ({ Uid: 'm' + i, TitleVi: 't' }))) });
  const lots = parseServiceSections({ modulesPosted: '1', ...rows([{ Uid: 'abc', TitleVi: 't', TabVi: 'x'.repeat(LIMITS.heading + 1) }]) }, t, { modulePhotos: () => Array(LIMITS.modulePhotos + 1).fill('/p.jpg') });
  check(`programmes: at most ${LIMITS.modules}, ${LIMITS.modulePhotos} photos each, a tab name of ${LIMITS.heading} characters`,
    many.errors.some((e) => e.text.startsWith('admin.services.errTooManyModules')) && lots.errors.some((e) => e.text.startsWith('admin.services.errTooManyModulePhotos'))
      && lots.errors.some((e) => e.text.startsWith('admin.services.errHeadingTooLong')), [many.errors, lots.errors]);
  const odd = parse({ modulesPosted: { x: 'y' }, moduleUid: { a: 'abc' }, moduleTitleVi: { a: 'b' }, modulesTitleVi: ['  Đầu  ', 'hai'] });
  check('programmes: objects instead of values are read as empty, a repeated heading keeps its first value', JSON.stringify(odd.data.modules) === '[]' && odd.data.modulesTitleVi === 'Đầu', odd);

  const all = TRAI_NGHIEM_CONTENT.modules.flatMap((m) => m.images).concat([TRAI_NGHIEM_CONTENT.heroImage, TRAI_NGHIEM_CONTENT.cardImage]);
  const modulePhotos = TRAI_NGHIEM_CONTENT.modules.flatMap((m) => m.images);
  check('Trải nghiệm STEM content: 3 programmes in both languages, 13 + 7 + 11 photos, no photo twice, banner from the NIC Hòa Lạc folder, every picture file shipped',
    TRAI_NGHIEM_CONTENT.modules.length === 3 && TRAI_NGHIEM_CONTENT.modules.every((m) => /^[a-z0-9]{1,16}$/.test(m.uid) && m.titleVi && m.titleEn && m.tabVi && m.tabEn && m.textVi && m.textEn)
      && TRAI_NGHIEM_CONTENT.modules.map((m) => m.images.length).join() === '13,7,11' && new Set(modulePhotos).size === modulePhotos.length
      && TRAI_NGHIEM_CONTENT.heroImage.includes('/robotics-ai-iot-nic-hoa-lac/') && all.every((p) => p.startsWith('/assets/dich-vu/trai-nghiem-stem/') && existsSync(`${ROOT}public${p}`)),
    all.filter((p) => !existsSync(`${ROOT}public${p}`)));
  check('Robotics programme: the customer\'s heading "Trải nghiệm Robotics AI, IoT tại NIC Hòa Lạc", IoT in its text in both languages',
    TRAI_NGHIEM_CONTENT.modules[0].titleVi === 'Trải nghiệm Robotics AI, IoT tại NIC Hòa Lạc' && /IoT/.test(TRAI_NGHIEM_CONTENT.modules[0].textVi) && /IoT/.test(TRAI_NGHIEM_CONTENT.modules[0].textEn),
    TRAI_NGHIEM_CONTENT.modules[0].titleVi);
  // Maker and Nông nghiệp say concretely what happens (equipment, where, ages), with a 5-line activity list like Robotics
  const [, maker, farmText] = TRAI_NGHIEM_CONTENT.modules;
  const listLines = (text, head) => { const part = text.split(`\n\n${head}\n`)[1] || ''; return part.split('\n').filter((l) => l.startsWith('- ')).length; };
  check('Maker text: UNIMAT machines brought to the school, ages named, 5 activities (VI + EN)',
    /UNIMAT/.test(maker.textVi) && /tại trường/.test(maker.textVi) && /mầm non/.test(maker.textVi) && /UNIMAT/.test(maker.textEn) && /school/.test(maker.textEn)
      && listLines(maker.textVi, 'Hoạt động') === 5 && listLines(maker.textEn, 'Activities') === 5, maker.textVi);
  check('Nông nghiệp thông minh IoT text: sensors, automatic watering, phone control, ages named, 5 activities (VI + EN)',
    /cảm biến/.test(farmText.textVi) && /tự động/.test(farmText.textVi) && /điện thoại/.test(farmText.textVi) && /mầm non/.test(farmText.textVi)
      && /sensors/.test(farmText.textEn) && /phone/.test(farmText.textEn) && listLines(farmText.textVi, 'Hoạt động') === 5 && listLines(farmText.textEn, 'Activities') === 5, farmText.textVi);
  const q = STARTER_QUESTIONS['trai-nghiem-stem'];
  check('Trải nghiệm STEM form: the programme (required), age, participants, province; choices in both languages',
    q.map((x) => x.key).join() === 'program,level,participants,province' && q[0].required && q[0].options.length === 4 && q.every((x) => x.type !== 'choice' || x.options.every((o) => o.vi && o.en)), q);

  // Đào tạo thi đấu Robotics cho học sinh: a student form within the editor's limits, the page's parts and pictures
  const { ROBOTICS_TRAINING_CONTENT: RT } = appRequire('./lib/service-content.js');
  const { QUESTION_TYPES, CARD_ICONS } = appRequire('./models/Service.js');
  const { INTERESTED_IN } = appRequire('./models/QuoteRequest.js');
  const rq = STARTER_QUESTIONS['dao-tao-thi-dau-robotics'];
  check('Robotics training form: 10 questions (the most a service allows), valid keys and types, both languages; name, class, sender and need required',
    rq.length === LIMITS.questions && new Set(rq.map((x) => x.key)).size === rq.length && rq.every((x) => /^[a-z0-9_-]{1,32}$/.test(x.key) && QUESTION_TYPES.includes(x.type) && x.labelVi && x.labelEn)
      && rq.every((x) => x.type !== 'choice' || (x.options.length <= LIMITS.options && x.options.every((o) => o.vi && o.en)))
      && rq.filter((x) => x.required).map((x) => x.key).join() === 'sender,student-name,grade,need'
      && rq.find((x) => x.key === 'grade').options.map((o) => o.vi).join() === ['Mầm non', ...Array.from({ length: 12 }, (_, i) => `Lớp ${i + 1}`)].join(), rq.map((x) => x.key));
  const rtPictures = [RT.heroImage, RT.cardImage, ...RT.gallery];
  check('Robotics training page: 4 level cards, 5 steps, 4 gallery photos, valid icons, every picture shipped, its topic on the request list',
    RT.cards.length === 4 && RT.cards.every((c) => CARD_ICONS.includes(c.icon) && c.titleVi && c.titleEn && c.itemsVi.length === c.itemsEn.length) && RT.steps.length === 5 && RT.gallery.length === 4
      && rtPictures.every((p) => p.startsWith('/assets/dich-vu/dao-tao-thi-dau-robotics/') && existsSync(`${ROOT}public${p}`)) && INTERESTED_IN.includes('dao-tao-thi-dau-robotics'),
    rtPictures.filter((p) => !existsSync(`${ROOT}public${p}`)));
  // The owner has no confirmed list of competitions (10 Dec 2026): the page names none, and only kits for mầm non / tiểu học
  const rtText = JSON.stringify({ RT, rq });
  check('Robotics training: no competition named (VRC, VIQRC, V5RC, World Championship, Worlds…), no VEX V5 or VEX AIM',
    !/VIQRC|V5RC|VRC|World Championship|Worlds|VEX V5|VEX AIM|VEX EXP/i.test(rtText) && /VEX 123/.test(rtText) && /VEX GO/.test(rtText) && /VEX IQ/.test(rtText));
}

{
  // "Dữ liệu của bạn": each request also lists the pages Chính sách bảo mật says are kept with it
  const { buildExport, toText } = appRequire('./lib/data-export.js');
  const { makeTranslator } = appRequire('./lib/i18n.js');
  const user = { name: 'A', email: 'a@example.com', role: 'customer', createdAt: new Date() };
  // longer than the value column, shorter than the 80-character page: it must move to its own line whole
  const longPath = '/tin-tuc/mot-bai-viet-dai-ve-phong-lab-stem-cho-truong';
  const base = { name: 'A', message: 'Xin chào', interestedIn: 'khac', status: 'moi', createdAt: new Date(), details: [] };
  const reqs = [{ ...base, sourcePage: '/lien-he', cameFrom: longPath }, { ...base, sourcePage: '', cameFrom: '' }];
  const rowsOf = (lang) => buildExport(user, reqs, { lang, t: makeTranslator(lang), siteBase: 'https://mtg.example' });
  const find = (rows, label) => (rows.find((r) => r[0] === label) || [])[1];
  const vi = rowsOf('vi');
  const items = vi.requests.items;
  check('data copy: a request lists "Gửi từ trang" and "Trang bạn xem trước đó" as full web addresses',
    find(items[0].rows, 'Gửi từ trang') === 'https://mtg.example/lien-he' && find(items[0].rows, 'Trang bạn xem trước đó') === 'https://mtg.example' + longPath, items[0] && items[0].rows);
  check('… a request without them gets neither line (no empty "—" rows)', !find(items[1].rows, 'Gửi từ trang') && !find(items[1].rows, 'Trang bạn xem trước đó'), items[1] && items[1].rows);
  const en = rowsOf('en');
  const enItems = en.requests.items;
  check('… in English: "Sent from page" and "Page you viewed before"', find(enItems[0].rows, 'Sent from page') === 'https://mtg.example/lien-he' && !!find(enItems[0].rows, 'Page you viewed before'), enItems[0] && enItems[0].rows);
  const txt = toText(vi).toString('utf8');
  check('… the text file keeps the long address whole on one line', txt.split(/\r?\n/).some((l) => l.trim() === 'https://mtg.example' + longPath || l.endsWith(' https://mtg.example' + longPath)), txt);
}

// ---- Demo copy (docs/demo-deploy.md): hidden from search engines, and what the content copy takes ----
{
  const { robotsText, hiddenFromSearch, noindexHeader } = appRequire('./lib/sitemap.js');
  const { productionWarnings } = appRequire('./lib/production-checks.js');
  check('hidden only with HIDE_FROM_SEARCH=1', hiddenFromSearch({ HIDE_FROM_SEARCH: '1' }) && !hiddenFromSearch({}) && !hiddenFromSearch({ HIDE_FROM_SEARCH: '0' }) && !hiddenFromSearch({ HIDE_FROM_SEARCH: 'true' }));
  const hiddenRobots = robotsText('https://demo.example', { hidden: true });
  check('hidden: robots.txt closes the whole site and names no sitemap', hiddenRobots === 'User-agent: *\nDisallow: /\n', hiddenRobots);
  const normalRobots = robotsText('https://mtg.vn', { hidden: false });
  check('… the real website keeps its robots.txt (admin pages out, sitemap named)', normalRobots.includes('Disallow: /admin\n') && !normalRobots.includes('Disallow: /\n') && normalRobots.includes('Sitemap: https://mtg.vn/sitemap.xml'), normalRobots);
  const headerOf = (hidden) => { const set = {}; let nexted = false; noindexHeader({ hidden })({}, { set: (k, v) => { set[k] = v; } }, () => { nexted = true; }); return { set, nexted }; };
  check('hidden: every answer says "X-Robots-Tag: noindex, nofollow"', headerOf(true).set['X-Robots-Tag'] === 'noindex, nofollow' && headerOf(true).nexted);
  check('… the real website sends no such header', Object.keys(headerOf(false).set).length === 0 && headerOf(false).nexted);
  const complete = { NODE_ENV: 'production', TRUST_PROXY: '1', SESSION_COOKIE_SECURE: 'true', SITE_URL: 'https://mtg.vn', MONGO_URI: 'mongodb+srv://u:p@c.mongodb.net/mtglobal_db?retryWrites=true', CLOUDINARY_CLOUD_NAME: 'x', CLOUDINARY_API_KEY: 'k', CLOUDINARY_API_SECRET: 's', SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: '465', SMTP_USER: 'u@gmail.com', SMTP_PASS: 'p', SMTP_FROM: 'MTG <u@gmail.com>', ALERT_EMAIL_TO: 'a@example.com, b@example.com', GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's', GOOGLE_REDIRECT_URL: 'https://mtg.vn/dang-nhap/google/callback' };
  check('the live server log says when the site is hidden from search engines', productionWarnings({ ...complete, HIDE_FROM_SEARCH: '1' }).some((w) => w.includes('HIDE_FROM_SEARCH=1')));

  const { COPIED, uploadPaths, looseUploadMentions, replaceUploads, cloudinaryOptions, cleanForDemo } = appRequire('./lib/demo-copy.js');
  check('demo copy: never accounts, requests, sessions, visits, error logs or login counts',
    ['users', 'quoterequests', 'sessions', 'pageviews', 'errorlogs', 'loginthrottles'].every((c) => !COPIED.includes(c)), COPIED);
  check('… but every kind of public content', ['products', 'projects', 'partners', 'services', 'solutionpages', 'helpitems', 'articles', 'sitesettings'].every((c) => COPIED.includes(c)), COPIED);
  const { ObjectId } = await import('mongodb');
  const id = new ObjectId();
  const when = new Date('2026-12-07T00:00:00Z');
  const doc = {
    _id: id, createdAt: when, logo: '/uploads/images/a.png', images: ['/uploads/images/b.jpg', '/assets/x.jpg'],
    banners: { home: { image: '/uploads/images/c.webp' } }, sections: [{ media: [{ src: '/uploads/videos/d.mp4' }] }],
    text: 'Xem ảnh /uploads/images/e.jpg ở đây', external: 'https://res.cloudinary.com/x/image/upload/y.jpg',
  };
  const found = [...uploadPaths(doc)].sort();
  check('demo copy: finds uploaded photos and videos anywhere in a record (lists, banners, page sections)', found.join() === '/uploads/images/a.png,/uploads/images/b.jpg,/uploads/images/c.webp,/uploads/videos/d.mp4', found);
  check('… a mention inside a longer text is listed to check by hand, not swapped', looseUploadMentions(doc).length === 1 && looseUploadMentions(doc)[0].startsWith('Xem ảnh'));
  const map = new Map([['/uploads/images/a.png', 'https://res.cloudinary.com/demo/image/upload/v1/mtglobal/images/a.png'], ['/uploads/videos/d.mp4', 'https://res.cloudinary.com/demo/video/upload/v1/mtglobal/videos/d.mp4']]);
  const out = replaceUploads(doc, map);
  check('… swaps each one for its Cloudinary address', out.logo === map.get('/uploads/images/a.png') && out.sections[0].media[0].src === map.get('/uploads/videos/d.mp4'));
  check('… keeps files it has no address for, built-in pictures and other addresses', out.images[0] === '/uploads/images/b.jpg' && out.images[1] === '/assets/x.jpg' && out.external === doc.external && out.text === doc.text);
  check('… keeps record ids and dates as they are', out._id === id && out.createdAt === when);
  check('… and leaves the original record untouched', doc.logo === '/uploads/images/a.png' && doc.sections[0].media[0].src === '/uploads/videos/d.mp4');
  const img = cloudinaryOptions('/uploads/images/9d29-ab.jpg');
  const vid = cloudinaryOptions('/uploads/videos/f86.mp4');
  const pdf = cloudinaryOptions('/uploads/documents/ho-so.pdf');
  check('… photos and videos go where the site\'s own uploads go (mtglobal/<folder>/<name>), never overwriting',
    img.folder === 'mtglobal/images' && img.public_id === '9d29-ab' && img.resource_type === 'image' && img.overwrite === false
    && vid.folder === 'mtglobal/videos' && vid.public_id === 'f86' && vid.resource_type === 'video', { img, vid });
  check('… other files (PDF) are plain files that keep their extension', pdf.resource_type === 'raw' && pdf.public_id === 'ho-so.pdf', pdf);
  // Found by the copy trial: the partner logos sit one folder deeper and were left out (broken logos on the demo)
  const logo = '/uploads/images/partners/vex-robotics.png';
  check('… a photo in a deeper folder (partner logos) is found and swapped too', uploadPaths({ logo }).has(logo) && looseUploadMentions({ logo }).length === 0);
  const logoOpts = cloudinaryOptions(logo);
  check('… it keeps the mtglobal/<folder>/<name> shape', logoOpts.folder === 'mtglobal/images' && logoOpts.public_id === 'partners-vex-robotics' && logoOpts.resource_type === 'image', logoOpts);
  const { cloudinaryPublicId } = appRequire('./lib/cloudinary-storage.js');
  check('… so the admin can still delete it from Cloudinary', !!cloudinaryPublicId(`https://res.cloudinary.com/demo/image/upload/v1/${logoOpts.folder}/${logoOpts.public_id}.png`, 'demo'));
  const settings = cleanForDemo('sitesettings', { requestEmails: ['staff@mtg.vn'], contactInfo: { phone: '0901' } });
  check('… the staff email list of Cài đặt chung is emptied; the company\'s public details stay', settings.requestEmails.length === 0 && settings.contactInfo.phone === '0901');
  check('… other records go as they are', cleanForDemo('products', doc) === doc);
}

process.exit(result() ? 1 : 0);
