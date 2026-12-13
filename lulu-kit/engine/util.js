"use strict";
// أدوات مشتركة: أرقام (Luhn)، تشفير، كلمات سر، رموز لمرة وحدة
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const DATA = process.env.BANK_DATA || path.join(__dirname, "..", "data");
fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });

// ── الأسرار: مفتاح التشفير + "فلفل" كلمات السر. ملف واحد صلاحيته 600 خارج قاعدة البيانات ──
const SECRETS = path.join(DATA, "secrets.json");
let S;
function secrets() {
	if (S) return S;
	if (!fs.existsSync(SECRETS)) {
		fs.writeFileSync(SECRETS, JSON.stringify({ enc: crypto.randomBytes(32).toString("hex"), pepper: crypto.randomBytes(32).toString("hex") }), { mode: 0o600 });
	}
	S = JSON.parse(fs.readFileSync(SECRETS, "utf8"));
	return S;
}

function encrypt(text) {
	const iv = crypto.randomBytes(12);
	const c = crypto.createCipheriv("aes-256-gcm", Buffer.from(secrets().enc, "hex"), iv);
	const out = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
	return [iv.toString("hex"), c.getAuthTag().toString("hex"), out.toString("hex")].join(".");
}
function decrypt(blob) {
	const [iv, tag, data] = String(blob).split(".");
	const d = crypto.createDecipheriv("aes-256-gcm", Buffer.from(secrets().enc, "hex"), Buffer.from(iv, "hex"));
	d.setAuthTag(Buffer.from(tag, "hex"));
	return Buffer.concat([d.update(Buffer.from(data, "hex")), d.final()]).toString("utf8");
}
// للأشياء القصيرة (PIN، CVV، أكواد): HMAC بالفلفل، فلو انسرقت القاعدة لحالها ما بتنفع
const hmac = (...parts) => crypto.createHmac("sha256", secrets().pepper).update(parts.join("|")).digest("hex");
const sha256 = (x) => crypto.createHash("sha256").update(String(x)).digest("hex");

// كلمة سر الموقع: scrypt بملح لكل شخص + الفلفل
function hashPassword(pw) {
	const salt = crypto.randomBytes(16);
	const h = crypto.scryptSync(String(pw) + secrets().pepper, salt, 32, { N: 16384, r: 8, p: 1 });
	return salt.toString("hex") + "." + h.toString("hex");
}
function checkPassword(pw, stored) {
	if (!stored) return false;
	const [salt, h] = String(stored).split(".");
	const got = crypto.scryptSync(String(pw) + secrets().pepper, Buffer.from(salt, "hex"), 32, { N: 16384, r: 8, p: 1 });
	return crypto.timingSafeEqual(got, Buffer.from(h, "hex"));
}
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// ── أرقام ──
function luhnDigit(s) {
	let sum = 0, dbl = true;
	for (let i = s.length - 1; i >= 0; i--) { let d = +s[i]; if (dbl) { d *= 2; if (d > 9) d -= 9; } sum += d; dbl = !dbl; }
	return String((10 - (sum % 10)) % 10);
}
const luhnOk = (s) => /^\d+$/.test(s) && luhnDigit(s.slice(0, -1)) === s.slice(-1);
const randDigits = (n) => { let s = ""; while (s.length < n) s += crypto.randomInt(0, 10); return s; };
const accountNumber = () => { const b = String(crypto.randomInt(1, 10)) + randDigits(8); return b + luhnDigit(b); }; // 10 أرقام
const cardNumber = (branch) => { const b = "6" + String(branch).padStart(5, "0") + randDigits(12); return b + luhnDigit(b); }; // 19 رقم
const token = (bytes = 18) => crypto.randomBytes(bytes).toString("base64url");
const code = (n = 6) => randDigits(n);
const publicId = () => { const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let s = ""; for (let i = 0; i < 7; i++) s += A[crypto.randomInt(0, A.length)]; return s; };

// ── عرض ──
const fmt = (n) => Math.trunc(Number(n) || 0).toLocaleString("en-US");
const groupDigits = (s, n = 4) => String(s).replace(new RegExp(`(\\d{${n}})(?=\\d)`, "g"), "$1 ");
const fmtAccount = (s) => String(s).replace(/^(\d{4})(\d{4})(\d{2})$/, "$1 $2 $3");
const toLatinDigits = (s) => String(s).replace(/[٠-٩]/g, (c) => "٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[۰-۹]/g, (c) => "۰۱۲۳۴۵۶۷۸۹".indexOf(c));
const parseAmount = (s) => { const t = toLatinDigits(String(s || "")).replace(/[,٬\s]/g, ""); return /^\d{1,15}$/.test(t) ? Number(t) : NaN; };
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// يوم بغداد (للحدود اليومية والمكافأة)
const day = (t = Date.now()) => new Date(t + 3 * 3600e3).toISOString().slice(0, 10);

module.exports = { DATA, secrets, encrypt, decrypt, hmac, sha256, hashPassword, checkPassword, safeEq, luhnDigit, luhnOk, randDigits, accountNumber, cardNumber, token, code, publicId, fmt, groupDigits, fmtAccount, toLatinDigits, parseAmount, esc, day };
