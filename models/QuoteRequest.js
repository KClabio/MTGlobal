const mongoose = require('mongoose');

// In the order of the contact form's "Bạn quan tâm đến" list (and the dashboard), grouped as in INTEREST_GROUPS
const INTEREST_GROUPS = [
  { key: 'solutions', codes: ['giai-phap-stem-lab', 'thiet-bi-stem', 'workshop-stem', 'dao-tao-stem', 'tap-huan-stem'] },
  { key: 'products', codes: ['san-pham-robot'] },
  { key: 'services', codes: ['tu-van-du-hoc', 'trai-nghiem-stem', 'dao-tao-thi-dau-robotics'] },
];
const INTERESTED_IN = [...INTEREST_GROUPS.flatMap((g) => g.codes), 'khac'];

const quoteRequestSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, default: '', trim: true },
  email: { type: String, default: '', trim: true },
  schoolOrCompany: { type: String, default: '', trim: true },
  message: { type: String, required: true, trim: true },
  interestedIn: { type: String, enum: INTERESTED_IN, default: 'khac' },
  status: { type: String, enum: ['moi', 'da_lien_he', 'hoan_tat'], default: 'moi' }, // see STATUSES below
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  editedAt: { type: Date, default: null }, // last change by the sender ("Yêu cầu của tôi" → Sửa); staff see "Đã sửa lúc …"
  privacyAcceptedAt: { type: Date, default: null }, // when the sender ticked "Tôi đồng ý với Chính sách bảo mật" (sent or changed)
  // The website's language when it was sent: the confirmation email staff send later is in that language
  lang: { type: String, enum: ['vi', 'en'], default: 'vi' },
  // Staff pressed "Gửi email xác nhận" (Admin → Yêu cầu → Xác nhận, also linked from the staff email): when and who
  // (the name is kept in case that account is deleted later)
  confirmedAt: { type: Date, default: null },
  confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  confirmedByName: { type: String, default: '' },
  // Where it came from, for the admin overview's "Trang mang lại yêu cầu" (lib/dashboard.js): the page whose form sent it,
  // and the site page the visitor opened just before (main.js fills it from document.referrer; '' when from elsewhere)
  sourcePage: { type: String, default: '' },
  cameFrom: { type: String, default: '' },
  // Answers to a service's own questions, copied at submit time so they still read correctly after the questions change
  details: [{
    _id: false,
    kind: { type: String, default: '' }, // 'product': which robot a robot-page request is about (shown with the category)
    labelVi: { type: String, default: '' },
    labelEn: { type: String, default: '' },
    valueVi: { type: String, default: '' },
    valueEn: { type: String, default: '' },
  }],
}, { timestamps: true });

// Lists read newest first, so only the shown requests are read (built by mongoose at startup)
quoteRequestSchema.index({ createdAt: -1 }); // Admin → Yêu cầu, dashboard
quoteRequestSchema.index({ status: 1, createdAt: -1 }); // the status tabs of Admin → Yêu cầu
quoteRequestSchema.index({ user: 1, createdAt: -1 }); // "Yêu cầu của tôi", data download, account delete

// Labels for these codes live in locales/*.json under admin.interest.* and admin.status.*
const STATUSES = ['moi', 'da_lien_he', 'hoan_tat'];

module.exports = mongoose.model('QuoteRequest', quoteRequestSchema);
module.exports.INTERESTED_IN = INTERESTED_IN;
module.exports.INTEREST_GROUPS = INTEREST_GROUPS;
// The "Sản phẩm: …" line of a robot request (requests saved before `kind` existed are recognised by their label)
module.exports.isProductLine = (d) => d.kind === 'product' || (!d.kind && d.labelVi === 'Sản phẩm');
module.exports.STATUSES = STATUSES;
