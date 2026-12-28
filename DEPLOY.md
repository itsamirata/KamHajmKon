# راهنمای کامل انتشار پروژه «کم‌حجم کن!» (Windows CMD + GitHub Pages + Cloudflare Workers)

این راهنما تمام مراحل انتشار پروژه از استخراج فایل ZIP در مسیر `D:\Projects\KamHajmKon` تا اتصال امن فرانت‌اند (`https://itsamirata.github.io`) به Cloudflare Worker (`kamhajmkon-api`) را توضیح می‌دهد.

---

## مشخصات پیکربندی پروژه

- **مسیر پروژه روی ویندوز:** `D:\Projects\KamHajmKon`
- **مخزن GitHub:** `https://github.com/itsamirata/KamHajmKon`
- **Origin مجاز CORS (GitHub Pages):** `https://itsamirata.github.io`
- **نام Cloudflare Worker:** `kamhajmkon-api`
- **متغیر عمومی فرانت‌اند:** `VITE_API_BASE_URL` (آدرس Worker بدون `/` انتهایی)
- **Secret سرور (فقط در Cloudflare):** `EITAA_BOT_TOKEN`
- **متغیر اختیاری سرور:** `EITAA_INIT_DATA_MAX_AGE_SEC` (پیش‌فرض: `86400`)

---

## پیش‌نیازها روی ویندوز

1. **Node.js نسخه ۲۰ یا ۲۲ LTS** (همراه با `npm` و `npx`)
2. **Git for Windows** (با ورود امن از طریق Git Credential Manager یا SSH)
3. **حساب Cloudflare** (برای انتشار Worker و ذخیره امن `EITAA_BOT_TOKEN`)
4. **توکن ربات ایتا** (دریافت‌شده از `@myminiapp_app` — هرگز در فایل‌های پروژه یا Git ذخیره نکنید)
5. `curl.exe` (به‌صورت پیش‌فرض روی Windows 10 و Windows 11 نصب است)

---

## فهرست فایل‌های انتشار

| فایل | کاربرد |
| :--- | :--- |
| `scripts\1-setup-and-check.cmd` | بررسی ابزارها، فایل‌های حیاتی، نصب وابستگی‌ها، TypeCheck فرانت‌اند/Worker و اجرای آزمون‌ها |
| `scripts\2-connect-and-push-github.cmd` | اتصال امن به مخزن `itsamirata/KamHajmKon`، بررسی جلوگیری از نشت Secretها، Commit و Push روی `main` |
| `scripts\3-deploy-worker.cmd` | اعتبارسنجی Worker، ورود امن با `wrangler login`، انتشار `kamhajmkon-api` و ثبت اختیاری Secret `EITAA_BOT_TOKEN` |
| `scripts\4-test-worker.cmd` | آزمایش زنده `/api/health`، CORS Preflight مجاز و غیرمجاز (`204` و `403`) و رد داده نامعتبر (`401`) |
| `scripts\5-build-frontend.cmd` | اجرای بررسی‌ها و ساخت نسخه نهایی فرانت‌اند داخل پوشه `dist\` با مقدار `VITE_API_BASE_URL` |
| `.github\workflows\deploy-pages.yml` | انتشار خودکار فرانت‌اند روی GitHub Pages با اجرای آزمون‌ها و تزریق `VITE_API_BASE_URL` |
| `worker\wrangler.jsonc` | پیکربندی Cloudflare Worker (`ALLOWED_ORIGINS` تنظیم‌شده روی `https://itsamirata.github.io`) |
| `public\.nojekyll` | جلوگیری از پردازش اشتباه فایل‌های `dist\` توسط Jekyll در GitHub Pages |

---

## گام ۱: بررسی محیط و اجرای آزمون‌ها

در **Command Prompt (CMD)** ویندوز اجرا کنید:

```cmd
cd /d "D:\Projects\KamHajmKon"
scripts\1-setup-and-check.cmd
```

این اسکریپت بررسی می‌کند که تمام ابزارها و فایل‌های لازم وجود دارند، وابستگی‌ها را نصب می‌کند (`npm install`) و دستورات `typecheck`، `typecheck:worker` و `npm test` را اجرا می‌کند. در صورت بروز هر خطا، بلافاصله متوقف می‌شود.

---

## گام ۲: انتشار کد روی GitHub

ابتدا مطمئن شوید مخزن خالی `KamHajmKon` در حساب `itsamirata` ساخته شده است. سپس اجرا کنید:

```cmd
cd /d "D:\Projects\KamHajmKon"
scripts\2-connect-and-push-github.cmd
```

نکات امنیتی:
- اسکریپت قبل از Commit مطمئن می‌شود `.env` و `.dev.vars` در `.gitignore` هستند.
- فایل‌های حساس (`.env`، `.env.local`، `.dev.vars`، `.pem`، `.key` و `*.zip`) در صورت قرار گرفتن اشتباهی در Staging مسدود و متوقف می‌شوند.
- ورود به GitHub از طریق **Git Credential Manager** (مرورگر) یا **SSH** انجام می‌شود؛ هرگز توکن را داخل آدرس `origin` ننویسید.

---

## گام ۳: انتشار Cloudflare Worker و ثبت Secret

```cmd
cd /d "D:\Projects\KamHajmKon"
scripts\3-deploy-worker.cmd
```

در طول اجرا:
1. کد TypeScript مربوط به Worker بررسی می‌شود.
2. وجود `https://itsamirata.github.io` در `worker\wrangler.jsonc` کنترل می‌شود.
3. در صورت نیاز، `npx wrangler login` مرورگر را برای ورود امن به Cloudflare باز می‌کند.
4. Worker با نام `kamhajmkon-api` منتشر می‌شود.
5. از شما سؤال می‌شود که آیا می‌خواهید `EITAA_BOT_TOKEN` را همین الان ثبت کنید؛ مقدار توکن مستقیماً و رمزگذاری‌شده به Cloudflare ارسال می‌شود و روی دیسک ذخیره نمی‌گردد.

پس از اتمام، آدرس عمومی Worker را کپی کنید (مثلاً):
```text
https://kamhajmkon-api.<subdomain>.workers.dev
```
*(بدون اسلش انتهایی `/`)*

### روش جایگزین تنظیم Secret در Cloudflare Dashboard
1. وارد [Cloudflare Dashboard](https://dash.cloudflare.com) شوید.
2. **Workers & Pages** → **`kamhajmkon-api`** → **Settings** → **Variables and Secrets**
3. روی **Add variable** کلیک کنید:
   - نام: `EITAA_BOT_TOKEN` — نوع: **Secret** — مقدار: توکن ربات ایتا
   - نام: `ALLOWED_ORIGINS` — نوع: **Text** — مقدار: `https://itsamirata.github.io`
   - *(اختیاری)* نام: `EITAA_INIT_DATA_MAX_AGE_SEC` — نوع: **Text** — مقدار: `86400`
4. دکمه **Save / Deploy** را بزنید.

---

## گام ۴: آزمایش زنده Worker

آدرس Worker خود را به اسکریپت ۴ بدهید:

```cmd
cd /d "D:\Projects\KamHajmKon"
scripts\4-test-worker.cmd https://kamhajmkon-api.<subdomain>.workers.dev
```

آزمون‌هایی که به‌صورت خودکار انجام می‌شوند:
1. `GET /api/health` → کد `200` + وجود هدر `Access-Control-Allow-Origin: https://itsamirata.github.io`
2. `OPTIONS /api/eitaa/auth` با Origin مجاز → کد `204`
3. `OPTIONS /api/eitaa/auth` با Origin غیرمجاز → کد `403`
4. `POST /api/eitaa/auth` با `initData` نامعتبر → کد `401` (اگر `503` برگردد یعنی `EITAA_BOT_TOKEN` هنوز تنظیم نشده است)

---

## گام ۵: فعال‌سازی GitHub Pages و اتصال به Worker

1. در مخزن `https://github.com/itsamirata/KamHajmKon` وارد **Settings** → **Pages** شوید.
2. در بخش **Build and deployment** گزینه **Source** را روی **GitHub Actions** بگذارید.
3. وارد **Settings** → **Secrets and variables** → **Actions** → تب **Variables** شوید.
4. روی **New repository variable** کلیک کنید:
   - Name: `VITE_API_BASE_URL`
   - Value: آدرس Worker بدون `/` انتهایی (مثال: `https://kamhajmkon-api.<subdomain>.workers.dev`)
5. وارد تب **Actions** مخزن شوید، روی **Deploy Frontend to GitHub Pages** کلیک کنید و **Run workflow** را بزنید (یا با هر Push جدید به شاخه `main` به‌صورت خودکار اجرا می‌شود).

---

## گام ۶: ساخت دستی فرانت‌اند روی ویندوز (اختیاری)

اگر می‌خواهید خروجی `dist\` را به‌صورت محلی هم تست و تولید کنید:

```cmd
cd /d "D:\Projects\KamHajmKon"
scripts\5-build-frontend.cmd https://kamhajmkon-api.<subdomain>.workers.dev
```

---

## اجرای محلی پروژه (توسعه با سرور Express)

فایل `server.ts` دست‌نخورده حفظ شده است. برای اجرای محلی کامل:

```cmd
cd /d "D:\Projects\KamHajmKon"
npm run dev
```
در حالت محلی اگر `VITE_API_BASE_URL` خالی باشد، فرانت‌اند به‌صورت خودکار به مسیر نسبی `/api/eitaa/auth` روی همان `server.ts` متصل می‌شود.

---

## نکات عیب‌یابی سریع

- **خطای `503 missing_bot_token` در Worker:** Secret `EITAA_BOT_TOKEN` ثبت نشده یا خالی است؛ با `npx wrangler secret put EITAA_BOT_TOKEN` یا از تب **Variables and Secrets** در Cloudflare آن را ثبت کنید.
- **خطای CORS در مرورگر یا ایتا:** مطمئن شوید `ALLOWED_ORIGINS` فقط پروتکل و دامنه است (`https://itsamirata.github.io`) بدون `/KamHajmKon` و بدون `/` انتهایی.
- **درخواست احراز هویت به آدرس اشتباه می‌رود:** مقدار `VITE_API_BASE_URL` در GitHub Actions Variables را بررسی کنید و Workflow **Deploy Frontend to GitHub Pages** را دوباره اجرا کنید (چون این مقدار هنگام Build داخل `dist\` قرار می‌گیرد).
- **لینک خالی یا صفحه سفید در GitHub Pages:** فایل `public\.nojekyll` و تنظیم `base: './'` در `vite.config.ts` را بررسی کنید (هر دو در پروژه تنظیم شده‌اند).

---

## راه‌اندازی Cloudflare D1 و Cron Trigger (پیام خوش‌آمدگویی و یادآوری‌های دوره‌ای)

این مراحل فقط **یک بار** روی سیستم خودتان در **CMD** ویندوز انجام می‌شوند:

```cmd
cd /d "D:\Projects\KamHajmKon\worker"
npx wrangler login
npx wrangler d1 create kamhajmkon-db
```

1. مقدار `database_id` نمایش‌داده‌شده در خروجی را داخل فایل `worker\wrangler.jsonc` جایگزین عبارت `REPLACE_WITH_D1_DATABASE_ID` کنید.
2. جداول دیتابیس را روی Cloudflare اعمال کنید:

```cmd
npx wrangler d1 migrations apply kamhajmkon-db --remote
```

3. Worker را دوباره منتشر کنید تا هم Binding دیتابیس `DB` و هم Cron Trigger ساعتی (`0 * * * *`) فعال شوند:

```cmd
npx wrangler deploy
```

4. برای بررسی فعال بودن دیتابیس، آدرس زیر را باز کنید یا با `curl.exe` تست کنید:

```cmd
curl.exe https://kamhajmkon-api.<subdomain>.workers.dev/api/health
```

در پاسخ باید `"messagingConfigured": true` دیده شود (مشروط به اینکه هم `DB` و هم Secret `EITAA_BOT_TOKEN` ثبت شده باشند).

### ویرایش متن پیام‌ها
متن پیام خوش‌آمدگویی و یادآوری‌های دوره‌ای به‌صورت کاملاً جداگانه در مسیر زیر قرار دارند و بدون تغییر منطق ارسال یا احراز هویت قابل ویرایش هستند:
- `worker\src\messages\welcomeMessage.ts`
- `worker\src\messages\reminderMessages.ts`

پس از هر تغییر در متن پیام‌ها، کافی است `npx wrangler deploy` را دوباره اجرا کنید.

