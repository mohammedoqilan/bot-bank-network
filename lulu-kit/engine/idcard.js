"use strict";
// 13/12: رسم بطاقة الهوية (وجه/ضهر/مؤقتة). لون ثابت من صاحب البوت، زوايا مدوّرة متل باقي البطاقات.
// مكتوب عليها دايماً إنها افتراضية، وتصميمها بعيد عن الهويات الرسمية (بلا أعلام ولا شعارات دول).
const fs = require("fs");
const path = require("path");
const QR = require(process.env.QRCODE_PATH || "qrcode");
const { createCanvas, registerFont, Image } = require(process.env.CANVAS_PATH || "canvas");
const F = path.join(__dirname, "..", "fonts");
try { registerFont(path.join(F, "ReemKufi.ttf"), { family: "Kufi" }); registerFont(path.join(F, "IBMPlexSansArabic-Regular.ttf"), { family: "Plex" }); registerFont(path.join(F, "IBMPlexSansArabic-SemiBold.ttf"), { family: "Plex", weight: "bold" }); registerFont(path.join(F, "IBMPlexMono-Medium.ttf"), { family: "PlexMono" }); } catch (e) {}

const W = 1080, H = 680, R = 44;
const FRAMES = [[50, "ماسية", ["#E8FBFF", "#7FE7FF", "#B9F3FF"]], [25, "ذهبية", ["#FFF1C1", "#E0B44E", "#F5D27A"]], [10, "فضية", ["#FFFFFF", "#B8C0CC", "#E6EAF0"]], [0, "", null]];
const frameOf = (lvl) => FRAMES.find(([min]) => (lvl || 0) >= min);

const rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
function t(c, s, x, y, font, col, al = "right", dir = "rtl") { c.font = font; c.fillStyle = col; c.textAlign = al; c.direction = dir; c.fillText(String(s), x, y); c.direction = "ltr"; }
function fit(c, s, font, size, maxW) { let z = size; do { c.font = font.replace("%", z); z -= 2; } while (c.measureText(String(s)).width > maxW && z > 14); return font.replace("%", z + 2); }
function hexA(hex, a) { const n = parseInt(String(hex).slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
function lum(hex) { const n = parseInt(String(hex).slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; }

function pal(region) {
	const bg = region.color || "#2A1638", acc = region.accent || "#F0C2A8", light = lum(bg) > 0.6;
	return { bg, acc, ink: light ? "#1B1B1F" : "#FFFFFF", soft: light ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.62)", band: light ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.06)", box: light ? "rgba(0,0,0,0.07)" : "rgba(0,0,0,0.28)" };
}
function base(p, level) {
	const cv = createCanvas(W, H), c = cv.getContext("2d");
	c.save(); rr(c, 0, 0, W, H, R); c.clip();
	c.fillStyle = p.bg; c.fillRect(0, 0, W, H);
	c.strokeStyle = hexA(p.acc, 0.07); c.lineWidth = 1.2;
	for (let i = 0; i < 26; i++) { c.beginPath(); c.arc(W * 0.18, H * 1.05, 90 + i * 34, 0, Math.PI * 2); c.stroke(); }
	return { cv, c, frame: frameOf(level) };
}
function finish(cv, c, p, frame) {
	c.restore();
	if (frame && frame[2]) {
		const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, frame[2][0]); g.addColorStop(0.45, frame[2][1]); g.addColorStop(0.75, frame[2][2]); g.addColorStop(1, frame[2][1]);
		c.strokeStyle = g; c.lineWidth = 10; rr(c, 5, 5, W - 10, H - 10, R - 4); c.stroke();
	} else { c.strokeStyle = hexA(p.acc, 0.35); c.lineWidth = 2; rr(c, 1, 1, W - 2, H - 2, R); c.stroke(); }
	return cv.toBuffer("image/png");
}
function emblem(c, cx, cy, r, p, region, logo) {
	c.save(); c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.closePath();
	if (logo) { c.clip(); c.drawImage(logo, cx - r, cy - r, r * 2, r * 2); }
	else { c.fillStyle = p.acc; c.fill(); const ch = String(region.name || "ل").replace(/^(إقليم|اقليم)\s*/, "").trim().charAt(0) || "ل"; t(c, ch, cx, cy + r * 0.38, `bold ${Math.round(r * 1.1)}px Kufi`, p.bg, "center"); }
	c.restore();
}
function header(c, p, region, logo, sub) {
	c.fillStyle = p.band; c.fillRect(0, 0, W, 118);
	emblem(c, W - 90, 60, 38, p, region, logo);
	t(c, region.name, W - 148, 58, fit(c, region.name, "bold %px Kufi", 40, 420), p.acc);
	t(c, sub, W - 148, 95, "20px Plex", p.soft);
}
function seal(c, x, y, p, region) {
	c.save(); c.globalAlpha = 0.22; c.strokeStyle = p.acc; c.fillStyle = p.acc; c.lineWidth = 4;
	const s = region.seal || "دائرة", r = 46;
	c.beginPath();
	if (s === "نجمة") { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * 0.5 : r; c.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); } c.closePath(); }
	else if (s === "درع") { c.moveTo(x - r * 0.8, y - r * 0.8); c.lineTo(x + r * 0.8, y - r * 0.8); c.lineTo(x + r * 0.8, y); c.quadraticCurveTo(x + r * 0.7, y + r * 0.7, x, y + r); c.quadraticCurveTo(x - r * 0.7, y + r * 0.7, x - r * 0.8, y); c.closePath(); }
	else if (s === "هلال") { c.arc(x, y, r, Math.PI * 0.25, Math.PI * 1.75); c.arc(x + r * 0.35, y, r * 0.75, Math.PI * 1.6, Math.PI * 0.4, true); c.closePath(); }
	else if (s === "تاج") { c.moveTo(x - r, y + r * 0.5); c.lineTo(x - r, y - r * 0.4); c.lineTo(x - r * 0.5, y + r * 0.05); c.lineTo(x, y - r * 0.6); c.lineTo(x + r * 0.5, y + r * 0.05); c.lineTo(x + r, y - r * 0.4); c.lineTo(x + r, y + r * 0.5); c.closePath(); }
	else { c.arc(x, y, r, 0, Math.PI * 2); c.moveTo(x + r * 0.78, y); c.arc(x, y, r * 0.78, 0, Math.PI * 2); }
	c.stroke();
	t(c, region.code || "", x, y + 11, "bold 30px PlexMono", p.acc, "center", "ltr");
	c.restore();
}
function label(c, p, k, v, x, y, vf = "bold 30px Plex", maxW = 420) { t(c, k, x, y, "20px Plex", p.soft); t(c, v, x, y + 38, fit(c, v, vf.replace(/\d+px/, "%px"), Number((vf.match(/(\d+)px/) || [])[1] || 30), maxW), p.ink); }
function photoBox(c, p, x, y, w, h, photo) {
	c.save(); rr(c, x, y, w, h, 26); c.clip();
	c.fillStyle = hexA(p.acc, 0.18); c.fillRect(x, y, w, h);
	if (photo) c.drawImage(photo, x, y, w, h);
	else { c.fillStyle = hexA(p.acc, 0.55); c.beginPath(); c.arc(x + w / 2, y + h * 0.36, w * 0.25, 0, 7); c.fill(); c.beginPath(); c.ellipse(x + w / 2, y + h * 0.95, w * 0.44, h * 0.3, 0, 0, 7); c.fill(); }
	c.restore(); c.strokeStyle = p.acc; c.lineWidth = 3; rr(c, x, y, w, h, 26); c.stroke();
}
const fmtDate = (ms) => { const d = new Date(ms); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`; };
const loadImg = (fileOrBuf) => { try { const i = new Image(); i.src = Buffer.isBuffer(fileOrBuf) ? fileOrBuf : fs.readFileSync(fileOrBuf); return i.width ? i : null; } catch (e) { return null; } };
const FOOT = "هوية افتراضية — للعب داخل البوتات · ليست وثيقة رسمية";

// الوجه. masked = النسخة العامة (الرقم والميلاد مخفيين)
function front(cz, region, o = {}) {
	const p = pal(region), { cv, c, frame } = base(p, cz.level);
	header(c, p, region, o.logo, `${region.motto ? "«" + region.motto + "» · " : ""}بطاقة هوية${o.masked ? " · نسخة عامة" : ""}`);
	t(c, `${region.code || ""} REGION · ID CARD`, 60, 72, "22px PlexMono", p.soft, "left", "ltr");
	photoBox(c, p, 60, 160, 250, 310, o.photo ? loadImg(o.photo) : null);
	const X = W - 60, f = cz.gender === "f";
	label(c, p, "الاسم", `${cz.first_name} ${cz.last_name}`, X, 170, "bold 40px Plex", 640);
	t(c, cz.latin_name || "", X, 250, fit(c, cz.latin_name || "", "%px PlexMono", 26, 640), p.acc, "right", "ltr");
	label(c, p, "الجنس", cz.gender === "f" ? "أنثى" : cz.gender === "m" ? "ذكر" : "—", X, 290, "bold 30px Plex", 200);
	label(c, p, "تاريخ الميلاد", o.masked ? (cz.birth ? "••/••/••••" : "—") : cz.birth ? cz.birth.split("-").reverse().join("/") : "—", X - 230, 290, "bold 30px PlexMono", 220);
	label(c, p, "الحالة", cz.spouse ? `${f ? "متزوجة" : "متزوج"} من ${cz.spouse}` : f ? "عزباء" : cz.gender === "m" ? "أعزب" : "—", X, 375, "bold 30px Plex", 380);
	label(c, p, "المستوى", `مستوى ${cz.level || 1}${frame && frame[1] ? " · " + frame[1] : ""}`, X - 430, 375, "bold 30px Plex", 240);
	t(c, "رقم الهوية", X, 470, "20px Plex", p.soft);
	const num = o.masked ? cz.number.replace(/^([A-Z]{2}-\d{2})-\d{6}-\d$/, "$1-••••••-•") : cz.number;
	t(c, num, X, 520, "bold 44px PlexMono", p.ink, "right", "ltr");
	label(c, p, "الإصدار", fmtDate(cz.issued), 560, 470, "bold 26px PlexMono", 180);
	label(c, p, "الانتهاء", fmtDate(cz.expires), 380, 470, "bold 26px PlexMono", 180);
	if (cz.expires < Date.now()) { c.save(); c.translate(W / 2, H / 2); c.rotate(-0.18); t(c, "منتهية", 0, 0, "bold 120px Kufi", "rgba(220,40,60,0.45)", "center"); c.restore(); }
	seal(c, 250, 560, p, region);
	c.fillStyle = p.acc; c.fillRect(0, H - 70, W, 70);
	t(c, FOOT, W / 2, H - 26, "bold 24px Plex", p.bg, "center");
	return finish(cv, c, p, frame);
}

function qrDraw(c, text, x, y, size, dark) {
	const m = QR.create(text, { errorCorrectionLevel: "M" }).modules, n = m.size, cell = size / (n + 2);
	c.fillStyle = "#FFFFFF"; rr(c, x, y, size, size, 18); c.fill();
	c.fillStyle = dark;
	for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (m.get(j, i)) c.fillRect(x + cell * (i + 1), y + cell * (j + 1), Math.ceil(cell), Math.ceil(cell));
}
// الضهر (بالخاص بس)
function back(cz, region, o = {}) {
	const p = pal(region), { cv, c, frame } = base(p, cz.level);
	header(c, p, region, o.logo, region.governor ? `الحاكم: ${region.governor}` : "بطاقة هوية");
	qrDraw(c, o.qr || cz.number, 60, 150, 250, p.bg);
	t(c, "امسح للتحقق", 185, 430, "18px Plex", p.soft, "center");
	const X = W - 60;
	label(c, p, "مكان الإصدار", o.issuedAt || "—", X, 150, "bold 30px Plex", 600);
	label(c, p, "المنصات المربوطة", (o.platforms || []).join(" · ") || "—", X, 230, "bold 30px Plex", 600);
	label(c, p, "حساب البنك", o.bankLast4 ? `•••• ${o.bankLast4} — ${o.bankName || ""}` : "ما في حساب لسا", X, 310, "bold 30px Plex", 600);
	label(c, p, "الشارات", (o.badges || []).length ? o.badges.join(" · ") : "—", X, 390, "bold 28px Plex", 600);
	c.fillStyle = p.box; rr(c, 40, 500, W - 80, 110, 16); c.fill();
	t(c, "رمز النقل الرقمي", W - 60, 535, "20px Plex", p.soft);
	const tok = String(o.token || "");
	t(c, tok.length > 46 ? tok.slice(0, 44) + "…" : tok, 60, 545, "24px PlexMono", p.ink, "left", "ltr");
	t(c, "الكامل: .هوية رمز (بالخاص)", 60, 588, "22px Plex", p.soft, "left");
	c.fillStyle = p.acc; c.fillRect(0, H - 50, W, 50);
	t(c, FOOT, W / 2, H - 16, "bold 20px Plex", p.bg, "center");
	return finish(cv, c, p, frame);
}

// بطاقة مؤقتة: ورقة بيضا بسيطة للي ما عنده هوية لسا
function temp(name, until, region) {
	const cv = createCanvas(W, H), c = cv.getContext("2d");
	c.save(); rr(c, 0, 0, W, H, R); c.clip();
	c.fillStyle = "#FBFAF7"; c.fillRect(0, 0, W, H);
	c.strokeStyle = "rgba(0,0,0,0.05)"; for (let y = 140; y < H; y += 46) { c.beginPath(); c.moveTo(40, y); c.lineTo(W - 40, y); c.stroke(); }
	c.fillStyle = region.color || "#2A1638"; c.fillRect(0, 0, W, 16);
	t(c, region.name, W - 60, 90, "bold 40px Kufi", region.color || "#2A1638");
	t(c, "ورقة مؤقتة", 60, 90, "bold 34px Plex", "#B23A48", "left");
	t(c, "الاسم", W - 60, 200, "22px Plex", "#666");
	t(c, name || "—", W - 60, 250, fit(c, name || "—", "bold %px Plex", 44, 900), "#1B1B1F");
	t(c, "صالحة لحد", W - 60, 330, "22px Plex", "#666");
	t(c, fmtDate(until), W - 60, 375, "bold 34px PlexMono", until < Date.now() ? "#B23A48" : "#1B1B1F", "right", "ltr");
	t(c, "طلّع هويتك الحقيقية ببلاش: ابعت .هوية بالخاص", W / 2, 490, "bold 30px Plex", region.color || "#2A1638", "center");
	c.fillStyle = region.accent || "#F0C2A8"; c.fillRect(0, H - 70, W, 70);
	t(c, FOOT, W / 2, H - 26, "bold 24px Plex", region.color || "#2A1638", "center");
	c.restore(); c.strokeStyle = "rgba(0,0,0,0.12)"; c.lineWidth = 2; rr(c, 1, 1, W - 2, H - 2, R); c.stroke();
	return cv.toBuffer("image/png");
}

module.exports = { front, back, temp, frameOf, loadImg };
