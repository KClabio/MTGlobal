// 50, 51 · The demo copy on Render (docs/demo-deploy.md), checked as a visitor would see it: only pages are opened,
// one after another (at most about 2 a second). No form is sent, nothing is created, no attack and no load.
//  - 50: wake-up, HTTPS, security headers (compared with the local copy), cookies, "hidden from Google", every page,
//        picture and file, compression and cache rules, wrong addresses, page speed (Lighthouse), accessibility (axe),
//        search-engine tags, and whether it runs the same code as this computer.
//  - 51: OWASP ZAP spider + passive scan only (no active scan; forms are neither filled nor sent).
// The address: QA_RENDER_URL, by default the demo's own.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';
import * as chromeLauncher from 'chrome-launcher';
import { chromium } from 'playwright';
import { Client } from '../lib/http.mjs';
import { linksIn } from '../lib/pages.mjs';
import { QA_DIR, BASE, ROOT } from '../lib/infra.mjs';
import { ZAP_CANDIDATES, runZap, readAlerts } from './38-zap.mjs';

const REMOTE = (process.env.QA_RENDER_URL || 'https://mtglobal-demo.onrender.com').replace(/\/+$/, '');
const OUT = path.join(QA_DIR, 'render');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const GAP_MS = 500; // at most about 2 requests a second
const SKIP = /^\/(admin|dang-xuat|dang-nhap\/google|uploads|assets|images|css|js|vendor|fonts)(\/|$)|\.(jpe?g|png|webp|gif|svg|mp4|webm|pdf|zip|ico|woff2?|ttf|xml|txt)$/i;
const HEADERS = ['content-security-policy', 'strict-transport-security', 'x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy', 'cross-origin-opener-policy'];
const SPEED_PAGES = ['/', '/dich-vu/dao-tao-thi-dau-robotics', '/dich-vu/trai-nghiem-stem', '/giai-phap/stem-lab', '/lien-he'];
const A11Y_PAGES = ['/', '/dich-vu/dao-tao-thi-dau-robotics', '/dich-vu/trai-nghiem-stem', '/giai-phap/stem-lab', '/lien-he', '/ve-mtg'];
const AXE = readFileSync(path.join(ROOT, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');

/** A visitor that waits between requests */
class SlowClient extends Client {
  async req(p, o) { await sleep(GAP_MS); return super.req(p, o); }
}
const attr = (html, re) => (html.match(re) || [])[1] || null;
const fingerprint = (html, file) => attr(html, new RegExp(`(${file.replace(/[.]/g, '\\.')}\\?v=[\\w-]+)`));

/** The fingerprints Render's build of this computer's commit gives (git's copies, with the LF line endings Render
 *  checks out; the working copy on Windows has CRLF, which changes the fingerprint but not the code) */
function expectedFingerprints() {
  const assets = createRequire(import.meta.url)('../../../lib/assets.js');
  const show = (p) => execFileSync('git', ['show', `HEAD:${p}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  const hashOf = (text) => createHash('sha1').update(text).digest('hex').slice(0, 10);
  const css = assets.minify(assets.SITE_CSS.map((n) => `/* ${n}.css */\n${show(`public/css/${n}.css`)}`).join('\n'));
  return { css: `/css/site.css?v=${hashOf(css)}`, js: `/js/main.js?v=${hashOf(show('public/js/main.js'))}`, commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim() };
}

/** Every picture, video, style and script address on a page (srcset candidates included) */
function assetsIn(html) {
  const out = new Set();
  for (const m of html.matchAll(/\s(?:src|poster|data-src)="([^"]+)"/g)) out.add(m[1]);
  // Candidates are separated by a comma and a space: Cloudinary addresses hold commas of their own (f_auto,q_auto,…)
  for (const m of html.matchAll(/\ssrcset="([^"]+)"/g)) for (const part of m[1].split(/,\s+/)) { const u = part.trim().split(/\s+/)[0]; if (u) out.add(u); }
  for (const m of html.matchAll(/<link[^>]+href="([^"]+\.(?:css|ico|png|svg|webmanifest)[^"]*)"/g)) out.add(m[1]);
  return [...out].map((u) => u.replace(/&amp;/g, '&')).filter((u) => !u.startsWith('data:') && !u.startsWith('blob:'));
}

export const scenarios = [
  {
    id: 50,
    name: 'Render demo, read-only: wake-up, HTTPS, headers, hidden from Google, every page and picture, speed, accessibility, same code',
    types: ['Smoke', 'Security', 'SSL/TLS', 'Link', 'Page Speed', 'Accessibility', 'SEO', 'Deployment'],
    async run(ctx) {
      mkdirSync(OUT, { recursive: true });
      const s = ctx.state;
      const out = (key, value) => { ctx.result(key, value); };
      const f = (severity, title, detail, fix) => ctx.finding({ severity, title: `Render: ${title}`, detail, fix });

      // 1. Wake-up (the free plan sleeps after 15 minutes without visitors) and /health
      if (!s.wake) {
        const t0 = performance.now();
        const h = await fetch(`${REMOTE}/health`, { signal: AbortSignal.timeout(180000) }).catch((e) => ({ status: 0, error: String(e) }));
        const firstMs = Math.round(performance.now() - t0);
        const t1 = performance.now();
        const again = await fetch(`${REMOTE}/health`).catch(() => ({ status: 0 }));
        s.wake = { firstMs, firstStatus: h.status, awakeMs: Math.round(performance.now() - t1), awakeStatus: again.status };
        out('wake', s.wake);
        if (ctx.checkpoint('awake', {})) return 'paused';
      }
      if (s.wake.awakeStatus !== 200) throw new Error(`The demo does not answer: ${JSON.stringify(s.wake)}`);

      // 2. HTTPS, headers (compared with this computer's copy), cookies, hidden from Google
      if (!s.config) {
        const http = await fetch(REMOTE.replace(/^https:/, 'http:') + '/', { redirect: 'manual' }).catch((e) => ({ status: 0, headers: new Headers(), error: String(e) }));
        const home = await fetch(`${REMOTE}/`, { headers: { 'accept-encoding': 'br, gzip' } });
        const homeHtml = await home.text();
        const local = await fetch(`${BASE}/`);
        const localHtml = await local.text();
        const headers = Object.fromEntries([...HEADERS, 'x-powered-by', 'content-encoding', 'cache-control', 'server'].map((k) => [k, home.headers.get(k)]));
        const localHas = Object.fromEntries(HEADERS.map((k) => [k, !!local.headers.get(k)]));
        await sleep(GAP_MS);
        const login = await fetch(`${REMOTE}/dang-nhap?lang=vi`, { redirect: 'manual' });
        const cookies = login.headers.getSetCookie().map((c) => {
          const [pair, ...flags] = c.split(';').map((x) => x.trim());
          return { name: pair.split('=')[0], secure: flags.some((x) => /^secure$/i.test(x)), httpOnly: flags.some((x) => /^httponly$/i.test(x)), sameSite: (flags.find((x) => /^samesite=/i.test(x)) || '').split('=')[1] || null };
        });
        await sleep(GAP_MS);
        const robots = await (await fetch(`${REMOTE}/robots.txt`)).text();
        await sleep(GAP_MS);
        const sitemap = await fetch(`${REMOTE}/sitemap.xml`);
        const sitemapText = await sitemap.text();
        const css = fingerprint(homeHtml, '/css/site.css');
        await sleep(GAP_MS);
        const cssRes = css ? await fetch(REMOTE + css, { headers: { 'accept-encoding': 'br, gzip' } }) : null;
        const notFound = await new SlowClient(REMOTE).get('/khong-co-trang-nay-qa');
        const admin = await new SlowClient(REMOTE).get('/admin');
        const adminList = await new SlowClient(REMOTE).get('/admin/yeu-cau');
        s.config = {
          httpToHttps: { status: http.status, location: http.headers.get('location') },
          headers, localHas,
          missingVsLocal: HEADERS.filter((k) => localHas[k] && !headers[k] && k !== 'strict-transport-security').concat(headers['strict-transport-security'] ? [] : ['strict-transport-security']),
          cookies,
          hidden: {
            robotsDisallowAll: /Disallow:\s*\/\s*$/m.test(robots),
            noindexMeta: /<meta[^>]+name="robots"[^>]+noindex/i.test(homeHtml),
            xRobotsTag: home.headers.get('x-robots-tag'),
            sitemap: { status: sitemap.status, urls: (sitemapText.match(/<loc>/g) || []).length },
          },
          sameCode: (() => {
            const want = expectedFingerprints();
            return { commit: want.commit, css: { remote: css, local: want.css }, js: { remote: fingerprint(homeHtml, '/js/main.js'), local: want.js } };
          })(),
          siteUrl: attr(homeHtml, /<link rel="canonical" href="([^"]+)"/),
          cssCache: cssRes ? { status: cssRes.status, cache: cssRes.headers.get('cache-control'), encoding: cssRes.headers.get('content-encoding') } : null,
          wrongAddress: { status: notFound.status, errorPage: /Đã xảy ra lỗi|Something went wrong/i.test(notFound.text) },
          adminForGuests: { admin: { status: admin.status, location: admin.location }, requests: { status: adminList.status, location: adminList.location } },
        };
        out('config', s.config);
        if (ctx.checkpoint('configuration checked', {})) return 'paused';
      }

      // 3. Every page reachable from Trang chủ, its search-engine tags, then every picture and file on them
      if (!s.crawl) {
        const c = new SlowClient(REMOTE);
        const seen = new Set(['/']); const queue = ['/']; const pages = []; const assets = new Map();
        while (queue.length && pages.length < 400) {
          const p = queue.shift();
          const r = await c.get(p);
          const html = /text\/html/.test(r.headers.get('content-type') || '') ? r.text : '';
          const page = { path: p, status: r.status, ms: Math.round(r.ms) };
          if (r.status === 200 && html) {
            page.seo = {
              title: attr(html, /<title>([^<]*)<\/title>/), description: !!attr(html, /<meta name="description" content="([^"]+)"/),
              canonical: attr(html, /<link rel="canonical" href="([^"]+)"/), ogImage: attr(html, /<meta property="og:image" content="([^"]+)"/),
              hreflang: (html.match(/hreflang="/g) || []).length, h1: (html.match(/<h1[\s>]/g) || []).length,
            };
            for (const a of assetsIn(html)) if (!assets.has(a)) assets.set(a, p);
            for (const href of linksIn(html)) {
              const clean = href.split('?')[0];
              if (SKIP.test(clean) || seen.has(clean)) continue;
              seen.add(clean); queue.push(clean);
            }
          }
          pages.push(page);
        }
        const files = [];
        for (const [a, from] of assets) {
          const url = /^https?:\/\//.test(a) ? a : a.startsWith('//') ? `https:${a}` : REMOTE + (a.startsWith('/') ? a : `/${a}`);
          await sleep(GAP_MS / 2);
          let r = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(30000) }).catch(() => null);
          // Some servers answer HEAD differently from a browser's GET (Google Maps: 404 to HEAD, 301 → 200 to GET)
          if (!r || !r.ok) r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(30000) }).catch(() => null);
          files.push({ url: url.replace(REMOTE, ''), from, status: r ? r.status : 0, host: new URL(url).host });
        }
        s.crawl = { pages, files };
        writeFileSync(path.join(OUT, 'crawl.json'), JSON.stringify(s.crawl, null, 2));
        if (ctx.checkpoint('pages and files checked', {})) return 'paused';
      }
      const { pages, files } = s.crawl;
      const brokenPages = pages.filter((p) => p.status !== 200);
      const brokenFiles = files.filter((x) => x.status !== 200);
      const ok = pages.filter((p) => p.seo);
      const seo = {
        noTitle: ok.filter((p) => !p.seo.title).map((p) => p.path), noDescription: ok.filter((p) => !p.seo.description).map((p) => p.path),
        canonicalElsewhere: ok.filter((p) => p.seo.canonical && !p.seo.canonical.startsWith(REMOTE)).map((p) => `${p.path} → ${p.seo.canonical}`),
        ogImageNotAbsolute: ok.filter((p) => p.seo.ogImage && !/^https:\/\//.test(p.seo.ogImage)).map((p) => p.path),
        noH1: ok.filter((p) => p.seo.h1 !== 1).map((p) => p.path),
      };
      const times = pages.map((p) => p.ms).sort((a, b) => a - b);
      out('crawl', {
        pages: pages.length, brokenPages, files: files.length, brokenFiles: brokenFiles.slice(0, 30), brokenFileCount: brokenFiles.length,
        hosts: [...new Set(files.map((x) => x.host))], seo, pageMs: { p50: times[Math.floor(times.length / 2)], p95: times[Math.floor(times.length * 0.95)], max: times[times.length - 1] },
      });

      // 4. Page speed (Lighthouse), phone over 4G and desktop
      const speed = s.speed || {};
      if (Object.keys(speed).length < SPEED_PAGES.length * 2) {
        const chrome = await chromeLauncher.launch({ chromePath: chromium.executablePath(), chromeFlags: ['--headless=new', '--no-sandbox'] });
        try {
          for (const p of SPEED_PAGES) for (const device of ['mobile', 'desktop']) {
            const key = `${device} ${p}`;
            if (speed[key]) continue;
            const r = await lighthouse(REMOTE + p, { port: chrome.port, output: 'html', logLevel: 'error', onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'] }, device === 'desktop' ? desktopConfig : undefined);
            const a = r.lhr.audits;
            const n = (id) => (a[id] && a[id].numericValue != null ? Math.round(a[id].numericValue) : null);
            speed[key] = {
              scores: Object.fromEntries(Object.entries(r.lhr.categories).map(([k, v]) => [k, Math.round(v.score * 100)])),
              fcpMs: n('first-contentful-paint'), lcpMs: n('largest-contentful-paint'), tbtMs: n('total-blocking-time'), weightKB: Math.round((n('total-byte-weight') || 0) / 1024),
              failedSeo: Object.values(a).filter((x) => r.lhr.categories.seo.auditRefs.some((ref) => ref.id === x.id) && x.score === 0).map((x) => x.title),
            };
            writeFileSync(path.join(OUT, `lighthouse-${device}${p.replace(/\W+/g, '_') || '_home'}.html`), r.report);
            ctx.log(`${key}: perf ${speed[key].scores.performance}, LCP ${speed[key].lcpMs} ms`);
            if (ctx.checkpoint(`${key} measured`, { speed })) return 'paused';
          }
        } finally { await chrome.kill(); }
      }
      out('speed', speed);

      // 5. Accessibility (axe, the engine of use case 9) on six pages, VI and EN
      if (!s.a11y) {
        const browser = await chromium.launch();
        const found = {};
        try {
          for (const lang of ['vi', 'en']) {
            const context = await browser.newContext({ viewport: { width: 390, height: 844 }, bypassCSP: true });
            const page = await context.newPage();
            for (const p of A11Y_PAGES) {
              await sleep(GAP_MS);
              await page.goto(`${REMOTE}${p}?lang=${lang}`, { waitUntil: 'load', timeout: 90000 });
              await page.evaluate(AXE);
              const v = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'], resultTypes: ['violations'] })).violations.map((x) => ({ id: x.id, impact: x.impact, help: x.help, nodes: x.nodes.length })));
              for (const x of v) { found[x.id] ||= { impact: x.impact, help: x.help, pages: [] }; found[x.id].pages.push(`${lang} ${p}`); }
            }
            await context.close();
          }
        } finally { await browser.close(); }
        s.a11y = found;
        if (ctx.checkpoint('accessibility checked', {})) return 'paused';
      }
      out('a11y', s.a11y);

      // Findings
      const cfg = s.config;
      if (s.wake.firstMs > 30000) f('low', `the demo takes ${Math.round(s.wake.firstMs / 1000)} s to wake up`, `The free plan sleeps after 15 minutes without visitors; the first visit then waited ${Math.round(s.wake.firstMs / 1000)} s (later ones ${s.wake.awakeMs} ms).`, 'Open the demo a minute before showing it, or use the "starter" plan, which never sleeps.');
      if (!/^30[18]$/.test(String(cfg.httpToHttps.status)) || !/^https:/.test(cfg.httpToHttps.location || '')) f('medium', 'http:// is not sent on to https://', JSON.stringify(cfg.httpToHttps), 'Render normally redirects: check the custom domain settings.');
      if (cfg.missingVsLocal.length) f('high', 'security headers missing on the demo', cfg.missingVsLocal.join(', '), 'Check NODE_ENV=production and TRUST_PROXY=1 in render.yaml.');
      if (cfg.headers['x-powered-by']) f('low', 'the server names its software', `X-Powered-By: ${cfg.headers['x-powered-by']}`, 'app.disable("x-powered-by").');
      const weakCookies = cfg.cookies.filter((c) => c.name === 'connect.sid' && (!c.secure || !c.httpOnly));
      if (weakCookies.length) f('high', 'the login cookie is sent without Secure or HttpOnly', JSON.stringify(weakCookies), 'SESSION_COOKIE_SECURE=true and TRUST_PROXY=1.');
      if (!cfg.hidden.robotsDisallowAll || !(cfg.hidden.noindexMeta || cfg.hidden.xRobotsTag)) f('high', 'the demo is not hidden from Google', JSON.stringify(cfg.hidden), 'HIDE_FROM_SEARCH=1 in render.yaml.');
      if (cfg.sameCode.css.remote !== cfg.sameCode.css.local || cfg.sameCode.js.remote !== cfg.sameCode.js.local) f('low', 'the demo runs different files from this computer', JSON.stringify(cfg.sameCode), 'Deploy the latest release on Render (Manual Deploy → Deploy latest commit).');
      if (!cfg.cssCache || !/max-age=31536000/.test(cfg.cssCache.cache || '') || !cfg.cssCache.encoding) f('low', 'styles are not compressed or cached for a year', JSON.stringify(cfg.cssCache), 'Check the compression and cache rules in server.js.');
      if (cfg.wrongAddress.status !== 404 || cfg.wrongAddress.errorPage) f('medium', 'a wrong address does not give the 404 page', JSON.stringify(cfg.wrongAddress), 'Check the 404 handler.');
      if (cfg.adminForGuests.admin.status === 200 || cfg.adminForGuests.requests.status === 200) f('critical', 'admin pages open for guests', JSON.stringify(cfg.adminForGuests), 'requireAdmin on every admin route.');
      if (brokenPages.length) f('medium', `${brokenPages.length} page(s) do not open`, brokenPages.slice(0, 10).map((p) => `${p.path} ${p.status}`).join('; '), 'Check the content copied to the demo (scripts/demo-copy).');
      if (brokenFiles.length) f('medium', `${brokenFiles.length} picture(s) or file(s) missing`, brokenFiles.slice(0, 10).map((x) => `${x.url} (${x.status}, on ${x.from})`).join('; '), 'Copy the missing uploads to Cloudinary (the demo copy script) or fix the address in the admin.');
      const siteHost = (() => { try { return new URL(cfg.siteUrl).host; } catch { return cfg.siteUrl; } })();
      if (cfg.siteUrl && siteHost !== new URL(REMOTE).host) f('medium', `SITE_URL is mistyped: page addresses and link previews point to ${siteHost}`, `Every page's canonical address, og:url and og:image use https://${siteHost}, which is not the demo's address (${new URL(REMOTE).host}). A demo link shared on Zalo or Facebook shows no picture, and the sitemap lists addresses that don't exist. E.g. ${seo.canonicalElsewhere.slice(0, 2).join('; ')}.`, `In Render's dashboard → mtglobal-demo → Environment, set SITE_URL to ${REMOTE} (no slash at the end), save, and let it redeploy.`);
      else if (seo.canonicalElsewhere.length || seo.ogImageNotAbsolute.length) f('low', 'search-engine addresses point elsewhere', JSON.stringify({ canonical: seo.canonicalElsewhere.slice(0, 5), ogImage: seo.ogImageNotAbsolute.slice(0, 5) }), 'Set SITE_URL to the demo\'s address on Render.');
      const slow = Object.entries(speed).filter(([k, v]) => k.startsWith('mobile') && (v.scores.performance < 70 || v.lcpMs > 4000));
      if (slow.length) f('low', 'slow on phones (Lighthouse, 4G)', slow.map(([k, v]) => `${k.replace('mobile ', '')}: score ${v.scores.performance}, main picture after ${(v.lcpMs / 1000).toFixed(1)} s`).join('; '), 'The free plan has a small share of a processor; see the speed section.');
      const serious = Object.entries(s.a11y).filter(([, v]) => v.impact === 'serious' || v.impact === 'critical');
      if (serious.length) f('medium', 'accessibility problems on the demo', serious.map(([id, v]) => `${v.help} (${id}): ${v.pages.slice(0, 3).join(', ')}`).join('; '), 'The same pages are checked on this computer in use case 9: compare.');
    },
  },
  {
    id: 51,
    name: 'Render demo, OWASP ZAP passive scan: spider without sending forms, no attacks',
    types: ['Security', 'OWASP ZAP', 'Deployment'],
    async run(ctx) {
      const zap = ZAP_CANDIDATES.find((p) => existsSync(p));
      if (!zap) throw new Error('ZAP is not installed (winget install ZAP.ZAP), or set ZAP_BAT to zap.bat');
      const outDir = path.join(QA_DIR, 'zap-render');
      mkdirSync(outDir, { recursive: true });
      const esc = (s) => `'${REMOTE.replace(/\./g, '\\.')}${s}'`;
      const dir = outDir.replace(/\\/g, '/');
      const planFile = path.join(outDir, 'plan.yaml');
      writeFileSync(planFile, `env:
  contexts:
    - name: mtg-render
      urls: ['${REMOTE}']
      includePaths: [${esc('.*')}]
      excludePaths: [${esc('/dang-xuat.*')}, ${esc('/admin.*')}, ${esc('/dang-nhap/google.*')}, ${esc('/.*yeu-cau.*')}, ${esc('/lien-he.*\\?.*')}]
  parameters:
    failOnError: false
    progressToStdout: true
jobs:
  - type: passiveScan-config
    parameters:
      maxAlertsPerRule: 10
  - type: spider
    parameters:
      context: mtg-render
      maxDuration: ${process.env.QA_FAST ? 1 : 8}
      threadCount: 2
      processForm: false
      postForm: false
  - type: passiveScan-wait
    parameters:
      maxDuration: 10
  - type: report
    parameters:
      template: traditional-json
      reportDir: "${dir}"
      reportFile: zap-report
  - type: report
    parameters:
      template: traditional-html
      reportDir: "${dir}"
      reportFile: zap-report
`);
      ctx.log('ZAP running against the Render demo (spider + passive only, no forms)…');
      await fetch(`${REMOTE}/health`, { signal: AbortSignal.timeout(180000) }).catch(() => {}); // wake it first
      const t0 = Date.now();
      const r = await runZap(zap, path.join(outDir, 'home'), planFile);
      writeFileSync(path.join(outDir, 'zap-output.txt'), r.output);
      const reportFile = path.join(outDir, 'zap-report.json');
      if (!existsSync(reportFile)) throw new Error(`ZAP wrote no report (exit ${r.status}); see tests/output/qa/zap-render/zap-output.txt`);
      const alerts = readAlerts(reportFile).map((a) => ({ ...a, urls: a.urls.map((u) => u.replace(REMOTE, '')) }));
      const urlsFound = (r.output.match(/URLs found|Job spider found (\d+) URLs/i) || [])[0] || null;
      const byRisk = (x) => alerts.filter((a) => a.risk === x);
      ctx.result('zap', { exit: r.status, minutes: +((Date.now() - t0) / 60000).toFixed(1), spider: urlsFound, alerts, counts: { high: byRisk('high').length, medium: byRisk('medium').length, low: byRisk('low').length, info: byRisk('info').length } });
      for (const a of alerts.filter((x) => x.risk === 'high' || x.risk === 'medium')) {
        ctx.finding({ severity: a.risk, title: `Render ZAP: ${a.name}`, detail: `${a.count} place(s), confidence ${a.confidence}, CWE-${a.cwe}. E.g. ${a.urls.join(', ')}`, fix: a.solution || 'See tests/output/qa/zap-render/zap-report.html.' });
      }
      if (byRisk('low').length) ctx.finding({ severity: 'low', title: `Render ZAP: ${byRisk('low').length} low-risk notes`, detail: byRisk('low').map((a) => `${a.name} (${a.count})`).join('; '), fix: 'Compared with the local scan (use case 38) in the report.' });
    },
  },
];
