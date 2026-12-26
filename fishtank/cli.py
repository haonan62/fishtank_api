import click

from fishtank.api.auth import check_new_credentials
from fishtank.api.users import LastAdminError, change_role
from fishtank.backup import DEFAULT_KEEP, RATE_LIMIT_RETENTION, BackupError, make_backup
from fishtank.db import database, utcnow
from fishtank.models.rate_limit import RateLimitHit
from fishtank.models.user import ROLE_ADMIN, ROLES, User


# "flask --app fishtank create-admin <username>" makes the first admin, admins can then promote other users
def register_commands(app):
    def refuse_with_provider():
        if app.config['FISHTANK_OIDC'] is not None:
            raise click.ClickException('A login provider is set, give the user the role "{}" there'.format(
                app.config['FISHTANK_OIDC'].admin_role))

    @app.cli.command('create-admin')
    @click.argument('username')
    @click.password_option()
    def create_admin(username, password):
        refuse_with_provider()
        problem = check_new_credentials(username, password)
        if problem is not None:
            raise click.ClickException(problem[1])
        if User.get_or_none(User.username == username) is not None:
            raise click.ClickException('{} already exists, use "flask --app fishtank set-role {} admin"'.format(username, username))
        User.create_with_password(username, password, role=ROLE_ADMIN)
        click.echo('{} is now an admin'.format(username))

    @app.cli.command('set-role')
    @click.argument('username')
    @click.argument('role', type=click.Choice(ROLES))
    def set_role(username, role):
        refuse_with_provider()
        user = User.get_or_none(User.username == username)
        if user is None:
            raise click.ClickException('no such user: {}'.format(username))
        try:
            change_role(user, role)
        except LastAdminError as e:
            raise click.ClickException(str(e))
        click.echo('{} is now {}'.format(user.username, role))

    # An account made before there was a login provider keeps its tanks when it is linked to the same person there
    @app.cli.command('link-login')
    @click.argument('username')
    @click.argument('subject')
    def link_login(username, subject):
        user = User.get_or_none(User.username == username)
        if user is None:
            raise click.ClickException('no such user: {}'.format(username))
        other = User.get_or_none(User.oidc_subject == subject)
        if other is not None and other != user:
            raise click.ClickException('{} is already linked to {}'.format(subject, other.username))
        user.oidc_subject = subject
        user.save(only=[User.oidc_subject])
        click.echo('{} now logs in as {}'.format(user.username, subject))

    # meant to run weekly from cron, see README.md
    @app.cli.command('backup')
    @click.argument('folder')
    @click.option('--keep', default=DEFAULT_KEEP, show_default=True, help='How many backups to keep, older ones are removed')
    def backup(folder, keep):
        # rate limits hold ip addresses, which neither the app nor a backup needs once their window has passed
        RateLimitHit.delete().where(RateLimitHit.created_at <= utcnow() - RATE_LIMIT_RETENTION).execute()
        try:
            path, removed = make_backup(database.database, folder, keep)
        except (BackupError, OSError) as e:
            raise click.ClickException(str(e))
        click.echo('wrote {}, removed {} older'.format(path, len(removed)))
