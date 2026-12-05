require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Service = require('../models/Service');
const { TRAI_NGHIEM_CONTENT, STARTER_QUESTIONS, OLD_DISTRIBUTION_QUESTION_KEYS } = require('../lib/service-content');

// One-off: the "Phân phối sản phẩm công nghệ" service becomes "Trải nghiệm STEM, Robotics & AI" (new address
// /dich-vu/trai-nghiem-stem; the old one redirects there). Safe to run again:
//   - the titles, summary and description are replaced only while they are still the old distribution text (or empty),
//     and each other part only while it is empty, so nothing an admin has written is lost; --force replaces them all;
//   - the request-form questions are replaced only while they are still the old distribution questions.
// Requests already filed under the old service would no longer be valid, so the script stops while there are any:
// --delete-old-requests deletes them first (the owner's choice for the dev database, 5 Dec 2026).
//   node scripts/rename-trai-nghiem.js [--force] [--delete-old-requests]
const OLD_SLUG = 'phan-phoi-san-pham';
const NEW_SLUG = 'trai-nghiem-stem';
const TITLES = { titleVi: 'Trải nghiệm STEM, Robotics & AI', titleEn: 'STEM, Robotics & AI Experiences' };
const OLD_TEXT = /phân phối|distribut/i;

const isEmpty = (value) => value == null || value === '' || (Array.isArray(value) && value.length === 0);

async function main() {
  const force = process.argv.includes('--force');
  const deleteOld = process.argv.includes('--delete-old-requests');
  await connectDB();
  // Read straight from the collection: the old name is no longer in the model's list of request topics
  const requests = mongoose.connection.db.collection('quoterequests');
  const oldRequests = await requests.countDocuments({ interestedIn: OLD_SLUG });
  if (oldRequests && !deleteOld) {
    console.log(`Có ${oldRequests} yêu cầu thuộc "${OLD_SLUG}". Chạy lại với --delete-old-requests để xoá chúng, rồi đổi tên dịch vụ.`);
    await mongoose.disconnect();
    process.exitCode = 1;
    return;
  }
  if (oldRequests) {
    const { deletedCount } = await requests.deleteMany({ interestedIn: OLD_SLUG });
    console.log(`Đã xoá ${deletedCount} yêu cầu cũ thuộc "${OLD_SLUG}".`);
  }

  const service = (await Service.findOne({ slug: NEW_SLUG })) || (await Service.findOne({ slug: OLD_SLUG }));
  if (!service) throw new Error(`Không tìm thấy dịch vụ "${OLD_SLUG}" hay "${NEW_SLUG}".`);

  const changed = [];
  if (service.slug !== NEW_SLUG) { service.slug = NEW_SLUG; changed.push('slug'); }
  for (const [key, value] of Object.entries({ ...TITLES, ...TRAI_NGHIEM_CONTENT })) {
    const current = service[key];
    const oldText = /^(title|summary|body)(Vi|En)$/.test(key) && (isEmpty(current) || OLD_TEXT.test(current));
    if (force || isEmpty(current) || oldText) {
      if (JSON.stringify(current) !== JSON.stringify(value)) { service[key] = value; changed.push(key); }
    }
  }
  const keys = (service.questions || []).map((q) => q.key).join(',');
  if (keys === OLD_DISTRIBUTION_QUESTION_KEYS.join(',') || (force && keys !== STARTER_QUESTIONS[NEW_SLUG].map((q) => q.key).join(','))) {
    service.questions = STARTER_QUESTIONS[NEW_SLUG];
    changed.push('questions');
  }

  if (changed.length) {
    await service.save();
    console.log(`${NEW_SLUG}: đã cập nhật ${changed.join(', ')}`);
  } else {
    console.log(`${NEW_SLUG}: đã có nội dung, bỏ qua (dùng --force để ghi đè)`);
  }
  await mongoose.disconnect();
}

main().catch((err) => { console.error(err); process.exit(1); });
