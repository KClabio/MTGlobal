const path = require('path');
const dotenv = require('dotenv');

// One-off, in two steps (10 Dec 2026), writing Trải nghiệm STEM's new defaults (lib/service-content.js) into a database:
// - 1.14.0: the photos moved to the owner's renamed folders (vex-aim, trai-nghiem-maker, nong-nghiep-thong-minh-iot),
//   the Robotics & AI programme got its first photos, the tabs got new names and the banner became the Robot Lab photo;
// - 1.14.1: vex-aim became robotics-ai-iot-nic-hoa-lac with 13 photos, and the Robotics programme's heading and text
//   became "Trải nghiệm Robotics AI, IoT tại NIC Hòa Lạc" (with IoT).
// Safe to run again, on a database at either step: each value is replaced only while it is still one the website shipped
// with (or, for Robotics & AI's photos, empty), so nothing an admin has changed is lost; --force replaces them all.
//   node scripts/update-trai-nghiem-photos.js [--force] [--env-file .env.demo]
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
const { TRAI_NGHIEM_CONTENT } = require('../lib/service-content');

const OLD = '/assets/dich-vu/trai-nghiem-stem/';
const oldPhotos = (folder, names) => names.map((n) => `${OLD}${folder}/${n}.jpg`);
// Every value the website shipped with before the current defaults, per programme and field
const OLD_MODULES = {
  roboticsai: {
    tabVi: ['Robotics & AI'], tabEn: ['Robotics & AI'],
    titleVi: ['Trải nghiệm STEM – Robotics AI'], titleEn: ['STEM Experience – Robotics & AI'],
    textVi: ['Trẻ lắp ráp, lập trình robot và làm quen với trí tuệ nhân tạo qua các bộ robot giáo dục VEX.\n\nHoạt động\n- Làm quen với robot qua VEX 123 và VEX GO (mầm non, tiểu học)\n- Lắp ráp và lập trình robot VEX IQ để vượt qua thử thách\n- Khám phá AI với robot VEX AIM: robot tự nhận biết màu sắc, đồ vật và di chuyển\n- Thi đấu giao hữu theo đội, rèn tư duy và làm việc nhóm'],
    textEn: ['Children build and program robots and meet artificial intelligence with VEX educational robots.\n\nActivities\n- First steps with robots on VEX 123 and VEX GO (kindergarten, primary)\n- Build and program VEX IQ robots to solve challenges\n- Explore AI with the VEX AIM robot: it recognises colours and objects and moves by itself\n- Friendly team matches that train thinking and teamwork'],
    images: [[], oldPhotos('vex-aim', ['ca-lop-quanh-san-robot', 'dieu-khien-robot-vex-aim', 'gioi-thieu-vex-aim', 'be-cung-co-giao-o-robot-lab'])],
  },
  thucong: {
    tabVi: ['Thủ công – Khoa học – Robotics'], tabEn: ['Crafts – Science – Robotics'],
    images: [oldPhotos('thu-cong-khoa-hoc-robotics', ['phu-huynh-cung-be', 'be-van-hanh-may-mini', 'khoan-go-mini', 'cat-go-mini', 'be-tao-hinh-go', 'co-giao-huong-dan', 'thay-huong-dan', 'to-mau-ten-lua'])],
  },
  nongnghiep: {
    tabVi: ['Nông nghiệp thông minh'], tabEn: ['Smart Farming'],
    images: [oldPhotos('nong-nghiep-thong-minh', ['thu-hoach-rau', 'nha-kinh-rau-sach', 'cham-soc-rau', 'hai-dua-leo', 'dua-luoi-1', 'dua-luoi-2', 'dua-luoi-3', 'vuon-dau-tay', 'nhom-be-trong-nha-kinh', 'cay-giong-trong-chau', 'trong-cay-giong', 'be-va-cay-con', 'nem-dua-leo', 'cay-sen-da', 'tham-vat-nuoi'])],
  },
};
const OLD_PICTURES = {
  heroImage: [`${OLD}nong-nghiep-thong-minh/nhom-be-trong-nha-kinh.jpg`, `${OLD}vex-aim/ca-lop-quanh-san-robot.jpg`],
  cardImage: [`${OLD}thu-cong-khoa-hoc-robotics/phu-huynh-cung-be.jpg`],
};

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const shipped = (value, olds) => (olds || []).some((o) => same(value, o));

async function main() {
  const force = args.includes('--force');
  await connectDB();
  const service = await Service.findOne({ slug: 'trai-nghiem-stem' });
  if (!service) throw new Error('Không tìm thấy dịch vụ "trai-nghiem-stem".');

  const changed = [];
  for (const [key, olds] of Object.entries(OLD_PICTURES)) {
    const value = TRAI_NGHIEM_CONTENT[key];
    if ((force || shipped(service[key], olds)) && service[key] !== value) { service[key] = value; changed.push(key); }
  }
  for (const target of TRAI_NGHIEM_CONTENT.modules) {
    const module = (service.modules || []).find((m) => m.uid === target.uid);
    if (!module) { console.log(`Không có chương trình "${target.uid}", bỏ qua.`); continue; }
    const old = OLD_MODULES[target.uid];
    for (const key of ['tabVi', 'tabEn', 'titleVi', 'titleEn', 'textVi', 'textEn']) {
      if ((force || shipped(module[key], old[key])) && module[key] !== target[key]) { module[key] = target[key]; changed.push(`${target.uid}.${key}`); }
    }
    const images = [...(module.images || [])];
    if ((force || shipped(images, old.images)) && !same(images, target.images)) { module.images = target.images; changed.push(`${target.uid}.images (${target.images.length} ảnh)`); }
  }

  if (changed.length) {
    await service.save();
    console.log(`trai-nghiem-stem: đã cập nhật ${changed.join(', ')}`);
  } else {
    console.log('trai-nghiem-stem: không có gì cần đổi (đã cập nhật, hoặc đã được sửa trong trang quản trị; dùng --force để ghi đè)');
  }
  await mongoose.disconnect();
}

main().catch((err) => { console.error(err); process.exit(1); });
