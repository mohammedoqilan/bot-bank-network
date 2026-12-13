"use strict";
// السوق: المتجر الرسمي (محل موثّق ✔ لصاحب البوت) + محلات الناس (توثيق من صاحب البوت) + الحقيبة + الشراء المحمي.
// الفلوس: بيع غرض = فوري (المشتري → البائع ناقص عمولة). خدمة = محجوزة بـ"escrow" لحد ما المشتري يأكّد الاستلام.
// العمولات ورسوم العرض وفتح المحل بتروح لإيراد الفرع (بتسحب فلوس من السوق، ضد التضخم).
const D = require("./db");
const U = require("./util");
const { q, BankError } = D;

D.db.exec(`
CREATE TABLE IF NOT EXISTS shops (
  id INTEGER PRIMARY KEY, bank_id INTEGER NOT NULL, user_id INTEGER, name TEXT NOT NULL, official INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending', rating_sum INTEGER DEFAULT 0, rating_n INTEGER DEFAULT 0, sales INTEGER DEFAULT 0, created INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS shops_user ON shops(user_id) WHERE user_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY, shop_id INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, emoji TEXT DEFAULT '📦',
  price INTEGER NOT NULL, item_kind TEXT, item_key TEXT, inv_id INTEGER, stock INTEGER, sold INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS inventory (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, kind TEXT NOT NULL, key TEXT, name TEXT NOT NULL, emoji TEXT DEFAULT '📦',
  equipped INTEGER DEFAULT 0, listed INTEGER DEFAULT 0, acquired INTEGER NOT NULL, source TEXT);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY, listing_id INTEGER NOT NULL, shop_id INTEGER NOT NULL, buyer_id INTEGER NOT NULL, seller_id INTEGER,
  amount INTEGER NOT NULL, fee INTEGER NOT NULL, status TEXT NOT NULL, rated INTEGER DEFAULT 0, created INTEGER NOT NULL, deadline INTEGER);
`);

for (const sql of ["ALTER TABLE listings ADD COLUMN avail_from INTEGER", "ALTER TABLE listings ADD COLUMN avail_until INTEGER", "ALTER TABLE listings ADD COLUMN days INTEGER", "ALTER TABLE inventory ADD COLUMN expires INTEGER"]) { try { D.db.exec(sql); } catch (e) {} }

const CFG = { feeBp: 500, listFee: 10, shopFee: 500, releaseAfter: 72 * 3600e3, maxListings: 15, minPrice: 5, maxPrice: 1e7 };

// أغراض المتجر الرسمي (بتنزرع لكل فرع أول مرة)
const OFFICIAL = [
	{ item_kind: "skin", item_key: "fire", emoji: "🔥", title: "ستايل بطاقة: نار", price: 3000 },
	{ item_kind: "skin", item_key: "galaxy", emoji: "🌌", title: "ستايل بطاقة: مجرّة", price: 5000 },
	{ item_kind: "skin", item_key: "royal", emoji: "👑", title: "ستايل بطاقة: ملكي", price: 8000 },
	{ item_kind: "skin", item_key: "ocean", emoji: "🌊", title: "ستايل بطاقة: بحر", price: 2500 },
	{ item_kind: "skin", item_key: "sakura", emoji: "🌸", title: "ستايل بطاقة: ساكورا", price: 2500 },
	{ item_kind: "title", item_key: "🌟 نجم السوق", emoji: "🌟", title: "لقب: نجم السوق", price: 1500 },
	{ item_kind: "title", item_key: "💎 الماسي", emoji: "💎", title: "لقب: الماسي", price: 4000 },
	{ item_kind: "title", item_key: "👑 الأسطورة", emoji: "👑", title: "لقب: الأسطورة", price: 12000 },
];

// ستايلات بالإيجار (7 أيام بـ30% من السعر) + ستايلات مواسم بفترة محدودة (بتضل ملكك بعد ما تشتريها)
const d0 = (s) => Date.parse(s + "T00:00:00+03:00");
const RENT_DAYS = 7;
const RENTALS = [["fire", "🔥", "نار", 900], ["galaxy", "🌌", "مجرّة", 1500], ["royal", "👑", "ملكي", 2400], ["ocean", "🌊", "بحر", 750], ["sakura", "🌸", "ساكورا", 750]]
	.map(([key, emoji, ar, price]) => ({ item_kind: "skin", item_key: key, emoji, title: `إيجار ستايل: ${ar} (${RENT_DAYS} أيام)`, price, days: RENT_DAYS }));
const SEASONAL = [ // التواريخ تقريبية للمناسبات الهجرية، عدّلها هون
	{ item_kind: "skin", item_key: "snow", emoji: "❄️", title: "ستايل بطاقة: ثلج (موسم الشتاء)", price: 4000, from: d0("2026-12-01"), until: d0("2027-03-01") },
	{ item_kind: "skin", item_key: "newyear", emoji: "🎆", title: "ستايل بطاقة: رأس السنة (نسخة محدودة)", price: 6000, from: d0("2026-12-24"), until: d0("2027-01-07"), stock: 150 },
	{ item_kind: "skin", item_key: "ramadan", emoji: "🌙", title: "ستايل بطاقة: رمضان", price: 5000, from: d0("2027-02-07"), until: d0("2027-03-11") },
	{ item_kind: "skin", item_key: "eid", emoji: "🎉", title: "ستايل بطاقة: العيد (نسخة محدودة)", price: 6000, from: d0("2027-03-09"), until: d0("2027-03-26"), stock: 150 },
];
const AVAIL_SQL = "(l.avail_from IS NULL OR l.avail_from<=?) AND (l.avail_until IS NULL OR l.avail_until>?)";
const inWindow = (l, t = D.now()) => (!l.avail_from || l.avail_from <= t) && (!l.avail_until || l.avail_until > t);
const soldOut = (l) => l.stock != null && l.kind === "official" && l.sold >= l.stock;
const dAr = (t) => new Date(t).toLocaleDateString("ar", { day: "numeric", month: "long", timeZone: "Asia/Baghdad" });
/** سطر قصير بيوصف شروط الغرض: إيجار / موسم / نسخ محدودة */
function tag(l) {
	const t = [];
	if (l.days) t.push(`⏳ إيجار ${l.days} أيام`);
	if (l.avail_until) t.push(`🗓️ لحد ${dAr(l.avail_until - 1)}`);
	if (l.kind === "official" && l.stock != null) t.push(l.sold >= l.stock ? "❌ خلصت" : `🔥 باقي ${l.stock - l.sold} من ${l.stock}`);
	return t.join(" · ");
}

function make(C) {
	const sys = (n) => D.sysAccount(n);
	const fee = (n) => Math.max(1, Math.floor(n * CFG.feeBp / 10000));
	const name = (uid) => { const u = C.userById(uid); return u ? C.fullName(u) : "؟"; };
	const err = (code, extra = {}) => Object.assign(new BankError(code), extra);

	function official(bank) {
		let s = q("SELECT * FROM shops WHERE bank_id=? AND official=1").get(bank.id);
		if (!s) {
			q("INSERT INTO shops (bank_id, user_id, name, official, status, created) VALUES (?, NULL, ?, 1, 'active', ?)").run(bank.id, `متجر ${bank.name}`, D.now());
			s = q("SELECT * FROM shops WHERE bank_id=? AND official=1").get(bank.id);
		}
		// أي غرض رسمي ناقص بيتضاف (دائم، إيجار، موسمي) — بتصير مرة بالتشغيل
		for (const o of [...OFFICIAL, ...RENTALS, ...SEASONAL]) {
			if (!q("SELECT id FROM listings WHERE shop_id=? AND kind='official' AND item_kind=? AND item_key=? AND COALESCE(days,0)=?").get(s.id, o.item_kind, o.item_key, o.days || 0))
				q("INSERT INTO listings (shop_id, kind, title, emoji, price, item_kind, item_key, created, days, avail_from, avail_until, stock) VALUES (?, 'official', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(s.id, o.title, o.emoji, o.price, o.item_kind, o.item_key, D.now(), o.days || null, o.from || null, o.until || null, o.stock || null);
		}
		return s;
	}
	const shopOf = (userId) => q("SELECT * FROM shops WHERE user_id=?").get(userId);
	const shopById = (id) => q("SELECT * FROM shops WHERE id=?").get(id);
	const listing = (id) => q("SELECT * FROM listings WHERE id=?").get(id);
	const stars = (s) => s.rating_n ? "⭐ " + (s.rating_sum / s.rating_n).toFixed(1) : "جديد";
	const badge = (s) => s.official ? "✔️ رسمي" : s.status === "active" ? "✔️ موثّق" : s.status === "pending" ? "⏳ بانتظار التوثيق" : "⛔ موقوف";

	function home(bank) {
		const off = official(bank);
		const shops = q("SELECT * FROM shops WHERE bank_id=? AND official=0 AND status='active' ORDER BY sales DESC, rating_sum DESC LIMIT 8").all(bank.id);
		const fresh = q("SELECT l.*, s.name shop FROM listings l JOIN shops s ON s.id=l.shop_id WHERE s.bank_id=? AND s.official=0 AND s.status='active' AND l.status='active' ORDER BY l.id DESC LIMIT 6").all(bank.id);
		return { off, shops, fresh };
	}
	function shopListings(shop) { const t = D.now(); return q("SELECT l.* FROM listings l WHERE l.shop_id=? AND l.status='active' AND " + AVAIL_SQL + " ORDER BY l.days IS NOT NULL, l.price").all(shop.id, t, t); }

	function openShop(bank, ident, user, shopName) {
		shopName = String(shopName || "").replace(/\s+/g, " ").trim().slice(0, 30);
		if (shopName.length < 2) throw err("SHOP_NAME");
		if (shopOf(user.id)) throw err("HAS_SHOP");
		return D.tx(() => {
			C.spendCheck(ident, CFG.shopFee);
			D.post({ type: "shop_fee", bankId: bank.id, lines: [{ account: C.mainAccount(user.id).id, amount: -CFG.shopFee }, { account: D.revenueAccount(bank.id).id, amount: CFG.shopFee }], meta: { name: shopName } });
			C.spendAdd(ident, CFG.shopFee);
			q("INSERT INTO shops (bank_id, user_id, name, status, created) VALUES (?, ?, ?, 'pending', ?)").run(bank.id, user.id, shopName, D.now());
			return shopOf(user.id);
		});
	}
	function verify(bank, shopId, on) {
		const s = shopById(shopId);
		if (!s || s.official || s.bank_id !== bank.id) throw err("NO_SHOP");
		q("UPDATE shops SET status=? WHERE id=?").run(on ? "active" : "banned", s.id);
		if (!on) q("UPDATE listings SET status='removed' WHERE shop_id=? AND status='active'").run(s.id);
		C.notifyUser(s.user_id, on ? `✔️ محلّك «${s.name}» صار موثّق ومفتوح بالسوق! اعرض أشياءك: .سوق اعرض` : `⛔ محلّك «${s.name}» انوقف من صاحب البوت.`);
		return shopById(s.id);
	}

	function list(bank, ident, user, { kind, title, price, invId }) {
		const s = shopOf(user.id);
		if (!s) throw err("NO_SHOP_YOURS");
		if (s.status !== "active") throw err("SHOP_PENDING");
		if (!Number.isSafeInteger(price) || price < CFG.minPrice || price > CFG.maxPrice) throw err("BAD_PRICE");
		if (q("SELECT COUNT(*) n FROM listings WHERE shop_id=? AND status='active'").get(s.id).n >= CFG.maxListings) throw err("TOO_MANY");
		return D.tx(() => {
			let inv = null;
			if (kind === "item") {
				inv = q("SELECT * FROM inventory WHERE id=? AND user_id=?").get(invId, user.id);
				if (!inv) throw err("NO_ITEM");
				if (inv.listed) throw err("ITEM_LISTED");
				if (inv.expires) throw err("RENTED");
				q("UPDATE inventory SET listed=1, equipped=0 WHERE id=?").run(inv.id);
				title = inv.name;
			} else {
				title = String(title || "").replace(/\s+/g, " ").trim().slice(0, 80);
				if (title.length < 3) throw err("BAD_TITLE");
			}
			C.spendCheck(ident, CFG.listFee);
			D.post({ type: "list_fee", bankId: bank.id, lines: [{ account: C.mainAccount(user.id).id, amount: -CFG.listFee }, { account: D.revenueAccount(bank.id).id, amount: CFG.listFee }] });
			C.spendAdd(ident, CFG.listFee);
			const lid = Number(q("INSERT INTO listings (shop_id, kind, title, emoji, price, item_kind, item_key, inv_id, stock, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
				.run(s.id, kind, title, inv ? inv.emoji : "🛠️", price, inv ? inv.kind : null, inv ? inv.key : null, inv ? inv.id : null, kind === "item" ? 1 : null, D.now()).lastInsertRowid);
			return listing(lid);
		});
	}
	function unlist(user, id) {
		const l = listing(id), s = l && shopById(l.shop_id);
		if (!l || !s || s.user_id !== user.id || l.status !== "active") throw err("NO_LISTING");
		q("UPDATE listings SET status='removed' WHERE id=?").run(l.id);
		if (l.inv_id) q("UPDATE inventory SET listed=0 WHERE id=?").run(l.inv_id);
		return l;
	}

	function give(userId, l, source) {
		q("INSERT INTO inventory (user_id, kind, key, name, emoji, acquired, source, expires) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(userId, l.item_kind, l.item_key, l.title, l.emoji, D.now(), source, l.days ? D.now() + l.days * 864e5 : null);
	}
	function buy(bank, ident, user, id) {
		const l = listing(id), s = l && shopById(l.shop_id);
		if (!l || !s || l.status !== "active" || (!s.official && s.status !== "active")) throw err("NO_LISTING");
		if (s.user_id === user.id) throw err("OWN_LISTING");
		const buyerAcc = C.mainAccount(user.id);
		return D.tx(() => {
			C.spendCheck(ident, l.price);
			let oid;
			if (s.official) {
				if (!inWindow(l)) throw err("NOT_AVAILABLE");
				if (soldOut(l)) throw err("SOLD_OUT");
				const have = l.item_kind === "skin" && q(l.days ? "SELECT id FROM inventory WHERE user_id=? AND kind='skin' AND key=? AND (expires IS NULL OR expires>?)" : "SELECT id FROM inventory WHERE user_id=? AND kind='skin' AND key=? AND expires IS NULL AND ?>0").get(user.id, l.item_key, D.now()); // شراء دايم بيستبدل الإيجار الشغّال
				if (have) throw err("HAVE_IT");
				if (l.item_kind === "skin" && !l.days) q("DELETE FROM inventory WHERE user_id=? AND kind='skin' AND key=? AND expires IS NOT NULL").run(user.id, l.item_key); // اشترى الدايم: الإيجار بيروح
				D.post({ type: "store", bankId: bank.id, lines: [{ account: buyerAcc.id, amount: -l.price }, { account: D.revenueAccount(bank.id).id, amount: l.price }], meta: { listing: l.id } });
				give(user.id, l, "official");
				q("UPDATE listings SET sold=sold+1 WHERE id=?").run(l.id);
				oid = Number(q("INSERT INTO orders (listing_id, shop_id, buyer_id, amount, fee, status, created) VALUES (?, ?, ?, ?, 0, 'done', ?)").run(l.id, s.id, user.id, l.price, D.now()).lastInsertRowid);
			} else if (l.kind === "item") {
				const f = fee(l.price);
				D.post({ type: "market", bankId: bank.id, lines: [{ account: buyerAcc.id, amount: -l.price }, { account: C.mainAccount(s.user_id).id, amount: l.price - f }, { account: D.revenueAccount(bank.id).id, amount: f }], meta: { listing: l.id } });
				q("UPDATE inventory SET user_id=?, listed=0, equipped=0, acquired=?, source='market' WHERE id=?").run(user.id, D.now(), l.inv_id);
				q("UPDATE listings SET status='sold', sold=1 WHERE id=?").run(l.id);
				q("UPDATE shops SET sales=sales+1 WHERE id=?").run(s.id);
				oid = Number(q("INSERT INTO orders (listing_id, shop_id, buyer_id, seller_id, amount, fee, status, created) VALUES (?, ?, ?, ?, ?, ?, 'done', ?)").run(l.id, s.id, user.id, s.user_id, l.price, f, D.now()).lastInsertRowid);
				C.notifyUser(s.user_id, `🛒 انباع «${l.title}» لـ${name(user.id)} — انضافلك ${U.fmt(l.price - f)} لولو (بعد عمولة ${U.fmt(f)}).`);
			} else { // خدمة: محجوزة لحد التأكيد
				D.post({ type: "escrow", bankId: bank.id, lines: [{ account: buyerAcc.id, amount: -l.price }, { account: sys("escrow").id, amount: l.price }], meta: { listing: l.id } });
				oid = Number(q("INSERT INTO orders (listing_id, shop_id, buyer_id, seller_id, amount, fee, status, created, deadline) VALUES (?, ?, ?, ?, ?, ?, 'held', ?, ?)").run(l.id, s.id, user.id, s.user_id, l.price, fee(l.price), D.now(), D.now() + CFG.releaseAfter).lastInsertRowid);
			}
			C.spendAdd(ident, l.price);
			const order = q("SELECT * FROM orders WHERE id=?").get(oid);
			if (order.status === "held") C.notifyUser(s.user_id, `🛎️ طلب جديد #${order.id}: ${name(user.id)} طلب «${l.title}» بـ${U.fmt(l.price)} لولو.\nالمبلغ محجوز عند البنك، وبيوصلك لما يأكّد الاستلام (أو تلقائياً بعد 3 أيام).`);
			return { order, listing: l, shop: s };
		});
	}
	function release(o, to) {
		// to = "seller" | "buyer"
		D.tx(() => {
			if (!q("UPDATE orders SET status=? WHERE id=? AND status IN ('held','disputed')").run(to === "seller" ? "done" : "refunded", o.id).changes) throw err("ORDER_CLOSED");
			const lines = to === "seller"
				? [{ account: sys("escrow").id, amount: -o.amount }, { account: C.mainAccount(o.seller_id).id, amount: o.amount - o.fee }, { account: D.revenueAccount(shopById(o.shop_id).bank_id).id, amount: o.fee }]
				: [{ account: sys("escrow").id, amount: -o.amount }, { account: C.mainAccount(o.buyer_id).id, amount: o.amount }];
			D.post({ type: to === "seller" ? "escrow_release" : "escrow_refund", lines, meta: { order: o.id } });
			if (to === "seller") q("UPDATE shops SET sales=sales+1 WHERE id=?").run(o.shop_id);
		});
		const l = listing(o.listing_id);
		if (to === "seller") C.notifyUser(o.seller_id, `💰 الطلب #${o.id} «${l.title}» خلص — انضافلك ${U.fmt(o.amount - o.fee)} لولو.`);
		else C.notifyUser(o.buyer_id, `↩️ الطلب #${o.id} «${l.title}» انلغى ورجعلك ${U.fmt(o.amount)} لولو.`);
	}
	const order = (id) => q("SELECT * FROM orders WHERE id=?").get(id);
	function confirm(user, id) { const o = order(id); if (!o || o.buyer_id !== user.id || o.status !== "held") throw err("NO_ORDER"); release(o, "seller"); return o; }
	function dispute(user, id) {
		const o = order(id); if (!o || o.buyer_id !== user.id || o.status !== "held") throw err("NO_ORDER");
		q("UPDATE orders SET status='disputed' WHERE id=?").run(o.id);
		C.notifyUser(o.seller_id, `⚠️ ${name(o.buyer_id)} فتح مشكلة على الطلب #${o.id}. صاحب البوت رح يحكم.`);
		return o;
	}
	function judge(bank, id, side) {
		const o = order(id); if (!o || o.status !== "disputed" || shopById(o.shop_id).bank_id !== bank.id) throw err("NO_ORDER");
		release(o, side); return o;
	}
	function rate(user, id, n) {
		const o = order(id); if (!o || o.buyer_id !== user.id || o.status !== "done" || o.rated || !o.seller_id) throw err("NO_ORDER");
		if (!(n >= 1 && n <= 5)) throw err("BAD_RATING");
		q("UPDATE orders SET rated=? WHERE id=?").run(n, o.id);
		q("UPDATE shops SET rating_sum=rating_sum+?, rating_n=rating_n+1 WHERE id=?").run(n, o.shop_id);
		return o;
	}
	// الخدمات اللي ما حدا اشتكى عليها خلال 3 أيام بتنصرف للبائع
	function autoRelease() { for (const o of q("SELECT * FROM orders WHERE status='held' AND deadline<=?").all(D.now())) { try { release(o, "seller"); } catch (e) {} } }

	const inventory = (userId) => q("SELECT * FROM inventory WHERE user_id=? AND (expires IS NULL OR expires>?) ORDER BY id").all(userId, D.now());
	// الإيجار اللي خلص: بيتشال من الحقيبة (وبينلغي لبسه) مع إشعار
	function expireRentals() {
		const gone = q("SELECT * FROM inventory WHERE expires IS NOT NULL AND expires<=?").all(D.now());
		for (const it of gone) {
			q("DELETE FROM inventory WHERE id=?").run(it.id);
			C.notifyUser(it.user_id, `⌛ خلص إيجار «${it.name}»${it.equipped ? " ورجعت بطاقتك للشكل الأساسي" : ""}. بتقدر تأجّره من جديد أو تشتريه دايم: .سوق رسمي`);
		}
		return gone.length;
	}
	function equip(user, invId) {
		const it = q("SELECT * FROM inventory WHERE id=? AND user_id=?").get(invId, user.id);
		if (!it) throw err("NO_ITEM");
		if (it.listed) throw err("ITEM_LISTED");
		if (it.expires && it.expires <= D.now()) throw err("NO_ITEM");
		if (!["skin", "title"].includes(it.kind)) throw err("NOT_EQUIP");
		q("UPDATE inventory SET equipped=0 WHERE user_id=? AND kind=?").run(user.id, it.kind);
		q("UPDATE inventory SET equipped=1 WHERE id=?").run(it.id);
		return it;
	}
	function unequip(user, kind) { q("UPDATE inventory SET equipped=0 WHERE user_id=? AND kind=?").run(user.id, kind); }
	const equipped = (userId, kind) => q("SELECT * FROM inventory WHERE user_id=? AND kind=? AND equipped=1 AND (expires IS NULL OR expires>?)").get(userId, kind, D.now());
	const myOrders = (userId) => q("SELECT o.*, l.title FROM orders o JOIN listings l ON l.id=o.listing_id WHERE (o.buyer_id=? OR o.seller_id=?) AND o.seller_id IS NOT NULL ORDER BY o.id DESC LIMIT 10").all(userId, userId);
	const pendingShops = (bank) => q("SELECT * FROM shops WHERE bank_id=? AND status='pending' ORDER BY id").all(bank.id);
	const disputes = (bank) => q("SELECT o.*, l.title FROM orders o JOIN listings l ON l.id=o.listing_id JOIN shops s ON s.id=o.shop_id WHERE s.bank_id=? AND o.status='disputed'").all(bank.id);

	return { CFG, official, home, shopOf, shopById, shopListings, listing, openShop, verify, list, unlist, buy, confirm, dispute, judge, rate, autoRelease,
		inventory, expireRentals, tag, inWindow, soldOut, AVAIL_SQL, equip, unequip, equipped, myOrders, pendingShops, disputes, stars, badge, name };
}
module.exports = { make, CFG, OFFICIAL, RENTALS, SEASONAL, tag, inWindow, soldOut, AVAIL_SQL };
