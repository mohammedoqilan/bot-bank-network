"use strict";
// 13/12: التسجيل من المحادثة (بالخاص) — سؤال بكل رسالة، بلا موقع، عشان اللي عندهم فيس مجاني بس.
// الإيميل وتاريخ الميلاد اختياريين وبآخر التسجيل. الإيميل بينفع لاسترجاع الحساب ودخول الموقع.
// الحالة محفوظة بجدول tokens (kind=regwiz)، والبوت بيبعت كل رسالة عادية بالخاص لـ /v1/bot/reply طول ما الجلسة شغالة.
const U = require("./util");
const D = require("./db");
const C = require("./core");
const { q } = D;

const TTL = 15 * 60e3;
const NAME_RE = /^[\p{L}][\p{L}\s'-]{0,29}$/u;
const SKIP = /^(تخطي|تخطى|سكيب|لا|لأ|بلا|مابدي|ما بدي|skip|no)$/i;
const CANCEL = /^(الغاء|إلغاء|الغي|ألغي|وقف|cancel|stop)$/i;
const YES = /^(موافق|موافقه|موافقة|تمام|اكيد|أكيد|نعم|ايوا|ايوه|اي|ok|okay|yes)$/i;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;

const save = (tk, d) => q("UPDATE tokens SET data=?, expires=? WHERE hash=?").run(JSON.stringify(d), Date.now() + TTL, tk);
const ask = (token, text, extra = {}) => ({ actions: [{ type: "text", text, listen: token }], ...extra });
const done = (text, extra = {}) => ({ actions: [{ type: "text", text }], end: true, ...extra });
// تحويل تقريبي للاسم العربي لحروف إنجليزية (اقتراح بس، الشخص بيقدر يغيّره)
const AR = { "ا": "a", "أ": "a", "إ": "e", "آ": "a", "ب": "b", "ت": "t", "ث": "th", "ج": "j", "ح": "h", "خ": "kh", "د": "d", "ذ": "th", "ر": "r", "ز": "z", "س": "s", "ش": "sh", "ص": "s", "ض": "d", "ط": "t", "ظ": "z", "ع": "a", "غ": "gh", "ف": "f", "ق": "q", "ك": "k", "ل": "l", "م": "m", "ن": "n", "ه": "h", "ة": "a", "و": "o", "ي": "i", "ى": "a", "ئ": "e", "ؤ": "o", "ء": "" };
const FIX = { "محمد": "MOHAMMED", "احمد": "AHMED", "أحمد": "AHMED", "علي": "ALI", "عمر": "OMAR", "مصطفى": "MUSTAFA", "يوسف": "YOUSEF", "ابراهيم": "IBRAHIM", "إبراهيم": "IBRAHIM", "خالد": "KHALED", "سارة": "SARA", "ساره": "SARA", "فاطمة": "FATIMA", "مريم": "MARIAM", "نور": "NOOR", "عبدالله": "ABDULLAH", "عبد": "ABD", "حسن": "HASSAN", "حسين": "HUSSEIN", "محمود": "MAHMOUD", "لانا": "LANA", "ليلى": "LAILA", "رنا": "RANA", "هبة": "HIBA", "آية": "AYA", "اية": "AYA" };
const translit = (s) => String(s || "").trim().split(/\s+/).map((w) => FIX[w] || w.replace(/^ال/, "al-").split("").map((ch) => AR[ch] ?? (/[A-Za-z-]/.test(ch) ? ch : "")).join("").replace(/-/g, " ").replace(/([aeiou])\1+/g, "$1").toUpperCase()).join(" ").replace(/\s+/g, " ").trim().slice(0, 26).trim();
const latinOf = (s) => { const t = String(s || "").normalize("NFKD").replace(/[^\x20-\x7E]/g, "").replace(/[^A-Za-z ]/g, " ").replace(/\s+/g, " ").trim().toUpperCase(); return /^[A-Z][A-Z ]{2,25}$/.test(t) ? t : ""; };
const ID = () => require("./ident");
const GENDER = (t) => /^(ولد|شب|شاب|ذكر|رجل|زلمة|m|male|boy)$/i.test(t) ? "m" : /^(بنت|صبية|انثى|أنثى|مرا|f|female|girl)$/i.test(t) ? "f" : null;

// الأوضاع: id (هوية، وبعدها بنك إذا thenBank) · bank (رقم سري + فتح حساب من الهوية) · rename · addmail
function begin(ident, mode, extra = {}) {
	q("UPDATE tokens SET used=1 WHERE kind='regwiz' AND used=0 AND data LIKE ?").run(`{"identity":${ident.id},%`);
	const t = U.token();
	const first = { id: "first", rename: "first", bank: "pin", addmail: "email", photo: "photo", pass: "pw" }[mode];
	const d = { identity: ident.id, mode, step: first, ...extra };
	q("INSERT INTO tokens (hash, kind, data, expires, created) VALUES (?, 'regwiz', ?, ?, ?)").run(U.sha256(t), JSON.stringify(d), Date.now() + TTL, Date.now());
	return t;
}

function startId(bank, ident, { thenBank = false, gender = null } = {}) {
	const r = ID().region(bank);
	const t = begin(ident, "id", { thenBank, gender: gender === "m" || gender === "f" ? gender : null });
	return ask(t, `🪪 إصدار هوية ${r.name}${thenBank ? " (وبعدها بنفتحلك حساب البنك)" : ""}\nكم سؤال صغير، كل واحد برسالة. أول إصدار ببلاش. بأي وقت اكتب «الغاء».\n\n1️⃣ شو اسمك الأول؟`);
}
function startBank(bank, ident, cz) {
	const t = begin(ident, "bank");
	return ask(t, `🏦 فتح حساب في ${bank.name} بهويتك ${cz.number}\n\n🔐 اختار رقم سري (PIN) من 4 لـ 6 أرقام.\nبتحتاجه للتحويلات الكبيرة والشراء الغالي. لا تعطيه لحدا.\n(رح أمسحه من سجل البوت بعد ما يوصل) — أو «الغاء».`);
}
function startRename(bank, ident, cz) {
	const t = begin(ident, "rename");
	const fee = cz.name_free > 0 ? "أول تعديل ببلاش" : `الرسوم ${U.fmt(ID().CFG.changeFee)} من رصيدك`;
	return ask(t, `✏️ تعديل الاسم على الهوية (${fee}).\n1️⃣ اسمك الأول؟ — أو «الغاء».`);
}
function startPhoto(bank, ident, cz) {
	const t = begin(ident, "photo");
	const fee = cz.photo_free > 0 ? "أول تغيير ببلاش" : `التغيير بـ${U.fmt(ID().CFG.changeFee)} من رصيدك`;
	return { actions: [{ type: "text", text: `📸 ابعتلي الصورة هلق (${fee}).\nبقصّها وبحطها عالهوية. — أو «الغاء».`, listen: t, photo: true }] };
}
// 13/12: كلمة سر للموقع (للي سجّلوا بالمحادثة)
function startPass(bank, ident) {
	const t = begin(ident, "pass");
	return ask(t, "🔐 اكتب كلمة سر للموقع (8 أحرف أو أكتر).\nبتنمسح رسالتك من سجلّي. — أو «الغاء».");
}
function startEmail(bank, ident) {
	const t = begin(ident, "addmail");
	return ask(t, `📧 اكتب إيميلك (بيلزمك لترجّع حسابك إذا ضاع، ولتدخل الموقع). أو «الغاء».`);
}

function createUser(ident, cz, pinEnc) {
	return D.tx(() => {
		const fresh = q("SELECT * FROM identities WHERE id=?").get(ident.id);
		if (!fresh) throw new D.BankError("NO_IDENTITY");
		if (fresh.user_id) throw new D.BankError("ALREADY_REGISTERED");
		const email = cz.email && !q("SELECT id FROM users WHERE email=?").get(cz.email) ? cz.email : null;
		const info = q("INSERT INTO users (first_name, last_name, latin_name, email, pass_hash, home_bank, birth, citizen_id, created) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?)")
			.run(cz.first_name, cz.last_name, cz.latin_name, email, fresh.bank_id, cz.birth || null, cz.id, Date.now());
		const uid = Number(info.lastInsertRowid);
		q("UPDATE users SET pin_hash=? WHERE id=?").run(U.hmac("pin", uid, U.decrypt(pinEnc)), uid);
		q("UPDATE identities SET user_id=?, is_home=1 WHERE id=?").run(uid, fresh.id);
		q("UPDATE identities SET user_id=? WHERE citizen_id=? AND user_id IS NULL").run(uid, cz.id);
		try { C.econ().claim(fresh.id, uid); } catch (e) {}
		let num; do { num = U.accountNumber(); } while (q("SELECT id FROM accounts WHERE number=?").get(num));
		q("INSERT INTO accounts (number, user_id, bank_id, type, created) VALUES (?, ?, ?, 'personal', ?)").run(num, uid, fresh.bank_id, Date.now());
		D.audit("user:" + uid, "register", { bank: fresh.bank_id, via: "chat", citizen: cz.id });
		return { user: C.userById(uid), account: C.accountByNumber(num) };
	});
}

function mailFor(bank, to, name, code) {
	return {
		to, subject: "كود تأكيد إيميلك في " + bank.name,
		text: `أهلا ${name}، كود التأكيد: ${code} (صالح 15 دقيقة). اكتبه للبوت بالمحادثة. إذا ما طلبته إنت، تجاهل الإيميل.`,
		html: `<div dir="rtl" style="font-family:sans-serif;max-width:420px"><div style="background:${bank.color1};color:${bank.color2};padding:18px;font-size:24px;font-weight:bold">${U.esc(bank.name)}</div><p>أهلا ${U.esc(name)}،</p><p>هاد كود تأكيد إيميلك، اكتبه للبوت بالمحادثة:</p><p style="font:bold 32px monospace;letter-spacing:8px;background:#F4ECF5;padding:14px;text-align:center">${code}</p><p style="color:#888;font-size:12px">صالح 15 دقيقة. إذا ما طلبته إنت، تجاهل الإيميل.<br>عملة وهوية افتراضية للعب داخل البوتات، بدون أي قيمة حقيقية.</p></div>`,
	};
}

function parseBirth(s) {
	const m = U.toLatinDigits(s).match(/^(\d{1,2})\s*[\/\-. ]\s*(\d{1,2})\s*[\/\-. ]\s*(\d{4})$/) || U.toLatinDigits(s).match(/^(\d{4})\s*[\/\-. ]\s*(\d{1,2})\s*[\/\-. ]\s*(\d{1,2})$/);
	if (!m) return null;
	let [d, mo, y] = m[1].length === 4 ? [+m[3], +m[2], +m[1]] : [+m[1], +m[2], +m[3]];
	const yr = new Date().getFullYear();
	if (y < 1930 || y > yr - 6 || mo < 1 || mo > 12 || d < 1 || d > new Date(y, mo, 0).getDate()) return null;
	return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const PIN_Q = `🔐 اختار رقم سري (PIN) من 4 لـ 6 أرقام.\nبتحتاجه للتحويلات الكبيرة والشراء الغالي. لا تعطيه لحدا.\n(رح أمسحه من سجل البوت بعد ما يوصل)`;

// خطوة: رسالة الشخص → السؤال الجاي. hooks: { onId(cz, thenBank), onBank(out), onRename(cz) }
function step(bank, ident, token, text, hooks) {
	const tk = U.sha256(token || "");
	const r = q("SELECT * FROM tokens WHERE hash=? AND kind='regwiz'").get(tk);
	if (!r) return { actions: [], end: true };
	const d = JSON.parse(r.data);
	if (d.identity !== ident.id) return { actions: [] };
	const cmd = bank.cmd;
	if (r.used || r.expires < Date.now()) return done(`خلص الوقت ⏳ ابدأ من جديد (.هوية أو .${cmd} تسجيل).`);
	const t = String(text || "").trim().replace(/\s+/g, " ");
	const end = (msg, extra) => { q("UPDATE tokens SET used=1 WHERE hash=?").run(tk); return done(msg, extra); };
	if (CANCEL.test(t)) return end({ id: "انلغى إصدار الهوية. بأي وقت: .هوية", bank: `انلغى فتح الحساب. بأي وقت: .${cmd} تسجيل`, rename: "انلغى التعديل.", addmail: "انلغى.", pass: "انلغى، ما تغيّرت كلمة السر.", photo: "تمام، ما تغيّرت الصورة." }[d.mode] || "انلغى.");
	if (!t) return ask(token, "ابعتلي كتابة بس 🙂");
	const next = (s, msg, extra) => { d.step = s; save(tk, d); return ask(token, msg, extra); };
	const cz = ID().citizenOf(q("SELECT * FROM identities WHERE id=?").get(ident.id));
	if (d.mode === "id" && cz && d.step !== "pin" && d.step !== "pin2" && d.step !== "bankagree") return end("عندك هوية من قبل. اكتب .هوية لتشوفها.");
	const afterLatin = () => d.mode === "rename" ? next("agree", renameText(d, cz)) : d.gender ? next("birth", BIRTH_Q) : next("gender", "4️⃣ ولد ولا بنت؟");
	const BIRTH_Q = `5️⃣ تاريخ ميلادك؟ (اختياري)\nمثل 15/3/2005 — أو اكتب «تخطي».`;
	const toAgree = (prefix = "") => next("agree", prefix + idText(bank, d));

	switch (d.step) {
		case "first":
			if (!NAME_RE.test(t)) return ask(token, "اكتب اسمك الأول بس، حروف بلا أرقام أو رموز.");
			d.first_name = t;
			return next("last", `أهلا ${t} 👋\n2️⃣ واسم العائلة؟`);
		case "last": {
			if (!NAME_RE.test(t)) return ask(token, "اكتب اسم العائلة، حروف بس.");
			d.last_name = t;
			const sug = latinOf(`${d.first_name} ${d.last_name}`) || latinOf(translit(`${d.first_name} ${d.last_name}`)) || latinOf(ident.name);
			d.sug = sug || null;
			return next("latin", `3️⃣ اسمك بالإنجليزي متل ما بدك ينكتب عالهوية (مثل SARA KHALED)` + (sug ? `\nأو اكتب «تمام» ليكون: ${sug}` : ""));
		}
		case "latin": {
			const v = YES.test(t) && d.sug ? d.sug : t.toUpperCase();
			if (!/^[A-Z][A-Z ]{2,25}$/.test(v)) return ask(token, "حروف إنجليزية بس، من 3 لـ 26 حرف (مثل SARA KHALED)" + (d.sug ? ` — أو «تمام» لـ ${d.sug}` : "") + ".");
			d.latin_name = v.replace(/\s+/g, " "); delete d.sug;
			return afterLatin();
		}
		case "gender": {
			const g = GENDER(t); if (!g) return ask(token, "اكتب «ولد» أو «بنت».");
			d.gender = g; return next("birth", BIRTH_Q);
		}
		case "birth": {
			if (!SKIP.test(t)) { const b = parseBirth(t); if (!b) return ask(token, "ما فهمت التاريخ. اكتبه هيك: يوم/شهر/سنة (مثل 15/3/2005) أو «تخطي»."); d.birth = b; }
			if (process.env.BANK_LOCAL) return toAgree(); // الوضع المحلي (حزمة الشبكة بلا مفتاح): ما في بريد
			return next("email", `6️⃣ إيميلك؟ (اختياري)\nبيفيدك إذا ضاع حسابك أو بدك تدخل الموقع، وبتقدر تضيفه بعدين بـ .${cmd} ايميل\nاكتبه، أو «تخطي».`);
		}
		case "email": case "code": {
			const fin = (prefix = "") => d.mode === "addmail" ? end(prefix || "تمام.") : toAgree(prefix ? prefix + "\n\n" : "");
			if (d.step === "code") {
				if (SKIP.test(t)) { delete d.email; delete d.code_hash; return fin(d.mode === "addmail" ? "تمام، بلا إيميل." : ""); }
				if (EMAIL_RE.test(t)) return sendCode();
				if (!U.safeEq(U.hmac("email", U.toLatinDigits(t)), d.code_hash || "")) {
					d.tries = (d.tries || 0) + 1;
					if (d.tries >= 5) { delete d.email; delete d.code_hash; return fin(d.mode === "addmail" ? "محاولات كتير ❌ جرّب بعدين." : "محاولات كتير، كمّلنا بلا إيميل (بتقدر تضيفه بعدين)."); }
					save(tk, d); return ask(token, `الكود غلط ❌ (باقيلك ${5 - d.tries}) — أو «تخطي».`);
				}
				delete d.code_hash; d.verified = true;
				if (d.mode === "addmail") {
					const u = C.userById(ident.user_id);
					if (u && q("SELECT id FROM users WHERE email=? AND id<>?").get(d.email, u.id)) return end("هالإيميل صار مسجّل لحساب تاني.");
					if (u) q("UPDATE users SET email=? WHERE id=?").run(d.email, u.id);
					if (cz) q("UPDATE citizens SET email=? WHERE id=?").run(d.email, cz.id);
					D.audit("ident:" + ident.id, "email_set", {});
					return end(`✅ تم، صار إيميلك ${d.email}`);
				}
				return toAgree("✅ تأكد الإيميل.\n\n");
			}
			if (SKIP.test(t)) return fin();
			return sendCode();
			function sendCode() {
				const e = t.toLowerCase();
				if (!EMAIL_RE.test(e)) return ask(token, "هاد مش إيميل صحيح. اكتبه متل name@gmail.com أو «تخطي».");
				if (q("SELECT id FROM users WHERE email=?").get(e) || q("SELECT id FROM citizens WHERE email=?").get(e)) return ask(token, `هالإيميل مسجّل لحدا تاني. إذا إلك، اربط حسابك بـ .${cmd} ربط من البوت التاني. أو اكتب إيميل تاني / «تخطي».`);
				const c = U.code(6);
				d.email = e; d.code_hash = U.hmac("email", c); d.tries = 0; d.sent = (d.sent || 0) + 1;
				if (d.sent > 3) { delete d.email; delete d.code_hash; return fin("بعتت أكواد كتير، كمّلنا بلا إيميل."); }
				return next("code", `📩 بعتلك كود من 6 أرقام على ${e} (شوف كمان بالسبام). اكتبه هون — أو «تخطي».`, { mail: mailFor(bank, e, d.first_name || (cz && cz.first_name) || "", c) });
			}
		}
		case "agree": {
			if (!YES.test(t)) return ask(token, d.mode === "rename" ? "اكتب «موافق» لتعديل الاسم، أو «الغاء»." : "اكتب «موافق» لإصدار الهوية، أو «الغاء».");
			if (d.mode === "rename") {
				if (!cz) return end("ما لقيت هويتك.");
				q("UPDATE tokens SET used=1 WHERE hash=?").run(tk);
				const nz = ID().rename(bank, cz, d);
				return { ...hooks.onRename(nz), end: true };
			}
			let nz;
			try { nz = ID().issue(bank, ident, d); }
			catch (e) { if (e.code === "HAS_ID") return end("عندك هوية من قبل. اكتب .هوية لتشوفها."); throw e; }
			if (d.thenBank && !C.userById(ident.user_id)) {
				const out = hooks.onId(nz, true);
				d.step = "pin"; d.mode = "bank"; save(tk, d);
				return { actions: [...out.actions, { type: "text", text: `هلق حساب البنك:\n${PIN_Q}`, listen: token }], fetchAvatar: true };
			}
			q("UPDATE tokens SET used=1 WHERE hash=?").run(tk);
			return { ...hooks.onId(nz, false), end: true, fetchAvatar: true };
		}
		case "pw": {
			if (t.length < 8) return ask(token, "لازم 8 أحرف أو أكتر. جرّب كمان مرة.", { redact: true });
			if (/^(.)\1+$/.test(t) || /^(12345678|123456789|password|qwertyui)/i.test(t)) return ask(token, "هالكلمة سهلة كتير 😅 اختار أصعب.", { redact: true });
			d.pw = U.encrypt(t);
			return next("pw2", "اكتبها كمان مرة للتأكيد.", { redact: true });
		}
		case "pw2": {
			if (t !== U.decrypt(d.pw)) { delete d.pw; return next("pw", "مش متل بعض ❌ اكتب كلمة السر من جديد.", { redact: true }); }
			const u = q("SELECT * FROM users WHERE id=?").get(ident.user_id);
			if (!u) return end("ما عندك حساب.");
			q("UPDATE users SET pass_hash=? WHERE id=?").run(U.hashPassword(t), u.id);
			q("DELETE FROM sessions WHERE user_id=?").run(u.id);
			D.audit("ident:" + ident.id, "set_password", { user: u.id });
			return end(`✅ انحفظت كلمة السر.\nتفوت الموقع بإيميلك (${u.email.replace(/^(.{2}).*(@.*)$/, "$1•••$2")}) وكلمة السر من أي جهاز.`, { redact: true });
		}
		case "photo":
			return { actions: [{ type: "text", text: "ابعت صورة (مش كتابة) 📸 — أو «الغاء».", listen: token, photo: true }] };
		case "pin": {
			const p = U.toLatinDigits(t);
			if (!/^\d{4,6}$/.test(p)) return ask(token, "من 4 لـ 6 أرقام بس.", { redact: /\d{3,}/.test(p) });
			if (/^(\d)\1+$/.test(p) || "0123456789".includes(p) || "9876543210".includes(p)) return ask(token, "هالرقم سهل كتير (مكرر أو متسلسل) 😅 اختار غيره.", { redact: true });
			d.pin = U.encrypt(p);
			return next("pin2", "اكتبه كمان مرة للتأكيد.", { redact: true });
		}
		case "pin2": {
			const p = U.toLatinDigits(t);
			if (!U.safeEq(p, U.decrypt(d.pin))) { delete d.pin; return next("pin", "الرقمين مش متل بعض ❌ اكتب الرقم السري من جديد (4 لـ 6 أرقام).", { redact: true }); }
			return next("bankagree", `العملة بـ${bank.name} افتراضية للعب جوّا البوتات، بلا أي قيمة حقيقية ولا بتنصرف.\nاكتب «موافق» لفتح الحساب، أو «الغاء».`, { redact: true });
		}
		case "bankagree": {
			if (!YES.test(t)) return ask(token, "اكتب «موافق» لفتح الحساب، أو «الغاء».");
			if (!cz) return end("لازم هوية أول: .هوية");
			q("UPDATE tokens SET used=1 WHERE hash=?").run(tk);
			try { return { ...hooks.onBank(createUser(ident, cz, d.pin)), end: true }; }
			catch (e) { if (e.code === "ALREADY_REGISTERED") return done(`عندك حساب من قبل. اكتب .${cmd} لتشوفه.`); throw e; }
		}
	}
	return end("صار خطأ، ابدأ من جديد.");
}

const idText = (bank, d) => [`📋 راجع معلوماتك:`, `الاسم: ${d.first_name} ${d.last_name}`, `بالإنجليزي: ${d.latin_name}`, `الجنس: ${d.gender === "f" ? "بنت" : "ولد"}`, `تاريخ الميلاد: ${d.birth ? d.birth.split("-").reverse().join("/") : "—"}`, `الإيميل: ${d.email && d.verified ? d.email : "—"}`, ``,
	`الهوية افتراضية للعب جوّا البوتات، مش وثيقة رسمية. صالحة سنة.`, `اكتب «موافق» لإصدارها، أو «الغاء».`].join("\n");
const renameText = (d, cz) => [`الاسم الجديد: ${d.first_name} ${d.last_name} (${d.latin_name})`, cz && cz.name_free > 0 ? "هاد تعديلك المجاني." : `الرسوم ${U.fmt(ID().CFG.changeFee)} من رصيدك.`, `اكتب «موافق» أو «الغاء».`].join("\n");

module.exports = { startPass, startId, startBank, startRename, startEmail, startPhoto, step, parseBirth };
