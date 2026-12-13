"use strict";
// صور المنتجات: البائع بيرفع PNG/JPEG، السيرفر بيفكّها ويعيد رسمها 480x360 (بيشيل أي بيانات مخفية)،
// وبتضل «بانتظار المراجعة» ولا بتظهر للناس إلا بعد موافقة صاحب البوت.
const D = require("./db");
const { q, BankError } = D;
const { createCanvas, loadImage } = require(process.env.CANVAS_PATH || "canvas");
D.db.exec(`CREATE TABLE IF NOT EXISTS product_images (listing_id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', data BLOB NOT NULL, created INTEGER NOT NULL)`);
const MAX = 2.5e6, err = (c) => new BankError(c);

/** يطلّع أول ملف من جسم multipart (Buffer) */
function parseMultipart(buf, ctype) {
	const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(ctype || ""); if (!m) return null;
	const b = Buffer.from("--" + (m[1] || m[2]).trim()), start = buf.indexOf(b); if (start < 0) return null;
	const hEnd = buf.indexOf("\r\n\r\n", start); if (hEnd < 0) return null;
	const head = buf.slice(start, hEnd).toString("latin1"); if (!/name="file"/i.test(head)) return null;
	const end = buf.indexOf(Buffer.concat([Buffer.from("\r\n"), b]), hEnd + 4); if (end < 0) return null;
	return buf.slice(hEnd + 4, end);
}
async function submit(user, listingId, raw) {
	const l = q("SELECT l.*, s.user_id AS owner, s.official FROM listings l JOIN shops s ON s.id=l.shop_id WHERE l.id=?").get(listingId);
	if (!l || l.owner !== user.id || l.official || l.status !== "active") throw err("NO_LISTING");
	if (!raw || raw.length < 100 || raw.length > MAX) throw err("IMG_BAD");
	const png = raw.slice(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])), jpg = raw[0] === 0xff && raw[1] === 0xd8;
	if (!png && !jpg) throw err("IMG_BAD");
	let img; try { img = await loadImage(raw); } catch (e) { throw err("IMG_BAD"); }
	if (!img.width || !img.height || img.width > 8000 || img.height > 8000) throw err("IMG_BAD");
	const W = 480, H = 360, cv = createCanvas(W, H), c = cv.getContext("2d");
	c.fillStyle = "#17111F"; c.fillRect(0, 0, W, H);
	const k = Math.max(W / img.width, H / img.height), w = img.width * k, h = img.height * k;
	c.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
	q("INSERT INTO product_images (listing_id, user_id, status, data, created) VALUES (?, ?, 'pending', ?, ?) ON CONFLICT(listing_id) DO UPDATE SET status='pending', data=excluded.data, created=excluded.created").run(l.id, user.id, cv.toBuffer("image/jpeg", { quality: 0.82 }), D.now());
	return l;
}
const status = (id) => (q("SELECT status FROM product_images WHERE listing_id=?").get(id) || {}).status || null;
const approvedSet = () => new Set(q("SELECT listing_id FROM product_images WHERE status='approved'").all().map((r) => r.listing_id));
// 13/12: كل فرع بيراجع صور محلاته بس
const pending = (bankId) => q("SELECT p.listing_id, p.user_id, l.title FROM product_images p JOIN listings l ON l.id=p.listing_id JOIN shops s ON s.id=l.shop_id WHERE p.status='pending' AND (? IS NULL OR s.bank_id=?) ORDER BY p.created LIMIT 30").all(bankId ?? null, bankId ?? null);
function decide(id, ok, bankId) { if (bankId != null && !q("SELECT 1 FROM listings l JOIN shops s ON s.id=l.shop_id WHERE l.id=? AND s.bank_id=?").get(id, bankId)) throw err("NO_LISTING"); const r = q("UPDATE product_images SET status=? WHERE listing_id=? AND status='pending'").run(ok ? "approved" : "rejected", id); if (!r.changes) throw err("NO_LISTING"); return q("SELECT * FROM product_images WHERE listing_id=?").get(id); }
const data = (id) => q("SELECT data, status, user_id FROM product_images WHERE listing_id=?").get(id);
module.exports = { parseMultipart, submit, status, approvedSet, pending, decide, data, MAX };
