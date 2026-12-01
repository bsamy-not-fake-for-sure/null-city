# Evaluation study guide by role

Every member must be able to explain the whole project and defend their own part, including a
small live code change (subject, chapters II.1 and VIII). Study the **common base** first, then
your own section. Line numbers refer to `main` on 2026-12-01; re-check them after big edits.

| Login | Role | Modules owned (candidate points) |
|---|---|---|
| `yemirosh` | Technical Lead / Architect & Backend Developer | Complete game, Multiplayer 3+, Real-time, Spectator (7) + single-player story (not a counted module) |
| `mpeskov` | Project Manager / Scrum Master & DevOps | Remote players, Health/backup/recovery, PWA, Advanced search (5) |
| `tmege` | Product Owner & QA / Security Developer | Standard user management, 2FA, GDPR, Game statistics (5) |
| `bsamy` | Frontend Developer, UI/UX & i18n | User interaction, Three languages, Customization, Gamification (5) |

Shared modules (User interaction, Remote players…) have a second name in the README *Modules*
table: that person is the backup for the demo.

---

## 1. Common base (everyone)

### What the project is

- **Single-player story**: `index.html`, `src/app.js`, `src/engine-*.js`. Canvas 2D city, 11
  cyber-security cases, simulated terminal (`src/simulator.mjs`). Works without an account; with
  one, progress is saved through `/api/save`.
- **The club**: `hub.html`, `src/hub.js`. Accounts, profiles, friends, public chat, and a 2–4
  player quiz arena where the server decides scores.
- **Infrastructure**: 3 containers in `compose.yaml`: `nullcity` (app), `smtp-init` (one-shot
  key/certificate job), `smtp` (Mailpit for 2FA and GDPR mails).

```
Browser (Chrome)                      Container "nullcity"                 Container "smtp"
index.html / hub.html  --HTTPS-->  server/app.py (ThreadingHTTPServer) --STARTTLS--> Mailpit
src/*.js (no framework)            |  static allow-list + JSON API              (2FA / GDPR mails)
EventSource /api/events  <--SSE--  |  sqlite3 per-request transaction
                                   v
                          data/nullcity.sqlite3 (WAL) + automatic-backups/
```

### Backend layout (`server/`)

| Module | Contents | Owner |
|---|---|---|
| `app.py` | Entry point, TLS server, routing tables, `Handler` (request parsing, security headers, SSE, static files), `init_db()` | yemirosh |
| `core.py` | Config and limits, `db()`, `write_lock()`, `changed()`, `rate()`, `text()`/`number()`/`password_field()`, `hash_password()`/`verify_password()`, `profile()` | yemirosh |
| `auth.py` | Register, login, login 2FA step, `start_session()`, logout | tmege |
| `twofa.py` | 2FA key and HMAC, challenges, mails, recovery codes, `/api/2fa/*` | tmege |
| `gdpr.py` | Data export, account erasure, confirmation mails | tmege |
| `stats.py` | History, leaderboard, XP, level, rank, badges, daily goal | tmege, yemirosh |
| `users.py` | Profile, avatar, single-player save | tmege, bsamy (profile, avatar); yemirosh (save) |
| `social.py` | Search, friends, chat | bsamy, yemirosh (friends, chat); mpeskov (search) |
| `arena.py` | Matchmaking, rooms, rounds, hint, answers, rematch | yemirosh |
| `mailer.py`, `recovery.py`, `backup.py` | SMTP client, automatic backups, manual backup CLI | tmege, mpeskov |

### One request, end to end

1. `app.py` `Handler.dispatch`: paths outside `/api/` go to `static()`, which only serves an allow-list.
2. `core.rate()`: 300 requests/minute per IP, plus tighter limits per feature.
3. `Handler.body()`: checks `Origin` + the `X-NullCity: 1` header (CSRF defence), JSON type, size ≤ 200 KB.
4. `with core.db() as c`: one connection and one transaction per request, `PRAGMA foreign_keys=ON`.
5. `PUBLIC_ROUTES` (register, login, login 2FA) need no session. Everything else needs `Handler.user()`:
   SHA-256 of the `__Host-nullcity` cookie, looked up in `sessions`.
6. `find_route()` picks the handler from the `ROUTES` table at the top of `app.py`: one line per
   endpoint, `(method, path pattern, module.function)`. Read this table first: it is the API map.
7. After every write, `core.changed()` increments a global revision; each open `/api/events`
   stream (`Handler.events`) wakes up and tells its client to reload the data. Confirmation mails
   (`req.after_commit`) are sent only after the transaction has committed.

Full endpoint list: `docs/API.md`. Schema: `server/schema.sql` (ER diagram in the README).

### Mandatory part (project is rejected if one fails)

| Requirement | Where it lives | Explains it |
|---|---|---|
| Frontend + backend + database | `src/`, `server/`, `server/schema.sql` | yemirosh |
| One-command container deployment | `compose.yaml`, `Dockerfile`, `Makefile` (`make up`) | mpeskov |
| HTTPS for every browser connection | `scripts/generate_cert.py`, `deploy/entrypoint.sh`, TLS at the end of `server/app.py` | mpeskov |
| Secure sign-up/login (salted hash) | `core.hash_password()` (scrypt), `auth.register()`/`auth.login()`, `auth.start_session()` | tmege |
| Validation front and back | Back: `core.text()`, `core.number()`, `core.password_field()`, `users.valid_save()`, `Handler.body()`; front: forms in `hub.html`, `src/hub.js`, `src/menu.js` | yemirosh (back), bsamy (front) |
| Many simultaneous users, no race | Per-request transactions, `core.write_lock()`, `arena.advance()`, primary keys / unique indexes, save `revision` check | yemirosh |
| Privacy Policy + Terms of Service | `privacy.html`, `terms.html`, footer links on every page | tmege |
| `.env` ignored + `.env.example` | `.gitignore`, `.env.example` | mpeskov |
| Clear schema with relations | `server/schema.sql` | yemirosh |
| Responsive, accessible UI + CSS solution | `src/style.css`, `src/hub.css`, `src/signal.css`, `src/i18n.css` | bsamy |
| No JS warning/error in latest Chrome console | every page | bsamy |
| Git commits from every member | history | mpeskov (bsamy has no commit yet) |
| README (roles, modules, contributions) | `README.md` | tmege |

### Commands everyone must have run once

- `make up` → https://localhost:8443 (app) and https://localhost:8025 (mail inbox).
- `make test` → syntax check + `npm test` (front) + `npm run test:server` (back).
- `docker compose ps`, `docker compose logs --tail=30` → show the stack is healthy.
- `make down` (stop), `make fclean` (full reset, **deletes accounts**).

### Questions anyone can get

- Why no framework? → Subject only requires a "CSS framework or styling solution"; we chose
  standard-library Python and native JS to keep every state transition readable. No
  framework/ORM points are claimed.
- Why SQLite? → single-process deployment, transactions + foreign keys, WAL for concurrent
  reads, safe online backups.
- Why SSE and not WebSocket? → server → client notifications are enough; client → server stays
  plain HTTPS POST with CSRF checks.
- How was AI used? → README *Resources* section. Be ready to explain any line you own.

---

## 2. `yemirosh` — Technical Lead / Architect & Backend

**You defend:** the architecture and the stack, the database, concurrency, the game modules
(Complete game 2, Multiplayer 3+ 2, Real-time 2, Spectator 1), and the single-player story you imported.

### Files to master

| File | What to know |
|---|---|
| `server/app.py` | `ROUTES`/`PUBLIC_ROUTES` tables, `init_db()` (additive migrations), `Handler`: `respond()` + `SECURITY_HEADERS`, `body()`, `user()`, `dispatch()`, `events()` (SSE loop, 25 s stream), `static()` allow-list |
| `server/core.py` | Constants (`DECK_SIZE`, `ONLINE_WINDOW`…), `db()`, `write_lock()`, `changed()`/`wait_for_change()` (`CHANGES` condition variable), `rate()`, `text()`, `number()`, `profile()` |
| `server/arena.py` | **`advance()`** (round/deadline engine), **`room_view()`** (what each player/spectator sees, winners, review), `matchmaking()`, `create_room()`, and one function per room action: `join`, `ready`, `leave`, `rematch`, `start`, `hint`, `answer` |
| `server/users.py` | `load_save()`/`store_save()` (revision check), `valid_save()` |
| `server/schema.sql` | All tables, `ON DELETE CASCADE`, `CHECK` constraints, indexes |
| `server/questions.json` | Question bank (topics `network`, `security`) |
| `docs/API.md` | Endpoint contract you must be able to recite |
| `tests/test_server.py` | Four-client match, duplicate answers, reconnection, spectators, races |
| `src/app.js` | Single-player shell: `save()` l.14 (sync with `/api/save` + revision), `openTerminal()` l.58, `completeCase()` l.90, `startGame()` l.157, `boot()` l.168, `frame()` l.192 (render loop) |
| `src/engine-*.js` | The city engine, 9 classic scripts that share globals, loaded by `index.html` in this order: `sprites` (palette, `Pix`, `bake`, `blit`, `TILE`) → `tiles` → `buildings` → `props` → `characters` (`POSE`, `CAST`, `buildChars`) → `vehicles` → `world` (`makeWorld`, map size `MW×MH`, collision, walkability audit) → `render` (`bakeStatic`, `Renderer`) → `game` (`Actor`, `Game`). Know the overall structure and why the order matters (a missing file → `ReferenceError` in the console) |
| `src/simulator.mjs`, `src/campaign.js`, `src/places.js`, `src/capital.js` | Terminal model (`freshState()`, `execute()`, `caseReady()`, `buyOutfit()`, `wallet()`), story cases, interiors, capital map |
| `tests/simulator.test.mjs`, `tests/world.test.mjs`, `tests/chapter-two.test.mjs` | Front tests for the story |

### What to demonstrate

- **Game**: 5 rounds, server-side scores, winner/tie, explanations at the end (`room_view` `review`/`winners`).
- **Multiplayer 3+**: room with capacity 4, everyone ready, same question deck for all.
- **Spectator**: a non-player opens the room, sees scores live, gets 403 on answer/hint.
- **Real-time**: a chat message or friend request appears on the other browser without reload.
- **Single-player**: walk the city, solve one terminal case, save, reload; same save from two tabs gives a conflict, not corruption.

### Likely questions

- What happens if two players answer at the same time? → `answers` primary key
  `(room_id, user_id, round)` rejects duplicates; `advance()` moves at most one round per transaction.
- What happens if a player disconnects? → the room stays `playing`; on return `room_view()`
  calls `advance()` and the client resumes at the current round (no skipped question).
- How does the deadline work without a game loop? → it is checked lazily: each poll/view calls
  `advance()`, which compares `now()` to `rooms.deadline`.
- Why is there one global SSE channel? → simplicity; the event only says "something changed",
  the client re-fetches what it is allowed to see. Known limitation in the README.
- Show the relations between `rooms`, `players`, `answers`, `users`.
- Why can the single-player save not raise the arena leaderboard? → `valid_save()` only checks the story; arena XP comes from server-decided matches.

---

## 3. `mpeskov` — Project Manager / Scrum Master & DevOps

**You defend:** how the team worked, the one-command deployment, HTTPS, and the modules
Remote players (2), Health/backup/recovery (1), PWA (1), Advanced search (1).

### Files to master

| File | What to know |
|---|---|
| `compose.yaml` | 3 services (the `smtp` / `smtp-init` details belong to tmege), `depends_on` conditions, volumes `city-data` / `smtp-pki` / `smtp-shared`, `read_only`, `cap_drop: ALL`, healthcheck |
| `Dockerfile` | Debian slim, Pillow + OpenSSL, unprivileged user `nullcity` (uid 10001) |
| `deploy/entrypoint.sh` | TLS certificate creation at start (the SMTP part, l.15–18, belongs to tmege) |
| `scripts/generate_cert.py` | `detect_lan_ips()`, `build_sans()`, `cert_has_all_hosts()`, renewal within 30 days |
| `Makefile` | `up`, `down`, `run`, `test`, `clean`, `fclean`, `re` |
| `.env.example`, `.gitignore` | Which secrets/keys are never committed |
| `server/recovery.py` | `snapshot()` (SQLite backup API + integrity check), `restore_copy()`, `BackupService` (every 6 h, keep 7) |
| `server/backup.py`, `status.html`, `src/status.js` | Manual backup CLI, public status page fed by `/api/status` (`Handler.status` in `app.py`) |
| `manifest.webmanifest`, `sw.js`, `src/pwa.js` | Install prompt, cache `null-city-pwa-v5`, install/activate/fetch handlers, offline banner |
| `docs/RECOVERY.md`, `SUBMISSION_GUIDE.md`, `docs/VERIFICATION.md` | Restore drill, demo walkthrough, verification log |
| `server/social.py` `search()` | `/api/users`: name search (`LIKE` with parameter), online filter, sort from the fixed `SORTS` table, `PAGE_SIZE` (`core.py`) pagination |
| `src/hub.js` l.51 | `loadPeople()`: search field, filter, sort and page controls |

### What to demonstrate

- `make up` from a clean clone, `docker compose ps` healthy, `/status.html` green.
- **Remote players**: two physical devices on the LAN (`HOST_IP` in `.env`), one match, cut the
  network on one device, reconnect, it resumes at the current round.
- **Backup/restore**: run `server/backup.py`, show snapshots in `automatic-backups/`, explain the restore steps.
- **PWA**: install the app in Chrome, go offline, single-player still loads.
- **Advanced search**: in the club, search a name, filter online users, change the sort, go to page 2.

### Likely questions

- How did you organise the work (meetings, tools, task split)? → must match the README
  *Project Management* section; only state what really happened.
- Why is the certificate stable across container recreation? → `CERT_AUTODETECT=0`, stored in the `city-data` volume.
- Why is the root filesystem read-only, and where can the app write?
- How is latency/disconnection handled for remote players? → server deadlines + snapshot recovery (with yemirosh).
- What does `docker compose down -v` destroy?
- Why is the search not vulnerable to SQL injection when the sort is in an f-string? → the sort is one of two fixed strings chosen by the server, the search term is a bound parameter.

---

## 4. `tmege` — Product Owner & QA / Security

**You defend:** the product scope and module choice, the README, authentication security,
the email chain (SMTP container + mails), the tests, and the modules Standard user management (2),
2FA (1), GDPR (1), Game statistics (1).

### Files to master

| File | What to know |
|---|---|
| `server/core.py` | `hash_password()`: random salt, scrypt N=131072 r=8 p=1, `HASH_SLOTS` limit; `verify_password()` (constant time, dummy hash for unknown emails); `password_field()` |
| `server/auth.py` | `register()`, `login()`, `start_session()` (cookie `__Host-`, `HttpOnly`, `Secure`, `SameSite=Strict`), `login_2fa()`, `login_2fa_resend()`, `logout()` |
| `server/twofa.py` | Limits at the top (`TTL`, `ATTEMPTS`, `COOLDOWN`, `TRIES`, `MAILS`), `issue()`, `check()`, `resend()`, `mail_budget()`, recovery codes, `settings()` = `/api/2fa/{setup,enable,disable}` |
| `server/gdpr.py` | `export()`, `erase()` (password re-check, cascade), `confirm()` (mail sent after commit, in the background) |
| `server/stats.py` | `/api/stats`: history, leaderboard, wins/draws (`_outcomes`), XP, level, rank, badges, daily goal; tuning constants at the top |
| `server/users.py` | `/api/me` (edit profile), `/api/avatar` (Pillow re-encode in `_normalize_avatar`) |
| `server/mailer.py` | `enabled()`, `envelope()` (single valid address: no header injection), `build()` (2FA code mail), `notify()` (GDPR confirmation mail), `deliver()` (verified STARTTLS with `SMTP_CA`, SMTP login, hard total timeout) |
| `compose.yaml` services `smtp` and `smtp-init` | Mailpit `v1.34.0`, SMTP 1025 on the compose network only, web inbox `127.0.0.1:8025` over HTTPS, `MP_SMTP_REQUIRE_STARTTLS`, auth file, `tmpfs` mailbox, `MP_MAX_AGE: 1d`, optional `MP_SMTP_RELAY_*`; `nullcity` depends on `smtp-init` (hard) and `smtp` (`required: false`) |
| `deploy/smtp-init.sh` | One-shot job, root with only `CAP_CHOWN`: private CA (key only in tmpfs, destroyed), server cert SAN `smtp`, random SMTP login; volume `smtp-pki` (Mailpit only) vs `smtp-shared` (public CA + login, read-only for the app); renewed within 30 days of expiry |
| `deploy/entrypoint.sh` l.15–18 | Reads the generated SMTP login from `/run/smtp` when `.env` leaves it empty |
| `server/twofa.py` `key()`, `mac()` | HMAC-SHA256 key (`/app/data/twofa.key` or `TWOFA_SECRET`): codes, tokens and recovery codes are never stored in clear |
| `src/hub.js` `show2fa()` l.23, `renderSecurity()` l.32; `src/menu.js` `twoFactor()` l.21 | 2FA screens in the club and in the main-menu sign-in |
| `.env.example` (2FA block) | `MAIL_UI_PORT`, `SMTP_*`, relay example with a Gmail app password |
| `privacy.html`, `terms.html` | Content must match what the app really stores and deletes |
| `tests/` | Know what each file covers: `test_server.py`, `test_twofa.py` (2FA life cycle, SMTP failures, real-TLS delivery), `test_assets.py`, `test_recovery.py`, `test_launcher.py`, `*.test.mjs` |
| `docs/SMTP-2FA.md` | Your reference: §9 (container questions), §12 (HMAC key), §13 (limits), §15 (SMTP down), §16 (call chains) |
| `docs/EVALUATION.md`, `README.md` | Module map, required README sections |

### What to demonstrate

- **User management**: edit name/bio, upload an avatar (default when none), add a friend and see "online".
- **Email chain**: `docker compose ps` shows `smtp` healthy and `smtp-init` exited 0; open the inbox
  at https://localhost:8025.
- **2FA**: enable in the club profile, code in https://localhost:8025, sign out/in with the code,
  then with a recovery code; disable.
- **SMTP down**: `docker compose stop smtp` → the game still works, a protected login stays closed
  but a recovery code works; `docker compose start smtp` → mails resume without restarting `nullcity`.
- **GDPR**: `GET /api/export` from the UI, confirmation mail, `DELETE /api/me` with password, account gone.
- **Statistics**: match history, wins/losses, leaderboard, badges after a finished match.
- `make test` passing.

### Likely questions

- Why scrypt and these parameters? Why compare with `hmac.compare_digest`?
- Why does login with an unknown email still hash a password? → same timing as a real account.
- How is CSRF prevented? → `SameSite=Strict` cookie + `Origin` check + custom `X-NullCity` header (`body()`).
- Is a session created before the 2FA code is verified? → no; only after `twofa.check()` succeeds (`auth.login_2fa`).
- Why a separate SMTP container? → the app holds no mail server, it can be swapped for a real
  relay without code changes, and the evaluation needs no external service.
- Is SMTP exposed? Why encrypt and authenticate it inside the compose network? → no host port for
  1025; defence in depth: another compromised container cannot read or forge mails.
- Where are the secrets? Does the app see the CA private key? → random login in a volume, relay
  credentials only in `.env`; the app only gets `ca.pem`, the CA key dies with `smtp-init`.
- Why is `smtp-init` root? → to give files to two different uids, with `CAP_CHOWN` only, and it exits.
- Why hash a 6-digit code with HMAC and not SHA-256? → 10^6 values are brute-forced instantly if the DB leaks.
- What if the mail never leaves? → fail-closed: no code can match, only a recovery code or a resend works.
- Why is no SQLite transaction held open while sending a mail? → a slow SMTP would block every
  writer; GDPR mails are sent after the commit (`req.after_commit`, run by `dispatch()`), and a test checks that
  another connection can write during a send.
- What exactly does account deletion remove? → `ON DELETE CASCADE` on every personal-data FK in `schema.sql`; rooms keep a `NULL` host (`ON DELETE SET NULL`).
- Which modules did you, as PO, prioritise and why 22 candidate points for a 19 cap?

---

## 5. `bsamy` — Frontend, UI/UX & i18n

**You defend:** the club and menu interfaces, the browser console, responsive/accessible design,
and the modules User interaction (2), Three languages (1), Customization (1), Gamification (1).

### Files to master

| File | What to know |
|---|---|
| `hub.html`, `src/hub.js`, `src/hub.css` | Club UI. `api()` l.6 (fetch wrapper, `X-NullCity` header), `connect()` l.13 (EventSource), `say()` l.18 (chat), `show2fa()` l.23, `renderSecurity()` l.32, `renderFriends()` / `loadFriends()` l.52–53, `rooms()` l.57, `refreshMatch()` / `renderMatch()` l.58–59, `stats()` l.72, `career()` l.81 |
| `index.html`, `src/menu.js` | Main menu, sign-in/register dialog: `initGameMenu()` l.3, `twoFactor()` l.21, `showAccount()` l.44 |
| `src/characters.js`, `src/app.js` l.250–258 | Identity editor (`openCharacterEditor()`), XP clothing shop (`openShop()`) |
| `src/i18n.js`, `src/i18n-catalog.js`, `locales/`, `scripts/i18n/build.py` | `t()`, `translateNode()`, `picker()`; how a new string is added (`docs/LOCALIZATION.md`) |
| `src/style.css`, `src/signal.css`, `src/i18n.css` | Design tokens, mobile layout, focus styles |
| `tests/i18n.test.mjs`, `tests/characters.test.mjs`, `tests/twofa.test.mjs` | Front tests you own (2FA UI tests shared with tmege) |

### What to demonstrate

- **User interaction**: chat between two browsers, profile view, add/remove friend.
- **Languages**: switch RU/EN/ES on the cover, in game and in the club; the choice survives reload.
- **Customization**: room settings (topic, 15–60 s timer) with defaults, one-use "Impulse" ability.
- **Gamification**: XP/levels, badges, leaderboard, daily contract, visible feedback.
- Chrome DevTools console open on every page: **zero warnings or errors**. Phone-size layout.

### Likely questions

- What styling solution do you use? → custom CSS with tokens (no CSS framework); show the variables.
- How is a form validated on the client, and why also on the server?
- How does the client react to an SSE event? → re-fetches the affected panel.
- How is text translated without breaking terminal commands and IPs? → `docs/LOCALIZATION.md`, `tests/i18n.test.mjs`.
- How does the identity editor store appearance, and how is it validated by the server (`valid_save()`)?
- Keyboard navigation and screen-reader labels on the club forms.

**Warning:** `src/hub.js` (~360 characters per line) is very dense. Reformat it and commit it:
it gives you real commits and makes live modification possible.

---

## 6. Live modification drills

Evaluators may ask for a few-minute change. Practise one per person, then revert.

| Owner | Drill | Where |
|---|---|---|
| yemirosh | Change a match from 5 to 7 rounds, or the minimum number of players | `DECK_SIZE` in `server/core.py` (used by `arena.new_deck()`, `hint`, `answer`); minimum players in `arena.start()` |
| yemirosh | Add a column to a table (e.g. `rooms.mode`) with an additive migration | `server/schema.sql` + `_add_column(...)` in `init_db()` (`app.py`) |
| mpeskov | Change the backup interval / retention, or the published port | `.env`, `compose.yaml` |
| mpeskov | Add a file to the offline cache | `sw.js` cache list, bump `CACHE_NAME` |
| mpeskov | Change the number of users per search page | `PAGE_SIZE` in `server/core.py` + `loadPeople()` in `src/hub.js` |
| tmege | Change the minimum password length from 12 to 14 (front + back) | `PASSWORD_LENGTH` in `server/core.py` (one place); sign-up forms in `hub.html` / `src/menu.js` |
| tmege | Change the 2FA code lifetime or attempts | `TTL`, `ATTEMPTS` at the top of `server/twofa.py` |
| tmege | Change the hourly mail budget, or how long Mailpit keeps mails | `MAILS` in `server/twofa.py`; `MP_MAX_AGE` in `compose.yaml` |
| bsamy | Change the chat message max length (front + back) | `text(data, 'body', 1, 500)` in `social.post_message()`, `CHECK` in `schema.sql` `messages`, chat input in `hub.html` |
| bsamy | Add a new translated UI string in the 3 languages | `locales/`, `npm run i18n:build` |
