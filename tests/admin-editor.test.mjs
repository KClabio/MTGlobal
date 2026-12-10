// Admin editors: sidebar mirrors the website menu; Giải pháp page editor (round-trip, uploads, validation, reset, display
// options); Cài đặt chung (banners, home hero, logo) + Thông tin công ty; content forms save plain text.
import { existsSync, unlinkSync, readFileSync, readdirSync } from 'node:fs';
import { suite, part, check, db, BASE, ROOT, appRequire, createUser, removeLater, restoreLater, stamp } from './lib/index.mjs';

const { BANNERS } = appRequire('./lib/banners.js');
const PUB = `${ROOT}public`;
const MARK = `ZZTEST-editor-${stamp}`;
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&#34;/g, '"');
const navOf = (html) => {
  const nav = html.slice(html.indexOf('<nav class="admin-nav">'), html.indexOf('</nav>', html.indexOf('<nav class="admin-nav">')));
  const groups = []; let cur = [null, []]; groups.push(cur);
  for (const m of nav.matchAll(/<span class="admin-nav-group">([^<]+)<\/span>|<a href="([^"]+)" class="([^"]*)"[^>]*>[\s\S]*?<span>([^<]+)<\/span>/g)) {
    if (m[1]) { cur = [decode(m[1]), []]; groups.push(cur); } else if (m[2] !== '/') cur[1].push({ href: m[2], active: m[3] === 'active', label: decode(m[4]) });
  }
  return groups;
};

await suite(async (b) => {
  const { send, ev, sleep } = b;
  const d = await db();
  const admin = await createUser('editor');
  const cust = await createUser('editor-cust', 'customer');
  const adminGet = (p) => fetch(BASE + p, { headers: { cookie: `connect.sid=${admin.sid}` }, redirect: 'manual' });
  const pub = async (p, lang = 'vi') => (await fetch(BASE + p, { headers: { cookie: `lang=${lang}` } })).text();
  const signIn = async () => { await b.login(admin.sid); await b.setCookie('adminLang', 'vi'); };
  const nav = (p) => b.nav(p, 400);
  // Sections, cards and banners slide open and shut: wait for any slide to end (at most 1.5 s) before acting or reading
  const settled = () => ev(`Promise.race([Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 1500))]).then(() => true)`);
  const click = async (sel) => { await settled(); return b.clickAt(sel); };
  const setVal = (selector, value) => ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  const setFiles = async (selector, files) => { const doc = await send('DOM.getDocument', { depth: -1 }); const n = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector }); await send('DOM.setFileInputFiles', { nodeId: n.nodeId, files }); };
  await send('DOM.enable');
  await restoreLater('solutionpages', {});
  await restoreLater('services', {});
  const settingsBackup = (await restoreLater('sitesettings', {}))[0];
  // Site settings are cached by the server: after putting the document back, one save of "Thông tin công ty" with the
  // original values makes the server read it again (otherwise it would keep showing the test logo/text).
  const restoreSettingsNow = async () => {
    await d.collection('sitesettings').replaceOne({ _id: settingsBackup._id }, settingsBackup);
    await reloadSettings();
  };
  // Saving "Thông tin công ty" with the original values: the server reads the settings document again
  const reloadSettings = async () => {
    const ci = settingsBackup.contactInfo || {};
    await fetch(BASE + '/admin/thong-tin-cong-ty', { method: 'POST', redirect: 'manual', headers: { cookie: `connect.sid=${admin.sid}` },
      body: new URLSearchParams({ companyProfile: settingsBackup.companyProfile || '', companyProfileEn: settingsBackup.companyProfileEn || '', address: ci.address || '', phone: ci.phone || '', email: ci.email || '', mapEmbedUrl: ci.mapEmbedUrl || '',
        privacyPolicy: settingsBackup.privacyPolicy || '', privacyPolicyEn: settingsBackup.privacyPolicyEn || '',
        termsOfUse: settingsBackup.termsOfUse || '', termsOfUseEn: settingsBackup.termsOfUseEn || '',
        taxCode: ci.taxCode || '', registration: ci.registration || '' }) });
  };
  removeLater('products', { nameVi: { $regex: '^' + MARK } });
  removeLater('projects', { titleVi: { $regex: '^' + MARK } });
  removeLater('articles', { titleVi: { $regex: '^' + MARK } });

  await part(b, 'sidebar and access', async () => {
    // "Dịch vụ": one link per service, in the admin's order (the drag list), like the website's Dịch vụ menu
    const services = await d.collection('services').find().sort({ order: 1, _id: 1 }).toArray();
    const svcNames = (lang) => services.map((s) => (lang === 'en' && s.titleEn) || s.titleVi);
    const EXPECTED_NAV = {
      vi: [[null, ['Tổng quan']], ['Robotics thông minh', ['Sản phẩm robot']], ['Giải pháp', ['Tư vấn, thiết kế & triển khai', 'Thiết bị, học liệu, Robot STEM', 'Workshop trải nghiệm STEM', 'Đào tạo STEM', 'Dự án tham khảo', 'Tập huấn & triển khai']], ['Dịch vụ', svcNames('vi')], ['Tin tức', ['Tin tức']], ['Về MTG & Liên hệ', ['Thông tin công ty', 'Đối tác đồng hành', 'Hỗ trợ']], ['Quản lý', ['Yêu cầu tư vấn', 'Người dùng', 'Cài đặt chung', 'Nhật ký lỗi']]],
      en: [[null, ['Overview']], ['Smart Robotics', ['Robot products']], ['Solutions', ['Consulting, design & deployment', 'Equipment, materials & STEM robots', 'Hands-on STEM workshops', 'STEM training', 'Reference projects', 'Training & rollout']], ['Services', svcNames('en')], ['News', ['News']], ['About & Contact', ['Company info', 'Partners', 'Help']], ['Management', ['Consultation requests', 'Users', 'General settings', 'Error log']]],
    };
    check('the three services are "Tư vấn du học", "Trải nghiệm STEM, Robotics & AI" and "Đào tạo thi đấu Robotics cho học sinh"', JSON.stringify([...svcNames('vi')].sort()) === JSON.stringify(['Trải nghiệm STEM, Robotics & AI', 'Tư vấn du học', 'Đào tạo thi đấu Robotics cho học sinh'].sort()), svcNames('vi'));
    // Each service link opens that service's editor, highlighted there alone; the editor links back to the list
    for (const s of services) {
      const href = `/admin/dich-vu/${s._id}/sua`;
      const html = await (await adminGet(href)).text();
      const items = navOf(html).flatMap(([, i]) => i);
      check(`menu "${s.titleVi}" → its editor, the only link highlighted, with "← Tất cả dịch vụ"`,
        items.some((i) => i.href === href && i.label === s.titleVi) && JSON.stringify(items.filter((i) => i.active).map((i) => i.href)) === JSON.stringify([href])
          && /<a class="btn btn-ghost" href="\/admin\/dich-vu" data-all-services><span aria-hidden="true">←<\/span> <span class="svc-bar-long">Tất cả dịch vụ<\/span><\/a>/.test(html), items.filter((i) => i.active));
    }
    const listHtml = await (await adminGet('/admin/dich-vu')).text();
    check('the services list still opens (drag order), with no menu link highlighted, and counts each service\'s programmes',
      /data-sortable="services"/.test(listHtml) && navOf(listHtml).flatMap(([, i]) => i).every((i) => !i.active) && /\d+ chương trình/.test(listHtml));
    // A refused save shows the form with the same menu (the menu's services are read on POST too)
    const tv = services.find((s) => s.slug === 'tu-van-du-hoc');
    const refused = await fetch(`${BASE}/admin/dich-vu/${tv._id}/sua`, { method: 'POST', body: new URLSearchParams({ titleVi: '' }), headers: { cookie: `connect.sid=${admin.sid}`, origin: BASE }, redirect: 'manual' });
    const refusedHtml = await refused.text();
    check('a refused service save (400) still lists both services in the menu', refused.status === 400 && navOf(refusedHtml).find(([g]) => g === 'Dịch vụ')?.[1].length === services.length, refused.status);
    // Phone width: the ☰ menu slides in with both services, each on one tidy row, and a tap opens the editor
    await signIn();
    await b.viewport(390, 844);
    await nav('/admin');
    await click('.admin-menu-btn');
    await sleep(500);
    const phone = await ev(`(() => { const links = [...document.querySelectorAll('.admin-sidebar a[href^="/admin/dich-vu/"]')];
      return links.map((a) => { const r = a.getBoundingClientRect(); return { href: a.getAttribute('href'), text: a.textContent.trim(), shown: r.width > 0 && r.right <= innerWidth && r.left >= 0 }; }); })()`);
    check('390 px: the ☰ menu shows both service links inside the screen', phone.length === services.length && phone.every((l) => l.shown), phone);
    const target = `/admin/dich-vu/${services[services.length - 1]._id}/sua`;
    const loaded = b.waitLoad(5000);
    await click(`.admin-sidebar a[href="${target}"]`);
    await loaded; await sleep(300);
    check('390 px: tapping a service opens its editor', await ev(`location.pathname`) === target);
    await b.viewport(1280, 900);
    for (const lang of ['vi', 'en']) {
      const groups = navOf(await (await adminGet(`/admin/trang/workshop?alang=${lang}`)).text());
      const shape = groups.map(([g, items]) => [g, items.map((i) => i.label)]);
      check(`[${lang}] sidebar groups & items mirror the website menu, in order`, JSON.stringify(shape) === JSON.stringify(EXPECTED_NAV[lang]), shape);
      const active = groups.flatMap(([, items]) => items).filter((i) => i.active).map((i) => i.href);
      check(`[${lang}] only "Workshop" is highlighted on its editor`, JSON.stringify(active) === '["/admin/trang/workshop"]', active);
    }
    const allLinks = navOf(await (await adminGet('/admin')).text()).flatMap(([, items]) => items.map((i) => i.href));
    const statuses = await Promise.all(allLinks.map(async (h) => [h, (await adminGet(h)).status]));
    check(`all ${allLinks.length} sidebar links open (200)`, statuses.every(([, s]) => s === 200), statuses.filter(([, s]) => s !== 200));
    const equipHtml = await (await adminGet('/admin/thiet-bi')).text();
    check('equipment list heading "Thiết bị, học liệu, Robot STEM", highlighted in the sidebar', /<h1>Thiết bị, học liệu, Robot STEM/.test(equipHtml) && navOf(equipHtml).flatMap(([, i]) => i).find((i) => i.active)?.href === '/admin/thiet-bi');
    check('headings: "Robotics thông minh", "Thông tin công ty", "Cài đặt chung"', /<h1>Robotics thông minh/.test(await (await adminGet('/admin/robot')).text()) && /<h1>Thông tin công ty/.test(await (await adminGet('/admin/thong-tin-cong-ty')).text()) && /<h1>Cài đặt chung/.test(await (await adminGet('/admin/cai-dat')).text()));
    for (const [path, key] of [['/admin/cai-dat', 'Cài đặt chung'], ['/admin/thong-tin-cong-ty', 'Thông tin công ty']]) {
      const g = navOf(await (await adminGet(path)).text());
      const active = g.flatMap(([, i]) => i).filter((i) => i.active).map((i) => i.label);
      check(`${path}: "${key}" highlighted`, JSON.stringify(active) === JSON.stringify([key]), active);
    }
    for (const p of ['/admin/trang/workshop', '/admin/cai-dat', '/admin/thong-tin-cong-ty']) {
      const r = await fetch(BASE + p, { headers: { cookie: `connect.sid=${cust.sid}` }, redirect: 'manual' });
      check(`customer gets 403 on ${p}`, r.status === 403, r.status);
    }
    const custPost = await fetch(BASE + '/admin/cai-dat/khoi-phuc', { method: 'POST', body: new URLSearchParams({ pages: 'workshop' }), headers: { cookie: `connect.sid=${cust.sid}` }, redirect: 'manual' });
    check('customer cannot reset a page (403)', custPost.status === 403, custPost.status);
  });

  await part(b, 'page editor round-trip', async () => {
    const workshopDoc = () => d.collection('solutionpages').findOne({ slug: 'workshop' });
    let nativeDialogs = 0;
    b.on('Page.javascriptDialogOpening', () => { nativeDialogs++; });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await signIn();
    let uploaded = [];
    try {
      await nav('/admin/trang/workshop');
      check('editor has no banner fields (they live in Cài đặt chung)', !(await ev("!!document.querySelector('#subtitleVi')")));
      const before = await ev(`[...document.querySelectorAll('[data-section-list] > [data-section]')].map(s => s.getAttribute('data-kind'))`);
      check('editor lists the 5 workshop sections with the right types', JSON.stringify(before) === '["text","cards","gallery","gallery","buttons"]', before);
      check('all sections start closed: one short line each', await ev(`[...document.querySelectorAll('[data-section-list] > [data-section]')].every((s) => !s.classList.contains('is-open') && s.querySelector('.ps-body').hidden)`));
      // Shown for its type = not hidden by data-kinds / data-item-kinds (sections are closed, so not on screen yet)
      const vis = await ev(`(() => { const s = document.querySelectorAll('[data-section-list] > [data-section]');
        const shown = (sec, sel) => { const el = sec.querySelector(sel); return !!el && !el.closest('[data-kinds][hidden], [data-item-kinds][hidden]'); };
        return { cardsMedia: shown(s[1], '[data-media-list]'), cardsItems: shown(s[1], '[data-item-list]'), galleryItems: shown(s[2], '[data-item-list]'), galleryMedia: shown(s[2], '[data-media-list]'), num: s[2].querySelector('[data-row-num]').textContent,
          itemLabel: s[1].querySelector('[data-item] [data-item-label]').textContent,
          buttonsHide: ['[data-field="titleVi"]', '[data-field="subtitleVi"]', '[data-field="textVi"]', '[data-media-list]', '[data-add-item]', '[data-item] [data-remove-item]', '[data-item] [data-move]', '[data-item] .item-drag'].every(sel => !shown(s[s.length - 1], sel)),
          buttonsLabel: shown(s[s.length - 1], '[data-item] [data-item-field="titleVi"]') && shown(s[s.length - 1], '[data-item] [data-item-field="titleEn"]'),
          linkHidden: [...s[s.length - 1].querySelectorAll('[data-item-field="url"], [data-item-field="primary"]')].every((i) => i.type === 'hidden'),
          textNoButtons: !shown(s[0], '[data-item-list]'),
          noSettings: !document.querySelector('.ps-options, [data-lang-switch], [data-section] select') }; })()`);
      check('fields follow the section type (cards: items, no media; gallery: media, no items); rows numbered', !vis.cardsMedia && vis.cardsItems && !vis.galleryItems && vis.galleryMedia && vis.num === '3' && vis.itemLabel === 'Thẻ', vis);
      check('buttons: only their wording (VI + EN) can be changed: no link, no "main button", no add / move / delete', vis.buttonsHide && vis.buttonsLabel && vis.linkHidden, vis);
      check('a text section has no button area; no "Tuỳ chọn hiển thị", no language switch, no dropdowns', vis.textNoButtons && vis.noSettings, vis);
      await setVal('[data-section-list] > [data-section]:nth-child(2) [data-item] [data-item-field="titleVi"]', 'Lắp ráp & chế tạo ZZ');
      // Add a steps section with two steps, through the type picker
      await click('[data-add-section]');
      await sleep(300);
      check('"Thêm mục mới" opens the type picker with 5 types (no "Nút bấm")', await ev(`!document.querySelector('[data-type-picker]').hidden && document.querySelectorAll('[data-type-picker] [data-add-kind]').length === 5 && !document.querySelector('[data-add-kind="buttons"]')`));
      await click('[data-type-picker] [data-add-kind="steps"]');
      await sleep(300);
      const added = await ev(`(() => { const s = document.querySelector('[data-section-list] > [data-section]:last-child'); return { kind: s.getAttribute('data-kind'), open: s.classList.contains('is-open'), others: document.querySelectorAll('[data-section].is-open').length, picker: document.querySelector('[data-type-picker]').hidden, focus: document.activeElement && document.activeElement.getAttribute('data-field') }; })()`);
      check('picked "Các bước": new section added open (the only open one), picker closed, title box focused', added.kind === 'steps' && added.open && added.others === 1 && added.picker && added.focus === 'titleVi', added);
      await setVal('[data-section-list] > [data-section]:last-child [data-field="titleVi"]', 'ZZ Quy trình workshop');
      await setVal('[data-section-list] > [data-section]:last-child [data-field="titleEn"]', 'ZZ Workshop flow');
      for (const [vi, en] of [['ZZ Bước một', 'ZZ Step one'], ['ZZ Bước hai', 'ZZ Step two']]) {
        await click('[data-section-list] > [data-section]:last-child [data-add-item]');
        await sleep(150);
        await setVal('[data-section-list] > [data-section]:last-child [data-item]:last-child [data-item-field="titleVi"]', vi);
        await setVal('[data-section-list] > [data-section]:last-child [data-item]:last-child [data-item-field="titleEn"]', en);
      }
      const stepLabels = await ev(`[...document.querySelectorAll('[data-section-list] > [data-section]:last-child [data-item] [data-item-label]')].map(l => l.textContent + ' ' + l.nextElementSibling.textContent)`);
      check('new section: type "Các bước", items labelled "Bước 1/2"', JSON.stringify(stepLabels) === '["Bước 1","Bước 2"]', stepLabels);
      // Move the new section to the top (same DOM move the drag performs)
      await ev(`(() => { const l = document.querySelector('[data-section-list]'); l.insertBefore(l.lastElementChild, l.firstElementChild); return true; })()`);
      await sleep(150);
      const side = await ev(`(() => { const s = document.querySelector('[data-section-list] > [data-section]:first-child'); const r = (sel) => s.querySelector(sel).getBoundingClientRect();
        const vi = r('[data-field="titleVi"]'), en = r('[data-field="titleEn"]'), ivi = r('[data-item].is-open [data-item-field="titleVi"]'), ien = r('[data-item].is-open [data-item-field="titleEn"]');
        return { section: Math.abs(vi.top - en.top) < 2 && vi.right < en.left, item: Math.abs(ivi.top - ien.top) < 2 && ivi.right < ien.left, cont: s.querySelector('[data-field="continued"]').value }; })()`);
      check('Vietnamese box on the left, English on the right (section and step); a new section is not joined to the one above', side.section && side.item && side.cont === '0', side);
      // Gallery: open it (the steps section closes), then a real drag of the 2nd photo tile onto the 1st.
      // The page has two galleries: everything here works on the first one only ("Hình ảnh workshop")
      const gallerySel = '[data-section-list] > [data-section]:nth-child(1 of [data-kind="gallery"])';
      await click(`${gallerySel} .ps-summary`); await settled(); await sleep(600); // the slide, then its scroll into view
      check('opening the gallery closes the other section', await ev(`document.querySelectorAll('[data-section].is-open').length === 1 && document.querySelector('${gallerySel}').classList.contains('is-open')`));
      const mediaBefore = await ev(`[...document.querySelectorAll('${gallerySel} [data-media] [data-media-field="src"]')].map(i => i.value)`);
      const pts = await ev(`(() => { const m = document.querySelectorAll('${gallerySel} [data-media]'); m[1].scrollIntoView({ block: 'center' }); const h = m[1].querySelector('.page-media-thumb').getBoundingClientRect(); const t = m[0].getBoundingClientRect(); return { x: h.left + h.width / 2, y: h.top + h.height / 2, tx: h.left + h.width / 2, ty: t.top + t.height * 0.3 }; })()`);
      const cue = await ev(`(() => { const g = document.querySelector('${gallerySel}'); return { grip: !!g.querySelector('.media-drag, [data-media] .drag-handle'), canSort: g.querySelector('[data-media-list]').classList.contains('can-sort'), cursor: getComputedStyle(g.querySelector('.page-media-thumb')).cursor, captionCursor: getComputedStyle(g.querySelector('[data-media-field="captionVi"]')).cursor }; })()`);
      check('photos have no ⠿ grip: the photo itself shows an open hand (captions keep their text cursor)', !cue.grip && cue.canSort && cue.cursor === 'grab' && cue.captionCursor !== 'grab', cue);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pts.x, y: pts.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pts.x, y: pts.y, button: 'left', buttons: 1, clickCount: 1 });
      let midDrag = null;
      for (let i = 1; i <= 10; i++) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pts.x + ((pts.tx - pts.x) * i) / 10, y: pts.y + ((pts.ty - pts.y) * i) / 10, button: 'left', buttons: 1 }); await sleep(30);
        if (i === 5) midDrag = await ev(`({ sorting: document.body.classList.contains('is-sorting'), cursor: getComputedStyle(document.body).cursor })`);
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pts.tx, y: pts.ty, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(300);
      check('while a photo is dragged the pointer is a closed hand', midDrag && midDrag.sorting && midDrag.cursor === 'grabbing', midDrag);
      check('after the drop the closed hand goes away', await ev(`!document.body.classList.contains('is-sorting')`));
      const mediaAfterDrag = await ev(`[...document.querySelectorAll('${gallerySel} [data-media] [data-media-field="src"]')].map(i => i.value)`);
      check('dragging a photo reorders the gallery', mediaAfterDrag[0] === mediaBefore[1] && mediaAfterDrag[1] === mediaBefore[0], { mediaBefore, mediaAfterDrag });
      // Remove one shipped photo (/assets file must survive), upload a new image + video
      const removedSrc = '/assets/giai-phap/workshop/hoc-sinh-lap-rap-2.jpg';
      await click(`${gallerySel} [data-media]:has([value="${removedSrc}"]) [data-remove-media]`);
      await setFiles(`${gallerySel} [data-media-input]`, [`${PUB}/assets/giai-phap/workshop/hoc-sinh-lap-trinh.jpg`, `${PUB}/assets/giai-phap/workshop/vex-iq-thi-dau.mp4`]);
      await sleep(200);
      const pendingText = await ev(`document.querySelector('${gallerySel} [data-media-pending]').hidden ? '' : document.querySelector('${gallerySel} [data-media-pending-list]').textContent`);
      check('picked files are listed before saving', pendingText.includes('hoc-sinh-lap-trinh.jpg') && pendingText.includes('vex-iq-thi-dau.mp4'), pendingText);
      let l = b.waitLoad(); await click('.page-form-actions button[type="submit"]'); await l; await sleep(500);
      const toast = await ev(`(() => { const t = document.getElementById('adminToast'); return { shown: !t.hidden, error: t.classList.contains('is-error'), text: t.querySelector('.toast-text').textContent, path: location.pathname }; })()`);
      check('save → green "updated" notification, back on the editor', toast.shown && !toast.error && /lưu thay đổi|cập nhật/i.test(toast.text) && toast.path === '/admin/trang/workshop', toast);
      let docNow = await workshopDoc();
      const gal = docNow.sections.find((s) => s.kind === 'gallery');
      uploaded = gal.media.filter((m) => m.src.startsWith('/uploads/')).map((m) => m.src);
      check('saved: edited card, new steps section first, section order', docNow.sections[0].kind === 'steps' && docNow.sections[0].items.map((i) => i.titleVi).join() === 'ZZ Bước một,ZZ Bước hai'
        && docNow.sections.map((s) => s.kind).join() === 'steps,text,cards,gallery,gallery,buttons'
        && docNow.sections[2].items[0].titleVi === 'Lắp ráp & chế tạo ZZ', docNow.sections.map((s) => s.kind));
      check('saved gallery: dragged order, removed photo gone, 1 new image + 1 new video appended', gal.media[0].src === mediaBefore[1] && !gal.media.some((m) => m.src === removedSrc)
        && uploaded.length === 2 && gal.media.slice(-2).map((m) => m.type).join() === 'image,video' && /^\/uploads\/videos\//.test(gal.media.at(-1).src), gal.media.map((m) => m.src));
      check('removed shipped /assets photo still exists on disk', existsSync(PUB + removedSrc));
      check('new uploads exist on disk', uploaded.every((u) => existsSync(PUB + u)), uploaded);
      // Caption the new files after saving
      await setVal(`${gallerySel} [data-media]:has([value="${uploaded[0]}"]) [data-media-field="captionVi"]`, 'ZZ Ảnh mới');
      await setVal(`${gallerySel} [data-media]:has([value="${uploaded[0]}"]) [data-media-field="captionEn"]`, 'ZZ New photo');
      await setVal(`${gallerySel} [data-media]:has([value="${uploaded[1]}"]) [data-media-field="captionVi"]`, 'ZZ Video mới');
      l = b.waitLoad(); await click('.page-form-actions button[type="submit"]'); await l; await sleep(400);
      docNow = await workshopDoc();
      const galNow = docNow.sections.find((s) => s.kind === 'gallery');
      check('captions for the new files saved', galNow.media.find((m) => m.src === uploaded[0])?.captionEn === 'ZZ New photo' && galNow.media.find((m) => m.src === uploaded[1])?.captionVi === 'ZZ Video mới');
      // Public page reflects everything, both languages
      for (const lang of ['vi', 'en']) {
        const html = await pub('/giai-phap/workshop', lang);
        const body = decode(html.slice(html.indexOf('</header>')));
        const exp = lang === 'vi' ? ['ZZ Quy trình workshop', 'ZZ Bước hai', 'Lắp ráp & chế tạo ZZ', 'ZZ Ảnh mới'] : ['ZZ Workshop flow', 'ZZ Step two', 'ZZ New photo'];
        const order = body.indexOf(lang === 'vi' ? 'ZZ Quy trình workshop' : 'ZZ Workshop flow') < body.indexOf(lang === 'vi' ? 'Trải nghiệm STEM là một' : 'STEM experiences are one');
        check(`[${lang}] public workshop page shows the edits, new section first, removed photo gone, new files linked`, exp.every((s) => body.includes(s)) && order && !body.includes(removedSrc) && uploaded.every((u) => body.includes(u)), exp.filter((s) => !body.includes(s)));
      }
      await nav('/giai-phap/workshop');
      const loaded = await ev(`(async () => { document.querySelectorAll('img[loading="lazy"]').forEach(i => i.loading = 'eager'); const imgs = [...document.images]; await Promise.all(imgs.map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 6000); })));
        const vids = [...document.querySelectorAll('video')]; const ok = await Promise.all(vids.map(v => v.readyState >= 1 ? true : new Promise(r => { v.onloadedmetadata = () => r(true); v.onerror = () => r(false); v.load(); setTimeout(() => r(false), 8000); })));
        return { broken: imgs.filter(i => !i.naturalWidth).map(i => i.src), vids: vids.length, badVids: ok.filter(x => !x).length }; })()`);
      check('public page: every image decodes and both videos (incl. the uploaded one) load', loaded.broken.length === 0 && loaded.vids === 2 && loaded.badVids === 0, loaded);
      // Validation
      await nav('/admin/trang/workshop');
      // The page's own sections come first (n0 of them); the two added below are n0 + 1 (empty cards) and n0 + 2 (a step without a title)
      const n0 = await ev(`document.querySelectorAll('[data-section-list] > [data-section]').length`);
      const [bad1, bad2] = [n0 + 1, n0 + 2];
      await click('[data-add-section]'); await sleep(200); await click('[data-add-kind="cards"]'); await sleep(200);
      await click('[data-add-section]'); await sleep(200); await click('[data-add-kind="steps"]'); await sleep(200);
      await setVal('[data-section-list] > [data-section]:last-child [data-field="titleVi"]', 'ZZ Các bước');
      await click('[data-section-list] > [data-section]:last-child [data-add-item]'); await sleep(100);
      await setVal('[data-section-list] > [data-section]:last-child [data-item] [data-item-field="textVi"]', 'ZZ Bước không có tiêu đề');
      const savedBefore = JSON.stringify(await workshopDoc());
      l = b.waitLoad(); await click('.page-form-actions button[type="submit"]'); await l; await sleep(400);
      const err = await ev(`(() => ({ alert: (document.querySelector('.form-alert.error') || {}).textContent || '', toastErr: document.getElementById('adminToast').classList.contains('is-error'), sections: document.querySelectorAll('[data-section-list] > [data-section]').length, typed: document.querySelector('[data-section-list] > [data-section]:last-child [data-item] [data-item-field="textVi"]').value }))()`);
      check(`invalid save: red error lists the empty section (Mục ${bad1}) and the step without a title (Mục ${bad2})`, err.toastErr && new RegExp(`Mục ${bad1}: chưa có tiêu đề`).test(err.alert) && new RegExp(`Mục ${bad2}, dòng 1: vui lòng nhập tiêu đề`).test(err.alert), err);
      check(`invalid save keeps what was typed (${bad2} sections, the step text) and saves nothing`, err.sections === bad2 && err.typed === 'ZZ Bước không có tiêu đề' && JSON.stringify(await workshopDoc()) === savedBefore, { sections: err.sections });
      const marked = await ev(`[...document.querySelectorAll('[data-section-list] > [data-section]')].map((s, i) => (i + 1) + (s.classList.contains('has-error') ? '!' : '') + (s.classList.contains('is-open') ? 'o' : ''))`);
      check('the sections named in the errors are marked, and the first of them is open', marked[bad1 - 1] === `${bad1}!o` && marked[bad2 - 1] === `${bad2}!` && marked.slice(0, n0).every((x) => /^\d+$/.test(x)), marked);
      const badStep = await ev(`(() => { const it = document.querySelector('[data-section-list] > [data-section]:nth-child(${bad2}) [data-item]'); return { err: it.classList.contains('has-error'), open: it.classList.contains('is-open') && !it.querySelector('.pi-body').hidden }; })()`);
      check(`"Mục ${bad2}, dòng 1": that step is marked and already open inside its section`, badStep.err && badStep.open, badStep);
      // Reset to defaults: no longer in the page editor, but in Cài đặt chung → Khôi phục mặc định, through the confirm dialog
      await nav('/admin/trang/workshop');
      check('the page editor has no "Khôi phục nội dung mặc định" button any more', await ev(`!document.querySelector('form[action*="mac-dinh"]') && !/Khôi phục nội dung mặc định/.test(document.querySelector('.admin-main, main, body').textContent)`));
      const otherBefore = (await d.collection('solutionpages').findOne({ slug: 'dao-tao' })).updatedAt;
      await nav('/admin/cai-dat?tab=reset');
      const resetTab = () => ev(`(() => { const btn = document.querySelector('[data-reset-submit]'); return { open: !document.getElementById('panel-reset').hidden, saveBar: !document.querySelector('[data-save-bar]').hidden && getComputedStyle(document.querySelector('[data-save-bar]')).display !== 'none',
        rows: [...document.querySelectorAll('[data-reset-page]')].map((x) => x.value), disabled: btn.disabled, picked: document.querySelector('[data-reset-picked]').textContent }; })()`);
      let rt = await resetTab();
      check('Cài đặt chung → "Khôi phục mặc định" tab: one box per Giải pháp page, button off until a page is ticked, no "Lưu cài đặt" bar',
        rt.open && !rt.saveBar && JSON.stringify(rt.rows) === JSON.stringify(['stem-lab', 'workshop', 'dao-tao', 'tap-huan']) && rt.disabled && rt.picked === '', rt);
      await click('[data-reset-page][value="workshop"]'); await sleep(100);
      rt = await resetTab();
      check('ticking "Workshop trải nghiệm STEM" turns the button on ("Đã chọn 1 trang")', !rt.disabled && rt.picked === 'Đã chọn 1 trang', rt);
      await b.shot('settings-reset-tab');
      await click('[data-reset-submit]'); await sleep(450);
      const dlg = await ev(`(() => { const o = document.getElementById('confirmDialog'); return { open: !o.hidden, title: o.querySelector('.confirm-title').textContent, text: o.querySelector('.confirm-text').textContent }; })()`);
      check('reset asks first in the custom dialog, naming the page', dlg.open && dlg.title === 'Khôi phục nội dung mặc định' && /“Workshop trải nghiệm STEM”/.test(dlg.text), dlg);
      l = b.waitLoad(); await click('#confirmDialog .confirm-ok'); await l; await sleep(400);
      docNow = await workshopDoc();
      check('reset: default content back (5 sections), green toast naming the page, back on the same tab', docNow.sections.map((s) => s.kind).join() === 'text,cards,gallery,gallery,buttons'
        && await ev(`!document.getElementById('adminToast').classList.contains('is-error') && /khôi phục/i.test(document.getElementById('adminToast').textContent) && /Workshop/.test(document.getElementById('adminToast').textContent) && !document.getElementById('panel-reset').hidden`));
      check('reset: the pages that were not ticked are untouched', String((await d.collection('solutionpages').findOne({ slug: 'dao-tao' })).updatedAt) === String(otherBefore));
      const none = await fetch(BASE + '/admin/cai-dat/khoi-phuc', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ pages: 'not-a-page' }), headers: { cookie: `connect.sid=${admin.sid}` } });
      check('nothing (or an unknown page) ticked: nothing reset, back to the tab', none.status === 302 && none.headers.get('location') === '/admin/cai-dat?tab=reset');
      await adminGet('/admin/cai-dat?tab=reset'); // shows (and clears) its red notice
      check('reset deleted the uploaded test files, kept shipped assets', uploaded.every((u) => !existsSync(PUB + u)) && existsSync(PUB + removedSrc), uploaded.filter((u) => existsSync(PUB + u)));
      await nav('/admin/du-an');
      await click('form[data-confirm] button[type="submit"]'); await sleep(400);
      check('delete dialogs keep their own heading', (await ev(`document.querySelector('#confirmDialog .confirm-title').textContent`)) === 'Xác nhận xoá');
      await b.key('Escape', 'Escape', 27);
      await b.viewport(390, 844);
      await nav('/admin/trang/tap-huan');
      const mob = await ev(`({ menuHidden: getComputedStyle(document.querySelector('.admin-sidebar')).visibility === 'hidden', button: getComputedStyle(document.querySelector('.admin-menu-btn')).display !== 'none', overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth })`);
      check('390px: the menu is hidden behind the ☰ button, no page overflow', mob.menuHidden && mob.button && mob.overflow <= 1, mob);
      check('no native browser dialogs', nativeDialogs === 0, nativeDialogs);
    } finally {
      uploaded.forEach((u) => { try { unlinkSync(PUB + u); } catch {} });
    }
  });

  await part(b, 'page editors: sections and cards slide open and shut (all 4 Giải pháp pages)', async () => {
    await signIn();
    const S = (n) => `[data-section-list] > [data-section]:nth-child(${n})`;
    // Each body's height, how far open it is, and whether it ends hidden
    const still = async () => { await settled(); await sleep(650); }; // the slide, then the scroll that brings the section into view
    const bodies = (sels) => ev(`${JSON.stringify(sels)}.map((sel) => { const e = document.querySelector(sel); return { hidden: e.hidden, h: Math.round(e.getBoundingClientRect().height), full: e.scrollHeight }; })`);
    for (const motion of ['normal', 'reduced']) {
      await b.reducedMotion(motion === 'reduced');
      await nav('/admin/trang/stem-lab');
      const cardsSec = await ev(`[...document.querySelectorAll('[data-section-list] > [data-section]')].findIndex((s) => s.getAttribute('data-kind') === 'cards') + 1`);
      const textSec = cardsSec === 1 ? 2 : 1;
      await click(`${S(textSec)} .ps-summary`); await still();
      const a = `${S(textSec)} .ps-body`, c = `${S(cardsSec)} .ps-body`;
      await click(`${S(cardsSec)} .ps-summary`); await sleep(motion === 'reduced' ? 40 : 70);
      const mid = await bodies([c, a]); await still(); const end = await bodies([c, a]);
      check(`[${motion}] Tư vấn, thiết kế & triển khai: clicking a section slides it open while the open one slides shut`,
        !mid[0].hidden && mid[0].h > 0 && mid[0].h < end[0].h && !mid[1].hidden && mid[1].h > 0 && end[0].h >= end[0].full && !end[0].hidden && end[1].hidden, { mid, end });
      // Cards inside the section fold the same way
      const i1 = `${S(cardsSec)} [data-item]:nth-child(1) .pi-body`, i2 = `${S(cardsSec)} [data-item]:nth-child(2) .pi-body`;
      await click(`${S(cardsSec)} [data-item]:nth-child(1) .pi-summary`); await still();
      await click(`${S(cardsSec)} [data-item]:nth-child(2) .pi-summary`); await sleep(motion === 'reduced' ? 40 : 70);
      const imid = await bodies([i2, i1]); await settled(); const iend = await bodies([i2, i1]);
      if (motion === 'normal') { await sleep(650); await b.shot('admin-page-editor-open'); }
      check(`[${motion}] … a card slides open while the open card slides shut`, imid[0].h > 0 && imid[0].h < iend[0].h && imid[1].h > 0 && !iend[0].hidden && iend[1].hidden, { imid, iend });
    }
    await b.reducedMotion(false);
    // A click during the slide turns it around
    await nav('/admin/trang/stem-lab');
    await click(`${S(1)} .ps-summary`); await sleep(120);
    const half = await bodies([`${S(1)} .ps-body`]);
    await b.clickAt(`${S(1)} .ps-summary`); await sleep(60);
    const back = await bodies([`${S(1)} .ps-body`]); await settled(); const shut = await bodies([`${S(1)} .ps-body`]);
    check('a click during the slide turns it around (from where it was, back to shut)', half[0].h > 0 && back[0].h < half[0].h && back[0].h > 0 && shut[0].hidden, { half, back, shut });
    // The other three pages use the same editor
    for (const slug of ['workshop', 'dao-tao', 'tap-huan']) {
      await nav(`/admin/trang/${slug}`);
      await click(`${S(1)} .ps-summary`); await sleep(70);
      const m = await bodies([`${S(1)} .ps-body`]); await still(); const e = await bodies([`${S(1)} .ps-body`]);
      await click(`${S(2)} .ps-summary`); await still(); const after = await bodies([`${S(1)} .ps-body`, `${S(2)} .ps-body`]);
      check(`${slug}: sections slide open and shut too`, m[0].h > 0 && m[0].h < e[0].h && after[0].hidden && !after[1].hidden, { m, e, after });
    }
  });

  await part(b, 'page editor: outline, VI | EN side by side, undo, ▲▼, unsaved changes', async () => {
    const workshop = () => d.collection('solutionpages').findOne({ slug: 'workshop' });
    const S = (n) => `[data-section-list] > [data-section]:nth-child(${n})`;
    const kinds = () => ev(`[...document.querySelectorAll('[data-section-list] > [data-section]')].map((s) => s.getAttribute('data-kind')).join()`);
    const toastNow = () => ev(`(() => { const t = document.getElementById('adminToast'); const a = t.querySelector('.toast-action'); return { shown: !t.hidden, text: t.querySelector('.toast-text').textContent, action: a.hidden ? '' : a.textContent }; })()`);
    try {
      await signIn();
      await b.reducedMotion();
      await nav('/admin/trang/workshop');
      const sum = await ev(`[...document.querySelectorAll('[data-section-list] > [data-section]')].map((s) => s.querySelector('[data-kind-label]').textContent + '|' + s.querySelector('[data-summary-title]').textContent + '|' + s.querySelector('[data-summary-meta]').textContent)`);
      check('closed sections show their type, title (or the start of the text) and what they hold', sum[0].startsWith('Đoạn văn|Trải nghiệm STEM là một') && /^Thẻ thông tin\|.+\|3 thẻ$/.test(sum[1]) && sum[2] === 'Ảnh & video|Hình ảnh workshop|4 ảnh/video' && sum[3] === 'Ảnh & video|Trải nghiệm STEM tại NIC|6 ảnh/video' && /^Nút bấm\|.+\|2 nút$/.test(sum[4]), sum);
      check('nothing changed yet: no "unsaved" marker, leaving is not held up', await ev(`(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return document.querySelector('[data-unsaved]').hidden && !e.defaultPrevented; })()`));
      await click(`${S(2)} .ps-summary`);
      check('reduced motion: the section opens straight away', await ev(`document.querySelector('${S(2)}').classList.contains('is-open')`));
      // Cards fold inside the section: one line each, one open at a time
      const itemState = async (n) => (await settled()) && ev(`[...document.querySelectorAll('${S(n)} [data-item]')].map((it) => (it.classList.contains('is-open') && !it.querySelector('.pi-body').hidden ? 'o:' : '-:') + it.querySelector('[data-item-summary]').textContent)`);
      let cardsNow = await itemState(2);
      check('cards start closed, each line shows its title', cardsNow.length === 3 && cardsNow.every((x) => x.startsWith('-:') && x.length > 3), cardsNow);
      await click(`${S(2)} [data-item]:nth-child(1) .pi-summary`);
      await click(`${S(2)} [data-item]:nth-child(2) [data-item-toggle].pi-edit`);
      cardsNow = await itemState(2);
      check('opening card 2 closes card 1 (one open at a time)', cardsNow.map((x) => x[0]).join('') === '-o-', cardsNow);
      await click(`${S(2)} [data-item]:nth-child(1) .pi-summary`);
      const both = await ev(`(() => { const s = document.querySelector('${S(2)}'); const on = (sel) => !!s.querySelector(sel).offsetParent; return ['[data-field="titleVi"]', '[data-field="titleEn"]', '[data-item] [data-item-field="titleVi"]', '[data-item] [data-item-field="titleEn"]', '[data-item] [data-item-field="textVi"]', '[data-item] [data-item-field="textEn"]'].every(on); })()`);
      check('Vietnamese and English boxes both show (section and open card)', both);
      await setVal(`${S(2)} [data-item] [data-item-field="titleEn"]`, '');
      let en = await ev(`({ ph: document.querySelector('${S(2)} [data-item] [data-item-field="titleEn"]').placeholder, vi: document.querySelector('${S(2)} [data-item] [data-item-field="titleVi"]').value, flag: !document.querySelector('${S(2)} [data-flag-en]').hidden, unsaved: !document.querySelector('[data-unsaved]').hidden })`);
      check('an empty English box shows the Vietnamese text as a hint; the section is flagged EN; "unsaved" shows', en.ph === en.vi && en.vi && en.flag && en.unsaved, en);
      check('with unsaved changes, leaving the page asks first', await ev(`(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })()`));
      check('… and the card line has its own EN mark', await ev(`!document.querySelector('${S(2)} [data-item]:nth-child(1) [data-item-flag-en]').hidden && document.querySelector('${S(2)} [data-item]:nth-child(2) [data-item-flag-en]').hidden`));
      await click(`${S(2)} [data-item] [data-item-field="titleEn"]`); await b.type('ZZ Build');
      en = await ev(`({ flag: !document.querySelector('${S(2)} [data-flag-en]').hidden, item: !document.querySelector('${S(2)} [data-item] [data-item-flag-en]').hidden, line: document.querySelector('${S(2)} [data-item] [data-item-summary]').textContent, vi: document.querySelector('${S(2)} [data-item] [data-item-field="titleVi"]').value })`);
      check('filling it in clears the flags; the card line keeps showing the Vietnamese title', !en.flag && !en.item && en.line === en.vi, en);
      // A closed section still shows its EN mark
      const BTN = S(5); // the buttons, last of the page's five sections
      const btnEn = await ev(`document.querySelector('${BTN} [data-item] [data-item-field="titleEn"]').value`);
      await setVal(`${BTN} [data-item] [data-item-field="titleEn"]`, '');
      check('a closed section still shows the EN mark', await ev(`!document.querySelector('${BTN}').classList.contains('is-open') && !document.querySelector('${BTN} [data-flag-en]').hidden`));
      await setVal(`${BTN} [data-item] [data-item-field="titleEn"]`, btnEn);
      // Button lines show only the wording (the link is the developer's)
      const btnLine = await ev(`document.querySelector('${BTN} [data-item] [data-item-summary]').textContent`);
      check('button lines show only the wording, not the link', btnLine && !btnLine.includes('→') && !btnLine.includes('/'), btnLine);
      // "+ Thêm thẻ": the new card opens (the others close) with its box focused
      await click(`${S(2)} [data-add-item]`); await sleep(100);
      const added = await ev(`(() => { const its = [...document.querySelectorAll('${S(2)} [data-item]')]; const last = its.at(-1); return { n: its.length, open: its.map((it) => it.classList.contains('is-open') ? 'o' : '-').join(''), focus: document.activeElement === last.querySelector('[data-item-field="titleVi"]'), line: last.querySelector('[data-item-summary]').textContent }; })()`);
      check('"+ Thêm thẻ" adds an open, focused card; the others close; empty line says so', added.n === 4 && added.open === '---o' && added.focus && added.line === '(chưa có nội dung)', added);
      await click(`${S(2)} [data-item]:nth-child(4) [data-remove-item]`); await sleep(150);
      // Undo a deleted section
      const galleryName = await ev(`document.querySelector('${S(3)} [data-summary-title]').textContent`);
      await click(`${S(3)} [data-remove-section]`); await sleep(200);
      let t = await toastNow();
      check('deleting a section: it goes, and the notification names it as shown, with "Hoàn tác"', (await kinds()) === 'text,cards,gallery,buttons' && t.shown && galleryName && t.text.includes(galleryName) && t.action === 'Hoàn tác', { t, galleryName });
      await click('#adminToast .toast-action'); await sleep(200);
      check('"Hoàn tác" puts it back in its place', (await kinds()) === 'text,cards,gallery,gallery,buttons');
      // ▲ / ▼ for sections and items
      await click(`${S(1)} .ps-tools [data-move="down"]`);
      const moved = await ev(`(() => { const s = [...document.querySelectorAll('[data-section-list] > [data-section]')]; return { kinds: s.map((x) => x.getAttribute('data-kind')).join(), nums: s.map((x) => x.querySelector('[data-row-num]').textContent).join(), upFirst: s[0].querySelector('.ps-tools [data-move="up"]').disabled, downLast: s[s.length - 1].querySelector('.ps-tools [data-move="down"]').disabled }; })()`);
      check('▼ moves a section down; numbers follow; ▲ off on the first, ▼ off on the last', moved.kinds === 'cards,text,gallery,gallery,buttons' && moved.nums === '1,2,3,4,5' && moved.upFirst && moved.downLast, moved);
      const items = () => ev(`[...document.querySelectorAll('${S(1)} [data-item] [data-item-field="titleVi"]')].map((i) => i.value)`);
      const itemsBefore = await items();
      await click(`${S(1)} [data-item]:nth-child(2) [data-move="up"]`);
      const itemsAfter = await items();
      check('▲ on a card swaps it with the one above', itemsAfter[0] === itemsBefore[1] && itemsAfter[1] === itemsBefore[0], { itemsBefore, itemsAfter });
      await click(`${S(1)} [data-item]:nth-child(3) [data-remove-item]`); await sleep(150);
      t = await toastNow();
      check('deleting a card: gone, with "Hoàn tác"', (await items()).length === 2 && t.action === 'Hoàn tác', t);
      await click('#adminToast .toast-action'); await sleep(150);
      check('… and undo brings it back last', JSON.stringify(await items()) === JSON.stringify(itemsAfter));
      // Phone width: an open section fits, VI above EN
      await b.viewport(390, 844); await sleep(200);
      await click(`${S(1)} [data-item]:nth-child(1) .pi-summary`); await sleep(100);
      const phone = await ev(`(() => { const it = document.querySelector('${S(1)} [data-item]:nth-child(1)'); const vi = it.querySelector('[data-item-field="titleVi"]').getBoundingClientRect(), en = it.querySelector('[data-item-field="titleEn"]').getBoundingClientRect(); return { stacked: en.top > vi.bottom, overflow: document.documentElement.scrollWidth - innerWidth }; })()`);
      check('390px: an open section with an open card fits the screen; English goes under Vietnamese', phone.stacked && phone.overflow <= 1, phone);
      await b.viewport(1280, 900);
      // Delete the gallery for real, then save: what was done in English is kept with the Vietnamese
      await click(`${S(3)} [data-remove-section]`); await sleep(150);
      { const l = b.waitLoad(); await click('.page-form-actions button[type="submit"]'); await l; await sleep(400); }
      const doc = await workshop();
      const cards = doc.sections[0];
      check('saved: new order, gallery gone, swapped cards, English edit next to the Vietnamese', doc.sections.map((s) => s.kind).join() === 'cards,text,gallery,buttons' && cards.items.map((i) => i.titleVi).join('|') === itemsAfter.join('|')
        && cards.items.find((i) => i.titleEn === 'ZZ Build')?.titleVi === itemsBefore[0], doc.sections.map((s) => s.kind));
      const btns = doc.sections.find((s) => s.kind === 'buttons').items;
      check('saved: the buttons keep their links and main button (set by the developer)', btns.length === 2 && btns.every((x) => /^\//.test(x.url)) && btns.some((x) => x.primary), btns);
    } finally {
      await b.reducedMotion(false);
      await fetch(BASE + '/admin/cai-dat/khoi-phuc', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ pages: 'workshop' }), headers: { cookie: `connect.sid=${admin.sid}` } });
    }
  });

  await part(b, 'section display options (STEM Lab editor)', async () => {
    const before = await d.collection('solutionpages').findOne({ slug: 'stem-lab' });
    try {
      await signIn();
      await nav('/admin/trang/stem-lab');
      const ed = await ev(`[...document.querySelectorAll('[data-section-list] > [data-section]')].map((s) => s.querySelector('[data-field="kind"]').value + ':' + s.querySelector('[data-field="display"]').value)`);
      // Compared with the page as it is now (the owner may have edited it), not with the original order
      const want = before.sections.map((s) => s.kind + ':' + (s.display || ''));
      check('editor carries each section\'s type and display setting', JSON.stringify(ed) === JSON.stringify(want) && ed.some((x) => /:(collapsed|compact|tabs)$/.test(x)), { ed, want });
      check('display settings are kept as hidden values, not shown to the admin', await ev(`[...document.querySelectorAll('[data-section-list] [data-field="kind"], [data-section-list] [data-field="display"], [data-section-list] [data-field="columns"], [data-section-list] [data-field="ratio"], [data-section-list] [data-field^="nav"], [data-section-list] [data-field="continued"]')].every((i) => i.type === 'hidden')`));
      // Photos: one row each (number, preview, VI | EN captions side by side), a count in the header, no "Hiện trọn ảnh" box
      const tabsSel = '[data-section-list] > [data-section][data-kind="gallery"]:has([data-field="display"][value="tabs"])';
      await click(`${tabsSel} .ps-summary`); await sleep(300);
      const media = await ev(`(() => { const s = document.querySelector('${tabsSel}'); const rows = [...s.querySelectorAll('[data-media]')];
        const vi = rows[0].querySelector('[data-media-field="captionVi"]').getBoundingClientRect(), en = rows[0].querySelector('[data-media-field="captionEn"]').getBoundingClientRect(), th = rows[0].querySelector('.page-media-thumb').getBoundingClientRect();
        return { n: rows.length, nums: rows.map((r) => r.querySelector('[data-media-num]').textContent).join(), count: s.querySelector('[data-media-count]').textContent, title: getComputedStyle(s.querySelector('[data-media-title]')).fontSize,
          side: Math.abs(vi.top - en.top) < 2 && vi.right < en.left && th.right < vi.left, thumb: Math.round(th.width), wholeCaption: rows.every((r) => { const c = r.querySelector('[data-media-field="captionVi"]'); return c.scrollHeight <= c.clientHeight + 2; }),
          checkbox: s.querySelectorAll('[data-media] input[type="checkbox"]').length, contain: rows.map((r) => r.querySelector('[data-media-field="contain"]')).every((h) => h && h.type === 'hidden') }; })()`);
      check('photos: one row each, numbered, captions VI | EN side by side next to a large preview, whole caption visible', media.n > 1 && media.nums === Array.from({ length: media.n }, (_, i) => i + 1).join() && media.side && media.thumb >= 170 && media.wholeCaption, media);
      check(`photos: header says "${media.count}" with a larger title (${media.title})`, media.count === `${media.n} ảnh` && parseFloat(media.title) >= 16, media);
      check('photos: no "Hiện trọn ảnh" box; that setting travels as a hidden value', media.checkbox === 0 && media.contain, media);
      await click(`${tabsSel} [data-media]:first-child [data-media-field="captionVi"]`);
      await b.key('End', 'End', 35); await b.key('Enter', 'Enter', 13);
      check('a caption stays one line (Enter adds nothing)', !(await ev(`document.querySelector('${tabsSel} [data-media] [data-media-field="captionVi"]').value.includes('\\n')`)));
      await b.shot('editor-media-rows');
      { const l = b.waitLoad(); await ev(`document.querySelector('[data-page-form]').requestSubmit()`); await l; await sleep(300); }
      const stored = await d.collection('solutionpages').findOne({ slug: 'stem-lab' });
      const pick = (doc) => doc.sections.map((s) => [s.display, s.columns, s.ratio, s.continued, s.navVi, s.navEn].map(String).join('/'));
      check('saving the page keeps the display options (style, columns, picture shape, joined)', JSON.stringify(pick(stored)) === JSON.stringify(pick(before)), { now: pick(stored), before: pick(before) });
      check('saving the page keeps the short menu names', stored.sections.some((s) => s.navVi) && JSON.stringify(stored.sections.map((s) => s.navVi + '|' + s.navEn)) === JSON.stringify(before.sections.map((s) => s.navVi + '|' + s.navEn)));
      check('saving without changes stores exactly the same page (every section, item, photo, both languages)', JSON.stringify(stored.sections) === JSON.stringify(before.sections));
      const bogus = await fetch(BASE + '/admin/trang/stem-lab', { method: 'POST', redirect: 'manual', headers: { cookie: `connect.sid=${admin.sid}` },
        body: new URLSearchParams({ 'sections[0][uid]': 'zzbogus1', 'sections[0][kind]': 'text', 'sections[0][titleVi]': 'x', 'sections[0][display]': 'constructor' }) });
      const afterBogus = await d.collection('solutionpages').findOne({ slug: 'stem-lab' });
      check('a made-up display value is ignored (no crash)', bogus.status === 302 && afterBogus.sections.length === 1 && afterBogus.sections[0].display === '', { status: bogus.status, d: afterBogus.sections[0] && afterBogus.sections[0].display });
    } finally {
      await d.collection('solutionpages').replaceOne({ _id: before._id }, before); // put the real page back straight away
    }
  });

  await part(b, 'developer link under numbers (Tập huấn editor)', async () => {
    const before = await d.collection('solutionpages').findOne({ slug: 'tap-huan' });
    try {
      await signIn();
      await nav('/admin/trang/tap-huan');
      const vexSel = '[data-section-list] > [data-section][data-kind="stats"]';
      const ed = await ev(`(() => { const s = [...document.querySelectorAll('${vexSel}')].find((x) => /VEX/.test(x.querySelector('[data-field="titleVi"]').value)); const items = [...s.querySelectorAll('[data-item]')];
        return { all: items.length, hidden: items.filter((it) => it.hidden && it.hasAttribute('data-link-item')).length, meta: s.querySelector('[data-summary-meta]').textContent, note: (s.querySelector('.page-link-note') || {}).textContent || '' }; })()`);
      check('the VEX numbers: the "Khám phá VEX Robotics" button is kept but hidden; the line counts only the 4 numbers; a note names the link',
        ed.all === 5 && ed.hidden === 1 && /^4 /.test(ed.meta) && /Khám phá VEX Robotics/.test(ed.note) && /vexrobotics\.com/.test(ed.note), ed);
      { const l = b.waitLoad(); await ev(`document.querySelector('[data-page-form]').requestSubmit()`); await l; await sleep(300); }
      const stored = await d.collection('solutionpages').findOne({ slug: 'tap-huan' });
      // (Compared item by item: an older saved page also gains empty fields added since, which is harmless)
      const items = (doc) => JSON.stringify(doc.sections.map((x) => x.items || []));
      const vexItems = (doc) => doc.sections.find((x) => x.kind === 'stats' && /VEX/.test(x.titleVi)).items;
      check('saving keeps the link button exactly (label, address, main button) and every other item', items(stored) === items(before) && vexItems(stored).at(-1).url === 'https://www.vexrobotics.com/' && vexItems(stored).at(-1).primary === true, vexItems(stored).at(-1));
    } finally {
      await d.collection('solutionpages').replaceOne({ _id: before._id }, before);
    }
  });

  await part(b, 'Cài đặt chung + Thông tin công ty', async () => {
    const PHOTO = `${PUB}/assets/giai-phap/workshop/hoc-sinh-lap-trinh.jpg`;
    const PHOTO2 = `${PUB}/assets/giai-phap/tap-huan/giao-luu-clb-stem.jpg`;
    const hero = (html) => { const h = html.slice(html.indexOf('<section class="page-hero'), html.indexOf('</section>', html.indexOf('<section class="page-hero'))); return { cls: (h.match(/class="(page-hero[^"]*)"/) || [])[1], image: ((h.match(/url\(&#39;([^&]+)&#39;\)/) || h.match(/url\('([^']+)'\)/) || [])[1] || '').split('?')[0] || null, sub: decode((h.match(/<p>([^<]*)<\/p>/) || [])[1] || '') }; };
    const newFiles = new Set();
    const getSettings = () => d.collection('sitesettings').findOne({});
    const save = async () => { const l = b.waitLoad(); await click(await ev("document.querySelector('.page-form-actions button[type=submit]') ? '.page-form-actions button[type=submit]' : 'form button[type=submit].btn-primary'")); await l; await sleep(400); return ev(`(() => { const t = document.getElementById('adminToast'); return { shown: !t.hidden, error: t.classList.contains('is-error'), text: t.textContent.trim(), url: location.pathname + location.search }; })()`); };
    try {
      const en = navOf(await (await adminGet('/admin/cai-dat?alang=en')).text());
      check('EN sidebar: "General settings" under Management, "Company info" under About & Contact', en.find(([n]) => n === 'Management')[1].some((i) => i.label === 'General settings') && en.find(([n]) => n === 'About & Contact')[1][0].label === 'Company info');
      // Defaults: every banner shows today's line, no image
      const bad = [];
      for (const bn of BANNERS) for (const lang of ['vi', 'en']) {
        const h = hero(await pub(bn.url, lang));
        const want = lang === 'en' ? bn.defaultEn : bn.defaultVi;
        if (h.sub !== want || h.image) bad.push({ key: bn.key, lang, got: h.sub, want });
      }
      check(`all ${BANNERS.length} page banners show their default line (VI+EN), no image`, bad.length === 0, bad);
      await signIn();
      // Page editor links to its banner; the link lands on the Banners tab with the card targeted
      await nav('/admin/trang/workshop');
      const editor = await ev(`({ subtitleField: !!document.querySelector('#subtitleVi'), link: (document.querySelector('[data-banner-link]') || {}).getAttribute && document.querySelector('[data-banner-link]').getAttribute('href') })`);
      check('page editor: no banner text fields, link to the page\'s banner in Cài đặt chung', !editor.subtitleField && editor.link === '/admin/cai-dat?tab=banners#banner-workshop', editor);
      let l = b.waitLoad(); await click('[data-banner-link]'); await l; await sleep(500);
      const landed = await ev(`({ tabOpen: !document.querySelector('[data-panel="banners"]').hidden, active: document.querySelector('[data-tab="banners"]').classList.contains('is-active'), target: document.querySelector(':target') && document.querySelector(':target').id, inView: (() => { const r = document.getElementById('banner-workshop').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; })(),
        placeholder: document.querySelector('#bannerVi_workshop').placeholder, groups: [...document.querySelectorAll('.banner-group-title')].map(h => h.textContent.trim()) })`);
      check('lands on Banners tab, Workshop row targeted and in view, default shown as placeholder', landed.tabOpen && landed.active && landed.target === 'banner-workshop' && landed.inView && landed.placeholder === BANNERS.find((x) => x.key === 'workshop').defaultVi, landed);
      check('banner rows grouped like the website menu', JSON.stringify(landed.groups) === JSON.stringify(['Robotics thông minh', 'Giải pháp', 'Dịch vụ', 'Tin tức', 'Về MTG', 'Liên hệ']), landed.groups);
      const rowsNow = () => ev(`[...document.querySelectorAll('[data-banner-row]')].map((r) => ({ key: r.id.slice(7), open: r.classList.contains('is-open'), editor: !r.querySelector('.banner-editor').hidden,
        badges: [...r.querySelectorAll('[data-badge]')].filter((x) => !x.hidden).map((x) => x.dataset.badge).join(), line: r.querySelector('[data-banner-summary]').textContent, live: r.querySelector('[data-banner-live-line]').textContent }))`);
      let rows = await rowsNow();
      check(`one row per page (${BANNERS.length}); only the Workshop row is open; all show "Mặc định" and today's line`, rows.length === BANNERS.length && rows.filter((r) => r.open && r.editor).map((r) => r.key).join() === 'workshop'
        && rows.every((r) => r.badges === 'default') && rows.find((r) => r.key === 'workshop').line === BANNERS.find((x) => x.key === 'workshop').defaultVi, rows.filter((r) => r.open || r.badges !== 'default'));
      // Switching tab: the opened tab's content fades in
      const tabLook = (key) => ev(`(() => { const p = document.querySelector('[data-panel="${key}"]'); return { shown: !p.hidden, opacity: +getComputedStyle(p).opacity }; })()`);
      const otherTab = await ev(`document.querySelector('[data-tabbed-form] [data-tab]:not([data-tab="banners"])').dataset.tab`);
      await click(`[data-tab="${otherTab}"]`); await sleep(40);
      const tMid = await tabLook(otherTab); await sleep(450); const tEnd = await tabLook(otherTab);
      await click('[data-tab="banners"]'); await sleep(40);
      const bMid = await tabLook('banners'); await sleep(450); const bEnd = await tabLook('banners');
      check(`switching Cài đặt chung tabs (${otherTab}, banners): the opened tab fades in`, tMid.shown && tMid.opacity < 1 && tEnd.opacity === 1 && bMid.shown && bMid.opacity < 1 && bEnd.opacity === 1, { tMid, tEnd, bMid, bEnd });
      // Opening another row closes this one, both sliding; typing updates the preview, the row line and the badge
      const slideLook = () => ev(`['dao-tao', 'workshop'].map((k) => { const e = document.querySelector('#banner-' + k + ' .banner-editor'); return { key: k, hidden: e.hidden, h: Math.round(e.getBoundingClientRect().height), full: e.scrollHeight }; })`);
      await click('#banner-dao-tao [data-banner-toggle]'); await sleep(70);
      const sMid = await slideLook(); await sleep(500); const sEnd = await slideLook();
      await b.shot('admin-banner-open');
      check('opening another banner: it slides open while the open one slides shut', !sMid[0].hidden && sMid[0].h > 0 && sMid[0].h < sEnd[0].h && sEnd[0].h === sEnd[0].full
        && !sMid[1].hidden && sMid[1].h > 0 && sEnd[1].hidden, { sMid, sEnd });
      await click('#bannerVi_dao-tao'); await b.type('ZZ thử');
      rows = await rowsNow();
      const dt = rows.find((r) => r.key === 'dao-tao');
      check('one row open at a time; typing updates the live preview, the row line and the badge', rows.filter((r) => r.open).map((r) => r.key).join() === 'dao-tao' && dt.live === 'ZZ thử' && dt.line === 'ZZ thử' && dt.badges === 'custom', dt);
      check('"Dùng câu mặc định" shows only when a line is typed', await ev(`!document.querySelector('#banner-dao-tao [data-banner-default]').hidden && document.querySelector('#banner-workshop [data-banner-default]').hidden`));
      await click('#banner-dao-tao [data-banner-default]');
      const cleared = (await rowsNow()).find((r) => r.key === 'dao-tao');
      check('"Dùng câu mặc định" empties the box: default line and badge back', (await ev(`document.querySelector('#bannerVi_dao-tao').value`)) === '' && cleared.line === BANNERS.find((x) => x.key === 'dao-tao').defaultVi && cleared.badges === 'default', cleared);
      const bannerSide = await ev(`(() => { const vi = document.querySelector('#bannerVi_dao-tao').getBoundingClientRect(), en = document.querySelector('#bannerEn_dao-tao').getBoundingClientRect(); return { side: Math.abs(vi.top - en.top) < 2 && vi.right < en.left, switch: !!document.querySelector('[data-lang-switch]') }; })()`);
      check('banner: Vietnamese box on the left, English on the right, no language switch', bannerSide.side && !bannerSide.switch, bannerSide);
      await click('#bannerEn_dao-tao'); await sleep(100);
      const enView = await ev(`({ live: document.querySelector('#banner-dao-tao [data-banner-live-line]').textContent, title: [...document.querySelectorAll('#banner-dao-tao [data-live-title]')].filter((x) => !x.hidden).map((x) => x.textContent).join(), line: document.querySelector('#banner-dao-tao [data-banner-summary]').textContent })`);
      check('typing in the English box: the preview shows English; the row line stays Vietnamese', enView.live === BANNERS.find((x) => x.key === 'dao-tao').defaultEn && enView.title === 'STEM training' && enView.line === BANNERS.find((x) => x.key === 'dao-tao').defaultVi, enView);
      await click('#banner-workshop [data-banner-toggle]'); await sleep(500);
      // Workshop: text + image; Services: image
      await setVal('#bannerVi_workshop', 'ZZ Banner workshop mới');
      await setVal('#bannerEn_workshop', 'ZZ New workshop banner');
      await setFiles('#banner_workshop', [PHOTO]);
      await setFiles('#banner_services', [PHOTO2]);
      await sleep(200);
      const picked = await ev(`({ thumb: document.querySelector('#banner-services [data-banner-thumb]').style.getPropertyValue('--hero-image'), badges: [...document.querySelectorAll('#banner-services [data-badge]')].filter((x) => !x.hidden).map((x) => x.dataset.badge).join(), name: document.querySelector('#banner-services [data-banner-file-name]').textContent })`);
      check('a picked image shows at once in the row (thumbnail, "Có ảnh", file name)', /^url\('blob:/.test(picked.thumb) && picked.badges === 'default,image' && picked.name === 'giao-luu-clb-stem.jpg', picked);
      const t1 = await save();
      check('save banners → green toast, back on the Banners tab', t1.shown && !t1.error && t1.url === '/admin/cai-dat?tab=banners', t1);
      let st = await getSettings();
      const wsImg = st.banners.workshop.image; const svImg = st.banners.services.image;
      [wsImg, svImg].forEach((u) => u && newFiles.add(u));
      check('saved: workshop text VI/EN + image, services image', st.banners.workshop.subtitleVi === 'ZZ Banner workshop mới' && st.banners.workshop.subtitleEn === 'ZZ New workshop banner' && /^\/uploads\/images\//.test(wsImg) && /^\/uploads\/images\//.test(svImg) && existsSync(PUB + wsImg), st.banners.workshop);
      const hv = hero(await pub('/giai-phap/workshop')); const he = hero(await pub('/giai-phap/workshop', 'en'));
      check('public Workshop banner: new line (VI/EN) over the image', hv.sub === 'ZZ Banner workshop mới' && he.sub === 'ZZ New workshop banner' && hv.cls === 'page-hero has-image' && hv.image === wsImg, { hv, he });
      const svc = await d.collection('services').findOne({});
      const sd = hero(await pub(`/dich-vu/${svc.slug}`));
      check('service detail page shares the Dịch vụ image and keeps its own subtitle', sd.image === svImg && sd.sub === decode(svc.summaryVi || '').trim(), sd);
      check('other banners unchanged', hero(await pub('/giai-phap/dao-tao')).sub === BANNERS.find((x) => x.key === 'dao-tao').defaultVi && !hero(await pub('/giai-phap/dao-tao')).image);
      await nav('/giai-phap/workshop');
      const bgOk = await ev(`(async () => { const s = getComputedStyle(document.querySelector('.page-hero')).backgroundImage; const url = (s.match(/url\\("([^"]+)"\\)/) || [])[1]; if (!url) return { s }; const img = new Image(); img.src = url; await img.decode().catch(() => {}); return { url, w: img.naturalWidth }; })()`);
      check('banner background image actually loads', bgOk.w > 0, bgOk);
      // Clear the text + remove the image → default back, file deleted
      await nav('/admin/cai-dat?tab=banners');
      const savedRow = (await rowsNow()).find((r) => r.key === 'workshop');
      check('after saving, the Workshop row shows "Đã sửa" + "Có ảnh" and the new line', savedRow.badges === 'custom,image' && savedRow.line === 'ZZ Banner workshop mới' && !savedRow.open, savedRow);
      await click('#banner-workshop [data-banner-toggle]'); await sleep(500);
      await setVal('#bannerVi_workshop', ''); await setVal('#bannerEn_workshop', '');
      await click('input[name="removeBanner_workshop"]');
      await save();
      st = await getSettings();
      const back = hero(await pub('/giai-phap/workshop'));
      check('cleared: default line back, image gone, file deleted; services image kept', back.sub === BANNERS.find((x) => x.key === 'workshop').defaultVi && !back.image && !st.banners.workshop.image && !existsSync(PUB + wsImg) && st.banners.services.image === svImg, { back, ws: st.banners.workshop });
      // Home hero with nothing uploaded (emptied in the database here; restoreSettingsNow puts the original back):
      // Trang chủ shows the built-in photo with its own description, and the admin Home tab previews it
      await d.collection('sitesettings').updateOne({ _id: settingsBackup._id }, { $set: { 'heroImages.home': null } });
      await reloadSettings();
      const BUILT_IN = '/assets/home/hero-vex-iq.jpg';
      const heroArt = (html) => { const m = html.match(/<div class="home-hero-art">([\s\S]*?)<\/div>/); return m ? m[1] : ''; };
      const artVi = heroArt(await pub('/')), artEn = heroArt(await pub('/', 'en'));
      check('home hero, nothing uploaded: the built-in photo, described in VI and EN', artVi.includes(`src="${BUILT_IN}?w=800"`) && /alt="Học sinh điều khiển robot VEX IQ/.test(artVi) && /alt="Students driving VEX IQ robots/.test(artEn), { artVi, artEn });
      check('home link preview uses the built-in photo; other pages keep the site picture', /<meta property="og:image" content="[^"]*\/assets\/home\/hero-vex-iq\.jpg\?w=1200"/.test(await pub('/')) && !(await pub('/lien-he')).includes('hero-vex-iq'));
      const builtImg = await fetch(BASE + BUILT_IN + '?w=800');
      check('the built-in photo loads', builtImg.status === 200 && /^image\//.test(builtImg.headers.get('content-type')), builtImg.status);
      await nav('/admin/cai-dat?tab=home');
      check('?tab=home opens the Home tab', await ev(`!document.querySelector('[data-panel="home"]').hidden && document.querySelector('[data-panel="brand"]').hidden`));
      const adminBuiltIn = await ev(`(() => { const p = document.querySelector('[data-panel="home"] [data-hero-builtin]'); return { src: p && p.querySelector('img').getAttribute('src'), w: p && p.querySelector('img').naturalWidth, hint: p && p.nextElementSibling.textContent, remove: !!document.querySelector('input[name="removeHeroHome"]') }; })()`);
      check('admin Home tab: previews the built-in photo with a hint, no "remove" box', adminBuiltIn.src === `${BUILT_IN}?w=480` && adminBuiltIn.w > 0 && /ảnh có sẵn/.test(adminBuiltIn.hint || '') && !adminBuiltIn.remove, adminBuiltIn);
      // Title override + uploaded image
      await setVal('#heroTitleVi', 'ZZ Tiêu đề trang chủ');
      await setFiles('input[name="heroHome"]', [PHOTO]);
      const t2 = await save();
      st = await getSettings(); if (st.heroImages.home) newFiles.add(st.heroImages.home);
      let home = await pub('/');
      check('home hero: title override + new image shown; returns to Home tab', home.includes('<h1>ZZ Tiêu đề trang chủ</h1>') && home.includes(`src="${st.heroImages.home}?w=800"`) && t2.url === '/admin/cai-dat?tab=home', { t2, img: st.heroImages.home });
      const enTitle = (await pub('/', 'en')).match(/<h1>([^<]+)<\/h1>/)[1];
      check('EN home title is still the default text', enTitle && !enTitle.includes('ZZ'), enTitle);
      await setVal('#heroTitleVi', '');
      await save();
      home = await pub('/');
      check('cleared title → default home title back', !home.includes('ZZ Tiêu đề trang chủ') && home.includes('<h1>Giải pháp công nghệ'), (home.match(/<h1>([^<]+)/) || [])[1]);
      check('an uploaded picture replaces the built-in one (described as "MTG")', !heroArt(home).includes(BUILT_IN) && heroArt(home).includes('alt="MTG"'), heroArt(home));
      // Removing the uploaded picture brings the built-in photo back
      await nav('/admin/cai-dat?tab=home');
      await click('input[name="removeHeroHome"]');
      await save();
      st = await getSettings();
      check('"Xóa ảnh" on the home picture → the built-in photo is back', !st.heroImages.home && heroArt(await pub('/')).includes(`src="${BUILT_IN}?w=800"`), st.heroImages);
      // Logo
      await nav('/admin/cai-dat');
      await setFiles('input[name="logo"]', [PHOTO2]);
      await save();
      st = await getSettings(); newFiles.add(st.logo);
      check('logo uploaded in Cài đặt chung shows in the site header (as a lighter 480 px copy)', (await pub('/')).includes(`class="logo-img" src="${st.logo}?w=480"`), st.logo);
      check('the previous logo file is kept on disk', existsSync(PUB + settingsBackup.logo));
      // Company info
      await nav('/admin/thong-tin-cong-ty');
      const ci = await ev(`({ logoField: !!document.querySelector('input[name="logo"]'), heroField: !!document.querySelector('[name^="hero"]') })`);
      check('Thông tin công ty has no logo/hero fields any more', !ci.logoField && !ci.heroField, ci);
      await setVal('#phone', '0999 000 111');
      await setVal('#companyProfile', 'ZZ Giới thiệu công ty thử nghiệm');
      const t3 = await save();
      check('company info saves (green toast) and shows on Về MTG / Liên hệ', t3.shown && !t3.error && (await pub('/ve-mtg')).includes('ZZ Giới thiệu công ty thử nghiệm') && (await pub('/lien-he')).includes('0999 000 111'), t3);
      await b.viewport(390, 844);
      await nav('/admin/cai-dat?tab=banners');
      check('390px: settings page has no horizontal overflow', (await ev('document.documentElement.scrollWidth - innerWidth')) <= 1);
    } finally {
      await restoreSettingsNow();
      const keep = new Set([settingsBackup.logo, settingsBackup.heroImages && settingsBackup.heroImages.home].filter(Boolean));
      newFiles.forEach((u) => { if (u && !keep.has(u)) { try { unlinkSync(PUB + u); } catch {} } });
    }
    // The original logo, as its 480 px copy when it is a JPG/PNG (an SVG stays as it is)
    check('after the test the site shows the original logo again', (await pub('/')).includes(`class="logo-img" src="${settingsBackup.logo}${/\.(jpe?g|png)$/i.test(settingsBackup.logo || '') ? '?w=480' : ''}"`));
  });

  await part(b, 'company introduction is plain text', async () => {
    const original = settingsBackup;
    const post = (vi, en) => fetch(BASE + '/admin/thong-tin-cong-ty', { method: 'POST', redirect: 'manual', headers: { cookie: `connect.sid=${admin.sid}` },
      body: new URLSearchParams({ companyProfile: vi, companyProfileEn: en, address: original.contactInfo?.address || '', phone: original.contactInfo?.phone || '', email: original.contactInfo?.email || '', mapEmbedUrl: original.contactInfo?.mapEmbedUrl || '' }) });
    const about = async (lang) => (await fetch(BASE + '/ve-mtg', { headers: { cookie: `lang=${lang}` } })).text();
    try {
      const r = await post('<p>Đoạn <strong>một</strong>.</p><p>Đoạn hai &amp; ba.</p>', 'First <b>para</b>.<br>Same para, new line.\r\n\r\nSecond para.');
      const saved = await d.collection('sitesettings').findOne({});
      check('save redirects back to Thông tin công ty', r.status === 302 && r.headers.get('location') === '/admin/thong-tin-cong-ty', r.status);
      check('VI saved without tags', saved.companyProfile === 'Đoạn một.\n\nĐoạn hai & ba.', saved.companyProfile);
      check('EN saved without tags', saved.companyProfileEn === 'First para.\nSame para, new line.\n\nSecond para.', saved.companyProfileEn);
      // The chat and tax code boxes start empty on an older settings record: compare with them filled in
      const contact = (c) => JSON.stringify(Object.entries({ zalo: '', messenger: '', taxCode: '', registration: '', ...c }).sort());
      check('contact details untouched', contact(saved.contactInfo) === contact(original.contactInfo), { saved: saved.contactInfo, original: original.contactInfo });
      const page = await (await adminGet('/admin/thong-tin-cong-ty')).text();
      check('the form shows the plain-text hint and the text without tags', page.includes('Chỉ nhập văn bản thường, không cần thẻ HTML.') && /name="companyProfile" rows="\d+">Đoạn một\.\n\nĐoạn hai &amp; ba\.<\/textarea>/.test(page));
      let html = await about('vi');
      check('About VI: two paragraphs, & shown correctly', html.includes('<p>Đoạn một.</p>\n<p>Đoạn hai &amp; ba.</p>'));
      html = await about('en');
      check('About EN: line break + second paragraph', html.includes('<p>First para.<br>Same para, new line.</p>\n<p>Second para.</p>'));
      await post('<script>alert(1)</script>Văn bản', 'x');
      html = await about('vi');
      check('script tag stripped on save, nothing injected on page', !html.includes('<script>alert(1)</script>') && html.includes('<p>alert(1)Văn bản</p>'));
    } finally {
      await restoreSettingsNow();
    }
    const back = await d.collection('sitesettings').findOne({});
    check('real introduction restored exactly', back.companyProfile === original.companyProfile && back.companyProfileEn === original.companyProfileEn);
  });

  await part(b, 'Chính sách bảo mật text (Thông tin công ty)', async () => {
    const original = settingsBackup;
    const ci = original.contactInfo || {};
    const { defaultPolicy } = appRequire('./lib/privacy-policy.js');
    const post = (fields) => fetch(BASE + '/admin/thong-tin-cong-ty', { method: 'POST', redirect: 'manual', headers: { cookie: `connect.sid=${admin.sid}` },
      body: new URLSearchParams({ companyProfile: original.companyProfile || '', companyProfileEn: original.companyProfileEn || '', address: ci.address || '', phone: ci.phone || '', email: ci.email || '', mapEmbedUrl: ci.mapEmbedUrl || '', ...fields }) });
    const policy = async (lang) => (await fetch(BASE + '/chinh-sach-bao-mat', { headers: { cookie: `lang=${lang}` } })).text();
    try {
      await post({ privacyPolicy: '', privacyPolicyEn: '' });
      const form = await (await adminGet('/admin/thong-tin-cong-ty')).text();
      check('the admin boxes start with the draft (filled with the address), marked as a draft to check', form.includes('id="privacyPolicy" name="privacyPolicy"') && form.includes('1. Chúng tôi là ai') && form.includes('1. Who we are')
        && form.includes('data-privacy-draft-note') && /Nghị định 13\/2023/.test(form) && (!ci.address || form.includes(ci.address)));
      check('no contact email yet → the admin is told the policy points to the Liên hệ page', !!ci.email === !form.includes('data-privacy-no-email'));
      // The draft sent back unchanged (a plain "Lưu" of the page) stays "default"
      await post({ privacyPolicy: defaultPolicy('vi', original), privacyPolicyEn: defaultPolicy('en', original) });
      let saved = await d.collection('sitesettings').findOne({});
      check('saving the unchanged draft keeps it as the default (follows later contact changes)', saved.privacyPolicy === '' && saved.privacyPolicyEn === '', { vi: (saved.privacyPolicy || '').slice(0, 40) });
      // Own text: plain text, a single numbered line becomes a heading
      await post({ privacyPolicy: 'ZZ chính sách <b>thử</b>.\n\n1. Mục một\n\n- điểm a\n- điểm b', privacyPolicyEn: '' });
      saved = await d.collection('sitesettings').findOne({});
      check('own VI text saved as plain text', saved.privacyPolicy === 'ZZ chính sách thử.\n\n1. Mục một\n\n- điểm a\n- điểm b', saved.privacyPolicy);
      let vi = await policy('vi');
      check('the page shows it: paragraph, "1. Mục một" as a heading, the list', vi.includes('<p>ZZ chính sách thử.</p>') && vi.includes('<h2>1. Mục một</h2>') && vi.includes('<li>điểm a</li><li>điểm b</li>') && !vi.includes('Chúng tôi là ai'));
      check('… English still shows the draft', (await policy('en')).includes('Decree 13/2023'));
      check('a save without the policy boxes (older form) leaves the text alone', (await post({}), (await d.collection('sitesettings').findOne({})).privacyPolicy === saved.privacyPolicy));
      await post({ privacyPolicy: '   ', privacyPolicyEn: '' });
      vi = await policy('vi');
      check('an empty box brings the draft back', vi.includes('<h2>1. Chúng tôi là ai</h2>') && !vi.includes('ZZ chính sách'));
    } finally {
      await restoreSettingsNow();
    }
    const back = await d.collection('sitesettings').findOne({});
    check('policy text restored exactly', (back.privacyPolicy || '') === (original.privacyPolicy || '') && (back.privacyPolicyEn || '') === (original.privacyPolicyEn || ''));
  });

  await part(b, 'Điều khoản sử dụng text (Thông tin công ty)', async () => {
    const original = settingsBackup;
    const ci = original.contactInfo || {};
    const { defaultTerms } = appRequire('./lib/terms-of-use.js');
    const post = (fields) => fetch(BASE + '/admin/thong-tin-cong-ty', { method: 'POST', redirect: 'manual', headers: { cookie: `connect.sid=${admin.sid}` },
      body: new URLSearchParams({ companyProfile: original.companyProfile || '', companyProfileEn: original.companyProfileEn || '', address: ci.address || '', phone: ci.phone || '', email: ci.email || '', mapEmbedUrl: ci.mapEmbedUrl || '', ...fields }) });
    const terms = async (lang) => (await fetch(BASE + '/dieu-khoan-su-dung', { headers: { cookie: `lang=${lang}` } })).text();
    try {
      await post({ termsOfUse: '', termsOfUseEn: '' });
      const form = await (await adminGet('/admin/thong-tin-cong-ty')).text();
      check('the admin boxes start with the draft (filled with the address), marked as a draft to check, with a link to the page',
        form.includes('id="termsOfUse" name="termsOfUse"') && form.includes('id="termsOfUseEn" name="termsOfUseEn"') && form.includes('1. Về website') && form.includes('1. About the website')
        && form.includes('data-terms-draft-note') && form.includes('href="/dieu-khoan-su-dung"') && (!ci.address || form.includes(ci.address)));
      // The draft sent back unchanged (a plain "Lưu" of the page) stays "default"
      await post({ termsOfUse: defaultTerms('vi', original), termsOfUseEn: defaultTerms('en', original) });
      let saved = await d.collection('sitesettings').findOne({});
      check('saving the unchanged draft keeps it as the default (follows later contact changes)', saved.termsOfUse === '' && saved.termsOfUseEn === '', { vi: (saved.termsOfUse || '').slice(0, 40) });
      // Own text: plain text, a single numbered line becomes a heading
      await post({ termsOfUse: 'ZZ điều khoản <b>thử</b>.\n\n1. Mục một\n\n- điểm a\n- điểm b', termsOfUseEn: '' });
      saved = await d.collection('sitesettings').findOne({});
      check('own VI text saved as plain text', saved.termsOfUse === 'ZZ điều khoản thử.\n\n1. Mục một\n\n- điểm a\n- điểm b', saved.termsOfUse);
      let vi = await terms('vi');
      check('the page shows it: paragraph, "1. Mục một" as a heading, the list', vi.includes('<p>ZZ điều khoản thử.</p>') && vi.includes('<h2>1. Mục một</h2>') && vi.includes('<li>điểm a</li><li>điểm b</li>') && !vi.includes('Về website'));
      check('… English still shows the draft', (await terms('en')).includes('<h2>1. About the website</h2>'));
      check('… and the Chính sách bảo mật is untouched', saved.privacyPolicy === (original.privacyPolicy || ''));
      check('a save without the terms boxes (older form) leaves the text alone', (await post({}), (await d.collection('sitesettings').findOne({})).termsOfUse === saved.termsOfUse));
      await post({ termsOfUse: '   ', termsOfUseEn: '' });
      vi = await terms('vi');
      check('an empty box brings the draft back', vi.includes('<h2>1. Về website</h2>') && !vi.includes('ZZ điều khoản'));
    } finally {
      await restoreSettingsNow();
    }
    const back = await d.collection('sitesettings').findOne({});
    check('terms text restored exactly', (back.termsOfUse || '') === (original.termsOfUse || '') && (back.termsOfUseEn || '') === (original.termsOfUseEn || ''));
  });

  await part(b, 'Thông tin công ty: tax code and the map on Liên hệ', async () => {
    const original = settingsBackup;
    const ci = original.contactInfo || {};
    const cookie = `connect.sid=${admin.sid}`;
    const base = { companyProfile: original.companyProfile || '', companyProfileEn: original.companyProfileEn || '', address: ci.address || '', phone: ci.phone || '', email: ci.email || '' };
    const post = (fields) => fetch(BASE + '/admin/thong-tin-cong-ty', { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ ...base, ...fields }) });
    const saved = async () => ((await d.collection('sitesettings').findOne({})).contactInfo || {});
    const get = async (path) => { const r = await fetch(BASE + path); return { csp: r.headers.get('content-security-policy') || '', html: await r.text() }; };
    const MAP = 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3724!2d105.79!3d21.03';
    const CODE = `<iframe src="${MAP}" width="600" height="450" style="border:0;" allowfullscreen="" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`;
    const LONG = 'do Sở Kế hoạch và Đầu tư Thành phố Hà Nội cấp lần đầu ngày 01/01/2020, đăng ký thay đổi lần thứ 3 ngày 15/06/2025';
    try {
      // Empty boxes: nothing shown anywhere
      let r = await post({ mapEmbedUrl: '', taxCode: '', registration: '', zalo: ci.zalo || '', messenger: ci.messenger || '' });
      let c = await get('/lien-he');
      check('empty map box → no map on Liên hệ', r.status === 302 && !c.html.includes('data-contact-map'));
      // Về MTG: with no map pasted, Google's map of the company address, beside the address and contacts
      const ADDR = 'ZZ Số 4A, ngõ 148 Hoàng Ngân, Hà Nội';
      await post({ mapEmbedUrl: '', address: ADDR });
      let ab = await get('/ve-mtg');
      const abSrc = (ab.html.match(/data-about-map[^>]*>\s*<iframe src="([^"]+)"/) || [])[1] || '';
      const abUrl = abSrc ? new URL(abSrc.replace(/&amp;/g, '&')) : null;
      check('Về MTG, no map pasted: Google\'s map of the address (lazy, titled), the address shown, an "Open in Google Maps" link in a new tab',
        abUrl && abUrl.origin === 'https://www.google.com' && abUrl.pathname === '/maps' && abUrl.searchParams.get('q') === ADDR && abUrl.searchParams.get('output') === 'embed'
        && /data-about-map[^>]*>\s*<iframe[^>]*loading="lazy"/.test(ab.html) && ab.html.includes(`title="Bản đồ: ${ADDR}"`) && ab.html.includes(`data-about-address>${ADDR}</p>`)
        && /<a class="btn btn-ghost btn-sm about-visit-open" href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=[^"]+" target="_blank" rel="noopener" data-about-directions>/.test(ab.html), abSrc);
      const abEn = await fetch(BASE + '/ve-mtg', { headers: { cookie: 'lang=en' } }).then((x) => x.text());
      check('Về MTG in English: "Visit MTG", an English map, "Open in Google Maps (opens in a new tab)"', abEn.includes('Visit MTG') && /data-about-map[^>]*>\s*<iframe src="[^"]*hl=en/.test(abEn) && abEn.includes('Open in Google Maps ↗<span class="sr-only"> (opens in a new tab)</span>') && abEn.includes('data-map-hint="Click to use the map"'));
      await post({ mapEmbedUrl: '', address: '' });
      check('no address and no map: no "Văn phòng MTG" section on Về MTG', !(await get('/ve-mtg')).html.includes('id="ban-do"'));
      await post({ mapEmbedUrl: '', address: ci.address || '' });
      check('empty tax code → no line in the footer or on Về MTG', !c.html.includes('data-footer-tax') && !(await get('/ve-mtg')).html.includes('data-about-tax'));
      check('the content policy allows frames from this site and www.google.com only', /frame-src 'self' https:\/\/www\.google\.com(;|$)/.test(c.csp), c.csp);
      const form = await (await adminGet('/admin/thong-tin-cong-ty')).text();
      check('the admin form has the tax code, issued-by and map boxes with their hints', ['id="taxCode" name="taxCode"', 'id="registration" name="registration"', 'id="mapEmbedUrl" name="mapEmbedUrl"', 'id="mapHint"', 'Nhúng bản đồ'].every((s) => form.includes(s)));

      // The whole "Embed a map" code and a tax code with where it was issued
      r = await post({ mapEmbedUrl: CODE, taxCode: ' 0109876543 ', registration: `  ${LONG}  ` });
      let s = await saved();
      check('saved: the map address taken from the pasted code, the tax code and "issued by" trimmed', r.status === 302 && s.mapEmbedUrl === MAP && s.taxCode === '0109876543' && s.registration === LONG, s);
      check('… the saved chat links are untouched', s.zalo === (ci.zalo || '') && s.messenger === (ci.messenger || ''));
      c = await get('/lien-he');
      check('Liên hệ shows the map: Google embed, lazy, titled with the address', c.html.includes(`<iframe src="${MAP}"`) && /<iframe[^>]*loading="lazy"/.test(c.html) && c.html.includes(`title="Bản đồ: ${ci.address || 'MTG'}"`));
      check('the footer shows "Mã số doanh nghiệp: …, issued by …"', c.html.includes(`data-footer-tax>Mã số doanh nghiệp: 0109876543, ${LONG}</p>`));
      const about = await get('/ve-mtg');
      check('Về MTG shows it too', about.html.includes('data-about-tax') && about.html.includes('0109876543'));
      check('Về MTG uses the pasted map instead of the address map', new RegExp(`data-about-map[^>]*>\\s*<iframe src="${MAP.replace(/[.*+?^${}()|[\]\\!]/g, '\\$&')}"`).test(about.html));
      const home = await get('/');
      check('Google\'s company card (Trang chủ) carries the tax code', /"taxID":\s*"0109876543"/.test(home.html));
      const policy = (await get('/chinh-sach-bao-mat')).html;
      check('the privacy draft names the tax code and Google Maps', (original.privacyPolicy || policy.includes('Mã số doanh nghiệp: 0109876543')) && (original.privacyPolicy || policy.includes('Google Maps')));
      const en = await fetch(BASE + '/lien-he', { headers: { cookie: 'lang=en' } }).then((x) => x.text());
      check('English: "Business registration no." and the map titled "Map: …"', en.includes('Business registration no.: 0109876543') && en.includes(`title="Map: ${ci.address || 'MTG'}"`));

      // Something that isn't a Google Maps embed: refused, the rest saved, the old map kept, the staff told why
      r = await post({ mapEmbedUrl: 'https://maps.app.goo.gl/abc123', taxCode: '0109876543', registration: '', phone: ci.phone || '' });
      s = await saved();
      const notice = await (await adminGet('/admin/thong-tin-cong-ty')).text();
      check('a normal map link is refused: old map kept, the other boxes saved', r.status === 302 && s.mapEmbedUrl === MAP && s.registration === '', s);
      check('… with a red notice saying how to copy the embed code', notice.includes('không phải mã nhúng của Google Maps'));
      r = await post({ mapEmbedUrl: '<iframe src="https://evil.example/x"></iframe>', taxCode: '0109876543' });
      check('an iframe of another website is refused too', (await saved()).mapEmbedUrl === MAP);

      // An older form without the new boxes keeps them
      await post({ mapEmbedUrl: MAP, taxCode: '0109876543', registration: 'do Sở cấp' });
      await fetch(BASE + '/admin/thong-tin-cong-ty', { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams(base) });
      s = await saved();
      check('a save without the map / tax boxes leaves them alone', s.mapEmbedUrl === MAP && s.taxCode === '0109876543' && s.registration === 'do Sở cấp', s);

      // Tags typed in are dropped; emptying the boxes removes the map and the line
      await post({ mapEmbedUrl: '', taxCode: '<b>0109876543</b>', registration: '<script>x</script>do Sở cấp' });
      s = await saved();
      check('tags in the tax code boxes are removed', s.taxCode === '0109876543' && !/[<>]/.test(s.registration), s);
      c = await get('/lien-he');
      check('emptying the map box takes the map off Liên hệ', s.mapEmbedUrl === '' && !c.html.includes('data-contact-map'));
    } finally {
      await restoreSettingsNow();
    }
    const back = (await d.collection('sitesettings').findOne({})).contactInfo || {};
    check('contact details restored exactly', ['address', 'phone', 'email', 'mapEmbedUrl', 'zalo', 'messenger', 'taxCode', 'registration'].every((k) => (back[k] || '') === (ci[k] || '')), back);

    // Về MTG's "Văn phòng MTG" in the browser (with the real address): beside the map on a wide screen, the map under
    // the text on a phone with no sideways scroll, no map when printed
    if (back.address) {
      const layout = () => ev(`(() => { const t = document.querySelector('.about-visit-text').getBoundingClientRect(), m = document.querySelector('[data-about-map]').getBoundingClientRect();
        return { side: m.left >= t.right - 1, below: m.top >= t.bottom - 1, mapW: Math.round(m.width), wide: document.documentElement.scrollWidth - document.documentElement.clientWidth }; })()`);
      await b.viewport(1280, 900); await b.nav('/ve-mtg', 300);
      const wideL = await layout();

      // The cover over the map: the wheel scrolls the page; a click takes the cover away; leaving or Esc brings it back
      const centre = async () => { await ev(`document.getElementById('ban-do').scrollIntoView({ block: 'center', behavior: 'instant' })`); await sleep(300);
        return ev(`(() => { const r = document.querySelector('[data-about-map]').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`); };
      const onTop = (p) => ev(`(() => { const e = document.elementFromPoint(${p.x}, ${p.y}); return e ? (e.closest('[data-map-shield]') ? 'cover' : e.tagName) : null; })()`);
      const active = () => ev(`document.querySelector('[data-about-map]').classList.contains('is-active')`);
      let mp = await centre();
      await b.mouse('mouseMoved', mp); await sleep(400);
      const hint = await ev(`(() => { const h = document.querySelector('[data-about-map] .map-shield-hint'); return { text: h.textContent, opacity: getComputedStyle(h).opacity }; })()`);
      const covered = await onTop(mp);
      const y0 = await ev('scrollY');
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: mp.x, y: mp.y, deltaX: 0, deltaY: 300 }); await sleep(900);
      const y1 = await ev('scrollY');
      mp = await centre();
      await b.mouse('mouseMoved', mp); await b.mouse('mousePressed', mp, { button: 'left', buttons: 1, clickCount: 1 }); await b.mouse('mouseReleased', mp, { button: 'left', buttons: 0, clickCount: 1 }); await sleep(200);
      const afterClick = { active: await active(), top: await onTop(mp) };
      await b.mouse('mouseMoved', { x: 5, y: 5 }); await sleep(200);
      const afterLeave = await active();
      await b.mouse('mouseMoved', mp); await b.mouse('mousePressed', mp, { button: 'left', buttons: 1, clickCount: 1 }); await b.mouse('mouseReleased', mp, { button: 'left', buttons: 0, clickCount: 1 }); await sleep(200);
      await b.key('Escape', 'Escape', 27); await sleep(200);
      const afterEsc = await active();
      check('the map has a cover: the wheel over it scrolls the page, a click uncovers the map, leaving it or Esc covers it again; the hint "Bấm để dùng bản đồ" shows on hover',
        covered === 'cover' && y1 - y0 > 100 && afterClick.active && afterClick.top === 'IFRAME' && !afterLeave && !afterEsc && hint.text === 'Bấm để dùng bản đồ' && hint.opacity === '1',
        { covered, scrolled: y1 - y0, afterClick, afterLeave, afterEsc, hint });
      await b.viewport(390, 844); await b.nav('/ve-mtg', 300);
      const phoneL = await layout();
      await ev(`document.getElementById('ban-do').scrollIntoView()`); await b.shot('about-map-390');
      await b.printMedia(true); await sleep(150);
      const printed = await ev(`({ map: getComputedStyle(document.querySelector('[data-about-map]')).display, address: getComputedStyle(document.querySelector('[data-about-address]')).display })`);
      await b.printMedia(false); await b.viewport(1280, 900);
      check('Về MTG, Văn phòng MTG: the map beside the address (1280px), under it on a phone (390px, no sideways scroll); printed without the map',
        wideL.side && phoneL.below && phoneL.mapW > 300 && phoneL.wide === 0 && printed.map === 'none' && printed.address !== 'none', { wideL, phoneL, printed });
    }
  });

  await part(b, 'content forms save plain text', async () => {
    const cookie = `connect.sid=${admin.sid}`;
    const PASTED = '<p>Giới thiệu <strong>ngắn</strong>.</p><ul><li>Ý một</li><li>Ý hai</li></ul>';
    const TYPED = 'Intro line.\r\nSecond line.\r\n\r\n- Point A\r\n- Point B';
    const EXPECT_VI = 'Giới thiệu ngắn.\n\n- Ý một\n- Ý hai';
    const EXPECT_EN = 'Intro line.\nSecond line.\n\n- Point A\n- Point B';
    const HTML_VI = '<p>Giới thiệu ngắn.</p>\n<ul><li>Ý một</li><li>Ý hai</li></ul>';
    const HTML_EN = '<p>Intro line.<br>Second line.</p>\n<ul><li>Point A</li><li>Point B</li></ul>';
    const adminPost = (path, fields) => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.append(k, v); return fetch(BASE + path, { method: 'POST', body: fd, redirect: 'manual', headers: { cookie } }); };
    const page = (path, lang) => pub(path, lang);
    const service = await d.collection('services').findOne({ slug: 'tu-van-du-hoc' });
    try {
      for (const p of ['/admin/san-pham/moi', '/admin/du-an/moi', '/admin/tin-tuc/moi', `/admin/dich-vu/${service._id}/sua`]) {
        const html = await (await fetch(BASE + p, { headers: { cookie } })).text();
        check(`${p}: 2 plain-text hints, no "HTML đơn giản"`, (html.match(/Chỉ nhập văn bản thường/g) || []).length === 2 && !html.includes('HTML đơn giản'));
      }
      await adminPost('/admin/san-pham/moi', { nameVi: `${MARK} thiết bị`, nameEn: `${MARK} device`, category: 'stem-equipment', subcategory: '', descriptionVi: PASTED, descriptionEn: TYPED, order: '0' });
      const prod = await d.collection('products').findOne({ nameVi: `${MARK} thiết bị` });
      check('product saved as plain text (VI pasted HTML, EN typed)', prod && prod.descriptionVi === EXPECT_VI && prod.descriptionEn === EXPECT_EN, prod && [prod.descriptionVi, prod.descriptionEn]);
      check('equipment page VI shows paragraph + list', (await page(`/giai-phap/thiet-bi/${prod._id}`, 'vi')).includes(`<div class="prose-text prose-text-start">${HTML_VI}</div>`));
      check('equipment page EN shows line break + list', (await page(`/giai-phap/thiet-bi/${prod._id}`, 'en')).includes(`<div class="prose-text prose-text-start">${HTML_EN}</div>`));
      await adminPost('/admin/du-an/moi', { titleVi: `${MARK} dự án`, titleEn: '', schoolName: '', location: '', descriptionVi: PASTED, descriptionEn: TYPED, order: '0' });
      const proj = await d.collection('projects').findOne({ titleVi: `${MARK} dự án` });
      check('project saved as plain text', proj && proj.descriptionVi === EXPECT_VI && proj.descriptionEn === EXPECT_EN);
      check('project page shows paragraph + list', (await page(`/giai-phap/du-an/${proj._id}`, 'vi')).includes(HTML_VI));
      await adminPost('/admin/tin-tuc/moi', { titleVi: `${MARK} tin`, titleEn: '', bodyVi: PASTED, bodyEn: TYPED, published: 'on' });
      const art = await d.collection('articles').findOne({ titleVi: `${MARK} tin` });
      check('article saved as plain text', art && art.bodyVi === EXPECT_VI && art.bodyEn === EXPECT_EN);
      check('article page EN shows formatted body', (await page(`/tin-tuc/${art._id}`, 'en')).includes(`<div class="prose-text">${HTML_EN}</div>`));
      await adminPost(`/admin/dich-vu/${service._id}/sua`, { titleVi: service.titleVi, titleEn: service.titleEn, summaryVi: service.summaryVi, summaryEn: service.summaryEn, bodyVi: PASTED, bodyEn: TYPED, order: String(service.order || 0) });
      const svc = await d.collection('services').findOne({ _id: service._id });
      check('service saved as plain text', svc.bodyVi === EXPECT_VI && svc.bodyEn === EXPECT_EN);
      check('service page shows paragraph + list', (await page('/dich-vu/tu-van-du-hoc', 'vi')).includes(`<div class="prose-text prose-text-start">${HTML_VI}</div>`));
      // Real content
      let html = await page('/san-pham/robot-leo-cau-thang', 'vi');
      const lis = (html.match(/<div class="prose-text prose-text-start">[\s\S]*?<\/div>/) || [''])[0].match(/<li>/g) || [];
      check('stair robot page: paragraph + 4-item list', html.includes('<div class="prose-text prose-text-start"><p>Máy leo cầu thang') && lis.length === 4, lis.length);
      for (const p of ['/', '/san-pham']) {
        html = await page(p, 'vi');
        const cards = [...html.matchAll(/<div class="card-body">\s*<h3>[^<]*<\/h3>\s*<p>([^<]*)<\/p>/g)].map((m) => m[1]);
        check(`${p}: product card previews have no "<p>" / "&lt;"`, cards.length >= 4 && cards.every((t) => !t.includes('&lt;') && !t.startsWith('- ')), cards.slice(0, 2));
      }
      html = await page('/dich-vu/trai-nghiem-stem', 'vi');
      check('real service page renders a paragraph', html.includes('<div class="prose-text prose-text-start"><p>Học qua trải nghiệm – Lớn lên cùng STEM.</p>'));
    } finally {
      await d.collection('services').replaceOne({ _id: service._id }, service);
      for (const [c, f] of [['products', 'nameVi'], ['projects', 'titleVi'], ['articles', 'titleVi']]) await d.collection(c).deleteMany({ [f]: { $regex: '^' + MARK } });
    }
  });

  await part(b, 'service editor: content cards, block headings, English and card pictures', async () => {
    const cookie = `connect.sid=${admin.sid}`;
    const { DU_HOC_CONTENT } = appRequire('./lib/service-content.js');
    const A = '/assets/dich-vu/du-hoc/';
    const PHOTO = `${PUB}/assets/giai-phap/workshop/hoc-sinh-lap-trinh.jpg`;
    const UPLOADS = `${PUB}/uploads/images`;
    const service = await d.collection('services').findOne({ slug: 'tu-van-du-hoc' });
    const id = service._id;
    const get = () => d.collection('services').findOne({ _id: id });
    const post = (fields, files = {}) => {
      const fd = new FormData();
      for (const [k, v] of Object.entries(fields)) [].concat(v).forEach((x) => fd.append(k, x));
      for (const [k, p] of Object.entries(files)) fd.append(k, new Blob([readFileSync(p)], { type: 'image/jpeg' }), `zz-${k}.jpg`);
      return fetch(`${BASE}/admin/dich-vu/${id}/sua`, { method: 'POST', body: fd, redirect: 'manual', headers: { cookie } });
    };
    const base = { titleVi: service.titleVi, titleEn: service.titleEn, summaryVi: service.summaryVi, summaryEn: service.summaryEn, bodyVi: 'ZZ nội dung', bodyEn: 'ZZ body' };
    const heroOf = (html) => { const f = (html.match(/<figure class="service-hero">[\s\S]*?<\/figure>/) || [''])[0];
      return { img: ((f.match(/<img src="([^"?]+)/) || [])[1]) || null, alt: decode((f.match(/ alt="([^"]*)"/) || [])[1] || ''), link: /<a[\s>]/.test(f), caption: f.includes('<figcaption') }; };
    // The steps: a vertical process trail (numbered stops, title and text)
    const trailOf = (html) => { const o = (html.match(/<ol class="process-trail is-vertical" style="--steps:(\d+);">([\s\S]*?)<\/ol>/) || []);
      return { steps: +(o[1] || 0), items: [...(o[2] || '').matchAll(/<li class="trail-step" style="--i:(\d+);">\s*<span class="trail-node" aria-hidden="true">(\d+)<\/span>\s*<div class="trail-body">\s*<h3>([^<]*)<\/h3>/g)].map((m) => [+m[1], +m[2], decode(m[3])]) }; };
    const cardsOf = (html) => [...html.matchAll(/<div class="profile-card tone-(\w+)">[\s\S]*?<h3>([^<]*)<\/h3>([\s\S]*?)<\/ul>/g)].map((m) => ({ tone: m[1], title: decode(m[2]), items: [...m[3].matchAll(/<li>([^<]*)<\/li>/g)].map((x) => decode(x[1])) }));
    const h2s = (html) => [...html.matchAll(/<div class="service-section">\s*<h2>([^<]*)<\/h2>/g)].map((m) => decode(m[1]));
    // The card inside the Dịch vụ landing grid (the header menu links to the page too, so start at the grid)
    const cardPic = async (lang = 'vi') => { const g = await pub('/dich-vu', lang); const h = g.slice(g.indexOf('service-cards')); const a = h.slice(h.indexOf('href="/dich-vu/tu-van-du-hoc"')); return ((a.slice(0, a.indexOf('</a>')).match(/<img src="([^"?]+)/) || [])[1]) || null; };
    const homePic = async () => { const h = await pub('/'); const a = h.slice(h.indexOf('href="/dich-vu?from=home"')); return ((a.slice(0, a.indexOf('</a>')).match(/<img src="([^"?]+)/) || [])[1]) || null; };
    const uploadCount = () => (existsSync(UPLOADS) ? readdirSync(UPLOADS).length : 0);
    const made = new Set();
    try {
      // Start from the program's own content (the page as the fill script leaves it)
      await d.collection('services').updateOne({ _id: id }, { $set: { ...DU_HOC_CONTENT } });
      const form = await (await adminGet(`/admin/dich-vu/${id}/sua`)).text();
      check('editor: the "Thẻ nội dung" part is shown, and 5 card rows (+ the empty template)',
        /<section class="page-section svc-part[^"]*" data-svc-part="cards" id="part-cards" data-meta-rows="[^"]*">/.test(form) && (form.match(/name="cardTitleVi"/g) || []).length === 6);
      check('editor: main, English and card picture boxes, each with "Xóa ảnh"', ['heroImage', 'heroImageEn', 'cardImage'].every((n) => form.includes(`name="${n}"`) && form.includes(`name="remove_${n}"`)));
      check('editor: a heading box for the cards and for the steps', ['cardsTitleVi', 'cardsTitleEn', 'stepsTitleVi', 'stepsTitleEn'].every((n) => form.includes(`name="${n}"`)));

      // Public page, VI and EN: the poster of the page's language, whole and not opening larger; cards; steps
      let vi = await pub('/dich-vu/tu-van-du-hoc', 'vi'); let en = await pub('/dich-vu/tu-van-du-hoc', 'en');
      const hv = heroOf(vi); const he = heroOf(en);
      check('VI page: the Vietnamese poster, named by the page title, with no link or "Xem ảnh lớn"', hv.img === A + 'poster-vi.jpg' && hv.alt === 'Tư vấn du học' && !hv.link && !hv.caption && !vi.includes('Xem ảnh lớn'), hv);
      check('EN page: the English poster, with no link or "View full size"', he.img === A + 'poster-en.jpg' && he.alt === 'Study Abroad Consulting' && !he.link && !en.includes('View full size'), he);
      const tv = trailOf(vi); const te = trailOf(en);
      check('steps: a vertical trail of 5 numbered stops in order (VI)', tv.steps === 5 && JSON.stringify(tv.items.map((x) => [x[0], x[1]])) === '[[0,1],[1,2],[2,3],[3,4],[4,5]]'
        && tv.items[0][2] === 'Đánh giá năng lực' && tv.items[4][2] === 'Du học thành công' && !vi.includes('class="timeline'), tv);
      check('steps: the same trail in English', te.steps === 5 && te.items.map((x) => x[2]).join('|') === DU_HOC_CONTENT.steps.map((s) => s.titleEn).join('|'), te);
      check('the poster is not in the old 16:9 crop', !/card-media[^>]*aspect-ratio:16\/9/.test(vi));
      check('EN link preview (og:image) is the English poster', /<meta property="og:image" content="[^"]*poster-en\.jpg/.test(en));
      const cv = cardsOf(vi); const ce = cardsOf(en);
      check('VI: 5 cards in the poster colours, with their ticked lists', cv.length === 5 && cv.map((c) => c.tone).join() === 'blue,green,orange,violet,teal'
        && cv[0].title === 'Hồ sơ học thuật' && cv[0].items.length === 4 && cv[4].items.includes('Thư giới thiệu (LOR)'), cv.map((c) => [c.tone, c.title, c.items.length]));
      check('EN: the same cards in English', ce.length === 5 && ce[0].title === 'Academic profile' && ce[2].items[0] === 'VEX Robotics Competition results', ce.map((c) => c.title));
      check('headings: cards block, then the journey (VI and EN)', JSON.stringify(h2s(vi)) === JSON.stringify(['Hồ sơ du học STEM gồm những gì?', 'Lộ trình xây dựng hồ sơ du học STEM'])
        && JSON.stringify(h2s(en)) === JSON.stringify(['What goes into a STEM study-abroad profile?', 'Your STEM journey']), [h2s(vi), h2s(en)]);
      check('Dịch vụ card and Trang chủ "Dịch vụ" card: the student photo, not the poster', (await cardPic()) === A + 'hoc-sinh-vex.jpg' && (await homePic()) === A + 'hoc-sinh-vex.jpg', [await cardPic(), await homePic()]);

      // Saving from the editor: "- " / "✓ " dropped, an unknown icon becomes a tick, an empty heading falls back
      let r = await post({ ...base, cardsPosted: '1', cardsTitleVi: 'ZZ Khối thẻ', cardsTitleEn: '', stepsTitleVi: '', stepsTitleEn: '',
        cardTitleVi: ['ZZ Thẻ một', 'ZZ Thẻ hai'], cardTitleEn: ['ZZ Card one', ''], cardItemsVi: ['- Ý một\n✓ Ý hai', 'Ý ba'], cardItemsEn: ['Point one\nPoint two', ''], cardIcon: ['trophy', 'not-an-icon'],
        stepTitleVi: 'ZZ bước', stepTitleEn: '', stepTextVi: '', stepTextEn: '' });
      let s = await get();
      check('save → back to the list, cards saved clean', r.status === 302 && JSON.stringify(s.cards) === JSON.stringify([
        { titleVi: 'ZZ Thẻ một', titleEn: 'ZZ Card one', itemsVi: ['Ý một', 'Ý hai'], itemsEn: ['Point one', 'Point two'], icon: 'trophy' },
        { titleVi: 'ZZ Thẻ hai', titleEn: '', itemsVi: ['Ý ba'], itemsEn: [], icon: 'check-circle' }]) && s.cardsTitleVi === 'ZZ Khối thẻ' && s.stepsTitleVi === '', s.cards);
      vi = await pub('/dich-vu/tu-van-du-hoc', 'vi'); en = await pub('/dich-vu/tu-van-du-hoc', 'en');
      check('VI: own block heading, default "Quy trình làm việc" for the steps', JSON.stringify(h2s(vi)) === JSON.stringify(['ZZ Khối thẻ', 'Quy trình làm việc']), h2s(vi));
      check('EN: an empty English heading, title or list falls back to Vietnamese / the default', JSON.stringify(h2s(en)) === JSON.stringify(['ZZ Khối thẻ', 'How we work'])
        && JSON.stringify(cardsOf(en).map((c) => [c.title, c.items])) === JSON.stringify([['ZZ Card one', ['Point one', 'Point two']], ['ZZ Thẻ hai', ['Ý ba']]]), cardsOf(en));

      // A save from a form without the new fields (an older page) keeps the cards and headings
      r = await post({ ...base });
      s = await get();
      check('a save without the cards panel keeps the cards and headings', r.status === 302 && s.cards.length === 2 && s.cardsTitleVi === 'ZZ Khối thẻ', { status: r.status, n: s.cards.length });

      // A card without a title: nothing saved, the picture sent with it isn't kept
      const before = uploadCount();
      r = await post({ ...base, cardsPosted: '1', cardTitleVi: '', cardTitleEn: '', cardItemsVi: 'Ý không tiêu đề', cardItemsEn: '', cardIcon: 'cpu' }, { heroImageEn: PHOTO });
      const errHtml = await r.text();
      s = await get();
      await sleep(300);
      check('a card without a title → 400 with the reason, nothing saved, the upload removed', r.status === 400 && errHtml.includes('thẻ 1: cần có tiêu đề') && s.cards.length === 2 && s.heroImageEn === DU_HOC_CONTENT.heroImageEn && uploadCount() === before, { status: r.status, n: s.cards.length, en: s.heroImageEn });

      // Uploading the English and card pictures, then replacing and removing them
      r = await post({ ...base }, { heroImageEn: PHOTO, cardImage: PHOTO });
      s = await get(); [s.heroImageEn, s.cardImage].forEach((u) => u && made.add(u));
      check('upload: English and card pictures saved as new files', r.status === 302 && /^\/uploads\/images\//.test(s.heroImageEn) && /^\/uploads\/images\//.test(s.cardImage) && existsSync(PUB + s.heroImageEn) && existsSync(PUB + s.cardImage), [s.heroImageEn, s.cardImage]);
      check('… the English page shows its picture, the Vietnamese one keeps the poster, the Dịch vụ card the card picture',
        heroOf(await pub('/dich-vu/tu-van-du-hoc', 'en')).img === s.heroImageEn && heroOf(await pub('/dich-vu/tu-van-du-hoc', 'vi')).img === A + 'poster-vi.jpg' && (await cardPic()) === s.cardImage);
      const firstEn = s.heroImageEn;
      r = await post({ ...base }, { heroImageEn: PHOTO });
      s = await get(); made.add(s.heroImageEn);
      await sleep(300);
      check('a new English picture replaces the old upload (old file deleted)', s.heroImageEn !== firstEn && existsSync(PUB + s.heroImageEn) && !existsSync(PUB + firstEn), [firstEn, s.heroImageEn]);
      const [enFile, cardFile] = [s.heroImageEn, s.cardImage];
      r = await post({ ...base, remove_heroImageEn: '1', remove_cardImage: '1' });
      s = await get();
      await sleep(300);
      check('"Xóa ảnh": both boxes empty, their files deleted', r.status === 302 && s.heroImageEn === null && s.cardImage === null && !existsSync(PUB + enFile) && !existsSync(PUB + cardFile), [s.heroImageEn, s.cardImage]);
      check('… English page and Dịch vụ card fall back to the main picture', heroOf(await pub('/dich-vu/tu-van-du-hoc', 'en')).img === A + 'poster-vi.jpg' && (await cardPic()) === A + 'poster-vi.jpg');
      r = await post({ ...base, remove_heroImage: '1' });
      check('"Xóa ảnh" on a built-in main picture empties the box but keeps the file in /assets', (await get()).heroImage === null && existsSync(PUB + A + 'poster-vi.jpg') && !(await pub('/dich-vu/tu-van-du-hoc')).includes('service-hero'));
    } finally {
      await d.collection('services').replaceOne({ _id: id }, service);
      for (const u of made) { try { if (u && u.startsWith('/uploads/') && existsSync(PUB + u)) unlinkSync(PUB + u); } catch { /* already gone */ } }
    }
  });

  await part(b, 'service editor: "Chương trình" (programmes in tabs, each with its own photos)', async () => {
    const cookie = `connect.sid=${admin.sid}`;
    const { TRAI_NGHIEM_CONTENT } = appRequire('./lib/service-content.js');
    const PHOTO = `${PUB}/assets/giai-phap/workshop/hoc-sinh-lap-trinh.jpg`;
    const service = await d.collection('services').findOne({ slug: 'trai-nghiem-stem' });
    check('the Trải nghiệm STEM service exists', !!service);
    if (!service) return;
    const id = service._id;
    const get = () => d.collection('services').findOne({ _id: id });
    // fields: { name: value | [values] }; files: [[field, path, name?]]
    const post = (fields, files = []) => {
      const fd = new FormData();
      for (const [k, v] of Object.entries(fields)) [].concat(v).forEach((x) => fd.append(k, x));
      for (const [k, p, name = 'zz-module.jpg'] of files) fd.append(k, new Blob([readFileSync(p)], { type: 'image/jpeg' }), name);
      return fetch(`${BASE}/admin/dich-vu/${id}/sua`, { method: 'POST', body: fd, redirect: 'manual', headers: { cookie } });
    };
    const base = { titleVi: service.titleVi, titleEn: service.titleEn, summaryVi: service.summaryVi, summaryEn: service.summaryEn, bodyVi: service.bodyVi, bodyEn: service.bodyEn };
    // One posted row per programme, in the given order (photo order and "Xóa" ticks go in their own named fields)
    const rowsOf = (mods) => ({
      modulesPosted: '1', modulesTitleVi: 'ZZ Chương trình', modulesTitleEn: '',
      moduleUid: mods.map((m) => m.uid), moduleTabVi: mods.map((m) => m.tabVi || ''), moduleTabEn: mods.map((m) => m.tabEn || ''),
      moduleTitleVi: mods.map((m) => m.titleVi || ''), moduleTitleEn: mods.map((m) => m.titleEn || ''),
      moduleTextVi: mods.map((m) => m.textVi || ''), moduleTextEn: mods.map((m) => m.textEn || ''),
    });
    const UPLOADS = `${PUB}/uploads/images`;
    const uploadCount = () => (existsSync(UPLOADS) ? readdirSync(UPLOADS).length : 0);
    const made = new Set();
    const [robo, craft, farm] = TRAI_NGHIEM_CONTENT.modules;
    const craftLast = craft.images[craft.images.length - 1]; // the photo the save below ticks "Xóa" on
    try {
      await d.collection('services').updateOne({ _id: id }, { $set: { modules: TRAI_NGHIEM_CONTENT.modules, modulesTitleVi: TRAI_NGHIEM_CONTENT.modulesTitleVi, modulesTitleEn: TRAI_NGHIEM_CONTENT.modulesTitleEn } });
      const form = await (await adminGet(`/admin/dich-vu/${id}/sua`)).text();
      check('editor: the "Chương trình" part is shown, 3 programme rows (+ the empty template)',
        /data-svc-part="modules" id="part-modules"[^>]*>/.test(form) && !/data-svc-part="modules" id="part-modules"[^>]* hidden>/.test(form) && (form.match(/name="moduleTitleVi"/g) || []).length === 4);
      check('editor: each saved programme has its upload box and its photos in order, with "Xoá"',
        form.includes('name="module__thucong"') && form.includes('name="module__nongnghiep"') && (form.match(/name="moduleImageOrder__nongnghiep"/g) || []).length === farm.images.length
          && form.includes(`name="moduleImageRemove__thucong" value="${craft.images[0]}"`));

      // Save: programmes reordered, Robotics removed, the craft photos reversed with one ticked "Xóa", a photo uploaded to the
      // farm, and a new programme (its id made by the editor) with its own upload
      const before = uploadCount();
      let r = await post({
        ...base, ...rowsOf([farm, craft, { uid: 'zznew', tabVi: 'ZZ Mới', titleVi: 'ZZ Chương trình mới', textVi: 'ZZ mô tả\n\n- một\n- hai' }]),
        moduleImageOrder__thucong: [...craft.images].reverse(), moduleImageRemove__thucong: craftLast,
        moduleImageOrder__nongnghiep: farm.images,
        // a forged address is not a saved photo of this programme, so it is ignored
        moduleImageOrder__zznew: '/uploads/images/zz-forged.jpg',
      }, [['module__nongnghiep', PHOTO], ['module__zznew', PHOTO], ['module__zznew', PHOTO, 'zz-two.jpg']]);
      let s = await get();
      s.modules.flatMap((m) => m.images).filter((u) => u.startsWith('/uploads/')).forEach((u) => made.add(u));
      const fNew = s.modules[0] && s.modules[0].images.slice(-1)[0];
      check('save → back to the list; programmes in the new order, Robotics gone', r.status === 302 && s.modules.map((m) => m.uid).join() === 'nongnghiep,thucong,zznew' && s.modulesTitleVi === 'ZZ Chương trình', { status: r.status, uids: s.modules.map((m) => m.uid) });
      check('craft photos: the new order, the ticked one gone (the built-in file stays in /assets)',
        JSON.stringify(s.modules[1].images) === JSON.stringify([...craft.images].reverse().filter((u) => u !== craftLast)) && existsSync(PUB + craftLast), s.modules[1].images);
      check(`farm photos: the ${farm.images.length} saved ones, then the upload (a real file)`, s.modules[0].images.length === farm.images.length + 1 && /^\/uploads\/images\//.test(fNew) && existsSync(PUB + fNew)
        && JSON.stringify(s.modules[0].images.slice(0, farm.images.length)) === JSON.stringify(farm.images), s.modules[0].images.length);
      check('the new programme: text saved, its 2 uploads kept, the forged address dropped', s.modules[2].titleVi === 'ZZ Chương trình mới' && s.modules[2].textVi === 'ZZ mô tả\n\n- một\n- hai'
        && s.modules[2].images.length === 2 && s.modules[2].images.every((u) => /^\/uploads\/images\//.test(u) && existsSync(PUB + u)) && !s.modules[2].images.includes('/uploads/images/zz-forged.jpg'), s.modules[2]);
      check('3 uploads made 3 files', uploadCount() === before + 3, { before, after: uploadCount() });
      const page = await pub('/dich-vu/trai-nghiem-stem', 'vi');
      check('public page: 3 tabs in the new order, the new one shows its short name', [...page.matchAll(/role="tab" class="media-tab"[^>]*>([^<]*)</g)].map((m) => decode(m[1]).trim()).join('|') === 'Nông nghiệp thông minh IoT|Trải nghiệm Maker|ZZ Mới');

      // A save from a form without the "Chương trình" panel keeps the programmes
      r = await post({ ...base });
      check('a save without the programmes panel keeps them', r.status === 302 && (await get()).modules.length === 3);

      // Refused: a programme with a photo but no title. Nothing saved, the upload deleted, the typed rows shown again
      const mid = uploadCount();
      r = await post({ ...base, ...rowsOf([farm, { uid: 'zznotitle', titleVi: '', textVi: 'ZZ không tiêu đề' }]), moduleImageOrder__nongnghiep: farm.images }, [['module__zznotitle', PHOTO]]);
      const errHtml = await r.text();
      await sleep(300);
      s = await get();
      check('a programme without a title → 400 with the reason, nothing saved, the upload deleted', r.status === 400 && errHtml.includes('Chương trình 2: cần có tiêu đề.')
        && s.modules.length === 3 && uploadCount() === mid, { status: r.status, n: s.modules.length, mid, now: uploadCount() });
      check('… the form shows the typed rows again, without the deleted upload, with the "Chương trình" part open and flagged', errHtml.includes('ZZ không tiêu đề') && /class="page-section svc-part is-open has-error" data-svc-part="modules"/.test(errHtml)
        && !/name="moduleImageOrder__zznotitle"/.test(errHtml) && (errHtml.match(/name="moduleImageOrder__nongnghiep"/g) || []).length === farm.images.length + 1);

      // An upload box no row owns, and a file that isn't a picture
      r = await post({ ...base, ...rowsOf([s.modules[0]]), moduleImageOrder__nongnghiep: s.modules[0].images }, [['module__zzghost', PHOTO]]);
      await sleep(300);
      // Only the farm row is posted: the new programme's 2 uploads go with it, and the stray file isn't kept either
      check('a file sent in a box no programme owns is not kept', r.status === 302 && uploadCount() === mid - 2, { status: r.status, mid, now: uploadCount() });
      s = await get();
      check('… and removing the other programmes deleted their uploaded photos', s.modules.length === 1 && [...made].filter((u) => !s.modules[0].images.includes(u)).every((u) => !existsSync(PUB + u)), [...made]);
      const fd = new FormData();
      Object.entries({ ...base, ...rowsOf([s.modules[0]]) }).forEach(([k, v]) => [].concat(v).forEach((x) => fd.append(k, x)));
      fd.append('module__nongnghiep', new Blob(['not a picture'], { type: 'text/plain' }), 'zz.txt');
      r = await fetch(`${BASE}/admin/dich-vu/${id}/sua`, { method: 'POST', body: fd, redirect: 'manual', headers: { cookie } });
      check('a text file in a programme photo box → 400, nothing saved', r.status === 400 && (await get()).modules[0].images.length === farm.images.length + 1, r.status);

      // In the browser: "Thêm chương trình" gives the new row its own id and upload box; the part's summary follows
      await d.collection('services').updateOne({ _id: id }, { $set: { modules: TRAI_NGHIEM_CONTENT.modules } });
      await signIn();
      await nav(`/admin/dich-vu/${id}/sua`);
      await click('[data-svc-part="modules"] .ps-edit');
      await click('[data-add-row="tpl-module"]');
      await sleep(150);
      const added = await ev(`(() => { const rows = document.querySelectorAll('#moduleRows > [data-row]'); const row = rows[rows.length - 1];
        const uid = row.querySelector('input[name="moduleUid"]').value; const box = row.querySelector('input[type="file"]');
        return { n: rows.length, uid, box: box.name, count: document.querySelector('[data-svc-part="modules"] [data-part-meta]').textContent.trim(), num: row.querySelector('[data-row-num]').textContent, open: row.classList.contains('is-open'), focused: row.contains(document.activeElement) }; })()`);
      const tnPhotoTotal = TRAI_NGHIEM_CONTENT.modules.reduce((n, m) => n + m.images.length, 0);
      check(`"Thêm chương trình": a 4th row with its own id (module__<id> upload box), open and focused, numbered 4, the part says "4 chương trình · ${tnPhotoTotal} ảnh"`,
        added.n === 4 && /^[a-z0-9]{1,16}$/.test(added.uid) && added.box === 'module__' + added.uid && added.count === `4 chương trình · ${tnPhotoTotal} ảnh` && added.num === '4' && added.open && added.focused, added);
      await b.viewport(390, 844);
      const wide = await ev(`document.documentElement.scrollWidth > innerWidth`);
      check('390 px: the "Chương trình" part with its photo rows fits the screen', !wide);
      await b.viewport(1280, 900);
    } finally {
      await d.collection('services').replaceOne({ _id: id }, service);
      for (const u of made) { try { if (u && u.startsWith('/uploads/') && existsSync(PUB + u)) unlinkSync(PUB + u); } catch { /* already gone */ } }
    }
  });

  await part(b, 'service editor: one outline of parts, rows that fold, one language at a time, "+ Thêm phần"', async () => {
    const { DU_HOC_CONTENT, TRAI_NGHIEM_CONTENT } = appRequire('./lib/service-content.js');
    const svcs = d.collection('services');
    const duHoc = await svcs.findOne({ slug: 'tu-van-du-hoc' });
    const tn = await svcs.findOne({ slug: 'trai-nghiem-stem' });
    const outline = () => ev(`[...document.querySelectorAll('[data-svc-part]')].filter((p) => !p.hidden).map((p) => ({
      key: p.dataset.svcPart, num: p.querySelector('[data-part-num]').textContent, name: p.querySelector('.ps-title').textContent.trim(),
      meta: p.querySelector('[data-part-meta]').textContent.trim(), open: p.classList.contains('is-open') && !p.querySelector('.svc-part-body').hidden,
      en: !p.querySelector('[data-flag-en]').hidden }))`);
    const rowsOf = (key) => ev(`[...document.querySelectorAll('[data-svc-part="${key}"] [data-row-list] > [data-row]')].map((r) => ({
      name: r.querySelector('[data-row-name]').textContent.trim(), open: !r.querySelector('[data-row-body]').hidden, en: !r.querySelector('[data-flag-en]').hidden }))`);
    try {
      await svcs.updateOne({ _id: duHoc._id }, { $set: { ...DU_HOC_CONTENT } });
      await svcs.updateOne({ _id: tn._id }, { $set: { modules: TRAI_NGHIEM_CONTENT.modules } });
      await signIn();
      await ev(`localStorage.removeItem('mtg-admin-edit-lang')`).catch(() => {});

      // Only the parts each service uses, numbered in page order, with short summaries; only "Thông tin chính" open
      await nav(`/admin/dich-vu/${duHoc._id}/sua`);
      let o = await outline();
      check('Tư vấn du học: Thông tin chính, Ảnh, Thẻ nội dung, Quy trình, Biểu mẫu yêu cầu (1–5), with their summaries',
        o.map((p) => `${p.num} ${p.name}`).join('|') === '1 Thông tin chính|2 Ảnh|3 Thẻ nội dung|4 Quy trình|5 Biểu mẫu yêu cầu'
          && o.find((p) => p.key === 'cards').meta === '5 thẻ' && o.find((p) => p.key === 'steps').meta === '5 bước' && /^\d+ câu hỏi/.test(o.find((p) => p.key === 'form').meta)
          && o.filter((p) => p.open).map((p) => p.key).join() === 'content', o);
      let cards = await rowsOf('cards');
      check('rows start closed, each line showing its title', cards.length === 5 && cards.every((r) => !r.open) && cards[0].name === 'Hồ sơ học thuật' && cards[4].name === 'Hồ sơ ứng tuyển', cards);
      await nav(`/admin/dich-vu/${tn._id}/sua`);
      o = await outline();
      const tnCounts = TRAI_NGHIEM_CONTENT.modules.map((m) => m.images.length);
      const tnTotal = tnCounts.reduce((a, n) => a + n, 0);
      check(`Trải nghiệm STEM: Thông tin chính, Ảnh, Chương trình ("3 chương trình · ${tnTotal} ảnh"), Biểu mẫu yêu cầu`,
        o.map((p) => p.name).join('|') === 'Thông tin chính|Ảnh|Chương trình|Biểu mẫu yêu cầu' && o[2].meta === `3 chương trình · ${tnTotal} ảnh`, o);
      const mods = await ev(`[...document.querySelectorAll('#moduleRows > [data-row]')].map((r) => r.querySelector('[data-row-name]').textContent.trim() + ' / ' + r.querySelector('[data-row-meta]').textContent.trim())`);
      // The titles all start "Trải nghiệm STEM…", so a line shows the programme's short tab name when it has one
      check('each programme line: its short tab name and its photo count', mods.join('|') === `Robotics & AI (VEX AIM) / ${tnCounts[0]} ảnh|Trải nghiệm Maker / ${tnCounts[1]} ảnh|Nông nghiệp thông minh IoT / ${tnCounts[2]} ảnh`, mods);
      const noShort = await ev(`(() => { const row = document.querySelector('#moduleRows > [data-row]:first-child'); const tab = row.querySelector('[data-row-short]'); tab.value = ''; tab.dispatchEvent(new Event('input', { bubbles: true }));
        return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(row.querySelector('[data-row-name]').textContent.trim())))); })()`);
      check('… and its full title when the short name is empty', noShort === 'Trải nghiệm Robotics AI, IoT tại NIC Hòa Lạc', noShort);

      // Opening and closing: a click on "Sửa", Enter on a part's line, a row's "Sửa"; typing renames the row's line
      await nav(`/admin/dich-vu/${duHoc._id}/sua`);
      await click('[data-svc-part="cards"] .ps-edit'); await sleep(450);
      await ev(`document.querySelector('[data-svc-part="steps"] .ps-summary').focus()`);
      // A real Enter on a button (with its character, as a keyboard sends it), so the browser presses the button
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await sleep(450);
      o = await outline();
      check('"Sửa" opens a part, Enter on a part\'s line opens it too (aria-expanded follows)', o.find((p) => p.key === 'cards').open && o.find((p) => p.key === 'steps').open
        && await ev(`document.querySelector('[data-svc-part="steps"] .ps-summary').getAttribute('aria-expanded') === 'true'`), o);
      await click('#cardRows > [data-row]:first-child .row-edit'); await sleep(450);
      await ev(`(() => { const f = document.querySelector('#cardRows > [data-row]:first-child input[name="cardTitleVi"]'); f.focus(); f.select(); })()`);
      await b.type('ZZ Hồ sơ mới');
      await sleep(150);
      cards = await rowsOf('cards');
      check('a row opens with its "Sửa", and its line shows the title as it is typed', cards[0].open && cards[0].name === 'ZZ Hồ sơ mới' && !cards[1].open, cards.slice(0, 2));

      // One language at a time: English hides the Vietnamese boxes (they are still sent), remembered after a reload
      const langLook = () => ev(`({ view: document.querySelector('[data-service-form]').dataset.langView, vi: !!document.getElementById('f-titleVi').offsetParent, en: !!document.getElementById('f-titleEn').offsetParent,
        pressed: [...document.querySelectorAll('[data-edit-lang]')].filter((x) => x.getAttribute('aria-pressed') === 'true').map((x) => x.dataset.editLang).join(),
        note: !!document.querySelector('.lang-note').offsetParent, enPic: !!document.querySelector('[data-service-picture="heroImageEn"]').offsetParent })`);
      let lg = await langLook();
      check('starts in Vietnamese: only the Vietnamese boxes, no English-only picture', lg.view === 'vi' && lg.vi && !lg.en && lg.pressed === 'vi' && !lg.note, lg);
      await click('[data-edit-lang="en"]'); await sleep(100);
      await click('[data-svc-part="pictures"] .ps-edit'); await sleep(450);
      lg = await langLook();
      check('"English": only the English boxes, the English picture box and the note about empty English boxes', lg.view === 'en' && !lg.vi && lg.en && lg.pressed === 'en' && lg.note && lg.enPic, lg);
      // An English box emptied: the EN flag on its row and part
      await ev(`(() => { const f = document.querySelector('#cardRows > [data-row]:nth-child(2) textarea[name="cardItemsEn"]'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await sleep(150);
      cards = await rowsOf('cards');
      o = await outline();
      check('an empty English box shows "EN" on its row and its part', cards[1].en && !cards[2].en && o.find((p) => p.key === 'cards').en, { row: cards[1], part: o.find((p) => p.key === 'cards') });
      // Save in English view: the step's English title changes, its Vietnamese one stays (the hidden boxes are sent)
      await click('[data-svc-part="steps"] [data-row]:first-child .row-edit'); await sleep(400);
      await ev(`(() => { const f = document.querySelector('#stepRows > [data-row]:first-child input[name="stepTitleEn"]'); f.focus(); f.select(); })()`);
      await b.type('ZZ Step one');
      const saved = b.waitLoad(8000);
      await click('[data-svc-save]');
      await saved; await sleep(300);
      const after = await svcs.findOne({ _id: duHoc._id });
      check('a save in English view keeps the Vietnamese text: step 1 "Đánh giá năng lực" / "ZZ Step one", card 1 renamed',
        after.steps[0].titleVi === 'Đánh giá năng lực' && after.steps[0].titleEn === 'ZZ Step one' && after.cards[0].titleVi === 'ZZ Hồ sơ mới' && after.cards[1].itemsEn.length === 0 && after.cards[1].itemsVi.length === 4,
        { step: after.steps[0], card0: after.cards[0].titleVi, card1en: after.cards[1].itemsEn });
      await nav(`/admin/dich-vu/${duHoc._id}/sua`);
      lg = await langLook();
      check('the language choice is remembered after a reload', lg.view === 'en' && lg.pressed === 'en', lg);

      // A required box left empty in the other language: the editor switches back and opens it, nothing is sent
      await click('[data-edit-lang="vi"]'); await sleep(100);
      await ev(`(() => { const f = document.getElementById('f-titleVi'); f.value = ''; })()`);
      await click('[data-svc-part="content"] .ps-edit'); await sleep(450); // closes "Thông tin chính"
      await click('[data-edit-lang="en"]'); await sleep(100);
      await click('[data-svc-save]'); await sleep(500);
      lg = await langLook();
      const contentOpen = await ev(`!document.querySelector('[data-svc-part="content"] .svc-part-body').hidden && location.pathname`);
      check('an empty required Vietnamese name while in English view: back to Vietnamese, "Thông tin chính" open, nothing sent', lg.view === 'vi' && lg.vi && contentOpen === `/admin/dich-vu/${duHoc._id}/sua`
        && (await svcs.findOne({ _id: duHoc._id })).titleVi === duHoc.titleVi, { lg, contentOpen });

      // "+ Thêm phần": the unused parts with a line each; Hỏi đáp shows, opens with one empty question, numbered 6
      await nav(`/admin/dich-vu/${duHoc._id}/sua`);
      await click('[data-add-part-toggle]'); await sleep(150);
      const menu = await ev(`[...document.querySelectorAll('[data-add-part]:not([hidden])')].map((x) => x.querySelector('strong').textContent)`);
      check('"+ Thêm phần" lists the parts not shown: Chương trình, Gói dịch vụ, Hỏi đáp, Ảnh & nhận xét', menu.join('|') === 'Chương trình|Gói dịch vụ|Hỏi đáp|Ảnh & nhận xét', menu);
      await click('[data-add-part="faqs"]'); await sleep(500);
      o = await outline();
      const faqs = await rowsOf('faqs');
      const focusIn = await ev(`!!document.activeElement.closest('#faqRows > [data-row]')`);
      check('picking "Hỏi đáp": the part shows open as number 5 (before the form), with one open, empty question in focus; gone from the list',
        o.map((p) => p.key).join() === 'content,pictures,cards,steps,faqs,form' && o[4].num === '5' && o[4].open && faqs.length === 1 && faqs[0].open && focusIn
          && await ev(`document.querySelector('[data-add-part="faqs"]').hidden`), { o: o.map((p) => p.num + p.key), faqs, focusIn });

      // Phone width and dark: nothing wider than the screen; the outline's names readable
      await b.viewport(390, 844);
      await b.setCookie('theme', 'dark');
      await nav(`/admin/dich-vu/${tn._id}/sua`);
      await click('[data-svc-part="modules"] .ps-edit'); await sleep(450);
      await click('#moduleRows > [data-row]:nth-child(2) .row-edit'); await sleep(450);
      const phone = await ev(`(() => { const lum = (c) => { const v = c.match(/[\\d.]+/g).slice(0, 3).map(Number).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
        const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
        const part = document.querySelector('[data-svc-part="modules"]'); const name = document.querySelector('#moduleRows > [data-row]:nth-child(2) [data-row-name]');
        return { wide: document.documentElement.scrollWidth > innerWidth, partContrast: ratio(getComputedStyle(part.querySelector('.ps-title')).color, getComputedStyle(part).backgroundColor),
          rowContrast: ratio(getComputedStyle(name).color, getComputedStyle(name.closest('.row-card')).backgroundColor) }; })()`);
      check('390 px, dark, a programme open: nothing wider than the screen, names readable (contrast ≥ 4.5)', !phone.wide && phone.partContrast >= 4.5 && phone.rowContrast >= 4.5, phone);
      await b.shot('admin-service-outline-390-dark', true);
      await b.setCookie('theme', 'light');
      await b.viewport(1280, 900);
      await nav(`/admin/dich-vu/${tn._id}/sua`);
      await b.shot('admin-service-outline-1280');
    } finally {
      await svcs.replaceOne({ _id: duHoc._id }, duHoc);
      await svcs.replaceOne({ _id: tn._id }, tn);
      await ev(`localStorage.removeItem('mtg-admin-edit-lang')`).catch(() => {});
    }
  });

  await part(b, 'service editor: Save in a bar pinned to the top, "Có thay đổi chưa lưu", nothing hidden under the bar', async () => {
    const svcs = d.collection('services');
    const duHoc = await svcs.findOne({ slug: 'tu-van-du-hoc' });
    const tn = await svcs.findOne({ slug: 'trai-nghiem-stem' });
    let leaveAsks = 0;
    b.on('Page.javascriptDialogOpening', (p) => { if (p.type === 'beforeunload') leaveAsks++; });
    const bar = () => ev(`(() => { const lum = (c) => { const v = c.match(/[\\d.]+/g).slice(0, 3).map(Number).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
      const bar = document.querySelector('[data-svc-bar]'), save = bar.querySelector('[data-svc-save]'), h1 = bar.querySelector('h1'), r = bar.getBoundingClientRect(), s = save.getBoundingClientRect();
      const hit = document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2), unsaved = document.querySelector('[data-unsaved]');
      return { top: Math.round(r.top), h: Math.round(r.height), stuck: bar.classList.contains('is-stuck'), saveHit: !!hit && save.contains(hit), saveIn: s.top >= 0 && s.bottom <= innerHeight,
        unsaved: !unsaved.hidden && !!unsaved.offsetParent, hint: !!document.querySelector('[data-when-clean]').offsetParent,
        oneLine: h1.getBoundingClientRect().height < parseFloat(getComputedStyle(h1).fontSize) * 2, wide: document.documentElement.scrollWidth > innerWidth,
        aside: !!document.querySelector('.sticky-aside'), scrolled: Math.round(scrollY),
        titleContrast: ratio(getComputedStyle(h1).color, getComputedStyle(bar).backgroundColor), saveContrast: ratio(getComputedStyle(save).color, getComputedStyle(save).backgroundColor) }; })()`);
    const toBottom = async () => { await ev(`window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })`); await sleep(250); };
    const leaveHeld = () => ev(`(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })()`);
    const focusBox = () => ev(`(() => { const a = document.activeElement, r = a.getBoundingClientRect(), bar = document.querySelector('[data-svc-bar]').getBoundingClientRect(); return { id: a.id, top: Math.round(r.top), barBottom: Math.round(bar.bottom), path: location.pathname }; })()`);
    const typeAtEnd = async (sel, text) => { await click(sel); await ev(`(() => { const f = document.querySelector(${JSON.stringify(sel)}); f.setSelectionRange(f.value.length, f.value.length); })()`); await b.type(text); await sleep(150); };
    try {
      await signIn();
      await b.viewport(1280, 900);
      await nav(`/admin/dich-vu/${tn._id}/sua`);
      const width = await ev(`({ main: Math.round(document.querySelector('.svc-main').getBoundingClientRect().width), avail: document.querySelector('.admin-main').clientWidth - 64 })`);
      let s = await bar();
      check('no side column: the parts use the whole width (up to 1100 px) and Save sits in the bar', !s.aside && width.main >= Math.min(1100, width.avail) - 1 && width.main <= 1100, { width, aside: s.aside });
      check('nothing changed yet: the bar says "Lưu toàn bộ các phần cùng lúc.", no "unsaved" note, leaving is not held up', s.hint && !s.unsaved && !(await leaveHeld()), s);
      await click('[data-svc-part="modules"] .ps-edit'); await sleep(450);
      await click('#moduleRows > [data-row]:nth-child(3) .row-edit'); await sleep(450);
      await toBottom();
      s = await bar();
      check('scrolled to the bottom (1280 px): the bar stays at the top of the window, Save on screen and clickable', s.scrolled > 400 && s.top === 0 && s.stuck && s.saveHit && s.saveIn, s);
      check('opening parts and rows is not a change', !s.unsaved && s.hint, s);

      // A change: the note replaces the hint, and leaving asks first (the browser's own "Leave this page?")
      await nav(`/admin/dich-vu/${duHoc._id}/sua`);
      await typeAtEnd('#f-summaryVi', ' ZZ');
      s = await bar();
      check('after typing: "Có thay đổi chưa lưu" replaces the hint, and leaving the page asks first', s.unsaved && !s.hint && await leaveHeld(), s);
      let asks = leaveAsks;
      await nav(`/admin/dich-vu/${duHoc._id}/sua`);
      check('… leaving for real shows the browser\'s "Leave this page?" question', leaveAsks === asks + 1, leaveAsks - asks);

      // Save from the bar with the page scrolled down: saved, no question on the way out
      await typeAtEnd('#f-summaryVi', ' ZZ');
      await toBottom();
      asks = leaveAsks;
      { const l = b.waitLoad(8000); await click('[data-svc-save]'); await l; await sleep(400); }
      const toast = await ev(`(() => { const t = document.getElementById('adminToast'); return { shown: !t.hidden, error: t.classList.contains('is-error'), path: location.pathname }; })()`);
      const saved = (await svcs.findOne({ _id: duHoc._id })).summaryVi || '';
      check('Save from the bar (page scrolled down): saved, the success notice shows, no "Leave this page?" question', toast.shown && !toast.error && toast.path === '/admin/dich-vu' && saved.endsWith('ZZ') && leaveAsks === asks, { toast, saved, asks: leaveAsks - asks });

      // Tab onto a box hidden under the bar: the page moves it into sight below the bar
      await nav(`/admin/dich-vu/${duHoc._id}/sua`);
      // every part open, so the page is long enough to scroll the box under the bar
      await ev(`document.querySelectorAll('[data-svc-part]:not([hidden]):not(.is-open) .ps-edit').forEach((x) => x.click())`); await settled();
      const under = await ev(`(() => { const f = document.getElementById('f-summaryVi'), bar = document.querySelector('[data-svc-bar]');
        document.getElementById('f-titleVi').focus({ preventScroll: true });
        window.scrollBy({ top: f.getBoundingClientRect().top - bar.getBoundingClientRect().height / 2, behavior: 'instant' });
        return { top: Math.round(f.getBoundingClientRect().top), barBottom: Math.round(bar.getBoundingClientRect().bottom), scrolled: Math.round(scrollY) }; })()`);
      await b.key('Tab', 'Tab', 9); await sleep(300);
      let box = await focusBox();
      check('Tab onto a box covered by the bar: the page moves it below the bar', under.scrolled > 0 && under.top < under.barBottom - 10 && box.id === 'f-summaryVi' && box.top >= box.barBottom, { under, box });
      // A part the page scrolls to itself ("+ Thêm phần", from the bottom of the page): its name lands below the bar,
      // not under it (Chrome already does this for Tab; this one needs the bar's scroll-padding)
      await toBottom();
      await click('[data-add-part-toggle]'); await sleep(200);
      await click('[data-add-part="packages"]'); await sleep(1500);
      const added = await ev(`(() => { const p = document.querySelector('[data-svc-part="packages"] .ps-head').getBoundingClientRect(), bar = document.querySelector('[data-svc-bar]').getBoundingClientRect();
        return { top: Math.round(p.top), barBottom: Math.round(bar.bottom) }; })()`);
      check('"+ Thêm phần" from the bottom of the page: the new part\'s name lands below the bar', added.top >= added.barBottom, added);

      // Save with the name left empty, from far down the page: the browser shows the name, below the bar
      await ev(`document.getElementById('f-titleVi').value = ''`);
      await toBottom();
      await click('[data-svc-save]'); await sleep(500);
      box = await focusBox();
      check('Save with the name empty: the browser points at the name, below the bar, nothing sent', box.id === 'f-titleVi' && box.top >= box.barBottom && box.path === `/admin/dich-vu/${duHoc._id}/sua`, box);

      // A save the server refuses shows the typed values, which aren't saved: the bar says so at once
      await ev(`(() => { const f = document.getElementById('f-titleVi'); f.removeAttribute('required'); f.value = ''; })()`);
      { const l = b.waitLoad(8000); await click('[data-svc-save]'); await l; await sleep(400); }
      s = await bar();
      check('a save the server refuses: the error box shows, and the bar says "Có thay đổi chưa lưu" at once', await ev(`!!document.querySelector('.form-alert.error')`) && s.unsaved && !s.hint, s);

      // Phone, dark, a long name: one line of title, a short bar that stays at the top
      await svcs.updateOne({ _id: tn._id }, { $set: { titleVi: 'Trải nghiệm STEM, Robotics & AI cho học sinh tiểu học, trung học cơ sở và trung học phổ thông' } });
      await b.viewport(390, 844);
      await b.setCookie('theme', 'dark');
      await nav(`/admin/dich-vu/${tn._id}/sua`);
      await click('[data-svc-part="modules"] .ps-edit'); await sleep(450);
      await toBottom();
      s = await bar();
      check('390 px, dark, long name, scrolled down: the bar stays at the top, title on one line, at most 110 px tall, Save clickable, nothing wider than the screen',
        s.scrolled > 400 && s.top === 0 && s.oneLine && s.h <= 110 && s.saveHit && !s.wide && !s.hint, s);
      check('… the title and Save are readable (contrast ≥ 4.5)', s.titleContrast >= 4.5 && s.saveContrast >= 4.5, s);
      const back = await ev(`(() => { const a = document.querySelector('[data-all-services]'), long = a.querySelector('.svc-bar-long'); return { text: a.textContent.replace(/\\s+/g, ' ').trim(), hidden: long.getBoundingClientRect().width <= 1, w: Math.round(a.getBoundingClientRect().width) }; })()`);
      check('… "←" alone on screen, still "Tất cả dịch vụ" for screen readers, at least 44 px wide', back.text === '← Tất cả dịch vụ' && back.hidden && back.w >= 44, back);
      await typeAtEnd('#f-summaryVi', ' Z');
      await toBottom();
      s = await bar();
      check('… after a change the note shows in the bar, still at most 135 px tall', s.unsaved && s.h <= 135 && s.top === 0, s);
      await b.shot('admin-service-bar-390-dark');
      await svcs.updateOne({ _id: tn._id }, { $set: { titleVi: tn.titleVi } });
      await b.setCookie('theme', 'light');
      await b.viewport(1280, 900);
      await nav(`/admin/dich-vu/${tn._id}/sua`);
      await click('[data-svc-part="modules"] .ps-edit'); await sleep(450);
      await click('#moduleRows > [data-row]:nth-child(2) .row-edit'); await sleep(450);
      await ev('window.scrollTo(0, 700)'); await sleep(250);
      await b.shot('admin-service-bar-1280');
    } finally {
      await svcs.replaceOne({ _id: duHoc._id }, duHoc);
      await svcs.replaceOne({ _id: tn._id }, tn);
    }
  });

  await part(b, 'service editor: cards move with ↑ / ↓ buttons (no dragging)', async () => {
    const service = await d.collection('services').findOne({ slug: 'tu-van-du-hoc' });
    await b.login(admin.sid);
    await b.nav(`/admin/dich-vu/${service._id}/sua`, 400);
    // The request-form questions (a part every service shows); two are added if it has fewer (nothing is saved)
    const listSel = '#questionRows';
    // Its part is opened first (the outline shows parts closed)
    await ev(`document.querySelector('[data-svc-part="form"] .ps-edit').click()`);
    await sleep(200);
    const count = () => ev(`document.querySelector('${listSel}').querySelectorAll(':scope > [data-row]').length`);
    for (let i = await count(); i < 2; i++) await ev(`document.querySelector('[data-add-row][data-target="' + document.querySelector('${listSel}').id + '"]').click()`);
    await ev(`(() => { const rows = document.querySelector('${listSel}').querySelectorAll(':scope > [data-row]'); rows[0].dataset.zz = 'first'; rows[1].dataset.zz = 'second'; })()`);
    await ev(`document.querySelector('${listSel}').querySelectorAll(':scope > [data-row]')[0].scrollIntoView({ block: 'center' })`);
    const marks = () => ev(`[...document.querySelector('${listSel}').querySelectorAll(':scope > [data-row]')].slice(0, 2).map((r) => r.dataset.zz)`);
    const size = await ev(`(() => { const r = document.querySelector('${listSel} [data-move-card="down"]').getBoundingClientRect(); return { w: r.width, h: r.height }; })()`);
    check('each card has ↑ / ↓ buttons of at least 24 × 24 px', size.w >= 24 && size.h >= 24, size);
    await b.clickAt(`${listSel} > [data-row]:first-child [data-move-card="down"]`);
    await sleep(150);
    check('a tap on ↓ moves the card down, and the numbers follow (1, 2)', JSON.stringify(await marks()) === '["second","first"]'
      && await ev(`[...document.querySelector('${listSel}').querySelectorAll(':scope > [data-row] [data-row-num]')].slice(0, 2).map((n) => n.textContent).join() === '1,2'`), await marks());
    await b.clickAt(`${listSel} > [data-row]:nth-child(2) [data-move-card="up"]`);
    await sleep(150);
    check('… ↑ moves it back, and the focus stays on the button (keyboard users too)', JSON.stringify(await marks()) === '["first","second"]' && await ev(`document.activeElement && document.activeElement.matches('[data-move-card="up"]')`), await marks());
  });

  await part(b, 'photos reorder by dragging the photo itself; news shows its uploader', async () => {
    const cookie = `connect.sid=${admin.sid}`;
    const W = '/assets/giai-phap/workshop/';
    const [A, B2, C] = ['hoc-sinh-lap-rap-1.jpg', 'hoc-sinh-lap-rap-2.jpg', 'hoc-sinh-lap-trinh.jpg'].map((f) => W + f);
    const list = '[data-photo-sort]';
    const order = () => ev(`[...document.querySelectorAll('${list} > .media-thumb input[type="hidden"]')].map((i) => i.value)`);
    const same = (a, x) => JSON.stringify(a) === JSON.stringify(x);
    // A real mouse drag from one photo to the left part of another
    const drag = async (from, to) => {
      const pts = await ev(`(() => { const f = document.querySelector(${JSON.stringify(from)}); f.scrollIntoView({ block: 'center' }); const a = f.getBoundingClientRect(), t = document.querySelector(${JSON.stringify(to)}).getBoundingClientRect();
        return { x: a.left + a.width / 2, y: a.top + a.height / 3, tx: t.left + t.width * 0.2, ty: t.top + t.height / 3 }; })()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pts.x, y: pts.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pts.x, y: pts.y, button: 'left', buttons: 1, clickCount: 1 });
      let mid = null;
      for (let i = 1; i <= 12; i++) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pts.x + ((pts.tx - pts.x) * i) / 12, y: pts.y + ((pts.ty - pts.y) * i) / 12, button: 'left', buttons: 1 }); await sleep(30);
        if (i === 6) mid = await ev(`({ sorting: document.body.classList.contains('is-sorting'), cursor: getComputedStyle(document.body).cursor })`);
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pts.tx, y: pts.ty, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(300);
      return mid;
    };
    const save = async () => { const l = b.waitLoad(); await b.clickAt(await ev("document.querySelector('[data-svc-save]') ? '[data-svc-save]' : 'form button[type=submit].btn-block'")); await l; await sleep(300); };
    const svc = await d.collection('services').findOne({ slug: 'tu-van-du-hoc' });
    try {
      await signIn();
      // Product with 3 photos: open hand on the photo, normal pointer on "Xoá", closed hand while dragging
      const prod = (await d.collection('products').insertOne({ nameVi: `${MARK} ảnh`, nameEn: '', category: 'stem-equipment', subcategory: '', subcategoryEn: '', descriptionVi: '', descriptionEn: '',
        images: [A, B2, C], videos: [], specs: [], featured: false, comingSoon: false, order: 999, createdAt: new Date(), updatedAt: new Date() })).insertedId;
      await nav(`/admin/san-pham/${prod}/sua`);
      const cue = await ev(`(() => { const l = document.querySelector('${list}'), t = l.querySelector('.media-thumb'); return { canSort: l.classList.contains('can-sort'), cursor: getComputedStyle(t).cursor, label: getComputedStyle(t.querySelector('label')).cursor,
        grip: !!l.querySelector('.drag-handle, .media-drag'), hint: !!l.closest('.form-group').querySelector('.sort-hint, .admin-hint') }; })()`);
      check('product photos: open hand on the photo, pointer on "Xoá", no grip or hint', cue.canSort && cue.cursor === 'grab' && cue.label === 'pointer' && !cue.grip && !cue.hint, cue);
      check('the product video list is not made draggable', await ev(`document.querySelectorAll('${list}').length === 1`));
      const mid = await drag(`${list} > .media-thumb:nth-child(3)`, `${list} > .media-thumb:nth-child(1)`);
      check('while dragging the pointer is a closed hand', mid && mid.sorting && mid.cursor === 'grabbing', mid);
      check('after the drop the closed hand goes away', await ev(`!document.body.classList.contains('is-sorting')`));
      check('dragging the 3rd photo onto the 1st moves it to the front', same(await order(), [C, A, B2]), await order());
      // Keyboard: → moves the focused photo one place on
      await ev(`document.querySelector('${list} > .media-thumb:nth-child(2)').focus()`);
      await b.key('ArrowRight', 'ArrowRight', 39);
      check('→ on a focused photo moves it one place on, and it keeps the focus', same(await order(), [C, B2, A])
        && await ev(`document.activeElement === document.querySelector('${list} > .media-thumb:nth-child(3)')`), await order());
      // A tap alone (WCAG 2.2 2.5.7): each photo has ← → buttons, named and at least 24 × 24 px
      const btn = await ev(`(() => { const b = document.querySelector('${list} > .media-thumb:nth-child(3) [data-move-photo="earlier"]'); const r = b.getBoundingClientRect(); return { w: r.width, h: r.height, label: b.getAttribute('aria-label'), all: document.querySelectorAll('${list} > .media-thumb .photo-move').length }; })()`);
      check('every photo has ← → buttons, named, at least 24 × 24 px', btn.all === 3 && btn.w >= 24 && btn.h >= 24 && btn.label === 'Đưa ảnh lên trước', btn);
      await b.clickAt(`${list} > .media-thumb:nth-child(3) [data-move-photo="earlier"]`);
      check('a tap on ← moves the photo one place earlier', same(await order(), [C, A, B2]), await order());
      await b.clickAt(`${list} > .media-thumb:nth-child(2) [data-move-photo="later"]`);
      check('… and → moves it back (no drag started by the tap)', same(await order(), [C, B2, A]) && await ev(`!document.body.classList.contains('is-sorting')`), await order());
      // Clicking the "Xoá" tick doesn't start a drag
      await b.clickAt(`${list} > .media-thumb:nth-child(2) label`);
      check('clicking "Xoá" ticks it and moves nothing', await ev(`document.querySelector('${list} > .media-thumb:nth-child(2) input[type="checkbox"]').checked`) && same(await order(), [C, B2, A]));
      await save();
      let doc = await d.collection('products').findOne({ _id: prod });
      check('saved: the new order, the ticked photo removed, nothing else changed', same(doc.images, [C, A]) && doc.nameVi === `${MARK} ảnh` && doc.category === 'stem-equipment', doc.images);
      // A forged order can't add a photo that isn't on the product, and a left-out photo is kept
      const fd = new FormData();
      for (const [k, v] of [['nameVi', `${MARK} ảnh`], ['category', 'stem-equipment'], ['imageOrder', 'https://evil.example/x.jpg'], ['imageOrder', A]]) fd.append(k, v);
      await fetch(BASE + `/admin/san-pham/${prod}/sua`, { method: 'POST', body: fd, redirect: 'manual', headers: { cookie } });
      doc = await d.collection('products').findOne({ _id: prod });
      check('order from the form: outside addresses ignored, left-out photos kept after', same(doc.images, [A, C]), doc.images);
      // One photo: nothing to reorder, so no hand
      await d.collection('products').updateOne({ _id: prod }, { $set: { images: [A] } });
      await nav(`/admin/san-pham/${prod}/sua`);
      const one = await ev(`(() => { const l = document.querySelector('${list}'); return { canSort: l.classList.contains('can-sort'), cursor: getComputedStyle(l.querySelector('.media-thumb')).cursor }; })()`);
      check('a single photo: reordering off, normal pointer', !one.canSort && one.cursor !== 'grab' && one.cursor !== 'grabbing', one);

      // Service gallery (the "Ảnh & nhận xét" part, shown because it has photos)
      await d.collection('services').updateOne({ _id: svc._id }, { $set: { gallery: [A, B2] } });
      await nav(`/admin/dich-vu/${svc._id}/sua`);
      await b.clickAt('[data-svc-part="media"] .ps-edit'); await sleep(450); await settled();
      await drag(`${list} > .media-thumb:nth-child(2)`, `${list} > .media-thumb:nth-child(1)`);
      check('service gallery: dragging the 2nd photo onto the 1st swaps them', same(await order(), [B2, A]), await order());
      await save();
      check('service gallery saved in the new order', same((await d.collection('services').findOne({ _id: svc._id })).gallery, [B2, A]));

      // News: the uploader's name and role in the admin list; an older article shows "—" until it is saved again
      await fetch(BASE + '/admin/tin-tuc/moi', { method: 'POST', body: new URLSearchParams({ titleVi: `${MARK} tin người đăng`, published: 'on' }), redirect: 'manual', headers: { cookie } });
      const art = await d.collection('articles').findOne({ titleVi: `${MARK} tin người đăng` });
      const me = await d.collection('users').findOne({ _id: admin.id });
      check('a new article stores who uploaded it', art && String(art.uploadedBy) === String(admin.id) && art.uploaderName === me.name && art.uploaderRole === 'admin', art);
      const old = (await d.collection('articles').insertOne({ titleVi: `${MARK} tin cũ`, titleEn: '', bodyVi: '', bodyEn: '', coverImage: null, published: false, order: 9999, createdAt: new Date(), updatedAt: new Date() })).insertedId;
      await nav('/admin/tin-tuc');
      const rows = await ev(`(() => { const row = (id) => document.querySelector('tr[data-id="' + id + '"]'); const cell = (id) => row(id).querySelector('.article-uploader, .article-uploader-none');
        const head = [...document.querySelectorAll('.data-table thead th')].map((th) => th.textContent.trim());
        return { head, mine: cell('${art._id}').textContent.replace(/\\s+/g, ' ').trim(), role: !!row('${art._id}').querySelector('.tag.role-admin'), search: row('${art._id}').getAttribute('data-search'), old: cell('${old}').textContent.trim() }; })()`);
      check('Tin tức list: a "Người đăng" column after the date', rows.head.indexOf('Người đăng') > 0 && rows.head.indexOf('Người đăng') === rows.head.indexOf('Ngày đăng') + 1, rows.head);
      check('it shows the uploader name and the "Quản trị viên" role; the list search finds the name', rows.mine === `${me.name} Quản trị viên` && rows.role && rows.search.includes(me.name), rows);
      check('an older article without an uploader shows "—"', rows.old === '—', rows.old);
      await d.collection('users').updateOne({ _id: admin.id }, { $set: { role: 'owner', name: me.name + ' mới' } });
      const live = await (await adminGet('/admin/tin-tuc')).text();
      await d.collection('users').updateOne({ _id: admin.id }, { $set: { role: 'admin', name: me.name } });
      check('the column follows the account\'s current name and role', live.includes(me.name + ' mới') && live.includes('Chủ sở hữu'));
      await fetch(BASE + `/admin/tin-tuc/${old}/sua`, { method: 'POST', body: new URLSearchParams({ titleVi: `${MARK} tin cũ` }), redirect: 'manual', headers: { cookie } });
      check('saving an older article makes the saver its uploader', String((await d.collection('articles').findOne({ _id: old })).uploadedBy) === String(admin.id));
      const other = await createUser('editor-2');
      await fetch(BASE + `/admin/tin-tuc/${art._id}/sua`, { method: 'POST', body: new URLSearchParams({ titleVi: `${MARK} tin người đăng` }), redirect: 'manual', headers: { cookie: `connect.sid=${other.sid}` } });
      check('another admin editing it doesn\'t change the uploader', String((await d.collection('articles').findOne({ _id: art._id })).uploadedBy) === String(admin.id));
      check('the public article page doesn\'t show the uploader', !(await pub(`/tin-tuc/${art._id}`)).includes(me.name));
      // The owner can credit an article to any owner/admin account ("Người đăng" on the form); admins only see it
      const owner = await createUser('editor-owner', 'owner');
      const ownerMe = await d.collection('users').findOne({ _id: owner.id });
      const as = (u) => ({ cookie: `connect.sid=${u.sid}` });
      const html = async (p, u) => (await fetch(BASE + p, { headers: as(u) })).text();
      const send2 = (p, u, fields) => fetch(BASE + p, { method: 'POST', body: new URLSearchParams(fields), redirect: 'manual', headers: as(u) });
      const options = (page) => [...((page.match(/<select[^>]*name="uploadedBy"[\s\S]*?<\/select>/) || [''])[0]).matchAll(/<option value="([^"]*)"( selected)?>([^<]*)<\/option>/g)]
        .map((m) => ({ value: m[1], selected: !!m[2], label: decode(m[3]).replace(/\s+/g, ' ').trim() }));
      const selected = (page) => (options(page).find((o) => o.selected) || {}).value;
      const creditOf = async (title) => { const a = await d.collection('articles').findOne({ titleVi: title }); return a && String(a.uploadedBy); };
      const staffIds = (await d.collection('users').find({ role: { $in: ['owner', 'admin'] } }).toArray()).map((u) => String(u._id));
      let opts = options(await html('/admin/tin-tuc/moi', owner));
      const roleOf = (o) => (o.label.endsWith('Chủ sở hữu') ? 'owner' : 'admin');
      check('owner\'s new-article form: "Người đăng" lists every owner and admin, no customer', opts.length === staffIds.length && opts.every((o) => staffIds.includes(o.value)) && !opts.some((o) => o.value === String(cust.id)), opts.length);
      check('owners come first, and the owner is preselected', opts.map(roleOf).join() === [...opts.map(roleOf)].sort((a, b) => (a === b ? 0 : a === 'owner' ? -1 : 1)).join() && selected(await html('/admin/tin-tuc/moi', owner)) === String(owner.id));
      await send2('/admin/tin-tuc/moi', owner, { titleVi: `${MARK} tin hộ`, uploadedBy: String(admin.id) });
      const onBehalf = await d.collection('articles').findOne({ titleVi: `${MARK} tin hộ` });
      check('the owner can post an article credited to an admin', String(onBehalf.uploadedBy) === String(admin.id) && onBehalf.uploaderName === me.name && onBehalf.uploaderRole === 'admin', onBehalf);
      check('its edit form preselects that admin', selected(await html(`/admin/tin-tuc/${onBehalf._id}/sua`, owner)) === String(admin.id));
      await send2(`/admin/tin-tuc/${onBehalf._id}/sua`, owner, { titleVi: `${MARK} tin hộ`, uploadedBy: String(owner.id) });
      check('the owner can change the credit to themself', await creditOf(`${MARK} tin hộ`) === String(owner.id));
      for (const id of [String(cust.id), '0123456789abcdef01234567', 'not-an-id']) await send2(`/admin/tin-tuc/${onBehalf._id}/sua`, owner, { titleVi: `${MARK} tin hộ`, uploadedBy: id });
      check('a customer, a made-up or a broken id is ignored: the credit stays', await creditOf(`${MARK} tin hộ`) === String(owner.id));
      // Admins can't choose
      await send2('/admin/tin-tuc/moi', admin, { titleVi: `${MARK} tin admin`, uploadedBy: String(owner.id) });
      check('an admin posting a "Người đăng" choice is ignored: the article is theirs', await creditOf(`${MARK} tin admin`) === String(admin.id));
      await send2(`/admin/tin-tuc/${onBehalf._id}/sua`, admin, { titleVi: `${MARK} tin hộ`, uploadedBy: String(admin.id) });
      check('an admin editing can\'t move the credit', await creditOf(`${MARK} tin hộ`) === String(owner.id));
      const adminForm = await html(`/admin/tin-tuc/${onBehalf._id}/sua`, admin);
      const line = decode(((adminForm.match(/<div data-uploader>([\s\S]*?)<\/div>/) || ['', ''])[1]).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      check('the admin\'s form has no choice, only a "Người đăng" line with the name and role', !/name="uploadedBy"/.test(adminForm) && line === `${ownerMe.name} Chủ sở hữu`, line);
      // Edge cases: no uploader yet; uploader no longer staff; uploader account deleted
      const older = (await d.collection('articles').insertOne({ titleVi: `${MARK} tin xưa`, titleEn: '', bodyVi: '', bodyEn: '', coverImage: null, published: false, order: 9998, createdAt: new Date(), updatedAt: new Date() })).insertedId;
      opts = options(await html(`/admin/tin-tuc/${older}/sua`, owner));
      check('an article with no uploader: "— Chưa có —" first and selected', opts[0].value === '' && opts[0].selected && opts[0].label.startsWith('— Chưa có'), opts[0]);
      await send2(`/admin/tin-tuc/${older}/sua`, owner, { titleVi: `${MARK} tin xưa`, uploadedBy: '' });
      check('saving it that way credits the owner who saved', await creditOf(`${MARK} tin xưa`) === String(owner.id));
      await d.collection('articles').updateOne({ _id: older }, { $set: { uploadedBy: other.id, uploaderName: 'ZZ editor-2', uploaderRole: 'admin' } });
      await d.collection('users').updateOne({ _id: other.id }, { $set: { role: 'customer' } });
      opts = options(await html(`/admin/tin-tuc/${older}/sua`, owner));
      check('uploader no longer staff: kept as a first, selected choice marked so', opts[0].value === 'keep' && opts[0].selected && opts[0].label.includes('không còn là quản trị'), opts[0]);
      await send2(`/admin/tin-tuc/${older}/sua`, owner, { titleVi: `${MARK} tin xưa`, uploadedBy: 'keep' });
      check('saving keeps that credit', await creditOf(`${MARK} tin xưa`) === String(other.id));
      await d.collection('articles').updateOne({ _id: older }, { $set: { uploadedBy: new (cust.id.constructor)(), uploaderName: 'ZZ đã xoá', uploaderRole: 'admin' } });
      opts = options(await html(`/admin/tin-tuc/${older}/sua`, owner));
      check('uploader account deleted: the stored name, marked "tài khoản đã xoá"', opts[0].value === 'keep' && opts[0].selected && opts[0].label === 'ZZ đã xoá (tài khoản đã xoá)', opts[0]);
      // A failed save keeps the owner's choice
      const failed = await (await send2('/admin/tin-tuc/moi', owner, { titleVi: '', uploadedBy: String(admin.id) })).text();
      check('a failed save keeps the picked uploader selected', selected(failed) === String(admin.id));

      // Giải pháp (last, as nothing here is saved): removing photos down to one switches reordering off, undo switches it back on
      await nav('/admin/trang/workshop');
      // The first of the page's two galleries; a looser selector would count (and remove) photos of both
      const gallerySel = '[data-section-list] > [data-section]:nth-child(1 of [data-kind="gallery"])';
      await click(`${gallerySel} .ps-summary`); await settled();
      // Waits (at most 2 s) for the gallery to hold n photos and the page to catch up
      const mediaCountIs = (n) => ev(`new Promise((r) => { const t0 = Date.now(); (function f() { if (document.querySelectorAll('${gallerySel} [data-media]').length === ${n}) return setTimeout(() => r(true), 50); if (Date.now() - t0 > 2000) return r(false); setTimeout(f, 30); })(); })`);
      const mediaCount = await ev(`document.querySelectorAll('${gallerySel} [data-media]').length`);
      // The buttons are pressed in the page: the notification of each removal may cover the next 🗑
      const removeLast = () => ev(`document.querySelector('${gallerySel} [data-media]:last-child [data-remove-media]').click()`);
      for (let i = 1; i < mediaCount - 1; i++) { await removeLast(); await sleep(50); }
      await mediaCountIs(2);
      check('Giải pháp gallery with 2 photos: reordering on', await ev(`document.querySelector('${gallerySel} [data-media-list]').classList.contains('can-sort')`));
      await removeLast();
      await mediaCountIs(1);
      const down = await ev(`(() => { const l = document.querySelector('${gallerySel} [data-media-list]'), t = l.querySelector('.page-media-thumb'); return { n: l.querySelectorAll('[data-media]').length, canSort: l.classList.contains('can-sort'), cursor: t && getComputedStyle(t).cursor }; })()`);
      check('down to 1 photo: reordering off, normal pointer', down.n === 1 && !down.canSort && down.cursor !== 'grab', down);
      await ev(`document.querySelector('#adminToast .toast-action').click()`);
      await mediaCountIs(2);
      const back = await ev(`(() => { const l = document.querySelector('${gallerySel} [data-media-list]'), t = l.querySelector('.page-media-thumb'); return { n: l.querySelectorAll('[data-media]').length, canSort: l.classList.contains('can-sort'), cursor: t && getComputedStyle(t).cursor }; })()`);
      check('undo brings the 2nd photo back: reordering on again', back.n === 2 && back.canSort && back.cursor === 'grab', back);
    } finally {
      await d.collection('services').replaceOne({ _id: svc._id }, svc);
      for (const [c, f] of [['products', 'nameVi'], ['articles', 'titleVi']]) await d.collection(c).deleteMany({ [f]: { $regex: '^' + MARK } });
    }
  });
});
