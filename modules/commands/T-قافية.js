// ═════════════════════════════════════════════════════════════════
//  .قافية (09/12) — البوت بيعطي كلمة، وكل واحد بيرد كلمة تقفّي معها (نفس آخر حرفين)
//   خلال اللعبة: رسالة بتبلش بـ "ق " = محاولة قافية. ✅ صح / ❌ غلط / ♻️ مكرّرة
//   بتخلص بعد 10 كلمات صح، او 3 دقايق، او .قافية خلص. كل كلمة صح 40 لولو
// ═════════════════════════════════════════════════════════════════
const K = require(require("path").join(process.cwd(), "lulu-kit", "kit.js"));

module.exports.config = {
	name: "قافية", aliases: ["قافيه", "قوافي", "rhyme"], version: "1.0.0", hasPermssion: 0, credits: "Codorix",
	description: "لعبة القافية: كلمة وكل واحد يرد كلمة تقفّي معها 🎵", commandCategory: "العاب", usages: "[كلمة] | خلص", cooldowns: 20,
};

const TIME = 3 * 60e3, GOAL = 10, PAY = 20;
const G = {};
const SEEDS = ["قمر", "بحر", "وردة", "قلب", "نجمة", "مطر", "شمس", "غيمة", "طريق", "حلم", "عصفور", "ليل", "سفر", "كتاب", "مفتاح", "جبل", "نهر", "زهرة", "سلام", "كلام"];

const norm = (w) => String(w || "").replace(/[ً-ْـ]/g, "").replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").trim();
const ending = (w) => norm(w).slice(-2);
const rhymes = (word, seed) => { const a = ending(word), b = ending(seed); return a.length >= 2 && a === b; };

async function finish(tid) {
	const g = G[tid]; if (!g) return; delete G[tid]; clearTimeout(g.timer);
	const scores = Object.entries(g.scores).sort((a, b) => b[1] - a[1]);
	if (!scores.length) return K.say(tid, `🎵 خلصت القافية وما حدا لحق يقفّي 😴 (الكلمة كانت «${g.seed}»)`);
	const board = scores.map(([uid, s], i) => `${["🥇", "🥈", "🥉"][i] || "•"} ${K.first(K.nameOf(uid)) || "حدا"}: ${s}`).join("\n");
	return K.say(tid, `🎵 خلصت القافية على «${g.seed}»!\n━━━━━━━━━━━━\n${board}\n🏆 مبروك ${K.first(K.nameOf(scores[0][0])) || ""}`);
}

function claim(event) {
	const tid = String(event.threadID), g = G[tid]; if (!g) return false;
	const body = String(event.body || "").trim();
	if (!/^ق\s+/.test(body)) return false;
	const uid = String(event.senderID), api = global.client.api;
	const react = (e) => { try { api.setMessageReaction(e, event.messageID, () => {}, true); } catch (x) {} };
	const word = body.replace(/^ق\s+/, "").trim().split(/\s+/)[0];
	if (!word || norm(word).length < 2) { react("❓"); return true; }
	const key = norm(word);
	if (key === norm(g.seed) || g.used.has(key)) { react("♻️"); return true; }
	if (!rhymes(word, g.seed)) { react("❌"); return true; }
	g.used.add(key); g.scores[uid] = (g.scores[uid] || 0) + 1;
	react("✅"); K.cur().increaseMoney(uid, PAY).catch(() => {});
	const total = Object.values(g.scores).reduce((a, b) => a + b, 0);
	if (total >= GOAL) finish(tid).catch(() => {});
	return true;
}

module.exports.run = async function ({ api, event, args }) {
	const tid = String(event.threadID);
	const send = (m) => api.sendMessage(m, tid, event.messageID);
	if (!event.isGroup) return send("🎵 بالمجموعات بس");
	if (/^(خلص|وقف|نهاية|انهي)$/.test(args[0] || "")) { if (!G[tid]) return send("ما في قافية شغالة"); return finish(tid); }
	if (G[tid]) return send(`🎵 في قافية شغالة على «${G[tid].seed}» — قفّوا: اكتب «ق» وبعدها كلمة`);
	const seed = (args[0] && norm(args[0]).length >= 2) ? args[0] : SEEDS[Math.floor(Math.random() * SEEDS.length)];
	G[tid] = { seed, used: new Set([norm(seed)]), scores: {}, timer: setTimeout(() => finish(tid).catch(() => {}), TIME) };
	return send(`🎵 لعبة القافية!\nالكلمة: «${seed}» — بدنا كلمات تنتهي بـ «${ending(seed)}»\n━━━━━━━━━━━━\nقفّوا: اكتب «ق» وبعدها كلمتك\nمثال: ق كلمة_تقفّي\n🏁 ${GOAL} كلمة صح او 3 دقايق • كل كلمة ${PAY} لولو`);
};
module.exports.onLoad = function () {  require(require("path").join(process.cwd(), "lulu-kit", "kit.js")).claimersMap().set("قافية", (e) => claim(e)); };
module.exports._t = { G, claim, finish, rhymes };
