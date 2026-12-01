"""GDPR rights: export of personal data (art. 15 and 20) and account erasure (art. 17),
each confirmed by email once the database transaction has committed."""
import json
import threading

from server import mailer
from server.core import ApiError, lang_of, now, password_field, profile, rate, verify_password
from server.social import friend_rows


def confirm(email, kind, lang):
    """Confirms a data operation by mail in the background: a mail outage never blocks a GDPR right."""
    if not mailer.enabled():
        return

    def run():
        try:
            mailer.notify(email, kind, lang)
        except mailer.MailError as e:
            print('GDPR mail failed:', str(e)[:60], flush=True)
    threading.Thread(target=run, daemon=True).start()


def export(req, c, u, data):
    uid = u['id']
    rate(('export', uid), 10, 3600)  # each export sends a confirmation mail
    s = c.execute('SELECT payload FROM saves WHERE user_id=?', (uid,)).fetchone()
    # Only after the commit: never confirm an operation that was rolled back.
    lang = lang_of({k: v[0] for k, v in req.query.items()})
    req.after_commit.append(lambda: confirm(u['email'], 'export', lang))
    return {
        'profile': profile(u, True),
        'save': json.loads(s[0]) if s else None,
        'messages': [dict(r) for r in c.execute('SELECT body,created FROM messages WHERE user_id=?', (uid,))],
        'matches': [dict(r) for r in c.execute('SELECT room_id,score FROM players WHERE user_id=?', (uid,))],
        'friends': [dict(r) for r in friend_rows(c, uid, 'f.*,u.name')],
        'gdprNotice': 'Экспорт персональных данных согласно регламенту GDPR (ст. 15 и 20).',
        'exportedAt': now(),
    }


def erase(req, c, u, data):
    uid = u['id']
    password = password_field(data)
    c.commit()  # release the write lock taken by user() before hashing
    rate(('erase-password', uid), 5, 300)
    # 403, not 401: the session is still valid, so the UI must not sign the user out.
    if not verify_password(password, u['password']):
        raise ApiError(403, 'Неверный пароль для подтверждения удаления.')
    c.execute("UPDATE rooms SET state='cancelled' WHERE host=? AND state='waiting'", (uid,))
    c.execute('DELETE FROM users WHERE id=?', (uid,))  # cascades to all personal rows; old rooms keep a NULL host
    req.clear_cookie = True
    req.after_commit.append(lambda: confirm(u['email'], 'erasure', lang_of(data)))
    return {'ok': True, 'message': 'Аккаунт и все персональные данные удалены.'}
