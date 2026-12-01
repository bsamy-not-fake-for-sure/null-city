"""The signed-in user's own data: profile, avatar and the single-player save."""
import base64
import io
import json
import re
import sqlite3

from PIL import Image, UnidentifiedImageError

from server.core import ApiError, MAX_ID, now, number, profile, text

CHAPTERS = ['first', 'route', 'dns', 'logs', 'firewall', 'transfer', 'report', 'signal', 'access', 'restore', 'broadcast']
GENDERS = ['male', 'female', 'nonbinary']
HAIRSTYLES = ['swept', 'crop', 'bob', 'long', 'mohawk', 'bun', 'bald']
AVATAR_ERROR = 'Загрузи PNG/JPEG до 120 КБ и 4 мегапикселей.'


# --- profile --------------------------------------------------------------------------------------

def me(req, c, u, data):
    return profile(u, True)


def update_me(req, c, u, data):
    name = text(data, 'name', 2, 32)
    bio = text(data, 'bio', 0, 300)
    c.execute('UPDATE users SET name=?,bio=? WHERE id=?', (name, bio, u['id']))
    return {'ok': True}


# --- avatar ---------------------------------------------------------------------------------------

def set_avatar(req, c, u, data):
    raw = data.get('image', '')
    if raw is None:
        c.execute('UPDATE users SET avatar=NULL WHERE id=?', (u['id'],))
        return {'ok': True}
    if not isinstance(raw, str) or len(raw) > 170000:
        raise ApiError(400, 'Аватар слишком большой.')
    try:
        avatar = _normalize_avatar(base64.b64decode(raw, validate=True))
    except (ValueError, UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise ApiError(400, AVATAR_ERROR)
    c.execute('UPDATE users SET avatar=? WHERE id=?', (avatar, u['id']))
    return {'ok': True}


def _normalize_avatar(binary):
    """Re-encodes the upload as a 128px PNG, so no original bytes (or metadata) are ever served back."""
    if len(binary) > 120 * 1024:
        raise ValueError()
    with Image.open(io.BytesIO(binary)) as im:
        if im.format not in ['PNG', 'JPEG'] or im.width * im.height > 4000000:
            raise ValueError()
        im.load()
        im = im.convert('RGB')
        im.thumbnail((128, 128))
        out = io.BytesIO()
        im.save(out, format='PNG')
        return out.getvalue()


def avatar(req, c, u, data, target):
    row = c.execute('SELECT avatar FROM users WHERE id=?', (int(target),)).fetchone()
    if not row or not row[0]:
        raise ApiError(404, 'Аватар не найден.')
    # Sent as base64 inside JSON; hub.js turns it into a data: URL.
    return {'image': base64.b64encode(row[0]).decode()}


# --- single-player save ---------------------------------------------------------------------------

def load_save(req, c, u, data):
    s = c.execute('SELECT * FROM saves WHERE user_id=?', (u['id'],)).fetchone()
    return {'revision': s['revision'] if s else 0, 'save': json.loads(s['payload']) if s else None}


def store_save(req, c, u, data):
    uid = u['id']
    revision = number(data, 'revision', 0, MAX_ID)
    payload = json.dumps(valid_save(data.get('save')), ensure_ascii=False)
    # Conditional update prevents stale tabs from overwriting newer progress.
    if revision == 0:
        try:
            c.execute('INSERT INTO saves VALUES(?,?,1,?)', (uid, payload, now()))
        except sqlite3.IntegrityError:
            raise ApiError(409, 'На сервере уже есть сохранение. Сначала загрузи его.')
    elif c.execute('UPDATE saves SET payload=?,revision=revision+1,updated=? WHERE user_id=? AND revision=?',
                   (payload, now(), uid, revision)).rowcount != 1:
        raise ApiError(409, 'Сохранение изменилось в другой вкладке. Сначала загрузи свежую версию.')
    return {'revision': revision + 1}


def valid_save(s):
    if not isinstance(s, dict) or s.get('version') != 1:
        raise ApiError(400, 'Неизвестная версия сохранения.')
    done = s.get('done')
    if not isinstance(done, list) or done != CHAPTERS[:len(done)]:
        raise ApiError(400, 'Неверная последовательность дел.')
    for key in ['xp', 'spentXp']:
        n = s.get(key, 0)
        if type(n) is not int or not 0 <= n <= 100000:
            raise ApiError(400, 'Неверный опыт.')
    if s.get('spentXp', 0) > s.get('xp', 0):
        raise ApiError(400, 'Неверный кошелёк.')
    if not isinstance(s.get('notes', ''), str) or len(s.get('notes', '')) > 10000:
        raise ApiError(400, 'Слишком длинные заметки.')
    a = s.get('appearance', {})
    if not isinstance(a, dict):
        raise ApiError(400, 'Неверная внешность.')
    for k in ['skin', 'hairColor', 'eyeColor']:
        if k in a and (not isinstance(a[k], str) or not re.fullmatch(r'#[a-fA-F0-9]{6}', a[k])):
            raise ApiError(400, 'Неверный цвет.')
    if 'gender' in a and a['gender'] not in GENDERS:
        raise ApiError(400, 'Неверный пол.')
    if 'hair' in a and a['hair'] not in HAIRSTYLES:
        raise ApiError(400, 'Неверная причёска.')
    if len(json.dumps(s)) > 180000:
        raise ApiError(413, 'Сохранение слишком большое.')
    return s
