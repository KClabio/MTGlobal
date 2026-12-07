// A demo copy of the website for customers (scripts/make-demo-copy.js, docs/demo-deploy.md): which records go into the
// demo database, what is blanked out on the way, and how the photos and videos uploaded on this computer
// (/uploads/images/x.jpg, only on this disk) are swapped for their Cloudinary addresses. Plain logic, no database.

// Only the public content is copied. Never copied: users and quoterequests (real people's details), sessions, pageviews,
// errorlogs and loginthrottles. A collection added later stays out until it is added here on purpose.
const COPIED = ['articles', 'helpitems', 'partners', 'products', 'projects', 'services', 'sitesettings', 'solutionpages'];

// /uploads/<folder>/<file>, also one or more folders deeper (the partner logos: /uploads/images/partners/x.png)
const UPLOAD_PATH = /^\/uploads\/([\w-]+)\/((?:[\w-]+\/)*[^/?#\s]+)$/;
const VIDEO_EXT = /\.(mp4|webm|ogg|ogv|mov|m4v)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif|svg)$/i;

const isPlainObject = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));

/** Every string inside a record (arrays and plain objects; ids and dates are left alone) */
function eachString(value, fn) {
  if (typeof value === 'string') fn(value);
  else if (Array.isArray(value)) value.forEach((v) => eachString(v, fn));
  else if (isPlainObject(value)) Object.values(value).forEach((v) => eachString(v, fn));
}

/** The /uploads/… addresses a record uses as a whole value (a photo, a video, a logo) */
function uploadPaths(value, found = new Set()) {
  eachString(value, (s) => { if (UPLOAD_PATH.test(s)) found.add(s); });
  return found;
}

/** Texts that mention /uploads/ inside a longer value: not swapped, so the script lists them to check by hand */
function looseUploadMentions(value, found = []) {
  eachString(value, (s) => { if (s.includes('/uploads/') && !UPLOAD_PATH.test(s)) found.push(s.length > 120 ? `${s.slice(0, 117)}…` : s); });
  return found;
}

/** The same record with each /uploads/… value replaced from the map (address → Cloudinary address); a new copy */
function replaceUploads(value, map) {
  if (typeof value === 'string') return map.has(value) ? map.get(value) : value;
  if (Array.isArray(value)) return value.map((v) => replaceUploads(v, map));
  if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, replaceUploads(v, map)]));
  return value;
}

/** Upload options that put a file where the site's own uploads go (middleware/upload.js): mtglobal/<folder>/<name>.
 * A deeper file keeps that shape, so the admin can still delete it from Cloudinary (lib/cloudinary-storage.js):
 * /uploads/images/partners/x.png → mtglobal/images/partners-x */
function cloudinaryOptions(uploadPath) {
  const [, folder, rest] = UPLOAD_PATH.exec(uploadPath) || [];
  if (!rest) throw new Error(`Not an uploaded file: ${uploadPath}`);
  const file = rest.replace(/\//g, '-');
  const resourceType = VIDEO_EXT.test(file) ? 'video' : IMAGE_EXT.test(file) ? 'image' : 'raw';
  // Cloudinary keeps the extension of a plain file (PDF…) in its id, and adds it back to photos and videos itself
  const publicId = resourceType === 'raw' ? file : file.replace(/\.[^.]+$/, '');
  return { folder: `mtglobal/${folder}`, public_id: publicId, resource_type: resourceType, overwrite: false };
}

/** Records of a collection as they go into the demo: the staff email list of Cài đặt chung is emptied */
function cleanForDemo(collection, doc) {
  if (collection === 'sitesettings') return { ...doc, requestEmails: [] };
  return doc;
}

module.exports = { COPIED, UPLOAD_PATH, uploadPaths, looseUploadMentions, replaceUploads, cloudinaryOptions, cleanForDemo };
