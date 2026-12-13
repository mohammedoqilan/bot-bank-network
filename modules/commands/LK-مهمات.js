// حزمة شبكة لولو — .مهمات: 3 مهمات يومية (السيرفر بيحسب التقدّم وبيدفع، البوت ما بيقرر شي)
module.exports.config = {
	name: "مهمات", aliases: ["مهام", "مهماتي", "tasks"], version: "1.0.0", hasPermssion: 0, credits: "شبكة لولو",
	description: "3 مهمات يومية بمكافآت فلوس ونقاط", commandCategory: "المستوى", usages: "", cooldowns: 5,
};
module.exports.run = async ({ api, event }) => {
	const send = (m) => api.sendMessage(m, event.threadID, event.messageID);
	if (!global.luluBank || !global.luluBank.tasks) return send("البنك مش محمّل.");
	try {
		const r = await global.luluBank.tasks(String(event.senderID), String(event.threadID));
		const lines = r.lines.map((x) => `${x.ok ? "✅" : "⬜"} ${x.t}${x.goal > 1 ? ` (${x.have}/${x.goal})` : ""}`);
		const got = r.money || r.xp ? `\n🎉 قبضت هلق: ${r.money ? r.money + " لولو" : ""}${r.money && r.xp ? " و" : ""}${r.xp ? r.xp + " نقطة" : ""}${r.up ? ` — وصرت مستوى ${r.up} 🎊` : ""}` : "";
		return send(`📋 مهماتك اليوم\n━━━━━━━━━━━━\n${lines.join("\n")}\n━━━━━━━━━━━━\n💰 كل مهمة ${r.pay} لولو و${r.xp_each || 25} نقطة، وكلهم +${r.bonus_pay || 100} لولو${got}${r.bonus ? "\n🏆 خلصت كل مهمات اليوم!" : ""}\n⭐ مستواك ${r.level.level} (${r.level.cur}/${r.level.next})`);
	} catch (e) { return send("ما قدرت أجيب المهمات هلق، جرّب بعد شوي."); }
};
