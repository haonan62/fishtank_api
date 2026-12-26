from datetime import timedelta
import logging

from fishtank.db import database, utcnow
from fishtank.models.review import AuditEvent
from fishtank.models.user import ROLE_ADMIN, ROLE_USER, AuthToken
from fishtank.oidc import LoginRefused, ProviderUnavailable

log = logging.getLogger(__name__)

# A role taken away, or a user blocked, at the provider counts here after this long
CHECK_EVERY = timedelta(minutes=5)
# while the provider does not answer, people keep the role they have and it is asked again after this long
RETRY_AFTER = timedelta(minutes=1)


# the role in the token wins over the one stored, changes are in the audit log
def store_role(user, role):
    if user.role == role:
        return
    with database.atomic():
        AuditEvent.record(None, 'user.role', target_user_id=user.id,
                          details={'username': user.username, 'from': user.role, 'to': role, 'via': 'provider'})
        user.role = role
        user.save(only=[type(user).role])


def role_from(provider, claims):
    return ROLE_ADMIN if provider.is_admin(claims) else ROLE_USER


# Asks the provider about the user of this login when the last answer is too old, returns False when the login is over
def check_login(provider, record):
    now = utcnow()
    if record.next_check_at > now:
        return True
    # requests that arrive together would all ask, the first one to move the time does
    claimed = AuthToken.update(next_check_at=now + RETRY_AFTER).where(
        (AuthToken.id == record.id) & (AuthToken.next_check_at == record.next_check_at)).execute()
    if not claimed:
        return True
    refresh_token = provider.unseal(record.refresh_token)
    if refresh_token is None:
        return False
    try:
        tokens, claims = provider.renew(refresh_token)
        if claims['sub'] != record.user.oidc_subject:
            raise LoginRefused('the id token is for another user')
    except LoginRefused as e:
        log.info('login of user %s ended: %s', record.user_id, e)
        return False
    except ProviderUnavailable as e:
        log.warning('login of user %s not checked: %s', record.user_id, e)
        return True
    changes = {'next_check_at': now + CHECK_EVERY}
    if tokens.get('refresh_token') and tokens['refresh_token'] != refresh_token:
        changes['refresh_token'] = provider.seal(tokens['refresh_token'])
    AuthToken.update(**changes).where(AuthToken.id == record.id).execute()
    store_role(record.user, role_from(provider, claims))
    return True


# ends the login at the provider as well, returns where to send the browser to finish that, None when that is not possible
def end_login(provider, record):
    refresh_token = provider.unseal(record.refresh_token)
    id_token = None
    try:
        if refresh_token is not None:
            try:
                # with a fresh id token the provider knows who logs out and does not ask
                id_token = provider.renew(refresh_token)[0]['id_token']
            except LoginRefused:
                pass
            provider.revoke(refresh_token)
        return provider.logout_url(id_token)
    except ProviderUnavailable as e:
        log.warning('login of user %s not ended at the provider: %s', record.user_id, e)
        return None
