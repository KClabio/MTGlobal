// Fills the demo website's database (docs/demo-deploy.md) with this computer's public content: pages, products,
// projects, partners, services, help questions and company settings. Photos and videos uploaded here are sent to
// Cloudinary first, and the copy points to them there. Accounts, requests, visits and error logs are never copied,
// and the staff email list of Cài đặt chung is emptied (lib/demo-copy.js).
//
//   node scripts/make-demo-copy.js --env-file .env.demo        shows what it would copy (changes nothing)
//   node scripts/make-demo-copy.js --env-file .env.demo --go   copies
//
// .env.demo (kept out of git) holds the demo's own settings, the same ones as on the host:
//   MONGO_URI=mongodb+srv://…/mtglobal_demo?…   (MongoDB Atlas; the database name must be in the address)
//   CLOUDINARY_CLOUD_NAME=…  CLOUDINARY_API_KEY=…  CLOUDINARY_API_SECRET=…
// The content is read from this computer's database (MONGO_URI in .env). Running it again replaces the demo's content
// with the current one; the demo's accounts and requests stay as they are.
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const { COPIED, uploadPaths, looseUploadMentions, replaceUploads, cloudinaryOptions, cleanForDemo } = require('../lib/demo-copy');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const arg = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const go = args.includes('--go');
const envFile = arg('env-file');

function stop(message) {
  console.error(message);
  process.exit(1);
}

async function main() {
  if (!envFile) stop('Cách dùng: node scripts/make-demo-copy.js --env-file .env.demo [--go]');
  if (!fs.existsSync(envFile)) stop(`Không thấy file ${envFile}. Xem docs/demo-deploy.md, bước 4.`);
  dotenv.config({ quiet: true });
  const source = process.env.MONGO_URI || 'mongodb://localhost:27017/mtglobal_db';
  const demo = dotenv.parse(fs.readFileSync(envFile));
  if (!demo.MONGO_URI) stop(`${envFile} chưa có MONGO_URI (địa chỉ cơ sở dữ liệu của bản demo).`);
  const cloud = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];
  if (cloud.some((k) => !demo[k])) stop(`${envFile} chưa có đủ ${cloud.join(', ')}.`);

  const from = await mongoose.createConnection(source, { serverSelectionTimeoutMS: 10000 }).asPromise();
  const to = await mongoose.createConnection(demo.MONGO_URI, { serverSelectionTimeoutMS: 15000 }).asPromise();
  try {
    if (to.name === 'test') stop('Địa chỉ MONGO_URI của bản demo chưa có tên cơ sở dữ liệu: thêm /mtglobal_demo trước dấu ?, ví dụ …mongodb.net/mtglobal_demo?retryWrites=true');
    if (to.host === from.host && to.port === from.port && to.name === from.name) stop('Bản demo đang trỏ vào chính cơ sở dữ liệu của máy này: dừng lại, không sao chép.');
    console.log(`Từ: ${from.host}/${from.name}  →  Bản demo: ${to.host}/${to.name}\n`);

    // Read everything first, and gather the uploaded files it uses
    const records = {};
    const files = new Set();
    const loose = [];
    for (const name of COPIED) {
      records[name] = (await from.db.collection(name).find({}).toArray()).map((doc) => cleanForDemo(name, doc));
      records[name].forEach((doc) => { uploadPaths(doc, files); looseUploadMentions(doc, loose); });
      console.log(`  ${name.padEnd(14)} ${records[name].length} bản ghi`);
    }
    const all = (await from.db.listCollections().toArray()).map((c) => c.name);
    console.log(`\nKhông sao chép: ${all.filter((n) => !COPIED.includes(n)).sort().join(', ') || '(không có)'}`);

    const local = (p) => path.join(ROOT, 'public', p);
    const present = [...files].filter((p) => fs.existsSync(local(p)));
    const missing = [...files].filter((p) => !fs.existsSync(local(p)));
    const mb = present.reduce((sum, p) => sum + fs.statSync(local(p)).size, 0) / 1e6;
    console.log(`\nẢnh/video tải lên: ${present.length} file (${mb.toFixed(1)} MB) sẽ được đưa lên Cloudinary.`);
    if (missing.length) console.log(`Không thấy trên máy (giữ nguyên địa chỉ, sẽ không hiện trên bản demo):\n  ${missing.join('\n  ')}`);
    if (loose.length) console.log(`Văn bản có nhắc /uploads/ (không tự đổi, nên xem lại):\n  ${loose.join('\n  ')}`);

    if (!go) {
      console.log('\nChưa sao chép gì. Chạy lại với --go để sao chép.');
      return;
    }

    const cloudinary = require('cloudinary').v2;
    cloudinary.config({ cloud_name: demo.CLOUDINARY_CLOUD_NAME, api_key: demo.CLOUDINARY_API_KEY, api_secret: demo.CLOUDINARY_API_SECRET, secure: true });
    const map = new Map();
    const queue = [...present];
    let done = 0;
    const worker = async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        const result = await cloudinary.uploader.upload(local(p), cloudinaryOptions(p));
        map.set(p, result.secure_url);
        done += 1;
        process.stdout.write(`\r  Đã tải lên ${done}/${present.length}`);
      }
    };
    console.log('');
    await Promise.all([1, 2, 3, 4].map(worker));
    console.log('\n');

    for (const name of COPIED) {
      const docs = records[name].map((doc) => replaceUploads(doc, map));
      await to.db.collection(name).deleteMany({});
      if (docs.length) await to.db.collection(name).insertMany(docs);
      console.log(`  ${name.padEnd(14)} đã chép ${docs.length}`);
    }
    console.log('\nXong. Mở bản demo để xem; nội dung có thể mất tới 1 phút mới hiện (bộ nhớ tạm của trang web).');
  } finally {
    await from.close();
    await to.close();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
