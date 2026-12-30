"""Lokalna analiza fiksnog preseka 64. Ne piše fajlove i ne izdaje odobrenja."""
import argparse
import hashlib
import json
import zipfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ARCH = ROOT / 'arhiva/play-64'
OUT = ROOT / 'play-64'
ZIP_HASH = '788bd45791bfe2a0207f28cc4e5090e392f28c109449b0a776e822899269411f'
ICON = 'android/app/src/main/ic_launcher-playstore.png'
ALT = 'www/assets/zemljopis-app-icon-512.png'
BANNER = 'zemljopis-feature-graphic-1024x500.png'
TABLET = 'play-store-tablet-10-screenshots'
SIZES = {'play-store-screenshots': [(432, 768), (1080, 1920)],
         'play-store-tablet-7-screenshots': [(1200, 1920)], TABLET: [(1600, 2560)]}
LIC = ['www/fonts/montserrat-OFL.txt','www/fonts/poppins-OFL.txt',
       'www/vendor/maplibre-gl-LICENSE.txt','www/vendor/socket.io-LICENSE.txt',
       'www/vendor/three-LICENSE.txt']


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read(path):
    return json.loads(path.read_bytes())


def notices():
    return b''.join(b'===== ' + p.encode() + b' =====\n' + (ROOT/p).read_bytes() + b'\n\n' for p in LIC)


def inventory():
    archive = ARCH/'originali.zip'
    require(digest(archive.read_bytes()) == ZIP_HASH, 'arhiva')
    original = read(ARCH/'pocetno.json')
    controls = read(ARCH/'kontrole.json')
    with zipfile.ZipFile(archive) as z:
        require(len(original) == len(z.namelist()) == 30 and set(z.namelist()) == set(original), 'popis')
        for p, h in original.items():
            require(digest(z.read(p)) == h == controls.get(p), 'original')
    require(len(controls) == 552, 'kontrole')
    for p, h in controls.items():
        path = (ROOT/p).resolve()
        require(ROOT in path.parents and digest(path.read_bytes()) == h, 'promena ulaza')
    screens = {p.relative_to(ROOT).as_posix() for k in SIZES for p in (ROOT/k).iterdir() if p.is_file()}
    require(screens == {p for p in original if p.startswith('play-store-') and p.endswith('.png')}
            and len(screens) == 20, 'snimci')
    with zipfile.ZipFile(ROOT/(TABLET+'.zip')) as z:
        names = {Path(p).name: original[p] for p in screens if p.startswith(TABLET+'/')}
        require(len(z.namelist()) == len(names) == 5 and
                {Path(n).name:digest(z.read(n)) for n in z.namelist()} == names, 'tablet ZIP')
    result = []
    for p in sorted(screens | {ICON, ALT, BANNER}):
        with Image.open(ROOT/p) as im:
            im.load()
            fmt, size, mode = im.format, im.size, im.mode
            alpha = im.getextrema()[-1][0] < 255 if mode == 'RGBA' else False
        if p in screens:
            group = p.split('/')[0]
            require(size in SIZES[group] and p.endswith('%dx%d.png' % size) and mode == 'RGB', 'snimak')
            state = 'zamena-62'
        else:
            require((size, mode) == (((1024,500),'RGB') if p == BANNER else ((512,512),'RGBA')), 'grafika')
            state = 'alternativa' if p == ALT else 'kandidat'
        require(fmt == ('JPEG' if size == (432,768) else 'PNG'), 'format')
        result.append(dict(putanja=p, sha256=original[p], format=fmt, dimenzije=list(size),
                           bajtova=(ROOT/p).stat().st_size, kanali=mode, providnost=alpha,
                           ispravna_ekstenzija=fmt=='PNG', status=state, odobreno=False))
    require(len({x['sha256'] for x in result}) == len(result), 'duplikat')
    return dict(verzija='1.0.16 (16)', spremno_za_objavu=False, slike=result)


def validate(actual, expected):
    require(actual == expected, 'inventar ili status promenjen')


def verify():
    expected = inventory()
    validate(read(OUT/'inventar.json'), expected)
    require((OUT/'LICENCE.txt').read_bytes() == notices(), 'licence')
    copy = (OUT/'prodavnica.md').read_text(encoding='utf8')
    for heading, limit in [('Naziv',30), ('Kratak opis',80), ('Pun opis',4000)]:
        content = copy.split('## '+heading+'\n',1)[1].split('\n## ',1)[0].strip()
        require(0 < len(content) <= limit, 'duzina teksta')
    for name in ['prava.md','podaci.md','snimci.md','README.md']:
        require((OUT/name).stat().st_size > 0, 'dokument')
    print('Presek odgovara originalima. 552 kontrole, 30 arhiviranih, 23 slike, 5 licenci.')
    print('18 PNG sa ispravnom ekstenzijom, 5 JPEG sa pogresnom ekstenzijom, 0 identicnih slika.')
    print('2 kandidata, 1 alternativa, 20 za zamenu. Odobreno 0. OBJAVA BLOKIRANA.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--objava', action='store_true', help='samo provera blokade, bez objavljivanja')
    args = parser.parse_args()
    try:
        verify()
    except Exception as err:
        print('Neuspesna lokalna provera:', type(err).__name__, 'Objava blokirana.')
        raise SystemExit(1)
    raise SystemExit(2 if args.objava else 0)
