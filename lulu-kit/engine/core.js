"use strict";
// منطق البنك: الفروع، الهويات، المستخدمين، التحويل، البطاقات، الدفع، الجوائز
const crypto = require("crypto");
const U = require("./util");
const D = require("./db");
const { q, now, BankError } = D;

const CFG = {
	networkFeeBp: 50,          // رسوم الشبكة بين فرعين: 0.5%
	networkFeeMin: 1,
	bigTransfer: 10000,        // فوق هيك التحويل بدو PIN على الموقع
	linkedDailyCap: 5000,      // حساب مربوط من فرع تاني: سقف صرف يومي
	dailyReward: [100, 300],   // المكافأة اليومية (من المركزي، بحدود ميزانية الفرع)
	rouletteMax: 5000,
	newAccountCap: 2000,       // أول 24 ساعة: سقف التحويل لحسابات جديدة
};

// ── الفروع ──
function createBank({ code, name, color1, color2, cmd = "بنك", status = "beta" }) {
	code = String(code || "").padStart(5, "0");
	if (!/^\d{5}$/.test(code)) throw new BankError("BAD_BRANCH");
	const keyId = "lb_" + U.token(9);
	const secret = U.token(32);
	q("INSERT INTO banks (code, name, color1, color2, key_id, secret_enc, status, cmd, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
		.run(code, name, color1 || "#2A1638", color2 || "#F0C2A8", keyId, U.encrypt(secret), status, cmd, now());
	const b = q("SELECT * FROM banks WHERE code=?").get(code);
	D.revenueAccount(b.id);
	D.audit("admin", "bank.create", { code, name });
	return { bank: b, key: keyId + "." + secret };
}
const bankByKey = (keyId) => q("SELECT * FROM banks WHERE key_id=?").get(keyId);
const bankById = (id) => q("SELECT * FROM banks WHERE id=?").get(id);

// توقيع طلب البوت: HMAC(secret, ts \n nonce \n method \n path \n sha256(body))
function sign(secret, ts, nonce, method, p, body) {
	return crypto.createHmac("sha256", secret).update([ts, nonce, method, p, U.sha256(body || "")].join("\n")).digest("hex");
}
function verifyBot(h, method, p, body) {
	const keyId = h["x-bank-key"], ts = Number(h["x-timestamp"]), nonce = String(h["x-nonce"] || ""), sig = String(h["x-signature"] || "");
	const b = keyId && bankByKey(String(keyId));
	if (!b) throw new BankError("BAD_KEY");
	if (!ts || Math.abs(Date.now() / 1000 - ts) > 60) throw new BankError("STALE");
	if (!/^[A-Za-z0-9_-]{8,64}$/.test(nonce)) throw new BankError("BAD_NONCE");
	if (!U.safeEq(sig, sign(U.decrypt(b.secret_enc), String(ts), nonce, method, p, body))) throw new BankError("BAD_SIGNATURE");
	try { q("INSERT INTO nonces (bank_id, nonce, at) VALUES (?, ?, ?)").run(b.id, nonce, now()); }
	catch (e) { throw new BankError("REPLAY"); }
	// 13/12: فروع حزمة الشبكة: لازم النسخة رسمية (بصمتها موقّعة عندنا)
	if (b.need_build && !require("./join").official(String((h && h["x-kit-build"]) || ""))) { const e = new BankError("MODIFIED"); e.text = "⛔ نسخة حزمة الشبكة عندك مش رسمية (انعدّلت أو قديمة كتير).\nنزّل النسخة الرسمية من جيثب وحطها مكان القديمة."; throw e; }
	// 13/12: التجميد بعد التوقيع (اللي معه المفتاح الصح بس بيعرف السبب)
	if (b.status === "frozen") { const e = new BankError("BANK_FROZEN"); e.text = b.frozen_reason ? require("./guard").FROZEN_TEXT : "⛔ مفتاح هالبوت موقف حالياً. راجع المطوّر."; throw e; }
	try { require("./netpanel").touch(b, String((h && h["x-client-ver"]) || "")); } catch (e) {} // 13/12: آخر اتصال + طلبات اليوم
	if (Math.random() < 0.01) q("DELETE FROM nonces WHERE at < ?").run(now() - 10 * 60e3);
	return b;
}

// ── الهويات: كل فرع بيشوف ناسه بس ──
function identity(bank, platform, uid, name, thread) {
	platform = String(platform || "messenger").slice(0, 20); uid = String(uid || "").slice(0, 64);
	if (!uid) throw new BankError("NO_UID");
	let i = q("SELECT * FROM identities WHERE bank_id=? AND platform=? AND uid=?").get(bank.id, platform, uid);
	if (!i) {
		q("INSERT INTO identities (bank_id, platform, uid, name, created) VALUES (?, ?, ?, ?, ?)").run(bank.id, platform, uid, name || null, now());
		i = q("SELECT * FROM identities WHERE bank_id=? AND platform=? AND uid=?").get(bank.id, platform, uid);
	}
	q("UPDATE identities SET name=COALESCE(?, name), last_thread=COALESCE(?, last_thread), last_seen=? WHERE id=?").run(name || null, thread || null, now(), i.id);
	return q("SELECT * FROM identities WHERE id=?").get(i.id);
}
const userById = (id) => id ? q("SELECT * FROM users WHERE id=?").get(id) : null;
const mainAccount = (userId) => q("SELECT * FROM accounts WHERE user_id=? AND type='personal' ORDER BY id LIMIT 1").get(userId);
const accountByNumber = (n) => q("SELECT * FROM accounts WHERE number=? AND type='personal'").get(String(n));
const fullName = (u) => u ? `${u.first_name || ""} ${u.last_name || ""}`.trim() : "";

// ── التسجيل (من الموقع) ──
function startRegistration(ident) {
	const t = U.token();
	q("INSERT INTO tokens (hash, kind, data, expires, created) VALUES (?, 'register', ?, ?, ?)").run(U.sha256(t), JSON.stringify({ identity: ident.id }), now() + 30 * 60e3, now());
	return t;
}
function useToken(t, kind, { consume = true } = {}) {
	const r = q("SELECT * FROM tokens WHERE hash=? AND kind=?").get(U.sha256(t || ""), kind);
	if (!r || r.used || r.expires < now()) return null;
	if (consume) q("UPDATE tokens SET used=1 WHERE hash=?").run(r.hash);
	return { ...r, data: JSON.parse(r.data || "{}") };
}
function newToken(kind, data, ms) {
	const t = U.token();
	q("INSERT INTO tokens (hash, kind, data, expires, created) VALUES (?, ?, ?, ?, ?)").run(U.sha256(t), kind, JSON.stringify(data || {}), now() + ms, now());
	return t;
}

const NAME_RE = /^[\p{L}][\p{L}\s'-]{0,29}$/u;
function validateRegistration(f) {
	const e = {};
	if (!NAME_RE.test(String(f.first_name || "").trim())) e.first_name = "اكتب اسم صحيح";
	if (!NAME_RE.test(String(f.last_name || "").trim())) e.last_name = "اكتب اسم العائلة";
	if (!/^[A-Z][A-Z ]{2,25}$/.test(String(f.latin_name || "").trim().toUpperCase())) e.latin_name = "حروف إنجليزية بس (مثل SARA KHALED)";
	if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(String(f.email || "").trim())) e.email = "إيميل غير صحيح";
	else if (q("SELECT id FROM users WHERE email=?").get(String(f.email).trim().toLowerCase())) e.email = "هالإيميل مسجّل من قبل";
	if (String(f.password || "").length < 8) e.password = "8 أحرف على الأقل";
	if (!/^\d{4,6}$/.test(U.toLatinDigits(f.pin || ""))) e.pin = "4 إلى 6 أرقام";
	if (!f.agree) e.agree = "لازم توافق على الشروط";
	return e;
}

// أول خطوة: نحفظ الطلب ونبعت كود للإيميل. الحساب ما بينفتح إلا بعد التأكيد.
function registerPending(identityId, f) {
	const c = U.code(6);
	const data = {
		identity: identityId, first_name: String(f.first_name).trim(), last_name: String(f.last_name).trim(),
		latin_name: String(f.latin_name).trim().toUpperCase().replace(/\s+/g, " "), email: String(f.email).trim().toLowerCase(),
		pass_hash: U.hashPassword(f.password), pin_hash: null, pin: U.encrypt(U.toLatinDigits(f.pin)), code_hash: U.hmac("email", c), tries: 0,
	};
	const t = newToken("verify", data, 15 * 60e3);
	return { token: t, code: c, email: data.email };
}
function verifyEmail(t, c) {
	const r = q("SELECT * FROM tokens WHERE hash=? AND kind='verify'").get(U.sha256(t || ""));
	if (!r || r.used || r.expires < now()) throw new BankError("EXPIRED");
	const d = JSON.parse(r.data);
	if (d.tries >= 5) throw new BankError("TOO_MANY");
	if (!U.safeEq(U.hmac("email", U.toLatinDigits(c || "").trim()), d.code_hash)) {
		d.tries++; q("UPDATE tokens SET data=? WHERE hash=?").run(JSON.stringify(d), r.hash);
		throw new BankError("BAD_CODE");
	}
	return D.tx(() => {
		q("UPDATE tokens SET used=1 WHERE hash=?").run(r.hash);
		if (q("SELECT id FROM users WHERE email=?").get(d.email)) throw new BankError("EMAIL_TAKEN");
		const ident = q("SELECT * FROM identities WHERE id=?").get(d.identity);
		if (!ident) throw new BankError("NO_IDENTITY");
		if (ident.user_id) throw new BankError("ALREADY_REGISTERED");
		const info = q("INSERT INTO users (first_name, last_name, latin_name, email, pass_hash, home_bank, created) VALUES (?, ?, ?, ?, ?, ?, ?)")
			.run(d.first_name, d.last_name, d.latin_name, d.email, d.pass_hash, ident.bank_id, now());
		const uid = Number(info.lastInsertRowid);
		q("UPDATE users SET pin_hash=? WHERE id=?").run(U.hmac("pin", uid, U.decrypt(d.pin)), uid);
		q("UPDATE identities SET user_id=?, is_home=1 WHERE id=?").run(uid, ident.id);
		try { econ().claim(ident.id, uid); } catch (e) {}
		let num; do { num = U.accountNumber(); } while (q("SELECT id FROM accounts WHERE number=?").get(num));
		q("INSERT INTO accounts (number, user_id, bank_id, type, created) VALUES (?, ?, ?, 'personal', ?)").run(num, uid, ident.bank_id, now());
		D.audit("user:" + uid, "register", { bank: ident.bank_id, email: d.email });
		return { user: userById(uid), account: accountByNumber(num), identity: ident };
	});
}

// ── الدخول للموقع ──
function login(email, password) {
	const u = q("SELECT * FROM users WHERE email=?").get(String(email || "").trim().toLowerCase());
	if (u && u.login_lock > now()) throw new BankError("LOCKED");
	if (!u || !U.checkPassword(password, u.pass_hash)) {
		if (u) { const f = u.login_fail + 1; q("UPDATE users SET login_fail=?, login_lock=? WHERE id=?").run(f >= 5 ? 0 : f, f >= 5 ? now() + 15 * 60e3 : 0, u.id); }
		throw new BankError("BAD_LOGIN");
	}
	q("UPDATE users SET login_fail=0 WHERE id=?").run(u.id);
	const t = U.token(24);
	q("INSERT INTO sessions (hash, user_id, expires) VALUES (?, ?, ?)").run(U.sha256(t), u.id, now() + 12 * 3600e3);
	return { session: t, user: u };
}
function session(t) {
	if (!t) return null;
	const s = q("SELECT * FROM sessions WHERE hash=?").get(U.sha256(t));
	return s && s.expires > now() ? userById(s.user_id) : null;
}
const logout = (t) => q("DELETE FROM sessions WHERE hash=?").run(U.sha256(t || ""));

function checkPin(user, pin) {
	if (user.pin_lock > now()) throw new BankError("PIN_LOCKED");
	if (!U.safeEq(U.hmac("pin", user.id, U.toLatinDigits(pin || "").trim()), user.pin_hash || "")) {
		const f = user.pin_fail + 1;
		q("UPDATE users SET pin_fail=?, pin_lock=? WHERE id=?").run(f >= 5 ? 0 : f, f >= 5 ? now() + 3600e3 : 0, user.id);
		throw new BankError("BAD_PIN");
	}
	q("UPDATE users SET pin_fail=0 WHERE id=?").run(user.id);
}

// ── صلاحية الهوية على الحساب: الفرع الأصلي = كامل، فرع مربوط = بسقف يومي ──
function spendCheck(ident, amount) {
	require("./ident").spendGate(ident); // 13/12: هوية منتهية من أكتر من 7 أيام → ما في صرف
	if (ident.is_home) return;
	const k = `spend:${ident.id}:${U.day()}`;
	if (D.counter(k) + amount > (ident.daily_cap || CFG.linkedDailyCap)) throw new BankError("LINK_CAP");
}
function spendAdd(ident, amount) { if (!ident.is_home) D.counter(`spend:${ident.id}:${U.day()}`, amount); }

// ── التحويل ──
function quote(fromAcc, toAcc, amount) {
	if (!Number.isSafeInteger(amount) || amount < 1) throw new BankError("BAD_AMOUNT");
	if (!toAcc) throw new BankError("NO_RECIPIENT");
	if (fromAcc.id === toAcc.id) throw new BankError("SAME_ACCOUNT");
	const bank = bankById(fromAcc.bank_id);
	let fee = Math.floor(amount * bank.fee_bp / 10000);
	if (bank.fee_bp) { if (bank.fee_min) fee = Math.max(fee, bank.fee_min); if (bank.fee_max) fee = Math.min(fee, bank.fee_max); }
	const inter = fromAcc.bank_id !== toAcc.bank_id;
	const net = inter ? Math.max(CFG.networkFeeMin, Math.floor(amount * CFG.networkFeeBp / 10000)) : 0;
	return { amount, fee, net, total: amount + fee + net, inter };
}
function transfer({ ident, toAcc, amount, idem, byBank }) {
	const user = userById(ident.user_id);
	const from = mainAccount(user.id);
	const qu = quote(from, toAcc, amount);
	const fresh = now() - user.created < 24 * 3600e3;
	if (fresh && D.counter(`out:${user.id}:${U.day()}`) + qu.total > CFG.newAccountCap) throw new BankError("NEW_ACCOUNT_CAP");
	spendCheck(ident, qu.total);
	const t = D.post({
		type: qu.inter ? "transfer_interbank" : "transfer_internal", bankId: byBank.id, idem,
		lines: [
			{ account: from.id, amount: -qu.total },
			{ account: toAcc.id, amount: qu.amount },
			{ account: D.revenueAccount(from.bank_id).id, amount: qu.fee },
			{ account: D.sysAccount("network").id, amount: qu.net },
		],
		meta: { fee: qu.fee + qu.net, from: from.number, to: toAcc.number, by: ident.id },
	});
	if (!t.replay) { spendAdd(ident, qu.total); D.counter(`out:${user.id}:${U.day()}`, qu.total); bumpXp(user.id, 2); }
	return { tx: t, quote: qu, from: accountByNumber(from.number) };
}

// إصدار من المركزي (المطور فقط، مسجّل بالتدقيق)
function mint(toAcc, amount, actor, bankId) {
	const t = D.post({ type: "mint", bankId, lines: [{ account: D.sysAccount("central").id, amount: -amount }, { account: toAcc.id, amount }], meta: { actor } });
	D.audit(actor, "mint", { to: toAcc.number, amount });
	return t;
}

// ── جوائز وألعاب: السيرفر بيقرر، ومن ميزانية الفرع اليومية ──
function prize(bank, acc, amount, type, meta) {
	const k = `prize:${bank.id}:${U.day()}`;
	if (amount > 0 && D.counter(k) + amount > bank.prize_budget) throw new BankError("PRIZE_BUDGET");
	const t = D.post({ type, bankId: bank.id, lines: [{ account: D.sysAccount("central").id, amount: -amount }, { account: acc.id, amount }], meta });
	if (amount > 0) D.counter(k, amount);
	return t;
}
function daily(bank, ident) {
	const user = userById(ident.user_id);
	const k = `daily:${user.id}:${U.day()}`; // لكل شخص، مش لكل بوت
	if (D.counter(k)) throw new BankError("DAILY_TAKEN");
	const amount = crypto.randomInt(CFG.dailyReward[0], CFG.dailyReward[1] + 1);
	const t = D.tx(() => { D.counter(k, 1); return prize(bank, mainAccount(user.id), amount, "reward", { kind: "daily" }); });
	bumpXp(user.id, 5, "daily");
	return { amount, tx: t };
}
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
function roulette(bank, ident, bet, pick) {
	const user = userById(ident.user_id);
	const acc = mainAccount(user.id);
	if (!Number.isSafeInteger(bet) || bet < 10 || bet > CFG.rouletteMax) throw new BankError("BAD_BET");
	spendCheck(ident, bet);
	const p = String(pick || "").trim();
	let kind, num = null;
	if (/^(احمر|أحمر|red)$/i.test(p)) kind = "red"; else if (/^(اسود|أسود|black)$/i.test(p)) kind = "black";
	else if (/^(زوجي|even)$/i.test(p)) kind = "even"; else if (/^(فردي|odd)$/i.test(p)) kind = "odd";
	else if (/^\d{1,2}$/.test(U.toLatinDigits(p)) && +U.toLatinDigits(p) <= 36) { kind = "num"; num = +U.toLatinDigits(p); }
	else throw new BankError("BAD_PICK");
	const r = crypto.randomInt(0, 37);
	const win = kind === "num" ? r === num : r !== 0 && (kind === "red" ? RED.has(r) : kind === "black" ? !RED.has(r) : kind === "even" ? r % 2 === 0 : r % 2 === 1);
	const mult = kind === "num" ? 36 : 2;
	return D.tx(() => {
		// الرهان بيروح للمركزي، والربح بيرجع منه بحدود الميزانية
		D.post({ type: "game_bet", bankId: bank.id, lines: [{ account: acc.id, amount: -bet }, { account: D.sysAccount("central").id, amount: bet }], meta: { game: "roulette", pick: p } });
		spendAdd(ident, bet);
		if (win) prize(bank, acc, bet * mult, "game_win", { game: "roulette", r });
		if (win) bumpXp(user.id, 1, "game");
		return { r, red: RED.has(r), win, payout: win ? bet * mult : 0, balance: mainAccount(user.id).balance };
	});
}
// العضويات حسب الرصيد: [من، الاسم، اللون، المفتاح، الترتيب]
const TIERS = [[1e7, "أسطورية", "#9D4EDD", "obsidian", 6], [1e6, "ماسية", "#7FE7FF", "diamond", 5], [2e5, "بلاتينية", "#CFE8F2", "platinum", 4], [5e4, "ذهبية", "#F5D27A", "gold", 3], [1e4, "فضية", "#E6EAF0", "silver", 2], [0, "برونزية", "#E8A27C", "bronze", 1]];
const xpFor = (l) => 10 * (l - 1) * (l - 1); // خبرة بداية المستوى l
let _econ; const econ = () => _econ || (_econ = require("./econ").make(module.exports));
// 13/12: المستوى الموحّد (shared/xp.js) — نفس مستوى البوتات. الفرع الأساسي بيقرأ ويكتب هناك،
// الفروع الخارجية (بوتات تانية ما إلها قاعدتنا) بتضل على users.xp بنفس المعادلة
// UNIFIED_XP = ملف المستوى الموحّد لبوتاتنا (بحزمة الشبكة بيصير null، والمستوى كله بـ xpcore)
const UNIFIED_XP = "";
const hasUnified = (() => { try { return !!UNIFIED_XP && require("fs").existsSync(UNIFIED_XP); } catch (e) { return false; } })();
let _XP = null; const XPM = () => _XP || (_XP = hasUnified ? require(UNIFIED_XP) : require("./xpcore"));
const XC = () => require("./xpcore");
const homeIdent = (uid) => q("SELECT i.platform, i.uid FROM identities i WHERE i.user_id=? AND i.bank_id=(SELECT MIN(id) FROM banks) ORDER BY i.last_seen DESC LIMIT 1").get(uid);
const bumpXp = (uid, n, kind = "transfer") => {
	q("UPDATE users SET xp = xp + ? WHERE id=?").run(n, uid);
	const h = hasUnified ? homeIdent(uid) : null;
	if (h) { try { XPM().add(h.platform, h.uid, kind, kind === "work" ? n : undefined); } catch (e) {} return; }
	const li = q("SELECT id FROM identities WHERE user_id=? ORDER BY last_seen DESC LIMIT 1").get(uid);
	if (li) { try { XC().add(li.id, kind, kind === "work" ? n : undefined); } catch (e) {} }
};
const lvlCache = new Map();
function uInfo(user) {
	const id = user && user.id; if (!id) return { level: 1, pct: 0 };
	const c = lvlCache.get(id); if (c && Date.now() - c.t < 30e3) return c.v;
	let v = null;
	const h = hasUnified ? homeIdent(id) : null;
	if (!h) { try { const X = XC(), xp = Math.max(X.userXp(id), Number(user.xp) || 0), l = Math.max(1, X.level(xp)); v = { level: l, pct: (xp - X.need(l)) / Math.max(1, X.need(l + 1) - X.need(l)) }; } catch (e) {} }
	if (h) { try { const i = XPM().info(h.platform, h.uid); v = { level: Math.max(1, i.level), pct: i.next ? i.cur / i.next : 0 }; } catch (e) {} }
	if (!v) { const X = XPM(), xp = Number(user.xp) || 0, l = Math.max(1, X.level(xp)); v = { level: l, pct: (xp - X.need(l)) / Math.max(1, X.need(l + 1) - X.need(l)) }; }
	if (lvlCache.size > 2000) lvlCache.clear();
	lvlCache.set(id, { t: Date.now(), v }); return v;
}
const userLevel = (user) => uInfo(user).level;
const userPct = (user) => uInfo(user).pct;
const level = (xp) => Math.max(1, XPM().level(Number(xp) || 0));
const levelPct = (xp) => { const X = XPM(), l = level(xp); return ((Number(xp) || 0) - X.need(l)) / Math.max(1, X.need(l + 1) - X.need(l)); };
function tier(balance) {
	return TIERS.find(([m]) => balance >= m);
}

// ── البطاقات ──
function issueCard(user) {
	const acc = mainAccount(user.id);
	const n = q("SELECT COUNT(*) n FROM cards WHERE account_id=? AND status='active'").get(acc.id).n;
	if (n >= 3) throw new BankError("CARD_LIMIT");
	const bank = bankById(acc.bank_id);
	let num; do { num = U.cardNumber(bank.code); } while (q("SELECT id FROM cards WHERE number_hash=?").get(U.hmac("card", num)));
	const cvv = U.code(3);
	const d = new Date(); const exp = String(d.getMonth() + 1).padStart(2, "0") + "/" + String((d.getFullYear() + 3) % 100).padStart(2, "0");
	q("INSERT INTO cards (account_id, number_enc, number_hash, last4, holder, exp, cvv_hash, cvv_enc, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
		.run(acc.id, U.encrypt(num), U.hmac("card", num), num.slice(-4), user.latin_name, exp, U.hmac("cvv", num, cvv), U.encrypt(cvv), now());
	D.audit("user:" + user.id, "card.issue", { last4: num.slice(-4) });
	return q("SELECT * FROM cards WHERE number_hash=?").get(U.hmac("card", num));
}
const cardsOf = (userId) => q("SELECT c.* FROM cards c JOIN accounts a ON a.id=c.account_id WHERE a.user_id=? AND c.status!='cancelled' ORDER BY c.id").all(userId);
// العرض الكامل مرة وحدة: CVV بينمسح بعد أول عرض
function revealCard(card) {
	const out = { number: U.decrypt(card.number_enc), cvv: card.cvv_enc ? U.decrypt(card.cvv_enc) : null };
	if (card.cvv_enc) q("UPDATE cards SET cvv_enc=NULL WHERE id=?").run(card.id);
	return out;
}

// ── طلبات الدفع ──
function createIntent(payeeAcc, amount, description, bankId) {
	if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1e9) throw new BankError("BAD_AMOUNT");
	let pid; do { pid = U.publicId(); } while (q("SELECT id FROM intents WHERE public_id=?").get(pid));
	q("INSERT INTO intents (public_id, payee_account, bank_id, amount, description, expires, created) VALUES (?, ?, ?, ?, ?, ?, ?)")
		.run(pid, payeeAcc.id, bankId, amount, String(description || "").slice(0, 80), now() + 15 * 60e3, now());
	return q("SELECT * FROM intents WHERE public_id=?").get(pid);
}
const intentByPid = (pid) => q("SELECT * FROM intents WHERE public_id=?").get(String(pid || ""));
function expireIntents() {
	const old = q("SELECT * FROM intents WHERE status IN ('pending','awaiting_code') AND expires < ?").all(now());
	for (const it of old) {
		D.tx(() => {
			if (it.status === "awaiting_code" && it.card_id) { const c = q("SELECT * FROM cards WHERE id=?").get(it.card_id); q("UPDATE accounts SET hold = MAX(0, hold - ?) WHERE id=?").run(it.amount, c.account_id); }
			q("UPDATE intents SET status='expired' WHERE id=?").run(it.id);
		});
	}
}
// الدافع اختار بطاقة: نحجز المبلغ ونطلع كود
function chooseCard(it, user, cardId) {
	if (it.status !== "pending" || it.expires < now()) throw new BankError("INTENT_CLOSED");
	const card = q("SELECT c.*, a.user_id, a.balance, a.hold FROM cards c JOIN accounts a ON a.id=c.account_id WHERE c.id=?").get(cardId);
	if (!card || card.user_id !== user.id) throw new BankError("NO_CARD");
	if (card.status !== "active") throw new BankError("CARD_FROZEN");
	const [mm, yy] = card.exp.split("/").map(Number);
	if (new Date(2000 + yy, mm, 1) < new Date()) throw new BankError("CARD_EXPIRED");
	if (card.account_id === it.payee_account) throw new BankError("SAME_ACCOUNT");
	if (card.balance - card.hold < it.amount) throw new BankError("INSUFFICIENT_FUNDS");
	const c = U.code(4);
	const wasel = !!user.wasel_otp && q("SELECT id FROM identities WHERE user_id=? AND platform='wasel'").get(user.id);
	D.tx(() => {
		q("UPDATE accounts SET hold = hold + ? WHERE id=?").run(it.amount, card.account_id);
		q("UPDATE intents SET status='awaiting_code', payer_user=?, card_id=?, code_hash=?, code_tries=0, via=?, expires=? WHERE id=?")
			.run(user.id, card.id, U.hmac("intent", it.id, c), wasel ? "wasel" : "chat", now() + 5 * 60e3, it.id);
	});
	return { code: c, via: wasel ? "wasel" : "chat" };
}
function confirmIntent(it, c, { byUserId } = {}) {
	if (!it || it.status !== "awaiting_code" || it.expires < now()) throw new BankError("INTENT_CLOSED");
	if (byUserId && byUserId !== it.payer_user) throw new BankError("NOT_PAYER");
	if (!U.safeEq(U.hmac("intent", it.id, U.toLatinDigits(c || "").trim()), it.code_hash)) {
		const tries = it.code_tries + 1;
		q("UPDATE intents SET code_tries=? WHERE id=?").run(tries, it.id);
		if (tries >= 3) { cancelIntent(it, "failed"); throw new BankError("TOO_MANY"); }
		throw new BankError("BAD_CODE");
	}
	return D.tx(() => {
		const card = q("SELECT * FROM cards WHERE id=?").get(it.card_id);
		q("UPDATE accounts SET hold = MAX(0, hold - ?) WHERE id=?").run(it.amount, card.account_id);
		const payee = q("SELECT * FROM accounts WHERE id=?").get(it.payee_account);
		const t = D.post({ type: "card_payment", bankId: it.bank_id, idem: "intent:" + it.public_id, lines: [{ account: card.account_id, amount: -it.amount }, { account: payee.id, amount: it.amount }], meta: { intent: it.public_id, card: card.last4 } });
		q("UPDATE intents SET status='succeeded', tx_id=? WHERE id=?").run(t.id, it.id);
		bumpXp(it.payer_user, 2);
		return { tx: t, card, payee };
	});
}
function cancelIntent(it, status = "cancelled") {
	D.tx(() => {
		if (it.status === "awaiting_code" && it.card_id) { const c = q("SELECT * FROM cards WHERE id=?").get(it.card_id); q("UPDATE accounts SET hold = MAX(0, hold - ?) WHERE id=?").run(it.amount, c.account_id); }
		q("UPDATE intents SET status=? WHERE id=?").run(status, it.id);
	});
}

// ── إشعارات للبوت (البوت بيسحبها، فبيشتغل حتى بلا رابط عام) ──
// بنبعت لآخر مكان حكى فيه الشخص مع هالفرع، وما بنفتح خاص جديد أبداً
function notifyUser(userId, text, { platform = null } = {}) {
	const ids = q(`SELECT * FROM identities WHERE user_id=? ${platform ? "AND platform=?" : ""} AND last_thread IS NOT NULL ORDER BY last_seen DESC LIMIT 1`).all(...(platform ? [userId, platform] : [userId]));
	for (const i of ids) q("INSERT INTO outbox (bank_id, platform, uid, thread, text, created) VALUES (?, ?, ?, ?, ?, ?)").run(i.bank_id, i.platform, i.uid, i.last_thread, text, now());
	return ids.length;
}

// ربط هوية بفرع تاني بحساب موجود (الكود بيطلع من هوية مسجّلة، وبينكتب من الهوية الجديدة)
function linkCode(ident) {
	const c = U.code(8);
	q("INSERT INTO tokens (hash, kind, data, expires, created) VALUES (?, 'link', ?, ?, ?)").run(U.sha256("link:" + c), JSON.stringify({ user: ident.user_id }), now() + 5 * 60e3, now());
	return c;
}
function useLinkCode(ident, c) {
	if (ident.user_id) throw new BankError("ALREADY_LINKED");
	const r = useToken("link:" + U.toLatinDigits(c || "").trim(), "link");
	if (!r) throw new BankError("BAD_CODE");
	const user = userById(r.data.user);
	const home = q("SELECT 1 FROM identities WHERE user_id=? AND bank_id=? AND is_home=1").get(user.id, ident.bank_id);
	q("UPDATE identities SET user_id=?, is_home=?, daily_cap=? WHERE id=?").run(user.id, home || user.home_bank === ident.bank_id ? 1 : 0, CFG.linkedDailyCap, ident.id);
	try { econ().claim(ident.id, user.id); } catch (e) {}
	D.audit("user:" + user.id, "link", { identity: ident.id, bank: ident.bank_id, platform: ident.platform });
	return user;
}

function statement(userId, n = 10) {
	const acc = mainAccount(userId);
	return q("SELECT e.amount, e.balance_after, e.created, t.type, t.ref, t.meta FROM entries e JOIN transactions t ON t.id=e.tx_id WHERE e.account_id=? ORDER BY e.id DESC LIMIT ?").all(acc.id, n);
}

module.exports = { hasUnified, isUnifiedBank: (b) => hasUnified && b && b.id === (q("SELECT MIN(id) id FROM banks").get() || {}).id, lvlReset: () => lvlCache.clear(), userLevel, userPct, spendCheck, spendAdd, econ, bumpXp, TIERS, xpFor, levelPct, CFG, createBank, bankByKey, bankById, sign, verifyBot, identity, userById, mainAccount, accountByNumber, fullName, startRegistration, useToken, newToken, validateRegistration, registerPending, verifyEmail, login, session, logout, checkPin, quote, transfer, mint, prize, daily, roulette, level, tier, issueCard, cardsOf, revealCard, createIntent, intentByPid, expireIntents, chooseCard, confirmIntent, cancelIntent, notifyUser, linkCode, useLinkCode, statement, spendCheck };
