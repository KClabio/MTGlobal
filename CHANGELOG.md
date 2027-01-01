# Changelog

All notable changes to the MTGlobal website are listed here, newest first.

Each release published on GitHub is one version: the first is **1.0.0** and every later one adds one to the last number (1.0.1, 1.0.2, …); a bigger step marks a milestone (1.1.0: every security, critical and major fix from the pre-launch test). The format follows [Keep a Changelog](https://keepachangelog.com/). From 1.0.10 on, versions with visible changes include screenshots.

---

## [1.14.6] - 2027-01-01

### Added
- **The pre-launch test campaign can run the website as two copies, the way the live server will** (use case 52, `npm run qa -- --only 52`). The live server runs two copies so a busy moment or a crash of one doesn't stop the site, but every load test so far ran one copy. Use case 52 starts two copies on a small server (2 processor cores, 512 MB each) and checks: 50 people at once, rising crowds up to 400, a sudden rush of 200, one copy crashing while people browse, a change in Thông tin công ty reaching the other copy within a minute, logins and the wrong-password limit working across both copies, and pictures made by both copies at once. Its numbers stand beside the one-copy results in the test report. Use case 53 repeats the 4-hour busy day (30 people browsing) on the same two copies and records each copy's memory every minute, to show whether either copy keeps growing over a long day. Nothing changes on the website itself.

## [1.14.5] - 2026-12-31 · `2163261`

### Changed
- **The testing tools are up to date, and their 35 known package flaws are gone (GitHub listed 12 of them).** Lighthouse (page speed) moved to version 13, Playwright (the browsers of the test campaign) to 1.66, autocannon to 9, axe-core (accessibility checks) to 4.14.1 and the W3C HTML checker to 26.12.9; nodemon, which restarts the development server after a change, now uses a fixed copy of the file-matching package it relies on. Nothing changes on the website itself: these tools run only on the development computer, and the website's own packages still have no known flaws.

### Fixed
- **Two known flaws in the website's own packages are gone (found on 31 December).** The database package mongoose moves from 9.13.2 to 9.14.2: a carefully made search could slip extra options past the site's own checks. semver, which the picture tool sharp uses, moves from 7.8.5 to 7.8.6: an odd version text could make it run very slowly. Both flaws were published after 15 December and rated moderate. Nothing changes on the pages.
- **Four new flaws in the testing tools are gone too.** The W3C HTML checker moves to 26.12.22, and three smaller packages inside Lighthouse and nodemon are updated. These run only on the development computer.

## [1.14.4] - 2026-12-11 · `caa8735`

### Added
- **The live server now names mistyped settings in its log, not only missing ones.** At every start it writes a "Live server setting: …" line when a value would be quietly misread: a `SITE_URL` that isn't a real web address (the demo's once read `https://mtglobal=demo.onrender.com`, so every link preview pointed nowhere), with `http://` or a page after it; `HIDE_FROM_SEARCH` written as `true` instead of `1` (the site would not be hidden); a `TRUST_PROXY` or `SESSION_COOKIE_SECURE` value Express doesn't understand; a Cloudinary account without its key or secret (uploads would go to the server's disk); an email account without `SMTP_HOST`, a port that isn't a number, a Gmail `SMTP_FROM` other than the account, or no `ALERT_EMAIL_TO`; only one of the two Google keys, or a Google return address on another site; and a `MONGO_URI` without a database name (MongoDB would use one called "test"). Nothing stops the site: these are warnings to read after each deploy.
- **The pre-launch test campaign (`npm run qa`) now also checks what was added since the first campaign.** Use case 45 tries "Quên mật khẩu" the way a visitor or an attacker would: the emailed link works once and expires, a known and an unknown email get the same page, and the limits on reset emails hold when asks arrive together. Use case 46 downloads "Tải dữ liệu của tôi" as PDF, Word and text and checks that it holds everything the privacy policy lists and nobody else's data. Use case 47 fills in the Robotics student form with correct, empty, wrong, very long and emoji values.
- **The campaign can check the demo on Render as a visitor would** (use cases 50 and 51, `QA_RENDER_URL`): wake-up time, HTTPS and security headers, "hidden from Google", every page, picture and file, page speed, accessibility, and whether the demo runs the same files as this computer, plus a passive OWASP ZAP scan. These only open pages: they send no form and create nothing on the demo.

### Fixed
- **The "Tôi đồng ý" tick sits beside its text again.** On Đăng ký the consent text runs over two lines, and its second line, with the "Chính sách bảo mật" link, started under the tick instead of beside it, so the link wrapped round the tick: hard to tap the right one on a phone, and below the WCAG 2.2 target-size rule (found by the re-test of 10 December). A general form rule had turned the tick's row into plain text flow on every consent tick, the request forms included (there the text only wrapped on narrow phones). Now the tick stands on the left with the whole text in a column beside it, as designed; the text's look is unchanged.
  ![Đăng ký on a phone: both lines of the consent text beside the tick](docs/screenshots/1.14.4/dang-ky-consent-tick-phone.jpg)

---

## [1.14.3] - 2026-12-10 · `c748ba5`

### Added
- **New service: "Đào tạo thi đấu Robotics cho học sinh"** (`/dich-vu/dao-tao-thi-dau-robotics`, in English "Robotics Training & Competition Coaching for Students"). MTG runs Robotics classes at the school for students of every level, from kindergarten (VEX 123 for mầm non, VEX GO and VEX IQ for tiểu học), and coaches the school's competition team. The page has a "Lộ trình theo cấp học" with 4 cards (Mầm non, Tiểu học, THCS – THPT, Đội tuyển thi đấu), 5 steps from the request to the competition, and 4 photos of the company's classes. It is in the Dịch vụ menu and on the Dịch vụ page.
  ![The new Robotics training service](docs/screenshots/1.14.3/dao-tao-thi-dau-robotics.jpg)
  ![Its steps and photos on a phone](docs/screenshots/1.14.3/dao-tao-thi-dau-robotics-phone.jpg)
- **Its request form is made for a student.** Besides the sender's name and contact, it asks who is registering (parent, student, teacher or school), the student's name (or team name), age, class (Mầm non, Lớp 1–12), school, what they need (start from scratch, advanced classes, competition training, a class or team for the school), Robotics experience, the competition they are aiming for, the number of students and the preferred time. Its requests have their own topic in Admin → Yêu cầu and on the dashboard.
- `scripts/add-dao-tao-thi-dau-robotics.js` adds the service to a copy's database (`--env-file .env.demo` for the demo), filling only what is still empty.

### Changed
- Chính sách bảo mật (10/12/2026) now says that a Robotics registration also holds the student's name, age, class and school, entered by a parent, guardian or the school.
- The Dịch vụ page's banner line now names all three services.

---

## [1.14.2] - 2026-12-10 · `36b373a`

### Changed
- **Trải nghiệm STEM, Robotics & AI: the Maker and Nông nghiệp thông minh IoT texts now say concretely what children do.** Like the Robotics programme, each opens with where and for whom, and lists five activities. Trải nghiệm Maker: MTG brings UNIMAT mini machine tools (a small scroll saw and drill) to the school, for kindergarten and primary children, run class by class. Nông nghiệp thông minh IoT: in a high-tech greenhouse, children see sensors for temperature and humidity, automatic watering and fertilising, and the greenhouse watched and controlled from a phone, then plant and harvest for themselves. Headings, tab names and photos are unchanged.
  ![Trải nghiệm Maker with its new text](docs/screenshots/1.14.2/trai-nghiem-maker-text.jpg)
  ![Nông nghiệp thông minh IoT with its new text](docs/screenshots/1.14.2/trai-nghiem-nong-nghiep-text.jpg)
- `scripts/update-trai-nghiem-photos.js` also writes these two texts into a copy's database (`--env-file .env.demo` for the demo), leaving any text changed in the admin as it is.

---

## [1.14.1] - 2026-12-10 · `2bf0836`

### Changed
- **Trải nghiệm STEM, Robotics & AI: the Robotics programme is now "Trải nghiệm Robotics AI, IoT tại NIC Hòa Lạc".** At the customer's request the programme's heading is now "Trải nghiệm Robotics AI, IoT tại NIC Hòa Lạc" (in English: "Robotics, AI & IoT Experience at NIC Hoa Lac"), and its text also mentions building IoT circuits with sensors and LEDs. It shows 13 photos from the company's renamed folder: the Robot Lab and VEX AIM photos, plus 10 new photos of children building IoT kits at NIC Hòa Lạc (6 on screen, the rest under "Xem thêm 7 ảnh"). The Robot Lab photo that appeared twice is gone. The tab keeps its name, "Robotics & AI (VEX AIM)".
  ![The Robotics programme with its new heading, text and photos](docs/screenshots/1.14.1/trai-nghiem-nic-hoa-lac.jpg)
  ![The same programme on a phone](docs/screenshots/1.14.1/trai-nghiem-nic-hoa-lac-phone.jpg)
- `scripts/update-trai-nghiem-photos.js` now also writes the new heading, text and photos into a copy's database (`--env-file .env.demo` for the demo), still leaving anything changed in the admin as it is.

---

## [1.14.0] - 2026-12-10 · `d041a13`

### Changed
- **Trải nghiệm STEM, Robotics & AI: new photos and tab names.** The Robotics & AI programme now shows 4 photos of children driving VEX AIM robots at the Robot Lab, and one of them is the page's main picture. The programmes are now called "Robotics & AI (VEX AIM)", "Trải nghiệm Maker" and "Nông nghiệp thông minh IoT" (in English: "Maker Experience" and "Smart Farming IoT"). The Maker programme has 7 photos and Nông nghiệp thông minh IoT 11, following the company's updated photo folders.
  ![Trải nghiệm STEM: the Robotics & AI (VEX AIM) programme with its new photos](docs/screenshots/1.14.0/trai-nghiem-robotics.jpg)
  ![The Smart Farming IoT programme on a phone, in English, dark theme](docs/screenshots/1.14.0/trai-nghiem-farm-phone-en-dark.jpg)
- A one-off script, `scripts/update-trai-nghiem-photos.js`, writes the new photos and names into a copy's database, leaving anything changed in the admin as it is (`--env-file .env.demo` for the demo).

---

## [1.13.1] - 2026-12-07 · `2f255ea`

**Deployed successfully on Render.** The demo copy of the website for customers (version 1.13.0) is online at **https://mtglobal-demo.onrender.com**: the website on Render (free plan, Singapore), its content in MongoDB Atlas and its photos and videos in Cloudinary, hidden from Google, with no real accounts or requests. It was set up by following `docs/demo-deploy.md`, which this version corrects where the real screens differed.

### Fixed
- The demo guide (`docs/demo-deploy.md`) now follows MongoDB Atlas's current screens: the quick setup that creates the database user, leaving out the sample data, and typing `0.0.0.0/0` to let the demo's host in, because Atlas no longer always shows an "Allow access from anywhere" button. The Cloudinary part says where to find the three values, and how to use a Cloudinary account that another project already uses (its own API key for the demo, everything kept in the `mtglobal` folder). It also says what to do when a computer can't look up Atlas's short address: use Atlas's longer "Legacy URI String" address instead.

---

## [1.13.0] - 2026-12-07 · `3382662`

### Added
- **A demo copy of the website for showing customers.** It runs for free on Render (the website), MongoDB Atlas (the content) and Cloudinary (photos and videos), and is set up from the new step-by-step guide `docs/demo-deploy.md`. A new script copies the public content of this computer into the demo (pages, products, projects, partners, services, help questions, company details) and sends the uploaded photos and videos to Cloudinary. It never copies accounts, customer requests, visit counts or error logs, and it empties the staff email list. Running it again brings the demo's content up to date.
- **A "hide from Google" switch** for such copies: with it on, search engines are asked to leave the whole site out, so the demo never competes with the real website. The real website's log warns if it is ever switched on there.
- The script that gives someone a role (`make-admin.js`) can now work on the demo's accounts too, so the owner can become the demo's owner after registering there.

---

## [1.12.0] - 2026-12-06 · `b70f019`

### Added
- **STEM equipment can be marked "Sắp ra mắt".** The "Sắp ra mắt" switch in Admin → Thiết bị now shows on the website, as it already did for robots: a badge on the item's card (also on a card without a photo) and a note on its page, "Thông tin chi tiết và hình ảnh của thiết bị này đang được hoàn thiện và sẽ sớm được cập nhật", with a "Yêu cầu tư vấn" button. "Phần mềm quản lý và tổ chức dạy học" (Phần I: Thiết bị hạ tầng), which has no photo or description yet, is marked this way.

  ![Thiết bị, Phần I: the "Phần mềm quản lý và tổ chức dạy học" card with its "Sắp ra mắt" badge](docs/screenshots/1.12.0/thiet-bi-sap-ra-mat.jpg)
  ![Its page: "Sắp ra mắt" under the name, the note and "Yêu cầu tư vấn"](docs/screenshots/1.12.0/thiet-bi-sap-ra-mat-trang.jpg)
- **Pages without a description say so.** An equipment item or a reference project without a description now shows "Thông tin chi tiết đang được cập nhật. Liên hệ MTG để được tư vấn." (in English "Details are being updated. Contact MTG for advice.") next to the button to ask MTG, instead of a page with only a title and photos. The note goes away by itself once a description is saved.

### Changed
- **"Tải dữ liệu của tôi": choose PDF, Word or text.** In Hồ sơ → Dữ liệu của bạn, the button now opens a small box to choose the file instead of always giving a JSON file that most people can't read. The copy holds the same information in each format (the account and every request sent, never the password), in the language of the page:
  - **PDF**, to read and print: A4, the MTG logo, the profile photo, the account and each request as tidy tables in the website's own font, page numbers;
  - **Word (.docx)**, to edit: the same layout with Word's own headings, so it opens in Word or Google Docs;
  - **text (.txt)**, the lightest: opens on any device, Vietnamese shown correctly even in old Notepad, lines of at most 80 characters.

  The last choice is remembered; without JavaScript the button gives the PDF. The Hỗ trợ answer "Làm sao để tải về dữ liệu của tôi?" explains the choice.

  ![The "Tải dữ liệu của tôi" box: PDF, Word (.docx) or Văn bản (.txt)](docs/screenshots/1.12.0/tai-du-lieu-chon-dinh-dang.jpg)
  ![The PDF copy: account and requests in tables](docs/screenshots/1.12.0/tai-du-lieu-pdf.jpg)
- **Dự án tham khảo shows only the school levels that have projects.** The empty "Đại học" group ("Chưa có dự án ở cấp học này — đang cập nhật") is gone; it comes back by itself when a university project is added. The admin still offers every level.

### Fixed
- **Two building blocks updated with their makers' security fixes:** the database library (mongoose 9.13.2) and the tool that shrinks the website's scripts (terser 5.51.4). Nothing changes on the pages.
- **"Tải dữ liệu của tôi" now lists everything the Chính sách bảo mật says is kept with a request:** each request also shows "Gửi từ trang" (the page whose form sent it) and "Trang bạn xem trước đó" (the website page opened just before the form), as web addresses, when they were recorded.

---

## [1.11.0] - 2026-12-05 · `64b6d61`

### Changed
- **"Phân phối sản phẩm công nghệ" is now "Trải nghiệm STEM, Robotics & AI".** The service has a new address, /dich-vu/trai-nghiem-stem; the old address and old links lead there. It now presents three hands-on programmes for children, students and families: "Trải nghiệm STEM – Robotics AI", "Trải nghiệm STEM thủ công mỹ nghệ – khoa học – robotics" and "Trải nghiệm STEM nông nghiệp thông minh". Each one has its own description, a list of activities and real photos: 8 of children making wooden crafts on mini machine tools, and 15 from the smart-farm greenhouse. The Robotics AI programme shows its text only until its photos arrive. The menu, the Dịch vụ cards, the Dịch vụ banner line, the Điều khoản sử dụng page and the request topics use the new name. The service's request form now asks which programme, the age or school level, the number of people and the province.

  ![Trải nghiệm STEM: the Nông nghiệp thông minh programme with its photos and "Xem thêm 9 ảnh"](docs/screenshots/1.11.0/trai-nghiem-stem.jpg)
  ![The same page on a phone, in English, dark theme](docs/screenshots/1.11.0/trai-nghiem-stem-phone-en-dark.jpg)
- **Admin menu: "Dịch vụ" now lists each service.** Like the Giải pháp group, the menu shows "Tư vấn du học" and "Trải nghiệm STEM, Robotics & AI", each opening its editor directly, and the open one is highlighted. "← Tất cả dịch vụ" at the top of each editor leads to the list, where the services can still be put in order, and which now shows only what each service has (for example "3 chương trình · 4 câu hỏi biểu mẫu").
- **Admin → Dịch vụ: a simpler editor.** Instead of eight tabs, the editor is one list of the page's parts, in the order visitors see them: Thông tin chính, Ảnh, then only the parts the service uses (Chương trình, Thẻ nội dung, Quy trình…), and Biểu mẫu yêu cầu. Each part is one line with a short summary, such as "3 chương trình · 23 ảnh" or "5 bước"; "Sửa" opens it. Programmes, cards and steps also fold to one line showing their title, so a long page stays easy to scan; a programme's line shows its short name (Robotics & AI, Nông nghiệp thông minh…), and "Xóa" sits at the bottom of an opened row, away from "Sửa". "+ Thêm phần" adds a part the service doesn't use yet, such as Hỏi đáp or Gói dịch vụ. "Đang sửa: Tiếng Việt | English" at the top shows one language's boxes at a time; switching never loses what was typed, and a small "EN" mark shows where an English box is still empty. Save sits in a bar pinned to the top of the window, with "← Tất cả dịch vụ" and "Xem trang", so it never moves as you scroll; the bar says "Có thay đổi chưa lưu" after an edit, and leaving the page with unsaved changes asks first. The parts now use the whole width of the page.

  ![Admin → Dịch vụ: the parts of Trải nghiệm STEM, with its three programmes on one line each, and Save in the bar pinned to the top](docs/screenshots/1.11.0/admin-dich-vu-outline.jpg)
  ![The same editor on a phone, dark theme: the bar with Save stays at the top and says "Có thay đổi chưa lưu" after an edit](docs/screenshots/1.11.0/admin-dich-vu-outline-phone-dark.jpg)

### Added
- **Programmes in tabs on the service pages.** Under "Các chương trình trải nghiệm" (in English "Our programmes"), one tab per programme shows one programme at a time: its title, its text and its photos, six at first, with "Xem thêm N ảnh" for the rest. A click on a photo opens it larger. The arrow keys move between the tabs. On a phone the photos sit two by two, and a printed page shows every programme and every photo.
- **Admin → Dịch vụ: "Chương trình".** Each service can have up to 6 programmes, each with a short name for its tab, a title and a description in Vietnamese and English, and up to 30 photos. Photos can be dragged into order, removed with "Xóa", and several can be added at once.

---

## [1.10.0] - 2026-11-16 · `484aa48`

### Changed
- **The steps on the Dịch vụ pages now run down a trail, like the steps on the Giải pháp pages.** On Tư vấn du học, "Lộ trình xây dựng hồ sơ du học STEM" shows its five steps as numbered round stops on one coloured line going down the page, with arrows between them. When the steps scroll into view, the line fills from the first stop to the last, and each step lights up as the line reaches it. The pointer highlights a step. On phones it looks the same, and when printed every step shows.

  ![Tư vấn du học: the five steps on a trail going down](docs/screenshots/1.10.0/du-hoc-trail.jpg)
  ![The same trail on a phone, in English, dark theme](docs/screenshots/1.10.0/du-hoc-trail-phone-dark.jpg)
- **The Tư vấn du học poster no longer opens larger.** "Xem ảnh lớn" (in English "View full size") is gone and clicking the picture does nothing: the poster is shown whole and big enough to read on the page.

---

## [1.9.0] - 2026-11-15 · `8a29c4d`

### Added
- **The Tư vấn du học page now presents the STEM study-abroad program run with KC Education.** At the top is the program's poster, Vietnamese on the Vietnamese page and English on the English page, shown whole; "Xem ảnh lớn" opens it full size. Below it: an introduction with "Vì sao nên chọn chương trình này?", five coloured cards under "Hồ sơ du học STEM gồm những gì?" (Hồ sơ học thuật, Năng lực STEM, Thành tích nổi bật, Hoạt động ngoại khóa, Hồ sơ ứng tuyển), and the five steps of "Lộ trình xây dựng hồ sơ du học STEM". The page's text says everything the poster says, so it reads well on a phone and can be found by Google. The service's card on Dịch vụ and the "Dịch vụ" card on Trang chủ now show a photo of students building a VEX robot instead of the coloured placeholder.

  ![Tư vấn du học: the poster, the introduction and the five profile cards](docs/screenshots/1.9.0/du-hoc-page.jpg)
  ![The English page on a phone, dark theme: the English poster and "View full size"](docs/screenshots/1.9.0/du-hoc-phone-en-dark.jpg)
  ![Dịch vụ: the study-abroad card with its new photo](docs/screenshots/1.9.0/dich-vu-cards.jpg)
- **Admin → Dịch vụ: a "Thẻ nội dung" tab, and two more pictures.** Each service can have coloured cards, each a title, a list (one point per line) and an icon, under a heading of its own; they show under the main text. Next to "Ảnh đại diện" there are now "Ảnh đại diện cho trang tiếng Anh" (for a picture with English text) and "Ảnh thẻ" (the picture on the Dịch vụ and Trang chủ cards), and each picture has "Xóa ảnh". The Quy trình tab has a box for its heading ("Quy trình làm việc" when empty).

### Changed
- **A service's main picture is shown whole** in a 3:2 frame instead of being cut to 16:9, so posters keep their text.

---

## [1.8.0] - 2026-11-13 · `fd1682d`

### Changed
- **The chat button's second choice is now the company's Facebook page instead of a Messenger chat.** "Nhắn qua Messenger" became "Trang Facebook" (in English "Facebook page"), with the Facebook logo: it opens the page on facebook.com in a new tab. The same change is in the footer, on Liên hệ and in the company card for Google. In Admin → Thông tin công ty the box is now called "Trang Facebook": paste the page's name or its address as copied from the browser (the "?locale=…" part at the end is dropped). The real Zalo number (0333601279) and Facebook page (MTGlobal.vn) replace the sample ones.

  ![The chat button's menu: Nhắn qua Zalo and Trang Facebook](docs/screenshots/1.8.0/chat-menu-facebook.jpg)
  ![Liên hệ on a phone: the Zalo and Facebook buttons under the form](docs/screenshots/1.8.0/contact-facebook.jpg)

---

## [1.7.0] - 2026-11-12 · `d9b4efc`

### Changed
- **Equipment pages under Giải pháp → Thiết bị no longer have a request form beside them.** Opening one item (for example VEX IQ) now shows only its photos, description and specifications, in one wider column in the middle of the page. Visitors can still ask for advice through "Yêu cầu tư vấn" at the bottom of the Thiết bị page, the Liên hệ page and the footer.

  ![The end of an equipment page: the description alone, with the new footer below](docs/screenshots/1.7.0/equipment-item-no-form.jpg)
- **The company's address, phone numbers and email moved in the footer:** they now sit under the logo, the company name and the short description, instead of in the "Thông tin liên hệ" column. That column keeps the Zalo / Messenger links, "Liên hệ với chúng tôi" and "Hỗ trợ".

  ![The footer: address, phones and email under the company name](docs/screenshots/1.7.0/footer-contacts.jpg)
- **"Lĩnh vực hoạt động" on Trang chủ now slides by itself, like "Đối tác đồng hành":** the cards move slowly to the right and go round in a loop (after "Dịch vụ" comes "Robotics thông minh" again). They stop while the mouse is over them or over the ‹ › buttons, and start again when it leaves. ‹ › still move one card, and so does each turn of the mouse wheel over the cards (the page doesn't scroll there). The cards can be dragged with the mouse or a finger. Coming back with "← Về trang chủ" shows the row where it was. With "reduced motion" turned on in the computer's settings, the row moves at half speed. Both rows now run on the same code.

  ![Lĩnh vực hoạt động sliding: the next card comes in at the left edge](docs/screenshots/1.7.0/domains-sliding.jpg)

## [1.6.0] - 2026-11-12 · `075516d`

### Added
- **"Xác nhận yêu cầu" in the staff email:** next to "Xem trong trang quản trị", a green "Xác nhận yêu cầu" button opens a new page in Quản trị for that request (after logging in and the two-step code, staff land straight on it). The page shows the request, the page it was sent from and the email the customer will get, and its "Gửi email xác nhận" button sends it. The request then moves from "Mới" to "Đã liên hệ", which the customer sees in "Yêu cầu của tôi" (where it can no longer be edited) and staff see in Admin → Yêu cầu; the page also shows when and by whom it was confirmed, and can send the email again. A request without an email has no button: the staff email says to call the customer instead.

  ![The staff email with "Xác nhận yêu cầu" beside "Xem trong trang quản trị"](docs/screenshots/1.6.0/email-confirm-button.jpg)
  ![The confirm page on a phone, for a request sent in English](docs/screenshots/1.6.0/request-confirm-phone.jpg)

### Changed
- **The customer's "MTG đã nhận được yêu cầu tư vấn của bạn" email is sent when staff confirm the request, no longer automatically the moment it is sent.** It is written in the language the customer had the website in when they sent it (Vietnamese or English), even if staff confirm days later. Since only staff can now send it, the limit of 3 such emails a day per address is gone, and the draft privacy policy no longer mentions it.

## [1.5.0] - 2026-11-12 · `e2b4503`

### Changed
- **The website's emails have one MTG look:** the email staff get for a new or changed request, the confirmation the sender gets, and the alert sent when the website has an error now share the same layout: the blue MTG bar, a coloured label saying what kind of email it is ("Yêu cầu mới", "Yêu cầu đã sửa", "Đã nhận yêu cầu", "Lỗi máy chủ"), a title, the details in a table, the customer's message in its own box, one button ("Xem trong trang quản trị", "Xem website MTG", "Mở Nhật ký lỗi"). The confirmation ends with "Email tự động từ MTG, vui lòng không trả lời lại email này." and is written in the language the visitor had the website in (Vietnamese or English); the staff email is always in Vietnamese. "Gửi từ trang" in the staff email now names the page, such as "Sản phẩm/Robot cắt cỏ", "Dịch vụ/Tư vấn du học" or "Liên hệ", instead of its address. A plain-text copy goes along for mail apps that don't show pictures and colours. When Gmail groups several of these emails into one conversation, it no longer hides the end of the newest one (its button and notes) behind "•••". Anything a visitor typed is shown as plain text, never as part of the email's design. The error alert now also gives the status code, when the error was first seen and who was logged in, and still leaves the technical details in Admin → Nhật ký lỗi. Tested by sending real emails from two Gmail accounts.

  ![The staff email for a new request](docs/screenshots/1.5.0/email-request-staff.jpg)
  ![The confirmation the sender gets](docs/screenshots/1.5.0/email-request-confirmation.jpg)
  ![The error alert](docs/screenshots/1.5.0/email-error-alert.jpg)

### Added
- **Checking the email account:** `node scripts/send-test-mails.js --to <address>` sends one sample of each email (made-up data, subjects starting "[THỬ]"), to check that the email settings work before launch and on the live server.

## [1.4.0] - 2026-11-11 · `55db3fe`

### Added
- **Về MTG, "Văn phòng MTG":** a new section at the end of the page with the company address, phone numbers and email beside a Google map of the office. The map is made from the address in Admin → Thông tin công ty, so it follows any change there; a map pasted in the "Bản đồ" box is used instead when there is one. A "Mở trong Google Maps" button opens directions in a new tab. Scrolling the page over the map stays as smooth as anywhere else: a click on the map ("Bấm để dùng bản đồ") lets you zoom and drag it, until the mouse leaves it. This works the same on Liên hệ when a map is pasted there. On phones the map sits under the address; printed pages show the address without the map. The draft privacy policy now says this page shows a Google map.

  ![Về MTG: the office address beside the Google map](docs/screenshots/1.4.0/about-map.jpg)

### Changed
- **Trang chủ, the top section:** the photo now fills the whole section behind the title, instead of sitting in a box next to it. A dark veil keeps the text easy to read over any picture uploaded in Admin → Cài đặt chung → Trang chủ. On the right of the photo, a glass panel shows how many projects, products and partners MTG has. The numbers are counted from the admin, so they stay up to date by themselves, and each one links to the page that shows them. As the page opens, the numbers count up from 0 over about two seconds, once. On phones, the three numbers sit in one row under the button.

  ![Trang chủ: the photo behind the title, the figures panel on the right](docs/screenshots/1.4.0/home-hero-background.jpg)
  ![Trang chủ on a phone, in dark mode](docs/screenshots/1.4.0/home-hero-phone-dark.jpg)
- **Trang chủ and Về MTG, Đối tác đồng hành:** the partner logos now sit in one line that slides slowly to the right by itself. After the last partner, the first one comes round again. The line stops while the mouse is over it or over the ‹ › buttons, which move it one partner at a time. It can also be dragged with the mouse or a finger. With "reduced motion" turned on, it slides at half speed. Về MTG shows the same sliding line.

  ![The partner logos in one sliding line, with the ‹ › buttons](docs/screenshots/1.4.0/home-partner-row.jpg)
- **The menu bar at the top is see-through:** on every page it is frosted glass, so the page shows softly through it while scrolling. On Trang chủ the photo reaches up behind the bar. While the photo is behind it, the bar is dark glass with white menu text; once you scroll past the photo, it turns into the light frosted bar. The phone menu (☰) still opens over the whole screen on a solid background.

## [1.3.3] - 2026-11-09 · `8b13b38`

### Added
- **Workshop trải nghiệm STEM, "Trải nghiệm STEM tại NIC":** a new photo gallery from the NIC STEM Expedition at the Vietnam National Innovation Center: students driving VEX IQ robots, trying VEX AIM and building electronic models with MTG's mentors. Six photos with captions in Vietnamese and English, under the existing workshop photos.

  ![The "Trải nghiệm STEM tại NIC" gallery on a phone](docs/screenshots/1.3.3/workshop-nic.jpg)

### Changed
- **Trang chủ picture:** the large picture next to the home page title is no longer empty. Until a picture is uploaded in Admin → Cài đặt chung → Trang chủ, the page shows a built-in photo of students driving VEX IQ robots, also used when the home page is shared on Facebook or Zalo. The admin tab shows this photo and says it can be replaced; removing an uploaded picture brings it back.

  ![Trang chủ with the VEX IQ photo next to the title](docs/screenshots/1.3.3/home-hero.jpg)
- **Several company phone numbers:** the phone box in Admin → Thông tin công ty can hold more than one number, separated by « - » (for example `0988460556 - 0333601279`). The footer, Liên hệ, Hỗ trợ and Quên mật khẩu show them side by side, and each number can be tapped to call it; Google's company card lists both. The company address, email and two phone numbers are now filled in.

  ![The footer's contact details on a phone, in dark mode](docs/screenshots/1.3.3/footer-contact.jpg)
- **How versions are made:** a finished change is now merged on its own; a version on GitHub is published only when asked for, and it can hold several merged changes.

## [1.3.2] - 2026-11-08 · `06603b5`

### Changed
- **Về MTG, "Ba lĩnh vực hoạt động":** the robots in the "Sản phẩm" card now come from Admin → Robot, in the same order, each linking to its own page, with a "Sắp ra mắt" label on the robots that are not ready yet. Renaming, reordering or adding a robot in the admin now changes Về MTG too.

  ![The "Sản phẩm" card on Về MTG on a phone, with the robot list and the "Sắp ra mắt" labels](docs/screenshots/1.3.2/about-robots.jpg)

## [1.3.1] - 2026-11-08 · `0e37714`

### Added
- **"Điều khoản sử dụng" (Terms of Use) page:** a new page at `/dieu-khoan-su-dung`, in Vietnamese and English, covering the use of the website, accounts, requests, intellectual property, liability and disputes. It is a draft to be checked (ideally with a lawyer) and can be edited in Admin → Thông tin công ty, like the Chính sách bảo mật. It is linked in the footer and listed for search engines.

  ![The Terms of Use page on a phone](docs/screenshots/1.3.1/terms-page.jpg)

- **Map on Liên hệ:** the map box in Admin → Thông tin công ty now takes the "Nhúng bản đồ" (Embed a map) code from Google Maps, and the Liên hệ page shows the map under the request form. Only Google Maps maps are accepted; anything else is refused with a note on how to copy the right code.
- **Business registration number:** new boxes in Admin → Thông tin công ty for the Mã số doanh nghiệp and where and when it was issued. Once filled in, it appears in the footer, on Về MTG, in Google's company information and in the privacy and terms texts.

### Changed
- **Sign-up and Google login:** the "Tôi đồng ý" tick on the sign-up page and the note under "Đăng nhập bằng Google" now name both the Điều khoản sử dụng and the Chính sách bảo mật. Request forms still ask only for the Chính sách bảo mật.

  ![The sign-up tick naming both pages, dark mode on a phone](docs/screenshots/1.3.1/signup-consent.jpg)

- **Launch guide:** `docs/LAUNCH.md` now lists the sample Zalo and Messenger details to replace and the content still to fill in before launch.

## [1.3.0] - 2026-11-05 · `735aab0`

### Added
- **"Quên mật khẩu" (forgotten password):** the login page now has a link for people who signed up with an email address. They receive a one-time link by email, valid for 60 minutes, and choose a new password. Until the website has an email account set up, the page asks them to contact MTG instead.

  ![The login page on a phone, with the "Quên mật khẩu?" link under the password box](docs/screenshots/1.3.0/login-forgot.jpg)

- **Launch guide:** `docs/LAUNCH.md` lists, in order, how to put the website on a live server, including moving the content and leaving sample data behind.
- **A new test campaign step:** the OWASP ZAP security scanner now also checks the admin pages, logged in as the owner, on a separate test copy of the website.

### Changed
- **Account safety:** changing or resetting a password now logs that account out on other devices, and joining an account through "Đăng nhập bằng Google" removes its old password. The person can set a new one in Hồ sơ.
- **Live server:** the website now warns in its log when an important live setting is missing, and it finishes the visits in progress before it stops or restarts. If two copies of the website run side by side, a settings change now reaches both within about a minute.
- **Updates:** the website now needs Node.js 20.19 or newer, and Express, Mongoose and SortableJS have been updated.

### Fixed
- **Limits on repeated requests:** the limits on emails and login attempts now also hold when many requests arrive at the same moment.
- **Hỗ trợ:** the help answers now give the correct password rule (8 characters) and point to the new "Quên mật khẩu" page.
- **Admin forms:** when two people save at the same moment, both saves now go through, and the later one wins. Partners saved at the same moment each get their own web address. A Hỗ trợ answer with no real text now gets a clear message, and unusual form values no longer end in a "failed" notice.

## [1.2.13] - 2026-11-03 · `3925790`

### Fixed
- **Page titles in Google:** a very long name, such as a long equipment name, is now shortened in the browser tab and in search results, so Google shows the title whole. The page heading and the Facebook / Zalo link preview keep the full name.
- **Page descriptions in Google:** a page whose own text is very short (under 50 characters) now uses its banner line or the site's general description, so search results and link previews always show a useful sentence.

## [1.2.12] - 2026-11-01 · `e57180b`

### Fixed
- On a phone, tabbing through an admin list (for example Đối tác) could leave a "Xoá" button hidden under the round "view on website" button at the bottom right. The page now scrolls the focused button clear of it, with room after the last row.

## [1.2.11] - 2026-11-01 · `041522b`

### Changed
- **Liên hệ:** the "Nhắn qua Zalo" and "Nhắn qua Messenger" buttons now sit below the request form, each with its Zalo or Messenger logo. The phone and email stay above the form.

  ![Liên hệ on a phone: the Zalo and Messenger buttons with their logos under the form](docs/screenshots/1.2.11/contact-chat.jpg)

## [1.2.10] - 2026-11-01 · `aba2038`

### Added
- **A second round of pre-launch checks with the official tools:** the OWASP ZAP security scanner, OWASP ASVS checks, the W3C HTML and CSS checkers (run on this computer, nothing sent out), the WCAG 2.2 accessibility rules that need a real browser, and a page-by-page search-engine check. They run in the test campaign (`npm run qa`) against its own copy of the site; the fixes they led to are in 1.2.6–1.2.9. Nothing changes on the website.

## [1.2.9] - 2026-11-01 · `98e3054`

### Added
- **Company card and page paths for Google:** Trang chủ now tells search engines the company's name, logo, address, phone, email and Zalo / Facebook links (from Admin → Thông tin công ty), and every other page its place on the site ("Trang chủ › Giải pháp › Dự án tham khảo › …"). Google can then show a company card and the page path in its results. After launch, Google's Rich Results Test shows what it reads.

## [1.2.8] - 2026-11-01 · `167378b`

### Fixed
- Four small HTML mistakes found by the official W3C checker are corrected: the zoomable photos on the Giải pháp pages, the password "eye" button, the photo box in Admin → Người dùng, and a heading level in Thông tin công ty. Nothing looks different; screen readers and older browsers get cleaner pages.

## [1.2.7] - 2026-11-01 · `54f333d`

### Changed
- **Reordering in the admin without dragging:** every list that can be dragged into order (Sản phẩm, Dự án, Đối tác, Tin tức, Dịch vụ, Hỗ trợ), the cards in the service editor and the photos of a product, project or service now also have small ↑ ↓ (or ← →) buttons, so the order can be changed with a tap on a phone or tablet, or with the keyboard. The service editor's cards had no keyboard way before.

  ![Admin → Dự án tham khảo with the ↑ ↓ buttons beside each row's drag handle](docs/screenshots/1.2.7/admin-move-buttons.jpg)

### Fixed
- Tabbing down the admin menu on a short screen, the last items ("Đối tác đồng hành", "Hỗ trợ") were hidden under the VI / EN switch at the bottom; the menu now scrolls them into view.

## [1.2.6] - 2026-11-01 · `519eea8`

### Security
- Every form on the website (requests, profile, log out, all admin saves) now only accepts what is sent from the website itself. A form sent from another website gets a short explanation instead. Visitors using the site normally see no change.

## [1.2.5] - 2026-11-01 · `2430157`

### Fixed
- One automatic check of the admin overview's line chart sometimes failed although the chart was working correctly (it measured the gaps between the dots instead of the drawing speed). It now checks the speed, and still fails if the chart stops slowing down as designed. Nothing changes on the website.

## [1.2.4] - 2026-11-01 · `53a8261`

### Fixed
- Switching between Vietnamese and English and then clicking a link before the fade was over sometimes left an error in the browser's console ("Transition was aborted"). The fade is now ended the proper way, so nothing is reported. Visitors see the same fades as before.

## [1.2.3] - 2026-11-01 · `d17a307`

### Changed
- **Two-step login says when a clock is wrong:** when a staff member types the code from their authenticator app but the website's computer and the phone show different times, the code is still refused, but the page now says the clocks differ by about how many seconds and what to do ("Đặt giờ tự động" on the phone, or fix the server's clock). Before, it only said "Mã không đúng". Each case is also written in Admin → Nhật ký lỗi, so a wrong server clock is noticed. It still counts as a wrong attempt.
- **"Không nhập được mã?" on the two-step code page:** a short guide under the code box, which opens by itself after two refused codes (or at once when the clocks differ or after too many tries). It covers: the code shown now, the phone's automatic time, the right MTG entry in the app (old ones from an earlier setup give wrong codes), a backup code, and who can help when the phone and the backup codes are lost: an admin asks an owner for "Đặt lại 2 bước", and an owner asks the website's technical person.

## [1.2.2] - 2026-11-01 · `fcb216f`

### Changed
- **Trang chủ answers faster when many people visit at once:** on the live server, the home page keeps its projects, robots, partners and services in memory for one minute instead of reading them from the database on every view. Any save in the admin shows on the website at once. The time can be changed with `HOME_CACHE_SECONDS` (see `.env.example`).
- **Smaller scripts:** the website's and the admin's scripts are now sent minified, about half their size. A first visit downloads about 12 KB less on the website and 10 KB less in the admin. If minifying ever fails, the original script is sent, so pages keep working.

## [1.2.1] - 2026-10-31 · `a930a53`

### Security
- **Two-step login for owners and admins:** after the password (or "Đăng nhập bằng Google"), staff now also type a 6-digit code from an authenticator app on their phone (Google Authenticator or Microsoft Authenticator). The first time, the site shows a QR code to scan, then 10 one-time backup codes to download or print for days without the phone. Staff already logged in are asked for it the next time they open Quản trị. Customers see no change.

  ![Setting up two-step login on a phone (test account)](docs/screenshots/1.2.1/two-step-setup.jpg)
  ![The backup codes, shown once (test account)](docs/screenshots/1.2.1/two-step-codes.jpg)
- **Hồ sơ → "Đăng nhập 2 bước"** (staff): make new backup codes, or move to a new phone; both ask for a current code first.
- **"Đặt lại 2 bước"** in Admin → Người dùng: an owner can reset an admin who lost their phone and backup codes. The admin is logged out and scans a new QR code at the next login. Taking away the admin role also removes it.
- Five wrong codes in a row pause that account's code step for 15 minutes, and a code that was just used can't be used again.

## [1.2.0] - 2026-10-30 · `1585e6e`

### Added
- **Requests without an account:** Liên hệ, the robot pages and the Dịch vụ pages now take a request from anyone, with just a name, a phone number or email and a message. A short line above the form offers to log in instead, which fills the form in and brings the visitor back to it. Without an account one internet address can send 5 requests an hour, and requests filled in by robots are quietly dropped.
- **Email to staff for each new request:** in Admin → Cài đặt chung → "Email thông báo", type the addresses that should get each new request (up to 10). The email holds the whole request, and pressing "Reply" answers the sender. Staff also get an email when a customer changes a sent request.
- **Confirmation email to the sender:** whoever gives an email gets a short "MTG đã nhận được yêu cầu tư vấn của bạn" in Vietnamese or English, with the company's phone and email. It never repeats what was typed into the form, so nobody can use it to send their own words to a stranger, and one address gets at most 3 a day.
- **Zalo / Messenger button:** a round button at the bottom right of every page opens Zalo or Messenger, each shown with its own logo. Enter the Zalo number and the Facebook page in Admin → Thông tin công ty. The same links are shown on Liên hệ and in the footer, and with neither filled in there is no button.

  ![The Zalo / Messenger menu at the bottom right](docs/screenshots/1.2.0/chat-menu.jpg)
- **"Lượt xem trang" on Tổng quan:** the website now counts its own page views per day, with no cookies, no outside company and nothing about the visitor. The admin overview shows the last 30 days, the most viewed pages, and which pages bring requests, with "per 100 views", the number to compare in A/B tests. The counts are deleted after 24 months, like requests, and the draft privacy policy now explains this.

  ![Tổng quan: "Lượt xem trang" (test numbers)](docs/screenshots/1.2.0/page-views.jpg)
- **"Nhật ký lỗi" in the admin:** every server error is now saved, once per kind of error, with how often it happened, the page and the time (kept 90 days, without form contents, cookies or emails). A red count in the admin menu and a notice on Tổng quan show new ones, with "Đã xem" and "Xoá". With `ALERT_EMAIL_TO` and an email account set on the server (see `.env.example`), an alert email goes out at most once an hour per kind of error.
- **Printing:** a printed page now holds only the content: the logo at the top, no menu, buttons or theme switch, black text on white paper even from dark mode, web addresses written after outside links, pictures kept whole, and a footer with just the company and its contacts. A Giải pháp page prints whole: every folded section opens and every photo tab is shown.

  ![Về MTG on paper](docs/screenshots/1.2.0/print-ve-mtg.jpg)

### Fixed
- Keyboard users now see the blue focus ring on form fields (website and admin), around the search boxes, around partner logos and on videos.
- Screen readers announced the last column of the admin lists (the Sửa / Xoá buttons) and the drag column without a name; they are now read as "Thao tác" and "Thứ tự".
- A form sent completely empty (as spam robots do) showed the error page and filled Nhật ký lỗi; it now gets the normal "please fill in" answer.
- Admin → Tổng quan no longer scrolls sideways on phones: the "Lượt xem trang" lists now fit the screen, even with long page addresses.
- The phone menu (☰) now works by keyboard: Esc closes it, Tab stays inside the menu instead of slipping onto the page behind, and screen readers hear whether it is open.
- The website and the admin now have a tab icon: the MTG letters, also used when a phone saves the site to its home screen.
- Screen readers now hear headings in order on every page, a card's picture no longer repeats the card's title, and the pie charts on Tổng quan are read as one picture with a summary (the groups that open their own chart are real buttons in the legend). Nothing changes on screen.
- Signing up twice at the same moment with one email showed the error page; it now shows "Email này đã được đăng ký" like the normal check.
- Projects with the same name (for example several "Phòng STEM INNOVATION" rooms) now have different page titles, with the school added, so Google and Facebook/Zalo previews tell them apart.
- The request lists and Tổng quan stay fast as the number of requests grows: the database now keeps indexes for them.

### Security
- **Requests without an account are guarded against spam robots:** a hidden box that only robots fill in (their requests are quietly dropped), at most 5 requests an hour from one internet address, and at most 3 confirmation emails a day to one address. The confirmation email never repeats what was typed into the form, so it can't be used to send messages to strangers.
- **Stronger passwords:** new passwords need at least 8 characters and may not be one of the most used passwords (such as "12345678" or "matkhau123"), one repeated character or a plain run like "abcdefgh". This applies to sign-up, "Đổi mật khẩu" and a Google account's first password; existing passwords keep working.
- **Server errors are recorded safely:** Nhật ký lỗi keeps the technical details for the team, never form contents, cookies or email addresses, and customers can't open it.
- **Robust forms:** a form sent completely empty, or far too big, gets a normal answer instead of an error.
- **Up-to-date packages:** body-parser, multer and qs were updated to versions without known problems.

## [1.1.1] - 2026-10-24 · `5a73553`

### Added
- **"Hỗ trợ" (Help) page** at `/ho-tro`, in Vietnamese and English: 21 ready-written questions and answers on using the website, in five groups (Tài khoản, Gửi yêu cầu, Sản phẩm & giải pháp, Quyền riêng tư & dữ liệu, Sử dụng website). It has a search box (accents optional), a tile for each group, answers that slide open, and a "Vẫn cần hỗ trợ?" band with the company's phone, email and a "Gửi yêu cầu" button. It is linked in the footer and the account menu, and short "need help?" lines lead to the right group from the login and sign-up pages, every request form, "Yêu cầu của tôi" and Hồ sơ.
  ![The Hỗ trợ page](docs/screenshots/1.1.1/help-page.jpg)
- **Admin → Hỗ trợ:** one tab per group, like the school levels of Dự án tham khảo. Staff can add, edit, hide, delete and drag questions into order within their group, and search through all of them. After saving, the list opens on that question's tab. The line under the page title is set in Cài đặt chung, and the overview counts the questions.
  ![Admin → Hỗ trợ, one group's tab](docs/screenshots/1.1.1/help-admin-tabs.jpg)
- **Link previews and page descriptions:** every public page now gives Google a short description and its Vietnamese/English twin, and a link pasted into Facebook or Zalo shows a picture, the title and a summary (the page's own photo, or a new MTG share picture). Login, account and error pages are kept out of search results.
- **Photos dragged into order** in the Robot, Thiết bị, Dự án and Dịch vụ editors: drag a photo itself (or use the arrow keys) and the new order is kept when you save. On the Giải pháp page editors, photos and videos are dragged by their picture too.
- **"Người đăng" on Tin tức (admin):** the news list shows who put each article up, with their role. Only an owner can change it.

### Changed
- **Request messages stop at 3,000 characters**, with a live counter under the box ("12/3000"), on every request form and when changing a sent request. A longer message is refused with a short note and the typed text is kept.

### Fixed
- A form too big for the website showed the general "Đã có lỗi xảy ra" page; it now shows "Nội dung gửi quá dài" with a "← Quay lại" button that returns to the form with the text still in it.
- Screen readers announced the Trang chủ "Lĩnh vực hoạt động" slider without its list ("list, 7 items"); it is read as a list again.
- Clicking a link right after switching VI/EN, while the fade was still running, left a warning in the browser; the fade now ends cleanly.

## [1.1.0] - 2026-10-23 · `f8e8503`

With this version, every security, critical and major problem found by the pre-launch test is fixed (the security fixes came in 1.0.14). Only small items remain.

### Added
- **"Chính sách bảo mật" page** (Vietnamese and English), written for Decree 13/2023 on personal data: what is collected, why, who sees it, how long it is kept and your rights. Staff can edit it in Admin → Thông tin công ty. It is linked in the footer and listed for search engines.
  ![The Chính sách bảo mật page](docs/screenshots/1.1.0/privacy-page.jpg)
- **"Tôi đồng ý với Chính sách bảo mật" tick**, required on sign-up and on every request form; the time of consent is saved with the account or request. Under "Đăng nhập bằng Google", a line says that continuing means agreeing.
  ![The consent tick on the request form](docs/screenshots/1.1.0/consent-tick.jpg)
- **"Dữ liệu của bạn" on Hồ sơ:** "Tải dữ liệu của tôi" downloads a copy of everything the website stores about you (your account and the requests you sent). "Xóa tài khoản" deletes the account, its photo, its requests and its logins on every device, after you type your password (or your email, for a Google account). Staff accounts are deleted by an owner in Admin → Người dùng.
  ![Xóa tài khoản asks for the password first](docs/screenshots/1.1.0/account-delete-confirm.jpg)
- **Old requests are deleted automatically** 24 months after their last change, as the policy says. Admin → Yêu cầu shows this rule.

### Changed
- **Light ↔ dark now fades** softly instead of jumping, on the website and in the admin (shorter when the device asks for less motion). The account menu stays open while you switch.
- **VI ↔ EN now fades** from one language to the other and keeps your place on the page (Chrome, Edge and Safari; Firefox reloads as before, still keeping your place).
- Personal photos stored on Cloudinary are now deleted too when the photo or the account is removed.

### Fixed
- On iPhone, iPad and Mac (Safari), buttons and form fields showed in Times instead of the site font.
- Screen readers could not name the fields of the request forms and of Hồ sơ; every field is now connected to its label, and clicking a label puts the cursor in its box.

## [1.0.14] - 2026-10-22 · `f84e03b`

### Added
- **"Website đang tạm gián đoạn" page:** if the database stops, every page answers within a second with a short notice instead of hanging for 30 seconds, and the website comes back by itself a few seconds after the database returns.

  ![The "Website đang tạm gián đoạn" page](docs/screenshots/1.0.14/db-down.jpg)
- **Search engines:** `/sitemap.xml` lists every public page in Vietnamese and English (projects, equipment, news, services and partners included, and kept up to date as content changes), and `/robots.txt` keeps search engines out of the admin and account pages. On the live server, set `SITE_URL` to the website's address (see `.env.example`).
- **Người dùng (admin): "Tìm theo"** Tên, Email or Ngày tham gia (DD/MM/YYYY). The list is then sorted by that field. Without a search, owners come first, then the newest accounts.

  ![Người dùng searched by email](docs/screenshots/1.0.14/users-search.jpg)
- **Wrong-password limit:** after 5 wrong passwords in 15 minutes an account waits 15 minutes, and the visitor sees "Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút."
- **More testing:** unit tests, and a real-world test campaign (`npm run qa`: busy days, sudden rushes, a 4-hour day, database outage, accessibility, Chrome/Firefox/Safari engines, printing, page speed) that runs on its own copy of the data.

### Changed
- **Faster, especially on phones:** pages and styles are sent compressed, the styles come as one file, the Be Vietnam Pro font is served by the website itself (no connection to Google Fonts), photos come as lighter WebP copies sized for the screen, the first pictures of a page load first, the logo is sent resized, and browsers keep styles, scripts and pictures instead of fetching them again. Phone speed scores are now 89–97 (Trang chủ was 78) and pages weigh 0.2–0.7 MB instead of 2–3.5 MB.
- **Safer to put online:** browser security protections on every page and file; logins work behind the host's HTTPS (`TRUST_PROXY=1` and `SESSION_COOKIE_SECURE=true` on the live server); the live server refuses to start without a strong `SESSION_SECRET`; the Cloudinary packages are updated, with no known flaws left in the packages the website uses.
- **Easier to read:** the "Hoàn tất" tag and the count in an active filter chip are slightly darker, and in dark mode the "Đăng ký" / "Đăng nhập" links in the login notice are underlined.

### Fixed
- **Long account names on small phones:** a long name in the account button pushed pages 10–15 px wider than a 360 px screen, so they could be dragged sideways. The name now ends in "…" (the full name shows on hover).

  ![A long account name on a 360 px phone](docs/screenshots/1.0.14/long-name-phone.jpg)

## [1.0.13] - 2026-10-20 · `1ac0010`

### Changed
Movement everywhere below works in Chrome, Edge, Opera, Cốc Cốc and Firefox. With "reduced motion" turned on in the computer's settings it is still there, only quicker. If a page is in a background tab, any movement simply jumps to its end, so nothing is left half open.

- **Header menus:** "Robotics thông minh", "Giải pháp", "Dịch vụ" and the account menu fade and slide in, and fade back out when the mouse leaves. They wait a moment before closing, so a slanted mouse path onto the links doesn't shut them. The ▾ turns over while a menu is open, hover colours fade, and on phones the ☰ menu slides open and shut. Esc still closes a menu at once.

  ![The "Giải pháp" menu open](docs/screenshots/1.0.13/nav-menu.jpg)

  ![The account menu open](docs/screenshots/1.0.13/account-menu.jpg)
- **Choice boxes in the request forms** (Liên hệ, Tư vấn du học, Phân phối sản phẩm công nghệ, robot pages: "Bạn quan tâm đến", "Gói dịch vụ" and the service's own questions): the list slides open under the box in every browser, groups have small headings, and ✓ marks the choice. The keyboard works as before (↑/↓, Enter, Esc, typing a letter), and requests are saved exactly as before.

  ![The "Bạn quan tâm đến" list open](docs/screenshots/1.0.13/choice-box.jpg)
- **Folds slide open and shut:** "Các căn cứ và tiêu chuẩn khi xây dựng phòng Lab STEM" (STEM Lab page) and the questions on the Dịch vụ pages, like "Xem chi tiết" already did.

  ![The "Các căn cứ và tiêu chuẩn" fold open](docs/screenshots/1.0.13/fold.jpg)
- **Tabs fade in:** on Thiết bị, học liệu, Robot STEM a part's cards come in one after another; on "Mẫu thiết kế phân khu theo cấp học" the drawing and then its description. Typing a search still shows results at once.

  ![Thiết bị, học liệu, Robot STEM after switching part](docs/screenshots/1.0.13/equipment-tab.jpg)
- **Admin lists:** the filter buttons on Thiết bị, Dự án tham khảo, Yêu cầu tư vấn and Người dùng fade the matching rows in, one after another, and so do the request status buttons (Tất cả / Mới / Đã liên hệ / Hoàn tất).

  ![Admin → Thiết bị with "Phần I" chosen](docs/screenshots/1.0.13/admin-filter.jpg)
- **Admin Giải pháp page editors** (Tư vấn, thiết kế & triển khai, Workshop, Đào tạo, Tập huấn): sections and the cards inside them slide open while the open one slides shut; a click during the slide turns it around, and an opened section that ends up off screen is scrolled into view smoothly once the slide ends.

  ![Admin page editor with a section and a card open](docs/screenshots/1.0.13/admin-page-editor.jpg)
- **Cài đặt chung:** the tabs fade in, and in "Banner các trang" opening one banner slides it open while the other slides shut.

  ![Cài đặt chung → Banner các trang with a banner open](docs/screenshots/1.0.13/admin-banners.jpg)

## [1.0.12] - 2026-10-19 · `f4a9b6b`

### Changed
- **Admin menu on phones and narrow windows** (960 px wide or less): instead of a strip that scrolled sideways across the top, the menu is hidden and a round **☰** button above the page title slides it in from the left. It has the logo, every section, the VI/EN switch and the light/dark switch; **×**, a tap on the darkened page beside it or Esc closes it, and it opens scrolled to the current page. Wide screens keep the menu on the left as before.

  ![Admin overview on a phone, menu closed](docs/screenshots/1.0.12/admin-menu-closed.jpg)

  ![The menu slid in from the left](docs/screenshots/1.0.12/admin-menu-open.jpg)
- **"Yêu cầu theo lĩnh vực"** on the admin overview lists the areas in the same order as the admin menu (Sản phẩm robot, the Giải pháp pages, the services, then Khác) instead of ranking them by count, so each area keeps its place. The bars still compare the areas.

  ![Requests by area, in menu order](docs/screenshots/1.0.12/requests-by-area.jpg)
- **README:** explains the ☰ admin menu on phones.

### Fixed
- The admin overview on phones could be pushed a little sideways: a hidden table that screen readers use stuck out past the screen edge.
- With the keyboard, moving onto a month of "Yêu cầu theo tháng" could show its tooltip only for an instant when the page scrolled; it now stays and follows the column.

## [1.0.11] - 2026-10-19 · `c038453`

### Changed
- **README:** the guide (English and Tiếng Việt) and its screenshots now match the current website. It adds the Giải pháp section menu, the STEM Lab sample rooms with "Xem ảnh lớn", the "Thiết kế 3D" pictures, the equipment page's tabs and topic search, the light/dark switch and the dashboard charts, with new pictures of the STEM Lab and equipment pages.

### Fixed
- **The MTG logo was missing for visitors who were not logged in**: the menu, the light/dark switch and the "Đăng nhập" / "Đăng ký" buttons left it no room, so it shrank to nothing. It now always shows at full size. To make room, the menu is a little tighter on wide screens, it moves into the ☰ button below 1241 px wide (as on smaller screens before), and on phones "Đăng ký" is reached from the login page.

  ![Header with the logo, logged out](docs/screenshots/1.0.11/header-logo.jpg)

  ![Phone header with the logo, logged out](docs/screenshots/1.0.11/header-logo-phone.jpg)

## [1.0.10] - 2026-10-19 · `a81997e`

### Added
- **"Xem ảnh lớn" on "Mẫu thiết kế phân khu theo cấp học"** (STEM Lab page): the whole room drawing opens in a box in the middle of the page, with "← Quay lại"; Esc, a click outside or the browser's Back button also close it. It works in Chrome, Edge, Opera, Firefox and Cốc Cốc; if an ad-blocking extension hides the box, the picture opens on its own instead, and Back returns to the page.

  ![The "Xem ảnh lớn" box](docs/screenshots/1.0.10/image-box.jpg)
- **"Thiết kế 3D" pictures** (STEM Lab page): under the mouse a picture lifts slightly, zooms in gently and shows an expand icon (on phones the icon is always shown); a click or tap opens it larger in the same box, with its caption as the title.

  ![The "Thiết kế 3D" pictures, the second one under the mouse](docs/screenshots/1.0.10/3d-hover.jpg)
- **Equipment search** (on the STEM equipment page and in Admin → Sản phẩm) also finds items by the topic of their sub-list, e.g. "rô bốt" finds the items under "Lập trình & Rô-bốt giáo dục".

### Changed
- **"Mẫu thiết kế phân khu theo cấp học"**: each school level shows its room drawing on the left and its description on the right, as a short list of the room's areas (one under the other on phones). Mầm non and THCS get a fuller description, like Tiểu học and THPT.

  ![Room drawing and description side by side](docs/screenshots/1.0.10/sample-layouts.jpg)
- **"Xem chi tiết"** on cards opens and closes smoothly instead of jumping.

## [1.0.9] - 2026-10-18 · `d318fe6`

### Added
- **Log in with Google:** a "Đăng nhập bằng Google" button on the login and sign-up pages, shown once Google keys are set in `.env` (steps in the README). Name, email and photo come from the Google account at each Google login; an existing account with the same email is joined, keeping its role and requests. A Google-only account can set a password later in Profile.
- **"Đăng nhập thành công" notice** after logging in (password or Google): it slides in under the header and slides back out after a few seconds, or with ×; it stays while the pointer is on it.
- **Profile photo "Xóa ảnh" button** (asks first): the two letters of the name come back; a deleted Google photo doesn't return at the next Google login.
- **Changing a sent request:** in "Yêu cầu của tôi", requests that are still "Mới" have a "Sửa" button that opens the request form filled in; once staff act on a request it is locked ("Đang xử lý" / "Đã xử lý"). Staff see "Đã sửa lúc …" on changed requests.
- **Thank-you card after sending a request**, with "← Quay lại biểu mẫu" and "Xem yêu cầu của tôi"; reloading it no longer sends the request twice.
- **Requests need an account:** a logged-out visitor is taken to the login page ("Xin hãy đăng nhập để yêu cầu tư vấn"); the robot and service pages show a login box instead of the form. Logged-in forms start from the profile (name, email, phone, organisation), still editable.
- **Robot requests record the robot**, shown under "Quan tâm" in the admin request list and in "Yêu cầu của tôi".
- **Dashboard:**
  - "Yêu cầu theo tháng": each month's column is split into Mới / Đã liên hệ / Hoàn tất, with a key below; the line joins each month's total.
  - A **"Tỉ lệ" panel with two tabs**: "Theo mục quan tâm" (Giải pháp STEM, Sản phẩm, Dịch vụ, Khác; click a group to open its own pie, with a way back) and "Thiết bị, học liệu, Robot STEM" (the catalogue by part).
- **Admin → Người dùng:** filter buttons by role (Chủ sở hữu / Quản trị viên / Khách hàng) with counts, and a search by name, email or organisation; profile photos show as small pictures that open larger.
- **Admin searches:** robots, and consultation requests with category chips.
- **Cài đặt chung → "Khôi phục"** tab: put chosen Giải pháp pages back to their default content, with checkboxes per page.
- **Tập huấn page:** a "Khám phá VEX Robotics" button to the VEX Robotics website; the number cards light up on hover.
- **Sign-up checks:** name required, a valid email, matching passwords, at least 6 characters (counted while typing); phone and school are optional. After signing up the login page opens with the email filled in, and every role lands on Trang chủ after logging in.

### Changed
- **Giải pháp page editors:** an outline of sections with one item open at a time, Vietnamese and English side by side, move up/down, "Hoàn tác" after removing, and a warning before leaving unsaved changes. Button links and display options are left to the developer.
- **"Ảnh & video" in the editors:** one numbered row per photo with its caption in both languages; the "Hiện trọn ảnh" box is gone.
- **Page banners** (Cài đặt chung): edited per page with a preview.
- **"Bạn quan tâm đến"** in the request form is grouped (Giải pháp STEM / Sản phẩm / Dịch vụ / Khác) with the full list of choices; each Giải pháp page's button picks its own choice.
- **Giải pháp pages:** the section menu appears after scrolling past the banner, numbered, with reading progress; the step trail moves slower and reacts to the pointer; switching VI/EN keeps the reading position.
- **Admin notifications** slide in from the right and back out off the screen (on phones from and to the bottom), also with "reduced motion" on, and stay while the pointer is on them.

### Removed
- The row of two buttons under the key numbers on the "Tư vấn, thiết kế và triển khai phòng Lab STEM" page (the closing sections already lead there).
- The status pie on the dashboard (the monthly columns now show the statuses).

## [1.0.8] - 2026-10-17 · `e9d6d72`

### Added
- **Automatic tests** (`npm test`): one command checks the whole website and admin area in a real browser and prints only what fails. Test data is temporary and removed afterwards.
- **Release script** (`npm run release`): one command dates the changelog, makes the commit and the version tag, and publishes the GitHub Release with the full changelog.
- `CLAUDE.md`: working notes for Claude (how the project is built and run, tests, the release routine).

### Changed
- The site's styles are split into six files by area (base, layout, shared parts, home page, content pages, admin). Public pages no longer load the admin styles. Every page looks exactly as before.
- `package.json` now shows the current version number.

## [1.0.7] - 2026-10-16 · `fa0ff18`

### Added
- Version tags (v1.0.0–v1.0.7) and a GitHub Release for every version, with the notes from this file.

### Changed
- The README links to the changelog and the Releases page right at the top.

## [1.0.6] - 2026-10-16 · `fab5e7d`

### Added
- **Partner pages** (`/doi-tac/<name>`): each partner logo opens its own page with a description (VI/EN), a "Visit website" button and contact details (emails and phone numbers are clickable). The admin partner form gains description, contacts, website and page-address fields. Seven partners are loaded with logos, descriptions and contacts.
- **Dashboard charts:** "Requests per month" combines bars (received) with a line (completed), with a glow on the hovered month; "Processing status" is a pie with a radial sweep when the page opens and slices that slide out on hover; the category bars and the pie are linked to their legends.
- **Consultation requests:** a **Delete** button on each request, with a confirmation dialog; the status filter is kept after deleting.
- **Admin filters and searches:**
  - *Equipment, materials & STEM robots*: filter chips per part (Phần I–IV) that work together with the name search; drag-sorting pauses while filtering; the filter and search survive going back from an edit page.
  - *Reference projects*: search by school name (and place), school-level chips and a level column.
  - *News*: search by title (VI/EN) with matches highlighted.
- **School levels for reference projects** (THCS / THPT / Đại học / Khác): detected from the school name, or chosen in the project form.
- **Public pages:**
  - *Equipment page*: one tab per part with item counts, plus a search across all parts (accents not needed).
  - *Reference projects*: sections per school level (THCS, THPT, Đại học, and "Khác" when used) and a search by school name.
  - *News*: search by title and article text.
  - *Process steps* on the Solutions pages are drawn as a numbered trail that fills in as it scrolls into view.
- **STEM Lab page:** key facts at the top, a sticky jump menu that marks the section being read, picture tabs for the sample rooms (Mầm non / Tiểu học / THCS / THPT), a folded legal-basis panel and short zone cards with "Xem chi tiết".
- **Page editor (Admin → Giải pháp):** a "Display" option per section (*folded under its title*, *short cards*, *tabs* for photos) and an optional short name for the jump menu.
- **"Khám phá thêm" closing section** on all six Solutions pages: link cards to the other Solutions pages and a blue consultation band (a page's own closing buttons, such as "Đăng ký workshop", feed into it).
- **Services landing page** (`/dich-vu`): one card per service and the consultation band.
- **Menu:** clicking *Smart Robotics*, *Solutions* or *Services* opens its overview page; hovering still opens the dropdown.
- **Watch-only videos:** play/pause, time bar, volume and fullscreen only; no download button, playback speed, picture-in-picture, casting or right-click "Save video as"; opening a video file directly in a tab is refused.
- `CHANGELOG.md` (this file).

### Changed
- **STEM Lab page restructured** to be easier to read: long paragraphs became short bullet lists, with every fact kept.
- **Dashboard animations:** the pie sweep takes 1 second with a smooth ease and a gentle fade/grow; the line draws quickly at first and slows towards the latest month (1.6 s), each dot popping as the line reaches it. Both play the same on every device.
- **Dashboard:** the chart legend sits under the chart, centred; chart highlights follow the mouse only (a click no longer locks a column, slice or row); the "Khách hàng" tile no longer counts administrators.
- **Home "What We Do":** the two service cards are merged into one "Dịch vụ" card (7 areas instead of 8).
- **Partner logos:** white tiles, at most 6 per row (extra logos start a new, centred row; 4 per row on tablets, 3 on phones); on hover a tile floats up with a blue glow around it.
- **Project cards** lead with the school name (the project names are much alike).
- Admin list search texts are now specific to each list.

### Fixed
- The admin side menu keeps its scroll position when moving between pages.
- The "Sắp ra mắt" (coming soon) overlay on robot cards was invisible in dark mode; it is now a light frosted layer with a clear badge.
- News cards showed the Vietnamese title on the English site.
- Opening "Xem chi tiết" on one zone card stretched the card next to it.
- The jump menu covered the top few pixels of the section it scrolled to.

## [1.0.5] - 2026-10-15 · `5947ac7`

### Added
- **Show/hide password** (eye button) on all six password boxes (login, register, profile); keyboard accessible; boxes go back to hidden when the form is sent and when returning via back/forward.

### Changed
- Login, register and profile forms give browsers the right hints, so a saved password can be filled into "Mật khẩu hiện tại" (passwords stay hashed).
- Form labels are linked to their inputs.

## [1.0.4] - 2026-10-14 · `300b9eb`

### Removed
- Unused README screenshot (`solution-workshop`, EN and VI).

## [1.0.3] - 2026-10-14 · `37320cd`

### Changed
- **README rewritten for business users:** "In short", an "I want to…" task table, short visitor and staff guides with four screenshots, and folded "More details" / installation boxes; no technical terms outside the IT box. It covers the home slider, Solutions page, hover menus and profile role.
- About 1,500 words instead of 5,000.

### Removed
- Screenshots no longer used by the README.

## [1.0.2] - 2026-10-14 · `96d4df2`

### Added
- **Home "Lĩnh vực hoạt động" slider:** eight business-area cards (3½ in view) with smooth sliding by mouse wheel, drag, keyboard and arrow buttons, settling on card edges; the wheel over the cards never scrolls the page.
- Pages opened from a slider card show "← Về trang chủ", returning to the slider where it was.
- **Solutions landing page** (`/giai-phap`) with the six solution cards, linked from the footer; its banner line is editable in General settings.
- The profile page shows the account role (view only).

### Changed
- Header dropdown menus open on hover only; a click no longer pins them open. Keyboard access is kept (Tab / Esc).
- README screenshots refreshed.

## [1.0.1] - 2026-10-14 · `f0c9bf0`

### Added
- **README** (English, then Vietnamese): overview, features, user guide for visitors and admin staff, local installation, configuration and admin account setup, with screenshots.
- **LICENSE:** proprietary, all rights reserved (`package.json` marked `UNLICENSED`).

### Removed
- `SETUP_GUIDE.txt` (replaced by the README).

## [1.0.0] - 2026-10-14 · `0daaa91`

First release of the MTGlobal website: Node.js / Express, EJS templates and MongoDB, in Vietnamese and English.

### Added
- **Public website:**
  - Home page with hero, business areas, smart-robot products, featured projects and partners.
  - *Smart Robotics*: product list and product pages (photos, videos, specifications, "coming soon" products, quote request).
  - *Solutions*: STEM Lab consulting, Workshops, Training and Training & rollout pages; STEM equipment catalogue (VEX Robotics ecosystem) with item pages; reference projects.
  - *Services*: study-abroad consulting and technology distribution pages with packages and their own request questions.
  - News, About (with partners), Contact and consultation request forms.
  - Accounts: register, log in, profile (avatar, bio, password change) and "My requests" with status.
  - Light / dark theme and VI / EN language switch.
- **Admin area:**
  - Dashboard with key figures and recent requests.
  - Robot products and STEM equipment (separate lists, name search for equipment), reference projects, services, partners and news, all with drag-and-drop ordering.
  - Editable Solutions pages built from blocks (text, cards, steps, photos & videos, numbers, buttons), with "restore default content".
  - Consultation requests with statuses *New → Contacted → Completed*.
  - Users and roles (Owner / Administrator / Customer).
  - General settings (logo, home hero, page banners) and company info; separate admin language.
- Setup and data scripts (seed data, make an admin, STEM equipment data).
