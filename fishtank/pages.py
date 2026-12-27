# The web ui is one index.html for every page. Chat apps and search engines read a page without running it, so Flask
# fills in the title, description and picture of the page that was asked for, and answers robots.txt and sitemap.xml
from html import escape
import os
import re

from flask import Response, request

from fishtank.models.fish import Fish
from fishtank.models.fishtank_record import FishtankRecord
from fishtank.models.other_species import KINDS, PLANT, SHRIMP, SNAIL
from fishtank.simulation.conflicts import range_text
from fishtank.simulation.stocking import display_name

SITE_NAME = 'Fishtank'
DEFAULT_TITLE = 'Fishtank: which tropical fish can share a tank?'
DEFAULT_DESCRIPTION = 'Find out which tropical fish can share a tank, and build one in harmony.'
ICON_PATH = '/icons/icon-512.png'
DESCRIPTION_MAX_LENGTH = 300
# how many species the preview of a shared tank names
SPECIES_NAMED = 4

KIND_NAMES = {PLANT: 'plants', SHRIMP: 'shrimp', SNAIL: 'snails'}

# path: (title, description), the pages search engines may list besides the fish
PUBLIC_PAGES = {
    '': (DEFAULT_TITLE, DEFAULT_DESCRIPTION),
    'fish': ('All fish · Fishtank', 'Search over a thousand tropical fish by name, family, temperament or the water they need.'),
    'plants': ('Aquarium plants · Fishtank', 'Popular aquarium plants with the light and water they need, and which fish leave them alone.'),
    'shrimp': ('Aquarium shrimp · Fishtank', 'Freshwater shrimp for the aquarium, the water they need, and which fish would eat them.'),
    'snails': ('Aquarium snails · Fishtank', 'Freshwater snails for the aquarium, the water they need, and which fish would eat them.'),
    'guide': ('Start a new tank · Fishtank', 'Get the water of a new tank ready before the fish arrive, step by step.'),
    'privacy': ('Privacy · Fishtank', 'What Fishtank keeps about you, and for how long.'),
    'terms': ('Terms · Fishtank', 'The terms of using Fishtank, and where its data and photos come from.'),
}


class Page:
    def __init__(self, title=SITE_NAME, description=DEFAULT_DESCRIPTION, image=None, listed=False, status=200):
        self.title = title
        self.description = description
        # the address of a picture on another site, the site's icon otherwise
        self.image = image
        # whether search engines may list it
        self.listed = listed
        self.status = status


# FISHTANK_URL is the public address, without it the one the request was made to
def site_url():
    return (os.environ.get('FISHTANK_URL') or request.host_url).rstrip('/')


def cut(text, length):
    return text if len(text) <= length else text[:length - 1].rstrip() + '…'


TEMPERAMENTS = {
    'peaceful': 'Peaceful with other species',
    'aggressive/territorial': 'Territorial, does not share a tank with other species',
    'aggressive to smaller': 'Attacks fish smaller than itself',
}


def fish_page(fish_id):
    fish = Fish.get_or_none(Fish.id == int(fish_id)) if fish_id.isdecimal() and len(fish_id) < 10 else None
    if fish is None:
        return Page(status=404)
    name = display_name(fish)
    title = name if fish.common_name is None else '{} ({})'.format(name, fish.scientific_name)
    facts = [TEMPERAMENTS.get(fish.cross_species_temperament, 'Temperament not known yet'),
             range_text('temperature', fish), 'pH ' + range_text('ph', fish)]
    if fish.size_max is not None:
        facts.append('up to {} cm'.format(fish.size_max))
    description = '{}. See which fish can share a tank with it.'.format(', '.join(facts))
    picture = fish.pictures.first()
    if picture is not None:
        # the licences ask for the credit wherever the photo is shown
        description += ' Photo: {}'.format(picture.credit())
    return Page('{} · Fishtank'.format(title), description, picture and picture.url, listed=not fish.is_retired())


# whoever has the link may see a shared tank, search engines do not list it
def shared_page(token):
    record = FishtankRecord.find_shared(token)
    if record is None:
        return Page(status=404)
    entries = sorted(record.entries(), key=lambda entry: -entry.count)
    named = ['{} {}'.format(entry.count, display_name(entry.fish)) for entry in entries[:SPECIES_NAMED]]
    if len(entries) > SPECIES_NAMED:
        named.append('{} more species'.format(len(entries) - SPECIES_NAMED))
    kinds = {species.kind for species, _ in record.other_species()}
    named += [KIND_NAMES[kind] for kind in KINDS if kind in kinds]
    litres = record.length * record.width * record.height / 1000
    description = '{:,.0f} litres, {}.'.format(litres, ', '.join(named) if named else 'no fish yet')
    if record.owner_id is not None:
        description = 'A tank by {}: {}'.format(record.owner.username, description)
    return Page('{} · Fishtank'.format(record.name or 'A shared tank'), description)


def find_page(path):
    path = path.strip('/')
    if path in PUBLIC_PAGES:
        return Page(*PUBLIC_PAGES[path], listed=True)
    first, _, rest = path.partition('/')
    if first == 'fish' and rest:
        return fish_page(rest)
    if first == 'shared' and rest:
        return shared_page(rest)
    return Page()


def meta(name, content, attribute='property'):
    return '<meta {}="{}" content="{}" />'.format(attribute, name, escape(content))


def head_tags(page, path):
    description = cut(page.description, DESCRIPTION_MAX_LENGTH)
    tags = ['<title>{}</title>'.format(escape(page.title)), meta('description', description, 'name')]
    if page.listed:
        address = '{}/{}'.format(site_url(), path.strip('/'))
        tags += ['<link rel="canonical" href="{}" />'.format(escape(address)), meta('og:url', address)]
    else:
        tags.append(meta('robots', 'noindex', 'name'))
    tags += [meta('og:site_name', SITE_NAME), meta('og:type', 'website'), meta('og:title', page.title),
             meta('og:description', description), meta('og:image', page.image or site_url() + ICON_PATH),
             # a photo is shown large, the icon small
             meta('twitter:card', 'summary_large_image' if page.image else 'summary', 'name')]
    return '\n    '.join(tags)


# index_path is the built index.html, its own title and description are replaced
def render_page(index_path, path):
    with open(index_path, encoding='utf-8') as built:
        html = built.read()
    page = find_page(path)
    html = re.sub(r'\s*<title>.*?</title>|\s*<meta name="description"[^>]*>', '', html, flags=re.DOTALL)
    html = html.replace('</head>', '  {}\n  </head>'.format(head_tags(page, path)), 1)
    response = Response(html, status=page.status, mimetype='text/html')
    # it names the current assets, so it is checked with the server every time
    response.headers['Cache-Control'] = 'no-cache'
    return response


# The api is not closed to search engines, the ones that run the ui need it to see any fish
def robots():
    lines = ['User-agent: *', 'Disallow: /admin', 'Disallow: /my-tanks', 'Disallow: /account', '',
             'Sitemap: {}/sitemap.xml'.format(site_url()), '']
    return Response('\n'.join(lines), mimetype='text/plain')


def sitemap():
    paths = list(PUBLIC_PAGES)
    paths += ['fish/{}'.format(fish_id) for (fish_id,) in
              Fish.select(Fish.id).where(Fish.retired_at.is_null()).order_by(Fish.id).tuples()]
    urls = ''.join('<url><loc>{}</loc></url>\n'.format(escape('{}/{}'.format(site_url(), path))) for path in paths)
    return Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                    '{}</urlset>\n'.format(urls), mimetype='application/xml')
