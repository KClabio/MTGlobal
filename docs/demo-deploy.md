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
2. Make the cluster: choose **Free**, provider **AWS**, region **Singapore (ap-southeast-1)** (the region of the website on Render), name `mtglobal-demo` (it can't be changed later). Keep **Automate security setup** ticked; **untick Preload sample dataset** (practice data that would fill much of the free 512 MB). **Create Deployment**.
3. **Connect to …** opens by itself. Step 1 creates a database user (named like `yourname_db_user`) and lets this computer in: **copy its password** and keep it safe, then **Create Database User**. (Lost it? Database Access → the user → Edit → Edit Password → Autogenerate.) Use a password of letters and numbers only: `@ : / ? # %` break the address below.
4. **Choose a connection method** → **Drivers and Client Libraries** → turn on **Show Password** if offered, and copy the address with the copy button. It looks like
   `mongodb+srv://yourname_db_user:<db_password>@mtglobal-demo.xxxxx.mongodb.net/?appName=mtglobal-demo` → **Done**.
5. Let Render in: **Database & Network Access** → **IP Access List** → **+ Add IP Address** → in **Access List Entry** type **`0.0.0.0/0`** (any address; some versions have an **Allow access from anywhere** button that fills it in), leave **temporary** off → **Confirm**, and wait until it says **Active**. Keep the row for this computer too. (Render's free plan has no fixed address, so the database must accept any address; the password is what protects it.)
6. In the address from step 4, put the password in place of `<db_password>` (without the `< >`), and make the part after `.mongodb.net/` read **`mtglobal_demo?retryWrites=true&w=majority`** followed by the `&appName=…` part if there was one:
   `mongodb+srv://yourname_db_user:PASSWORD@mtglobal-demo.xxxxx.mongodb.net/mtglobal_demo?retryWrites=true&w=majority&appName=mtglobal-demo`
   This is the demo's **MONGO_URI**. Keep it private: anyone with it can read and change the demo's data.
   If the copy in step 4 stops with `querySrv ECONNREFUSED`, this computer's DNS refuses the lookup that the short
   `mongodb+srv://` form needs: in step 4 turn on **Legacy URI String** and use that longer `mongodb://…` address
   instead (same password and `/mtglobal_demo`). It works on Render too.

## 2. Cloudinary: photos and videos

1. Sign up at **cloudinary.com** with a new account just for the demo (so the demo never touches the real website's photos later). No bank card is needed. If it asks for a cloud name, `mtglobal-demo` (lowercase, numbers, dashes); any questions about you can have any answer.
2. **Settings** (⚙️) → **API Keys** (or the Dashboard): copy **Cloud name** (top of the page), **API Key** and **API Secret** (click 👁 / Reveal; it may ask for your password or an email code). No key listed: **Generate New API Key**. Nothing else needs setting up: the copy script makes the `mtglobal` folder. Keep the API Secret private.

**Already have a Cloudinary account for another project?** It can be used too: the demo keeps everything in the `mtglobal` folder, never overwrites a file, and the website only deletes files under `mtglobal/`. Keep the account's cloud name, but **Generate New API Key** (name it `mtglobal-demo`) and give the demo that key, so it can be cut off alone by deleting the key. The free plan's monthly allowance is shared with the other project (see the Dashboard). Taking the demo down then means deleting only the `mtglobal` folder and that key.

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
Library → delete the `mtglobal` folder (and the demo's API key, in an account shared with another project). Then
delete `.env.demo`.
