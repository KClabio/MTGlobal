// Business area cards, used by the home page "Lĩnh vực hoạt động" slider (one card per area, in menu order; all services
// share one "Dịch vụ" card), by the Giải pháp landing page /giai-phap (the six solution pages, a–f), the Dịch vụ landing
// page /dich-vu and the "Khám phá thêm" cards at the bottom of each Giải pháp page. Card text stays in sync with what
// the admin already edits: the page banner line (Cài đặt chung → Banner các trang) for the robot, solution and services
// pages, and the service title + summary for each service. The robot card always shows its picture shipped in
// public/assets (the stair-climbing machine on white); the services card prefers a service's card picture, then its
// main picture (servicePicture).
const { bannerFor } = require('./banners');

const DOMAINS = [
  { key: 'products', url: '/san-pham', titleKey: 'nav.products', bannerKey: 'products', icon: 'bot', accent: 'blue',
    image: '/assets/home/robot-leo-cau-thang.jpg' },
  { key: 'stem-lab', url: '/giai-phap/stem-lab', titleKey: 'nav.solutionOverview', bannerKey: 'stem-lab', icon: 'layout-template', accent: 'green',
    image: '/assets/giai-phap/tu-van-thiet-ke/3d-toan-canh.jpg' },
  { key: 'thiet-bi', url: '/giai-phap/thiet-bi', titleKey: 'nav.solutionEquipment', bannerKey: 'thiet-bi', icon: 'cpu', accent: 'blue',
    image: '/assets/giai-phap/robot-stem/vex-iq.png', contain: true },
  { key: 'workshop', url: '/giai-phap/workshop', titleKey: 'nav.solutionWorkshop', bannerKey: 'workshop', icon: 'wrench', accent: 'orange',
    image: '/assets/giai-phap/workshop/hoc-sinh-lap-rap-1.jpg' },
  { key: 'dao-tao', url: '/giai-phap/dao-tao', titleKey: 'nav.solutionEducation', bannerKey: 'dao-tao', icon: 'graduation-cap', accent: 'green',
    image: '/assets/giai-phap/dao-tao/giao-vien-petrovietnam-thuc-hanh.jpg' },
  { key: 'tap-huan', url: '/giai-phap/tap-huan', titleKey: 'nav.solutionTraining', bannerKey: 'tap-huan', icon: 'presentation', accent: 'orange',
    image: '/assets/giai-phap/tap-huan/giao-luu-clb-stem.jpg' },
  // All services in one card that opens the Dịch vụ landing page (/dich-vu)
  { key: 'dich-vu', url: '/dich-vu', titleKey: 'nav.services', bannerKey: 'services', icon: 'briefcase', accent: 'blue', image: null },
];

// Each service's own card (Dịch vụ landing page). A service without a card picture or main picture shows this
// built-in picture, or branded colour art with its icon.
const SERVICE_ART = {
  'tu-van-du-hoc': { icon: 'globe', accent: 'blue', image: null },
  'trai-nghiem-stem': { icon: 'bot', accent: 'orange', image: '/assets/dich-vu/trai-nghiem-stem/trai-nghiem-maker/phu-huynh-cung-be.jpg' },
  'dao-tao-thi-dau-robotics': { icon: 'trophy', accent: 'green', image: '/assets/dich-vu/dao-tao-thi-dau-robotics/robot-vex-iq.jpg' },
};

// A service's picture for cards: its card picture (made for small cards), else its main picture (Admin → Dịch vụ)
const servicePicture = (s) => (s && (s.cardImage || s.heroImage)) || null;

// [{ key, url, title, text, image, contain, icon, accent }] for the view; a service that no longer exists is skipped
function buildHomeDomains({ settings, lang, t, services = [] }) {
  const en = lang === 'en';
  const servicePhoto = servicePicture(services.find(servicePicture));
  return DOMAINS.map((d) => {
    let uploaded = null;
    let text = bannerFor(settings, d.bannerKey, lang).subtitle;
    if (d.key === 'dich-vu') {
      if (!services.length) return null;
      uploaded = servicePhoto || null;
      text = text || services.map((s) => (en && s.titleEn) || s.titleVi).join(' · ');
    }
    return {
      key: d.key, url: d.url, icon: d.icon, accent: d.accent,
      title: t(d.titleKey),
      text,
      image: uploaded || d.image, contain: !uploaded && !!d.contain,
    };
  }).filter(Boolean);
}

// Dịch vụ landing page (/dich-vu): one card per service, in admin order
function buildServiceCards({ lang, services = [] }) {
  const en = lang === 'en';
  return services.map((s) => {
    const art = SERVICE_ART[s.slug] || { icon: 'briefcase', accent: 'blue', image: null };
    const uploaded = servicePicture(s);
    return {
      key: s.slug, url: `/dich-vu/${s.slug}`, icon: art.icon, accent: art.accent,
      title: (en && s.titleEn) || s.titleVi,
      text: (en && s.summaryEn) || s.summaryVi || '',
      image: uploaded || art.image, contain: !uploaded && !!art.contain,
    };
  });
}

// The six Giải pháp pages (a–f, menu order) for the /giai-phap landing page. "Dự án tham khảo" is not on the home
// slider: its picture is the first photo of the first featured project, else a lab render shipped with the site.
const SOLUTION_ORDER = ['stem-lab', 'thiet-bi', 'workshop', 'dao-tao', 'du-an', 'tap-huan'];
const PROJECTS_CARD = { key: 'du-an', url: '/giai-phap/du-an', titleKey: 'nav.solutionProjects', bannerKey: 'du-an', icon: 'building',
  image: '/assets/giai-phap/tu-van-thiet-ke/3d-chinh-dien.jpg' };

function buildSolutionCards({ settings, lang, t, projects = [] }) {
  const projectPhoto = (projects.find((p) => p.images && p.images.length) || {}).images;
  return SOLUTION_ORDER.map((key) => {
    const d = key === 'du-an' ? PROJECTS_CARD : DOMAINS.find((x) => x.key === key);
    const uploaded = key === 'du-an' && projectPhoto ? projectPhoto[0] : null;
    return {
      key, url: d.url,
      title: t(d.titleKey),
      text: bannerFor(settings, d.bannerKey, lang).subtitle,
      image: uploaded || d.image, contain: !uploaded && !!d.contain,
    };
  });
}

// "Khám phá thêm" at the bottom of each Giải pháp page: the other five pages, in menu order (partials/next-steps.ejs)
function buildSolutionLinks(currentKey, { settings, lang, t }) {
  return SOLUTION_ORDER.filter((key) => key !== currentKey).map((key) => {
    const d = key === 'du-an' ? PROJECTS_CARD : DOMAINS.find((x) => x.key === key);
    return { key, url: d.url, icon: d.icon, title: t(d.titleKey), text: bannerFor(settings, d.bannerKey, lang).subtitle };
  });
}

// Trang chủ's large picture next to the title: the one uploaded in Cài đặt chung → Trang chủ, else this built-in photo
// (students driving VEX IQ robots at the NIC STEM Expedition), so the spot is never empty.
const DEFAULT_HOME_HERO = '/assets/home/hero-vex-iq.jpg';
const homeHeroImage = (settings) => (settings && settings.heroImages && settings.heroImages.home) || DEFAULT_HOME_HERO;

// The figures panel on the Trang chủ photo (views/index.ejs): live counts from the admin, each row linking to where
// they can be seen (#doi-tac: the partner strip lower on Trang chủ). A count of 0 is left out. Texts: home.fig.* (locales).
function buildHeroFigures({ projects = 0, products = 0, partners = 0 } = {}) {
  return [
    { key: 'projects', n: projects, href: '/giai-phap/du-an', icon: 'building', accent: 'green' },
    { key: 'products', n: products, href: '/san-pham', icon: 'package', accent: 'blue' },
    { key: 'partners', n: partners, href: '#doi-tac', icon: 'handshake', accent: 'orange' },
  ].filter((f) => Number.isInteger(f.n) && f.n > 0);
}

module.exports = { DOMAINS, SOLUTION_ORDER, SERVICE_ART, DEFAULT_HOME_HERO, homeHeroImage, servicePicture, buildHomeDomains, buildSolutionCards, buildServiceCards, buildSolutionLinks, buildHeroFigures };
