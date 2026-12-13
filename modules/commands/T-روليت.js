// ═════════════════════════════════════════════════════════════════
//  .روليت [المبلغ] (06/12) — روليت روسية بالمصاري (مزح، بلا طرد)
//   اللي بيفتحها بيدخل تلقائياً، والباقي بيكتبوا "دخول" خلال دقيقة (كل واحد بيدفع نفس المبلغ)
//   كل جولة المسدس بيلف على الموجودين وواحد بيطلع 💥، لحد ما يضل واحد: بياخد كل المصاري
//   اقل من 2 لاعبين → المصاري بترجع. الكلمات بتنمسك من handleEvent تبع بنك.js
// ═════════════════════════════════════════════════════════════════
module.exports.config = {
	name: "روليت",
	aliases: ["الروليت", "roulette", "مسدس"],
	version: "1.0.0",
	hasPermssion: 0,
	credits: "Codorix",
	description: "روليت روسية بالمصاري: اللي بيضل آخر واحد بياخد الكل 🔫",
	commandCategory: "العاب",
	usages: "[المبلغ]",
	cooldowns: 10,
};

const LOBBY = 60e3, ROUND = (global.__RT || 5e3), MIN = 100, MAX = 100000, DEF = 200, MAXP = 8;
const G = {}; // tid → game
let API = null;
const cur = () => require(require("path").join(process.cwd(), "lulu-kit", "kit.js")).cur();
const first = (n) => String(n || "").split(/\s+/)[0] || "حدا";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (tid, body, mentions) => new Promise((res) => { try { (API || global.client.api).sendMessage(mentions ? { body, mentions } : body, tid, () => res()); } catch (e) { res(); } setTimeout(res, 4000); });
const nameOf = (id) => first((global.data.userName && global.data.userName.get(String(id))) || "");

async function pay(id, n) {
	const C = cur();
	const have = Number(((await C.getData(id)) || {}).money || 0);
	if (have < n) return have;
	await C.decreaseMoney(id, n);
	return true;
}

async function join(tid, id, name) {
	const g = G[tid]; if (!g || g.state !== "lobby") return;
	if (g.players.some((p) => p.id === id)) return say(tid, `🔫 ${name}، انت باللعبة اصلاً`);
	if (g.players.length >= MAXP) return say(tid, `🔫 اللعبة مليانة (${MAXP})`);
	g.players.push({ id, name, pending: true }); // حجز قبل الدفع عشان ما يدخل مرتين
	const ok = await pay(id, g.bet).catch(() => 0);
	if (ok !== true) { g.players = g.players.filter((p) => p.id !== id); return say(tid, `💸 ${name} ما معك ${g.bet} لولو (رصيدك ${ok || 0} لولو)`); }
	g.players.find((p) => p.id === id).pending = false;
	return say(tid, `✅ انضم للعبة: ${name} (${g.players.length} لاعبين، المجموع ${g.players.length * g.bet} لولو)`);
}

async function start(tid) {
	const g = G[tid]; if (!g || g.state !== "lobby") return;
	g.state = "play";
	const alive = g.players.filter((p) => !p.pending);
	if (alive.length < 2) {
		for (const p of alive) await cur().increaseMoney(p.id, g.bet).catch(() => {});
		delete G[tid];
		return say(tid, "🔫 ما حدا انضم… رجعت المصاري لصاحبها 😅");
	}
	const pot = alive.length * g.bet;
	await say(tid, `🔫 بلشت الروليت! ${alive.length} لاعبين، والجايزة ${pot} لولو\n${alive.map((p) => "• " + p.name).join("\n")}\n━━━━━━━━━━━━\nالمسدس فيه رصاصة وحدة… 😰`);
	let round = 0;
	while (alive.length > 1) {
		await sleep(ROUND);
		round++;
		// كل جولة المسدس بيلف عليهم بالدور لحد ما تطلع الرصاصة
		const order = alive.slice().sort(() => Math.random() - 0.5);
		const out = order[Math.floor(Math.random() * order.length)];
		const lines = [];
		for (const p of order) { if (p === out) { lines.push(`💥 ${p.name}… طاااخ! برا اللعبة`); break; } lines.push(`😮‍💨 ${p.name}… كليك، سلامات`); }
		alive.splice(alive.indexOf(out), 1);
		await say(tid, `🔄 الجولة ${round}\n${lines.join("\n")}${alive.length > 1 ? `\n━━━━━━━━━━━━\nباقي ${alive.length}: ${alive.map((p) => p.name).join("، ")}` : ""}`);
	}
	const w = alive[0];
	await cur().increaseMoney(w.id, pot).catch(() => {});
	delete G[tid];
	await sleep(1500);
	return say(tid, `🏆 الفائز: ${w.name}! آخر واحد واقف، والجايزة ${pot} لولو 💰`, [{ tag: w.name, id: w.id }]);
}

function claim(event) {
	if (!event.isGroup) return false;
	const tid = String(event.threadID), g = G[tid];
	if (!g || g.state !== "lobby") return false;
	if (!/^\s*(دخول|انا|أنا|ادخل|بدخل|معكم|join)\s*[!.]*\s*$/i.test(String(event.body || ""))) return false;
	const id = String(event.senderID);
	join(tid, id, nameOf(id) || "حدا").catch(() => {});
	return true;
}

module.exports.run = async function ({ api, event, args, Users }) {
	API = api;
	const tid = String(event.threadID), id = String(event.senderID);
	const send = (m) => api.sendMessage(m, tid, event.messageID);
	if (!event.isGroup) return send("🔫 الروليت بالمجموعات بس");
	if (G[tid]) {
		if (G[tid].state === "lobby" && /^(دخول|ادخل)$/.test(args[0] || "")) return join(tid, id, first(await Users.getNameUser(id).catch(() => "")));
		return send(G[tid].state === "lobby" ? `🔫 في روليت مفتوحة بـ ${G[tid].bet} لولو، اكتب "دخول" لتدخل` : "🔫 في روليت شغالة هلأ، استنى تخلص");
	}
	const n = args[0] ? Number(String(args[0]).replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[,$]/g, "")) : DEF;
	if (!Number.isFinite(n) || n < MIN || n > MAX) return send(`🔫 المبلغ لازم يكون بين ${MIN} لولو و ${MAX} لولو (مثلاً .روليت 500)`);
	const bet = Math.floor(n);
	const name = first(await Users.getNameUser(id).catch(() => ""));
	const ok = await pay(id, bet).catch(() => 0);
	if (ok !== true) return send(`💸 ما معك ${bet} لولو (رصيدك ${ok || 0} لولو)`);
	G[tid] = { bet, state: "lobby", players: [{ id, name }] };
	setTimeout(() => start(tid).catch(() => { delete G[tid]; }), LOBBY);
	return say(tid, `🔫 روليت روسية جديدة من ${name}!\n━━━━━━━━━━━━\n💰 الدخول: ${bet} لولو لكل لاعب\n✍️ اللي بدو يدخل يكتب: دخول\n⏱️ بتبلش بعد دقيقة (لحد ${MAXP} لاعبين)\n🏆 آخر واحد بيضل بياخد كل المصاري`);
};

module.exports.onLoad = function ({ api } = {}) {
	if (api) API = api;
	
	require(require("path").join(process.cwd(), "lulu-kit", "kit.js")).claimersMap().set("روليت", (event) => { if (!API && global.client.api) API = global.client.api; return claim(event); });
};
module.exports._test = { G, claim, start, join, setApi: (a) => { API = a; } };
