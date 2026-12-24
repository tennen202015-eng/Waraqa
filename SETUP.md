# تشغيل ورقة على Cloudflare (مع الحسابات والتخزين السحابي)

## 1. أنشئ قاعدة البيانات
من لوحة Cloudflare: **Storage & Databases** ← **D1 SQL Database** ← **Create**.
اسمها: `waraqa-db`. بعد الإنشاء انسخ **Database ID** وضعه في `wrangler.toml` (موجود الآن).
الجداول تُنشأ تلقائياً عند أول استخدام، فلا تحتاج لكتابة أي SQL.

## 2. اربط المستودع
**Workers & Pages** ← **Create** ← **Connect GitHub** ← اختر المستودع `Waraqa`.
- اسم المشروع: `waraqa` (لازم يطابق `name` في `wrangler.toml`)
- Build command: اتركه فارغاً
- Deploy command: `npx wrangler deploy`

بعد ذلك كل تحديث على فرع `main` يُنشر تلقائياً، والرابط يكون `https://waraqa.<اسمك>.workers.dev`.

## R2 (اختياري)
بدون R2 تُحفظ الشعارات والتوقيعات في D1، وهذا يكفي. لاستخدام R2: أنشئ Bucket باسم `waraqa-files`
وأضف إلى `wrangler.toml`:

```toml
[[r2_buckets]]
binding = "FILES"
bucket_name = "waraqa-files"
```

## الأمان
- كلمات المرور تُحفظ مشفّرة (PBKDF2)، ولا يرى أي مستخدم إلا محفوظاته.
- الملفات التي تحوّلها أو تعدّلها لا تُرفع للخادم. الخادم يحفظ القوالب والتوقيعات والخطابات فقط.

## إرسال البريد (استرجاع كلمة المرور)

الموقع يرسل رابط «نسيت كلمة المرور» من حساب Gmail تملكه. لا يحتاج دومين ولا خدمة مدفوعة.

1. افتح حساب Gmail الذي سيُرسل منه (يفضَّل حساب مخصص مثل waraqa.app@gmail.com).
2. فعّل التحقق بخطوتين: https://myaccount.google.com/signinoptions/two-step-verification
3. أنشئ «كلمة مرور للتطبيقات»: https://myaccount.google.com/apppasswords ، اكتب اسماً مثل Waraqa، وانسخ الرمز المكوّن من 16 حرفاً.
4. في Cloudflare: Workers & Pages ← waraqa ← Settings ← Variables and Secrets ← Add:
   - `GMAIL_USER` = عنوان Gmail كاملاً (نوع Text)
   - `GMAIL_APP_PASSWORD` = الرمز المكوّن من 16 حرفاً (نوع Secret)
   - اختياري: `MAIL_NAME` = اسم المرسل الظاهر (الافتراضي: ورقة)
5. اضغط Deploy. للتأكد افتح https://waraqa.hamadaanter1998.workers.dev/api/health ويجب أن يظهر `"mail":true`.

بديل: Resend (يحتاج دومين موثّق): `RESEND_API_KEY` و`MAIL_FROM` مثل `Waraqa <no-reply@your-domain.com>`.

Gmail يسمح بنحو 500 رسالة في اليوم، وهذا يكفي لاسترجاع كلمات المرور.
