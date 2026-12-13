"use strict";
// ═════════════════════════════════════════════════════════════════
//  واجهة البوتات (13/12): السيرفر بيناديها بعد التحقق من التوقيع،
//  وحزمة الشبكة بتناديها مباشرة جوّا البوت بالوضع المحلي (بلا مفتاح)
// ═════════════════════════════════════════════════════════════════
const D = require("./db"), C = require("./core"), U = require("./util"), BOT = require("./bot"), LOGO = require("./logo");
const J = (status, body) => ({ status, body });
async function call(bank, p, qs, data, { sendMail } = {}) {
	qs = qs || new URLSearchParams();
	data = data || {};
		if (p === "/v1/bot/command") return J(200, { ok: true, ...BOT.handle(bank, data) });
		if (p === "/v1/bot/reply") {
			const out = BOT.reply(bank, data);
			if (out && out.mail) { const mm = out.mail; delete out.mail; try { if (sendMail) await sendMail(mm.to, mm.subject, mm.text, mm.html); } catch (e) { console.error("[mail]", e.message); } }
			return J(200, { ok: true, ...out });
		}
		if (p === "/v1/bot/outbox") return J(200, { ok: true, ...BOT.outbox(bank, qs.get("platform")) });
		if (p === "/v1/bot/ack") return J(200, { ok: true, ...BOT.ack(bank, data.ids) });
		// شعار الفرع: صاحب البوت بس (البوت بيتأكد إنه ADMINBOT، والطلب موقّع بمفتاح الفرع)
		if (p === "/v1/bot/logo") {
			try {
				if (data.remove) LOGO.remove(bank); else LOGO.set(bank, Buffer.from(String(data.image || ""), "base64"));
				D.audit("bot:" + bank.code, data.remove ? "logo.remove" : "logo.set", { by: data.uid });
				return J(200, { ok: true });
			} catch (e) { return J(400, { ok: false, error: e.code || "BAD_IMAGE" }); }
		}
		// بوابة الاقتصاد: أوامر البوت القديمة (ألعاب، متجر…) — السيرفر بيقرر حسب سياسة الأمر
		if (p === "/v1/bot/econ") {
			try {
				const ident = C.identity(bank, data.platform, data.uid, data.name, data.thread);
				const on = bank.status === "live" || !!(ident.tester || ident.admin);
				if (data.op === "mode") return J(200, { ok: true, bank: on, registered: !!ident.user_id });
				if (!on) return J(200, { ok: false, error: "NOT_ROUTED" });
				const E = C.econ();
				if (data.op === "balance") return J(200, { ok: true, balance: E.balance(ident), pending: E.pendingOf(ident.id) });
				if (data.op === "credit") {
					const r = E.credit(bank, ident, data.amount, String(data.cmd || ""), data.thread);
					// ربح لعبة = نقاط مستوى (بوتاتنا بتحسبها عندها بالمستوى الموحّد)
					let up = 0; if (r.paid > 0 && !C.isUnifiedBank(bank) && /^(G|T|Ch)-/.test(String(data.cmd || "")) && !/^T-مهمات$/.test(data.cmd)) { try { up = require("./xpcore").add(ident.id, "game").up || 0; } catch (e) {} }
					return J(200, { ok: true, ...r, up, balance: E.balance(ident) });
				}
				// 13/12: المستوى والمهمات (للفروع الخارجية والوضع المحلي)
				if (data.op === "xp") { const X = require("./xpcore"); const r = X.batch(bank, ident, data); return J(200, { ok: true, ...r }); }
				if (data.op === "level") { const X = require("./xpcore"); return J(200, { ok: true, ...X.info(ident), name: ident.name }); }
				if (data.op === "tasks") {
					const X = require("./xpcore");
					const r = X.tasks(bank, ident, (amount) => E.credit(bank, ident, amount, "T-مهمات", data.thread).paid);
					return J(200, { ok: true, ...r, level: X.info(ident) });
				}
				// نقل المستويات من الوضع المحلي لما البوت ينضم: مرة وحدة، أول 3 أيام، لحد مستوى 20 (الفلوس ما بتنتقل)
				if (data.op === "import") {
					const X = require("./xpcore");
					if (!bank.need_build || Date.now() - bank.created > 3 * 864e5 || D.counter("import:" + bank.id)) return J(200, { ok: false, error: "IMPORT_CLOSED" });
					D.counter("import:" + bank.id, 1);
					let n = 0;
					for (const it of (Array.isArray(data.levels) ? data.levels : []).slice(0, 5000)) {
						const L = Math.max(0, Math.min(20, Math.floor(Number(it.level) || 0))); if (L < 2 || !/^\d{3,25}$/.test(String(it.uid || ""))) continue;
						const id2 = C.identity(bank, data.platform, String(it.uid), String(it.name || "").slice(0, 60));
						D.q("UPDATE identities SET xp=MAX(xp, ?) WHERE id=?").run(X.need(L), id2.id); n++;
					}
					D.audit("bot:" + bank.code, "levels.import", { n });
					return J(200, { ok: true, imported: n });
				}
				if (data.op === "top") {
					const rows = D.q("SELECT name, xp FROM identities WHERE bank_id=? AND xp>0 ORDER BY xp DESC LIMIT 10").all(bank.id);
					const X = require("./xpcore");
					return J(200, { ok: true, top: rows.map((r) => ({ name: r.name || "؟", xp: r.xp, level: X.level(r.xp) })) });
				}
				if (data.op === "debit") return J(200, { ok: true, ...E.debit(bank, ident, data.amount, String(data.cmd || ""), data.thread), balance: E.balance(ident) });
				return J(400, { ok: false, error: "BAD_OP" });
			} catch (e) { return J(200, { ok: false, error: e.code || "ERR" }); }
		}
		// 13/12: صورة الهوية. initial = صورة المنصة (أول مرة، تلقائي). غير هيك = الشخص بدّلها (مرة ببلاش وبعدين 2000)
		if (p === "/v1/bot/photo") {
			const ID = require("./ident");
			try {
				const ident = C.identity(bank, data.platform, data.uid, data.name, data.thread);
				const cz = ID.citizenOf(ident);
				if (!cz) return J(200, { ok: false, error: "NO_ID", text: "ما عندك هوية. ابعت .هوية بالخاص." });
				const r = ID.setPhoto(bank, cz, Buffer.from(String(data.image || ""), "base64"), !!data.initial);
				const text = data.initial ? "" : `✅ تغيّرت صورة هويتك${r.paid ? ` (−${U.fmt(r.paid)})` : " (ببلاش)"}.`;
				return J(200, { ok: true, skipped: !!r.skipped, text, then: data.initial ? null : "هوية" });
			} catch (e) { if (!e.code) console.error("[idphoto]", e); return J(200, { ok: false, error: e.code || "ERR", text: BOT.errText(e) }); }
		}
		if (p === "/v1/bot/civil") {
			try {
				const ID = require("./ident"), i = D.q("SELECT * FROM identities WHERE bank_id=? AND platform=? AND uid=?").get(bank.id, String(data.platform || ""), String(data.uid || ""));
				const cz = i && ID.citizenOf(i); if (cz) ID.absorb(cz, { spouse: data.spouse || null });
				return J(200, { ok: true });
			} catch (e) { return J(200, { ok: false }); }
		}
		if (p === "/v1/bot/hello") {
			// 13/12: أول مطوّر بيفعّل البوت بيصير صاحب الفرع (إذا ما في صاحب لسا)
			let owner = false; try { owner = require("./netpanel").claimOwner(bank, qs.get("platform") || "messenger", qs.get("uid"), qs.get("name")); } catch (e) {}
			return J(200, { ok: true, owner, bank: { code: bank.code, name: bank.name, cmd: bank.cmd, status: bank.status } });
		}
		return J(404, { ok: false, error: "NOT_FOUND" });
}
module.exports = { call };
