// حزمة شبكة لولو — .المتصدرين: أعلى 10 مستويات
module.exports.config = {
	name: "المتصدرين", aliases: ["توب_مستوى", "اعلى_مستوى"], version: "1.0.0", hasPermssion: 0, credits: "شبكة لولو",
	description: "أعلى 10 بالمستوى", commandCategory: "المستوى", usages: "", cooldowns: 10,
};
module.exports.run = async ({ api, event }) => {
	const send = (m) => api.sendMessage(m, event.threadID, event.messageID);
	try {
		const r = await global.luluBank.top(String(event.senderID));
		const M = ["🥇", "🥈", "🥉"];
		return send(`🏆 المتصدرين\n━━━━━━━━━━━━\n${r.map((x, i) => `${M[i] || (i + 1) + "."} ${x.name} — مستوى ${x.level}`).join("\n") || "لسا ما في حدا."}`);
	} catch (e) { return send("ما قدرت أجيب القائمة هلق."); }
};
