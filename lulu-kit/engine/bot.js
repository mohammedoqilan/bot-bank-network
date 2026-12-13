"use strict";
// أوامر البوت: البوت بيبعت شو انكتب ومين كتبه، والسيرفر بيرجع شو يعرض (نص/صورة/انتظار رد). ما في كود بيرجع للبوت أبداً.
const U = require("./util");
const D = require("./db");
const C = require("./core");
const IMG = require("./images");
const LOGO = require("./logo");
const JOB = require("./jobs");
const REG = require("./chatreg");
const IDC = require("./idcmd");
const IDN = require("./ident");
let _M; const MK = () => _M || (_M = require("./market").make(C));
let _L; const LN = () => _L || (_L = require("./loans").make(C));
let _A; const AU = () => _A || (_A = require("./auction").make(C));
const { q } = D;

const PUBLIC = () => process.env.BANK_PUBLIC_URL || "http://127.0.0.1:5077";
const images = new Map(); // رمز → صورة، 10 دقايق
// بطاقات بلمعة متحرّكة (GIF) على ماسنجر بس؛ باقي المنصات ثابتة. بتتخزّن مؤقتاً حسب البطاقة نفسها.
const shineCache = new Map();
function shiny(buf, ident) {
	if (!ident || ident.platform !== "messenger") return { buf, ext: "png" };
	const k = U.sha256(buf.toString("latin1")), hit = shineCache.get(k);
	if (hit) return { buf: hit, ext: "gif" };
	const g = IMG.shine(buf); if (!g) return { buf, ext: "png" };
	if (shineCache.size > 40) shineCache.delete(shineCache.keys().next().value);
	shineCache.set(k, g); return { buf: g, ext: "gif" };
}
function imageUrl(buf, ext = "png") {
	const t = U.token(12);
	images.set(t, { buf, at: Date.now() });
	for (const [k, v] of images) if (Date.now() - v.at > 10 * 60e3) images.delete(k);
	return "/img/" + t + "." + ext;
}

const ERR = {
	BAD_PIN: "الرقم السري غلط.", IMG_BAD: "الصورة مش مقبولة: لازم PNG أو JPEG وأقل من 2.5 ميغا.", FORBIDDEN: "هاد لصاحب البوت بس.", AUC_END: "هالمزاد خلص أو مش موجود.", AUC_OWN: "ما بتقدر تزايد على مزادك 😅", AUC_LIMIT: "عندك 3 مزادات مفتوحة، هاد الحد.", AUC_BIDS: "في مزايدات على مزادك، ما بينلغي.", NO_AUCTION: "ما لقيت هالمزاد.",
	SOLD_OUT: "خلصت النسخ المحدودة من هالغرض 😢", NOT_AVAILABLE: "هالغرض مش متوفر هلق (موسمه خلص أو لسا ما بلّش).", RENTED: "هاد إيجار، ما بينباع بالسوق.", LOAN_OPEN: "عليك قرض لسا. سدّه أول: .قرض سداد", NO_LOAN: "ما عليك قرض ✅", PIN_LOCKED: "محاولات كتير غلط، الرقم السري مقفول ساعة.",
	SHOP_NAME: "اكتب اسم للمحل (حرفين عالأقل).", HAS_SHOP: "عندك محل من قبل. شوفه: .سوق محلي", NO_SHOP: "ما لقيت هالمحل.",
	NO_SHOP_YOURS: "ما عندك محل. افتح واحد: .سوق افتح <اسم المحل> (500 لولو)", SHOP_PENDING: "محلّك لسا بانتظار توثيق صاحب البوت ⏳",
	BAD_PRICE: "السعر لازم يكون من 5 لـ 10,000,000 لولو.", TOO_MANY: "وصلت الحد (15 منتج). شيل شي قديم: .سوق شيل <رقم>",
	NO_ITEM: "ما لقيت هالغرض بحقيبتك. شوفها: .حقيبتي", ITEM_LISTED: "هالغرض معروض بالسوق. شيله من السوق أول.", BAD_TITLE: "اكتب وصف للخدمة (3 حروف عالأقل).",
	NO_LISTING: "ما لقيت هالمنتج، يمكن انباع أو انشال.", OWN_LISTING: "ما بتقدر تشتري من محلّك 😅", HAVE_IT: "عندك هالستايل من قبل ✅",
	ORDER_CLOSED: "هالطلب مسكّر.", NO_ORDER: "ما لقيت هالطلب، أو مش إلك.", BAD_RATING: "التقييم من 1 لـ 5.", NOT_EQUIP: "هالغرض ما بينلبس.",
	INSUFFICIENT_FUNDS: "رصيدك ما بيكفي.", BAD_AMOUNT: "اكتب مبلغ صحيح (رقم موجب).", NO_RECIPIENT: "ما لقيت هالحساب. تأكد من الرقم أو المنشن، ولازم يكون الشخص مسجّل.",
	SAME_ACCOUNT: "ما بتقدر تحوّل لحالك.", LINK_CAP: "وصلت حد الصرف اليومي لهالحساب المربوط. بتقدر ترفعه من الموقع لاحقاً.",
	NEW_ACCOUNT_CAP: "حسابك جديد: أول 24 ساعة في حد للتحويل. جرّب بكرا.", ACCOUNT_FROZEN: "الحساب مجمّد.", DAILY_TAKEN: "أخدت مكافأة اليوم. رجع بكرا.",
	PRIZE_BUDGET: "جوائز هالفرع خلصت اليوم. رجع بكرا.", BAD_BET: "الرهان من 10 لـ 5,000.", BAD_PICK: "اختار: احمر، اسود، زوجي، فردي، أو رقم من 0 لـ 36.",
	CARD_LIMIT: "عندك 3 بطاقات، هاد الحد.", BAD_CODE: "الكود غلط.", TOO_MANY: "محاولات كتير غلط. انلغى الطلب.", INTENT_CLOSED: "ما في طلب دفع بانتظار تأكيدك.",
	ID_EXPIRED: "هويتك منتهية من أكتر من أسبوع، فالصرف موقوف 🪪 جدّدها: .هوية تجديد", NEED_BANK: "لازم حساب بنك لهالشي: .بنك تسجيل", BAD_IMAGE: "ما قدرت أقرأ الصورة، جرّب صورة تانية.", HAS_ID: "عندك هوية من قبل.",
	NOT_PAYER: "هالكود مش إلك.", ALREADY_LINKED: "حسابك هون مربوط من قبل.", EXPIRED: "انتهت صلاحيته، اطلب من جديد.",
};
const errText = (e) => e && e.code === "BAD_INPUT" && e.message && e.message !== "BAD_INPUT" ? e.message : (e && e.code === "AUC_LOW" ? (e.min ? `مزايدتك قليلة. أقل مزايدة هلق ${U.fmt(e.min)} لولو.` : "مزايدتك قليلة، لازم تكون أعلى بشوي من أعلى مزايدة.") : ERR[e && e.code] || "صار خطأ، جرّب كمان شوي.");

const TYPE_AR = { id_gift: "هدية ذكرى الهوية", id_renew: "تجديد الهوية", id_rename: "تعديل اسم الهوية", id_photo: "تغيير صورة الهوية", transfer_internal: "تحويل", transfer_interbank: "تحويل بين فروع", reward: "مكافأة يومية", game_bet: "رهان روليت", game_win: "ربح روليت", card_payment: "دفع بالبطاقة", mint: "إيداع من المركزي", reversal: "إلغاء عملية", salary: "أجر وردية", game: "جايزة لعبة", stake: "رهان", spend: "مصروف", store: "المتجر الرسمي", market: "السوق", escrow: "حجز طلب", escrow_release: "طلب خلص", escrow_refund: "رجوع طلب", shop_fee: "فتح محل", list_fee: "رسوم عرض", claim: "جوايز معلّقة", loan: "قرض من البنك", loan_repay: "سداد قرض", invest: "استثمار", adjust: "تسوية" };
const when = (t) => new Date(t + 3 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
function rowsFor(userId, n) {
	return C.statement(userId, n).map((r) => {
		const m = JSON.parse(r.meta || "{}");
		let label = TYPE_AR[r.type] || r.type;
		if (r.type.startsWith("transfer")) label = r.amount < 0 ? "تحويل لـ " + U.fmtAccount(m.to) : "تحويل من " + U.fmtAccount(m.from);
		return { label, amount: r.amount, when: when(r.created), ref: r.ref };
	});
}

const eq = (uid, kind) => { const it = MK().equipped(uid, kind); return it ? it.key : null; };
function balanceImage(user) {
	const acc = C.mainAccount(user.id), bank = C.bankById(acc.bank_id);
	const since = Date.now() - 864e5;
	const r = q("SELECT COALESCE(SUM(CASE WHEN amount>0 THEN amount END),0) i, COALESCE(SUM(CASE WHEN amount<0 THEN -amount END),0) o FROM entries WHERE account_id=? AND created>=?").get(acc.id, since);
	const t = C.tier(acc.balance), up = C.TIERS.filter((x) => x[0] > acc.balance).pop();
	return IMG.balanceSlip({ skin: eq(user.id, "skin"), logo: LOGO.get(bank), bankName: bank.name, tier: t[3], name: C.fullName(user), balance: acc.balance, hold: acc.hold, inDay: Number(r.i), outDay: Number(r.o),
		nextName: up && up[1], nextNeed: up && up[0] - acc.balance, nextPct: up ? (acc.balance - t[0]) / (up[0] - t[0]) : 1, rows: rowsFor(user.id, 3) });
}

function accountImage(user) {
	const acc = C.mainAccount(user.id), bank = C.bankById(acc.bank_id);
	const tc = q("SELECT COUNT(*) n FROM entries e JOIN transactions t ON t.id=e.tx_id WHERE e.account_id=? AND t.type LIKE 'transfer%'").get(acc.id).n;
	const d = new Date(user.created);
	return IMG.accountCard({ skin: eq(user.id, "skin"), title: eq(user.id, "title"), logo: LOGO.get(bank), bankName: bank.name, branch: bank.code, tier: C.tier(acc.balance)[3], balance: acc.balance, number: acc.number, name: C.fullName(user), level: C.userLevel(user), levelPct: C.userPct(user), since: String(d.getMonth() + 1).padStart(2, "0") + "/" + d.getFullYear(), txCount: Number(tc) });
}

function help(cmd) {
	return [`🏦 أوامر البنك`, `.${cmd} — بطاقة حسابك`, `.${cmd} رصيدي — رصيدك وآخر حركاتك`, `.هوية — هويتك (البنك بينفتح فيها) · .هوية مساعدة`, `.${cmd} تسجيل — افتح حساب (بالخاص، سؤال سؤال)`, `.${cmd} ايميل — أضف إيميل لحسابك (اختياري)`, `.${cmd} كلمة سر — كلمة سر للموقع (بالخاص)`, `.${cmd} تحويل @شخص 500 — أو رقم حساب بدل المنشن`, `.${cmd} كشف — آخر العمليات`, `.${cmd} عمل — الوظائف (كهف، صيد، مزرعة…)`, `.سوق — السوق والمتجر الرسمي`, `.سوق مزاد — المزادات`, `.حقيبتي — أغراضك`, `.${cmd} بطاقتي — بطاقة الدفع`, `.${cmd} بطاقة كاملة — الرقم الكامل (بالخاص)`,
		`.${cmd} فاتورة 500 وصف — رابط دفع لحدا يدفعلك`, `.${cmd} تأكيد 1234 — تأكيد دفعة من الموقع`, `.${cmd} ربط — اربط حسابك ببوت أو منصة تانية (بالخاص)`, `.${cmd} يومي — مكافأة اليوم`, `.قرض — قرض من البنك (من مستوى 3)`,
		`.${cmd} روليت 100 احمر — لعبة`, `🏛️ ضريبة ثروة 1% كل جمعة على اللي فوق 100,000`, `.${cmd} موقع — صفحة حسابك`].join("\n");
}

// المدخل: {platform, uid, name, thread, isGroup, text, mentions:[{id,name}]}
// صاحب الشبكة (السيرفر) أو مطوّر البوت بالوضع المحلي (حزمة الشبكة، ما فيها لوحة)
const ownerOK = (ident) => { try { return require("./netpanel").ownerIdent(ident); } catch (e) { return !!process.env.BANK_LOCAL && !!(ident && ident.admin); } };
function handle(bank, b) {
	const ident = C.identity(bank, b.platform, b.uid, b.name, b.thread);
	if (bank.status === "beta" && !ident.tester && !ident.admin) return { actions: [] }; // تجربة: صمت لغير المختبرين
	const cmd = bank.cmd;
	let raw = String(b.text || "");
	for (const m of b.mentions || []) if (m.name) raw = raw.split("@" + m.name).join(" ").split(m.name).join(" ");
	const text = U.toLatinDigits(raw.replace(/@\S*/g, " ").trim());
	const target = (b.mentions || [])[0] || (b.reply && b.reply.id && String(b.reply.id) !== String(b.uid) ? b.reply : null);
	const [sub0, ...rest] = text.split(/\s+/);
	const sub = (sub0 || "").replace(/^[.!/]/, "");
	const say = (t) => ({ actions: [{ type: "text", text: t }] });
	const user = C.userById(ident.user_id);
	const startJob = (k, h) => {
		const hours = h ? JOB.HOURS[U.toLatinDigits(h)] : 4;
		if (!hours) return say("طول الوردية: قصيرة (ساعتين) · عادية (4 ساعات) · كاملة (8 ساعات)");
		const J = JOB.JOBS[k];
		try {
			const s = JOB.start(bank, ident, user, C.userLevel(user), k, hours);
			return say(`${J.e} بلّشت ورديتك ${J.place} (${JOB.SHIFTS[hours].name}، ${hours} ساعات) 👷\nبتخلص الساعة ${new Date(s.ends).toLocaleTimeString("ar", { timeZone: "Asia/Baghdad", hour: "numeric", minute: "2-digit" })}، وبوصلك أجرك هون.\nما بتقدر تشتغل شغلة تانية لحد ما تخلص.`);
		} catch (e) {
			if (e.code === "BUSY" && e.shift) return say(`إنت أصلاً بالشغل ${JOB.JOBS[e.shift.job].place} 👷 باقي ${JOB.left(e.shift.ends - Date.now())}.\nإذا بدك تترك: .${cmd} استقالة (بلا أجر)`);
			if (e.code === "JOB_LEVEL") return say(`🔒 شغلة ${J.title} بتنفتح بمستوى ${e.need}. مستواك هلق ${C.userLevel(user)}.`);
			throw e;
		}
	};
	const market = (r) => {
		const M = MK(), a = r[0] || "", n = U.parseAmount(r[1]);
		const shopLine = (sh) => `${sh.official ? "🏛️" : "🏪"} #${sh.id} ${sh.name} · ${M.badge(sh)} · ${M.stars(sh)}${sh.sales ? ` · ${sh.sales} بيعة` : ""}`;
		const item = (l) => `#${l.id} ${l.emoji} ${l.title} — ${U.fmt(l.price)} لولو${l.kind === "service" ? " (خدمة، دفع محمي)" : ""}${MK().tag(l) ? " · " + MK().tag(l) : ""}`;
		switch (a) {
			case "": {
				const h = M.home(bank);
				const out = [`🛍️ سوق ${bank.name}`, "", shopLine(h.off) + `  ← .سوق رسمي`];
				if (h.shops.length) out.push("", "🏪 محلات موثّقة:", ...h.shops.map(shopLine));
				if (h.fresh.length) out.push("", "🆕 جديد بالسوق:", ...h.fresh.map((l) => item(l) + ` · ${l.shop}`));
				out.push("", "تشتري بسرعة: .سوق شراء <رقم المنتج>");
				return withLink(out.join("\n"), "/market", "🌐 السوق كامل بالأقسام والبحث");
			}
			case "مزاد": case "مزادات": {
				const A = AU(), sub2 = r[1] || "";
				if (sub2 === "اعرض") {
					const inv = U.parseAmount(r[2]), price = U.parseAmount(r[3]), hrs = U.parseAmount(r[4]) || 6;
					const au = A.create(bank, ident, user, { invId: inv, price, hours: hrs });
					return say(`🔨 انعرض ${au.emoji} «${au.title}» بمزاد #${au.id}\nبيبلّش من ${U.fmt(au.start_price)} لولو، وبيخلص بعد ${hrs} ساعات.\nرسوم العرض ${A.CFG.listFee}، وعمولة 5% عند البيع.`);
				}
				if (sub2 === "الغي" || sub2 === "الغ") { const au = A.cancel(user, U.parseAmount(r[2])); return say(`شلت مزاد «${au.title}».`); }
				const id = U.parseAmount(sub2);
				if (id) {
					const au = A.get(id); if (!au || au.status !== "open") throw new D.BankError("NO_AUCTION");
					return withLink(`🔨 مزاد #${au.id}\n${au.emoji} ${au.title}\n${au.bidder_id ? `أعلى مزايدة: ${U.fmt(au.bid)} لولو (${A.name(au.bidder_id)})` : `بيبلّش من ${U.fmt(au.start_price)} لولو`}\nأقل مزايدة جاية: ${U.fmt(A.minNext(au))}\n⏳ باقي ${A.left(au.ends - Date.now())} · البائع ${A.name(au.seller_id)}\n✍️ .سوق زايد ${au.id} <مبلغ>`, "/auction/" + au.id, "🌐 صفحة المزاد");
				}
				const ls = A.open(bank);
				return withLink(ls.length ? "🔨 مزادات شغالة\n" + ls.slice(0, 6).map(A.line).join("\n") + (ls.length > 6 ? `\n… و${ls.length - 6} كمان` : "") + "\n\nللمزايدة: .سوق زايد <رقم> <مبلغ>" : "🔨 ما في مزادات هلق.\nلتعرض غرض من حقيبتك (لازم محل موثّق): .سوق مزاد اعرض <رقم الغرض> <سعر البداية> [ساعات: 1 / 6 / 24]", "/auctions", "🌐 المزادات بالموقع");
			}
			case "زايد": case "زايدي": {
				const A = AU(), au = A.bid(bank, ident, user, U.parseAmount(r[1]), U.parseAmount(r[2]));
				return say(`🔨 انت أعلى مزايدة على «${au.title}» بـ${U.fmt(au.bid)} لولو.\nالمبلغ محجوز لحد ما يخلص المزاد (باقي ${A.left(au.ends - Date.now())}) أو حدا يزايد فوقك.`);
			}
			case "رسمي": {
				const off = M.official(bank), ls = M.shopListings(off), inv = M.inventory(user.id);
				const skins = ls.filter((l) => l.item_kind === "skin" && !l.days).map((l) => ({ id: l.id, key: l.item_key, emoji: l.emoji, title: l.title, price: l.price, tag: MK().tag(l), owned: inv.some((i) => i.kind === "skin" && i.key === l.item_key) }));
				const rents = ls.filter((l) => l.days), others = ls.filter((l) => l.item_kind !== "skin");
				const img = IMG.storeSheet({ bankName: bank.name, logo: LOGO.get(bank), items: skins });
				return { actions: [{ type: "image", url: imageUrl(img), text: (others.length ? "🏷️ ألقاب (بتطلع على بطاقة حسابك):\n" + others.map(item).join("\n") + "\n\n" : "") + (rents.length ? "⏳ إيجار ستايل لأسبوع (أرخص):\n" + rents.map(item).join("\n") + "\n\n" : "") + "تشتري: .سوق شراء <الرقم>\n🌐 " + web("/shop/" + off.id) }] };
			}
			case "محل": {
				const sh = M.shopById(n); if (!sh || sh.bank_id !== bank.id || sh.status === "banned") throw new D.BankError("NO_SHOP");
				const ls = M.shopListings(sh);
				return say([shopLine(sh), sh.user_id ? `👤 صاحبه: ${M.name(sh.user_id)}` : "", "", ...(ls.length ? ls.map(item) : ["ما في منتجات هلق."]), "", "تشتري: .سوق شراء <الرقم>"].filter((x) => x !== "").join("\n"));
			}
			case "محلي": {
				const sh = M.shopOf(user.id);
				if (!sh) return withLink("ما عندك محل لسا. افتحه من الموقع (500 لولو):", "/myshop", "🌐 افتح محلّك");
				return withLink(shopLine(sh) + `\n${M.shopListings(sh).length} منتج معروض`, "/myshop", "🌐 لوحة محلّك");
			}
			case "افتح": {
				const sh = M.openShop(bank, ident, user, r.slice(1).join(" "));
				return say(`🏪 فتحت محل «${sh.name}» (#${sh.id}) ⏳\nلازم صاحب البوت يوثّقه قبل ما يبيّن بالسوق. بيوصلك خبر.`);
			}
			case "اعرض": {
				if (r[1] === "غرض") { const l = M.list(bank, ident, user, { kind: "item", invId: U.parseAmount(r[2]), price: U.parseAmount(r[3]) }); return say(`🏷️ عرضت «${l.title}» بـ${U.fmt(l.price)} لولو (#${l.id}).`); }
				const l = M.list(bank, ident, user, { kind: "service", price: n, title: r.slice(2).join(" ") });
				return say(`🛠️ عرضت خدمة «${l.title}» بـ${U.fmt(l.price)} لولو (#${l.id}).\nلما حدا يطلبها، المبلغ بينحجز عند البنك وبيوصلك لما يأكّد الاستلام.`);
			}
			case "شيل": { const l = M.unlist(user, n); return say(`شلت «${l.title}» من السوق.`); }
			case "شراء": case "اشتري": {
				const r2 = M.buy(bank, ident, user, n), l = r2.listing;
				if (r2.shop.official) return say(`🛍️ اشتريت ${l.emoji} «${l.title}» بـ${U.fmt(l.price)} لولو ✅\nانحطّ بحقيبتك. تلبسه: .حقيبتي`);
				if (l.kind === "item") return say(`🛍️ اشتريت ${l.emoji} «${l.title}» بـ${U.fmt(l.price)} لولو ✅ انحطّ بحقيبتك.`);
				return say(`🛎️ طلبت «${l.title}» بـ${U.fmt(l.price)} لولو (طلب #${r2.order.id}).\n🔒 المبلغ محجوز عند البنك، ما بيوصل للبائع إلا لما تأكّد:\n.سوق استلمت ${r2.order.id}\nإذا صار شي غلط: .سوق مشكلة ${r2.order.id}\n(إذا ما عملت شي، بيوصله تلقائياً بعد 3 أيام)`);
			}
			case "استلمت": { const o = M.confirm(user, n); return say(`✅ تمام، وصل المبلغ للبائع. قيّمه: .سوق قيم ${o.id} 5`); }
			case "مشكلة": { M.dispute(user, n); return say("⚠️ فتحت مشكلة. المبلغ بيضل محجوز لحد ما يحكم صاحب البوت."); }
			case "قيم": case "قيّم": { M.rate(user, n, U.parseAmount(r[2])); return say("⭐ شكراً على تقييمك!"); }
			case "طلباتي": {
				const os = M.myOrders(user.id);
				if (!os.length) return say("ما عندك طلبات.");
				const st = { held: "🔒 محجوز", disputed: "⚠️ مشكلة", done: "✅ خلص", refunded: "↩️ رجع" };
				return withLink("📦 طلباتك\n" + os.slice(0, 5).map((o) => `#${o.id} ${o.title} — ${U.fmt(o.amount)} · ${st[o.status] || o.status}`).join("\n"), "/orders");
			}
			// صاحب البوت
			case "توثيق": case "ايقاف": {
				if (!ident.admin) return say("هالأمر لصاحب البوت بس.");
				const sh = M.verify(bank, n, a === "توثيق");
				return say(a === "توثيق" ? `✔️ وثّقت محل «${sh.name}».` : `⛔ وقفت محل «${sh.name}».`);
			}
			case "طلبات": {
				if (!ident.admin) return say("هالأمر لصاحب البوت بس.");
				const ps = M.pendingShops(bank), ds = M.disputes(bank);
				return say(["🗂️ بانتظارك", ...(ps.length ? ps.map((sh) => `🏪 #${sh.id} ${sh.name} — ${M.name(sh.user_id)} → .سوق توثيق ${sh.id}`) : ["ما في محلات بانتظار التوثيق."]), "",
					...(ds.length ? ds.map((o) => `⚠️ طلب #${o.id} ${o.title} ${U.fmt(o.amount)} — ${M.name(o.buyer_id)} ضد ${M.name(o.seller_id)} → .سوق حكم ${o.id} مشتري|بائع`) : ["ما في مشاكل."])].join("\n"));
			}
			case "حكم": {
				if (!ident.admin) return say("هالأمر لصاحب البوت بس.");
				const side = /مشتري/.test(r[2] || "") ? "buyer" : /بائع|بايع/.test(r[2] || "") ? "seller" : null;
				if (!side) return say("اكتب: .سوق حكم <رقم الطلب> مشتري|بائع");
				M.judge(bank, n, side); return say(side === "buyer" ? "↩️ رجعت الفلوس للمشتري." : "💰 انصرفت الفلوس للبائع.");
			}
			default: return say("ما فهمت. اكتب .سوق لتشوف السوق.");
		}
	};
	const web = (path) => require("./approutes").link(PUBLIC(), user && user.id, path, b.isGroup);
	// الوضع المحلي (حزمة الشبكة بلا مفتاح): ما في موقع
	const LOCAL = !!process.env.BANK_LOCAL, netOnly = () => say("🌐 هالميزة متاحة بس للبوتات المربوطة بالشبكة الموحّدة.\nمطوّر البوت بيقدر يطلب الانضمام: .بنك انضمام");
	if (LOCAL) { const s0 = (sub0 || "").replace(/^[.!/]/, ""); if (["موقع", "فاتورة", "اطلب", "تأكيد", "ربط", "ايميل", "إيميل", "بريد", "الايميل", "كلمة", "كلمه", "باسورد", "باسوورد", "شبكة", "الشبكة", "فروع"].includes(s0) || (/^بطاق/.test(s0) && rest[0] === "كاملة")) return netOnly(); }
	const withLink = LOCAL ? (text) => say(text) : (text, path, label) => say(`${text}\n\n${label || "🌐 افتحها بالموقع"}:\n${web(path)}${b.isGroup ? "" : "\n(الرابط بيدخّلك مباشرة، صالح 10 دقايق، لا تبعته لحدا)"}`);
	const needUser = () => say(`ما عندك حساب في ${bank.name} لسا.\nاكتب .${cmd} تسجيل بالخاص لتفتح حساب، أو .${cmd} ربط <الكود> إذا عندك حساب ببوت تاني.`);
	const dmOnly = (what) => say(`${what} بيوصلك بالخاص بس (فيه رابط خاص فيك). ابعتلي .${cmd} ${sub} بالخاص.`);
	try {
		switch (sub) {
			case "": case "حساب": case "حسابي": {
				if (!user) return needUser();
				{ const s = shiny(accountImage(user), ident); return { actions: [{ type: "image", url: imageUrl(s.buf, s.ext), text: "" }] }; }
			}
			case "رصيدي": case "رصيد": {
				if (!user) return needUser();
				return { actions: [{ type: "image", url: imageUrl(balanceImage(user)), text: "" }] };
			}
			case "مساعدة": case "اوامر": case "الاوامر": return say(help(cmd));
			case "شبكة": case "الشبكة": case "فروع": {
				if (!user || !require("./netpanel").isOwner(user)) return say("هالأمر لصاحب الشبكة بس.");
				if (b.isGroup) return say(`ابعتلي .${cmd} شبكة بالخاص.`);
				return withLink("🌐 لوحة شبكة البنوك: الفروع، المفاتيح، التجميد", "/net", "🔑 افتح اللوحة");
			}
			case "هوية": case "هويه": return IDC.hawiya(bank, b, ident, rest, target, { say, img: (buf) => imageUrl(buf), user, cmd });
			case "اقليم": case "إقليم": return IDC.iqlim(bank, b, ident, rest, { say });
			case "تسجيل": {
				if (user) return say(`عندك حساب من قبل. اكتب .${cmd} لتشوفه.`);
				if (b.isGroup) return say(`التسجيل بالخاص بس 🔒 ابعتلي .${cmd} تسجيل بالخاص.`);
				if (rest[0] === "موقع" || rest[0] === "بالموقع") { const t = C.startRegistration(ident); return say(`افتح حسابك من هون (الرابط إلك بس، صالح 30 دقيقة):\n${PUBLIC()}/r/${t}`); }
				// 13/12: البنك بينفتح بالهوية. ما عنده هوية → نطلعله وحدة أول (سؤال سؤال) وبعدها الرقم السري
				{ const cz = IDN.citizenOf(ident); return cz ? REG.startBank(bank, ident, cz) : REG.startId(bank, ident, { thenBank: true, gender: b.ctx && b.ctx.gender }); }
			}
			case "كلمة": case "كلمه": case "باسورد": case "باسوورد": {
				if (!user) return needUser();
				if (b.isGroup) return say(`ابعتلي .${cmd} كلمة سر بالخاص.`);
				if (!user.email) return say(`لازم يكون عندك إيميل أول، لأنه الدخول عالموقع بالإيميل وكلمة السر.\nضيفه: .${cmd} ايميل — وبعدين .${cmd} كلمة سر`);
				return REG.startPass(bank, ident);
			}
			case "ايميل": case "إيميل": case "بريد": case "الايميل": {
				if (!user) return needUser();
				if (b.isGroup) return say(`ابعتلي .${cmd} ايميل بالخاص.`);
				if (user.email && rest[0] !== "تغيير") return say(`إيميل حسابك: ${user.email.replace(/^(.{2}).*(@.*)$/, "$1•••$2")}\nلتغييره: .${cmd} ايميل تغيير`);
				return REG.startEmail(bank, ident);
			}
			case "ربط": {
				if (rest[0]) { const u = C.useLinkCode(ident, rest[0]); return say(`تم ✅ هالحساب صار مربوط بحسابك (${u.first_name}).` + (ident.platform === "wasel" ? `\nهلق بتقدر تفعّل أكواد الدفع على واصل من صفحة حسابك.` : "")); }
				if (!user) return needUser();
				if (b.isGroup) return dmOnly("كود الربط");
				return say(`كود الربط: ${C.linkCode(ident)}\nاكتبه عند البوت التاني أو المنصة التانية: .${cmd} ربط <الكود>\nصالح 5 دقايق. لا تعطيه لحدا: اللي بيكتبه بيصير قادر يصرف من حسابك.`);
			}
			case "تحويل": {
				if (!user) return needUser();
				const amount = U.parseAmount(rest[rest.length - 1]);
				let to = null, toName = "";
				const m = target;
				if (m) {
					const ti = q("SELECT * FROM identities WHERE bank_id=? AND platform=? AND uid=?").get(bank.id, ident.platform, String(m.id));
					if (!ti || !ti.user_id) return say(`${m.name || "هالشخص"} ما عنده حساب في ${bank.name} لسا. خليه يكتب .${cmd} تسجيل بالخاص.`);
					to = C.mainAccount(ti.user_id); toName = C.fullName(C.userById(ti.user_id));
				}
				else { const num = rest.slice(0, -1).join("").replace(/\D/g, ""); if (num.length === 10 && U.luhnOk(num)) { to = C.accountByNumber(num); if (to) toName = C.fullName(C.userById(to.user_id)); } }
				if (!Number.isSafeInteger(amount) || amount < 1) return say(`الطريقة: .${cmd} تحويل @شخص 500\nأو ردّ على رسالته واكتب: .${cmd} تحويل 500\nأو برقم الحساب: .${cmd} تحويل 4820193706 500`);
				if (!m && !to) return say(`لمين؟ منشن الشخص، أو ردّ على رسالته، أو اكتب رقم حسابه.`);
				const from = C.mainAccount(user.id);
				const qu = C.quote(from, to, amount);
				if (from.balance - from.hold < qu.total) return say(ERR.INSUFFICIENT_FUNDS);
				C.spendCheck(ident, qu.total);
				const toBank = C.bankById(to.bank_id);
				const lines = [`تحويل ${U.fmt(amount)} لـ ${toName}`, `${toBank.name} · فرع ${toBank.code} · حساب •••• ${to.number.slice(-4)}`, `العمولة ${U.fmt(qu.fee + qu.net)}${qu.inter ? " (بين فرعين)" : ""} · المجموع ${U.fmt(qu.total)}`];
				if (amount >= C.CFG.bigTransfer && !process.env.BANK_LOCAL) {
					const t = C.newToken("bigtx", { identity: ident.id, to: to.number, amount }, 10 * 60e3);
					return say(lines.join("\n") + `\nالمبلغ كبير: أكّده بالرقم السري من هون (10 دقايق):\n${PUBLIC()}/k/${t}`);
				}
				const t = C.newToken("tconfirm", { identity: ident.id, to: to.number, amount }, 60e3);
				return { actions: [{ type: "text", text: lines.join("\n") + "\nردّ على هالرسالة بـ «تأكيد» خلال دقيقة.", await: t }] };
			}
			case "كشف": {
				if (!user) return needUser();
				const rows = rowsFor(user.id, Math.min(20, Math.max(1, U.parseAmount(rest[0]) || 10)));
				if (!rows.length) return say("ما في عمليات لسا.");
				return withLink("📄 آخر العمليات\n" + rows.slice(0, 5).map((r) => `${r.amount > 0 ? "+" : ""}${U.fmt(r.amount)} · ${r.label} · ${r.when}`).join("\n") + `\nالرصيد ${U.fmt(C.mainAccount(user.id).balance)}`, "/statement", "🌐 الكشف الكامل");
			}
			case "بطاقة": case "بطاقتي": {
				if (!user) return needUser();
				let card = C.cardsOf(user.id).find((c) => c.status === "active");
				const isNew = !card;
				if (!card) card = C.issueCard(user);
				const acc = q("SELECT * FROM accounts WHERE id=?").get(card.account_id), cb = C.bankById(acc.bank_id);
				const img = IMG.paymentCard({ skin: eq(user.id, "skin"), logo: LOGO.get(cb), bankName: cb.name, branch: cb.code, tier: C.tier(acc.balance)[3], number: U.decrypt(card.number_enc), masked: true, holder: card.holder, exp: card.exp });
				if (rest[0] === "كاملة" || rest[0] === "كامله" || rest[0] === "تفاصيل") {
					if (b.isGroup) return dmOnly("تفاصيل البطاقة");
					const t = C.newToken("cardview", { card: card.id, user: user.id }, 10 * 60e3);
					return say(`الرقم الكامل${card.cvv_enc ? " والـCVV (مرة وحدة)" : ""} — رابط لمرة وحدة، 10 دقايق:\n${PUBLIC()}/c/${t}`);
				}
				{ const s = shiny(img, ident); return { actions: [{ type: "image", url: imageUrl(s.buf, s.ext), text: "" }] }; }
			}
			case "فاتورة": case "اطلب": {
				if (!user) return needUser();
				const amount = U.parseAmount(rest[0]);
				if (!Number.isSafeInteger(amount) || amount < 1) return say(`الطريقة: .${cmd} فاتورة 500 وصف`);
				const it = C.createIntent(C.mainAccount(user.id), amount, rest.slice(1).join(" "), bank.id);
				return say(`🧾 طلب دفع ${U.fmt(amount)} لـ ${C.fullName(user)}${it.description ? ` — ${it.description}` : ""}\nاللي بدو يدفع يفتح الرابط (15 دقيقة):\n${PUBLIC()}/p/${it.public_id}`);
			}
			case "تأكيد": {
				if (!user) return needUser();
				const it = q("SELECT * FROM intents WHERE payer_user=? AND status='awaiting_code' AND via='chat' ORDER BY id DESC LIMIT 1").get(user.id);
				const r = C.confirmIntent(it, rest[0], { byUserId: user.id });
				const payeeUser = C.userById(r.payee.user_id);
				if (payeeUser) C.notifyUser(payeeUser.id, `💰 وصلك ${U.fmt(it.amount)} لولو من ${C.fullName(user)} (طلب ${it.public_id}).`);
				return say(`تم الدفع ✅ ${U.fmt(it.amount)} لـ ${C.fullName(payeeUser)}\nرقم العملية ${r.tx.ref} · رصيدك ${U.fmt(C.mainAccount(user.id).balance)}`);
			}
			case "عمل": case "شغل": case "وظائف": case "وظيفة": case "وردية": case "استقالة": {
				if (!user) return needUser();
				const lvl = C.userLevel(user);
				const cur = JOB.active(user.id);
				if (sub === "استقالة" || rest[0] === "الغاء" || rest[0] === "إلغاء") {
					if (!cur) return say("ما عندك وردية شغالة.");
					JOB.cancel(user.id);
					return say(`تركت ورديتك ${JOB.JOBS[cur.job].place} قبل ما تخلص، فما في أجر 🙁\nبتقدر تبلّش شغلة جديدة هلق.`);
				}
				const k = JOB.jobKey(rest[0]);
				if (k) return startJob(k, rest[1]);
				const lines = [`💼 الوظائف — مستواك ${lvl}`];
				if (cur) lines.push(`\n${JOB.JOBS[cur.job].e} إنت هلق بالشغل ${JOB.JOBS[cur.job].place} · باقي ${JOB.left(cur.ends - Date.now())}`);
				lines.push("");
				for (const [key, J] of Object.entries(JOB.JOBS)) {
					const st = JOB.stats(user.id, key), rk = JOB.rankOf(st.shifts);
					lines.push(lvl >= J.lvl ? `${J.e} ${J.title} — ${J.rate[0]}–${J.rate[1]} لولو بالساعة · رتبتك ${rk[1]} (${st.shifts} وردية)` : `🔒 ${J.title} — بتنفتح بمستوى ${J.lvl}`);
				}
				lines.push(`\n🌐 ${web("/jobs")}`);
				lines.push(`\nلتشتغل: .${cmd} كهف (4 ساعات)\nأو حدّد: .${cmd} كهف قصيرة (ساعتين) · عادية (4) · كاملة (8 + زيادة 10%)\nلتترك الشغل: .${cmd} استقالة (بلا أجر)`);
				return say(lines.join("\n"));
			}
			case "كهف": case "منجم": case "صيد": case "صياد": case "مزرعة": case "مزارع": case "محاسبة": case "محاسب": case "صراف": {
				if (!user) return needUser();
				return startJob(JOB.jobKey(sub), rest[0]);
			}
			case "سوق": case "السوق": case "متجر_رسمي": {
				if (!user && !(ident.admin && ["توثيق", "ايقاف", "طلبات", "حكم"].includes(rest[0]))) return needUser();
				return market(rest);
			}
			case "حقيبتي": case "حقيبة": {
				if (!user) return needUser();
				const M = MK();
				if (rest[0] === "لبس" || rest[0] === "البس") { const it = M.equip(user, U.parseAmount(rest[1])); return say(`${it.emoji} لبست «${it.name}» ✨ شوف: .${it.kind === "skin" ? "بطاقتي" : "بنك"}`); }
				if (rest[0] === "شيل" || rest[0] === "اشلح") { M.unequip(user, /لقب/.test(rest[1] || "") ? "title" : "skin"); return say("تمام، رجعت للشكل الأساسي."); }
				const inv = M.inventory(user.id);
				if (!inv.length) return withLink("🎒 حقيبتك فاضية.", "/market", "🛍️ تسوّق");
				return withLink("🎒 حقيبتك\n" + inv.slice(0, 6).map((i) => `#${i.id} ${i.emoji} ${i.name}${i.equipped ? " ✅" : ""}`).join("\n") + (inv.length > 6 ? `\n… و${inv.length - 6} كمان` : "") + "\nتلبس بسرعة: .حقيبتي لبس <رقم>", "/bag");
			}
			case "قرض": case "سلفة": case "سلفه": case "دين": {
				if (!user) return needUser();
				const L = LN(), lvl = C.userLevel(user), lim = L.limitFor(lvl), cur = L.active(user.id);
				const dueTxt = (l) => (l.due > Date.now() ? `⏳ المهلة: ${JOB.left(l.due - Date.now())}` : "⚠️ متأخر! البنك بيسحب من رصيدك لحاله، وفي غرامة 1% باليوم");
				if (/^(سداد|سدد|ادفع|رجع)$/.test(rest[0] || "")) {
					try {
						const r = L.repay(user, rest[1] ? U.parseAmount(rest[1]) : 0);
						return say(r.done ? `✅ سدّيت ${U.fmt(r.paid)} لولو وخلص قرضك 🎉` : `💵 سدّيت ${U.fmt(r.paid)} لولو، ضل عليك ${U.fmt(r.left)}`);
					} catch (e) { if (e.code === "INSUFFICIENT_FUNDS") return say(`💸 رصيدك فاضي. عليك ${U.fmt(L.owed(cur))} لولو.`); throw e; }
				}
				const amt = U.parseAmount(rest[0]);
				if (!(amt > 0)) {
					if (cur) return say(`🏦 قرضك\n💸 عليك ${U.fmt(L.owed(cur))} لولو (من أصل ${U.fmt(cur.principal)} + رسوم ${U.fmt(cur.fee + cur.late)})\n${dueTxt(cur)}\n✍️ .قرض سداد [مبلغ]`);
					const h = L.history(user.id);
					return say([`🏦 قروض ${bank.name}`, "━━━━━━━━━━━━",
						lim ? `💵 مسموحلك لحد ${U.fmt(lim)} لولو (بيزيد مع مستواك)` : `🔒 القرض بينفتح من مستوى ${L.CFG.minLevel}. مستواك هلق ${lvl}.`,
						`📈 رسوم ثابتة 10% — بترجعه خلال ${L.CFG.days} أيام`, "⚠️ إذا تأخرت: البنك بيسحب من رصيدك لحاله + غرامة 1% باليوم (لحد 10%)",
						h.n ? `📜 قروضك السابقة: ${h.n} (بوقتها ${h.ontime})` : "", "━━━━━━━━━━━━", `✍️ .قرض <مبلغ> (أقل شي ${L.CFG.min})`].filter(Boolean).join("\n"));
				}
				try {
					const l = L.take(bank, ident, user, amt, b.thread);
					return say(`🏦 انضافلك قرض ${U.fmt(l.principal)} لولو ✅\n📌 بترجع ${U.fmt(L.owed(l))} خلال ${L.CFG.days} أيام\n✍️ .قرض سداد`);
				} catch (e) {
					if (e.code === "LOAN_LEVEL") return say(`🔒 القرض بينفتح من مستوى ${e.need}. مستواك هلق ${lvl}.`);
					if (e.code === "LOAN_MIN") return say(`🏦 أقل قرض ${U.fmt(e.min)} لولو.`);
					if (e.code === "LOAN_LIMIT") return say(`🏦 مسموحلك لحد ${U.fmt(e.limit)} لولو بس (مستواك بيرفعه).`);
					throw e;
				}
			}
			case "يومي": {
				if (!user) return needUser();
				const r = C.daily(bank, ident);
				return say(`🎁 مكافأة اليوم: ${U.fmt(r.amount)} لولو. رصيدك ${U.fmt(C.mainAccount(user.id).balance)}`);
			}
			case "روليت": {
				if (!user) return needUser();
				const bet = U.parseAmount(rest[0]);
				const r = C.roulette(bank, ident, bet, rest[1]);
				const color = r.r === 0 ? "أخضر" : r.red ? "أحمر" : "أسود";
				return say(`🎡 الكرة وقفت على ${r.r} (${color})\n${r.win ? `ربحت ${U.fmt(r.payout)} 🎉` : `خسرت ${U.fmt(bet)}`}\nرصيدك ${U.fmt(r.balance)}`);
			}
			case "موقع": return say(`صفحة حسابك: ${PUBLIC()}/me`);
			// ── للمطور/المسؤول ──
			case "اقتصاد": {
				if (!ident.admin) return say(help(cmd));
				const S = require("./stats").snapshot(bank, C), f = U.fmt;
				return withLink(`📊 صحة الاقتصاد\n${S.verdict}\n━━━━━━━━━━━━\n💰 عند الناس: ${f(S.supply)} (${S.accounts} حساب، ${S.active7} نشيط)\n🖨️ انطبع 7 أيام: ${f(S.play7)}\n🔥 انحرق 7 أيام: ${f(S.burned7)}\n📈 الصافي: ${S.net7 >= 0 ? "+" : "−"}${f(Math.abs(S.net7))}\n🎁 جوايز اليوم: ${f(S.budgetUsed)} / ${f(S.budget)}`, "/economy", "📊 التفاصيل");
			}
			case "مختبر": {
				if (!ident.admin) return say(help(cmd));
				const m = target;
				if (!m) return say(`.${cmd} مختبر @شخص — أو ردّ على رسالته بـ .${cmd} مختبر\nللحذف: .${cmd} مختبر حذف @شخص`);
				const ti = C.identity(bank, ident.platform, m.id, m.name);
				const off = rest[0] === "حذف";
				q("UPDATE identities SET tester=? WHERE id=?").run(off ? 0 : 1, ti.id);
				D.audit("ident:" + ident.id, "tester", { who: ti.id, on: !off });
				const nm = m.name || ti.name || "هالشخص";
				return say(off ? `شلت ${nm} من المختبرين.` : `${nm} صار مختبر، بيقدر يجرّب البنك.`);
			}
			case "اصدار": {
				// 13/12: طباعة الفلوس لصاحب الشبكة بس (صاحب فرع خارجي ما بيطبع، وإلا بيخرب اقتصاد كل الشبكة)
				if (!ownerOK(ident)) return say(help(cmd));
				const m = target;
				const amount = U.parseAmount(rest[rest.length - 1]);
				const ti = m ? q("SELECT * FROM identities WHERE bank_id=? AND platform=? AND uid=?").get(bank.id, ident.platform, String(m.id)) : ident;
				if (!ti || !ti.user_id || !Number.isSafeInteger(amount) || amount < 1 || amount > 1e7) return say(`.${cmd} اصدار @شخص 1000 (للتجربة، من البنك المركزي)`);
				C.mint(C.mainAccount(ti.user_id), amount, "ident:" + ident.id, bank.id);
				return say(`أصدرت ${U.fmt(amount)} لولو لـ ${C.fullName(C.userById(ti.user_id))}.`);
			}
			case "فحص": {
				if (!ownerOK(ident)) return say(help(cmd));
				const r = D.reconcile();
				const users = q("SELECT COUNT(*) n FROM users").get().n, money = q("SELECT COALESCE(SUM(balance),0) s FROM accounts WHERE type='personal'").get().s;
				return say(`${r.ok ? "✅ الدفتر متوازن" : "⚠️ في فرق بالدفتر!"}\nمستخدمين ${users} · فلوس عند الناس ${U.fmt(money)} · المركزي ${U.fmt(-D.sysAccount("central").balance)} مُصدَر`);
			}
			default: return say(help(cmd));
		}
	} catch (e) {
		if (!e.code) console.error("[bot]", e);
		return say(errText(e));
	}
}

// ردّ على رسالة بتستنى (تأكيد التحويل)
function reply(bank, b) {
	const ident = C.identity(bank, b.platform, b.uid, b.name, b.thread);
	const say = (t) => ({ actions: [{ type: "text", text: t }] });
	if (q("SELECT 1 FROM tokens WHERE hash=? AND kind='regwiz'").get(U.sha256(b.token || ""))) {
		try {
			return REG.step(bank, ident, b.token, U.toLatinDigits(String(b.text || "")), {
				onId: (cz, thenBank) => ({ actions: [{ type: "text", text: `🪪 مبروك! طلعت هويتك من ${IDN.region(bank).name}\nرقمها: ${cz.number} · صالحة لحد ${new Date(cz.expires).toISOString().slice(0, 10).split("-").reverse().join("/")}` + (IDN.badgesOf(cz).length ? `\n🎖️ ${IDN.badgesOf(cz).join(" · ")}` : "") + (thenBank ? "" : `\n\nبحطلك صورة بروفايلك عليها وببعتلك ياها هلق. بدك صورة تانية؟ ردّ على صورة واكتب .هوية صورة (أول مرة ببلاش)\nأوامر الهوية: .هوية مساعدة`) }], then: thenBank ? null : "هوية" }),
				onRename: (cz) => ({ actions: [{ type: "text", text: `✅ تعدّل الاسم: ${cz.first_name} ${cz.last_name} (${cz.latin_name})` }, { type: "image", url: imageUrl(IDC.frontImg(bank, cz, false)), text: "" }] }),
				onBank: ({ user, account }) => { const s = shiny(accountImage(user), ident); return { actions: [
					{ type: "text", text: `🎉 مبروك ${user.first_name}! حسابك بـ${bank.name} انفتح.\nرقم حسابك: ${U.fmtAccount ? U.fmtAccount(account.number) : account.number}\n\nجرّب:\n.${bank.cmd} — بطاقتك\n.${bank.cmd} يومي — مكافأة اليوم\n.${bank.cmd} مساعدة — كل الأوامر` + (user.email || process.env.BANK_LOCAL ? "" : `\n\n(ما حطيت إيميل. بتقدر تضيفه بأي وقت: .${bank.cmd} ايميل)`) },
					{ type: "image", url: imageUrl(s.buf, s.ext), text: "" }] }; },
			});
		} catch (e) { if (!e.code) console.error("[regwiz]", e); return { ...say(errText(e)), end: true }; }
	}
	const r = q("SELECT * FROM tokens WHERE hash=? AND kind='tconfirm'").get(U.sha256(b.token || ""));
	if (!r) return { actions: [] };
	const d = JSON.parse(r.data);
	if (d.identity !== ident.id) return { actions: [] }; // رد من حدا تاني: تجاهل
	if (!/^(تأكيد|تاكيد|اكيد|نعم|ايوا|اي|موافق|ok|yes)$/i.test(String(b.text || "").trim())) { q("UPDATE tokens SET used=1 WHERE hash=?").run(r.hash); return say("انلغى التحويل."); }
	if (r.used) return say("هالتحويل انتهى (اتنفذ أو انلغى).");
	if (r.expires < Date.now()) return say("خلصت الدقيقة، اعمل التحويل من جديد.");
	q("UPDATE tokens SET used=1 WHERE hash=?").run(r.hash);
	try {
		const to = C.accountByNumber(d.to);
		const out = C.transfer({ ident, toAcc: to, amount: d.amount, idem: "tc:" + r.hash, byBank: bank });
		const me = C.userById(ident.user_id), toUser = C.userById(to.user_id);
		C.notifyUser(toUser.id, `💰 وصلك ${U.fmt(d.amount)} لولو من ${C.fullName(me)}. رصيدك ${U.fmt(C.mainAccount(toUser.id).balance)}`);
		return say(`تم ✅ رقم العملية ${out.tx.ref}\nرصيدك ${U.fmt(out.from.balance)}`);
	} catch (e) { if (!e.code) console.error("[reply]", e); return say(errText(e)); }
}

function outbox(bank, platform) {
	const items = q("SELECT id, uid, thread, text, listen FROM outbox WHERE bank_id=? AND platform=? AND sent=0 ORDER BY id LIMIT 20").all(bank.id, String(platform || ""));
	return { items };
}
function ack(bank, ids) {
	for (const id of (ids || []).slice(0, 50)) q("UPDATE outbox SET sent=1 WHERE id=? AND bank_id=?").run(Number(id), bank.id);
	return { ok: true };
}

module.exports = { handle, reply, outbox, ack, images, imageUrl, accountImage, rowsFor, errText, ERR };
