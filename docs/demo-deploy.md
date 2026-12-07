# A demo copy of the website for customers

A second copy of the website on the internet, to show customers. It runs for free on three services:

| Service | Holds | Free plan |
|---|---|---|
| **Render** (render.com) | the website itself | sleeps after 15 minutes without visitors; the next visit waits about a minute while it wakes |
| **MongoDB Atlas** (mongodb.com/atlas) | the content, accounts and requests | 512 MB (the content uses under 1 MB); paused after 30 days with no visits at all, resumed with one click |
| **Cloudinary** (cloudinary.com) | the photos and videos uploaded in the admin | enough for this site |

The demo:
- shows the same pages and content as this computer, without any real accounts, customer requests or visit counts;
- is hidden from Google (`HIDE_FROM_SEARCH=1`), so it never competes with the real website;
- sends no emails (no email account is set), and has no "Đăng nhập bằng Google" button;
- shows the latest **released** version: Render takes the code from GitHub's `main`, which moves only at a release.

It takes about an hour the first time. Steps 1–3 are accounts only you can make; Claude can do steps 4–6 with you.

## 1. MongoDB Atlas: the database

1. Sign up at **cloud.mongodb.com** (Google sign-in is fine).
2. **Create a cluster** → choose **Free**. Provider AWS, region **Singapore (ap-southeast-1)**. Name: `mtglobal-demo`.
3. **Database Access** → **Add New Database User** → a name such as `mtg-demo` and **Autogenerate Secure Password**. Copy the password somewhere safe. Role: **Read and write to any database**.
4. **Network Access** → **Add IP Address** → **Allow access from anywhere** → Confirm. (Render's free plan has no fixed address, so the database must accept it from any address; the long password above is what protects it.)
5. **Database** → **Connect** → **Drivers** → copy the address. It looks like
   `mongodb+srv://mtg-demo:<db_password>@mtglobal-demo.xxxxx.mongodb.net/?retryWrites=true&w=majority&appName=mtglobal-demo`
6. In that address, put the password in place of `<db_password>`, and add **`mtglobal_demo`** after `.mongodb.net/`:
   `mongodb+srv://mtg-demo:PASSWORD@mtglobal-demo.xxxxx.mongodb.net/mtglobal_demo?retryWrites=true&w=majority&appName=mtglobal-demo`
   This is the demo's **MONGO_URI**.

## 2. Cloudinary: photos and videos

1. Sign up at **cloudinary.com** with a new account just for the demo (so the demo never touches the real website's photos later).
2. On the **Dashboard** (or Settings → API Keys), copy **Cloud name**, **API Key** and **API Secret**.

## 3. The settings file on this computer

Make a file named **`.env.demo`** in the website's folder (`D:\MTGlobal`), with your values:

```
MONGO_URI=mongodb+srv://mtg-demo:PASSWORD@mtglobal-demo.xxxxx.mongodb.net/mtglobal_demo?retryWrites=true&w=majority&appName=mtglobal-demo
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
```

Git ignores every `.env.…` file, so it stays on this computer.

## 4. Copy the content into the demo

In the website's folder:

```
node scripts/make-demo-copy.js --env-file .env.demo
```

This only shows what it would copy: the number of records per kind, the photos and videos it will send to Cloudinary,
and what it leaves out (accounts, requests, visits, error logs). If it looks right:

```
node scripts/make-demo-copy.js --env-file .env.demo --go
```

It sends the uploaded photos and videos to Cloudinary, then writes the content into the demo database. The staff
email list of Cài đặt chung is left empty in the demo. Running it again later replaces the demo's content with the
current one (accounts and requests made on the demo stay).

## 5. Render: the website

1. Sign up at **render.com** with **GitHub**, using the account that owns the repository (KClabio).
2. **New** → **Blueprint** → choose the repository **MTGlobal**. Render reads `render.yaml` and shows one web service,
   `mtglobal-demo`, on the Free plan in Singapore.
3. It asks for the private values:
   - **MONGO_URI**: the address from step 1.6;
   - **SITE_URL**: `https://mtglobal-demo.onrender.com` (if Render gives the service a different address, change it
     afterwards in the service's **Environment** tab);
   - **CLOUDINARY_CLOUD_NAME**, **CLOUDINARY_API_KEY**, **CLOUDINARY_API_SECRET**: from step 2.
4. **Apply**. The first build takes about 5 minutes. Then open `https://mtglobal-demo.onrender.com/health`: it should
   say `{"status":"ok"}`.

The rest (NODE_ENV, HTTPS settings, the login cookie secret, "hide from Google") is already filled in by `render.yaml`.

## 6. Your owner account on the demo

The demo starts with no accounts.

1. Open the demo → **Đăng ký**, and register with your email.
2. On this computer, in the website's folder:
   ```
   node scripts/make-admin.js your@email.com --owner --env-file .env.demo
   ```
3. Log in on the demo again. As the owner, you set up two-step login there: add it in your authenticator app as a
   **new** entry (the demo has its own code, separate from this computer's).

To let a customer try the admin area, have them register, then make them an admin in **Quản trị → Người dùng**.
Whatever they change, step 4 puts the content back.

## Keeping it up to date

- **New code**: after each release, Render updates the demo by itself within a few minutes.
- **New content** (added on this computer): run step 4 again with `--go`.
- **Never sleeping**: in Render, change the service's plan from Free to the cheapest paid plan (Instance Type).

## Taking it down

Render → the service → Settings → **Delete Web Service**; Atlas → the cluster → **Terminate**; Cloudinary → Media
Library → delete the `mtglobal` folder. Then delete `.env.demo`.
