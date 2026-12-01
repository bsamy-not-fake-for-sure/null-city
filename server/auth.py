"""Registration, login (with the optional email 2FA step), sessions and logout.
Sessions are random tokens in an HttpOnly cookie; only their SHA-256 is stored."""
import hashlib
import re
import secrets

from server import twofa
from server.core import (ApiError, SESSION_TTL, hash_password, lang_of, now, password_field, profile, rate,
                         text, verify_password, write_lock)

COOKIE = '__Host-nullcity'
BAD_LOGIN = 'Неверный email или пароль.'


def _credentials(req, data):
    rate(('auth', req.client_address[0]), 10, 300)
    email = text(data, 'email', 3, 254).lower()
    if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', email):
        raise ApiError(400, 'Неверный email.')
    return email, password_field(data)


def register(req, c, data):
    email, password = _credentials(req, data)
    name = text(data, 'name', 2, 32)
    c.execute('INSERT INTO users(email,password,name,created,seen) VALUES(?,?,?,?,?)', (email, hash_password(password), name, now(), now()))
    start_session(req, c, c.execute('SELECT * FROM users WHERE email=?', (email,)).fetchone())


def login(req, c, data):
    email, password = _credentials(req, data)
    u = c.execute('SELECT * FROM users WHERE email=?', (email,)).fetchone()
    if not verify_password(password, u['password'] if u else None):
        raise ApiError(401, BAD_LOGIN)
    # Decide on 2FA under the write lock and open the session in the same transaction, so a
    # concurrent enable (which revokes sessions) cannot interleave. No hashing happens here.
    write_lock(c)
    u = c.execute('SELECT * FROM users WHERE id=? AND password=?', (u['id'], u['password'])).fetchone()
    if not u:
        c.rollback()
        raise ApiError(401, BAD_LOGIN)
    if u['twofa']:
        rate(('2fa-mail', req.client_address[0]), 10, 300)
        return req.respond(200, {'twofa': True, **twofa.issue(c, u, 'login', lang_of(data), fail_open=True)})
    start_session(req, c, u)


def login_2fa(req, c, data):
    rate(('2fa', req.client_address[0]), 20, 300)
    row = twofa.check(c, 'login', data.get('challenge'), data.get('code'))
    start_session(req, c, c.execute('SELECT * FROM users WHERE id=?', (row['user_id'],)).fetchone())


def login_2fa_resend(req, c, data):
    rate(('2fa', req.client_address[0]), 20, 300)
    rate(('2fa-mail', req.client_address[0]), 10, 300)
    req.respond(200, twofa.resend(c, data.get('challenge'), lang_of(data)))


def start_session(req, c, u):
    token = secrets.token_urlsafe(32)
    c.execute('DELETE FROM sessions WHERE expires<?', (now(),))
    c.execute('INSERT INTO sessions VALUES(?,?,?)', (hashlib.sha256(token.encode()).hexdigest(), u['id'], now() + SESSION_TTL))
    c.commit()
    req.respond(200, profile(u, True), {'Set-Cookie': f'{COOKIE}={token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age={SESSION_TTL}'})


def logout(req, c, u, data):
    c.execute('DELETE FROM sessions WHERE token=?', (req.session_token,))
    req.clear_cookie = True
    return {'ok': True}
