const path = require('path');
const dotenv = require('dotenv');

// Server-side role management (also the recovery path if the website's owner account is lost):
//   node scripts/make-admin.js email@cua-ban.com            -> admin
//   node scripts/make-admin.js email@cua-ban.com --owner    -> owner (chủ sở hữu)
//   node scripts/make-admin.js email@cua-ban.com --customer -> back to a normal customer
// Add --env-file .env.demo to work on another copy's database (its MONGO_URI), e.g. the demo (docs/demo-deploy.md).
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
const User = require('../models/User');
const { ROLE_LABELS } = require('../lib/roles');

async function main() {
  const email = args.find((a, i) => !a.startsWith('--') && (envAt < 0 || i !== envAt + 1));
  if (!email) {
    console.error('Cách dùng: node scripts/make-admin.js email@cua-ban.com [--owner | --customer]');
    process.exit(1);
  }
  const role = args.includes('--owner') ? 'owner' : args.includes('--customer') ? 'customer' : 'admin';

  await connectDB();
  const user = await User.findOneAndUpdate(
    { email: email.toLowerCase().trim() },
    role === 'customer' ? { role, $unset: { twoFactor: 1 } } : { role }, // a customer has no two-step login
    { returnDocument: 'after' }
  );

  if (!user) {
    console.error(`Không tìm thấy người dùng với email: ${email}`);
  } else {
    console.log(`Đã đặt vai trò "${ROLE_LABELS[role]}" cho: ${user.name} <${user.email}>`);
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
