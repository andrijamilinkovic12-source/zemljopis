"""Read-only delta from the immutable 65 baseline. No release mode."""
import hashlib
import json
from pathlib import Path
import runpy
import sys

ROOT = Path(__file__).resolve().parents[1]
ARCH = ROOT/'arhiva/integracije-1'
START = '596ed01edb0a671ab80911ec8dc3ea77cde383230a0e5a1fdde61762694c2d60'
DELTA = '4f98a257aebb3f726dc5a3f75c83a9e4692aaf8e70cafe673496912608bdbc89'


def require(ok):
    if not ok:
        raise ValueError('integritet')


def sha(path):
    require(path.resolve(strict=True) == path and ROOT in path.parents)
    with path.open('rb') as stream:
        return hashlib.file_digest(stream,'sha256').hexdigest()


def read(path):
    return json.loads(path.read_bytes())


def verify():
    require(len(sys.argv)==1 and sha(ARCH/'pocetno.json') == START)
    before = read(ARCH/'pocetno.json')
    old = before['sume']
    require(len(old)==1310 and len(before['arhiva'])==11)
    for p,h in before['arhiva'].items():
        require(sha(ARCH/p)==old[p]==h)
    prior = ROOT/'arhiva/spremnost-65/zavrsno.json'
    require(sha(prior)==before['presek65'])
    now = {k:sha(ROOT/k) for k in old}
    inventory = 'scripts/skup-61.json'
    require(now[inventory]==old[inventory])
    tests = {'scripts/'+n for n in read(ROOT/inventory)['integracije']}
    require(len(tests)==6 and {k for k in now if now[k]!=old[k]}==tests)
    require(tests <= before['arhiva'].keys())
    files = {p:sha(ROOT/p) for p in tests.union(before['nove'])}
    delta = {p:h for p,h in files.items() if p!='scripts/presek-integracija.py'}
    require(hashlib.sha256(json.dumps(delta,sort_keys=True).encode()).hexdigest()==DELTA)
    end = read(ARCH/'zavrsno.json')
    require(end['isporuka']==files and end['pocetno']==START and end['izvrseno']==0)
    require(end['integracije']=={k:'NEIZVRSENO' for k in tests})
    require(end['kanali']==dict.fromkeys(['interni','zatvoreni','produkcija'],'BLOKIRANO'))
    # Reuse only verified read-only functions. Historical results belong to archived scripts.
    gate = runpy.run_path(str(ROOT/'scripts/spremnost-65.py'))
    base = gate['baseline']((ROOT/gate['BASE']).read_bytes())
    require(gate['scope']()==gate['expected_scope'](base))
    require(all(old[p]==h for p,h in base['sume'].items()))
    docs = {}
    for key,p in gate['DATA'].items():
        path = ROOT/p
        docs[key] = path.read_text(encoding='utf-8-sig').splitlines() if key in ('node','browser') else read(path)
    skipped = gate['review'](docs,base['sume'])
    require({'scripts/'+n for n in skipped} == tests)
    require(all(gate['status'](k,True)==2 for k in end['kanali']))
    print('Integritet pripreme OK. 1304 nepromenjena ulaza, 6 novih verzija testova, 5 novih putanja.')
    print('Istorija 65 sacuvana. Integracije 0/6 izvrseno. 62 otvoren. Distribucija blokirana.')


if __name__=='__main__':
    try:
        verify()
    except Exception as error:
        print('BLOKIRANO:',type(error).__name__)
        raise SystemExit(1)
