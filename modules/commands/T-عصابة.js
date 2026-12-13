// ═════════════════════════════════════════════════════════════════
//  .عصابة (07/12، طلب بابا) — عصابات بالمجموعة الها خزنة مشتركة وحروب
//   .عصابة                    عصابتك (او قائمة العصابات)
//   .عصابة انشاء <اسم>          5000 لولو — انت الزعيم
//   .عصابة انضم <اسم> | طلع     (لحد 10 اعضاء، عصابة وحدة بالمجموعة)
//   .عصابة ايداع <مبلغ>         من رصيدك للخزنة
//   .عصابة سحب <مبلغ> @فلان     الزعيم بس: من الخزنة لعضو
//   .عصابة طرد @فلان            الزعيم بس
//   .عصابة حرب <اسم>            الزعيم بس، مرة كل 6 ساعات: القوة = الاعضاء + الخزنة + حظ
//                               الربحانة بتاخد 15% من خزنة الخسرانة (لحد 20000 لولو)
//  data/gangs.json { tid: { gangs: { id: { name, boss, members, vault, wins, losses, lastWar } } } }
// ═════════════════════════════════════════════════════════════════
const path = require("path");
const K = require(require("path").join(process.cwd(), "lulu-kit", "kit.js"));

module.exports.config = {
	name: "عصابة",
	aliases: ["عصابه", "عصابات", "gang"],
	version: "1.0.0",
	hasPermssion: 0,
	credits: "Codorix",
	description: "عصابات بخزنة مشتركة وحروب 🏴",
	commandCategory: "العاب",
	usages: "| انشاء <اسم> | انضم <اسم> | طلع | ايداع <مبلغ> | سحب <مبلغ> @ | طرد @ | حرب <اسم>",
	cooldowns: 3,
};

const FILE = () => path.join(process.cwd(), "data", "gangs.json");
const COST = 5000, MAXM = 10, WAR_CD = 6 * 36e5;
const fmt = (n) => Math.round(n).toLocaleString("en");
const num = (s) => Number(String(s || "").replace(/[٠-٩]/g, (x) => "٠١٢٣٤٥٦٧٨٩".indexOf(x)).replace(/[,$]/g, ""));
const nrm = (s) => String(s || "").trim().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").toLowerCase();
const nm = (id) => K.first(K.nameOf(id)) || "حدا";

module.exports.run = async function ({ api, event, args }) {
	const tid = String(event.threadID), uid = String(event.senderID);
	const send = (m) => api.sendMessage(m, tid, event.messageID);
	if (!event.isGroup) return send("🏴 العصابات بالمجموعات بس");
	const D = K.readJson(FILE(), {}), T = (D[tid] ||= { gangs: {} }), save = () => K.writeJson(FILE(), D);
	const mine = Object.entries(T.gangs).find(([, g]) => g.members.includes(uid));
	const byName = (n) => Object.entries(T.gangs).find(([, g]) => nrm(g.name) === nrm(n));
	const C = K.cur(), money = async () => Number(((await C.getData(uid).catch(() => null)) || {}).money || 0);
	const sub = String(args[0] || ""), rest = args.slice(1).join(" ").trim();
	const target = String(Object.keys(event.mentions || {})[0] || (event.messageReply && event.messageReply.senderID) || "");

	if (/^(انشاء|إنشاء|اسس|create)$/.test(sub)) {
		if (mine) return send(`🏴 انت بعصابة "${mine[1].name}" اصلاً`);
		const name = rest.replace(/@\S+/g, "").slice(0, 20).trim();
		if (name.length < 2) return send("✍️ .عصابة انشاء <اسم> (لحد 20 حرف)");
		if (byName(name)) return send("🏴 في عصابة بهالاسم");
		try { const P = ({ classify: () => false }); if (P.classify(name, true)) return send("🚫 اسم مش مقبول"); } catch (e) {}
		if ((await money()) < COST) return send(`💸 التأسيس بـ ${fmt(COST)} لولو`);
		await C.decreaseMoney(uid, COST);
		T.gangs[Date.now().toString(36)] = { name, boss: uid, members: [uid], vault: 0, wins: 0, losses: 0, lastWar: 0, at: Date.now() }; save();
		return send(`🏴 تأسست عصابة "${name}" وانت الزعيم 😎\nخلّي جماعتك يكتبوا: .عصابة انضم ${name}`);
	}
	if (/^(انضم|ادخل|join)$/.test(sub)) {
		if (mine) return send(`🏴 انت بـ "${mine[1].name}". اطلع اول: .عصابة طلع`);
		const g = byName(rest); if (!g) return send("🏴 ما في عصابة بهالاسم. شوف: .عصابة");
		if (g[1].members.length >= MAXM) return send(`🏴 "${g[1].name}" مليانة (${MAXM})`);
		g[1].members.push(uid); save();
		return send(`🤝 ${nm(uid)} انضم لعصابة "${g[1].name}" (${g[1].members.length}/${MAXM})`);
	}
	if (!mine && sub) return send("🏴 ما انت بعصابة. .عصابة انشاء <اسم> او .عصابة انضم <اسم>");
	const [gid, g] = mine || [];
	if (/^(طلع|اطلع|خروج|leave)$/.test(sub)) {
		g.members = g.members.filter((m) => m !== uid);
		if (!g.members.length) { const v = g.vault; delete T.gangs[gid]; save(); if (v) await C.increaseMoney(uid, v); return send(`🏴 طلعت وانحلّت "${g.name}"${v ? ` (اخدت الخزنة ${fmt(v)} لولو)` : ""}`); }
		if (g.boss === uid) g.boss = g.members[0];
		save(); return send(`🚪 طلعت من "${g.name}"${g.boss !== uid ? `، الزعيم الجديد: ${nm(g.boss)}` : ""}`);
	}
	if (/^(ايداع|إيداع|حط|deposit)$/.test(sub)) {
		const a = num(args[1]); if (!(a > 0)) return send("✍️ .عصابة ايداع <مبلغ>");
		if ((await money()) < a) return send("💸 ما معك");
		await C.decreaseMoney(uid, a); g.vault += a; save();
		return send(`💰 حطيت ${fmt(a)} لولو بخزنة "${g.name}" (صارت ${fmt(g.vault)} لولو)`);
	}
	if (/^(سحب|withdraw)$/.test(sub)) {
		if (g.boss !== uid) return send("⛔ الزعيم بس");
		const a = num(args[1]), to = target || uid;
		if (!(a > 0) || a > g.vault) return send(`✍️ .عصابة سحب <مبلغ> @عضو (بالخزنة ${fmt(g.vault)} لولو)`);
		if (!g.members.includes(to)) return send("🏴 هاد مش من العصابة");
		g.vault -= a; save(); await C.increaseMoney(to, a);
		return send(`💸 ${fmt(a)} لولو من الخزنة لـ ${nm(to)} (ضل ${fmt(g.vault)} لولو)`);
	}
	if (/^(طرد|kick)$/.test(sub)) {
		if (g.boss !== uid) return send("⛔ الزعيم بس");
		if (!target || target === uid || !g.members.includes(target)) return send("✍️ .عصابة طرد @عضو");
		g.members = g.members.filter((m) => m !== target); save();
		return send(`👢 ${nm(target)} انطرد من "${g.name}"`);
	}
	if (/^(حرب|هجوم|war)$/.test(sub)) {
		if (g.boss !== uid) return send("⛔ الزعيم بس بيعلن الحرب");
		const e = byName(rest); if (!e || e[0] === gid) return send(`✍️ .عصابة حرب <اسم>\nالعصابات: ${Object.values(T.gangs).filter((x) => x !== g).map((x) => x.name).join("، ") || "ما في غيركم"}`);
		const left = g.lastWar + WAR_CD - Date.now();
		if (left > 0) return send(`⏳ جماعتك لسا تعبانين، الحرب الجاية بعد ${Math.ceil(left / 36e5)} ساعة`);
		const E = e[1], pow = (x) => x.members.length * 120 + Math.sqrt(x.vault) * 4 + Math.random() * 600;
		const a = pow(g), b = pow(E), win = a >= b ? g : E, lose = win === g ? E : g;
		const loot = Math.min(20000, Math.floor(lose.vault * 0.15));
		lose.vault -= loot; win.vault += loot; win.wins++; lose.losses++; g.lastWar = Date.now(); save();
		return send(`⚔️ حرب: "${g.name}" ضد "${E.name}"\n━━━━━━━━━━━━\n💪 ${Math.round(a)} ضد ${Math.round(b)}\n🏆 ربحت "${win.name}"${loot ? ` وسرقت ${fmt(loot)} لولو من خزنة "${lose.name}"` : ""}\n📊 ${win.name}: ${win.wins} فوز | ${lose.name}: ${lose.losses} خسارة`);
	}
	if (mine) return send(`🏴 عصابة "${g.name}"\n━━━━━━━━━━━━\n👑 الزعيم: ${nm(g.boss)}\n👥 (${g.members.length}/${MAXM}): ${g.members.map(nm).join("، ")}\n💰 الخزنة: ${fmt(g.vault)} لولو\n⚔️ ${g.wins} فوز | ${g.losses} خسارة\n━━━━━━━━━━━━\n✍️ ايداع | سحب | حرب <اسم> | طرد @ | طلع`);
	const all = Object.values(T.gangs).sort((x, y) => y.wins - x.wins || y.vault - x.vault);
	return send(all.length ? `🏴 عصابات المجموعة\n━━━━━━━━━━━━\n${all.map((x, i) => `${i + 1}. ${x.name} — 👥${x.members.length} 💰${fmt(x.vault)} لولو ⚔️${x.wins}`).join("\n")}\n━━━━━━━━━━━━\n✍️ .عصابة انضم <اسم> | انشاء <اسم> (${fmt(COST)} لولو)` : `🏴 ما في عصابات لسا\n✍️ .عصابة انشاء <اسم> — ${fmt(COST)} لولو`);
};
