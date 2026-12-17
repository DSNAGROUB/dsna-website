-- القناة اللي اختارها العميل للإرسال: site أو whatsapp
ALTER TABLE orders ADD COLUMN channel TEXT NOT NULL DEFAULT 'site';
