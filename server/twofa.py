"""Email two-factor authentication: challenges, mailed 6-digit codes, recovery codes and the
/api/2fa/{setup,enable,disable} account settings. The login step lives in auth.py."""
import hashlib
import hmac
import os
import re
import secrets
import threading

from server import core, mailer
from server.core import ApiError, now, password_field, rate, verify_password, write_lock, lang_of

TTL = 600                  # a challenge lives 10 minutes
ATTEMPTS = 5               # wrong codes per challenge
COOLDOWN = 30              # seconds between two mails to one account
TRIES = (10, 900)          # per-account wrong-code budget: count, window seconds
MAILS = (6, 3600)          # per-account mail budget: count, window seconds
RECOVERY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
DEAD_CHALLENGE = 'Код недействителен или истёк. Начни заново.'
MAIL_WAIT = 'Повторная отправка письма пока недоступна.'
MAIL_LIMIT = 'Лимит писем с кодом на этот час исчерпан. Попробуй позже.'
ALREADY_ON = 'Двухфакторная защита уже включена.'

KEY_LOCK = threading.Lock()
KEYS = {}


# --- keyed digests --------------------------------------------------------------------------------

def key():
    # Codes are only 6 digits, so stored digests must be keyed: the key never lives inside the database file.
    env = os.environ.get('TWOFA_SECRET', '').strip()
    if env:
        if len(env) < 32:
            raise RuntimeError('TWOFA_SECRET must be at least 32 characters.')
        return env.encode()
    path = core.DB.parent / 'twofa.key'
    with KEY_LOCK:
        if path not in KEYS:
            if not path.exists():
                _create_key_file(path)
            try:
                value = bytes.fromhex(path.read_text().strip())
            except ValueError:
                value = b''
            if len(value) != 32:
                raise RuntimeError(f'{path} must hold 32 bytes as hex; remove it to generate a new key (this invalidates pending codes).')
            KEYS[path] = value
        return KEYS[path]


def _create_key_file(path):
    # Complete file or nothing: a crash must never leave an empty key at the final path.
    temp = path.with_name(f'.twofa.key.{os.getpid()}.{secrets.token_hex(4)}')
    try:
        fd = os.open(temp, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, 'w') as f:
            f.write(secrets.token_hex(32))
            f.flush()
            os.fsync(f.fileno())
        try:
            os.link(temp, path)  # atomic, and fails if a racing process created the key first
        except FileExistsError:
            pass
    finally:
        temp.unlink(missing_ok=True)


def mac(kind, *parts):
    return hmac.new(key(), '\0'.join((kind,) + parts).encode(), hashlib.sha256).hexdigest()


# --- helpers --------------------------------------------------------------------------------------

def purge(c):
    c.execute('DELETE FROM twofa_challenges WHERE expires<?', (now(),))
    c.execute('DELETE FROM twofa_log WHERE at<?', (now() - max(TRIES[1], MAILS[1]),))


def email_hint(email):
    local, _, domain = email.partition('@')
    return local[:1] + '***@' + domain


def new_code():
    return f'{secrets.randbelow(10**6):06d}'


def recovery_normal(code):
    return re.sub(r'[\s-]', '', code).lower()


def deliver(email, code, lang, purpose):
    """SMTP I/O: callers must hold no SQLite transaction. Returns False instead of raising."""
    try:
        mailer.send(email, code, lang, purpose, TTL // 60)
        return True
    except mailer.MailError as e:
        print('2FA mail failed:', str(e)[:60], flush=True)
        return False


def mail_budget(c, uid, t):
    """Returns (seconds left in the resend cooldown, whether the hourly mail budget still has room)."""
    last = c.execute("SELECT max(at) FROM twofa_log WHERE user_id=? AND kind='mail'", (uid,)).fetchone()[0]
    wait = max(0, COOLDOWN - (t - last)) if last else 0
    sent = c.execute("SELECT count(*) FROM twofa_log WHERE user_id=? AND kind='mail' AND at>?", (uid, t - MAILS[1])).fetchone()[0]
    return wait, sent < MAILS[0]


def relax(c, uid, t):
    """A verified code proves the mailbox works: lift the resend cooldown but keep the hourly count."""
    c.execute("UPDATE twofa_log SET at=at-? WHERE user_id=? AND kind='mail' AND at>?", (COOLDOWN, uid, t - COOLDOWN))


# --- challenges -----------------------------------------------------------------------------------

def issue(c, u, purpose, lang, fail_open=False):
    """Creates a challenge and mails its code. Without fail_open an unsendable mail is a 429/503;
    with it the challenge is still returned (mailFailed) so a recovery code can complete it.
    A challenge whose mail was not sent gets a random digest, so no 6-digit code can ever match it."""
    uid = u['id']
    t = now()
    token = secrets.token_urlsafe(32)
    code = new_code()
    th = mac('tok', token)
    write_lock(c)
    purge(c)
    try:
        wait, allowed = mail_budget(c, uid, t)
        if not fail_open and not allowed:
            raise ApiError(429, MAIL_LIMIT)
        if not fail_open and wait:
            raise ApiError(429, MAIL_WAIT, retryAfter=wait)
        send = allowed and not wait
        if send:
            c.execute("INSERT INTO twofa_log VALUES(?,'mail',?)", (uid, t))
        digest = mac('code', th, code if send else secrets.token_hex(16))
        c.execute('INSERT INTO twofa_challenges(token,user_id,purpose,code,expires) VALUES(?,?,?,?,?)', (th, uid, purpose, digest, t + TTL))
    except BaseException:
        c.rollback()
        raise
    c.commit()
    sent = send and deliver(u['email'], code, lang, purpose)
    if send and not sent:
        c.execute('UPDATE twofa_challenges SET code=? WHERE token=? AND used=0', (mac('code', th, secrets.token_hex(16)), th))
        c.commit()
        if not fail_open:
            raise ApiError(503, 'Не удалось отправить письмо с кодом. Попробуй позже.', retryAfter=COOLDOWN)
    out = {'challenge': token, 'expiresIn': TTL, 'emailHint': email_hint(u['email'])}
    if not sent:
        out['mailFailed'] = True
        if not allowed:
            out['mailLimited'] = True
        else:
            out['retryAfter'] = wait or COOLDOWN
    return out


def resend(c, token, lang):
    """The stored code changes only after the new mail was accepted, so a failed delivery keeps the old code usable."""
    if not isinstance(token, str) or len(token) > 100 or not token.isascii():
        raise ApiError(400, 'Нужен challenge.')
    t = now()
    code = new_code()
    th = mac('tok', token)
    write_lock(c)
    try:
        row = c.execute("SELECT c.id,c.user_id,u.email FROM twofa_challenges c JOIN users u ON u.id=c.user_id "
                        "WHERE c.token=? AND c.purpose='login' AND c.used=0 AND c.expires>?", (th, t)).fetchone()
        if not row:
            raise ApiError(410, DEAD_CHALLENGE)
        wait, allowed = mail_budget(c, row['user_id'], t)
        if not allowed:
            raise ApiError(429, MAIL_LIMIT)
        if wait:
            raise ApiError(429, MAIL_WAIT, retryAfter=wait)
        # Reserved before SMTP: a concurrent resend meets the cooldown.
        c.execute("INSERT INTO twofa_log VALUES(?,'mail',?)", (row['user_id'], t))
    except BaseException:
        c.rollback()
        raise
    c.commit()
    if not deliver(row['email'], code, lang, 'login'):
        raise ApiError(503, 'Не удалось отправить письмо с кодом. Используй резервный код.', retryAfter=COOLDOWN)
    write_lock(c)
    t = now()
    updated = c.execute('UPDATE twofa_challenges SET code=?,attempts=0,expires=? WHERE id=? AND used=0 AND expires>?',
                        (mac('code', th, code), t + TTL, row['id'], t)).rowcount
    if updated != 1:
        c.rollback()
        raise ApiError(410, DEAD_CHALLENGE)
    c.commit()
    return {'ok': True, 'expiresIn': TTL}


def check(c, purpose, token, code, uid=None):
    """Verifies a challenge code or recovery code and consumes the challenge, all inside one
    BEGIN IMMEDIATE transaction that is left OPEN on success for the caller to finish.
    Every failure commits the attempt counter before raising, because db() rolls back on exceptions.
    The account-wide budget counts failed 6-digit codes only and is checked first, so a locked
    request burns nothing and never extends the lock; recovery codes stay usable while locked."""
    if (not isinstance(token, str) or not isinstance(code, str) or len(token) > 100 or len(code) > 64
            or not token.isascii() or not code.isascii()):
        raise ApiError(400, 'Нужны challenge и code.')
    t = now()
    th = mac('tok', token)
    code = code.strip()
    write_lock(c)
    row = c.execute('SELECT * FROM twofa_challenges WHERE token=? AND purpose=? AND (? IS NULL OR user_id=?) '
                    'AND used=0 AND expires>? AND attempts<?', (th, purpose, uid, uid, t, ATTEMPTS)).fetchone()
    if not row:
        c.rollback()
        raise ApiError(410, DEAD_CHALLENGE)
    owner = row['user_id']
    digits = re.fullmatch(r'\d{6}', code)
    failed = c.execute("SELECT count(*) FROM twofa_log WHERE user_id=? AND kind='try' AND at>?", (owner, t - TRIES[1])).fetchone()[0]
    if digits and failed >= TRIES[0]:
        c.rollback()
        raise ApiError(429, 'Слишком много неверных кодов. Подожди несколько минут или используй резервный код.')
    c.execute('UPDATE twofa_challenges SET attempts=attempts+1 WHERE id=?', (row['id'],))
    if digits:
        ok = hmac.compare_digest(mac('code', th, code), row['code'])
    else:
        ok = _use_recovery_code(c, owner, code)
    if not ok:
        if digits:
            c.execute("INSERT INTO twofa_log VALUES(?,'try',?)", (owner, t))
        c.commit()
        raise ApiError(403, 'Неверный код.')
    if c.execute('UPDATE twofa_challenges SET used=1 WHERE id=? AND used=0', (row['id'],)).rowcount != 1:
        c.rollback()
        raise ApiError(410, DEAD_CHALLENGE)
    relax(c, owner, t)
    return row


def _use_recovery_code(c, owner, code):
    wanted = mac('rec', str(owner), recovery_normal(code))
    ok = False
    for r in c.execute('SELECT code FROM twofa_recovery WHERE user_id=? AND used=0', (owner,)).fetchall():
        ok |= hmac.compare_digest(wanted, r['code'])  # no early exit
    if ok:
        ok = c.execute('UPDATE twofa_recovery SET used=1 WHERE user_id=? AND code=? AND used=0', (owner, wanted)).rowcount == 1
    return ok


# --- /api/2fa/<step> ------------------------------------------------------------------------------

def settings(req, c, u, data, step):
    """setup -> mail a code; enable <- code (returns recovery codes); disable: password, then code."""
    uid = u['id']
    c.commit()  # release the write lock taken by user() before hashing or SMTP
    if step not in ('setup', 'enable', 'disable'):
        raise ApiError(404, 'Метод или ресурс не найден.')
    rate(('2fa', uid), 20, 300)
    if step == 'enable':
        return _enable(req, c, u, data)
    password = password_field(data)
    if step == 'setup' and u['twofa']:
        raise ApiError(409, ALREADY_ON)
    if step == 'disable' and not u['twofa']:
        raise ApiError(409, 'Двухфакторная защита не включена.')
    first = step == 'setup' or 'challenge' not in data
    rate(('2fa-password' if first else '2fa-password-confirm', uid), 5 if first else 10, 300)
    if not verify_password(password, u['password']):
        raise ApiError(403, 'Неверный пароль.')
    if first:
        rate(('2fa-mail', req.client_address[0]), 10, 300)
        return issue(c, u, 'enable' if step == 'setup' else 'disable', lang_of(data), fail_open=step == 'disable')
    check(c, 'disable', data.get('challenge'), data.get('code'), uid)
    c.execute('UPDATE users SET twofa=0 WHERE id=?', (uid,))
    c.execute('DELETE FROM twofa_recovery WHERE user_id=?', (uid,))
    c.execute('DELETE FROM twofa_challenges WHERE user_id=?', (uid,))
    return {'ok': True}


def _enable(req, c, u, data):
    uid = u['id']
    if u['twofa']:
        raise ApiError(409, ALREADY_ON)
    check(c, 'enable', data.get('challenge'), data.get('code'), uid)
    # Checked again under the write lock: another request may have enabled 2FA meanwhile.
    if c.execute('UPDATE users SET twofa=1 WHERE id=? AND twofa=0', (uid,)).rowcount != 1:
        raise ApiError(409, ALREADY_ON)
    codes = [''.join(secrets.choice(RECOVERY_ALPHABET) for _ in range(10)) for _ in range(8)]
    c.execute('DELETE FROM twofa_recovery WHERE user_id=?', (uid,))
    c.execute('DELETE FROM twofa_challenges WHERE user_id=?', (uid,))
    c.executemany('INSERT INTO twofa_recovery(user_id,code) VALUES(?,?)', [(uid, mac('rec', str(uid), code)) for code in codes])
    c.execute('DELETE FROM sessions WHERE user_id=? AND token<>?', (uid, req.session_token))  # sign out other devices
    return {'ok': True, 'recoveryCodes': [code[:5] + '-' + code[5:] for code in codes]}
