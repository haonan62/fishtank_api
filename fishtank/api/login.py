import json
import logging
import secrets
import urllib.parse

from flask import Blueprint, current_app, make_response, redirect, request
from peewee import IntegrityError

from fishtank.api.common import oidc_provider, set_session_cookies, success
from fishtank.api.provider_session import CHECK_EVERY, role_from, store_role
from fishtank.db import database, utcnow
from fishtank.models.user import AuthToken, User
from fishtank.oidc import LoginRefused, ProviderUnavailable

log = logging.getLogger(__name__)

# Logging in at the provider set with FISHTANK_OIDC_ISSUER. The browser goes to /auth/start, from there to the provider,
# and comes back to /auth/callback, which logs it in with the same session cookie a password login uses
blueprint = Blueprint('login', __name__)

LOGIN_SECONDS = 15 * 60
PROMPTS = ('login', 'signup')


# how people log in, the ui asks before it shows a login
@blueprint.route('/auth/options')
def options():
    return success(provider=oidc_provider() is not None)


# What the callback needs to know waits in a cookie. With https its name starts with __Host-, which browsers only accept
# from this very host, so a neighbouring site cannot plant the login of someone else
def login_cookie_name():
    return '__Host-fishtank_login' if current_app.config['FISHTANK_SECURE_COOKIES'] else 'fishtank_login'


def answer(url, login=None):
    response = make_response(redirect(url))
    response.headers['Cache-Control'] = 'no-store'
    settings = {'path': '/', 'secure': current_app.config['FISHTANK_SECURE_COOKIES'], 'httponly': True, 'samesite': 'Lax'}
    if login is None:
        response.delete_cookie(login_cookie_name(), **settings)
    else:
        response.set_cookie(login_cookie_name(), login, max_age=LOGIN_SECONDS, **settings)
    return response


# a page of this site to go back to, anything that could lead to another site becomes the home page
def safe_page(page):
    if not page or not page.startswith('/') or page.startswith('//') or '\\' in page or \
            any(ord(character) < 32 for character in page):
        return '/'
    parts = urllib.parse.urlsplit(page)
    return '/' if parts.scheme or parts.netloc else page


# the ui reads how the login went from ?login=, and removes it from the address
def back_to(page, outcome):
    parts = urllib.parse.urlsplit(page)
    query = [pair for pair in urllib.parse.parse_qsl(parts.query) if pair[0] != 'login'] + [('login', outcome)]
    return urllib.parse.urlunsplit(('', '', parts.path, urllib.parse.urlencode(query), ''))


@blueprint.route('/auth/start')
def start():
    provider = oidc_provider()
    page = safe_page(request.args.get('next'))
    if provider is None:
        return answer(page)
    prompt = request.args.get('prompt')
    state, nonce, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(32), secrets.token_urlsafe(64)
    try:
        url = provider.login_url(state, nonce, verifier, prompt if prompt in PROMPTS else None)
    except ProviderUnavailable as e:
        log.warning('login could not start: %s', e)
        return answer(back_to(page, 'unavailable'))
    return answer(url, provider.seal(json.dumps({'state': state, 'nonce': nonce, 'verifier': verifier, 'page': page})))


@blueprint.route('/auth/callback')
def callback():
    provider = oidc_provider()
    login = read_login(provider)
    if login is None:
        return answer(back_to('/', 'failed'))
    if not secrets.compare_digest(request.args.get('state', '').encode(), login['state'].encode()):
        log.info('login refused: it did not start in this browser')
        return answer(back_to('/', 'failed'))
    if 'code' not in request.args:
        # access_denied is a person who changed their mind
        error = request.args.get('error')
        log.info('login ended at the provider: %r', error)
        return answer(back_to(login['page'], 'cancelled' if error == 'access_denied' else 'failed'))
    try:
        tokens, claims = provider.exchange_code(request.args['code'], login['verifier'], login['nonce'])
    except LoginRefused as e:
        log.warning('login refused: %s', e)
        return answer(back_to(login['page'], 'failed'))
    except ProviderUnavailable as e:
        log.warning('login could not finish: %s', e)
        return answer(back_to(login['page'], 'unavailable'))
    user, is_new = find_or_create_user(claims['sub'])
    store_role(user, role_from(provider, claims))
    token, _ = AuthToken.issue(user, refresh_token=provider.seal(tokens['refresh_token']),
                               next_check_at=utcnow() + CHECK_EVERY)
    response = answer(back_to(login['page'], 'new' if is_new else 'ok'))
    set_session_cookies(response, token)
    return response


def read_login(provider):
    cookie = request.cookies.get(login_cookie_name())
    opened = provider.unseal(cookie, max_age=LOGIN_SECONDS) if provider is not None and cookie else None
    return json.loads(opened) if opened is not None else None


# Shared tanks show the username, so a new user starts with a made up one instead of an email address the provider
# may know them by, and picks their own right after. The subject is the provider's id of the user, it never changes
def find_or_create_user(subject):
    user = User.get_or_none(User.oidc_subject == subject)
    if user is not None:
        return user, False
    for _ in range(10):
        try:
            with database.atomic():
                return User.create_for_subject('fishkeeper-{}'.format(secrets.randbelow(900000) + 100000), subject), True
        except IntegrityError:
            # the name is taken, or another request made the same user
            user = User.get_or_none(User.oidc_subject == subject)
            if user is not None:
                return user, False
    raise RuntimeError('no free username found')
