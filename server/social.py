"""Other players: search (the "Advanced search" module), friends and the public chat."""
from server.core import ApiError, MAX_ID, ONLINE_WINDOW, PAGE_SIZE, now, number, profile, rate, text

# The column is never taken from the request: the client only chooses between these two.
SORTS = {'name': 'u.name COLLATE NOCASE', 'recent': 'u.created DESC'}


# --- search ---------------------------------------------------------------------------------------

def search(req, c, u, data):
    q = req.query
    term = q.get('q', [''])[0][:40]
    try:
        page = min(10000, max(0, int(q.get('page', ['0'])[0])))
    except ValueError:
        raise ApiError(400, 'Неверный номер страницы.')
    online = q.get('online', ['0'])[0] == '1'
    sort = SORTS['name'] if q.get('sort', [''])[0] == 'name' else SORTS['recent']
    rows = c.execute(f'SELECT u.* FROM users u WHERE u.name LIKE ? AND (?=0 OR u.seen>?) ORDER BY {sort} LIMIT {PAGE_SIZE} OFFSET ?',
                     ('%' + term + '%', int(online), now() - ONLINE_WINDOW, page * PAGE_SIZE)).fetchall()
    return {'users': [profile(r) for r in rows], 'page': page}


# --- friends --------------------------------------------------------------------------------------

def friend_rows(c, uid, columns):
    """Every friendship of `uid` (sent or received) joined with the other person's user row."""
    return c.execute(f'SELECT {columns} FROM friends f JOIN users u ON u.id=CASE WHEN f.sender=? THEN f.recipient ELSE f.sender END '
                     'WHERE sender=? OR recipient=?', (uid, uid, uid)).fetchall()


def friends(req, c, u, data):
    return [dict(r) for r in friend_rows(c, u['id'], 'f.*,u.name,u.seen,u.id')]


def _target(u, data):
    target = number(data, 'userId', 1, MAX_ID)
    if target == u['id']:
        raise ApiError(400, 'Это твой профиль.')
    return target


def add_friend(req, c, u, data):
    """Sends a request, or accepts one if the other person already sent theirs."""
    uid, target = u['id'], _target(u, data)
    existing = c.execute('SELECT * FROM friends WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)', (uid, target, target, uid)).fetchone()
    if existing and existing['recipient'] == uid:
        c.execute('UPDATE friends SET accepted=1 WHERE sender=? AND recipient=?', (target, uid))
    elif not existing:
        c.execute('INSERT INTO friends(sender,recipient) VALUES(?,?)', (uid, target))
    return {'ok': True}


def remove_friend(req, c, u, data):
    uid, target = u['id'], _target(u, data)
    c.execute('DELETE FROM friends WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)', (uid, target, target, uid))
    return {'ok': True}


# --- chat -----------------------------------------------------------------------------------------

def messages(req, c, u, data):
    rows = c.execute('SELECT m.id,m.user_id,m.body,m.created,u.name FROM messages m JOIN users u ON u.id=m.user_id ORDER BY m.id DESC LIMIT 60')
    return [dict(r) for r in rows][::-1]


def post_message(req, c, u, data):
    rate(('chat', u['id']), 20, 60)
    c.execute('INSERT INTO messages(user_id,body,created) VALUES(?,?,?)', (u['id'], text(data, 'body', 1, 500), now()))
    return {'ok': True}
