import base64
from datetime import timedelta
import hashlib
import json
import os
import shutil
import tempfile
import time
import unittest
import urllib.parse

from cryptography.fernet import Fernet
from cryptography.hazmat.primitives.asymmetric import rsa
import jwt

from fishtank import create_app, oidc
from fishtank.db import SEED_DATABASE, use_database, utcnow
from fishtank.models.review import AuditEvent
from fishtank.models.user import ROLE_ADMIN, AuthToken, User
from tests.api_test_case import PREFIX, ApiTestCase

# Logging in at an OpenID Connect provider. The provider here is a fake one with its own signing key,
# it answers what Auth0 and Keycloak answer, without the network

ISSUER = 'https://login.example.org/'
APP = 'https://fishtank.example.org'
CLIENT_ID, CLIENT_SECRET = 'fishtank', 'client secret'
ROLES = 'https://example.org/roles'
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


class FakeProvider(oidc.Provider):
    def __init__(self):
        super().__init__(ISSUER, CLIENT_ID, CLIENT_SECRET, APP, Fernet.generate_key(), ROLES)
        self.down = False
        self.refresh_tokens = {}  # refresh token -> subject
        self.roles = {}  # subject -> roles
        self.codes = {}  # code -> (subject, nonce, challenge)
        self.claims = {}  # what the next id tokens say instead
        self.signing_key = KEY
        self.error = None  # an answer for every request for tokens
        self.renewals = 0
        self.rotate = False

    # what happens on the provider's own pages: someone logs in and is sent back with a code
    def log_in(self, url, subject):
        fields = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))
        code = 'code-{}'.format(len(self.codes))
        self.codes[code] = (subject, fields['nonce'], fields['code_challenge'])
        return code, fields['state']

    def _request(self, url, fields=None):
        if self.down:
            raise oidc.ProviderUnavailable('down')
        if url == ISSUER + '.well-known/openid-configuration':
            return 200, {'issuer': ISSUER, **{name: ISSUER + name for name in (
                'authorization_endpoint', 'token_endpoint', 'jwks_uri', 'end_session_endpoint', 'revocation_endpoint')}}
        if url == ISSUER + 'jwks_uri':
            return 200, {'keys': [{**json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(KEY.public_key())), 'kid': 'key-1'}]}
        assert (fields['client_id'], fields['client_secret']) == (CLIENT_ID, CLIENT_SECRET)
        if url == ISSUER + 'revocation_endpoint':
            self.refresh_tokens.pop(fields['token'], None)
            return 200, None
        assert url == ISSUER + 'token_endpoint'
        if self.error is not None:
            return self.error
        if fields['grant_type'] == 'authorization_code':
            subject, nonce, challenge = self.codes.pop(fields['code'], (None, None, None))
            sent = base64.urlsafe_b64encode(hashlib.sha256(fields['code_verifier'].encode()).digest()).rstrip(b'=').decode()
            if subject is None or sent != challenge:
                return 400, {'error': 'invalid_grant'}
            refresh_token = 'refresh-{}'.format(len(self.refresh_tokens))
            self.refresh_tokens[refresh_token] = subject
            return 200, {'id_token': self.id_token(subject, nonce=nonce), 'refresh_token': refresh_token}
        self.renewals += 1
        subject = self.refresh_tokens.get(fields['refresh_token'])
        if subject is None:
            return 403, {'error': 'invalid_grant'}
        answer = {'id_token': self.id_token(subject)}
        if self.rotate:
            del self.refresh_tokens[fields['refresh_token']]
            answer['refresh_token'] = 'rotated-{}'.format(self.renewals)
            self.refresh_tokens[answer['refresh_token']] = subject
        return 200, answer

    def id_token(self, subject, **claims):
        now = int(time.time())
        payload = {'iss': ISSUER, 'aud': CLIENT_ID, 'sub': subject, 'iat': now, 'exp': now + 3600,
                   'name': 'private.name@example.org', ROLES: self.roles.get(subject, []), **claims, **self.claims}
        return jwt.encode(payload, self.signing_key, algorithm='RS256', headers={'kid': 'key-1'})


class ProviderTestCase(ApiTestCase):

    def setUp(self):
        directory = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, directory)
        self.provider = FakeProvider()
        self.app = create_app(os.path.join(directory, 'fishtank.db'), self.provider)
        self.addCleanup(use_database, SEED_DATABASE)
        self.browser = self.new_browser()
        self.client = self.app.test_client(use_cookies=False)

    def new_browser(self):
        return self.app.test_client()

    def get(self, path, browser=None):
        return (browser or self.browser).get(PREFIX + path, base_url=APP)

    def send(self, method, path, json=None, browser=None):
        browser = browser or self.browser
        csrf = browser.get_cookie('fishtank_csrf', domain='fishtank.example.org')
        return browser.open(PREFIX + path, method=method, json=json, base_url=APP,
                            headers={'X-CSRF-Token': csrf.value} if csrf else {})

    def start(self, path='/auth/start', browser=None):
        return self.get(path, browser).headers['Location']

    # the whole way there and back, returns where the browser ends up
    def log_in(self, subject='auth0|1', path='/auth/start', browser=None):
        code, state = self.provider.log_in(self.start(path, browser), subject)
        return self.finish(code, state, browser)

    def finish(self, code, state, browser=None):
        response = self.get('/auth/callback?' + urllib.parse.urlencode({'code': code, 'state': state}), browser)
        self.assertEqual(response.status_code, 302)
        return response.headers['Location']

    def me(self, browser=None):
        return self.get('/auth/me', browser)

    def make_check_due(self):
        AuthToken.update(next_check_at=utcnow() - timedelta(seconds=1)).execute()


class LoginTest(ProviderTestCase):

    def test_the_ui_can_ask_how_people_log_in(self):
        self.assertEqual(self.get('/auth/options').get_json(), {'status': 'success', 'provider': True})

    def test_the_browser_is_sent_to_the_provider(self):
        url = urllib.parse.urlsplit(self.start())
        fields = dict(urllib.parse.parse_qsl(url.query))
        self.assertEqual(url.netloc, 'login.example.org')
        self.assertEqual(fields['redirect_uri'], APP + '/fishtank_api/auth/callback')
        self.assertEqual((fields['response_type'], fields['code_challenge_method']), ('code', 'S256'))
        self.assertIn('offline_access', fields['scope'])
        self.assertNotIn('prompt', fields)
        self.assertIn('prompt=login', self.start('/auth/start?prompt=login'))
        # Auth0 refuses to open its sign up page when people can only log in with Google
        self.assertNotIn('signup', self.start('/auth/start?prompt=signup'))

    def test_a_first_login_makes_a_user_without_showing_who_they_are(self):
        self.assertEqual(self.log_in(path='/auth/start?next=/tanks/abc'), '/tanks/abc?login=new')
        user = self.me().get_json()['user']
        self.assertRegex(user['username'], r'^fishkeeper-\d{6}$')
        self.assertEqual(user['role'], 'user')

    def test_the_same_person_is_the_same_user(self):
        self.log_in()
        first = self.me().get_json()['user']
        phone = self.new_browser()
        self.assertEqual(self.log_in(browser=phone), '/?login=ok')
        self.assertEqual(self.me(phone).get_json()['user'], first)
        self.log_in('google-oauth2|2', browser=phone)
        self.assertNotEqual(self.me(phone).get_json()['user']['id'], first['id'])

    def test_the_cookies_are_protected(self):
        response = self.get('/auth/start')
        login = next(cookie for cookie in response.headers.getlist('Set-Cookie') if 'fishtank_login' in cookie)
        self.assertTrue(login.startswith('__Host-fishtank_login='))
        for part in ('Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/'):
            self.assertIn(part, login)
        self.assertEqual(response.headers['Cache-Control'], 'no-store')

    def test_an_expired_session_does_not_get_in_the_way(self):
        self.log_in()
        AuthToken.delete().execute()
        self.assertEqual(self.log_in(), '/?login=ok')
        self.assertEqual(self.me().status_code, 200)

    def test_a_user_can_save_a_tank_and_nobody_needs_a_password(self):
        self.log_in()
        self.assertEqual(self.send('POST', '/fishtanks', {}).status_code, 201)
        self.assertEqual(len(self.get('/fishtanks').get_json()['fishtanks']), 1)
        self.assertIsNone(User.authenticate(User.get().username, ''))

    def test_the_refresh_token_is_not_stored_readable(self):
        self.log_in()
        stored = AuthToken.get().refresh_token
        self.assertNotIn('refresh-0', stored)
        self.assertEqual(self.provider.unseal(stored), 'refresh-0')

    def test_only_pages_of_this_site_are_returned_to(self):
        for page in ('https://evil.example', '//evil.example', '/\\evil.example', '\\\\evil.example', 'evil', '/\t/evil.example',
                     'javascript:alert(1)'):
            with self.subTest(page=page):
                self.assertEqual(self.log_in(path='/auth/start?next=' + urllib.parse.quote(page, safe='')),
                                 '/?login=new' if page.startswith('https') else '/?login=ok')

    def test_the_page_keeps_its_own_query(self):
        page = urllib.parse.quote('/fish?q=neon tetra&login=x', safe='')
        self.assertEqual(self.log_in(path='/auth/start?next=' + page), '/fish?q=neon+tetra&login=new')


class RefusedLoginTest(ProviderTestCase):

    def assert_refused(self, location, outcome='failed'):
        self.assertEqual(location, '/?login=' + outcome)
        self.assertEqual(self.me().status_code, 401)
        self.assertEqual(User.select().count(), 0)

    def test_a_login_started_in_another_browser(self):
        code, state = self.provider.log_in(self.start(browser=self.new_browser()), 'auth0|1')
        self.assert_refused(self.finish(code, state))
        self.start()
        self.assert_refused(self.finish(code, state))

    def test_a_callback_works_once(self):
        code, state = self.provider.log_in(self.start(), 'auth0|1')
        self.finish(code, state)
        other = self.new_browser()
        self.assertEqual(self.finish(code, state, other), '/?login=failed')

    def test_id_tokens_that_are_not_good(self):
        for claims in ({'nonce': 'another'}, {'iss': 'https://evil.example/'}, {'aud': 'another app'},
                       {'exp': int(time.time()) - 3600}):
            with self.subTest(claims=claims):
                self.provider.claims = claims
                self.assert_refused(self.log_in())

    def test_an_id_token_signed_by_someone_else(self):
        self.provider.signing_key = OTHER_KEY
        self.assert_refused(self.log_in())

    def test_id_tokens_with_a_weak_signature(self):
        good = self.provider.id_token
        claims = jwt.decode(good('auth0|1'), options={'verify_signature': False})
        for token in (jwt.encode(claims, None, algorithm='none', headers={'kid': 'key-1'}),
                      jwt.encode(claims, CLIENT_SECRET.ljust(32), algorithm='HS256', headers={'kid': 'key-1'})):
            self.provider.id_token = lambda subject, **more: token
            self.assert_refused(self.log_in())

    def test_someone_who_changes_their_mind(self):
        state = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(self.start('/auth/start?next=/fish')).query))['state']
        location = self.get('/auth/callback?error=access_denied&state=' + state).headers['Location']
        self.assertEqual(location, '/fish?login=cancelled')

    def test_a_provider_that_is_down(self):
        self.provider.down = True
        self.assert_refused(self.start(), 'unavailable')

    def test_a_wrong_client_secret_is_not_the_users_fault(self):
        self.provider.error = (401, {'error': 'invalid_client'})
        self.assert_refused(self.log_in(), 'unavailable')


class RoleTest(ProviderTestCase):

    def test_the_role_comes_from_the_token(self):
        self.provider.roles['auth0|1'] = ['fishtank-admin']
        self.log_in()
        self.assertEqual(self.me().get_json()['user']['role'], ROLE_ADMIN)
        self.assertEqual(self.get('/users').status_code, 200)

    def test_other_roles_give_nothing(self):
        for roles in (['admin'], 'fishtank-admin', {'fishtank-admin': True}, None):
            self.provider.roles['auth0|1'] = roles
            self.log_in()
            self.assertEqual(self.get('/users').status_code, 403)

    def test_a_role_is_taken_away_within_minutes_even_from_the_last_admin(self):
        self.provider.roles['auth0|1'] = ['fishtank-admin']
        self.log_in()
        self.provider.roles['auth0|1'] = []
        self.assertEqual(self.get('/users').status_code, 200)
        self.make_check_due()
        self.assertEqual(self.get('/users').status_code, 403)
        changes = [json.loads(event.details) for event in AuditEvent.select().order_by(AuditEvent.id)]
        self.assertEqual([(change['from'], change['to'], change['via']) for change in changes],
                         [('user', 'admin', 'provider'), ('admin', 'user', 'provider')])

    def test_roles_cannot_be_changed_in_fishtank(self):
        self.provider.roles['auth0|1'] = ['fishtank-admin']
        self.log_in()
        response = self.send('PATCH', '/users/{}'.format(User.get().id), {'role': 'user'})
        self.assertEqual(response.status_code, 409)
        for command in (['set-role', User.get().username, 'user'], ['create-admin', 'bob', '--password', 'correct horse']):
            self.assertIn('fishtank-admin', self.app.test_cli_runner().invoke(args=command).output)


class RenewalTest(ProviderTestCase):

    def setUp(self):
        super().setUp()
        self.log_in()

    def test_the_provider_is_not_asked_every_time(self):
        for _ in range(3):
            self.me()
        self.assertEqual(self.provider.renewals, 0)
        self.make_check_due()
        for _ in range(3):
            self.assertEqual(self.me().status_code, 200)
        self.assertEqual(self.provider.renewals, 1)

    def test_a_user_blocked_at_the_provider_is_logged_out(self):
        self.provider.refresh_tokens.clear()
        self.make_check_due()
        self.assertEqual(self.me().status_code, 401)
        self.assertEqual(AuthToken.select().count(), 0)

    def test_a_provider_that_is_down_logs_nobody_out(self):
        self.provider.down = True
        self.make_check_due()
        self.assertEqual(self.me().status_code, 200)
        self.assertEqual(self.new_browser().get(PREFIX + '/fish', base_url=APP).status_code, 200)
        self.assertEqual(self.client.get('/readyz').status_code, 200)

    def test_a_mistake_in_our_settings_logs_nobody_out(self):
        self.provider.error = (401, {'error': 'invalid_client'})
        self.make_check_due()
        self.assertEqual(self.me().status_code, 200)

    def test_a_new_refresh_token_replaces_the_old_one(self):
        self.provider.rotate = True
        for _ in range(3):
            self.make_check_due()
            self.assertEqual(self.me().status_code, 200)
        self.assertEqual(self.provider.unseal(AuthToken.get().refresh_token), 'rotated-3')

    def test_a_token_for_someone_else_ends_the_login(self):
        self.provider.claims = {'sub': 'auth0|other'}
        self.make_check_due()
        self.assertEqual(self.me().status_code, 401)

    def test_another_secret_key_ends_the_login(self):
        AuthToken.update(refresh_token=FakeProvider().seal('refresh-0')).execute()
        self.make_check_due()
        self.assertEqual(self.me().status_code, 401)


class AccountTest(ProviderTestCase):

    def setUp(self):
        super().setUp()
        self.log_in()

    def test_logging_out_ends_the_login_at_the_provider_too(self):
        url = urllib.parse.urlsplit(self.send('POST', '/auth/logout').get_json()['logout_url'])
        fields = dict(urllib.parse.parse_qsl(url.query))
        self.assertEqual((url.netloc, fields['post_logout_redirect_uri']), ('login.example.org', APP + '/'))
        self.assertIn('id_token_hint', fields)
        self.assertEqual(self.provider.refresh_tokens, {})
        self.assertEqual(AuthToken.select().count(), 0)

    def test_logging_out_works_while_the_provider_is_down(self):
        self.provider.down = True
        response = self.send('POST', '/auth/logout')
        self.assertEqual((response.status_code, response.get_json()['logout_url']), (200, None))
        self.assertEqual(AuthToken.select().count(), 0)

    def test_choosing_a_username(self):
        self.assertEqual(self.send('PATCH', '/auth/me', {'username': 'alice'}).get_json()['user']['username'], 'alice')
        self.assertEqual(self.send('PATCH', '/auth/me', {'username': 'Alice'}).status_code, 200)
        bob = self.new_browser()
        self.log_in('auth0|2', browser=bob)
        self.assertEqual(self.send('PATCH', '/auth/me', {'username': 'ALICE'}, bob).status_code, 409)
        for body in ({'username': 'a b'}, {'username': None}, {}, {'username': 'carol', 'role': 'admin'}):
            self.assertEqual(self.send('PATCH', '/auth/me', body, bob).status_code, 400)

    def test_changes_need_the_csrf_token(self):
        response = self.browser.patch(PREFIX + '/auth/me', json={'username': 'alice'}, base_url=APP)
        self.assertEqual(response.status_code, 403)

    def test_removing_the_account_needs_a_recent_login(self):
        AuthToken.update(created_at=utcnow() - timedelta(hours=1)).execute()
        response = self.send('DELETE', '/auth/me', {})
        self.assertEqual((response.status_code, response.get_json()['field']), (403, 'login'))
        self.log_in()
        response = self.send('DELETE', '/auth/me', {})
        self.assertEqual(response.status_code, 200)
        self.assertIn('login.example.org', response.get_json()['logout_url'])
        self.assertEqual(User.select().count(), 0)

    def test_passwords_are_not_used(self):
        for path in ('/auth/register', '/auth/login'):
            self.assertEqual(self.call('POST', path, {'username': 'alice', 'password': 'correct horse'}).status_code, 409)
        self.assertEqual(self.send('POST', '/auth/password', {}).status_code, 409)


# from passwords to a provider and back, which only takes the settings
class SwitchTest(ApiTestCase):

    def switch(self, provider):
        self.app.config['FISHTANK_OIDC'] = provider

    def test_logins_of_the_other_kind_end(self):
        token = self.register()
        self.switch(FakeProvider())
        self.call('GET', '/auth/me', token=token, expected_status=401)
        self.switch(None)
        self.call('POST', '/auth/login', {'username': 'alice', 'password': 'correct horse'}, expected_status=200)
        token, _ = AuthToken.issue(User.get(), refresh_token='sealed', next_check_at=utcnow() + timedelta(days=1))
        self.call('GET', '/auth/me', token=token, expected_status=401)

    def test_an_account_is_linked_to_the_same_person_at_the_provider(self):
        self.register('alice')
        self.register('bob')
        run = self.app.test_cli_runner().invoke
        self.assertEqual(run(args=['link-login', 'alice', 'auth0|1']).exit_code, 0)
        self.assertEqual(User.get(User.username == 'alice').oidc_subject, 'auth0|1')
        self.assertNotEqual(run(args=['link-login', 'bob', 'auth0|1']).exit_code, 0)
        self.assertNotEqual(run(args=['link-login', 'carol', 'auth0|2']).exit_code, 0)

    def test_without_a_provider_nothing_changes(self):
        self.assertIs(self.call('GET', '/auth/options').get_json()['provider'], False)
        self.assertEqual(self.call('GET', '/auth/start?next=/fish').headers['Location'], '/fish')
        self.assertEqual(self.call('GET', '/auth/callback?code=1&state=2').headers['Location'], '/?login=failed')
        self.assertEqual(self.call('PATCH', '/auth/me', {'username': 'x'}, token=self.register()).status_code, 409)


class SettingsTest(unittest.TestCase):

    def test_no_issuer_means_no_provider(self):
        self.assertIsNone(oidc.Provider.from_environment({}))

    def test_missing_settings_stop_the_app_with_their_names(self):
        with self.assertRaisesRegex(ValueError, 'FISHTANK_OIDC_CLIENT_SECRET.*FISHTANK_SECRET_KEY'):
            oidc.Provider.from_environment({'FISHTANK_OIDC_ISSUER': ISSUER, 'FISHTANK_OIDC_CLIENT_ID': 'x', 'FISHTANK_URL': APP})

    def test_an_issuer_that_calls_itself_something_else(self):
        provider = FakeProvider()
        provider.issuer = 'https://login.example.org'
        with self.assertRaises(oidc.ProviderUnavailable):
            provider.login_url('state', 'nonce', 'verifier')


if __name__ == '__main__':
    unittest.main()
