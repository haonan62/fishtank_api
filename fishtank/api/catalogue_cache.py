import gzip
import hashlib
from threading import Lock

from flask import Response, request

from fishtank.db import database


# The catalogue is the largest answer of the api and the same for every visitor. Reading and compressing it takes the
# small server much longer than sending it, so the compressed answer is kept until a fish or picture changes
# Only the compressed bytes are kept, about 50 KB per kind of answer
class CatalogueCache:
    def __init__(self):
        self.lock = Lock()
        self.kept = {}

    # name tells the kinds of answers apart, make returns the json response to keep
    def answer(self, name, make):
        # read before the fish: a change made in between is then only answered once too often, never kept too long
        version = database.execute_sql('SELECT version FROM catalogue_state').fetchone()[0]
        entry = self.kept.get(name)
        if entry is None or entry[0] != version:
            # visitors arriving together wait for one answer instead of each making their own
            with self.lock:
                entry = self.kept.get(name)
                if entry is None or entry[0] < version:
                    body = make().get_data()
                    # weak, the same catalogue compressed or not counts as the same
                    entry = (version, gzip.compress(body, compresslevel=6), hashlib.sha256(body).hexdigest()[:32])
                    self.kept[name] = entry
        _, packed, tag = entry
        return self.response(packed, tag)

    def response(self, packed, tag):
        if 'gzip' in request.headers.get('Accept-Encoding', ''):
            response = Response(packed, mimetype='application/json')
            response.headers['Content-Encoding'] = 'gzip'
        else:
            response = Response(gzip.decompress(packed), mimetype='application/json')
        response.vary.add('Accept-Encoding')
        # admins get another answer at the same address, so browsers may keep it but have to ask every time,
        # and get an empty 304 when the catalogue is still the same
        response.headers['Cache-Control'] = 'private, no-cache'
        response.set_etag(tag, weak=True)
        return response.make_conditional(request)
