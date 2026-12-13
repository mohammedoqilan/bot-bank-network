// .تشفير (08/12) — جملة مشفرة، والتشفير بيصعب مع الجولات: عكس، عكس الكلمات، ازاحة حرف، رموز، ازاحة حرفين مع قلب الترتيب
//  تلميح بعد 60 ثانية (اول كلمة). التحقق آلي (غلطة حرف مسموحة)
const C = require(require("path").join(process.cwd(), "lulu-kit", "kit.js"));
const QB = require(require("path").join(process.cwd(), "lulu-kit", "words", "quiz-bank.js"));

module.exports.config = {
	name: "تشفير", aliases: ["شفرة", "فك_التشفير", "مشفر"], version: "1.0.0", hasPermssion: 0, credits: "Codorix",
	description: "فك الجملة المشفرة 🗝️", commandCategory: "العاب", usages: "| وقف", cooldowns: 10,
};

const NAME = "تشفير", ROUNDS = 5, TIME = Number(process.env.CIPHER_MS) || 120e3, HINT = Number(process.env.CIPHER_HINT) || 60e3, PRIZE = [20, 25, 30, 35, 40];
const AB = [..."ابتثجحخدذرزسشصضطظعغفقكلمنهوي"];
const SYM = [..."★☆◆◇●○■□▲△♠♣♥♦☀☂☘⚡✿❖✦✧⬟⬢⚑⚙♪♫"];
const shift = (s, n) => [...s].map((ch) => { const i = AB.indexOf(ch); return i < 0 ? ch : AB[(i + n + AB.length) % AB.length]; }).join("");
const prep = (p) => C.norm(p).replace(/ء/g, "ا").replace(/ؤ/g, "و").replace(/ئ/g, "ي");

function encode(level, plain) {
	if (level === 0) return { c: [...plain].reverse().join(""), how: "الجملة كلها مقلوبة من الآخر للأول" };
	if (level === 1) return { c: plain.split(" ").map((w) => [...w].reverse().join("")).join(" "), how: "كل كلمة حروفها مقلوبة" };
	if (level === 2) return { c: shift(plain, 1), how: "كل حرف صار الحرف اللي بعده بالأبجدية (ا←ب، ب←ت…)" };
	if (level === 3) {
		const letters = [...new Set([...plain.replace(/ /g, "")])], syms = C.take(SYM, letters.length), map = new Map(letters.map((l, i) => [l, syms[i]]));
		const shown = C.take(letters, Math.ceil(letters.length / 2));
		return { c: [...plain].map((ch) => map.get(ch) || ch).join(""), how: `كل حرف صار رمز. نص المفتاح: ${shown.map((l) => `${map.get(l)}=${l}`).join(" ")}` };
	}
	return { c: shift(plain, 2).split(" ").reverse().join(" "), how: "كل حرف تقدّم حرفين بالأبجدية، وترتيب الكلمات مقلوب" };
}
function finish(tid) {
	const g = G[tid]; if (!g) return; delete G[tid]; clearTimeout(g.timer); clearTimeout(g.hint); C.unlock(tid, NAME);
	const order = Object.entries(g.pts).sort((a, b) => b[1] - a[1]);
	C.K.say(tid, `🗝️ خلص التشفير!\n${order.map(([u, n], i) => `${["🥇", "🥈", "🥉"][i] || "•"} ${C.first(C.nameOf(tid, u))}: ${n} لولو`).join("\n") || "ولا جملة انفكت 😅"}`);
}
const G = {};
function ask(tid) {
	const g = G[tid]; if (!g) return;
	if (g.i >= ROUNDS) return finish(tid);
	const lv = g.i++, plain = prep(g.bank[lv]), e = encode(lv, plain);
	g.cur = { plain, lv }; g.open = true;
	C.K.say(tid, `🗝️ جولة ${g.i}/${ROUNDS} (${PRIZE[lv]} لولو)\n🔐 ${e.c}\n━━━━━━━━━━━━\n💡 ${e.how}\n✍️ اكتبوا الجملة الاصلية • ⏳ ${TIME / 1000} ثانية`);
	g.hint = setTimeout(() => { if (G[tid] === g && g.open) C.K.say(tid, `💡 تلميح: اول كلمة «${plain.split(" ")[0]}» (${plain.split(" ").length} كلمات)`); }, HINT);
	g.timer = setTimeout(() => close(tid, null), TIME);
}
function close(tid, uid) {
	const g = G[tid]; if (!g || !g.open) return;
	g.open = false; clearTimeout(g.timer); clearTimeout(g.hint);
	if (uid) { const p = PRIZE[g.cur.lv]; g.pts[uid] = (g.pts[uid] || 0) + p; C.pay(uid, p); }
	C.K.say(tid, `${uid ? `✅ ${C.first(C.nameOf(tid, uid))} فكّها! +${PRIZE[g.cur.lv]} لولو` : "⌛ ما حدا فكّها"}\n📜 «${g.cur.plain}»`);
	g.timer = setTimeout(() => ask(tid), 4000);
}
function claim(event) {
	const tid = String(event.threadID), g = G[tid]; if (!g || !g.open) return false;
	const body = String(event.body || "").trim(); if (!body || body.length > 80) return false;
	const a = QB.key(prep(body)), b = QB.key(g.cur.plain);
	if (a !== b && !(b.length >= 8 && QB.lev(a, b) <= Math.floor(b.length / 10))) return false;
	close(tid, String(event.senderID));
	return true;
}

module.exports.run = async function ({ api, event, args }) {
	const tid = String(event.threadID), uid = String(event.senderID);
	const send = (m) => api.sendMessage(m, tid, event.messageID);
	if (!event.isGroup) return send("🗝️ بالمجموعات بس");
	if (/^(وقف|ايقاف|الغاء)$/.test(C.norm(args.join(" ")))) {
		const g = G[tid]; if (!g) return send("🗝️ ما في لعبة");
		if (uid !== g.by && !(await C.K.isAdmin(api, tid, uid))) return send("❌ اللي بلّشها او المشرف بس");
		return finish(tid);
	}
	if (C.busy(tid)) return send(`⏳ في لعبة شغالة (${C.busy(tid).replace(/_/g, " ")})`);
	C.lock(tid, NAME);
	G[tid] = { by: uid, i: 0, pts: {}, bank: C.take(QB.PHRASES, ROUNDS), open: false };
	await send(`🗝️ التشفير — ${ROUNDS} جولات وكل وحدة اصعب\nاول واحد بيكتب الجملة الاصلية بيربح الجولة\n💰 ${PRIZE.join(" ← ")} لولو`);
	G[tid].timer = setTimeout(() => ask(tid), 3000);
};
module.exports.onLoad = function () { C.claimer(NAME, claim); };
module.exports._t = { G, claim, encode, prep, ask };
