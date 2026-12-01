"""Shared foundations for every route module: configuration, database access, the change
feed behind /api/events, rate limiting, input validation and password hashing."""
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import threading
import time
from collections import deque, OrderedDict
from contextlib import contextmanager
from pathlib import Path

from server import mailer

ROOT = Path(__file__).resolve().parents[1]
# Read through this module (core.DB) at call time: tests point it at a temporary database.
DB = Path(os.environ.get('DATABASE_PATH', ROOT / 'data/nullcity.sqlite3'))
ORIGIN = os.environ.get('PUBLIC_ORIGIN', 'https://localhost:8443').rstrip('/')
ALLOWED_ORIGINS = {o.strip().rstrip('/') for o in os.environ.get('ALLOWED_ORIGINS', '').split(',') if o.strip()}
if ORIGIN:
    ALLOWED_ORIGINS.add(ORIGIN)
QUESTIONS = json.loads((ROOT / 'server/questions.json').read_text())

SESSION_TTL = 86400        # seconds a login cookie stays valid
ONLINE_WINDOW = 45         # a user counts as online if their last request is this recent (seconds)
PAGE_SIZE = 20             # rows per page in user search
DECK_SIZE = 5              # questions per arena match
PASSWORD_LENGTH = (12, 128)
MAX_ID = 2147483647        # largest SQLite id a client may send

HASH_SLOTS = threading.BoundedSemaphore(2)  # scrypt uses 128 MiB: at most two hashes at once
RATE_LOCK = threading.Lock()
RATES = OrderedDict()
CHANGES = threading.Condition()
REVISION = 0


class ApiError(Exception):
    def __init__(self, status, message, **extra):
        self.status, self.message, self.extra = status, message, extra


def now():
    return int(time.time())


# --- database -------------------------------------------------------------------------------------

@contextmanager
def db():
    """One connection and one transaction per request: committed on success, rolled back on error."""
    c = sqlite3.connect(DB, timeout=10)
    c.row_factory = sqlite3.Row
    c.execute('PRAGMA foreign_keys=ON')
    try:
        with c:
            yield c
    finally:
        c.close()


def write_lock(c):
    """Ends the transaction opened implicitly by earlier statements and takes SQLite's write lock,
    so the reads that follow cannot be invalidated by a concurrent request."""
    c.commit()
    c.execute('BEGIN IMMEDIATE')


# --- change feed (Server-Sent Events) -------------------------------------------------------------

def changed():
    """Wakes every open /api/events stream so clients refetch."""
    global REVISION
    with CHANGES:
        REVISION += 1
        CHANGES.notify_all()


def wait_for_change(seen, timeout):
    """Blocks until the revision differs from `seen` or `timeout` passes; returns the current revision."""
    with CHANGES:
        if seen == REVISION:
            CHANGES.wait(timeout=timeout)
        return REVISION


# --- rate limiting --------------------------------------------------------------------------------

def rate(key, limit, window):
    """Sliding window: at most `limit` calls per `window` seconds for `key`. Memory is capped."""
    t = time.monotonic()
    with RATE_LOCK:
        q = RATES.setdefault(key, deque())
        RATES.move_to_end(key)
        while q and q[0] <= t - window:
            q.popleft()
        if len(q) >= limit:
            raise ApiError(429, 'Слишком много запросов. Подожди немного.')
        q.append(t)
        while len(RATES) > 10000:
            RATES.popitem(last=False)


# --- input validation -----------------------------------------------------------------------------

def text(data, key, lo, hi):
    value = data.get(key)
    if not isinstance(value, str) or not lo <= len(value.strip()) <= hi or any(ord(ch) < 32 and ch != '\n' for ch in value):
        raise ApiError(400, f'Поле {key}: длина от {lo} до {hi} символов.')
    return value.strip()


def number(data, key, lo, hi):
    n = data.get(key)
    if type(n) is not int or not lo <= n <= hi:
        raise ApiError(400, 'Недопустимое числовое значение: ' + key)
    return n


def password_field(data):
    password = data.get('password', '')
    lo, hi = PASSWORD_LENGTH
    if not isinstance(password, str) or not lo <= len(password) <= hi:
        raise ApiError(400, f'Пароль: от {lo} до {hi} символов.')
    return password


def lang_of(data):
    lang = data.get('lang', 'en')
    return lang if lang in mailer.LANGS else 'en'


# --- passwords ------------------------------------------------------------------------------------

def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    try:
        password.encode()
    except UnicodeEncodeError:
        raise ApiError(400, 'Недопустимые символы в пароле.')
    with HASH_SLOTS:
        digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=131072, r=8, p=1, maxmem=256 * 1024 * 1024).hex()
    return salt + ':' + digest


def verify_password(password, stored):
    """Constant-time check. A missing account (stored=None) still pays for one hash, so response
    time does not reveal whether an email is registered."""
    candidate = hash_password(password, stored.split(':')[0] if stored else '0' * 32)
    return bool(stored) and hmac.compare_digest(candidate, stored)


# --- shared views ---------------------------------------------------------------------------------

def is_online(seen):
    return seen > now() - ONLINE_WINDOW


def profile(row, private=False):
    p = {k: row[k] for k in ['id', 'name', 'bio', 'created']}
    p.update(online=is_online(row['seen']), avatar=f"/api/avatar/{row['id']}" if row['avatar'] else None)
    if private:
        p.update(email=row['email'], twofa=bool(row['twofa']))
    return p
