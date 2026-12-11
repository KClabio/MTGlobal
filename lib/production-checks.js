// What the live server should have set. None of these stops the site, because each host differs, so they are written
// to the server's log at every start. The settings themselves are explained in .env.example.
// Besides empty settings, it names values the site would quietly misread: a mistyped address, a half-filled
// Cloudinary or email account, a switch written another way than the site expects. (The demo's SITE_URL once read
// https://mtglobal=demo.onrender.com: every link preview pointed nowhere, and nothing in the log said so.)

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
// A host name as browsers accept it: letters, digits and hyphens between dots (no "=", "_", spaces…)
const HOST_NAME = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** A web address for the site (SITE_URL, GOOGLE_REDIRECT_URL): the URL, or the reason it isn't one */
function readAddress(value) {
  const text = String(value || '').trim();
  if (/\s/.test(text)) return { problem: 'it holds a space' };
  let url;
  try { url = new URL(text); } catch { return { problem: 'it is not a web address' }; }
  if (!/^https?:$/.test(url.protocol)) return { problem: `it starts with "${url.protocol}" instead of https://` };
  // Node's URL accepts some characters browsers and DNS don't (e.g. "mtglobal=demo"): check the host name itself
  const host = url.hostname;
  if (!LOCAL_HOSTS.has(host) && !/^\d{1,3}(\.\d{1,3}){3}$/.test(host) && (!HOST_NAME.test(host) || !host.includes('.'))) return { problem: `"${host}" is not a valid host name` };
  return { url, local: LOCAL_HOSTS.has(host) };
}

/** Express's "trust proxy" accepts a number, true/false, or addresses and its keywords; anything else is a typo */
function trustProxyLooksWrong(value) {
  const text = String(value).trim();
  if (/^\d+$/.test(text) || text === 'true' || text === 'false') return false;
  const part = /^(loopback|linklocal|uniquelocal|[0-9a-f.:]+(\/\d{1,3})?)$/i;
  return !text.split(',').map((s) => s.trim()).every((s) => part.test(s));
}

function productionWarnings(env = process.env) {
  if (env.NODE_ENV !== 'production') return [];
  const value = (key) => String(env[key] || '').trim();
  const blank = (key) => !value(key);
  const warnings = [];

  // Behind the host's HTTPS
  if (blank('TRUST_PROXY')) warnings.push('TRUST_PROXY is not set: behind the host\'s HTTPS proxy, visitors can\'t be told apart by address, and limits per address apply to everyone at once. Usually TRUST_PROXY=1.');
  else if (trustProxyLooksWrong(value('TRUST_PROXY'))) warnings.push(`TRUST_PROXY is "${value('TRUST_PROXY')}", which Express does not understand: use a number of proxies (usually TRUST_PROXY=1), true, or addresses.`);
  if (env.SESSION_COOKIE_SECURE !== 'true') {
    warnings.push(blank('SESSION_COOKIE_SECURE')
      ? 'SESSION_COOKIE_SECURE is not true: the login cookie is not limited to HTTPS.'
      : `SESSION_COOKIE_SECURE is "${env.SESSION_COOKIE_SECURE}", not true: only the exact word true limits the login cookie to HTTPS.`);
  }
  if (env.SESSION_COOKIE_SECURE === 'true' && blank('TRUST_PROXY')) warnings.push('SESSION_COOKIE_SECURE=true without TRUST_PROXY: behind a proxy no login cookie is sent, so logging in fails.');

  // The site's own address: page addresses for search engines, link previews, sitemap, emailed links
  let site = null;
  if (blank('SITE_URL')) warnings.push('SITE_URL is not set: sitemap.xml, robots.txt and page addresses for search engines use the address of each request.');
  else {
    const read = readAddress(env.SITE_URL);
    if (read.problem) warnings.push(`SITE_URL is "${value('SITE_URL')}", but ${read.problem}: link previews, the sitemap, page addresses for search engines and the "Quên mật khẩu" links would point nowhere. Write the site's address, e.g. https://mtg.vn.`);
    else {
      site = read.url;
      if (site.protocol === 'http:' && !read.local) warnings.push(`SITE_URL starts with http://: the live site is served over HTTPS, so write https://${site.host}.`);
      if (site.pathname.replace(/\/+$/, '') || site.search || site.hash) warnings.push(`SITE_URL is "${value('SITE_URL')}": only the address is needed (e.g. ${site.origin}), without a page, "?" or "#".`);
    }
  }
  if (!blank('HIDE_FROM_SEARCH') && value('HIDE_FROM_SEARCH') !== '1') warnings.push(`HIDE_FROM_SEARCH is "${value('HIDE_FROM_SEARCH')}": only HIDE_FROM_SEARCH=1 hides the site from search engines, so this site is NOT hidden. Write 1 to hide it, or remove the setting.`);
  if (env.HIDE_FROM_SEARCH === '1') warnings.push('HIDE_FROM_SEARCH=1: search engines are asked to leave this whole site out (right for a demo copy; remove it on the real website).');

  // The database (server.js stops the site when MONGO_URI is missing)
  if (!blank('MONGO_URI')) {
    const uri = value('MONGO_URI');
    if (!/^mongodb(\+srv)?:\/\//.test(uri)) warnings.push('MONGO_URI does not start with mongodb:// or mongodb+srv://: copy the address from the database host again.');
    else {
      const afterHosts = uri.replace(/^mongodb(\+srv)?:\/\/[^/]*/, '');
      if (!afterHosts.replace(/^\//, '').split('?')[0]) warnings.push('MONGO_URI names no database (nothing between the host and "?"): MongoDB then uses one called "test". Add the name, e.g. …mongodb.net/mtglobal_db?….');
    }
  }

  // Pictures and videos
  if (blank('CLOUDINARY_CLOUD_NAME')) warnings.push('Cloudinary not configured: uploads will be stored on local disk and may be lost on redeploy.');
  else {
    const missing = ['CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'].filter(blank);
    if (missing.length) warnings.push(`CLOUDINARY_CLOUD_NAME is set but ${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} not: Cloudinary is not used, and uploads are stored on local disk, where they may be lost on redeploy.`);
  }

  // Emails (lib/mailer.js needs SMTP_HOST, SMTP_USER and SMTP_PASS)
  const mailKeys = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'];
  const mailMissing = mailKeys.filter(blank);
  if (mailMissing.length === mailKeys.length || (blank('SMTP_USER') && blank('SMTP_PASS'))) warnings.push('SMTP_USER / SMTP_PASS are not set: no emails are sent (new requests, confirmations, error alerts).');
  else if (mailMissing.length) warnings.push(`${mailMissing.join(' / ')} ${mailMissing.length > 1 ? 'are' : 'is'} not set while the rest of the email account is: no emails are sent (new requests, confirmations, error alerts).`);
  else {
    if (!blank('SMTP_PORT') && !/^\d{1,5}$/.test(value('SMTP_PORT'))) warnings.push(`SMTP_PORT is "${value('SMTP_PORT')}", not a number: port 465 is used instead (587 or 465 are the usual ones).`);
    const from = (value('SMTP_FROM').match(/<([^>]+)>/) || [null, value('SMTP_FROM')])[1].trim();
    if (/gmail\.com$/i.test(value('SMTP_HOST')) && from && from.toLowerCase() !== value('SMTP_USER').toLowerCase()) warnings.push(`SMTP_FROM (${from}) is not the Gmail account in SMTP_USER: Gmail sends from its own address only, so use ${value('SMTP_USER')}.`);
    if (blank('ALERT_EMAIL_TO')) warnings.push('ALERT_EMAIL_TO is not set: when the site logs a server error, nobody gets an email about it.');
  }
  if (!blank('ALERT_EMAIL_TO')) {
    const wrong = value('ALERT_EMAIL_TO').split(',').map((s) => s.trim()).filter((s) => s && !EMAIL.test(s));
    if (wrong.length) warnings.push(`ALERT_EMAIL_TO holds ${wrong.map((s) => `"${s}"`).join(', ')}, which ${wrong.length > 1 ? 'are not email addresses' : 'is not an email address'}: error alerts can't be sent there.`);
  }

  // "Đăng nhập bằng Google" (lib/google-auth.js needs both keys)
  const googleSet = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'].filter((k) => !blank(k));
  if (googleSet.length === 1) warnings.push(`Only ${googleSet[0]} is set: both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are needed, so the "Đăng nhập bằng Google" button stays hidden.`);
  if (googleSet.length === 2 && !blank('GOOGLE_REDIRECT_URL')) {
    const read = readAddress(env.GOOGLE_REDIRECT_URL);
    if (read.problem) warnings.push(`GOOGLE_REDIRECT_URL is "${value('GOOGLE_REDIRECT_URL')}", but ${read.problem}: Google login can't come back to the site.`);
    else if (site && read.url.host !== site.host) warnings.push(`GOOGLE_REDIRECT_URL goes to ${read.url.host}, not to the site's own address (${site.host}): Google login comes back to another site and fails. Usually ${site.origin}/dang-nhap/google/callback, also entered in Google Cloud.`);
    else if (read.url.protocol === 'http:' && !read.local) warnings.push('GOOGLE_REDIRECT_URL starts with http://: Google sends the login back over https only on a live site.');
  }
  return warnings;
}

module.exports = { productionWarnings };
