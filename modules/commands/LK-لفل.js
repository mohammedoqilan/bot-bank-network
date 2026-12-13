// حزمة شبكة لولو — .لفل: مستواك (نفس المستوى بكل بوتات الشبكة، أو ببوتك بالوضع المحلي)
module.exports.config = {
	name: "لفل", aliases: ["مستوى", "مستواي", "level"], version: "1.0.0", hasPermssion: 0, credits: "شبكة لولو",
	description: "مستواك ونقاطك وكم باقيلك", commandCategory: "المستوى", usages: "[@شخص]", cooldowns: 3,
};
const bar = (a, b) => { const n = Math.round(Math.max(0, Math.min(1, a / Math.max(1, b))) * 10); return "▰".repeat(n) + "▱".repeat(10 - n); };
module.exports.run = async ({ api, event, Users }) => {
	const uid = String(Object.keys(event.mentions || {})[0] || (event.messageReply && event.messageReply.senderID) || event.senderID);
	const send = (m) => api.sendMessage(m, event.threadID, event.messageID);
	if (!global.luluBank || !global.luluBank.level) return send("البنك مش محمّل. تأكد إنه ملف بنك.js موجود.");
	try {
		const r = await global.luluBank.level(uid);
		let name = ""; try { name = await Users.getNameUser(uid); } catch (e) {}
		return send(`⭐ ${name || "مستواك"}\n━━━━━━━━━━━━\nالمستوى: ${r.level}\n${bar(r.cur, r.next)} ${r.cur}/${r.next}\nمجموع النقاط: ${r.xp}${r.streak > 1 ? `\n🔥 ${r.streak} يوم ورا بعض` : ""}\n━━━━━━━━━━━━\nبتكسب نقاط من: الحكي (بلا سبام)، الألعاب، الشغل بالبنك، .مهمات`);
	} catch (e) { return send("ما قدرت أجيب المستوى هلق، جرّب بعد شوي."); }
};
