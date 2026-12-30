"""Read-only review of snapshot 65. No execution of project scripts or deployment."""
import argparse
import hashlib
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE = 'arhiva/spremnost-65/pocetno.json'
PIN = '506a108f1272f409884f6815ccde3c60b6633863d85ff53980dfff8edb9af7b5'
CHANNELS = ('lokalno', 'interni', 'zatvoreni', 'produkcija')
VARIANTS = ['test-dnevni-socket.mjs --produkcija', 'test-google-local.mjs --probni-uslovi',
            'test-webview-56.cjs --legacy']
DATA = {'set': 'scripts/skup-61.json', 'run': 'arhiva/regresija-61/rezultati.json',
        'node': 'arhiva/uredjaji-62/node.txt', 'browser': 'arhiva/uredjaji-62/browser.txt',
        'device': 'arhiva/uredjaji-62/zavrsno.json', 'packages': 'arhiva/paketi-63/inventar.json',
        'play': 'play-64/inventar.json', 'npm': 'package.json', 'lock': 'package-lock.json'}


class Block(Exception):
    pass


def check(ok, reason):
    if not ok:
        raise Block(reason)


def scan_error(error):
    raise error


def scope(walk=os.walk):
    roots = ['www', 'android/app/src', 'play-64']
    files = {p.relative_to(ROOT).as_posix() for r in roots for p in (ROOT/r).rglob('*') if p.is_file()}
    for pattern in ['*.js','*.mjs','*.cjs','scripts/test-*','play-store*/*','play-store*.zip','zemljopis-feature*.png']:
        files.update(p.relative_to(ROOT).as_posix() for p in ROOT.glob(pattern) if p.is_file())
    for root, dirs, names in walk(ROOT, onerror=scan_error):
        dirs[:] = [d for d in dirs if d not in ('node_modules','.git','.gradle','.codex')]
        for name in names:
            if name.lower().endswith(('.apk','.aab')):
                files.add((Path(root)/name).relative_to(ROOT).as_posix())
    return files


def expected_scope(base):
    return set(base['opseg']) | {p for p in base['sume'] if p.lower().endswith(('.apk','.aab'))}


def path_for(key):
    p = ROOT / key
    check(p.resolve(strict=True) == p and ROOT in p.parents and p.is_file(), 'putanja')
    return p


def baseline(raw):
    check(hashlib.sha256(raw).hexdigest() == PIN, 'izmenjen pocetni presek')
    return json.loads(raw)


def compare(expected, actual, names, current):
    check(names == current, 'promenjen inventar izvora ili testova')
    check(expected.keys() == actual.keys(), 'nepotpun inventar suma')
    for key, digest in expected.items():
        check(actual[key] == digest, 'zastareo ili izmenjen ulaz: ' + key)


def collect():
    base = baseline(path_for(BASE).read_bytes())
    sums, captured = {}, {}
    for key in base['sume']:
        p = path_for(key)
        if key in DATA.values():
            raw = p.read_bytes()
            captured[key] = raw
            sums[key] = hashlib.sha256(raw).hexdigest()
        else:
            with p.open('rb') as f:
                sums[key] = hashlib.file_digest(f, 'sha256').hexdigest()
    compare(base['sume'], sums, expected_scope(base), scope())
    docs = {k: (captured[p].decode('utf-8-sig').splitlines() if k in ('node','browser')
                else json.loads(captured[p])) for k,p in DATA.items()}
    return docs, sums


def review(docs, sums):
    plan, results = docs['set'], docs['run']
    skipped = plan['integracije']
    names = plan['node'] + plan['browser'] + skipped
    check(len(names) == len(set(names)) == 94 and len(skipped) == 6, 'inventar 61')
    check(set(names) == set(results['sume']) and results['izostavljeno'] == skipped, 'integracije')
    for name in names:
        check(results['sume'][name].lower() == sums['scripts/'+name].lower(), 'skripta posle rezultata')
    check(results['varijante'] == [[n,'OK'] for n in VARIANTS], 'varijante')
    for group, count, extra in [('node',76,VARIANTS[:2]), ('browser',12,VARIANTS[2:])]:
        items = plan[group]
        check(len(items) == count and sorted(results[group]) == sorted([n,'OK'] for n in items), group)
        log = docs[group]
        check(log[0] == 'IZDVOJENO '+' '.join(skipped), 'izostavljeno 62')
        check(results['trojke'] == dict(pitanja=82,primeri=464,sporni=17), 'Trojke 61')
        rows = ['OK '+n+(' Trojke 82 464 17' if n=='test-tolerancija.mjs' else '') for n in items+extra]
        check(sorted(log[1:-1]) == sorted(rows), 'pojedinacni rezultati 62')
        check(log[-1] == f'{group} {count}/{count} varijante {len(extra)}/{len(extra)}', 'zbir 62')
    check(docs['device']['rezultati'] == dict(node=78,browser=13,sobe=8,kviz=3), 'izvestaj 62')
    pkg = docs['packages']
    check(pkg['verzija'] == docs['npm']['version'] == docs['lock']['version'] ==
          docs['lock']['packages']['']['version'] == '1.0.16' and pkg['kod'] == '16', 'verzija')
    web = [p for p in sums if p.startswith('www/')]
    check(len(web) == pkg['web'] == 519 and not pkg['izvori'], 'izvori')
    for p in web:
        check(sums[p] == sums['android/app/src/main/assets/public/'+p[4:]], 'Android kopija')
    entries = pkg['paketi']
    check(len(entries) == 16 and {p['putanja'] for p in entries} ==
          {p for p in sums if p.endswith(('.apk','.aab'))}, 'paketi')
    check(all(p['odbijanje'] and p['sha256'] == sums[p['putanja']] for p in entries), 'nov status paketa')
    play = docs['play']
    check(play['spremno_za_objavu'] is False and len(play['slike']) == 23 and
          all(p['odobreno'] is False and p['sha256'] == sums[p['putanja']] for p in play['slike']),
          'Play materijali')
    return skipped


def decisions():
    # Only the scope reviewed here can be authorized. No input flag can promote a channel.
    return {'lokalno': [],
            'interni': ['nema prihvatljivog potpisanog AAB', 'nepotvrdjen Play pristup, kod verzije i kljuc',
                        'nepotvrdjen bezbedan testni pristup udaljenom izdanju'],
            'zatvoreni': ['interni kandidat nije potvrdjen', '6 integracija i fizicki tokovi otvoreni',
                          'prava, privatnost, moderacija i uslovi kanala nepotvrdjeni'],
            'produkcija': ['62 otvoren', 'nema kvalifikovanog kandidata i dokaza iz kanala',
                           'servisi, Google, podaci, prava, materijali i povratak nepotvrdjeni']}


def status(channel, verified):
    if not verified or channel not in CHANNELS:
        return 1
    return 2 if decisions()[channel] else 0


def main():
    parser = argparse.ArgumentParser(allow_abbrev=False)
    parser.add_argument('--kanal', choices=CHANNELS, default='lokalno')
    args = parser.parse_args()
    try:
        docs, sums = collect()
        skipped = review(docs, sums)
    except Exception as err:
        print('BLOKIRANO za sve kanale.', str(err) if isinstance(err,Block) else type(err).__name__)
        return 1
    print('1.0.16 (16) | SHA-256:',len(sums),'| web: 519/519 | 16 prethodnih paketa odbijeno')
    print('Istorija 61/62: 76 Node + 12 browser + 3 varijante. Nema novog izvrsavanja.')
    print('NEIZVRSENO:', ', '.join(skipped))
    for channel,reasons in decisions().items():
        print(channel, 'BLOKIRANO - '+', '.join(reasons) if reasons else 'DOZVOLJENE samo izolovane provere')
    return status(args.kanal, True)


if __name__ == '__main__':
    raise SystemExit(main())
