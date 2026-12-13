"use strict";
// قاعدة البيانات (SQLite، عملية وحدة بتكتب → ما في سباق على الرصيد)
// والدفتر: post() هي الطريق الوحيد اللي بيغيّر أي رصيد.
const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const U = require("./util");

const FILE = process.env.BANK_DB || path.join(U.DATA, "bank.db");
const db = new DatabaseSync(FILE);
db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
try { require("fs").chmodSync(FILE, 0o600); } catch (e) {}

db.exec(`
CREATE TABLE IF NOT EXISTS banks (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  color1 TEXT DEFAULT '#2A1638', color2 TEXT DEFAULT '#F0C2A8',
  key_id TEXT UNIQUE, secret_enc TEXT, status TEXT NOT NULL DEFAULT 'beta',
  fee_bp INTEGER NOT NULL DEFAULT 0, fee_min INTEGER NOT NULL DEFAULT 0, fee_max INTEGER NOT NULL DEFAULT 0,
  prize_budget INTEGER NOT NULL DEFAULT 50000, cmd TEXT NOT NULL DEFAULT 'بنك',
  created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, first_name TEXT, last_name TEXT, latin_name TEXT,
  email TEXT UNIQUE, pass_hash TEXT, pin_hash TEXT, pin_fail INTEGER DEFAULT 0, pin_lock INTEGER DEFAULT 0,
  login_fail INTEGER DEFAULT 0, login_lock INTEGER DEFAULT 0,
  home_bank INTEGER REFERENCES banks(id), wasel_otp INTEGER DEFAULT 0, xp INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS identities (
  id INTEGER PRIMARY KEY, bank_id INTEGER NOT NULL REFERENCES banks(id), platform TEXT NOT NULL, uid TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id), name TEXT, last_thread TEXT, last_seen INTEGER,
  is_home INTEGER DEFAULT 0, daily_cap INTEGER DEFAULT 5000, tester INTEGER DEFAULT 0, admin INTEGER DEFAULT 0,
  created INTEGER NOT NULL, UNIQUE(bank_id, platform, uid));
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY, number TEXT UNIQUE NOT NULL, user_id INTEGER REFERENCES users(id),
  bank_id INTEGER REFERENCES banks(id), type TEXT NOT NULL, sys TEXT,
  balance INTEGER NOT NULL DEFAULT 0, hold INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active', created INTEGER NOT NULL,
  CHECK (type = 'system' OR balance >= 0), CHECK (hold >= 0));
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY, ref TEXT UNIQUE NOT NULL, type TEXT NOT NULL, amount INTEGER NOT NULL, fee INTEGER NOT NULL DEFAULT 0,
  bank_id INTEGER, idem TEXT, meta TEXT, created INTEGER NOT NULL, UNIQUE(bank_id, idem));
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY, tx_id INTEGER NOT NULL REFERENCES transactions(id), account_id INTEGER NOT NULL REFERENCES accounts(id),
  amount INTEGER NOT NULL, balance_after INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS entries_acc ON entries(account_id, created);
CREATE TABLE IF NOT EXISTS cards (
  id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), number_enc TEXT NOT NULL, number_hash TEXT UNIQUE NOT NULL,
  last4 TEXT NOT NULL, holder TEXT NOT NULL, exp TEXT NOT NULL, cvv_hash TEXT NOT NULL, cvv_enc TEXT,
  status TEXT NOT NULL DEFAULT 'active', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tokens (
  hash TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT, expires INTEGER NOT NULL, used INTEGER DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS intents (
  id INTEGER PRIMARY KEY, public_id TEXT UNIQUE NOT NULL, payee_account INTEGER NOT NULL REFERENCES accounts(id), bank_id INTEGER,
  amount INTEGER NOT NULL, description TEXT, status TEXT NOT NULL DEFAULT 'pending', payer_user INTEGER, card_id INTEGER,
  code_hash TEXT, code_tries INTEGER DEFAULT 0, via TEXT, tx_id INTEGER, expires INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY, bank_id INTEGER NOT NULL, platform TEXT NOT NULL, uid TEXT NOT NULL, thread TEXT, text TEXT, created INTEGER NOT NULL, sent INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS nonces (bank_id INTEGER, nonce TEXT, at INTEGER, PRIMARY KEY(bank_id, nonce));
CREATE TABLE IF NOT EXISTS counters (k TEXT PRIMARY KEY, v INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, actor TEXT, action TEXT, detail TEXT, created INTEGER NOT NULL);
`);

try { db.exec("ALTER TABLE users ADD COLUMN birth TEXT"); } catch (e) {}
try { db.exec("ALTER TABLE outbox ADD COLUMN listen TEXT"); } catch (e) {} // 13/12: رسالة من السيرفر بتفتح جلسة أسئلة (البوت بيكمّل لما الشخص يرد) // 13/12: تاريخ الميلاد (اختياري، من تسجيل المحادثة)
const q = (sql) => db.prepare(sql);
const now = () => Date.now();
const audit = (actor, action, detail) => q("INSERT INTO audit (actor, action, detail, created) VALUES (?, ?, ?, ?)").run(String(actor), action, JSON.stringify(detail || {}), now());

let depth = 0;
function tx(fn) {
	if (depth) return fn();
	db.exec("BEGIN IMMEDIATE"); depth++;
	try { const r = fn(); depth--; db.exec("COMMIT"); return r; }
	catch (e) { depth--; try { db.exec("ROLLBACK"); } catch (x) {} throw e; }
}

// عدّاد يومي (حدود صرف، ميزانية جوائز، مكافأة يومية)
function counter(k, add = 0) {
	if (add) q("INSERT INTO counters (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = v + excluded.v").run(k, add);
	const r = q("SELECT v FROM counters WHERE k=?").get(k);
	return r ? Number(r.v) : 0;
}

class BankError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

// ── حسابات النظام ──
function sysAccount(name) {
	let a = q("SELECT * FROM accounts WHERE type='system' AND sys=?").get(name);
	if (!a) {
		q("INSERT INTO accounts (number, type, sys, created) VALUES (?, 'system', ?, ?)").run("SYS-" + name, name, now());
		a = q("SELECT * FROM accounts WHERE type='system' AND sys=?").get(name);
	}
	return a;
}
function revenueAccount(bankId) {
	let a = q("SELECT * FROM accounts WHERE type='bank_revenue' AND bank_id=?").get(bankId);
	if (!a) {
		q("INSERT INTO accounts (number, bank_id, type, created) VALUES (?, ?, 'bank_revenue', ?)").run("REV-" + bankId, bankId, now());
		a = q("SELECT * FROM accounts WHERE type='bank_revenue' AND bank_id=?").get(bankId);
	}
	return a;
}

// ── القيد: كل حركة مال من هون بس ──
// lines: [{account: id, amount: +دائن/-مدين}] ومجموعها لازم صفر
function post({ type, bankId = null, idem = null, lines, meta = {} }) {
	return tx(() => {
		if (idem) {
			const old = q("SELECT * FROM transactions WHERE bank_id IS ? AND idem=?").get(bankId, idem);
			if (old) return { ...old, replay: true };
		}
		const clean = lines.filter((l) => l.amount);
		if (!clean.length) throw new BankError("EMPTY");
		if (clean.some((l) => !Number.isSafeInteger(l.amount))) throw new BankError("BAD_AMOUNT");
		if (clean.reduce((s, l) => s + l.amount, 0) !== 0) throw new BankError("UNBALANCED");
		const amount = clean.filter((l) => l.amount > 0).reduce((s, l) => s + l.amount, 0);
		const ref = "TX-" + U.day().replace(/-/g, "") + "-" + U.randDigits(6);
		const t = now();
		const info = q("INSERT INTO transactions (ref, type, amount, fee, bank_id, idem, meta, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
			.run(ref, type, amount, Number(meta.fee) || 0, bankId, idem, JSON.stringify(meta), t);
		const txId = Number(info.lastInsertRowid);
		for (const l of clean) {
			const a = q("SELECT * FROM accounts WHERE id=?").get(l.account);
			if (!a) throw new BankError("NO_ACCOUNT");
			if (a.status !== "active") throw new BankError("ACCOUNT_FROZEN");
			const after = Number(a.balance) + l.amount;
			if (a.type !== "system" && after - Number(a.hold) < 0) throw new BankError("INSUFFICIENT_FUNDS");
			q("UPDATE accounts SET balance=? WHERE id=?").run(after, a.id);
			q("INSERT INTO entries (tx_id, account_id, amount, balance_after, created) VALUES (?, ?, ?, ?, ?)").run(txId, a.id, l.amount, after, t);
		}
		return q("SELECT * FROM transactions WHERE id=?").get(txId);
	});
}

// فحص الدفتر: مجموع كل القيود صفر، ورصيد كل حساب = مجموع قيوده
function reconcile() {
	const total = Number(q("SELECT COALESCE(SUM(amount),0) s FROM entries").get().s);
	const bad = q("SELECT a.id, a.number, a.balance, COALESCE(SUM(e.amount),0) s FROM accounts a LEFT JOIN entries e ON e.account_id=a.id GROUP BY a.id HAVING a.balance != s").all();
	const neg = q("SELECT COUNT(*) n FROM accounts WHERE type!='system' AND balance < 0").get().n;
	return { ok: total === 0 && !bad.length && !Number(neg), total, bad, negative: Number(neg) };
}

module.exports = { db, q, tx, now, audit, counter, post, reconcile, sysAccount, revenueAccount, BankError, FILE };
