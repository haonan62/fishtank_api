import base64
import hashlib
import json
import logging
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from cryptography.fernet import Fernet, InvalidToken
import jwt

log = logging.getLogger(__name__)

# people wait while the provider is asked
TIMEOUT = 5
# offline_access asks for a refresh token
SCOPES = 'openid profile offline_access'
# asymmetric only, with the HS family anyone who knows the public key or the client secret could sign tokens
ALGORITHMS = ['RS256', 'PS256', 'ES256']
# the clocks of the provider and this server may differ a little
LEEWAY = 60
# a token signed with an unknown key makes the app load the keys again, at most this often
KEYS_RELOAD_SECONDS = 60


# The provider answered no: the code, the refresh token or the id token is not good
class LoginRefused(Exception):
    pass


# The provider did not answer, or not in a way that says anything about the user
class ProviderUnavailable(Exception):
    pass


# A login service that speaks OpenID Connect, such as Auth0 or Keycloak. It knows who people are and which roles they have,
# what a role may do is decided by Fishtank. Knows nothing about Flask or the database
class Provider:
    def __init__(self, issuer, client_id, client_secret, app_url, secret_key, roles_claim='roles', admin_role='fishtank-admin'):
        self.issuer = issuer
        self.client_id = client_id
        self.client_secret = client_secret
        self.app_url = app_url.rstrip('/')
        self.callback_url = self.app_url + '/fishtank_api/auth/callback'
        self.roles_claim = roles_claim
        self.admin_role = admin_role
        self._fernet = Fernet(secret_key)
        self._lock = threading.Lock()
        self._endpoints = None
        self._keys = {}
        self._keys_loaded_at = None

    # the provider set in the environment, None when there is none and people log in with a password kept by Fishtank
    @classmethod
    def from_environment(cls, environ=os.environ):
        if not environ.get('FISHTANK_OIDC_ISSUER'):
            return None
        needed = ('FISHTANK_OIDC_CLIENT_ID', 'FISHTANK_OIDC_CLIENT_SECRET', 'FISHTANK_URL', 'FISHTANK_SECRET_KEY')
        missing = [name for name in needed if not environ.get(name)]
        if missing:
            raise ValueError('FISHTANK_OIDC_ISSUER is set, please set {} as well'.format(', '.join(missing)))
        return cls(environ['FISHTANK_OIDC_ISSUER'], environ['FISHTANK_OIDC_CLIENT_ID'],
                   environ['FISHTANK_OIDC_CLIENT_SECRET'], environ['FISHTANK_URL'], environ['FISHTANK_SECRET_KEY'],
                   environ.get('FISHTANK_OIDC_ROLES_CLAIM') or 'roles',
                   environ.get('FISHTANK_OIDC_ADMIN_ROLE') or 'fishtank-admin')

    # where to send the browser to log in. prompt is None, "login" to ask again who is there, or "signup"
    def login_url(self, state, nonce, verifier, prompt=None):
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
        fields = {'client_id': self.client_id, 'redirect_uri': self.callback_url, 'response_type': 'code', 'scope': SCOPES,
                  'state': state, 'nonce': nonce, 'code_challenge': challenge, 'code_challenge_method': 'S256'}
        if prompt == 'login':
            fields['prompt'] = 'login'
        elif prompt == 'signup':
            # Auth0 opens its sign up page, other providers ignore it
            fields['screen_hint'] = 'signup'
        return '{}?{}'.format(self._endpoint('authorization_endpoint'), urllib.parse.urlencode(fields))

    # where to send the browser to log out of the provider too, None when it has no such page
    def logout_url(self, id_token=None):
        endpoint = self._endpoint('end_session_endpoint', needed=False)
        if endpoint is None:
            return None
        fields = {'client_id': self.client_id, 'post_logout_redirect_uri': self.app_url + '/'}
        if id_token is not None:
            fields['id_token_hint'] = id_token
        return '{}?{}'.format(endpoint, urllib.parse.urlencode(fields))

    # returns the tokens and the checked claims of the id token
    def exchange_code(self, code, verifier, nonce):
        tokens = self._ask_for_tokens(grant_type='authorization_code', code=code, redirect_uri=self.callback_url,
                                      code_verifier=verifier)
        claims = self._read_id_token(tokens)
        if claims.get('nonce') != nonce:
            raise LoginRefused('the id token is for another login')
        if not tokens.get('refresh_token'):
            raise LoginRefused('the provider gave no refresh token, does the application allow offline_access?')
        return tokens, claims

    def renew(self, refresh_token):
        tokens = self._ask_for_tokens(grant_type='refresh_token', refresh_token=refresh_token, scope=SCOPES)
        return tokens, self._read_id_token(tokens)

    # the refresh token is no use to anyone after this
    def revoke(self, refresh_token):
        endpoint = self._endpoint('revocation_endpoint', needed=False)
        if endpoint is not None:
            self._request(endpoint, {'token': refresh_token, 'token_type_hint': 'refresh_token',
                                     'client_id': self.client_id, 'client_secret': self.client_secret})

    def is_admin(self, claims):
        roles = claims.get(self.roles_claim)
        return isinstance(roles, list) and self.admin_role in roles

    # Refresh tokens are stored sealed, so a copy of the database alone cannot renew anyone's login
    def seal(self, text):
        return self._fernet.encrypt(text.encode()).decode()

    # None when it was sealed with another key, or more than max_age seconds ago
    def unseal(self, sealed, max_age=None):
        try:
            return self._fernet.decrypt(sealed.encode(), ttl=max_age).decode()
        except (InvalidToken, UnicodeError):
            return None

    def _ask_for_tokens(self, **fields):
        status, answer = self._request(self._endpoint('token_endpoint'), {
            'client_id': self.client_id, 'client_secret': self.client_secret, **fields})
        if status == 200 and isinstance(answer, dict):
            return answer
        error = answer.get('error') if isinstance(answer, dict) else None
        # only this error is about the user. A wrong client secret, say, is our mistake and must not log everyone out
        if error == 'invalid_grant':
            raise LoginRefused('the provider refused: invalid_grant')
        raise ProviderUnavailable('the provider answered {} {}'.format(status, error))

    def _read_id_token(self, tokens):
        token = tokens.get('id_token')
        if not isinstance(token, str):
            raise LoginRefused('the provider gave no id token')
        try:
            key = self._key(jwt.get_unverified_header(token).get('kid'))
            return jwt.decode(token, key, algorithms=ALGORITHMS, audience=self.client_id, issuer=self.issuer, leeway=LEEWAY,
                              options={'require': ['iss', 'aud', 'exp', 'iat', 'sub']})
        except jwt.PyJWTError as e:
            raise LoginRefused('the id token is not good: {}'.format(e))

    def _key(self, key_id):
        with self._lock:
            now = time.monotonic()
            if key_id not in self._keys and (self._keys_loaded_at is None or now - self._keys_loaded_at > KEYS_RELOAD_SECONDS):
                loaded = {}
                for key in self._get(self._endpoint_unlocked('jwks_uri')).get('keys', []):
                    try:
                        loaded[key.get('kid')] = jwt.PyJWK(key)
                    except jwt.PyJWTError:
                        continue  # a kind of key we do not use, e.g. for encryption
                self._keys, self._keys_loaded_at = loaded, now
            if key_id not in self._keys:
                raise LoginRefused('the id token is signed with an unknown key')
            return self._keys[key_id]

    def _endpoint(self, name, needed=True):
        with self._lock:
            return self._endpoint_unlocked(name, needed)

    # loaded when first needed, so the app starts and serves visitors when the provider is down
    def _endpoint_unlocked(self, name, needed=True):
        if self._endpoints is None:
            endpoints = self._get(self.issuer.rstrip('/') + '/.well-known/openid-configuration')
            if endpoints.get('issuer') != self.issuer:
                raise ProviderUnavailable('the provider calls itself {}, FISHTANK_OIDC_ISSUER must be the same'.format(
                    endpoints.get('issuer')))
            self._endpoints = endpoints
        if needed and not self._endpoints.get(name):
            raise ProviderUnavailable('the provider has no {}'.format(name))
        return self._endpoints.get(name)

    def _get(self, url):
        status, answer = self._request(url)
        if status != 200 or not isinstance(answer, dict):
            raise ProviderUnavailable('{} answered {}'.format(url, status))
        return answer

    # returns the status and the json of the answer, the only place that talks to the provider
    def _request(self, url, fields=None):
        data = urllib.parse.urlencode(fields).encode() if fields is not None else None
        request = urllib.request.Request(url, data=data, headers={'Accept': 'application/json', 'User-Agent': 'fishtank'})
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
                status, body = response.status, response.read()
        except urllib.error.HTTPError as e:
            with e:
                status, body = e.code, e.read()
        except OSError as e:
            raise ProviderUnavailable('{} does not answer: {}'.format(url, e))
        try:
            return status, json.loads(body)
        except ValueError:
            return status, None
