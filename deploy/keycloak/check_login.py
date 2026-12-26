# Checks a running Keycloak the way Fishtank will use it: a throwaway user logs in through the login page with PKCE,
# and the tokens carry what Fishtank needs. Run it next to .env, it only needs Python: python3 check_login.py
# The user is removed at the end. Settings come from the environment, or from .env in the current folder
import base64
import hashlib
import html
import http.cookiejar
import json
import os
import re
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request

ROLE = 'fishtank-admin'


def read_settings():
    settings = {}
    if os.path.exists('.env'):
        with open('.env') as lines:
            settings = dict(line.strip().split('=', 1) for line in lines if '=' in line and not line.startswith('#'))
    return {**settings, **os.environ}


SETTINGS = read_settings()
KEYCLOAK = SETTINGS.get('CHECK_URL') or SETTINGS['KEYCLOAK_URL']
PUBLIC_URL = urllib.parse.urlsplit(SETTINGS['KEYCLOAK_URL'])
REALM = KEYCLOAK + '/realms/fishtank'
ADMIN = KEYCLOAK + '/admin/realms/fishtank'
CALLBACK = SETTINGS['FISHTANK_URL'] + '/fishtank_api/auth/callback'


class StayOnRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


# returns (status, headers, body), an error status is an answer too
def call(url, data=None, token=None, method=None, opener=None, as_json=False):
    headers = {'Authorization': 'Bearer ' + token} if token else {}
    if PUBLIC_URL.scheme == 'https' and KEYCLOAK.startswith('http:'):
        # what nginx will say when it passes a request on
        headers.update({'X-Forwarded-Proto': 'https', 'X-Forwarded-Host': PUBLIC_URL.netloc})
    if data is not None:
        headers['Content-Type'] = 'application/json' if as_json else 'application/x-www-form-urlencoded'
        data = (json.dumps(data) if as_json else urllib.parse.urlencode(data)).encode()
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        response = (opener or urllib.request.build_opener(StayOnRedirect)).open(request, timeout=120)
    except urllib.error.HTTPError as e:
        response = e
    return response.status, response.headers, response.read().decode()


def expect(what, right, detail=''):
    print('{} {}{}'.format('ok  ' if right else 'FAIL', what, '' if right else ': {}'.format(detail)))
    if not right:
        raise SystemExit(1)


def claims(token):
    payload = token.split('.')[1]
    return json.loads(base64.urlsafe_b64decode(payload + '=' * (-len(payload) % 4)))


def admin_token():
    status, _, body = call(KEYCLOAK + '/realms/master/protocol/openid-connect/token', {
        'client_id': 'admin-cli', 'grant_type': 'password',
        'username': SETTINGS['KEYCLOAK_ADMIN'], 'password': SETTINGS['KEYCLOAK_ADMIN_PASSWORD']})
    expect('the admin can log in', status == 200, status)
    return json.loads(body)['access_token']


# Keycloak's cookies are Secure, which a cookie jar would not send back over the plain http of a local test
class Browser:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.cookies = {}

    def call(self, url, data=None):
        opener = urllib.request.build_opener(StayOnRedirect)
        opener.addheaders = [('Cookie', '; '.join('{}={}'.format(*pair) for pair in self.cookies.items()))]
        status, headers, body = call(url, data, opener=opener)
        for cookie in headers.get_all('Set-Cookie') or []:
            name, _, value = cookie.split(';')[0].partition('=')
            self.cookies[name] = value
        return status, headers, body


# pages link to the public address, a check from the server itself goes to the local one
def local(url):
    return KEYCLOAK + url[url.index('/realms/'):]


def log_in(username, password):
    browser, verifier, state, nonce = Browser(), secrets.token_urlsafe(48), secrets.token_urlsafe(16), secrets.token_urlsafe(16)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
    started = time.time()
    status, _, page = browser.call(REALM + '/protocol/openid-connect/auth?' + urllib.parse.urlencode({
        'client_id': 'fishtank', 'redirect_uri': CALLBACK, 'response_type': 'code', 'scope': 'openid',
        'state': state, 'nonce': nonce, 'code_challenge': challenge, 'code_challenge_method': 'S256'}))
    form = re.search(r'action="([^"]+)"', page)
    expect('the login page opens ({:.1f}s)'.format(time.time() - started), status == 200 and form, status)
    started = time.time()
    status, headers, page = browser.call(local(html.unescape(form.group(1))), {'username': username, 'password': password})
    location = headers.get('Location') or ''
    if not location.startswith(CALLBACK):
        return None
    answer = urllib.parse.parse_qs(urllib.parse.urlsplit(location).query)
    expect('the login returns to Fishtank ({:.1f}s)'.format(time.time() - started), answer.get('state') == [state], location)
    return answer['code'][0], verifier, nonce


def token_call(**fields):
    status, _, body = call(REALM + '/protocol/openid-connect/token', {
        'client_id': 'fishtank', 'client_secret': SETTINGS['FISHTANK_CLIENT_SECRET'], **fields})
    return status, json.loads(body)


def set_role(admin, user_id, method):
    role = json.loads(call(ADMIN + '/roles/' + ROLE, token=admin)[2])
    status, _, body = call('{}/users/{}/role-mappings/realm'.format(ADMIN, user_id), [role], admin, method, as_json=True)
    expect('the admin role is {}'.format('given' if method == 'POST' else 'taken away'), status == 204, body)


def main():
    status, _, body = call(REALM + '/.well-known/openid-configuration')
    expect('the realm answers', status == 200, status)
    expect('its issuer is the public address', json.loads(body)['issuer'] == SETTINGS['KEYCLOAK_URL'] + '/realms/fishtank', body[:200])
    admin = admin_token()
    username, password = 'check-' + secrets.token_hex(4), secrets.token_urlsafe(16)
    status, headers, body = call(ADMIN + '/users', {
        'username': username, 'enabled': True, 'email': username + '@example.org', 'emailVerified': True,
        'firstName': 'Check', 'lastName': 'Check',
        'credentials': [{'type': 'password', 'value': password, 'temporary': False}]}, admin, as_json=True)
    expect('a test user is made', status == 201, body)
    user_id = headers['Location'].rsplit('/', 1)[1]
    try:
        check_tokens(admin, user_id, username, password)
    finally:
        status, _, _ = call('{}/users/{}'.format(ADMIN, user_id), token=admin_token(), method='DELETE')
        expect('the test user is removed', status == 204, status)


def check_tokens(admin, user_id, username, password):
    expect('a wrong password is refused', log_in(username, 'not the password') is None)
    set_role(admin, user_id, 'POST')
    code, verifier, nonce = log_in(username, password)
    status, _ = token_call(grant_type='authorization_code', code=code, redirect_uri=CALLBACK, code_verifier='x' * 50)
    expect('a code without its PKCE verifier is refused', status == 400, status)
    code, verifier, nonce = log_in(username, password)
    status, tokens = token_call(grant_type='authorization_code', code=code, redirect_uri=CALLBACK, code_verifier=verifier)
    expect('the code gives tokens', status == 200, tokens)
    identity, access = claims(tokens['id_token']), claims(tokens['access_token'])
    expect('the id token answers this login', identity['nonce'] == nonce and identity['aud'] == 'fishtank', identity)
    expect('the user keeps one id', identity['sub'] == user_id == access.get('sub'), identity)
    expect('the username is in the id token', identity['preferred_username'] == username, identity)
    expect('both tokens carry the role', ROLE in identity['roles'] and ROLE in access['roles'], identity)
    audience = access['aud'] if isinstance(access['aud'], list) else [access['aud']]
    expect('the access token is for Fishtank', 'fishtank' in audience, access)
    set_role(admin, user_id, 'DELETE')
    status, renewed = token_call(grant_type='refresh_token', refresh_token=tokens['refresh_token'])
    expect('the login renews', status == 200, renewed)
    expect('a role taken away is gone after renewing', ROLE not in claims(renewed['access_token']).get('roles', []))
    call(REALM + '/protocol/openid-connect/logout', {
        'client_id': 'fishtank', 'client_secret': SETTINGS['FISHTANK_CLIENT_SECRET'], 'refresh_token': renewed['refresh_token']})
    status, _ = token_call(grant_type='refresh_token', refresh_token=renewed['refresh_token'])
    expect('nothing renews after logging out', status == 400, status)


if __name__ == '__main__':
    main()
