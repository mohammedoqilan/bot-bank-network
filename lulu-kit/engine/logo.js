"use strict";
// شعار كل فرع: data/logos/<code>.png (512×512). مكان الهلال على البطاقات.
const fs = require("fs");
const path = require("path");
const { createCanvas, Image } = require(process.env.CANVAS_PATH || "canvas");
const DIR = path.join(process.env.BANK_DATA || path.join(__dirname, "..", "data"), "logos");
const cache = new Map();
const file = (bank) => path.join(DIR, String(bank.code).replace(/\D/g, "") + ".png");

function get(bank) {
	const f = file(bank);
	let st; try { st = fs.statSync(f); } catch (e) { return null; }
	const c = cache.get(f);
	if (c && c.m === st.mtimeMs) return c.img;
	const img = new Image(); img.src = fs.readFileSync(f);
	cache.set(f, { m: st.mtimeMs, img });
	return img;
}
// صورة → مربع 512 (قص من النص)، PNG. بيرمي إذا مش صورة.
function set(bank, buf) {
	if (!Buffer.isBuffer(buf) || buf.length < 100 || buf.length > 3e6) throw Object.assign(new Error("BAD_IMAGE"), { code: "BAD_IMAGE" });
	const img = new Image();
	try { img.src = buf; } catch (e) { throw Object.assign(new Error("BAD_IMAGE"), { code: "BAD_IMAGE" }); }
	if (!img.width || !img.height) throw Object.assign(new Error("BAD_IMAGE"), { code: "BAD_IMAGE" });
	const s = Math.min(img.width, img.height), cv = createCanvas(512, 512);
	cv.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 512, 512);
	fs.mkdirSync(DIR, { recursive: true });
	fs.writeFileSync(file(bank), cv.toBuffer("image/png"));
	cache.delete(file(bank));
}
function remove(bank) { try { fs.unlinkSync(file(bank)); } catch (e) {} cache.delete(file(bank)); }
module.exports = { get, set, remove };
