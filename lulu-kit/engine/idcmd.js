"use strict";
// 13/12: أوامر .هوية و .اقليم (بتوصل من البوت متل أوامر البنك).
const U = require("./util");
const D = require("./db");
const C = require("./core");
const ID = require("./ident");
const CARD = require("./idcard");
const LOGO = require("./logo");
const REG = require("./chatreg");
const { q } = D;

const PLAT = { messenger: "ماسنجر", wasel: "واصل", insta: "إنستغرام", wa: "واتساب", telegram: "تلغرام" };
const PUBLIC = () => process.env.BANK_PUBLIC_URL || "http://127.0.0.1:5077";

function levelOf(cz) {
	if (cz.level) return cz.level;
	const u = q("SELECT xp FROM users WHERE citizen_id=?").get(cz.id);
	return u ? C.userLevel(u) : 1;
}
function frontImg(bank, cz, masked) {
	return CARD.front({ ...cz, level: levelOf(cz) }, ID.region(bank), { masked, logo: LOGO.get(bank), photo: ID.hasPhoto(cz) ? ID.photoFile(cz) : null });
}
function backImg(bank, cz) {
	const plats = [...new Set(q("SELECT platform FROM identities WHERE citizen_id=?").all(cz.id).map((r) => PLAT[r.platform] || r.platform))];
	const u = q("SELECT id FROM users WHERE citizen_id=?").get(cz.id), acc = u ? C.mainAccount(u.id) : null;
	return CARD.back({ ...cz, level: levelOf(cz) }, ID.region(bank), {
		logo: LOGO.get(bank), qr: process.env.BANK_LOCAL ? null : `${PUBLIC()}/id/${cz.number}`, token: ID.token(cz, bank), platforms: plats,
		issuedAt: `${PLAT[cz.platform] || cz.platform || "—"} · فرع ${bank.code}`, bankLast4: acc ? acc.number.slice(-4) : null, bankName: bank.name, badges: ID.badgesOf(cz),
	});
}
const EV = { issue: "إصدار الهوية", renew: "تجديد", rename: "تعديل الاسم", photo: "تغيير الصورة", marry: "زواج", divorce: "طلاق", number: "رقم جديد" };
const day = (ms) => new Date(ms + 3 * 3600e3).toISOString().slice(0, 10).split("-").reverse().join("/");

// ردّ لأمر .هوية — h = { say, img(buf), user, cmd }
function hawiya(bank, b, ident, rest, target, h) {
	const { say, img } = h;
	let cz = ID.citizenOf(ident);
	if (cz && b.ctx) cz = ID.absorb(cz, b.ctx);
	const sub = (rest[0] || "").replace(/^[.!/]/, "");
	const admin = !!ident.admin;
	const dm = !b.isGroup;
	const needDm = (what) => say(`${what} بالخاص بس 🔒 ابعتلي .هوية ${sub} بالخاص.`);

	// هوية شخص تاني (منشن/رد): النسخة العامة دايماً
	if (target && !["شارة", "رقم"].includes(sub)) {
		const ti = q("SELECT * FROM identities WHERE bank_id=? AND platform=? AND uid=?").get(bank.id, ident.platform, String(target.id));
		const tz = ti && ID.citizenOf(ti);
		if (!tz) return say(`${target.name || "هالشخص"} ما عنده هوية لسا.`);
		return { actions: [{ type: "image", url: img(frontImg(bank, tz, true)), text: "" }] };
	}

	switch (sub) {
		case "": case "هويتي": {
			if (!cz) {
				if (dm) return REG.startId(bank, ident, { gender: b.ctx && b.ctx.gender });
				const start = ID.tempStart(ident), until = start + ID.CFG.tempDays * 24 * 3600e3;
				return { actions: [{ type: "image", url: img(CARD.temp(ident.name || "", until, ID.region(bank))), text: "" }] };
			}
			if (!ID.hasPhoto(cz) && !b.avatarTried) return { actions: [], needAvatar: true };
			const tail = ID.expired(cz) ? `\n⚠️ هويتك منتهية. جدّدها: .هوية تجديد (${U.fmt(ID.CFG.renewFee)})` + (ID.blocked(cz) ? "\nالصرف من البنك موقوف لحد التجديد." : "") : "";
			return { actions: [{ type: "image", url: img(frontImg(bank, cz, !dm)), text: dm ? tail.trim() : tail ? tail.trim() : "" }] };
		}
		case "اصدار": case "إصدار": {
			if (cz) return say("عندك هوية من قبل. اكتب .هوية لتشوفها.");
			if (!dm) return needDm("الإصدار");
			return REG.startId(bank, ident, { gender: b.ctx && b.ctx.gender });
		}
		case "ظهر": case "خلف": case "كاملة": {
			if (!cz) return say("ما عندك هوية. ابعت .هوية بالخاص.");
			if (!dm) return needDm("ضهر الهوية");
			return { actions: [{ type: "image", url: img(backImg(bank, cz)), text: "" }] };
		}
		case "رمز": case "نسخة": {
			if (!cz) return say("ما عندك هوية.");
			if (!dm) return needDm("رمز الهوية");
			return say(`🔏 النسخة الرقمية لهويتك (موقّعة من الشبكة، أي بوت بيقدر يتأكد منها):\n\n${ID.token(cz, bank)}\n\nفيها اسمك ورقمك وتواريخ الهوية بس. ما فيها رصيد ولا إيميل ولا رقم سري، ولحالها ما بتعطي حدا صلاحية على حسابك.\nللتحقق: .هوية تحقق <الرمز>`);
		}
		case "تحقق": case "استيراد": {
			const v = ID.verifyToken(rest.slice(1).join(""));
			if (!v) return say("❌ الرمز مش صحيح أو حدا عدّل عليه.");
			const p = v.payload;
			return say([`✅ هوية أصلية من ${p.rn}`, `الاسم: ${p.fn} ${p.ln} (${p.la})`, `الرقم: ${p.n}`, `صالحة لحد: ${p.e.split("-").reverse().join("/")}${v.expired ? " — منتهية ⚠️" : ""}`, v.current ? "مطابقة للسجل الحالي." : "⚠️ مش مطابقة للسجل الحالي (انعدّلت بعدها أو انلغت).",
				sub === "استيراد" ? `\nلتنقل حسابك لهون: اطلب كود من البوت التاني (.${h.cmd} ربط) واكتبه هون: .${h.cmd} ربط <الكود>` : ""].join("\n").trim());
		}
		case "صورة": case "صوره": {
			if (!cz) return say("ما عندك هوية.");
			if (dm) return REG.startPhoto(bank, ident, cz); // 13/12: بلا رد على صورة → بستنى الصورة الجاية
			return say(`📸 ردّ على صورة واكتب .هوية صورة — أو ابعتلي .هوية صورة بالخاص وبعدها الصورة.\n${cz.photo_free > 0 ? "أول تغيير ببلاش." : `التغيير بـ${U.fmt(ID.CFG.changeFee)} من رصيدك.`}`);
		}
		case "تعديل": case "اسم": {
			if (!cz) return say("ما عندك هوية.");
			if (!dm) return needDm("التعديل");
			return REG.startRename(bank, ident, cz);
		}
		case "تجديد": {
			if (!cz) return say("ما عندك هوية.");
			try { cz = ID.renew(bank, cz); }
			catch (e) {
				if (e.code === "NOT_YET") return say(`هويتك صالحة لحد ${day(cz.expires)}. التجديد بيفتح آخر 30 يوم.`);
				if (e.code === "NEED_BANK") return say(`التجديد بـ${U.fmt(ID.CFG.renewFee)} من حساب البنك. افتح حساب: .${h.cmd} تسجيل`);
				throw e;
			}
			return say(`✅ تجددت هويتك لحد ${day(cz.expires)} (−${U.fmt(ID.CFG.renewFee)}).`);
		}
		case "سجل": case "السجل": {
			if (!cz) return say("ما عندك هوية.");
			const ev = ID.history(cz, 10);
			return say(`📜 السجل المدني — ${cz.first_name} ${cz.last_name}\n` + ev.map((e) => { const d = JSON.parse(e.detail || "{}"); return `• ${day(e.at)} — ${EV[e.kind] || e.kind}${d.with ? " من " + d.with : ""}${d.to && e.kind === "rename" ? ": " + d.to : ""}`; }).join("\n"));
		}
		case "شارة": {
			if (!admin) return say("هالأمر للحاكم بس.");
			const ti = target && q("SELECT * FROM identities WHERE bank_id=? AND platform=? AND uid=?").get(bank.id, ident.platform, String(target.id));
			const tz = ti && ID.citizenOf(ti); if (!tz || tz.bank_id !== bank.id) return say("منشن شخص عنده هوية من إقليمك: .هوية شارة @شخص <اسم الشارة>");
			const name = rest.slice(1).join(" ").trim();
			return say(ID.toggleBadge(tz, name) ? `🎖️ انضافت شارة «${name}» لـ${tz.first_name}.` : `انشالت شارة «${name}» من ${tz.first_name}.`);
		}
		case "رقم": {
			if (!admin) return say("هالأمر للحاكم بس.");
			const ti = target && q("SELECT * FROM identities WHERE bank_id=? AND platform=? AND uid=?").get(bank.id, ident.platform, String(target.id));
			const tz = ti && ID.citizenOf(ti); if (!tz || tz.bank_id !== bank.id) return say("منشن شخص عنده هوية من إقليمك: .هوية رقم @شخص 7");
			const nz = ID.giveNumber(bank, tz, U.toLatinDigits(rest[rest.length - 1] || ""));
			return say(`🔢 صار رقم هوية ${nz.first_name}: ${nz.number}`);
		}
		case "مساعدة": case "اوامر":
			return say(["🪪 أوامر الهوية", ".هوية — هويتك (بالخاص كاملة، بالمجموعة عامة)", ".هوية @شخص — هويته العامة", ".هوية ظهر — ضهر الهوية (بالخاص)", ".هوية رمز — النسخة الرقمية (بالخاص)", ".هوية تحقق <رمز> — تأكد من هوية",
				`.هوية صورة — ردّ على صورة (أول مرة ببلاش، بعدين ${U.fmt(ID.CFG.changeFee)})`, `.هوية تعديل — تعديل الاسم (أول مرة ببلاش)`, `.هوية تجديد — بعد سنة (${U.fmt(ID.CFG.renewFee)})`, ".هوية سجل — السجل المدني", ".اقليم — معلومات الإقليم"].join("\n"));
		default: {
			// ".هوية بالخاص/بلخاص" أو كلمة مش معروفة: منتعامل معها كـ .هوية عادية (بدل «ما فهمت»)
			if (!cz) {
				if (dm) return REG.startId(bank, ident, { gender: b.ctx && b.ctx.gender });
				return say(`🪪 لتطلّع هويتك ابعتلي .هوية بالخاص (أول إصدار ببلاش).\nكل الأوامر: .هوية مساعدة`);
			}
			return hawiya(bank, b, ident, [], null, h);
		}
	}
}

function iqlim(bank, b, ident, rest, h) {
	const { say } = h;
	if ((rest[0] || "") === "ضبط") {
		if (!ident.admin) return say("ضبط الإقليم للحاكم (صاحب البوت) بس.");
		const r = ID.setRegion(bank, rest[1], rest.slice(2).join(" "));
		return say(`✅ تم. ${r.name}${r.motto ? " — «" + r.motto + "»" : ""} · ${r.code} · ${r.color}/${r.accent} · ختم ${r.seal}`);
	}
	const r = ID.region(bank), s = ID.census(bank);
	return say([`🏛️ ${r.name}${r.motto ? " — «" + r.motto + "»" : ""}`, `الرمز: ${r.code}${r.governor ? " · الحاكم: " + r.governor : ""}`, `السكان: ${s.n || 0} (👦 ${s.m || 0} · 👧 ${s.f || 0})`,
		s.first ? `التأسيس: ${day(s.first)}` : "", s.oldest ? `أقدم مواطن: ${s.oldest.first_name} ${s.oldest.last_name}` : "",
		s.rich && s.rich.length ? "💰 الأغنى: " + s.rich.map((x, i) => `${i + 1}. ${x.first_name}`).join(" · ") : "",
		ident.admin ? `\nللحاكم: .اقليم ضبط اسم|عبارة|لون|لون2|ختم|رمز|حاكم <القيمة>\nالأختام: ${ID.SEALS.join(" · ")}` : ""].filter(Boolean).join("\n"));
}

module.exports = { hawiya, iqlim, frontImg, backImg };
