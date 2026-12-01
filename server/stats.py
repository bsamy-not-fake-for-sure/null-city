"""Arena statistics: match history, leaderboard, win/draw/loss, XP, level, rank, badges and the daily goal."""
from server.arena import room_view
from server.core import now

XP_PER_POINT = 20
DAILY_TARGET = 3          # correct answers in one day to complete the daily goal
DAILY_REWARD = 40         # bonus XP per completed day
XP_PER_LEVEL = 100
XP_PER_RANK = 300
RANKS = ['Стажёр', 'Оператор', 'Аналитик', 'Хранитель сети']
DAY = 86400

FINISHED_FOR_USER = "FROM players p JOIN rooms r ON r.id=p.room_id WHERE p.user_id=? AND r.state='finished'"


def stats(req, c, u, data):
    uid = u['id']
    history = [room_view(c, r, uid) for r in c.execute(f'SELECT r.* {FINISHED_FOR_USER} ORDER BY r.id DESC LIMIT 100', (uid,)).fetchall()]
    board = [dict(r) for r in c.execute("SELECT u.id,u.name,SUM(p.score) score,COUNT(*) matches FROM players p JOIN rooms r ON r.id=p.room_id "
                                        "JOIN users u ON u.id=p.user_id WHERE r.state='finished' GROUP BY u.id ORDER BY score DESC,u.id LIMIT 20")]
    wins, draws, played = _outcomes(c, uid)
    points, matches = c.execute(f'SELECT COALESCE(SUM(p.score),0),COUNT(*) {FINISHED_FOR_USER}', (uid,)).fetchone()
    daily = c.execute(f'SELECT CAST(r.deadline/{DAY} AS INTEGER) day,SUM(p.score) score {FINISHED_FOR_USER} GROUP BY day', (uid,)).fetchall()
    today = next((d['score'] for d in daily if d['day'] == now() // DAY), 0)
    xp = points * XP_PER_POINT + sum(d['score'] >= DAILY_TARGET for d in daily) * DAILY_REWARD
    return {
        'history': history,
        'leaderboard': board,
        'wins': wins,
        'draws': draws,
        'losses': played - wins - draws,
        'xp': xp,
        'level': 1 + xp // XP_PER_LEVEL,
        'badges': _badges(points, matches, wins),
        'daily': {'progress': min(today, DAILY_TARGET), 'target': DAILY_TARGET, 'reward': DAILY_REWARD,
                  'complete': today >= DAILY_TARGET, 'resetsAt': (now() // DAY + 1) * DAY},
        'nextLevelXp': XP_PER_LEVEL - xp % XP_PER_LEVEL,
        'rank': RANKS[min(len(RANKS) - 1, xp // XP_PER_RANK)],
    }


def _outcomes(c, uid):
    """(wins, draws, matches played). A shared best score is a draw, a unique best score a win."""
    rows = c.execute('SELECT p.score, (SELECT MAX(p2.score) FROM players p2 WHERE p2.room_id=p.room_id) best, '
                     '(SELECT COUNT(*) FROM players p2 WHERE p2.room_id=p.room_id AND p2.score=p.score) ties '
                     f'{FINISHED_FOR_USER}', (uid,)).fetchall()
    wins = sum(o['score'] == o['best'] and o['ties'] == 1 for o in rows)
    draws = sum(o['score'] == o['best'] and o['ties'] > 1 for o in rows)
    return wins, draws, len(rows)


def _badges(points, matches, wins):
    badges = []
    if matches:
        badges.append('Первая арена')
    if points >= 5:
        badges.append('Пять верных решений')
    if wins:
        badges.append('Победитель смены')
    return badges
