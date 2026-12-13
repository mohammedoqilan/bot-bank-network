// ═════════════════════════════════════════════════════════════════
//  .كلمة (06/12، طلب بابا) — متل Wordle بالعربي: كلمة سرية من 5 حروف، 6 محاولات للمجموعة كلها
//   🟩 الحرف صح ومكانه صح | 🟨 الحرف موجود بس بمكان تاني | ⬜ مش موجود
//   خلال اللعبة: اي رسالة كلمة وحدة من 5 حروف عربية = محاولة (او .كلمة <الكلمة>)
//   اول واحد بيحزرها: 800 لولو (اقل كل ما زادت المحاولات). الحروف: ا=أ=إ=آ، ه=ة، ي=ى
// ═════════════════════════════════════════════════════════════════
const K = require(require("path").join(process.cwd(), "lulu-kit", "kit.js"));

module.exports.config = {
	name: "كلمة",
	aliases: ["وردل", "wordle", "الكلمة_السرية"],
	version: "1.0.0",
	hasPermssion: 0,
	credits: "Codorix",
	description: "احزر الكلمة السرية من 5 حروف بـ 6 محاولات 🟩🟨⬜",
	commandCategory: "العاب",
	usages: "| <تخمين> | انسحاب",
	cooldowns: 3,
};

const WORDS = ["مدرسة", "سيارة", "طائرة", "حديقة", "مكتبة", "صحراء", "جزيرة", "بحيرة", "عصفور", "فراشة", "زرافة", "تمساح", "غزالة", "سنجاب", "حمامة", "بطريق", "نعامة", "تفاحة", "رمانة", "كمثرى", "ليمون", "طماطم", "بطاطا", "خيارة", "زيتون", "فطيرة", "شطيرة", "ملعقة", "فنجان", "طاولة", "خزانة", "نافذة", "ستارة", "سجادة", "حاسوب", "سماعة", "حقيبة", "مسطرة", "ممحاة", "معلمة", "طالبة", "مهندس", "ممرضة", "سباحة", "رياضة", "بطولة", "جائزة", "عاصفة", "زلزال", "بركان", "لؤلؤة", "خريطة", "بوصلة", "مفتاح", "صندوق", "رسالة", "جريدة", "رواية", "حكاية", "اغنية", "بيانو", "سينما", "مسلسل", "كرتون", "سفينة", "حافلة", "دراجة", "شاحنة", "صاروخ", "قنديل", "مصباح", "سحابة", "صداقة", "سعادة", "امانة", "شجاعة", "كرامة", "عدالة", "دقيقة", "اسبوع"];
const MAX = 6, PRIZES = [25, 22, 20, 18, 15, 12], TIMEOUT = 15 * 60e3;
const G = {};
const norm = (s) => String(s || "").trim().replace(/[ً-ْـ]/g, "").replace(/[أإآء]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي");
const ok5 = (s) => /^[ء-ي]{5}$/.test(norm(s));

function score(guess, ans) {
	const g = [...guess], a = [...ans], res = Array(5).fill("⬜"), left = {};
	for (let i = 0; i < 5; i++) { if (g[i] === a[i]) res[i] = "🟩"; else left[a[i]] = (left[a[i]] || 0) + 1; }
	for (let i = 0; i < 5; i++) if (res[i] !== "🟩" && left[g[i]]) { res[i] = "🟨"; left[g[i]]--; }
	return res;
}
// كل حرف جنبه مربعه (العربي من اليمين، فما بيلخبط الترتيب)
const row = (w, r) => [...w].map((c, i) => `${c}${r[i]}`).join(" ");
const board = (g) => g.tries.map((t) => row(t.w, t.r)).join("\n");

function guess(tid, uid, raw, reply) {
	const g = G[tid]; if (!g) return false;
	const w = norm(raw);
	if (g.tries.some((t) => t.w === w)) { reply(`🔁 "${raw}" جربتوها قبل`); return true; }
	const r = score(w, g.ans);
	g.tries.push({ w, r, uid }); g.at = Date.now();
	const name = K.first(K.nameOf(uid));
	if (r.every((x) => x === "🟩")) {
		const prize = PRIZES[g.tries.length - 1];
		delete G[tid];
		K.cur().increaseMoney(uid, prize).catch(() => {});
		reply(`🎉 ${name} حزرها!\n━━━━━━━━━━━━\n${board({ tries: g.tries })}\n━━━━━━━━━━━━\n✅ الكلمة: ${g.word} (بـ ${g.tries.length} محاولات)\n💰 ${prize} لولو`);
		return true;
	}
	if (g.tries.length >= MAX) { delete G[tid]; reply(`💀 خلصت المحاولات!\n━━━━━━━━━━━━\n${board(g)}\n━━━━━━━━━━━━\nالكلمة كانت: ${g.word}`); return true; }
	reply(`🔤 محاولة ${g.tries.length}/${MAX} (${name})\n━━━━━━━━━━━━\n${board(g)}\n━━━━━━━━━━━━\n🟩 صح بمكانه | 🟨 موجود بمكان تاني | ⬜ مش موجود`);
	return true;
}

module.exports.run = async function ({ api, event, args }) {
	const tid = String(event.threadID);
	const send = (m) => api.sendMessage(m, tid, event.messageID);
	const g = G[tid];
	if (g && Date.now() - g.at > TIMEOUT) delete G[tid];
	if (/^(انسحاب|وقف|الغاء)$/.test(args[0] || "")) { if (!G[tid]) return send("ما في لعبة"); const w = G[tid].word; delete G[tid]; return send(`🏳️ انسحبتو! الكلمة كانت: ${w}`); }
	if (args[0] && G[tid]) { if (!ok5(args[0])) return send("✍️ لازم كلمة من 5 حروف عربية"); return guess(tid, String(event.senderID), args[0], send); }
	if (G[tid]) return send(`🔤 في لعبة شغالة (${G[tid].tries.length}/${MAX})\n${board(G[tid]) || "لسا ما حدا جرب"}\n✍️ اكتبوا كلمة من 5 حروف`);
	const word = WORDS[Math.floor(Math.random() * WORDS.length)];
	G[tid] = { word, ans: norm(word), tries: [], at: Date.now() };
	return send(`🔤 الكلمة السرية!\n━━━━━━━━━━━━\nفكرت بكلمة من 5 حروف ⬜⬜⬜⬜⬜\nمعكم ${MAX} محاولات للمجموعة كلها\n✍️ اكتبوا اي كلمة من 5 حروف بالمجموعة\n🟩 صح بمكانه | 🟨 موجود بمكان تاني | ⬜ مش موجود\n💰 اول واحد بيحزرها: لحد ${PRIZES[0]} لولو`);
};

module.exports.onLoad = function () {
	
	require(require("path").join(process.cwd(), "lulu-kit", "kit.js")).claimersMap().set("كلمة", (event) => {
		const tid = String(event.threadID), g = G[tid];
		if (!g) return false;
		if (Date.now() - g.at > TIMEOUT) { delete G[tid]; return false; }
		const b = String(event.body || "").trim();
		if (!ok5(b) || /\s/.test(b)) return false;
		const api = global.client.api;
		return guess(tid, String(event.senderID), b, (m) => { try { api.sendMessage(m, tid, event.messageID); } catch (e) {} });
	});
};
module.exports._t = { score, norm, G, guess };
