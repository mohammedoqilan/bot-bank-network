"use strict";
// صور البطاقات v2: ست عضويات بمعادن مختلفة، زخرفة، لمعة، شريحة معدنية، أرقام نافرة، حلقة مستوى.
// 1080×680 (ضعف 540×340)
const path = require("path");
const { createCanvas, registerFont } = require(process.env.CANVAS_PATH || "canvas");
const U = require("./util");

const F = path.join(__dirname, "..", "fonts");
registerFont(path.join(F, "ReemKufi.ttf"), { family: "Kufi" });
registerFont(path.join(F, "IBMPlexSansArabic-Regular.ttf"), { family: "Plex" });
registerFont(path.join(F, "IBMPlexSansArabic-SemiBold.ttf"), { family: "Plex", weight: "bold" });
registerFont(path.join(F, "IBMPlexMono-Medium.ttf"), { family: "PlexMono" });

const W = 1080, H = 680, R = 44;
const noEmoji = (t) => String(t || "").replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "").replace(/\s+/g, " ").trim();

// لوحة ألوان كل عضوية: خلفية (ثلاث درجات)، معدن (للنصوص البارزة والشريحة)، توهّج، نص
const T = {
	bronze:   { name: "برونزية", bg: ["#2A140B", "#5A2E1A", "#8C4A2F"], metal: ["#F3C29F", "#B86B43", "#F7D3B8"], glow: "#FF9E6B", fg: "#FFF1E8", soft: "#E9BFA6", stars: 1 },
	silver:   { name: "فضية",    bg: ["#15181D", "#343A44", "#5D6672"], metal: ["#FFFFFF", "#9AA3AE", "#E9EDF2"], glow: "#C9D6E6", fg: "#F7F9FC", soft: "#C3CAD3", stars: 2 },
	gold:     { name: "ذهبية",   bg: ["#1C1405", "#4A360C", "#86651C"], metal: ["#FFE9A8", "#C9962E", "#FFF4CF"], glow: "#FFD15C", fg: "#FFF8E6", soft: "#E8D2A0", stars: 3 },
	platinum: { name: "بلاتينية", bg: ["#0E171C", "#24404C", "#4C7280"], metal: ["#F2FBFF", "#9CC3D2", "#FFFFFF"], glow: "#A8E6FF", fg: "#F4FBFF", soft: "#B9D8E3", stars: 4 },
	diamond:  { name: "ماسية",   bg: ["#070A24", "#18206A", "#3A2C8F"], metal: ["#B6F3FF", "#7E8BFF", "#FFC2F5"], glow: "#7FE7FF", fg: "#F3F6FF", soft: "#BFC6F5", stars: 5, holo: true },
	obsidian: { name: "أسطورية", bg: ["#030303", "#0F0A16", "#1C1028"], metal: ["#E6C7FF", "#9D4EDD", "#FFD6F2"], glow: "#B05CFF", fg: "#F7F0FF", soft: "#BDA6D6", stars: 6, holo: true },
	// ستايلات المتجر (بتغيّر الألوان بس، والعضوية ونجومها بيضلّوا حسب الرصيد)
	fire:     { bg: ["#140302", "#5C0E04", "#C2410C"], metal: ["#FFE29A", "#FF7A1A", "#FFF3C4"], glow: "#FF5A1F", fg: "#FFF4EA", soft: "#FFC9A3", holo: true },
	galaxy:   { bg: ["#05020F", "#1B0B3A", "#3B1670"], metal: ["#C9B8FF", "#7C5CFF", "#7FF3FF"], glow: "#8A5CFF", fg: "#F2EEFF", soft: "#BBAEE8", holo: true },
	royal:    { bg: ["#0B0618", "#2A0E4A", "#4B1C6E"], metal: ["#FFE7A3", "#D4A62A", "#FFF6D6"], glow: "#F5C84C", fg: "#FFF8E8", soft: "#E2CFA0" },
	ocean:    { bg: ["#021018", "#053B52", "#0B7A8F"], metal: ["#C8FBFF", "#38C6D9", "#EFFFFF"], glow: "#4FE3F0", fg: "#EFFFFF", soft: "#A6E3EA" },
	sakura:   { bg: ["#1A0811", "#5A1C3A", "#B54A7A"], metal: ["#FFE1EE", "#F48FB8", "#FFF4F9"], glow: "#FF9CC8", fg: "#FFF4F8", soft: "#F4BFD5" },
	// ستايلات المواسم (بتنباع بفترة محدودة)
	snow:     { bg: ["#06121C", "#12354D", "#4F86AD"], metal: ["#FFFFFF", "#A9D6F5", "#EAF7FF"], glow: "#BFE8FF", fg: "#F4FBFF", soft: "#B7D6EA", holo: true },
	newyear:  { bg: ["#05030A", "#151030", "#2D1B5E"], metal: ["#FFF0B8", "#E5B93A", "#FFFFFF"], glow: "#FFD84C", fg: "#FFF9E5", soft: "#E8D9A6", holo: true },
	ramadan:  { bg: ["#02110A", "#0A3D26", "#17714A"], metal: ["#FFE7A3", "#D4A62A", "#FFF6D6"], glow: "#F5C84C", fg: "#F1FFF6", soft: "#B5E4C9" },
	eid:      { bg: ["#0A1A12", "#134D33", "#C99A2E"], metal: ["#FFF3C4", "#E0AE3A", "#FFFFFF"], glow: "#FFD15C", fg: "#FFFBEF", soft: "#EAD9A2", holo: true },
};
const SKINS = { fire: "نار", galaxy: "مجرّة", royal: "ملكي", ocean: "بحر", sakura: "ساكورا", snow: "ثلج", newyear: "رأس السنة", ramadan: "رمضان", eid: "العيد" };
const pal = (k, skin) => { const t = T[k] || T.bronze; return skin && T[skin] && SKINS[skin] ? { ...T[skin], name: t.name, stars: t.stars } : t; };

function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function metalGrad(c, x0, y0, x1, y1, m) { const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, m[0]); g.addColorStop(0.45, m[1]); g.addColorStop(0.7, m[2]); g.addColorStop(1, m[1]); return g; }

function background(p) {
	const cv = createCanvas(W, H), c = cv.getContext("2d");
	c.save(); roundRect(c, 0, 0, W, H, R); c.clip();
	// تدرّج أساسي قطري
	const g = c.createLinearGradient(0, H, W, 0); g.addColorStop(0, p.bg[0]); g.addColorStop(0.55, p.bg[1]); g.addColorStop(1, p.bg[2]);
	c.fillStyle = g; c.fillRect(0, 0, W, H);
	// توهّجات
	for (const [x, y, r, a] of [[W * 0.85, H * 0.1, 420, 0.35], [W * 0.1, H * 1.05, 380, 0.22]]) {
		const rg = c.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, hexA(p.glow, a)); rg.addColorStop(1, hexA(p.glow, 0));
		c.fillStyle = rg; c.fillRect(0, 0, W, H);
	}
	// زخرفة guilloche: موجات متداخلة
	c.lineWidth = 1.2;
	for (let k = 0; k < 26; k++) {
		c.strokeStyle = hexA(p.metal[0], 0.05 + (k % 3) * 0.012);
		c.beginPath();
		for (let x = -10; x <= W + 10; x += 8) {
			const y = H * 0.62 + Math.sin(x / 70 + k * 0.42) * (38 + k * 3) + Math.cos(x / 160 - k * 0.2) * 22 - k * 6;
			x === -10 ? c.moveTo(x, y) : c.lineTo(x, y);
		}
		c.stroke();
	}
	// هولوغرام للعضويات العالية
	if (p.holo) {
		const hg = c.createLinearGradient(W * 0.35, 0, W * 0.75, H);
		["#00F0FF", "#7A5CFF", "#FF5CE1", "#FFD15C", "#00F0FF"].forEach((col, i, a) => hg.addColorStop(i / (a.length - 1), hexA(col, 0.16)));
		c.globalCompositeOperation = "screen"; c.fillStyle = hg;
		c.beginPath(); c.moveTo(W * 0.42, 0); c.lineTo(W * 0.62, 0); c.lineTo(W * 0.38, H); c.lineTo(W * 0.18, H); c.closePath(); c.fill();
		c.globalCompositeOperation = "source-over";
	}
	// لمعة معدنية قطرية
	const sh = c.createLinearGradient(0, 0, W, H); sh.addColorStop(0.3, "rgba(255,255,255,0)"); sh.addColorStop(0.42, "rgba(255,255,255,0.10)"); sh.addColorStop(0.5, "rgba(255,255,255,0)");
	c.fillStyle = sh; c.fillRect(0, 0, W, H);
	c.restore();
	// إطار رفيع معدني
	c.lineWidth = 3; c.strokeStyle = metalGrad(c, 0, 0, W, H, p.metal); c.globalAlpha = 0.55; roundRect(c, 1.5, 1.5, W - 3, H - 3, R); c.stroke(); c.globalAlpha = 1;
	return { cv, c };
}
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }

// نص معدني نافر: ظل غامق تحت + لمعة فوق + تدرّج معدني
function emboss(c, text, x, y, font, p, align = "left", dir = "ltr") {
	c.font = font; c.textAlign = align; c.direction = dir;
	c.fillStyle = "rgba(0,0,0,0.55)"; c.fillText(text, x + 2, y + 3);
	c.fillStyle = "rgba(255,255,255,0.35)"; c.fillText(text, x - 1, y - 1);
	const m = c.measureText(text); const w = m.width;
	const left = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
	c.fillStyle = metalGrad(c, left, y - 40, left + w, y + 10, p.metal); c.fillText(text, x, y);
	c.direction = "ltr";
}
function txt(c, text, x, y, font, color, align = "right", dir = "rtl") { c.font = font; c.fillStyle = color; c.textAlign = align; c.direction = dir; c.fillText(text, x, y); c.direction = "ltr"; }
function fit(c, text, font, size, maxW) { let s = size; do { c.font = font.replace("%", s); s -= 2; } while (c.measureText(text).width > maxW && s > 14); return font.replace("%", s + 2); }

// شعار الشبكة: هلال + نجمة داخل دائرة معدنية
function emblem(c, cx, cy, r, p, logo) {
	if (logo) {
		c.save();
		c.fillStyle = metalGrad(c, cx - r, cy - r, cx + r, cy + r, p.metal); c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
		c.beginPath(); c.arc(cx, cy, r - 5, 0, Math.PI * 2); c.clip();
		c.drawImage(logo, cx - r + 5, cy - r + 5, (r - 5) * 2, (r - 5) * 2);
		c.restore(); return;
	}
	c.save();
	c.fillStyle = metalGrad(c, cx - r, cy - r, cx + r, cy + r, p.metal); c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
	c.fillStyle = p.bg[1]; c.beginPath(); c.arc(cx, cy, r - 5, 0, Math.PI * 2); c.fill();
	c.fillStyle = metalGrad(c, cx - r, cy - r, cx + r, cy + r, p.metal);
	c.beginPath(); c.arc(cx - 4, cy, r * 0.55, 0, Math.PI * 2); c.fill();
	c.fillStyle = p.bg[1]; c.beginPath(); c.arc(cx + r * 0.12, cy - r * 0.08, r * 0.47, 0, Math.PI * 2); c.fill();
	star(c, cx + r * 0.38, cy - r * 0.05, r * 0.2, metalGrad(c, cx, cy - r, cx + r, cy + r, p.metal));
	c.restore();
}
function star(c, x, y, r, fill) {
	c.beginPath();
	for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
	c.closePath(); c.fillStyle = fill; c.fill();
}
// شارة العضوية: كبسولة معدنية فيها نجوم بعدد درجة العضوية
function badge(c, x, y, p) {
	const label = "عضوية " + p.name;
	c.font = "bold 26px Plex"; const tw = c.measureText(label).width;
	const w = tw + 48 + p.stars * 22, h = 54;
	c.fillStyle = metalGrad(c, x, y, x + w, y + h, p.metal); roundRect(c, x, y, w, h, 27); c.fill();
	c.strokeStyle = "rgba(255,255,255,0.6)"; c.lineWidth = 1.5; roundRect(c, x + 1, y + 1, w - 2, h - 2, 26); c.stroke();
	txt(c, label, x + w - 22, y + 37, "bold 26px Plex", p.bg[0]);
	for (let i = 0; i < p.stars; i++) star(c, x + 26 + i * 22, y + 27, 9, p.bg[0]);
	return w;
}
// الشريحة المعدنية
function chip(c, x, y, p) {
	const w = 112, h = 86;
	c.fillStyle = metalGrad(c, x, y, x + w, y + h, p.metal); roundRect(c, x, y, w, h, 16); c.fill();
	c.strokeStyle = hexA("#000000", 0.35); c.lineWidth = 2.2; c.beginPath();
	c.moveTo(x, y + 28); c.lineTo(x + 38, y + 28); c.lineTo(x + 38, y + 58); c.lineTo(x, y + 58);
	c.moveTo(x + w, y + 28); c.lineTo(x + w - 38, y + 28); c.lineTo(x + w - 38, y + 58); c.lineTo(x + w, y + 58);
	c.moveTo(x + 38, y + 43); c.lineTo(x + w - 38, y + 43); c.moveTo(x + w / 2, y); c.lineTo(x + w / 2, y + 28); c.moveTo(x + w / 2, y + 58); c.lineTo(x + w / 2, y + h); c.stroke();
	c.strokeStyle = "rgba(255,255,255,0.5)"; c.lineWidth = 1; roundRect(c, x + 1, y + 1, w - 2, h - 2, 15); c.stroke();
}
function contactless(c, x, y, p) { c.strokeStyle = p.metal[0]; c.lineWidth = 4; c.lineCap = "round"; for (const [r, a] of [[14, 0.55], [26, 0.62], [38, 0.7]]) { c.beginPath(); c.arc(x, y, r, -a, a); c.stroke(); } }
// حلقة المستوى + نسبة التقدّم
function levelRing(c, cx, cy, r, level, pct, p) {
	c.lineWidth = 10; c.strokeStyle = "rgba(255,255,255,0.12)"; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke();
	c.strokeStyle = metalGrad(c, cx - r, cy - r, cx + r, cy + r, p.metal); c.lineCap = "round";
	c.beginPath(); c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.03, Math.min(1, pct))); c.stroke();
	emboss(c, String(level), cx, cy + 14, "bold 40px PlexMono", p, "center");
	txt(c, "المستوى", cx, cy + r + 34, "22px Plex", p.soft, "center");
}

// ── بطاقة الحساب ──
// o: {bankName, branch, tier, number, name, level, levelPct, since, txCount, balance}
function accountCard(o) {
	const p = pal(o.tier, o.skin);
	const { cv, c } = background(p);
	// فوق: اسم البنك يمين + الشعار، الشارة يسار
	emblem(c, W - 96, 98, 40, p, o.logo);
	emboss(c, o.bankName, W - 152, 112, fit(c, o.bankName, "%px Kufi", 58, 480), p, "right", "rtl");
	txt(c, "فرع " + o.branch, W - 152, 152, "24px Plex", p.soft);
	badge(c, 60, 66, p);
	if (o.title) txt(c, "★ " + noEmoji(o.title), 66, 156, "bold 26px Plex", p.metal[0], "left", "rtl");
	// الأسطر الثلاثة
	const rows = [["رقم الحساب", U.fmtAccount(o.number), true], ["الاسم", o.name, false], ["رقم الفرع", o.branch, true]];
	rows.forEach(([label, val, mono], i) => {
		const y = 296 + i * 78;
		txt(c, label, W - 64, y - 4, "24px Plex", p.soft);
		if (mono) emboss(c, val, W - 250, y, "46px PlexMono", p, "right");
		else { c.font = fit(c, val, "bold %px Plex", 44, 560); txt(c, val, W - 250, y, c.font, p.fg); }
	});
	// خط فاصل معدني
	c.fillStyle = metalGrad(c, 60, 0, W - 60, 0, p.metal); c.globalAlpha = 0.35; c.fillRect(250, 548, W - 314, 2); c.globalAlpha = 1;
	// تحت: إحصائيات
	const stat = (label, val, x) => { txt(c, label, x, 600, "22px Plex", p.soft); emboss(c, val, x, 636, "bold 30px PlexMono", p, "right"); };
	stat("عضو منذ", o.since, W - 64); stat("تحويلات", String(o.txCount), W - 330); stat("الرصيد", U.fmt(o.balance), W - 520);
	// حلقة المستوى يسار تحت
	levelRing(c, 140, 520, 62, o.level, o.levelPct, p);
	return cv.toBuffer("image/png");
}

// ── بطاقة الدفع ──
function paymentCard({ logo, skin, bankName, branch, tier, number, masked = true, holder, exp }) {
	const p = pal(tier, skin);
	const { cv, c } = background(p);
	emboss(c, bankName, W - 64, 112, fit(c, bankName, "%px Kufi", 56, 520), p, "right", "rtl");
	if (branch) txt(c, "فرع " + branch, W - 64, 152, "24px Plex", p.soft);
	emblem(c, 104, 96, 40, p, logo);
	txt(c, "عضوية " + p.name, 160, 108, "bold 24px Plex", p.metal[0], "left");
	chip(c, W - 176, 236, p);
	contactless(c, W - 236, 279, p);
	const shown = masked ? number.slice(0, 4) + "  ••••  ••••  ••••  " + number.slice(-3) : U.groupDigits(number).replace(/ /g, "  ");
	emboss(c, shown, 64, 452, fit(c, shown, "%px PlexMono", 54, W - 128), p, "left");
	txt(c, "الاسم", W - 64, 540, "20px Plex", p.soft);
	emboss(c, holder, W - 64, 590, fit(c, holder, "%px PlexMono", 36, 420), p, "right");
	txt(c, "صالحة حتى", W / 2 - 30, 540, "20px Plex", p.soft, "center");
	emboss(c, exp, W / 2 - 30, 590, "36px PlexMono", p, "center");
	emboss(c, "لولو باي", 70, 600, "54px Kufi", p, "left", "rtl");
	return cv.toBuffer("image/png");
}

// صفحة المتجر الرسمي: بطاقات مصغّرة للستايلات مع السعر والرقم
function storeSheet({ bankName, logo, items }) {
	const { Image } = require(process.env.CANVAS_PATH || "canvas");
	const cw = 500, ch = 315, g = 40, cols = 2, rows = Math.ceil(items.length / cols);
	const cv = createCanvas(cols * cw + (cols + 1) * g, 170 + rows * (ch + 110) + g), c = cv.getContext("2d");
	const bgp = T.obsidian;
	const bg = c.createLinearGradient(0, 0, cv.width, cv.height); bg.addColorStop(0, "#0B0714"); bg.addColorStop(1, "#1F1030");
	c.fillStyle = bg; c.fillRect(0, 0, cv.width, cv.height);
	emblem(c, cv.width - 90, 85, 40, bgp, logo);
	emboss(c, "متجر " + bankName, cv.width - 150, 104, "52px Kufi", bgp, "right", "rtl");
	txt(c, "المتجر الرسمي الموثّق · ستايلات البطاقات", cv.width - 150, 144, "24px Plex", bgp.soft);
	items.forEach((it, i) => {
		const x = g + (i % cols) * (cw + g), y = 170 + Math.floor(i / cols) * (ch + 110);
		const img = new Image(); img.src = paymentCard({ skin: it.key, tier: "gold", bankName, branch: "", number: "6000000000000000000", holder: "LULU", exp: "12/29", logo });
		c.drawImage(img, x, y, cw, ch);
		txt(c, `#${it.id}  ${SKINS[it.key] || noEmoji(it.title)}`, x + cw, y + ch + 44, "bold 30px Plex", "#F7F0FF");
		txt(c, U.fmt(it.price) + " لولو", x, y + ch + 44, "bold 30px PlexMono", "#F5D27A", "left", "ltr");
		if (it.owned) txt(c, "● عندك", x + cw, y + ch + 82, "22px Plex", "#7CF2B0");
		else if (it.tag) txt(c, it.tag, x + cw, y + ch + 82, "22px Plex", "#F5B97A");
	});
	return cv.toBuffer("image/png");
}

/** يحوّل صورة البطاقة لـGIF بلمعة ضوء بتعدّي بالقطر (حلقة سلسة). لو صار أي خطأ بيرجع null والمتصل بيبعث الصورة الثابتة. */
let _shineBusy = 0;
function shine(png) {
	if (_shineBusy >= 2) return null;
	_shineBusy++;
	const fs = require("fs"), os = require("os"), path = require("path"), { spawnSync } = require("child_process");
	const { Image } = require(process.env.CANVAS_PATH || "canvas");
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shine-"));
	try {
		const base = new Image(); base.src = png;
		const w = 560, h = Math.round((base.height * w) / base.width), N = 20;
		const cv = createCanvas(w, h), c = cv.getContext("2d");
		for (let i = 0; i < N; i++) {
			c.globalCompositeOperation = "source-over"; c.clearRect(0, 0, w, h); c.drawImage(base, 0, 0, w, h);
			const t = i / N, cx = -0.35 * w + t * 1.7 * w, bw = w * 0.16; // لمعة مائلة
			c.save(); c.globalCompositeOperation = "source-atop";
			const g = c.createLinearGradient(cx - bw, 0, cx + bw, h * 0.5);
			g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,0.42)"); g.addColorStop(1, "rgba(255,255,255,0)");
			c.fillStyle = g; c.fillRect(0, 0, w, h); c.restore();
			fs.writeFileSync(path.join(dir, `f${String(i).padStart(2, "0")}.png`), cv.toBuffer("image/png"));
		}
		const out = path.join(dir, "o.gif");
		const r = spawnSync("ffmpeg", ["-v", "error", "-framerate", "14", "-i", path.join(dir, "f%02d.png"), "-filter_complex", "[0:v]split[a][b];[b]palettegen=reserve_transparent=1:stats_mode=full[p];[a][p]paletteuse=dither=bayer:bayer_scale=3:alpha_threshold=128", "-loop", "0", "-y", out], { timeout: 20000 });
		if (r.status !== 0) return null;
		const buf = fs.readFileSync(out); return buf.length < 6e6 ? buf : null;
	} catch (e) { return null; } finally { _shineBusy--; try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
}
module.exports = { shine, accountCard, paymentCard, storeSheet, SKINS, TIERS_PALETTE: T };

// ── قسيمة الرصيد (.بنكي رصيدي) ──
// o: {bankName, tier, name, balance, hold, inDay, outDay, nextName, nextNeed, nextPct, rows:[{amount,label,when}]}
function balanceSlip(o) {
	const p = pal(o.tier, o.skin);
	const { cv, c } = background(p);
	emblem(c, W - 96, 92, 36, p, o.logo);
	emboss(c, o.bankName, W - 146, 106, fit(c, o.bankName, "%px Kufi", 50, 420), p, "right", "rtl");
	badge(c, 60, 62, p);
	txt(c, o.name, W - 146, 146, "24px Plex", p.soft);
	// الرصيد الكبير
	txt(c, "الرصيد المتاح", W - 64, 232, "26px Plex", p.soft);
	const big = U.fmt(o.balance - (o.hold || 0));
	emboss(c, big, W - 64, 316, fit(c, big, "bold %px PlexMono", 84, 640), p, "right");
	txt(c, "لولو", W - 80 - c.measureText(big).width - 20, 312, "bold 34px Plex", p.metal[0]);
	if (o.hold) txt(c, `محجوز ${U.fmt(o.hold)}`, W - 64, 356, "24px Plex", p.soft);
	// آخر 24 ساعة: داخل / طالع (يسار، صندوقين فوق بعض)
	const box = (y, label, val, col) => {
		c.fillStyle = "rgba(0,0,0,0.28)"; roundRect(c, 60, y, 330, 70, 18); c.fill();
		c.strokeStyle = hexA(p.metal[0], 0.25); c.lineWidth = 1.5; roundRect(c, 60, y, 330, 70, 18); c.stroke();
		txt(c, label, 370, y + 44, "21px Plex", p.soft);
		txt(c, val, 82, y + 47, "bold 30px PlexMono", col, "left", "ltr");
	};
	box(206, "دخل ٢٤ ساعة", "+" + U.fmt(o.inDay), "#7CF2B0");
	box(288, "طلع ٢٤ ساعة", "-" + U.fmt(o.outDay), "#FF9A9A");
	// شريط العضوية الجاية
	const by = 410;
	if (o.nextName) {
		txt(c, `باقي ${U.fmt(o.nextNeed)} لولو للعضوية ${o.nextName}`, W - 64, by, "26px Plex", p.fg);
	} else txt(c, "وصلت لأعلى عضوية 👑", W - 64, by, "bold 26px Plex", p.fg);
	c.fillStyle = "rgba(255,255,255,0.12)"; roundRect(c, 64, by + 22, W - 128, 18, 9); c.fill();
	c.fillStyle = metalGrad(c, 64, 0, W - 64, 0, p.metal); roundRect(c, W - 64 - Math.max(18, (W - 128) * Math.min(1, o.nextName ? o.nextPct : 1)), by + 22, Math.max(18, (W - 128) * Math.min(1, o.nextName ? o.nextPct : 1)), 18, 9); c.fill();
	// آخر 3 عمليات
	(o.rows || []).slice(0, 3).forEach((r, i) => {
		const y = 520 + i * 48;
		txt(c, r.label, W - 64, y, "26px Plex", p.fg);
		txt(c, r.when, W / 2, y, "22px PlexMono", p.soft, "center", "ltr");
		txt(c, (r.amount > 0 ? "+" : "") + U.fmt(r.amount), 64, y, "bold 30px PlexMono", r.amount > 0 ? "#7CF2B0" : "#FF9A9A", "left", "ltr");
	});
	if (!(o.rows || []).length) txt(c, "ما في عمليات لسا", W / 2, 560, "26px Plex", p.soft, "center");
	return cv.toBuffer("image/png");
}
module.exports.balanceSlip = balanceSlip;
