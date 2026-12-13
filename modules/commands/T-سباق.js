// ═════════════════════════════════════════════════════════════════
//  .سباق (06/12، طلب بابا) — سباق خيول بالإيموجي ورهان بالمصاري
//   .سباق <المبلغ> <رقم الحصان 1-5>   → بيفتح سباق (او بيراهن اذا في سباق مفتوح)، المراهنة 45 ثانية
//   كل واحد رهان واحد. الربحان: 4 اضعاف رهانه. 3 رسايل تقدم ورسالة النتيجة
// ═════════════════════════════════════════════════════════════════
const K = require(require("path").join(process.cwd(), "lulu-kit", "kit.js"));

module.exports.config = {
	name: "سباق",
	aliases: ["سباق_خيول", "خيول", "race"],
	version: "1.0.0",
	hasPermssion: 0,
	credits: "Codorix",
	description: "سباق خيول: راهن على حصان، والربحان بياخد 4 اضعاف 🏇",
	commandCategory: "العاب",
	usages: "<المبلغ> <رقم الحصان 1-5>",
	cooldowns: 5,
};

const HORSES = ["⚡ برق", "🌪️ عاصفة", "🔥 نار", "🌙 قمر", "🍀 حظ"];
const BET_MS = 45e3, LEN = 12, MIN = 50, MAX = 50000, MULT = 4;
const R = {};
const dig = (s) => Number(String(s || "").replace(/[٠-٩]/g, (x) => "٠١٢٣٤٥٦٧٨٩".indexOf(x)).replace(/[,$]/g, ""));
const track = (pos) => pos.map((p, i) => `${i + 1}${"▫️".repeat(Math.max(0, LEN - p))}🏇${"▪️".repeat(Math.min(LEN, p))}`).join("\n");

async function run(tid) {
	const r = R[tid]; if (!r) return;
	r.state = "run";
	const pos = [0, 0, 0, 0, 0];
	await K.say(tid, `🏁 انطلقوا!\n${track(pos)}`);
	let win = -1;
	for (let step = 0; win < 0; step++) {
		for (let i = 0; i < 5; i++) pos[i] = Math.min(LEN, pos[i] + 1 + Math.floor(Math.random() * 3));
		const done = pos.map((p, i) => [p, i]).filter(([p]) => p >= LEN);
		if (done.length) win = done[Math.floor(Math.random() * done.length)][1];
		if (win < 0 && step % 2 === 1) { await K.sleep(3500); await K.say(tid, `🏇 ${HORSES[pos.indexOf(Math.max(...pos))]} بالمقدمة!\n${track(pos)}`); }
		if (step > 12) win = pos.indexOf(Math.max(...pos));
	}
	await K.sleep(3500);
	const winners = r.bets.filter((b) => b.horse === win);
	const C = K.cur();
	for (const w of winners) { try { await C.increaseMoney(w.id, w.amount * MULT); } catch (e) {} }
	delete R[tid];
	await K.say(tid, `🏆 الربحان: ${win + 1}. ${HORSES[win]}!\n${track(pos)}\n━━━━━━━━━━━━\n${winners.length ? winners.map((w) => `💰 ${w.name} ربح ${w.amount * MULT} لولو`).join("\n") : "😅 ما حدا راهن عليه… المصاري راحت للاسطبل"}`, winners.map((w) => ({ tag: w.name, id: w.id })));
}

module.exports.run = async function ({ api, event, args, Users }) {
	const tid = String(event.threadID), uid = String(event.senderID);
	const send = (m) => api.sendMessage(m, tid, event.messageID);
	if (!event.isGroup) return send("🏇 السباق بالمجموعات بس");
	const r = R[tid];
	if (r && r.state === "run") return send("🏇 السباق شغال، استنى النتيجة");
	if (!args.length) return send(`🏇 سباق الخيول\n${HORSES.map((h, i) => `${i + 1}. ${h}`).join("\n")}\n━━━━━━━━━━━━\n✍️ .سباق <المبلغ> <رقم الحصان>\nمثلاً: .سباق 200 3\n💰 الربحان بياخد ${MULT} اضعاف رهانه`);
	const amount = Math.floor(dig(args[0])), horse = dig(args[1]) - 1;
	if (!(amount >= MIN && amount <= MAX)) return send(`🏇 الرهان بين ${MIN} لولو و ${MAX} لولو`);
	if (!(horse >= 0 && horse < 5)) return send("🏇 اختار حصان من 1 لـ 5");
	if (r && r.bets.some((b) => b.id === uid)) return send("🏇 راهنت قبل، رهان واحد لكل واحد");
	const C = K.cur();
	const have = Number(((await C.getData(uid).catch(() => null)) || {}).money || 0);
	if (have < amount) return send(`💸 ما معك ${amount} لولو (رصيدك ${have} لولو)`);
	await C.decreaseMoney(uid, amount);
	const name = K.first((await Users.getNameUser(uid).catch(() => "")) || K.nameOf(uid));
	if (!R[tid]) {
		R[tid] = { state: "bet", bets: [] };
		setTimeout(() => run(tid).catch(() => { delete R[tid]; }), BET_MS);
		R[tid].bets.push({ id: uid, name, amount, horse });
		return send(`🏇 سباق جديد! المراهنة مفتوحة ${BET_MS / 1000} ثانية\n${HORSES.map((h, i) => `${i + 1}. ${h}`).join("\n")}\n━━━━━━━━━━━━\n✅ ${name}: ${amount} لولو على ${HORSES[horse]}\n✍️ راهنوا: .سباق <المبلغ> <رقم الحصان>`);
	}
	R[tid].bets.push({ id: uid, name, amount, horse });
	return send(`✅ ${name}: ${amount} لولو على ${HORSES[horse]}`);
};
