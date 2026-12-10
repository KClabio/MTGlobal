const path = require('path');
const dotenv = require('dotenv');

// One-off (10 Dec 2026): adds the service "Đào tạo thi đấu Robotics cho học sinh" (/dich-vu/dao-tao-thi-dau-robotics):
// its text, pictures, "Lộ trình theo cấp học" cards, steps, gallery and the 10 questions of its request form
// (lib/service-content.js). Safe to run again:
//   - a missing service is created, after the other services;
//   - an existing one only gets the parts that are still empty, so nothing written in the admin is lost;
//   - --force replaces every part listed in ROBOTICS_TRAINING_CONTENT, and the questions.
//   node scripts/add-dao-tao-thi-dau-robotics.js [--force] [--env-file .env.demo]
// --env-file works on another copy's database (its MONGO_URI), e.g. the demo (docs/demo-deploy.md).
const args = process.argv.slice(2);
const envAt = args.indexOf('--env-file');
const envFile = envAt >= 0 ? args[envAt + 1] : null;
dotenv.config({ quiet: true });
if (envFile) {
  const loaded = dotenv.config({ path: path.resolve(envFile), override: true, quiet: true });
  if (loaded.error || !loaded.parsed.MONGO_URI) {
    console.error(`Không đọc được MONGO_URI trong ${envFile}`);
    process.exit(1);
  }
}
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Service = require('../models/Service');
const { ROBOTICS_TRAINING_CONTENT, STARTER_QUESTIONS } = require('../lib/service-content');
const { toPlainText } = require('../lib/text');

const SLUG = 'dao-tao-thi-dau-robotics';
const TITLES = { titleVi: 'Đào tạo thi đấu Robotics cho học sinh', titleEn: 'Robotics Training & Competition Coaching for Students' };

const isEmpty = (value) => value == null || value === '' || (Array.isArray(value) && value.length === 0);
// The page's text as the seed stores it (plain text, the way the admin editor saves it)
const content = () => ({
  ...TITLES, ...ROBOTICS_TRAINING_CONTENT,
  bodyVi: toPlainText(ROBOTICS_TRAINING_CONTENT.bodyVi), bodyEn: toPlainText(ROBOTICS_TRAINING_CONTENT.bodyEn),
  questions: STARTER_QUESTIONS[SLUG],
});

async function main() {
  const force = args.includes('--force');
  await connectDB();
  const service = await Service.findOne({ slug: SLUG });

  if (!service) {
    const last = await Service.findOne().sort({ order: -1 }).select('order').lean();
    await Service.create({ slug: SLUG, ...content(), order: last ? (last.order || 0) + 1 : 0 });
    console.log(`${SLUG}: đã tạo dịch vụ "${TITLES.titleVi}"`);
  } else {
    const changed = [];
    for (const [key, value] of Object.entries(content())) {
      if (force || (isEmpty(service[key]) && !isEmpty(value))) { service[key] = value; changed.push(key); }
    }
    if (changed.length) {
      await service.save();
      console.log(`${SLUG}: đã cập nhật ${changed.join(', ')}`);
    } else {
      console.log(`${SLUG}: đã có nội dung, bỏ qua (dùng --force để ghi đè)`);
    }
  }
  await mongoose.disconnect();
}

main().catch((err) => { console.error(err); process.exit(1); });
