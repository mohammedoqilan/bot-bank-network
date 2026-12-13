"use strict";
// المزادات: صاحب محل موثّق بيعرض غرض من حقيبته (ستايل/لقب) بمزاد 1/6/24 ساعة.
// المزايدة بتحجز المبلغ (hold) عند البنك لحد ما يتخطّاها حدا أو يخلص المزاد. الفائز بيدفع، والعمولة 5% لإيراد الفرع.
// تمديد ضد القنص: مزايدة بآخر دقيقتين بتمدّد دقيقتين (لحد 10 مرات).
const D = require("./db");
const U = require("./util");
const { q, BankError } = D;

D.db.exec(`
CREATE TABLE IF NOT EXISTS auctions (
  id INTEGER PRIMARY KEY, bank_id INTEGER NOT NULL, seller_id INTEGER NOT NULL, inv_id INTEGER NOT NULL, title TEXT, emoji TEXT, item_kind TEXT, item_key TEXT,
  start_price INTEGER NOT NULL, bid INTEGER NOT NULL DEFAULT 0, bidder_id INTEGER, bids_n INTEGER NOT NULL DEFAULT 0, ext INTEGER NOT NULL DEFAULT 0,
  ends INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open', created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS auctions_open ON auctions(status, ends);
`);
const CFG = { feeBp: 500, listFee: 10, hours: [1, 6, 24], minPrice: 5, maxPrice: 1e7, snipe: 120e3, maxExt: 10, maxOpen: 3 };
const err = (code, extra = {}) => Object.assign(new BankError(code), extra);

function make(C) {
	const MK = () => require("./market").make(C);
	const get = (id) => q("SELECT * FROM auctions WHERE id=?").get(id);
	const minNext = (a) => (a.bidder_id ? a.bid + Math.max(5, Math.ceil(a.bid * 0.05)) : a.start_price);
	const name = (uid) => { const u = C.userById(uid); return u ? C.fullName(u) : "؟"; };
	const left = (ms) => require("./jobs").left(ms);

	function create(bank, ident, user, { invId, price, hours }) {
		const s = MK().shopOf(user.id);
		if (!s) throw err("NO_SHOP_YOURS");
		if (s.status !== "active") throw err("SHOP_PENDING");
		if (!Number.isSafeInteger(price) || price < CFG.minPrice || price > CFG.maxPrice) throw err("BAD_PRICE");
		hours = CFG.hours.includes(hours) ? hours : 6;
		if (q("SELECT COUNT(*) n FROM auctions WHERE seller_id=? AND status='open'").get(user.id).n >= CFG.maxOpen) throw err("AUC_LIMIT");
		return D.tx(() => {
			const inv = q("SELECT * FROM inventory WHERE id=? AND user_id=?").get(invId, user.id);
			if (!inv) throw err("NO_ITEM");
			if (inv.listed) throw err("ITEM_LISTED");
			if (inv.expires) throw err("RENTED");
			C.spendCheck(ident, CFG.listFee);
			D.post({ type: "list_fee", bankId: bank.id, lines: [{ account: C.mainAccount(user.id).id, amount: -CFG.listFee }, { account: D.revenueAccount(bank.id).id, amount: CFG.listFee }], meta: { auction: true } });
			C.spendAdd(ident, CFG.listFee);
			q("UPDATE inventory SET listed=1, equipped=0 WHERE id=?").run(inv.id);
			const id = Number(q("INSERT INTO auctions (bank_id, seller_id, inv_id, title, emoji, item_kind, item_key, start_price, ends, created) VALUES (?,?,?,?,?,?,?,?,?,?)")
				.run(bank.id, user.id, inv.id, inv.name, inv.emoji, inv.kind, inv.key, price, D.now() + hours * 3600e3, D.now()).lastInsertRowid);
			return get(id);
		});
	}
	function bid(bank, ident, user, id, amount) {
		return D.tx(() => {
			const a = get(id);
			if (!a || a.status !== "open" || a.ends <= D.now() || a.bank_id !== bank.id) throw err("AUC_END");
			if (a.seller_id === user.id) throw err("AUC_OWN");
			if (!Number.isSafeInteger(amount) || amount < minNext(a)) throw err("AUC_LOW", { min: minNext(a) });
			const acc = C.mainAccount(user.id), mine = a.bidder_id === user.id, extra = mine ? amount - a.bid : amount;
			if (extra > acc.balance - acc.hold) throw err("INSUFFICIENT_FUNDS");
			C.spendCheck(ident, extra);
			q("UPDATE accounts SET hold=hold+? WHERE id=?").run(extra, acc.id);
			if (a.bidder_id && !mine) {
				q("UPDATE accounts SET hold=MAX(0, hold-?) WHERE id=?").run(a.bid, C.mainAccount(a.bidder_id).id);
				C.notifyUser(a.bidder_id, `🔨 حدا زايد فوقك على «${a.title}» (مزاد #${a.id}): ${U.fmt(amount)} لولو. رجعلك المبلغ المحجوز، وبتقدر تزايد من جديد: .سوق زايد ${a.id} <مبلغ>`);
			}
			let ends = a.ends, ext = a.ext;
			if (a.ends - D.now() < CFG.snipe && ext < CFG.maxExt) { ends = a.ends + CFG.snipe; ext++; }
			q("UPDATE auctions SET bid=?, bidder_id=?, bids_n=bids_n+1, ends=?, ext=? WHERE id=?").run(amount, user.id, ends, ext, a.id);
			C.spendAdd(ident, extra);
			D.audit("user:" + user.id, "auction.bid", { id: a.id, amount });
			return get(a.id);
		});
	}
	function cancel(user, id) {
		const a = get(id);
		if (!a || a.seller_id !== user.id || a.status !== "open") throw err("NO_AUCTION");
		if (a.bids_n) throw err("AUC_BIDS");
		q("UPDATE auctions SET status='cancelled' WHERE id=?").run(a.id);
		q("UPDATE inventory SET listed=0 WHERE id=?").run(a.inv_id);
		return a;
	}
	// كل 30 ثانية: المزادات اللي خلص وقتها
	function settle() {
		for (const a of q("SELECT * FROM auctions WHERE status='open' AND ends<=? LIMIT 50").all(D.now())) {
			try {
				D.tx(() => {
					if (!q("UPDATE auctions SET status='settling' WHERE id=? AND status='open'").run(a.id).changes) return;
					if (!a.bidder_id) {
						q("UPDATE auctions SET status='unsold' WHERE id=?").run(a.id);
						q("UPDATE inventory SET listed=0 WHERE id=?").run(a.inv_id);
						C.notifyUser(a.seller_id, `⌛ مزادك على «${a.title}» (#${a.id}) خلص بدون مزايدات. الغرض رجع لحقيبتك.`);
						return;
					}
					const bank = C.bankById(a.bank_id), fee = Math.max(1, Math.floor((a.bid * CFG.feeBp) / 1e4)), bAcc = C.mainAccount(a.bidder_id);
					q("UPDATE accounts SET hold=MAX(0, hold-?) WHERE id=?").run(a.bid, bAcc.id);
					D.post({ type: "auction", bankId: bank.id, lines: [{ account: bAcc.id, amount: -a.bid }, { account: C.mainAccount(a.seller_id).id, amount: a.bid - fee }, { account: D.revenueAccount(bank.id).id, amount: fee }], meta: { auction: a.id, fee } });
					q("UPDATE inventory SET user_id=?, listed=0, equipped=0, acquired=?, source='auction' WHERE id=?").run(a.bidder_id, D.now(), a.inv_id);
					q("UPDATE auctions SET status='sold' WHERE id=?").run(a.id);
					q("UPDATE shops SET sales=sales+1 WHERE user_id=?").run(a.seller_id);
					C.notifyUser(a.bidder_id, `🏆 ربحت المزاد على ${a.emoji} «${a.title}» بـ${U.fmt(a.bid)} لولو! انحطّ بحقيبتك: .حقيبتي`);
					C.notifyUser(a.seller_id, `💰 انباع «${a.title}» بالمزاد بـ${U.fmt(a.bid)} لولو — انضافلك ${U.fmt(a.bid - fee)} (بعد عمولة ${U.fmt(fee)}).`);
				});
			} catch (e) {
				q("UPDATE auctions SET status='open', ends=? WHERE id=? AND status IN ('open','settling')").run(D.now() + 600e3, a.id);
				D.audit("system", "auction.settle_fail", { id: a.id, err: e.code || e.message });
			}
		}
	}
	const open = (bank) => q("SELECT * FROM auctions WHERE bank_id=? AND status='open' AND ends>? ORDER BY ends LIMIT 30").all(bank.id, D.now());
	const mine = (userId) => q("SELECT * FROM auctions WHERE (seller_id=? OR bidder_id=?) AND status='open' ORDER BY ends").all(userId, userId);
	const line = (a) => `#${a.id} ${a.emoji} ${a.title} — ${a.bidder_id ? "أعلى مزايدة " + U.fmt(a.bid) : "يبلّش من " + U.fmt(a.start_price)} لولو · باقي ${left(a.ends - D.now())}`;
	return { CFG, get, minNext, create, bid, cancel, settle, open, mine, line, name, left };
}
module.exports = { make, CFG };
