# Sets up an Auth0 tenant for Fishtank with the Auth0 cli, run "auth0 login" first, then from the project root:
# python3 deploy/auth0/setup.py <name> <address> <env file> [--email]
# e.g. python3 deploy/auth0/setup.py development http://localhost:5050 .env
# It makes one application for this address and the Action that adds roles, and writes the settings to the env file.
# Running it again updates both, and leaves an env file that exists alone
import base64
import json
import os
import subprocess
import sys
import time

ACTION = 'Fishtank roles'
ROLES_CLAIM = 'https://github.com/haonan62/fishtank_api/roles'
THIRTY_DAYS = 30 * 24 * 3600


def auth0(method, path, body=None):
    command = ['auth0', 'api', method, path, '--no-input']
    if body is not None:
        command += ['--data', json.dumps(body)]
    # the cli waits for a body on stdin unless it is closed
    result = subprocess.run(command, capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=60)
    if result.returncode:
        # the command holds no secret, its output might, so only the error is shown
        sys.exit('auth0 api {} {} failed: {}'.format(method, path, result.stderr.strip()[-600:]))
    return json.loads(result.stdout) if result.stdout.strip() else None


def set_up_application(name, address):
    settings = {
        'name': name,
        'description': 'The login of the Fishtank web app at {}'.format(address),
        'app_type': 'regular_web',
        'oidc_conformant': True,
        'callbacks': [address + '/fishtank_api/auth/callback'],
        'allowed_logout_urls': [address + '/'],
        'initiate_login_uri': address + '/fishtank_api/auth/start' if address.startswith('https:') else '',
        'grant_types': ['authorization_code', 'refresh_token'],
        'token_endpoint_auth_method': 'client_secret_post',
        'jwt_configuration': {'alg': 'RS256', 'lifetime_in_seconds': 3600},
        # requests that arrive together may renew with the same refresh token, so it does not rotate,
        # it is only useful together with the client secret
        'refresh_token': {'rotation_type': 'non-rotating', 'expiration_type': 'expiring',
                          'token_lifetime': THIRTY_DAYS, 'infinite_token_lifetime': False,
                          'idle_token_lifetime': THIRTY_DAYS - 1, 'infinite_idle_token_lifetime': False},
    }
    known = [client for client in auth0('get', 'clients?fields=client_id,name&include_fields=true') if client['name'] == name]
    if known:
        return auth0('patch', 'clients/' + known[0]['client_id'], settings)
    return auth0('post', 'clients', settings)


# people log in with Google, and with --email with an email address and password too. Never turns one off
def set_up_connections(client_id, with_email):
    wanted = ['google-oauth2'] + (['Username-Password-Authentication'] if with_email else [])
    for connection in auth0('get', 'connections'):
        if connection['name'] in wanted:
            auth0('patch', 'connections/{}/clients'.format(connection['id']), [{'client_id': client_id, 'status': True}])
            print('  logins with {}'.format(connection['name']))


def set_up_roles():
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'add-roles.js')) as source:
        code = source.read()
    settings = {'name': ACTION, 'code': code, 'runtime': 'node22',
                'supported_triggers': [{'id': 'post-login', 'version': 'v3'}]}
    known = [action for action in auth0('get', 'actions/actions')['actions'] if action['name'] == ACTION]
    if known:
        action_id = known[0]['id']
        auth0('patch', 'actions/actions/' + action_id, {'name': ACTION, 'code': code})
    else:
        action_id = auth0('post', 'actions/actions', settings)['id']
    wait_until_built(action_id)
    auth0('post', 'actions/actions/{}/deploy'.format(action_id))
    bindings = auth0('get', 'actions/triggers/post-login/bindings')['bindings']
    if not any(binding['action']['id'] == action_id for binding in bindings):
        kept = [{'ref': {'type': 'binding_id', 'value': binding['id']}} for binding in bindings]
        added = {'ref': {'type': 'action_id', 'value': action_id}, 'display_name': ACTION}
        auth0('patch', 'actions/triggers/post-login/bindings', {'bindings': kept + [added]})


def wait_until_built(action_id):
    for _ in range(30):
        if auth0('get', 'actions/actions/' + action_id)['status'] == 'built':
            return
        time.sleep(1)
    sys.exit('Auth0 did not finish building the Action')


# the answer of another cli command, as json
def cli(*command):
    return json.loads(subprocess.run(['auth0', *command, '--json', '--no-input'], capture_output=True, text=True, check=True,
                                     stdin=subprocess.DEVNULL, timeout=60).stdout)


def write_settings(path, address, client):
    if os.path.exists(path):
        print('{} exists, left as it is'.format(path))
        return
    domain = next(tenant['name'] for tenant in cli('tenants', 'list') if tenant['active'])
    # "auth0 api" leaves the secret out of its answers
    secret = cli('apps', 'show', client['client_id'], '--reveal-secrets')['client_secret']
    settings = {
        'FISHTANK_URL': address,
        'FISHTANK_OIDC_ISSUER': 'https://{}/'.format(domain),
        'FISHTANK_OIDC_CLIENT_ID': client['client_id'],
        'FISHTANK_OIDC_CLIENT_SECRET': secret,
        'FISHTANK_OIDC_ROLES_CLAIM': ROLES_CLAIM,
        'FISHTANK_SECRET_KEY': base64.urlsafe_b64encode(os.urandom(32)).decode(),
    }
    with open(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as file:
        file.write(''.join('{}={}\n'.format(*setting) for setting in settings.items()))
    print('wrote the settings to {}, keep it private'.format(path))


def main():
    arguments = [argument for argument in sys.argv[1:] if argument != '--email']
    if len(arguments) != 3:
        sys.exit('Usage: python3 deploy/auth0/setup.py <name> <address> <env file> [--email]')
    name, address, env_file = 'Fishtank ({})'.format(arguments[0]), arguments[1].rstrip('/'), arguments[2]
    client = set_up_application(name, address)
    print('application {} {}'.format(name, client['client_id']))
    set_up_connections(client['client_id'], '--email' in sys.argv)
    set_up_roles()
    print('the Action "{}" adds the roles'.format(ACTION))
    write_settings(env_file, address, client)


if __name__ == '__main__':
    main()
