// .نيم (08/12) — اكوام حجار، بالدور كل واحد بياخد قد ما بدو من كومة وحدة، واللي بياخد آخر حجر بيخسر
//  ضد لولو (بتلعب صح، والبداية دايماً رابحة الك اذا عرفت السر) او .نيم @فلان (واحد ضد واحد)
const C = require(require("path").join(process.cwd(), "lulu-kit", "kit.js"));

module.exports.config = {
	name: "نيم", aliases: ["الحجار", "حجار"], version: "1.0.0", hasPermssion: 0, credits: "Codorix",
	description: "لعبة الحجار: لا تاخد الاخير 🪨", commandCategory: "العاب", usages: "| @فلان | وقف", cooldowns: 10,
};

const NAME = "نيم", TURN = Number(process.env.NIM_MS) || 60e3, PRIZE = 30, WINS_PER_DAY = 3, LULU = "lulu";
const G = {}, wins = new Map();

/** الدور على اللي رح يلعب: خسران اذا (كل الاكوام ≤1 وعدد الاحاد فردي) او (في كومة >1 والـ xor = 0) */
const losing = (h) => (h.every((x) => x <= 1) ? h.filter((x) => x === 1).length % 2 === 1 : h.reduce((a, b) => a ^ b, 0) === 0);
function best(h) {
	const moves = [];
	h.forEach((x, i) => { for (let k = 1; k <= x; k++) moves.push([i, k]); });
	const good = moves.filter(([i, k]) => { const n = [...h]; n[i] -= k; return n.some((x) => x > 0) && losing(n); });
	return C.one(good.length ? good : moves.filter(([i, k]) => k === 1));
}
function start() { for (;;) { const h = [1, 2, 3].map(() => 1 + Math.floor(Math.random() * 6)); if (!losing(h) && h.reduce((a, b) => a + b) >= 7) return h; } }
const show = (h) => h.map((x, i) => `${i + 1}) ${"🪨".repeat(x) || "—"} (${x})`).join("\n");
const who = (tid, u) => (u === LULU ? "البوت" : C.first(C.nameOf(tid, u)));

function end(tid) { const g = G[tid]; if (!g) return; delete G[tid]; clearTimeout(g.timer); C.unlock(tid, NAME); }
function lose(tid, loser, why) {
	const g = G[tid]; if (!g) return;
	const winner = g.players.find((p) => p !== loser);
	end(tid);
	let prize = "";
	if (winner !== LULU && loser === LULU) {
		const k = `${C.K.today()}:${winner}`, n = wins.get(k) || 0;
		if (n < WINS_PER_DAY) { wins.set(k, n + 1); C.pay(winner, PRIZE); prize = ` +${PRIZE} لولو`; }
	}
	C.K.say(tid, `${why}\n🏆 ${who(tid, winner)} ربح${prize}${winner === LULU ? "\n💡 في سر رياضي بيخليك تربح دايماً… فكّر فيه 😉" : ""}`);
}
function turn(tid) {
	const g = G[tid]; if (!g) return;
	clearTimeout(g.timer);
	const p = g.players[g.i % 2];
	if (p === LULU) {
		g.timer = setTimeout(() => { const [i, k] = best(g.h); move(tid, LULU, i, k); }, 2500);
		return;
	}
	g.timer = setTimeout(() => lose(tid, p, `⌛ ${who(tid, p)} طوّل كتير`), TURN);
}
function move(tid, p, i, k) {
	const g = G[tid]; if (!g) return;
	g.h[i] -= k; g.i++;
	const left = g.h.reduce((a, b) => a + b, 0);
	if (!left) return lose(tid, p, `${who(tid, p)} اخد ${k} من الكومة ${i + 1}… وهاد آخر حجر 💥`);
	const next = g.players[g.i % 2];
	C.K.say(tid, `${who(tid, p)} اخد ${k} من الكومة ${i + 1}\n${show(g.h)}\n━━━━━━━━━━━━\n👉 دور ${who(tid, next)}${next === LULU ? "" : ": اكتب رقم الكومة وكم حجر (مثلاً: 2 3)"}`);
	turn(tid);
}

function claim(event) {
	const tid = String(event.threadID), g = G[tid]; if (!g) return false;
	const uid = String(event.senderID), body = C.digits(String(event.body || "")).trim();
	if (g.wait && uid === g.players[1] && /^(قبول|موافق|يلا|اوكي)$/.test(C.norm(body))) { g.wait = false; C.K.say(tid, `🪨 يلا!\n${show(g.h)}\n━━━━━━━━━━━━\n👉 دور ${who(tid, g.players[0])}: اكتب رقم الكومة وكم حجر (مثلاً: 2 3)`); turn(tid); return true; }
	if (g.wait || uid !== g.players[g.i % 2]) return false;
	const m = body.match(/^(\d)\s*[-, ]\s*(\d{1,2})$/); if (!m) return false;
	const i = Number(m[1]) - 1, k = Number(m[2]);
	if (!(i >= 0 && i < g.h.length && k >= 1 && k <= g.h[i])) { C.react(event.messageID, "❌"); return true; }
	move(tid, uid, i, k);
	return true;
}

module.exports.run = async function ({ api, event, args }) {
	const tid = String(event.threadID), uid = String(event.senderID);
	const send = (m) => api.sendMessage(m, tid, event.messageID);
	if (!event.isGroup) return send("🪨 بالمجموعات بس");
	if (/^(وقف|ايقاف|انسحاب)$/.test(C.norm(args.join(" ")))) {
		const g = G[tid]; if (!g) return send("🪨 ما في لعبة");
		if (!g.players.includes(uid) && !(await C.K.isAdmin(api, tid, uid))) return send("❌ اللاعبين او المشرف بس");
		end(tid); return send("🪨 انوقفت");
	}
	if (C.busy(tid)) return send(`⏳ في لعبة شغالة (${C.busy(tid).replace(/_/g, " ")})`);
	const vs = C.targetOf(event);
	if (vs && (vs === uid || vs === String(api.getCurrentUserID()))) return send("😅 اختار حدا تاني، او اكتب .نيم لحالها لتلعب معي");
	C.lock(tid, NAME);
	const h = start(), rules = "📜 بالدور، كل دور بتاخد قد ما بدك من كومة وحدة. اللي بياخد آخر حجر بيخسر.";
	G[tid] = { h, i: 0, players: [uid, vs || LULU], wait: !!vs };
	if (vs) {
		G[tid].timer = setTimeout(() => { if (G[tid] && G[tid].wait) { end(tid); C.K.say(tid, "⌛ ما قبل التحدي"); } }, 60e3);
		const tag = `@${C.first(C.nameOf(tid, vs))}`;
		return api.sendMessage({ body: `🪨 ${C.first(C.nameOf(tid, uid))} بيتحداك ${tag} بلعبة الحجار\n${rules}\n✅ اكتب "قبول" خلال دقيقة`, mentions: [{ tag, id: vs }] }, tid, event.messageID);
	}
	send(`🪨 لعبة الحجار ضد البوت\n${rules}\n━━━━━━━━━━━━\n${show(h)}\n━━━━━━━━━━━━\n👉 انت بتبلش: اكتب رقم الكومة وكم حجر (مثلاً: 2 3)\n🏆 ${PRIZE} لولو اذا ربحت (${WINS_PER_DAY} مرات باليوم)`);
	turn(tid);
};
module.exports.onLoad = function () { C.claimer(NAME, claim); };
module.exports._t = { G, claim, losing, best, start };
