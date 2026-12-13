# 🏦 Lulu Network Kit

**A complete, ready-made economy for your Messenger (Mirai) bot:** bank accounts, money, virtual ID cards, a unified level system, daily tasks, jobs, a market, loans and 15 games — drop it in and it works.

It runs **standalone inside your bot** (local mode) with no key at all. If you want your bot to join the **unified network** (same money, level and ID across every member bot), request a key from the developer.

> النسخة العربية الكاملة: [README.md](README.md) — the Arabic README is the full reference (all bot texts are in Arabic).

<p align="center"><img src="docs/id-card.jpg" width="48%"> <img src="docs/balance-card.jpg" width="48%"></p>

## Features
- **Bank:** account numbers, balance, transfers (mention / reply / account number), statements, payment card, PIN.
- **ID card:** virtual in-bot ID (number, photo, birth date, level) — public copy in groups, full copy in DMs, yearly renewal. *Not an official document.*
- **Level:** points for real chatting (not spam), games, jobs and tasks — daily caps and streak bonus.
- **Daily tasks**, **5 jobs** unlocked by level, **market** with shops, auctions and escrow orders, **loans**, **15 games**.
- **Safety breaker:** per-person win rate limits, daily caps, tamper detection.

## Two modes
| | Local (no key) | Unified network (key) |
|---|---|---|
| Bank, ID, level, tasks, games | ✅ | ✅ |
| Where is the money stored? | in your bot (`data/lulu-kit/bank.db`) | network server |
| Shared with other bots | ❌ | ✅ |
| Website, e-mail, invoices, cross-bot linking | ❌ | ✅ |
| Bot owner can mint money | ✅ (own bot only) | ❌ |
| Modified code allowed | ✅ at your own risk | ❌ official builds only |

The **same engine** runs in both modes, so rules and limits never change when you join.

## Install
Requirements: a **Mirai** bot, **Node.js ≥ 22.13** (uses built-in `node:sqlite`), packages `canvas`, `axios`, `qrcode`.

1. Download the latest `lulu-network-kit-vX.Y.Z.zip` from **Releases**.
2. Copy `lulu-kit/` into the bot root and everything in `modules/commands/` into your bot's `modules/commands/`.
3. `npm install qrcode`
4. Remove your old commands with the same names (`بنك`, `لفل`, `مهمات`, the game names…).
5. Edit `lulu-kit/config.json` (bank name, region code/name, colors).
6. Make sure your ID is in `ADMINBOT`, restart. Console shows `[حزمة الشبكة] الوضع المحلي …`.
7. DM the bot: `.بنك تسجيل`

⚠️ Do not modify kit files (other than `config.json`) if you plan to join the network — the server only accepts official builds.

## Joining the unified network
1. Install the **Wasel** app: [Google Play](https://play.google.com/store/apps/details?id=com.codorix.wasel) or [codorix.net/wasel](https://codorix.net/wasel)
2. Contact the developer: [codorix.com/u/100923268933260](https://codorix.com/u/100923268933260)
3. In your bot: `.بنك انضمام`

Conditions: you own the bot (`ADMINBOT`), the bot is really running (**at least 48 h** of heartbeats after the request), and the build is official. On approval the key is delivered automatically; **levels migrate (capped at 20), money does not**.

## Security model
The **server decides money and levels**, the bot only reports events ("X won a game", "X sent N counted messages"). Official builds are fingerprinted (SHA-256 over all kit files) and signed with an Ed25519 key that never leaves the server; modified builds cannot connect. A safety breaker freezes a key on suspicious activity (huge amounts, forbidden commands, inhuman win rates) and notifies the bot owner.

## Privacy
Local mode sends nothing. Network mode sends user IDs/names, message **counts** (never message content), bank commands and registration answers, and the ID photo.

## License
See [LICENSE](LICENSE): free to use in your bot; modifications allowed in local mode; redistribution of modified versions under the "Lulu Network" name, selling, or removing credits is not allowed.
