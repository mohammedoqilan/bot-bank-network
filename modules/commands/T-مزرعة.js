// ═════════════════════════════════════════════════════════════════
//  .مزرعة (07/12، طلب بابا) — بتزرع، بتسقي كل يوم، وبتحصد مصاري. اذا نسيت تسقي يوم كامل بتذبل
//   .مزرعة               ارضك
//   .مزرعة زرع <نوع>      (قمح / بندورة / بطيخ / فراولة) — لحد 3 احواض
//   .مزرعة سقي            بتسقي كل الاحواض (مرة باليوم، توقيت الاردن)
//   .مزرعة حصاد           بتقطف اللي نضج
//  النضج = عدد الايام اللي سقيتها. آخر سقاية قبل اكتر من 36 ساعة = ذبلت
//  shared/farm.json { "plat:uid": { plots: [{ c, at, w, last }], harvests, earned } }
// ═════════════════════════════════════════════════════════════════
const K = require(require("path").join(process.cwd(), "lulu-kit", "kit.js"));

module.exports.config = {
	name: "مزرعة",
	aliases: ["مزرعتي", "زرع", "farm"],
	version: "1.0.0",
	hasPermssion: 0,
	credits: "Codorix",
	description: "مزرعتك: ازرع، اسقي كل يوم، واحصد مصاري 🌾",
	commandCategory: "البنك",
	usages: "| زرع <نوع> | سقي | حصاد",
	cooldowns: 3,
};

const FILE = require("path").join(process.cwd(), "data", "lulu-kit", "farm.json"), PLOTS = 3, DRY = 36 * 36e5;
const CROPS = {
	قمح: { e: "🌾", cost: 200, days: 2, gain: 600 },
	بندورة: { e: "🍅", cost: 500, days: 3, gain: 1800 },
	فراولة: { e: "🍓", cost: 900, days: 4, gain: 3600 },
	بطيخ: { e: "🍉", cost: 1500, days: 5, gain: 6500 },
};
const ALIAS = { طماطم: "بندورة", بندوره: "بندورة", فراوله: "فراولة", قمحة: "قمح", بطيخة: "بطيخ", بطيخه: "بطيخ" };
const fmt = (n) => Math.round(n).toLocaleString("en");
const dead = (p) => Date.now() - (p.last || p.at) > DRY;
const ripe = (p) => !dead(p) && p.w >= CROPS[p.c].days;
const watered = (p) => p.last && K.today(p.last) === K.today();
function line(p, i) {
	const c = CROPS[p.c];
	if (dead(p)) return `${i + 1}. 🥀 ${p.c} — ذبلت (ما انسقت). احصدها لتفضي الحوض`;
	if (ripe(p)) return `${i + 1}. ${c.e} ${p.c} — ✅ نضجت! (${fmt(c.gain)} لولو)`;
	const bar = "🟩".repeat(p.w) + "⬜".repeat(c.days - p.w);
	return `${i + 1}. ${c.e} ${p.c} ${bar} ${watered(p) ? "💧 انسقت اليوم" : "🚱 بدها سقاية"}`;
}

module.exports.run = async function ({ api, event, args }) {
	const tid = String(event.threadID), uid = String(event.senderID), key = `${K.plat()}:${uid}`;
	const send = (m) => api.sendMessage(m, tid, event.messageID);
	const F = K.readJson(FILE, {}), me = (F[key] ||= { plots: [], harvests: 0, earned: 0 });
	const sub = String(args[0] || "");
	const save = () => K.writeJson(FILE, F);
	if (/^(زرع|ازرع|plant)$/.test(sub)) {
		const name = ALIAS[args[1]] || args[1];
		const c = CROPS[name];
		if (!c) return send(`🌱 شو بدك تزرع؟\n${Object.entries(CROPS).map(([n, x]) => `${x.e} ${n} — بذور ${fmt(x.cost)} لولو، بتنضج بـ ${x.days} ايام سقاية، بتجيب ${fmt(x.gain)} لولو`).join("\n")}\n✍️ .مزرعة زرع <نوع>`);
		if (me.plots.length >= PLOTS) return send(`🚜 عندك ${PLOTS} احواض مليانين. احصد اول`);
		const C = K.cur(), money = Number(((await C.getData(uid).catch(() => null)) || {}).money || 0);
		if (money < c.cost) return send(`💸 البذور بـ ${fmt(c.cost)} لولو ومعك ${fmt(money)} لولو`);
		await C.decreaseMoney(uid, c.cost);
		me.plots.push({ c: name, at: Date.now(), w: 1, last: Date.now() });
		save();
		return send(`${c.e} زرعت ${name} وسقيته 💧\nاسقيه كل يوم (.مزرعة سقي)، بعد ${c.days} ايام سقاية بينضج`);
	}
	if (/^(سقي|اسقي|سقاية|water)$/.test(sub)) {
		if (!me.plots.length) return send("🌱 ما في شي مزروع. .مزرعة زرع");
		let n = 0;
		for (const p of me.plots) if (!dead(p) && !ripe(p) && !watered(p)) { p.w++; p.last = Date.now(); n++; }
		save();
		return send(n ? `💧 سقيت ${n} ${n === 1 ? "حوض" : "احواض"}\n${me.plots.map(line).join("\n")}` : `💧 ما في شي بدو سقاية هلأ\n${me.plots.map(line).join("\n")}`);
	}
	if (/^(حصاد|احصد|قطف|harvest)$/.test(sub)) {
		let got = 0, n = 0, gone = 0;
		me.plots = me.plots.filter((p) => { if (ripe(p)) { got += CROPS[p.c].gain; n++; return false; } if (dead(p)) { gone++; return false; } return true; });
		if (!n && !gone) return send("🌱 لسا ما في شي ناضج");
		if (got) { await K.cur().increaseMoney(uid, got); me.harvests += n; me.earned += got; }
		save();
		return send(`${got ? `🧺 حصدت ${n} ${n === 1 ? "حوض" : "احواض"}: +${fmt(got)} لولو` : ""}${gone ? `${got ? "\n" : ""}🥀 شلت ${gone} ذبلانة` : ""}`);
	}
	if (!me.plots.length) return send(`🌾 مزرعتك فاضية\n${Object.entries(CROPS).map(([n, x]) => `${x.e} ${n}: ${fmt(x.cost)} لولو ← ${fmt(x.gain)} لولو (${x.days} ايام)`).join("\n")}\n✍️ .مزرعة زرع <نوع>`);
	return send(`🌾 مزرعة ${K.first(K.nameOf(uid)) || ""}\n━━━━━━━━━━━━\n${me.plots.map(line).join("\n")}\n━━━━━━━━━━━━\n🧺 حصدت ${me.harvests} مرة (${fmt(me.earned)} لولو)\n✍️ .مزرعة سقي | حصاد | زرع <نوع>`);
};
module.exports._t = { CROPS, ripe, dead };
