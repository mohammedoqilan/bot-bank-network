"use strict";
// 13/12: الهوية والإقليم.
// كل بنك (فرع) = إقليم (البوتات الأربعة لولو = بنك 1 = «إقليم لولو»). كل شخص = مواطن واحد بهوية وحدة،
// مربوطة بكل منصاته (identities.citizen_id). حساب البنك بينفتح بالهوية (users.citizen_id).
// الهوية سنة. التجديد 500. تغيير الاسم/الصورة: أول مرة ببلاش وبعدين 2000.
// بعد الانتهاء بـ7 أيام: الصرف من البنك بيوقف لحد التجديد (الاستلام شغال).
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const U = require("./util");
const D = require("./db");
const { q, BankError } = D;

const YEAR = 365 * 24 * 3600e3, DAY = 24 * 3600e3;
const CFG = { renewFee: 500, changeFee: 2000, graceDays: 7, founders: 100, tempDays: 7 };
const PHOTO_DIR = path.join(U.DATA, "idphotos");

D.db.exec(`
CREATE TABLE IF NOT EXISTS regions (
  bank_id INTEGER PRIMARY KEY, code TEXT NOT NULL, name TEXT NOT NULL, motto TEXT, color TEXT, accent TEXT,
  seal TEXT DEFAULT 'دائرة', governor TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS citizens (
  id INTEGER PRIMARY KEY, bank_id INTEGER NOT NULL, serial INTEGER NOT NULL, number TEXT UNIQUE NOT NULL,
  first_name TEXT, last_name TEXT, latin_name TEXT, gender TEXT, birth TEXT, email TEXT,
  platform TEXT, issued INTEGER NOT NULL, expires INTEGER NOT NULL,
  photo_free INTEGER NOT NULL DEFAULT 1, name_free INTEGER NOT NULL DEFAULT 1, photo_v INTEGER NOT NULL DEFAULT 0,
  spouse TEXT, badges TEXT NOT NULL DEFAULT '[]', founder INTEGER NOT NULL DEFAULT 0, level INTEGER,
  status TEXT NOT NULL DEFAULT 'active', created INTEGER NOT NULL, UNIQUE(bank_id, serial));
CREATE TABLE IF NOT EXISTS citizen_events (id INTEGER PRIMARY KEY, citizen_id INTEGER NOT NULL, kind TEXT NOT NULL, detail TEXT, at INTEGER NOT NULL);
`);
for (const sql of ["ALTER TABLE identities ADD COLUMN citizen_id INTEGER", "ALTER TABLE users ADD COLUMN citizen_id INTEGER", "ALTER TABLE identities ADD COLUMN temp_id INTEGER"]) { try { D.db.exec(sql); } catch (e) {} }

// ── مفتاح التوقيع (Ed25519): الخاص عند السيرفر بس، العام منشور على /id/key ──
const KEY_FILE = path.join(U.DATA, "id-signing.json");
let KEYS = null;
function keys() {
	if (KEYS) return KEYS;
	try { const j = JSON.parse(fs.readFileSync(KEY_FILE, "utf8")); KEYS = { priv: crypto.createPrivateKey(j.priv), pub: crypto.createPublicKey(j.pub), pubPem: j.pub }; return KEYS; } catch (e) {}
	const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
	const j = { priv: privateKey.export({ type: "pkcs8", format: "pem" }), pub: publicKey.export({ type: "spki", format: "pem" }) };
	fs.writeFileSync(KEY_FILE, JSON.stringify(j), { mode: 0o600 });
	KEYS = { priv: privateKey, pub: publicKey, pubPem: j.pub }; return KEYS;
}
const b64u = (b) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/"), "base64");

// ── الإقليم ──
function region(bank) {
	let r = q("SELECT * FROM regions WHERE bank_id=?").get(bank.id);
	if (!r) {
		const gov = q("SELECT name FROM identities WHERE bank_id=? AND admin=1 ORDER BY id LIMIT 1").get(bank.id);
		const code = false ? "LL" : ("R" + String(bank.code).slice(-1)).toUpperCase();
		q("INSERT INTO regions (bank_id, code, name, motto, color, accent, governor, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
			.run(bank.id, code, false ? "" : "إقليم " + bank.name.replace(/^بنك\s*/, ""), false ? "" : "", bank.color1 || "#2A1638", bank.color2 || "#F0C2A8", gov ? gov.name : null, Date.now());
		r = q("SELECT * FROM regions WHERE bank_id=?").get(bank.id);
	}
	return r;
}
const SEALS = ["دائرة", "نجمة", "درع", "هلال", "تاج"];
function setRegion(bank, field, value) {
	const r = region(bank), v = String(value || "").trim();
	if (field === "اسم") { if (!/^[\p{L}\s'-]{2,24}$/u.test(v)) throw new BankError("BAD_INPUT", "الاسم من 2 لـ 24 حرف."); q("UPDATE regions SET name=? WHERE bank_id=?").run(/^إقليم|^اقليم/.test(v) ? v : "إقليم " + v, bank.id); }
	else if (field === "شعار" || field === "عبارة") { if (v.length > 40) throw new BankError("BAD_INPUT", "العبارة لحد 40 حرف."); q("UPDATE regions SET motto=? WHERE bank_id=?").run(v || null, bank.id); }
	else if (field === "لون" || field === "لون2") { if (!/^#[0-9a-f]{6}$/i.test(v)) throw new BankError("BAD_INPUT", "اللون متل #2A1638"); q(`UPDATE regions SET ${field === "لون" ? "color" : "accent"}=? WHERE bank_id=?`).run(v.toUpperCase(), bank.id); }
	else if (field === "ختم") { if (!SEALS.includes(v)) throw new BankError("BAD_INPUT", "الختم: " + SEALS.join(" · ")); q("UPDATE regions SET seal=? WHERE bank_id=?").run(v, bank.id); }
	else if (field === "رمز") {
		if (!/^[A-Z]{2}$/.test(v.toUpperCase())) throw new BankError("BAD_INPUT", "الرمز حرفين إنجليزي متل LL");
		if (q("SELECT 1 FROM citizens WHERE bank_id=?").get(bank.id)) throw new BankError("BAD_INPUT", "ما بيتغيّر الرمز بعد ما انطلعت هويات (داخل بأرقامها).");
		q("UPDATE regions SET code=? WHERE bank_id=?").run(v.toUpperCase(), bank.id);
	}
	else if (field === "حاكم") q("UPDATE regions SET governor=? WHERE bank_id=?").run(v.slice(0, 40), bank.id);
	else throw new BankError("BAD_INPUT", "شو بدك تضبط؟ اسم · عبارة · لون · لون2 · ختم · رمز · حاكم");
	return region(bank);
}

// ── رقم الهوية: LL-26-004817-3 ──
// 1..99 والأرقام المميزة (مكررة/متسلسلة/مدوّرة) محجوزة: بتنعطى بقرار الحاكم بس (.هوية رقم)
function special(n) {
	const s = String(n).padStart(6, "0");
	return n < 100 || /^(\d)\1+$/.test(s.replace(/^0+/, "")) || "0123456789".includes(s.replace(/^0+/, "")) || "9876543210".includes(s.replace(/^0+/, "")) || n % 1000 === 0 || /^(\d)\1{3,}/.test(s.replace(/^0+/, ""));
}
function numberOf(code, issued, serial) {
	const yy = String(new Date(issued).getFullYear()).slice(-2), ss = String(serial).padStart(6, "0");
	return `${code}-${yy}-${ss}-${U.luhnDigit(yy + ss)}`;
}
function validNumber(n) {
	const m = String(n || "").toUpperCase().match(/^([A-Z]{2})-(\d{2})-(\d{6})-(\d)$/);
	return !!m && String(U.luhnDigit(m[2] + m[3])) === m[4];
}
function nextSerial(bankId) {
	let n = Math.max(99, (q("SELECT MAX(serial) m FROM citizens WHERE bank_id=? AND serial>=100").get(bankId).m || 99)) + 1;
	while (special(n) || q("SELECT 1 FROM citizens WHERE bank_id=? AND serial=?").get(bankId, n)) n++;
	return n;
}

const citizenById = (id) => id ? q("SELECT * FROM citizens WHERE id=?").get(id) : null;
function citizenOf(ident) {
	if (!ident) return null;
	if (ident.citizen_id) return citizenById(ident.citizen_id);
	// مربوط بحساب بنك بهوية؟ (ربط منصة تانية)
	if (ident.user_id) {
		const u = q("SELECT citizen_id FROM users WHERE id=?").get(ident.user_id);
		if (u && u.citizen_id) { q("UPDATE identities SET citizen_id=? WHERE id=?").run(u.citizen_id, ident.id); return citizenById(u.citizen_id); }
	}
	return null;
}
const event = (cid, kind, detail) => q("INSERT INTO citizen_events (citizen_id, kind, detail, at) VALUES (?, ?, ?, ?)").run(cid, kind, detail ? JSON.stringify(detail) : null, Date.now());

function issue(bank, ident, d) {
	return D.tx(() => {
		const fresh = q("SELECT * FROM identities WHERE id=?").get(ident.id);
		if (citizenOf(fresh)) throw new BankError("HAS_ID");
		const r = region(bank), now = Date.now();
		const gov = !!fresh.admin && !q("SELECT 1 FROM citizens WHERE bank_id=? AND serial=1").get(bank.id);
		const serial = gov ? 1 : nextSerial(bank.id);
		const founder = q("SELECT COUNT(*) n FROM citizens WHERE bank_id=?").get(bank.id).n < CFG.founders ? 1 : 0;
		const badges = [...(gov ? ["الحاكم"] : []), ...(founder ? ["عضو مؤسس"] : [])];
		let email = d.verified && d.email ? d.email : null;
		if (email && q("SELECT 1 FROM citizens WHERE email=?").get(email)) email = null;
		const info = q(`INSERT INTO citizens (bank_id, serial, number, first_name, last_name, latin_name, gender, birth, email, platform, issued, expires, badges, founder, created)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(bank.id, serial, numberOf(r.code, now, serial), d.first_name, d.last_name, d.latin_name, d.gender || null, d.birth || null, email, fresh.platform, now, now + YEAR, JSON.stringify(badges), founder, now);
		const cid = Number(info.lastInsertRowid);
		q("UPDATE identities SET citizen_id=? WHERE id=?").run(cid, fresh.id);
		if (fresh.user_id) { q("UPDATE users SET citizen_id=? WHERE id=?").run(cid, fresh.user_id); q("UPDATE identities SET citizen_id=? WHERE user_id=?").run(cid, fresh.user_id); }
		event(cid, "issue", { platform: fresh.platform });
		D.audit("ident:" + fresh.id, "id_issue", { citizen: cid });
		return citizenById(cid);
	});
}

// الستة (وأي حدا عنده بنك قبل الهوية): هوية تلقائية من معلومات البنك
function backfill(bank) {
	const rows = q("SELECT u.* FROM users u WHERE u.citizen_id IS NULL AND u.home_bank=? ORDER BY u.id").all(bank.id);
	let n = 0;
	for (const u of rows) {
		const ident = q("SELECT * FROM identities WHERE user_id=? ORDER BY is_home DESC, admin DESC, id LIMIT 1").get(u.id);
		if (!ident) continue;
		try { issue(bank, ident, { first_name: u.first_name, last_name: u.last_name, latin_name: u.latin_name, birth: u.birth, email: u.email, verified: !!u.email }); n++; } catch (e) { if (e.code !== "HAS_ID") console.error("[id backfill]", e.message); }
	}
	return n;
}

// ── معلومات من البوت (الجنس، الزوج، المستوى) ──
function absorb(c, ctx) {
	if (!c || !ctx) return c;
	const sets = [];
	if (!c.gender && (ctx.gender === "m" || ctx.gender === "f")) sets.push(["gender", ctx.gender]);
	if (Number.isSafeInteger(ctx.level) && ctx.level > 0 && ctx.level !== c.level) sets.push(["level", Math.min(9999, ctx.level)]);
	const sp = ctx.spouse && ctx.spouse.name ? String(ctx.spouse.name).slice(0, 40) : null;
	if (ctx.spouse !== undefined && (sp || null) !== (c.spouse || null)) {
		sets.push(["spouse", sp]);
		event(c.id, sp ? "marry" : "divorce", sp ? { with: sp } : { was: c.spouse });
	}
	for (const [k, v] of sets) q(`UPDATE citizens SET ${k}=? WHERE id=?`).run(v, c.id);
	return sets.length ? citizenById(c.id) : c;
}

// ── الحالة ──
const expired = (c) => c && c.expires < Date.now();
const blocked = (c) => c && c.expires + CFG.graceDays * DAY < Date.now();
function spendGate(ident) {
	const c = citizenOf(ident);
	if (c && blocked(c)) throw new BankError("ID_EXPIRED");
}

// ── رسوم: من حساب البنك ──
function charge(bank, c, amount, type) {
	const C = require("./core");
	const u = q("SELECT * FROM users WHERE citizen_id=?").get(c.id);
	if (!u) throw new BankError("NEED_BANK");
	const acc = C.mainAccount(u.id);
	if (!acc || acc.balance - acc.hold < amount) throw new BankError("INSUFFICIENT_FUNDS");
	D.post({ type, bankId: bank.id, lines: [{ account: acc.id, amount: -amount }, { account: D.revenueAccount(bank.id).id, amount }], meta: { citizen: c.id } });
}
function renew(bank, c) {
	if (c.expires - Date.now() > 30 * DAY) throw new BankError("NOT_YET");
	charge(bank, c, CFG.renewFee, "id_renew");
	const base = Math.max(Date.now(), c.expires);
	q("UPDATE citizens SET expires=? WHERE id=?").run(base + YEAR, c.id);
	event(c.id, "renew", {});
	return citizenById(c.id);
}
function rename(bank, c, d) {
	if (c.name_free > 0) q("UPDATE citizens SET name_free=name_free-1 WHERE id=?").run(c.id);
	else charge(bank, c, CFG.changeFee, "id_rename");
	q("UPDATE citizens SET first_name=?, last_name=?, latin_name=? WHERE id=?").run(d.first_name, d.last_name, d.latin_name, c.id);
	const u = q("SELECT id FROM users WHERE citizen_id=?").get(c.id);
	if (u) q("UPDATE users SET first_name=?, last_name=?, latin_name=? WHERE id=?").run(d.first_name, d.last_name, d.latin_name, u.id);
	event(c.id, "rename", { from: `${c.first_name} ${c.last_name}`, to: `${d.first_name} ${d.last_name}` });
	return citizenById(c.id);
}

// ── الصورة: أول وحدة من المنصة (ببلاش، تلقائي). بعدها الشخص بيغيّرها: مرة ببلاش وبعدين 2000 ──
const photoFile = (c) => path.join(PHOTO_DIR, c.id + ".png");
const hasPhoto = (c) => { try { return fs.statSync(photoFile(c)).size > 500; } catch (e) { return false; } };
function cropPortrait(buf) {
	const { createCanvas, Image } = require(process.env.CANVAS_PATH || "canvas");
	if (!Buffer.isBuffer(buf) || buf.length < 200 || buf.length > 4e6) throw new BankError("BAD_IMAGE");
	const img = new Image();
	try { img.src = buf; } catch (e) { throw new BankError("BAD_IMAGE"); }
	if (!img.width || !img.height) throw new BankError("BAD_IMAGE");
	// قصّ عمودي 5:6.2 من النص، ومايل لفوق شوي (الوجه غالباً بالثلث الفوقاني)
	const W = 500, H = 620, ar = W / H;
	let sw = img.width, sh = img.height;
	if (sw / sh > ar) sw = sh * ar; else sh = sw / ar;
	const sx = (img.width - sw) / 2, sy = Math.max(0, Math.min(img.height - sh, (img.height - sh) * 0.3));
	const cv = createCanvas(W, H); cv.getContext("2d").drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
	return cv.toBuffer("image/png");
}
function setPhoto(bank, c, buf, initial) {
	if (initial && hasPhoto(c)) return { citizen: c, skipped: true };
	const png = cropPortrait(buf);
	let paid = 0;
	if (!initial) {
		if (c.photo_free > 0) q("UPDATE citizens SET photo_free=photo_free-1 WHERE id=?").run(c.id);
		else { charge(bank, c, CFG.changeFee, "id_photo"); paid = CFG.changeFee; }
	}
	fs.mkdirSync(PHOTO_DIR, { recursive: true });
	fs.writeFileSync(photoFile(c), png, { mode: 0o600 });
	q("UPDATE citizens SET photo_v=photo_v+1 WHERE id=?").run(c.id);
	if (!initial) event(c.id, "photo", {});
	return { citizen: citizenById(c.id), paid };
}

// ── الشارات والأرقام المميزة (الحاكم) ──
const badgesOf = (c) => { try { return JSON.parse(c.badges || "[]"); } catch (e) { return []; } };
function toggleBadge(c, name) {
	const b = badgesOf(c), n = String(name || "").trim().slice(0, 20);
	if (!n) throw new BankError("BAD_INPUT", "اكتب اسم الشارة.");
	const i = b.indexOf(n); if (i >= 0) b.splice(i, 1); else b.push(n);
	q("UPDATE citizens SET badges=? WHERE id=?").run(JSON.stringify(b.slice(0, 6)), c.id);
	return i < 0;
}
function giveNumber(bank, c, serial) {
	serial = Number(serial);
	if (!Number.isSafeInteger(serial) || serial < 1 || serial > 999999) throw new BankError("BAD_INPUT", "رقم من 1 لـ 999999");
	if (q("SELECT 1 FROM citizens WHERE bank_id=? AND serial=?").get(bank.id, serial)) throw new BankError("BAD_INPUT", "هالرقم مأخوذ.");
	const r = region(bank), num = numberOf(r.code, c.issued, serial);
	q("UPDATE citizens SET serial=?, number=? WHERE id=?").run(serial, num, c.id);
	event(c.id, "number", { from: c.number, to: num });
	return citizenById(c.id);
}

// ── النسخة الرقمية الموقّعة (للنقل/التحقق) ──
function payload(c, bank) {
	const r = region(bank);
	return { v: 1, n: c.number, r: r.code, rn: r.name, fn: c.first_name, ln: c.last_name, la: c.latin_name, g: c.gender || null, b: c.birth || null, i: new Date(c.issued).toISOString().slice(0, 10), e: new Date(c.expires).toISOString().slice(0, 10) };
}
function token(c, bank) {
	const p = b64u(JSON.stringify(payload(c, bank)));
	const sig = crypto.sign(null, Buffer.from("lulu-id:1:" + p), keys().priv);
	return `lulu-id:1:${p}.${b64u(sig)}`;
}
function verifyToken(t) {
	const m = String(t || "").trim().match(/^lulu-id:1:([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/);
	if (!m) return null;
	try {
		if (!crypto.verify(null, Buffer.from("lulu-id:1:" + m[1]), keys().pub, unb64u(m[2]))) return null;
		const p = JSON.parse(unb64u(m[1]).toString("utf8"));
		const c = q("SELECT * FROM citizens WHERE number=?").get(p.n);
		return { payload: p, current: !!c && c.first_name === p.fn && c.last_name === p.ln && c.status === "active", expired: new Date(p.e).getTime() + DAY < Date.now() };
	} catch (e) { return null; }
}

// ── إحصاء الإقليم ──
function census(bank) {
	const base = q("SELECT COUNT(*) n, SUM(gender='m') m, SUM(gender='f') f, MIN(issued) first FROM citizens WHERE bank_id=? AND status='active'").get(bank.id);
	const oldest = q("SELECT first_name, last_name, number FROM citizens WHERE bank_id=? AND status='active' AND serial<>1 ORDER BY issued LIMIT 1").get(bank.id);
	const rich = q(`SELECT c.first_name, c.last_name, a.balance FROM citizens c JOIN users u ON u.citizen_id=c.id JOIN accounts a ON a.user_id=u.id AND a.type='personal'
		WHERE c.bank_id=? AND c.status='active' ORDER BY a.balance DESC LIMIT 3`).all(bank.id);
	return { ...base, oldest, rich };
}
const history = (c, n = 8) => q("SELECT * FROM citizen_events WHERE citizen_id=? ORDER BY id DESC LIMIT ?").all(c.id, n);

// البطاقة المؤقتة (للي ما عنده هوية): 7 أيام من أول مرة طلبها
function tempStart(ident) {
	if (ident.temp_id) return ident.temp_id;
	const t = Date.now(); q("UPDATE identities SET temp_id=? WHERE id=?").run(t, ident.id); return t;
}

// ذكرى إصدار الهوية: تهنئة + 200 هدية (لمرة بالسنة) — بيمشي مع جولة الصيانة
function anniversaries(bank, notify, gift) {
	const today = new Date().toISOString().slice(5, 10), y = new Date().getFullYear();
	for (const c of q("SELECT * FROM citizens WHERE bank_id=? AND status='active'").all(bank.id)) {
		const d = new Date(c.issued);
		if (d.toISOString().slice(5, 10) !== today || d.getFullYear() >= y) continue;
		const k = `idanniv:${c.id}:${y}`; if (D.counter(k)) continue; D.counter(k, 1);
		const yrs = y - d.getFullYear();
		try { gift && gift(c, 200); } catch (e) {}
		try { notify(c, `🎂 اليوم ذكرى هويتك ${yrs === 1 ? "الأولى" : "رقم " + yrs} بـ${region(bank).name}! هدية صغيرة إلك 🎁`); } catch (e) {}
	}
}

module.exports = { CFG, SEALS, region, setRegion, citizenOf, citizenById, issue, backfill, absorb, expired, blocked, spendGate, renew, rename, setPhoto, hasPhoto, photoFile, badgesOf, toggleBadge, giveNumber, token, verifyToken, census, history, tempStart, anniversaries, validNumber, keys, special };
