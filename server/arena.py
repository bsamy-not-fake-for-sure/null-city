"""The multiplayer Arena: a server-authoritative quiz for 2-4 players with spectators.
Rounds advance lazily: whichever request arrives after the deadline (or the last answer) moves the
match forward, so no background timer is needed."""
import json
import secrets
import sqlite3

from server import core
from server.core import DECK_SIZE, ApiError, changed, is_online, now, number, rate, text, write_lock

TOPICS = ['mixed', 'network', 'security']
QUICK_MATCH = {'name': 'Ночная смена / быстрый матч', 'capacity': 4, 'topic': 'mixed', 'duration': 30}
ROOM_FIELDS = ['id', 'name', 'host', 'capacity', 'topic', 'duration', 'state', 'round', 'deadline', 'created', 'rematch_of']


# --- match rules ----------------------------------------------------------------------------------

def new_deck(topic):
    """DECK_SIZE random question indexes for `topic`, as stored in rooms.deck."""
    deck = [i for i, q in enumerate(core.QUESTIONS) if topic == 'mixed' or q['topic'] == topic]
    secrets.SystemRandom().shuffle(deck)
    return json.dumps(deck[:DECK_SIZE])


def player_count(c, rid):
    return c.execute('SELECT count(*) FROM players WHERE room_id=?', (rid,)).fetchone()[0]


def is_player(c, rid, uid):
    return c.execute('SELECT 1 FROM players WHERE room_id=? AND user_id=?', (rid, uid)).fetchone() is not None


def add_player(c, rid, uid):
    c.execute('INSERT INTO players(room_id,user_id) VALUES(?,?)', (rid, uid))


def create(c, uid, name, capacity, topic, duration, rematch_of=None):
    rid = c.execute('INSERT INTO rooms(host,name,capacity,topic,duration,deck,created,rematch_of) VALUES(?,?,?,?,?,?,?,?)',
                    (uid, name, capacity, topic, duration, new_deck(topic), now(), rematch_of)).lastrowid
    add_player(c, rid, uid)
    return rid


def advance(c, room):
    if room['state'] != 'playing':
        return room
    # One transaction advances at most one round; reconnects cannot skip unseen questions.
    answered = c.execute('SELECT count(*) FROM answers WHERE room_id=? AND round=?', (room['id'], room['round'])).fetchone()[0]
    if now() >= room['deadline'] or answered == player_count(c, room['id']):
        nxt = room['round'] + 1
        state = 'finished' if nxt >= len(json.loads(room['deck'])) else 'playing'
        c.execute('UPDATE rooms SET round=?, state=?, deadline=? WHERE id=?',
                  (nxt, state, now() if state == 'finished' else now() + room['duration'], room['id']))
        changed()
    return c.execute('SELECT * FROM rooms WHERE id=?', (room['id'],)).fetchone()


def room_view(c, r, uid):
    """What `uid` may see of room `r`: never the answer before the match is finished."""
    r = advance(c, r)
    players = [dict(p) for p in c.execute('SELECT u.id,u.name,u.seen,p.score,p.ready FROM players p JOIN users u ON p.user_id=u.id '
                                          'WHERE room_id=? ORDER BY p.score DESC,u.id', (r['id'],))]
    for p in players:
        p['online'] = is_online(p.pop('seen'))
    deck = json.loads(r['deck'])
    q = core.QUESTIONS[deck[r['round']]] if r['round'] < len(deck) else None
    own = c.execute('SELECT choice FROM answers WHERE room_id=? AND user_id=? AND round=?', (r['id'], uid, r['round'])).fetchone()
    power = c.execute('SELECT hint_round,hint_option FROM players WHERE room_id=? AND user_id=?', (r['id'], uid)).fetchone()
    result = {k: r[k] for k in ROOM_FIELDS}
    result.update(
        hintUsed=bool(power and power['hint_round'] is not None),
        eliminated=power['hint_option'] if power and power['hint_round'] == r['round'] else None,
        players=players,
        total=len(deck),
        serverTime=now(),
        choice=own[0] if own else None,
        question={'q': q['q'], 'options': q['options']} if q and r['state'] == 'playing' else None,
    )
    if r['state'] == 'finished':
        result['review'] = [{'q': core.QUESTIONS[i]['q'],
                             'answer': core.QUESTIONS[i]['options'][core.QUESTIONS[i]['answer']],
                             'why': core.QUESTIONS[i]['why']} for i in deck]
        best = max((p['score'] for p in players), default=0)
        result['winners'] = [p['id'] for p in players if p['score'] == best]
    return result


# --- /api/matchmaking and /api/rooms --------------------------------------------------------------

def matchmaking(req, c, u, data):
    uid = u['id']
    write_lock(c)
    # Idempotent matchmaking: reconnecting users return to their active room.
    existing = c.execute("SELECT r.id FROM rooms r JOIN players p ON p.room_id=r.id WHERE p.user_id=? "
                         "AND r.state IN ('waiting','playing') ORDER BY r.id DESC LIMIT 1", (uid,)).fetchone()
    if existing:
        current = advance(c, c.execute('SELECT * FROM rooms WHERE id=?', (existing['id'],)).fetchone())
        if current['state'] in ('waiting', 'playing'):
            return {'id': existing['id']}
    r = c.execute("SELECT r.* FROM rooms r WHERE state='waiting' AND topic=? AND duration=? AND created>? "
                  "AND (SELECT count(*) FROM players WHERE room_id=r.id)<capacity ORDER BY r.id LIMIT 1",
                  (QUICK_MATCH['topic'], QUICK_MATCH['duration'], now() - 1800)).fetchone()
    if r:
        add_player(c, r['id'], uid)
        return {'id': r['id']}
    rate(('rooms', uid), 5, 300)
    return {'id': create(c, uid, **QUICK_MATCH)}


def list_rooms(req, c, u, data):
    return [room_view(c, r, u['id']) for r in c.execute('SELECT * FROM rooms ORDER BY id DESC LIMIT 30').fetchall()]


def create_room(req, c, u, data):
    rate(('rooms', u['id']), 5, 300)
    topic = data.get('topic', 'mixed')
    if topic not in TOPICS:
        raise ApiError(400, 'Неизвестная тема.')
    return {'id': create(c, u['id'], text(data, 'name', 2, 40), number(data, 'capacity', 2, 4), topic, number(data, 'duration', 15, 60))}


def _locked_room(c, rid):
    write_lock(c)
    r = c.execute('SELECT * FROM rooms WHERE id=?', (int(rid),)).fetchone()
    if not r:
        raise ApiError(404, 'Комната не найдена.')
    return advance(c, r)


def room(req, c, u, data, rid):
    return room_view(c, _locked_room(c, rid), u['id'])


def room_action(req, c, u, data, rid, action):
    r = _locked_room(c, rid)
    return ACTIONS[action](c, r, u['id'], data)


# --- /api/rooms/<id>/<action> ---------------------------------------------------------------------

def join(c, r, uid, data):
    if is_player(c, r['id'], uid):
        return room_view(c, r, uid)
    if r['state'] != 'waiting' or player_count(c, r['id']) >= r['capacity']:
        raise ApiError(409, 'Комната уже заполнена или матч начался.')
    add_player(c, r['id'], uid)
    return room_view(c, r, uid)


def ready(c, r, uid, data):
    if r['state'] != 'waiting':
        raise ApiError(409, 'Матч уже начался.')
    if type(data.get('ready')) is not bool:
        raise ApiError(400, 'Укажи готовность.')
    if not c.execute('UPDATE players SET ready=? WHERE room_id=? AND user_id=?', (int(data['ready']), r['id'], uid)).rowcount:
        raise ApiError(403, 'Зрители не занимают место в команде.')
    return {'ok': True}


def leave(c, r, uid, data):
    rid = r['id']
    if r['state'] != 'waiting':
        raise ApiError(409, 'Начатый матч сохраняется для переподключения. Вернись к нему из списка.')
    c.execute('DELETE FROM players WHERE room_id=? AND user_id=?', (rid, uid))
    remaining = c.execute('SELECT user_id FROM players WHERE room_id=? ORDER BY user_id', (rid,)).fetchall()
    if not remaining:
        c.execute("UPDATE rooms SET state='cancelled' WHERE id=?", (rid,))
    elif r['host'] == uid:
        c.execute('UPDATE rooms SET host=? WHERE id=?', (remaining[0]['user_id'], rid))
    return {'ok': True}


def rematch(c, r, uid, data):
    """The first player to ask creates the rematch room; the others join that same room."""
    if r['state'] != 'finished':
        raise ApiError(409, 'Сначала заверши матч.')
    if not is_player(c, r['id'], uid):
        raise ApiError(403, 'Реванш доступен участникам.')
    nxt = c.execute('SELECT * FROM rooms WHERE rematch_of=?', (r['id'],)).fetchone()
    if nxt:
        if nxt['state'] != 'waiting':
            raise ApiError(409, 'Реванш уже начался или закрыт.')
        if not is_player(c, nxt['id'], uid) and player_count(c, nxt['id']) >= nxt['capacity']:
            raise ApiError(409, 'Реванш заполнен.')
        c.execute('INSERT OR IGNORE INTO players(room_id,user_id) VALUES(?,?)', (nxt['id'], uid))
        return {'id': nxt['id']}
    rate(('rooms', uid), 5, 300)
    return {'id': create(c, uid, 'Реванш / ' + str(r['id']), r['capacity'], r['topic'], r['duration'], rematch_of=r['id'])}


def start(c, r, uid, data):
    count = player_count(c, r['id'])
    if r['host'] != uid:
        raise ApiError(403, 'Начать матч может создатель.')
    if r['state'] != 'waiting' or count < 2:
        raise ApiError(409, 'Нужно минимум два игрока в ожидающей комнате.')
    if c.execute('SELECT count(*) FROM players WHERE room_id=? AND ready=0', (r['id'],)).fetchone()[0]:
        raise ApiError(409, 'Все участники должны подтвердить готовность.')
    c.execute("UPDATE rooms SET state='playing',deadline=? WHERE id=?", (now() + r['duration'], r['id']))
    return {'ok': True}


def current_question(r):
    return core.QUESTIONS[json.loads(r['deck'])[r['round']]]


def hint(c, r, uid, data):
    """The "Impulse" power: once per match, removes one wrong option of the current question."""
    rid = r['id']
    if r['state'] != 'playing' or number(data, 'round', 0, DECK_SIZE - 1) != r['round']:
        raise ApiError(409, 'Раунд уже завершён.')
    player = c.execute('SELECT * FROM players WHERE room_id=? AND user_id=?', (rid, uid)).fetchone()
    if not player:
        raise ApiError(403, 'Зрители не используют способности.')
    if player['hint_round'] is not None:
        raise ApiError(409, 'Импульс уже использован.')
    if c.execute('SELECT 1 FROM answers WHERE room_id=? AND user_id=? AND round=?', (rid, uid, r['round'])).fetchone():
        raise ApiError(409, 'Ответ уже принят.')
    q = current_question(r)
    wrong = next(i for i in range(len(q['options'])) if i != q['answer'])
    c.execute('UPDATE players SET hint_round=?,hint_option=? WHERE room_id=? AND user_id=?', (r['round'], wrong, rid, uid))
    return {'ok': True}


def answer(c, r, uid, data):
    rid = r['id']
    if r['state'] != 'playing' or number(data, 'round', 0, DECK_SIZE - 1) != r['round']:
        raise ApiError(409, 'Этот раунд уже завершён.')
    q = current_question(r)
    choice = number(data, 'choice', 0, len(q['options']) - 1)
    if not is_player(c, rid, uid):
        raise ApiError(403, 'Зрители не отправляют ответы.')
    correct = int(choice == q['answer'])
    try:
        c.execute('INSERT INTO answers VALUES(?,?,?,?,?)', (rid, uid, r['round'], choice, correct))
    except sqlite3.IntegrityError:
        raise ApiError(409, 'Ответ уже принят.')
    c.execute('UPDATE players SET score=score+? WHERE room_id=? AND user_id=?', (correct, rid, uid))
    return {'accepted': True}


ACTIONS = {'join': join, 'ready': ready, 'leave': leave, 'rematch': rematch, 'start': start, 'hint': hint, 'answer': answer}
