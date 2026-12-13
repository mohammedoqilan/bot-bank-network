// ═════════════════════════════════════════════════════════════════
//  .يانصيب (07/12، طلب بابا) — تذاكر طول الاسبوع، والسحب الجمعة 8 المسا (توقيت الاردن)
//   .يانصيب            الجايزة، تذاكرك، ووقت السحب
//   .يانصيب شراء [عدد]  التذكرة 100 لولو (لحد 50 بالاسبوع للشخص)
//  الجايزة = كل مصاري التذاكر + 10% من البنك. كل تذكرة = فرصة. لكل مجموعة يانصيبها
//  data/lottery.json { tid: { drawAt, pot, tickets: { uid: n }, names, drawn, winner } }
// ═════════════════════════════════════════════════════════════════
const path = require("path");
const K = require(require("path").join(process.cwd(), "lulu-kit", "kit.js"));

module.exports.config = {
	name: "يانصيب",
	aliases: ["لوتو", "لوتري", "تذاكر", "lottery"],
	version: "1.0.0",
	hasPermssion: 0,
	credits: "Codorix",
	description: "يانصيب اسبوعي: اشتري تذاكر والسحب الجمعة 🎟️",
	commandCategory: "البنك",
	usages: "| شراء [عدد]",
	cooldowns: 5,
};

const PRICE = 100, MAX = 50;
const FILE = () => path.join(process.cwd(), "data", "lottery.json");
const fmt = (n) => Math.round(n).toLocaleString("en");

function lot(L, tid) {
	let g = L[tid];
	if (!g || (g.drawn && Date.now() >= (g.drawAt || 0))) g = L[tid] = { drawAt: nextDraw(), pot: 0, tickets: {}, names: {} };
	return g;
}
/** شراء (برجع {ok, msg, mine}) — المصاري بتنخصم برا (من .يانصيب او .متجر) */
function buy(tid, uid, n) {
	const L = K.readJson(FILE(), {}), g = lot(L, String(tid));
	if (Date.now() >= g.drawAt) return { ok: false, msg: "⏳ السحب عم يصير هلأ، استنى دقيقة" };
	const mine = g.tickets[uid] || 0;
	if (mine + n > MAX) return { ok: false, msg: `🎟️ الحد ${MAX} تذكرة بالاسبوع، معك ${mine}` };
	g.tickets[uid] = mine + n; g.pot += n * PRICE; g.names[uid] = K.first(K.nameOf(uid));
	K.writeJson(FILE(), L);
	return { ok: true, mine: mine + n, pot: g.pot };
}
function nextDraw() {
	const d = K.jo(); const days = (5 - d.getUTCDay() + 7) % 7;
	let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days, 20) - 3 * 3600e3;
	if (t <= Date.now()) t += 7 * 864e5;
	return t;
}

module.exports.run = async function ({ api, event, args }) {
	const tid = String(event.threadID), uid = String(event.senderID);
	const send = (m) => api.sendMessage(m, tid, event.messageID);
	if (!event.isGroup) return send("🎟️ اليانصيب بالمجموعات بس");
	if (/^(شراء|اشتري|buy)$/.test(args[0] || "")) {
		const n = Math.max(1, Math.min(MAX, Number(String(args[1] || "1").replace(/[٠-٩]/g, (x) => "٠١٢٣٤٥٦٧٨٩".indexOf(x))) || 1));
		const C = K.cur(), money = Number(((await C.getData(uid).catch(() => null)) || {}).money || 0);
		if (money < n * PRICE) return send(`💸 ${n} تذكرة بـ ${fmt(n * PRICE)} لولو ومعك ${fmt(money)} لولو`);
		const r = buy(tid, uid, n);
		if (!r.ok) return send(r.msg);
		await C.decreaseMoney(uid, n * PRICE);
		return send(`🎟️ اشتريت ${n} ${n === 1 ? "تذكرة" : "تذاكر"} (معك ${r.mine})\n💰 الجايزة صارت ${fmt(r.pot * 1.1)} لولو`);
	}
	const L = K.readJson(FILE(), {}), g = lot(L, tid);
	const all = Object.values(g.tickets).reduce((a, b) => a + b, 0), mine = g.tickets[uid] || 0;
	const left = Math.max(0, g.drawAt - Date.now()), d = Math.floor(left / 864e5), h = Math.floor((left % 864e5) / 36e5);
	return send(`🎟️ يانصيب الاسبوع\n━━━━━━━━━━━━\n💰 الجايزة: ${fmt(g.pot * 1.1)} لولو\n🎫 التذاكر: ${all} (من ${Object.keys(g.tickets).length} اشخاص)\n🙋 تذاكرك: ${mine}${all ? ` (فرصتك ${Math.round((100 * mine) / all)}%)` : ""}\n⏰ السحب: الجمعة 8 المسا (بعد ${d ? d + " يوم و" : ""}${h} ساعة)\n━━━━━━━━━━━━\n✍️ .يانصيب شراء <عدد> — التذكرة ${PRICE} لولو`);
};

async function drawAll() {
	const L = K.readJson(FILE(), {});
	let changed = false;
	for (const [tid, g] of Object.entries(L)) {
		if (!g || g.drawn || Date.now() < (g.drawAt || 0)) continue;
		const list = Object.entries(g.tickets || {});
		g.drawn = true; changed = true;
		if (!list.length) continue;
		let r = Math.random() * list.reduce((a, [, n]) => a + n, 0), win = list[0][0];
		for (const [u, n] of list) { r -= n; if (r <= 0) { win = u; break; } }
		const prize = Math.round(g.pot * 1.1);
		try { await K.cur().increaseMoney(win, prize); } catch (e) {}
		g.winner = win; g.prize = prize;
		const nm = K.first(K.nameOf(win)) || g.names[win] || "حدا";
		await K.say(tid, `🎉 سحب اليانصيب!\n━━━━━━━━━━━━\n🏆 الربحان: ${nm} @${nm}\n💰 ${prize.toLocaleString("en")} لولو\n🎫 من اصل ${list.reduce((a, [, n]) => a + n, 0)} تذكرة (معه ${g.tickets[win]})\n━━━━━━━━━━━━\n🎟️ يانصيب جديد بلش: .يانصيب شراء`, [{ tag: "@" + nm, id: win }]);
		await K.sleep(3000);
	}
	if (changed) K.writeJson(FILE(), L);
}
module.exports.onLoad = function () { K.every("يانصيب", drawAll); };
module.exports.buy = buy;
module.exports._t = { drawAll, nextDraw, lot };
