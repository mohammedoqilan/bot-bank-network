// ═════════════════════════════════════════════════════════════════
//  .حيوان (07/12، طلب بابا) — حيوان اليف: بتطعمه وبتلعب معه وبيكبر، واذا اهملته بيزعل (او بيهرب)
//   .حيوان                     حالته
//   .حيوان تبني <نوع> <اسم>      (قطة/كلب/ارنب/ببغاء/سلحفاة) 1000 لولو
//   .حيوان اطعم | العب          (كل وحدة مرة بالساعة)
//   .حيوان هدية                 مرة باليوم اذا شبعان ومبسوط: مصاري حسب مستواه
//  الجوع والبسط بينزلوا مع الوقت. صفر جوع اكتر من يومين = بيهرب
//  shared/pets.json { "plat:uid": { t, name, born, xp, food, joy, at, fedAt, playAt, gift } }
// ═════════════════════════════════════════════════════════════════
const K = require(require("path").join(process.cwd(), "lulu-kit", "kit.js"));

module.exports.config = {
	name: "حيوان",
	aliases: ["حيواني", "اليف", "pet"],
	version: "1.0.0",
	hasPermssion: 0,
	credits: "Codorix",
	description: "حيوانك الاليف: طعّمه، العب معه، وبيكبر 🐾",
	commandCategory: "ترفيه",
	usages: "| تبني <نوع> <اسم> | اطعم | العب | هدية",
	cooldowns: 3,
};

const FILE = require("path").join(process.cwd(), "data", "lulu-kit", "pets.json"), ADOPT = 1000, FOOD = 50;
const TYPES = { قطة: "🐱", كلب: "🐶", ارنب: "🐰", ببغاء: "🦜", سلحفاة: "🐢" };
const ALIAS = { قطه: "قطة", بسة: "قطة", بسه: "قطة", قط: "قطة", جرو: "كلب", أرنب: "ارنب", ببغا: "ببغاء", سلحفاه: "سلحفاة", سلحفة: "سلحفاة" };
const fmt = (n) => Math.round(n).toLocaleString("en");
const lvl = (p) => 1 + Math.floor(p.xp / 60);
/** الوقت بينزّل الجوع 4 والبسط 3 بالساعة */
function tick(p) {
	const h = (Date.now() - p.at) / 36e5; if (h <= 0) return;
	const f0 = p.food;
	p.food = Math.max(0, p.food - 4 * h); p.joy = Math.max(0, p.joy - 3 * h);
	if (p.food === 0 && !p.starving) p.starving = Date.now() - Math.max(0, (h - f0 / 4)) * 36e5;
	if (p.food > 0) delete p.starving;
	p.at = Date.now();
}
const bar = (v) => "▰".repeat(Math.round(v / 20)) + "▱".repeat(5 - Math.round(v / 20));
const mood = (p) => p.food < 20 ? "جوعان كتير 😿" : p.joy < 20 ? "زعلان منك 😾" : p.food > 60 && p.joy > 60 ? "مبسوط 😻" : "عادي 🙂";
const cool = (t) => { const m = Math.ceil((t - Date.now()) / 60e3); return m > 0 ? m : 0; };

module.exports.run = async function ({ api, event, args }) {
	const tid = String(event.threadID), uid = String(event.senderID), key = `${K.plat()}:${uid}`;
	const send = (m) => api.sendMessage(m, tid, event.messageID);
	const F = K.readJson(FILE, {}), save = () => K.writeJson(FILE, F);
	let p = F[key];
	const sub = String(args[0] || "");
	if (p) { tick(p); if (p.starving && Date.now() - p.starving > 48 * 36e5) { const gone = p; delete F[key]; save(); return send(`💔 ${TYPES[gone.t]} ${gone.name} هرب! صارله يومين جوعان وما حدا طعماه…\nفيك تتبنى غيره: .حيوان تبني`); } }
	if (/^(تبني|تبنى|اتبنى|adopt)$/.test(sub)) {
		if (p) return send(`${TYPES[p.t]} عندك ${p.name} اصلاً`);
		const t = ALIAS[args[1]] || args[1];
		if (!TYPES[t]) return send(`🐾 شو بدك تتبنى؟ ${Object.entries(TYPES).map(([n, e]) => `${e} ${n}`).join(" | ")}\n✍️ .حيوان تبني <نوع> <اسم> — ${fmt(ADOPT)} لولو`);
		const name = args.slice(2).join(" ").trim().slice(0, 15) || t;
		if (/https?:|@/.test(name)) return send("🚫 اسم غلط");
		const C = K.cur(), money = Number(((await C.getData(uid).catch(() => null)) || {}).money || 0);
		if (money < ADOPT) return send(`💸 التبني بـ ${fmt(ADOPT)} لولو ومعك ${fmt(money)} لولو`);
		await C.decreaseMoney(uid, ADOPT);
		F[key] = { t, name, born: Date.now(), xp: 0, food: 80, joy: 80, at: Date.now() }; save();
		return send(`${TYPES[t]} اهلا بـ ${name}! صار عندك ${t} 🥰\nطعّمه (.حيوان اطعم) والعب معه (.حيوان العب) كل يوم، والا بيزعل`);
	}
	if (!p) return send(`🐾 ما عندك حيوان\n${Object.entries(TYPES).map(([n, e]) => `${e} ${n}`).join(" | ")}\n✍️ .حيوان تبني <نوع> <اسم> — ${fmt(ADOPT)} لولو`);
	const e = TYPES[p.t];
	if (/^(اطعم|طعمي|اكل|feed)$/.test(sub)) {
		if (cool((p.fedAt || 0) + 36e5)) { save(); return send(`${e} ${p.name} لسا شبعان، ارجع بعد ${cool((p.fedAt || 0) + 36e5)} دقيقة`); }
		const C = K.cur(), money = Number(((await C.getData(uid).catch(() => null)) || {}).money || 0);
		if (money < FOOD) return send(`💸 الاكل بـ ${FOOD} لولو`);
		await C.decreaseMoney(uid, FOOD);
		p.food = Math.min(100, p.food + 45); p.xp += 5; p.fedAt = Date.now(); save();
		return send(`${e} ${p.name} اكل وانبسط 😋\n🍖 ${bar(p.food)} | 💛 ${bar(p.joy)}`);
	}
	if (/^(العب|لعب|play)$/.test(sub)) {
		if (cool((p.playAt || 0) + 36e5)) { save(); return send(`${e} ${p.name} تعبان من اللعب، ارجع بعد ${cool((p.playAt || 0) + 36e5)} دقيقة`); }
		if (p.food < 15) { save(); return send(`${e} ${p.name} جوعان كتير وما بدو يلعب 😿 طعّمه اول`); }
		p.joy = Math.min(100, p.joy + 35); p.food = Math.max(0, p.food - 5); p.xp += 12; p.playAt = Date.now(); save();
		const fun = ["لحق الطابة وجابها 🎾", "عمل حركات ضحكتنا 🤣", "نام عحضنك بعد اللعب 💤", "ركض وراك بكل البيت 🏃"];
		return send(`${e} ${p.name} ${fun[Math.floor(Math.random() * fun.length)]}\n🍖 ${bar(p.food)} | 💛 ${bar(p.joy)}`);
	}
	if (/^(هدية|هديه|gift)$/.test(sub)) {
		if (p.gift === K.today()) { save(); return send(`🎁 ${p.name} عطاك هديته اليوم، بكرة`); }
		if (p.food < 50 || p.joy < 50) { save(); return send(`${e} ${p.name} ${mood(p)}، ما رح يعطيك شي هيك. طعّمه والعب معه`); }
		const g = Math.min(60, 10 * lvl(p) + 10 + Math.floor(Math.random() * 15));
		p.gift = K.today(); save(); await K.cur().increaseMoney(uid, g);
		return send(`🎁 ${p.name} جابلك ${fmt(g)} لولو بتمّه ${e}💕`);
	}
	save();
	const age = Math.floor((Date.now() - p.born) / 864e5);
	return send(`${e} ${p.name} (${p.t})\n━━━━━━━━━━━━\n⭐ المستوى ${lvl(p)} | 🎂 عمره ${age} يوم\n🍖 الشبع  ${bar(p.food)}\n💛 البسط  ${bar(p.joy)}\n😺 هلأ: ${mood(p)}\n━━━━━━━━━━━━\n✍️ .حيوان اطعم (${FOOD} لولو) | العب | هدية`);
};
module.exports._t = { tick, lvl };
