"""Negative checks on in-memory copies only. No test runner from 61 is invoked."""
from copy import deepcopy
from pathlib import Path
import runpy

gate = runpy.run_path(str(Path(__file__).with_name('spremnost-65.py')))
docs, hashes = gate['collect']()
review, status = gate['review'], gate['status']
if len(review(docs, hashes)) != 6:
    raise RuntimeError('izostavljene integracije')


def reject(fn, *args):
    try:
        fn(*args)
    except gate['Block']:
        return
    raise RuntimeError('ocekivana blokada')


def mutate_missing(data):
    data['run']['node'].pop()


def mutate_duplicate(data):
    data['run']['browser'][0] = data['run']['browser'][1]


def mutate_skip(data):
    data['run']['node'][0][1] = 'SKIP'


def mutate_failure(data):
    data['run']['browser'][0][1] = 'FAIL'


def mutate_variant(data):
    data['run']['varijante'].pop()


def mutate_integration(data):
    data['run']['izostavljeno'].clear()


def mutate_stale(data):
    data['run']['sume']['test-tolerancija.mjs'] = '0'*64


def mutate_log(data):
    data['node'][1] = 'OK test-nepostojeci.mjs'


def mutate_counts(data):
    data['run']['trojke']['pitanja'] = 81


def mutate_release(data):
    data['packages']['paketi'][0]['odbijanje'] = []


def mutate_version(data):
    data['packages']['kod'] = '17'


def mutate_play(data):
    data['play']['spremno_za_objavu'] = True


cases = [mutate_missing, mutate_duplicate, mutate_skip, mutate_failure, mutate_variant,
         mutate_integration, mutate_stale, mutate_log, mutate_counts, mutate_release,
         mutate_version, mutate_play]
for change in cases:
    copy = deepcopy(docs)
    change(copy)
    reject(review, copy, hashes)

reject(gate['baseline'], b'{}')
compare = gate['compare']
reject(compare, hashes, {}, set(), set())
reject(compare, hashes, dict(hashes, **{'server.js':'0'*64}), set(), set())
reject(compare, hashes, hashes, set(), {'scripts/test-novi.mjs'})
reject(review, docs, dict(hashes, **{'www/index.html':'0'*64}))

root = gate['ROOT']
expected = gate['expected_scope'](gate['baseline']((root/gate['BASE']).read_bytes()))
for name in ['novi.aab','NOVI.APK']:
    def simulated_walk(path, onerror):
        yield from gate['os'].walk(path, onerror=onerror)
        yield path/'android/app/build/outputs', [], [name]

    current = gate['scope'](simulated_walk)
    if current != expected | {'android/app/build/outputs/'+name}:
        raise RuntimeError('popis arhiva')
    reject(compare, hashes, hashes, expected, current)

for channel, expected in [('lokalno',0),('interni',2),('zatvoreni',2),('produkcija',2),('drugo',1)]:
    if status(channel, True) != expected or status(channel, False) != 1:
        raise RuntimeError(channel)
print('OK: 1 izvorni presek,', len(cases)+7, 'odbijenih izmena u memoriji, 10 odluka.')
