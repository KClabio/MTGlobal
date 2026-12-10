// Service pages: the admin editor's repeatable sections, and the extra questions on each service's request form.
const crypto = require('crypto');
const { toPlainText } = require('./text');
const { makeTranslator } = require('./i18n');
const { QUESTION_TYPES, CARD_ICONS } = require('../models/Service');

const LIMITS = { steps: 10, packages: 6, faqs: 20, testimonials: 10, questions: 10, options: 20, answer: 200, cards: 8, cardItems: 10, heading: 120, modules: 6, modulePhotos: 30 };
const KEY_PATTERN = /^[a-z0-9_-]{1,32}$/;
const MODULE_UID = /^[a-z0-9]{1,16}$/; // the same characters the upload box name module__<uid> allows
const newUid = () => crypto.randomBytes(5).toString('hex');

const choice = (labelVi, labelEn, options, required = false, key) => ({
  key, labelVi, labelEn, type: 'choice', required,
  options: options.map(([vi, en]) => ({ vi, en })),
});

// Starter questions, added once to services that have none (scripts/service-questions.js and the seed)
const STARTER_QUESTIONS = {
  'tu-van-du-hoc': [
    choice('Quốc gia muốn đến', 'Destination country', [
      ['Úc', 'Australia'], ['Mỹ', 'United States'], ['Canada', 'Canada'], ['Anh', 'United Kingdom'],
      ['Nhật Bản', 'Japan'], ['Hàn Quốc', 'South Korea'], ['Singapore', 'Singapore'], ['Khác', 'Other'],
    ], true, 'country'),
    choice('Bậc học dự định', 'Intended level of study', [
      ['THPT', 'High school'], ['Cao đẳng', 'College'], ['Đại học', 'Undergraduate'], ['Thạc sĩ', "Master's"], ['Khác', 'Other'],
    ], false, 'level'),
    { key: 'start-year', labelVi: 'Năm dự kiến nhập học', labelEn: 'Intended start year', type: 'number', required: false, options: [] },
    choice('Ngân sách dự kiến mỗi năm', 'Budget per year', [
      ['Dưới 300 triệu', 'Under 300 million VND'], ['300–600 triệu', '300–600 million VND'],
      ['600 triệu – 1 tỷ', '600 million – 1 billion VND'], ['Trên 1 tỷ', 'Over 1 billion VND'], ['Chưa xác định', 'Not decided yet'],
    ], false, 'budget'),
  ],
  'trai-nghiem-stem': [
    choice('Chương trình quan tâm', 'Programme of interest', [
      ['Robotics & AI', 'Robotics & AI'], ['Thủ công – Khoa học – Robotics', 'Crafts – Science – Robotics'],
      ['Nông nghiệp thông minh', 'Smart farming'], ['Chưa chọn', 'Not sure yet'],
    ], true, 'program'),
    choice('Độ tuổi / cấp học', 'Age / school level', [
      ['Mầm non', 'Kindergarten'], ['Tiểu học', 'Primary school'], ['THCS', 'Lower secondary school'],
      ['THPT', 'Upper secondary school'], ['Gia đình', 'Family'],
    ], false, 'level'),
    { key: 'participants', labelVi: 'Số người tham gia', labelEn: 'Number of participants', type: 'number', required: false, options: [] },
    { key: 'province', labelVi: 'Tỉnh / Thành phố', labelEn: 'Province / City', type: 'text', required: false, options: [] },
  ],
  // About the student (the usual fields above them are the sender: a parent, the student or the school). No
  // competition is named: the owner has no confirmed list (10 Dec 2026), so it is typed in.
  'dao-tao-thi-dau-robotics': [
    choice('Người đăng ký', 'You are', [
      ['Phụ huynh', 'Parent'], ['Học sinh', 'Student'], ['Giáo viên – Nhà trường', 'Teacher – School'],
    ], true, 'sender'),
    { key: 'student-name', labelVi: 'Họ và tên học sinh (hoặc tên đội)', labelEn: "Student's full name (or team name)", type: 'text', required: true, options: [] },
    { key: 'student-age', labelVi: 'Tuổi của học sinh', labelEn: "Student's age", type: 'number', required: false, options: [] },
    choice('Lớp đang học', 'Current class', [
      ['Mầm non', 'Kindergarten'], ...Array.from({ length: 12 }, (_, i) => [`Lớp ${i + 1}`, `Grade ${i + 1}`]),
    ], true, 'grade'),
    { key: 'student-school', labelVi: 'Trường đang học', labelEn: "Student's school", type: 'text', required: false, options: [] },
    choice('Nhu cầu', 'What you need', [
      ['Học Robotics từ đầu', 'Start Robotics from scratch'], ['Học nâng cao', 'Advanced classes'],
      ['Luyện thi đấu, vào đội tuyển', 'Competition training, join the team'],
      ['Mở lớp hoặc đội tuyển Robotics cho trường', 'A Robotics class or team for the school'],
    ], true, 'need'),
    choice('Kinh nghiệm Robotics', 'Robotics experience', [
      ['Chưa học', 'None yet'], ['Dưới 6 tháng', 'Under 6 months'], ['6 tháng – 1 năm', '6 months – 1 year'],
      ['Trên 1 năm', 'Over 1 year'], ['Đã từng thi đấu', 'Has competed before'],
    ], false, 'experience'),
    { key: 'competition', labelVi: 'Cuộc thi muốn tham gia (nếu có)', labelEn: 'Competition you are aiming for (if any)', type: 'text', required: false, options: [] },
    { key: 'students', labelVi: 'Số học sinh đăng ký', labelEn: 'Number of students', type: 'number', required: false, options: [] },
    choice('Thời gian học mong muốn', 'Preferred time', [
      ['Trong giờ học chính khóa', 'During school hours'], ['Sau giờ học', 'After school'], ['Cuối tuần', 'Weekends'],
      ['Dịp hè', 'Summer'], ['Linh hoạt', 'Flexible'],
    ], false, 'schedule'),
  ],
};

// The questions the old "Phân phối sản phẩm công nghệ" service started with: scripts/rename-trai-nghiem.js replaces
// them only while a service still has exactly these
const OLD_DISTRIBUTION_QUESTION_KEYS = ['customer-type', 'products', 'quantity', 'province'];

// Trải nghiệm STEM, Robotics & AI (formerly "Phân phối sản phẩm công nghệ"): three programmes, with the photos in
// public/assets/dich-vu/trai-nghiem-stem/<programme>/ (originals in source-assets/trai-nghiem-stem). Written into the
// database by scripts/rename-trai-nghiem.js, and by the seed.
const TN_ASSETS = '/assets/dich-vu/trai-nghiem-stem/';
const tnPhotos = (folder, names) => names.map((n) => `${TN_ASSETS}${folder}/${n}.jpg`);
const TRAI_NGHIEM_CONTENT = {
  summaryVi: 'Chương trình trải nghiệm STEM cho trẻ mầm non, học sinh và gia đình: Robotics & AI, thủ công – khoa học – robotics và nông nghiệp thông minh.',
  summaryEn: 'Hands-on STEM experiences for young children, students and families: Robotics & AI, crafts – science – robotics, and smart farming.',
  bodyVi: [
    'Học qua trải nghiệm – Lớn lên cùng STEM.',
    'MTG tổ chức các chương trình trải nghiệm STEM để trẻ tự tay làm, quan sát và khám phá: lắp ráp và lập trình robot, chế tác đồ thủ công bằng máy công cụ mini, gieo trồng và thu hoạch trong nhà kính công nghệ cao. Nội dung được chọn theo độ tuổi, từ mầm non đến THPT, và có thể tổ chức cho một lớp, cả trường hoặc cho gia đình.',
    'Vì sao chọn chương trình của MTG?\n- Trẻ tự tay thực hành, không chỉ ngồi xem\n- Nội dung theo độ tuổi, từ mầm non đến THPT\n- Gắn khoa học, công nghệ, kỹ thuật và toán với đời sống hằng ngày\n- Người hướng dẫn đồng hành suốt buổi\n- Phụ huynh có thể cùng tham gia với con',
  ].join('\n\n'),
  bodyEn: [
    'Learn by doing – grow up with STEM.',
    'MTG runs hands-on STEM experiences where children build, observe and explore for themselves: building and programming robots, making crafts with mini machine tools, and planting and harvesting in a high-tech greenhouse. Each programme is matched to the age group, from kindergarten to upper secondary school, and can be run for one class, a whole school or a family.',
    "Why choose MTG's programmes?\n- Children do it themselves, not just watch\n- Content matched to each age, from kindergarten to upper secondary\n- Science, technology, engineering and maths linked to everyday life\n- Instructors alongside the children for the whole session\n- Parents can take part with their children",
  ].join('\n\n'),
  heroImage: TN_ASSETS + 'robotics-ai-iot-nic-hoa-lac/ca-lop-quanh-san-robot.jpg',
  heroImageEn: null,
  cardImage: TN_ASSETS + 'trai-nghiem-maker/phu-huynh-cung-be.jpg',
  modulesTitleVi: 'Các chương trình trải nghiệm',
  modulesTitleEn: 'Our programmes',
  modules: [
    {
      uid: 'roboticsai', tabVi: 'Robotics & AI (VEX AIM)', tabEn: 'Robotics & AI (VEX AIM)',
      titleVi: 'Trải nghiệm Robotics AI, IoT tại NIC Hòa Lạc', titleEn: 'Robotics, AI & IoT Experience at NIC Hoa Lac',
      textVi: 'Tại NIC Hòa Lạc, trẻ lắp ráp, lập trình robot, làm quen với trí tuệ nhân tạo qua các bộ robot giáo dục VEX và tự tay lắp mạch IoT.\n\nHoạt động\n- Làm quen với robot qua VEX 123 và VEX GO (mầm non, tiểu học)\n- Lắp ráp và lập trình robot VEX IQ để vượt qua thử thách\n- Khám phá AI với robot VEX AIM: robot tự nhận biết màu sắc, đồ vật và di chuyển\n- Lắp mạch IoT với cảm biến và đèn LED, điều khiển thiết bị bằng chương trình của mình\n- Thi đấu giao hữu theo đội, rèn tư duy và làm việc nhóm',
      textEn: 'At NIC Hoa Lac, children build and program robots, meet artificial intelligence with VEX educational robots and put together IoT circuits themselves.\n\nActivities\n- First steps with robots on VEX 123 and VEX GO (kindergarten, primary)\n- Build and program VEX IQ robots to solve challenges\n- Explore AI with the VEX AIM robot: it recognises colours and objects and moves by itself\n- Build IoT circuits with sensors and LEDs, and control them with their own program\n- Friendly team matches that train thinking and teamwork',
      images: tnPhotos('robotics-ai-iot-nic-hoa-lac', ['ca-lop-quanh-san-robot', 'dieu-khien-robot-vex-aim', 'gioi-thieu-vex-aim', 'ca-nhom-tai-nic-hoa-lac', 'nhom-be-lap-mach-iot', 'be-lap-mach-theo-sach-huong-dan',
        'nguoi-huong-dan-ho-tro', 'lap-mo-hinh-go-iot', 'anh-huong-dan-lap-mach', 'lap-cam-bien-theo-nhom', 'thao-luan-cung-nguoi-huong-dan', 'cung-ket-noi-mach-iot', 'cac-be-nho-lap-mach']),
    },
    {
      uid: 'thucong', tabVi: 'Trải nghiệm Maker', tabEn: 'Maker Experience',
      titleVi: 'Trải nghiệm STEM thủ công mỹ nghệ – khoa học – robotics', titleEn: 'STEM Experience – Crafts, Science & Robotics',
      textVi: 'MTG mang bộ máy công cụ mini UNIMAT đến tận trường: trẻ mầm non và tiểu học tự tay cưa, khoan và tạo hình gỗ để làm ra sản phẩm thủ công của riêng mình, và hiểu máy móc vận hành ra sao.\n\nHoạt động\n- Làm quen với máy công cụ mini UNIMAT: máy cưa lọng và máy khoan cỡ nhỏ, có người hướng dẫn từng bước (mầm non, tiểu học)\n- Tự chọn hình mẫu, rồi cưa, khoan và chà nhẵn để hoàn thiện sản phẩm gỗ\n- Tìm hiểu khoa học phía sau: lực, chuyển động quay, bánh răng và động cơ điện\n- Tô màu, trang trí sản phẩm và mang về nhà làm kỷ niệm\n- Tổ chức ngay tại trường, theo lớp; phụ huynh có thể cùng làm với con',
      textEn: 'MTG brings UNIMAT mini machine tools to your school: kindergarten and primary children saw, drill and shape wood to make a craft of their own, and see how machines work.\n\nActivities\n- Get to know UNIMAT mini machine tools: a small scroll saw and a small drill, with an instructor guiding each step (kindergarten, primary)\n- Pick a design, then saw, drill and sand it into a finished wooden piece\n- The science behind it: force, rotation, gears and electric motors\n- Paint and decorate the piece and take it home as a keepsake\n- Run at the school, class by class; parents can join in with their children',
      images: tnPhotos('trai-nghiem-maker', ['phu-huynh-cung-be', 'be-van-hanh-may-mini', 'khoan-go-mini', 'cat-go-mini', 'be-tao-hinh-go', 'co-giao-huong-dan', 'thay-huong-dan']),
    },
    {
      uid: 'nongnghiep', tabVi: 'Nông nghiệp thông minh IoT', tabEn: 'Smart Farming IoT',
      titleVi: 'Trải nghiệm STEM nông nghiệp thông minh', titleEn: 'STEM Experience – Smart Farming',
      textVi: 'Trong nhà kính công nghệ cao, trẻ mầm non và tiểu học xem công nghệ IoT chăm sóc cây ra sao: cảm biến đo nhiệt độ và độ ẩm, hệ thống tự tưới, theo dõi trên điện thoại; rồi tự tay gieo trồng và thu hoạch.\n\nHoạt động\n- Xem cảm biến đo nhiệt độ, độ ẩm không khí và độ ẩm đất, và đọc số liệu cùng người hướng dẫn (mầm non, tiểu học)\n- Tìm hiểu hệ thống tưới nhỏ giọt và bón phân tự động, theo dõi và điều khiển nhà kính trên điện thoại\n- Gieo trồng, chăm sóc cây giống và mang chậu cây về nhà\n- Thu hoạch rau, dưa chuột, dưa lưới, dâu tây theo mùa\n- Quan sát và chăm sóc vật nuôi nhỏ',
      textEn: 'In a high-tech greenhouse, kindergarten and primary children see how IoT technology looks after plants: sensors for temperature and humidity, automatic watering, monitoring on a phone; then they plant and harvest for themselves.\n\nActivities\n- See the sensors for temperature, air humidity and soil moisture, and read the figures with an instructor (kindergarten, primary)\n- Learn how drip irrigation and automatic fertilising work, and watch and control the greenhouse from a phone\n- Plant and care for seedlings, and take a potted plant home\n- Harvest vegetables, cucumbers, melons and strawberries in season\n- Watch and care for small animals',
      images: tnPhotos('nong-nghiep-thong-minh-iot', ['thu-hoach-rau', 'nha-kinh-rau-sach', 'cham-soc-rau', 'hai-dua-leo', 'vuon-dau-tay', 'cay-giong-trong-chau', 'trong-cay-giong', 'be-va-cay-con', 'nem-dua-leo', 'cay-sen-da', 'to-mau-ten-lua']),
    },
  ],
};

// Tư vấn du học: the STEM study-abroad program with KC Education (from the owner's text and the two posters in
// public/assets/dich-vu/du-hoc). Written into the database once by scripts/fill-du-hoc.js, and by the seed.
const DU_HOC_ASSETS = '/assets/dich-vu/du-hoc/';
const DU_HOC_CONTENT = {
  summaryVi: 'Xây dựng hồ sơ du học STEM từ sớm: học tập vững vàng, dự án Robotics thực tế và thành tích thi đấu, cùng KC Education và MTG.',
  summaryEn: 'Build a STEM study-abroad profile early: strong academics, real robotics projects and competition results, with KC Education and MTG.',
  bodyVi: [
    'Ươm mầm tài năng – Vươn ra thế giới.',
    'MTG cùng KC Education xây dựng chương trình giúp học sinh hình thành hồ sơ du học STEM từ sớm, kết hợp học tập xuất sắc, dự án thực tế và hoạt động ý nghĩa. Chương trình dựa trên kinh nghiệm đào tạo và thi đấu VEX Robotics của KC Education và các giải pháp giáo dục STEM của MTG.',
    'Vì sao nên chọn chương trình này?\n- Lộ trình bài bản từ sớm\n- Kết hợp học tập, nghiên cứu và hoạt động thực tiễn\n- Dự án và cuộc thi thật, như VEX Robotics\n- Hỗ trợ tư vấn chuyên sâu\n- Đồng hành cùng KC Education và MTG',
    'Ví dụ một định hướng hồ sơ: Robotics Engineering, thiết kế và chế tạo robot, tham gia VEX Robotics và các cuộc thi quốc tế.',
    'Hành trang vững vàng – Tự tin du học STEM.',
  ].join('\n\n'),
  bodyEn: [
    'Dream Global – Start with STEM.',
    "MTG and KC Education run a program that helps students build a STEM study-abroad profile early, combining strong academics, real projects and meaningful activities. It draws on KC Education's experience in VEX Robotics training and competitions and on MTG's STEM education solutions.",
    'Why choose our program?\n- A structured path that starts early\n- Learning, research and hands-on activities together\n- Real projects and competitions, such as VEX Robotics\n- Expert guidance and mentoring\n- With KC Education and MTG, from Vietnam to the world',
    'An example profile direction: Robotics Engineering, designing and building robots and taking part in VEX Robotics and international competitions.',
    'Your STEM future. Our commitment.',
  ].join('\n\n'),
  heroImage: DU_HOC_ASSETS + 'poster-vi.jpg',
  heroImageEn: DU_HOC_ASSETS + 'poster-en.jpg',
  cardImage: DU_HOC_ASSETS + 'hoc-sinh-vex.jpg',
  cardsTitleVi: 'Hồ sơ du học STEM gồm những gì?',
  cardsTitleEn: 'What goes into a STEM study-abroad profile?',
  cards: [
    { icon: 'graduation-cap', titleVi: 'Hồ sơ học thuật', titleEn: 'Academic profile',
      itemsVi: ['Bảng điểm THCS/THPT', 'Nền tảng Toán, Vật lý, Hóa học', 'Chứng chỉ tiếng Anh (IELTS/TOEFL), SAT/ACT', 'Các chứng chỉ học thuật, như CREST Award'],
      itemsEn: ['Secondary and high school transcripts', 'Strong Math, Physics and Chemistry', 'English certificates (IELTS/TOEFL), SAT/ACT', 'Academic certificates, such as the CREST Award'] },
    { icon: 'cpu', titleVi: 'Năng lực STEM', titleEn: 'STEM competence',
      itemsVi: ['Dự án Robotics, AI, IoT', 'Nghiên cứu khoa học', 'Thiết kế kỹ thuật, sản phẩm sáng tạo', 'Portfolio dự án'],
      itemsEn: ['Robotics, AI and IoT projects', 'Scientific research', 'Engineering design and creative products', 'Project portfolio'] },
    { icon: 'trophy', titleVi: 'Thành tích nổi bật', titleEn: 'Achievements',
      itemsVi: ['Thành tích VEX Robotics Competition', 'Các cuộc thi khoa học kỹ thuật', 'Các cuộc thi quốc tế', 'Các chứng nhận nghiên cứu, sáng tạo'],
      itemsEn: ['VEX Robotics Competition results', 'Science and technology competitions', 'International competitions', 'Research and innovation certificates'] },
    { icon: 'users', titleVi: 'Hoạt động ngoại khóa', titleEn: 'Activities & leadership',
      itemsVi: ['Câu lạc bộ STEM/Robotics', 'Hoạt động cộng đồng', 'Vai trò lãnh đạo, tổ chức và hướng dẫn hoạt động STEM', 'Các dự án STEM phục vụ cộng đồng'],
      itemsEn: ['STEM/Robotics clubs', 'Community activities', 'Leading, organising and mentoring STEM activities', 'STEM projects that serve the community'] },
    { icon: 'file-text', titleVi: 'Hồ sơ ứng tuyển', titleEn: 'Application package',
      itemsVi: ['Personal Statement', 'Statement of Purpose (SOP), tùy chương trình', 'Thư giới thiệu (LOR)', 'CV học thuật', 'Portfolio dự án STEM'],
      itemsEn: ['Personal Statement', 'Statement of Purpose (SOP), depending on the program', 'Recommendation letters (LOR)', 'Academic CV', 'STEM project portfolio'] },
  ],
  stepsTitleVi: 'Lộ trình xây dựng hồ sơ du học STEM',
  stepsTitleEn: 'Your STEM journey',
  steps: [
    { titleVi: 'Đánh giá năng lực', titleEn: 'Assess your strengths', textVi: 'Xác định điểm mạnh và mục tiêu du học.', textEn: 'Find your strengths and your study-abroad goals.' },
    { titleVi: 'Phát triển dự án STEM', titleEn: 'Develop STEM projects', textVi: 'Tham gia Robotics, nghiên cứu, sáng tạo.', textEn: 'Robotics, research and creative work.' },
    { titleVi: 'Tích lũy thành tích', titleEn: 'Join competitions & activities', textVi: 'Thi đấu, đạt giải, hoạt động xã hội.', textEn: 'Compete, win awards and serve the community.' },
    { titleVi: 'Hoàn thiện hồ sơ', titleEn: 'Complete your application', textVi: 'Chuẩn bị hồ sơ ấn tượng (bao gồm CREST Award).', textEn: 'Prepare a strong application (including the CREST Award).' },
    { titleVi: 'Du học thành công', titleEn: 'Study abroad', textVi: 'Bước ra thế giới.', textEn: 'Step out into the world.' },
  ],
};

// Đào tạo thi đấu Robotics cho học sinh (10 Dec 2026): Robotics classes at the school from kindergarten, and coaching for
// the school's competition team. The owner's facts: kits named only for mầm non (VEX 123) and tiểu học (VEX GO, VEX IQ);
// classes at the school; no competition named (no confirmed list). Photos in public/assets/dich-vu/dao-tao-thi-dau-robotics
// (originals in source-assets/thi-dau-robotics). Written into a database by scripts/add-dao-tao-thi-dau-robotics.js and the seed.
const ROBOTICS_ASSETS = '/assets/dich-vu/dao-tao-thi-dau-robotics/';
const ROBOTICS_TRAINING_CONTENT = {
  summaryVi: 'Đào tạo Robotics ngay tại trường cho học sinh các cấp, từ mầm non, và huấn luyện đội tuyển thi đấu Robotics.',
  summaryEn: 'Robotics classes at your school for students of every level, from kindergarten, and coaching for robotics competition teams.',
  bodyVi: [
    'Học Robotics từ sớm – Tự tin bước vào sân thi đấu.',
    'MTG tổ chức lớp Robotics ngay tại trường cho học sinh các cấp, bắt đầu từ mầm non. Trẻ mầm non làm quen với robot qua VEX 123; học sinh tiểu học lắp ráp và lập trình robot với VEX GO và VEX IQ. Các em học lên dần theo cấp, và những bạn có đam mê được huấn luyện trong đội tuyển của trường để tham gia các cuộc thi Robotics.',
    'Vì sao chọn MTG?\n- Học ngay tại trường, theo lớp hoặc câu lạc bộ\n- Lộ trình theo cấp học, bắt đầu từ mầm non\n- Bộ robot giáo dục VEX: VEX 123, VEX GO, VEX IQ\n- Huấn luyện đội tuyển: thiết kế, lập trình, chiến thuật và làm việc nhóm\n- Người hướng dẫn đồng hành cùng học sinh trong từng buổi học',
  ].join('\n\n'),
  bodyEn: [
    'Start Robotics early – step into competitions with confidence.',
    "MTG runs Robotics classes at your school for students of every level, starting in kindergarten. Young children meet robots with VEX 123; primary students build and program robots with VEX GO and VEX IQ. Students move up level by level, and those who love it train in the school's competition team to take part in Robotics competitions.",
    'Why choose MTG?\n- Classes at your school, as a class or a club\n- A path matched to each school level, starting in kindergarten\n- VEX educational robots: VEX 123, VEX GO, VEX IQ\n- Team coaching: design, programming, strategy and teamwork\n- Instructors with the students in every session',
  ].join('\n\n'),
  heroImage: ROBOTICS_ASSETS + 'hoc-sinh-lap-trinh-robot.jpg',
  heroImageEn: null,
  cardImage: ROBOTICS_ASSETS + 'robot-vex-iq.jpg',
  cardsTitleVi: 'Lộ trình theo cấp học',
  cardsTitleEn: 'Learning path by school level',
  cards: [
    { icon: 'bot', titleVi: 'Mầm non', titleEn: 'Kindergarten',
      itemsVi: ['Làm quen với robot qua VEX 123', 'Lập trình bằng nút bấm và thẻ lệnh, chưa cần máy tính', 'Học đếm, phương hướng và kể chuyện cùng robot'],
      itemsEn: ['First steps with robots on VEX 123', 'Programming with buttons and coder cards, no computer needed', 'Counting, directions and storytelling with a robot'] },
    { icon: 'cpu', titleVi: 'Tiểu học', titleEn: 'Primary school',
      itemsVi: ['Lắp ráp và lập trình robot với VEX GO và VEX IQ', 'Lập trình kéo-thả trên máy tính bảng hoặc máy tính', 'Giải thử thách theo nhóm'],
      itemsEn: ['Build and program robots with VEX GO and VEX IQ', 'Block-based coding on a tablet or computer', 'Team challenges'] },
    { icon: 'graduation-cap', titleVi: 'THCS – THPT', titleEn: 'Secondary school',
      itemsVi: ['Robotics nâng cao: thiết kế cơ khí, cảm biến và lập trình', 'Dự án theo nhóm', 'Chuẩn bị vào đội tuyển'],
      itemsEn: ['Advanced Robotics: mechanical design, sensors and programming', 'Team projects', 'Getting ready for the competition team'] },
    { icon: 'trophy', titleVi: 'Đội tuyển thi đấu', titleEn: 'Competition team',
      itemsVi: ['Tuyển chọn và xây dựng đội tuyển của trường', 'Luyện lái robot, lập trình tự động và chiến thuật', 'Thi đấu giao hữu, rèn làm việc nhóm', 'Đồng hành cùng đội tại các cuộc thi'],
      itemsEn: ["Selecting and building the school's team", 'Driving practice, autonomous programming and strategy', 'Friendly matches that build teamwork', 'With the team at every competition'] },
  ],
  stepsTitleVi: 'Đăng ký và học như thế nào?',
  stepsTitleEn: 'How it works',
  steps: [
    { titleVi: 'Gửi yêu cầu', titleEn: 'Send a request', textVi: 'Phụ huynh hoặc nhà trường điền biểu mẫu trên trang.', textEn: 'A parent or the school fills in the form on this page.' },
    { titleVi: 'Tư vấn và xếp lớp', titleEn: 'Advice and placement', textVi: 'MTG liên hệ, tìm hiểu độ tuổi, kinh nghiệm và chọn lớp phù hợp.', textEn: "MTG gets in touch, learns the student's age and experience, and picks the right class." },
    { titleVi: 'Học tại trường', titleEn: 'Learn at school', textVi: 'Học theo lộ trình của cấp học: lắp ráp và lập trình robot.', textEn: 'Follow the path for the school level: build and program robots.' },
    { titleVi: 'Luyện thi đấu', titleEn: 'Train to compete', textVi: 'Học sinh vào đội tuyển luyện tập theo thử thách của cuộc thi.', textEn: "Team members practise on the competition's challenges." },
    { titleVi: 'Thi đấu', titleEn: 'Compete', textVi: 'Đội tham gia cuộc thi và cùng người hướng dẫn rút kinh nghiệm.', textEn: 'The team takes part and reviews the result with its instructor.' },
  ],
  gallery: ['hoc-sinh-lap-trinh-robot', 'robot-vex-iq', 'bo-vex-go', 'lop-robotics-tai-truong'].map((n) => `${ROBOTICS_ASSETS}${n}.jpg`),
};

const newKey = () => 'q' + crypto.randomBytes(4).toString('hex');
const str = (value) => (typeof value === 'string' ? value : '');
const list = (body, name) => [].concat(body[name] === undefined ? [] : body[name]).map(str);
const lines = (text) => str(text).replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);

// Reads the parallel arrays a group of repeatable rows posts (field1[], field2[] ...), one object per row, in page order
function rows(body, fields) {
  const columns = Object.fromEntries(Object.entries(fields).map(([prop, name]) => [prop, list(body, name)]));
  const count = Math.max(0, ...Object.values(columns).map((c) => c.length));
  return Array.from({ length: count }, (_, i) => Object.fromEntries(Object.keys(fields).map((prop) => [prop, columns[prop][i] || ''])));
}

// The editor's sections -> clean data + a list of problems (translated with t, tagged with the editor tab they belong to)
function parseServiceSections(body, t, opts = {}) {
  const errors = []; // { tab, text }: the editor opens the tab holding the first problem
  const fail = (tab, key, vars) => errors.push({ tab, text: t(key, vars) });

  const steps = rows(body, { titleVi: 'stepTitleVi', titleEn: 'stepTitleEn', textVi: 'stepTextVi', textEn: 'stepTextEn' })
    .map((r) => ({ titleVi: r.titleVi.trim(), titleEn: r.titleEn.trim(), textVi: toPlainText(r.textVi), textEn: toPlainText(r.textEn) }))
    .filter((r) => r.titleVi || r.titleEn || r.textVi || r.textEn);
  steps.forEach((r, i) => { if (!r.titleVi && !r.titleEn) fail('steps', 'admin.services.errStepTitle', { n: i + 1 }); });

  let highlightTaken = false;
  const packages = rows(body, {
    nameVi: 'packageNameVi', nameEn: 'packageNameEn', priceVi: 'packagePriceVi', priceEn: 'packagePriceEn',
    featuresVi: 'packageFeaturesVi', featuresEn: 'packageFeaturesEn', highlighted: 'packageHighlighted',
  })
    .map((r) => ({
      nameVi: r.nameVi.trim(), nameEn: r.nameEn.trim(), priceVi: r.priceVi.trim(), priceEn: r.priceEn.trim(),
      featuresVi: lines(r.featuresVi).map((l) => l.replace(/^[-*•]\s*/, '')), featuresEn: lines(r.featuresEn).map((l) => l.replace(/^[-*•]\s*/, '')),
      highlighted: r.highlighted === '1',
    }))
    .filter((r) => r.nameVi || r.nameEn || r.priceVi || r.priceEn || r.featuresVi.length || r.featuresEn.length)
    .map((r) => { const highlighted = r.highlighted && !highlightTaken; if (highlighted) highlightTaken = true; return { ...r, highlighted }; });
  packages.forEach((r, i) => { if (!r.nameVi && !r.nameEn) fail('packages', 'admin.services.errPackageName', { n: i + 1 }); });

  // "Thẻ nội dung": only read when the editor sent its panel (cardsPosted), so a save from an older form keeps the cards
  let cards;
  if (body.cardsPosted !== undefined) {
    const bullet = (l) => l.replace(/^[-*•✓]\s*/, '');
    cards = rows(body, { titleVi: 'cardTitleVi', titleEn: 'cardTitleEn', itemsVi: 'cardItemsVi', itemsEn: 'cardItemsEn', icon: 'cardIcon' })
      .map((r) => ({
        titleVi: r.titleVi.trim(), titleEn: r.titleEn.trim(),
        itemsVi: lines(r.itemsVi).map(bullet), itemsEn: lines(r.itemsEn).map(bullet),
        icon: CARD_ICONS.includes(r.icon) ? r.icon : 'check-circle',
      }))
      .filter((r) => r.titleVi || r.titleEn || r.itemsVi.length || r.itemsEn.length);
    cards.forEach((r, i) => {
      if (!r.titleVi && !r.titleEn) fail('cards', 'admin.services.errCardTitle', { n: i + 1 });
      if (r.itemsVi.length > LIMITS.cardItems || r.itemsEn.length > LIMITS.cardItems) fail('cards', 'admin.services.errTooManyCardItems', { n: i + 1, max: LIMITS.cardItems });
    });
  }

  // Block headings: a field that wasn't posted keeps its saved value (undefined here)
  const heading = (name, tab) => {
    if (body[name] === undefined) return undefined;
    const text = str([].concat(body[name])[0]).trim(); // a repeated field: its first value
    if (text.length > LIMITS.heading) fail(tab, 'admin.services.errHeadingTooLong', { max: LIMITS.heading });
    return text;
  };
  // "Chương trình": only read when the editor sent its panel (modulesPosted). Each row's photos come from
  // opts.modulePhotos(uid) (saved photos in their new order + this save's uploads, worked out by the route).
  let modules;
  if (body.modulesPosted !== undefined) {
    const usedUids = new Set();
    const photosFor = typeof opts.modulePhotos === 'function' ? opts.modulePhotos : () => [];
    modules = rows(body, {
      uid: 'moduleUid', tabVi: 'moduleTabVi', tabEn: 'moduleTabEn', titleVi: 'moduleTitleVi', titleEn: 'moduleTitleEn',
      textVi: 'moduleTextVi', textEn: 'moduleTextEn',
    })
      .map((r) => {
        let uid = r.uid.trim();
        const known = MODULE_UID.test(uid) && !usedUids.has(uid);
        if (!known) uid = newUid();
        usedUids.add(uid);
        return {
          uid, tabVi: r.tabVi.trim(), tabEn: r.tabEn.trim(), titleVi: r.titleVi.trim(), titleEn: r.titleEn.trim(),
          textVi: toPlainText(r.textVi), textEn: toPlainText(r.textEn), images: known ? [].concat(photosFor(uid) || []) : [],
        };
      })
      .filter((r) => r.tabVi || r.tabEn || r.titleVi || r.titleEn || r.textVi || r.textEn || r.images.length);
    modules.forEach((r, i) => {
      if (!r.titleVi && !r.titleEn) fail('modules', 'admin.services.errModuleTitle', { n: i + 1 });
      if (r.tabVi.length > LIMITS.heading || r.tabEn.length > LIMITS.heading) fail('modules', 'admin.services.errHeadingTooLong', { max: LIMITS.heading });
      if (r.images.length > LIMITS.modulePhotos) fail('modules', 'admin.services.errTooManyModulePhotos', { n: i + 1, max: LIMITS.modulePhotos });
    });
  }

  const headings = {
    modulesTitleVi: heading('modulesTitleVi', 'modules'), modulesTitleEn: heading('modulesTitleEn', 'modules'),
    cardsTitleVi: heading('cardsTitleVi', 'cards'), cardsTitleEn: heading('cardsTitleEn', 'cards'),
    stepsTitleVi: heading('stepsTitleVi', 'steps'), stepsTitleEn: heading('stepsTitleEn', 'steps'),
  };

  const faqs = rows(body, { questionVi: 'faqQuestionVi', questionEn: 'faqQuestionEn', answerVi: 'faqAnswerVi', answerEn: 'faqAnswerEn' })
    .map((r) => ({ questionVi: r.questionVi.trim(), questionEn: r.questionEn.trim(), answerVi: toPlainText(r.answerVi), answerEn: toPlainText(r.answerEn) }))
    .filter((r) => r.questionVi || r.questionEn || r.answerVi || r.answerEn);
  faqs.forEach((r, i) => {
    if ((!r.questionVi && !r.questionEn) || (!r.answerVi && !r.answerEn)) fail('faqs', 'admin.services.errFaq', { n: i + 1 });
  });

  const testimonials = rows(body, { quoteVi: 'testimonialQuoteVi', quoteEn: 'testimonialQuoteEn', author: 'testimonialAuthor', role: 'testimonialRole' })
    .map((r) => ({ quoteVi: toPlainText(r.quoteVi), quoteEn: toPlainText(r.quoteEn), author: r.author.trim(), role: r.role.trim() }))
    .filter((r) => r.quoteVi || r.quoteEn || r.author || r.role);
  testimonials.forEach((r, i) => { if (!r.quoteVi && !r.quoteEn) fail('media', 'admin.services.errTestimonial', { n: i + 1 }); });

  const usedKeys = new Set();
  const questions = rows(body, {
    key: 'questionKey', labelVi: 'questionLabelVi', labelEn: 'questionLabelEn', type: 'questionType',
    required: 'questionRequired', optionsVi: 'questionOptionsVi', optionsEn: 'questionOptionsEn',
  })
    .filter((r) => r.labelVi.trim() || r.labelEn.trim() || lines(r.optionsVi).length || lines(r.optionsEn).length)
    .map((r, i) => {
      let key = r.key.trim();
      if (!KEY_PATTERN.test(key) || usedKeys.has(key)) key = newKey();
      usedKeys.add(key);
      const type = QUESTION_TYPES.includes(r.type) ? r.type : 'text';
      const q = { key, labelVi: r.labelVi.trim(), labelEn: r.labelEn.trim(), type, required: r.required === '1', options: [] };
      if (!q.labelVi) fail('form', 'admin.services.errQuestionLabel', { n: i + 1 });
      if (type === 'choice') {
        const vi = lines(r.optionsVi).slice(0, LIMITS.options);
        const en = lines(r.optionsEn).slice(0, LIMITS.options);
        if (vi.length < 2) fail('form', 'admin.services.errQuestionOptions', { n: i + 1 });
        else if (en.length && en.length !== vi.length) fail('form', 'admin.services.errQuestionOptionsMatch', { n: i + 1 });
        q.options = vi.map((v, j) => ({ vi: v, en: en[j] || '' }));
        // Keep what was typed so the form can be shown again unchanged after an error
        q.optionsTextVi = r.optionsVi; q.optionsTextEn = r.optionsEn;
      }
      return q;
    });

  const tooMany = (tab, items, limit, key) => { if (items.length > limit) fail(tab, key, { max: limit }); };
  tooMany('steps', steps, LIMITS.steps, 'admin.services.errTooManySteps');
  tooMany('packages', packages, LIMITS.packages, 'admin.services.errTooManyPackages');
  tooMany('faqs', faqs, LIMITS.faqs, 'admin.services.errTooManyFaqs');
  tooMany('media', testimonials, LIMITS.testimonials, 'admin.services.errTooManyTestimonials');
  tooMany('form', questions, LIMITS.questions, 'admin.services.errTooManyQuestions');
  if (cards) tooMany('cards', cards, LIMITS.cards, 'admin.services.errTooManyCards');
  if (modules) tooMany('modules', modules, LIMITS.modules, 'admin.services.errTooManyModules');

  // Fields left out (undefined) are not in data, so they never replace what is saved
  const data = { steps, packages, faqs, testimonials, questions, cards, modules, ...headings };
  Object.keys(data).forEach((k) => { if (data[k] === undefined) delete data[k]; });
  return { data, errors };
}

const viT = makeTranslator('vi');
const enT = makeTranslator('en');

// A visitor's answers to a service's questions -> { values (to refill the form), details (snapshot to save), errors }
function readServiceAnswers(service, body, t) {
  const values = {};
  const details = [];
  const errors = {};

  for (const q of service.questions || []) {
    const name = 'q_' + q.key;
    const raw = str(body[name]).trim();
    values[name] = raw;
    if (raw.length > LIMITS.answer) { errors[name] = t('forms.errAnswerTooLong', { max: LIMITS.answer }); continue; }
    if (!raw) { if (q.required) errors[name] = t('forms.errAnswerRequired'); continue; }

    if (q.type === 'choice') {
      const index = /^\d{1,2}$/.test(raw) ? Number(raw) : -1;
      const option = q.options[index];
      if (!option) { errors[name] = t('forms.errAnswerChoice'); continue; }
      details.push({ labelVi: q.labelVi, labelEn: q.labelEn, valueVi: option.vi, valueEn: option.en || option.vi });
    } else if (q.type === 'number') {
      if (!/^\d{1,12}([.,]\d{1,4})?$/.test(raw)) { errors[name] = t('forms.errAnswerNumber'); continue; }
      details.push({ labelVi: q.labelVi, labelEn: q.labelEn, valueVi: raw, valueEn: raw });
    } else {
      details.push({ labelVi: q.labelVi, labelEn: q.labelEn, valueVi: raw, valueEn: raw });
    }
  }

  // "Gói quan tâm": only offered when the service lists packages
  if ((service.packages || []).length) {
    const raw = str(body.q__package).trim();
    values.q__package = raw;
    if (raw) {
      const pkg = /^\d{1,2}$/.test(raw) ? service.packages[Number(raw)] : null;
      if (!pkg) errors.q__package = t('forms.errAnswerChoice');
      else {
        details.push({
          labelVi: viT('services.packageField'), labelEn: enT('services.packageField'),
          valueVi: pkg.nameVi || pkg.nameEn, valueEn: pkg.nameEn || pkg.nameVi,
        });
      }
    }
  }

  return { values, details, errors };
}

module.exports = {
  LIMITS, STARTER_QUESTIONS, DU_HOC_CONTENT, TRAI_NGHIEM_CONTENT, ROBOTICS_TRAINING_CONTENT, OLD_DISTRIBUTION_QUESTION_KEYS, parseServiceSections, readServiceAnswers,
};
