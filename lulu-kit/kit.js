"use strict";
// ═════════════════════════════════════════════════════════════════
//  حزمة شبكة لولو — أدوات مشتركة للألعاب (بلا أي ذكاء اصطناعي أو ملفات خارجية)
//  الفلوس كلها بتمر من البنك (محلي أو الشبكة) عن طريق global.luluBank (ملف بنك.js)
// ═════════════════════════════════════════════════════════════════
const fs = require("fs");
const path = require("path");

const DATA = path.join(process.cwd(), "data", "lulu-kit");
fs.mkdirSync(DATA, { recursive: true });
const CFG = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, "config.json"), "utf8")); } catch (e) { return {}; } })();

const TZ = (Number(CFG.timezone_offset_hours) || 3) * 3600e3;
const jo = (ms = Date.now()) => new Date(ms + TZ);
const today = (ms) => jo(ms).toISOString().slice(0, 10);
const plat = () => CFG.platform || "messenger";
function readJson(f, def) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return def; } }
function writeJson(f, v) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v)); fs.renameSync(f + ".tmp", f); } catch (e) {} }
const dataFile = (name) => path.join(DATA, name);

async function isAdmin(api, tid, uid) {
	uid = String(uid);
	if (((global.config && global.config.ADMINBOT) || []).map(String).includes(uid)) return true;
	try { const i = await api.getThreadInfo(tid); return (i.adminIDs || []).some((x) => String(x.id || x) === uid); } catch (e) { return false; }
}
const nameOf1 = (id) => String((global.data && global.data.userName && global.data.userName.get(String(id))) || "");
const first = (n) => String(n || "").split(/\s+/)[0] || "حدا";
const nameOf = (a, b) => nameOf1(b === undefined ? a : b) || (b === undefined ? "" : "حدا");
const groupName = (tid) => { try { return (global.data.threadInfo.get(String(tid)) || {}).threadName || ""; } catch (e) { return ""; } };

// الفلوس: نفس واجهة Currencies بميراي، بس من البنك. اسم الأمر بينعرف من مسار ملفه (السيرفر بيطبّق سقف اللعبة)
function cmdFromStack() {
	const o = Error.stackTraceLimit; Error.stackTraceLimit = 80;
	const st = String(new Error().stack || ""); Error.stackTraceLimit = o;
	const m = st.match(/modules\/commands\/([^/\n:]+?)\.js/);
	return m ? m[1] : "";
}
const LB = () => global.luluBank;
function cur() {
	return {
		getData: async (uid) => { let money = 0; try { money = await LB().balance(String(uid)); } catch (e) {} return { userID: String(uid), money, exp: 0, data: {} }; },
		increaseMoney: async (uid, n) => { const cmd = cmdFromStack(); try { const r = await LB().credit(String(uid), Math.floor(n), cmd); return r.paid > 0; } catch (e) { return false; } },
		decreaseMoney: async (uid, n) => { const cmd = cmdFromStack(); try { await LB().debit(String(uid), Math.floor(n), cmd); return true; } catch (e) { return false; } },
		setData: async () => true,
	};
}
const pay = (uid, n) => cur().increaseMoney(uid, n);
const payIn = (tid, uid, n) => pay(uid, n);

function say(tid, body, mentions, replyTo) {
	const api = global.client && global.client.api; if (!api) return Promise.resolve(null);
	const msg = mentions && mentions.length ? { body, mentions } : body;
	return new Promise((res) => { try { api.sendMessage(msg, String(tid), (e, info) => res(info || null), replyTo); } catch (e) { res(null); } setTimeout(() => res(null), 30000); });
}
function every(name, fn) {
	const k = "__kitTimer_" + name;
	if (global[k]) clearInterval(global[k]);
	global[k] = setInterval(() => { Promise.resolve().then(fn).catch((e) => console.log(`[حزمة الشبكة] ${name}: ${e.message}`)); }, 60e3);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const norm = (s) => String(s || "").replace(/[ً-ٰٟـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").toLowerCase();
const digits = (s) => String(s || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
const rude = () => false; // فلتر الألفاظ: ضيفه إذا عندك واحد
const clean = (t) => !!String(t || "").trim();

// لعبة وحدة بكل مجموعة
const games = () => (global.__kitGames ||= new Map());
const busy = (tid) => games().get(String(tid)) || null;
const lock = (tid, name) => games().set(String(tid), name);
const unlock = (tid, name) => { if (games().get(String(tid)) === name) games().delete(String(tid)); };

// «مستمعين» للرسائل العادية (أجوبة الألعاب). ملف بنك.js بيمرّر كل رسالة إلهم من handleEvent
const claimers = () => (global.__kitClaimers ||= new Map());
function claimer(name, fn) { claimers().set(name, (event) => String(event.senderID) !== String(global.client && global.client.api && global.client.api.getCurrentUserID()) && fn(event)); }
function dispatch(event) { for (const fn of claimers().values()) { try { if (fn(event)) return true; } catch (e) {} } return false; }

const react = (mid, emoji) => { try { global.client.api.setMessageReaction(emoji, mid, () => {}, true); } catch (e) {} };
const take = (a, n) => [...a].sort(() => Math.random() - 0.5).slice(0, n);
const one = (a) => a[Math.floor(Math.random() * a.length)];
const targetOf = (event) => { const id = Object.keys(event.mentions || {})[0]; return id ? String(id) : null; };
function argText(event, args) {
	let t = args.join(" ");
	for (const tag of Object.values(event.mentions || {})) t = t.split(String(tag)).join(" ").split(String(tag).replace(/^@/, "")).join(" ");
	return digits(t.replace(/@\S*/g, " ")).replace(/\s+/g, " ").trim();
}
async function members(api, tid) { try { return ((await api.getThreadInfo(tid)).participantIDs || []).map(String); } catch (e) { return []; } }

const K = { TZ, jo, today, plat, readJson, writeJson, isAdmin, nameOf: nameOf1, first, groupName, cur, say, every, sleep, dataFile, CFG };
module.exports = { ...K, K, claimersMap: claimers, nameOf, pay, payIn, norm, digits, rude, clean, busy, lock, unlock, claimer, dispatch, react, take, one, targetOf, argText, members, cmdFromStack, DATA };
