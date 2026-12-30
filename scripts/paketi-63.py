"""Lokalni inventar i provera jednog release AAB. Python 3.11+, JDK 17+."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'android/app/src'
ANDROID = 'http://schemas.android.com/apk/res/android'
PAGE = 'veza-nedostupna.html'


def require(test):
    if not test:
        raise ValueError('Neispravan ulaz')


def unique(items):
    result = dict(items)
    require(len(result) == len(items))
    return result


def data(raw):
    return json.loads(raw, object_pairs_hook=unique)


def read(path):
    return (ROOT / path).read_text(encoding='utf-8-sig')


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def tree(path):
    return {p.relative_to(path).as_posix(): digest(p) for p in path.rglob('*') if p.is_file()}


def differences(expected, actual):
    return dict(nedostaje=sorted(expected.keys() - actual.keys()),
                razlicito=sorted(k for k in expected.keys() & actual.keys() if expected[k] != actual[k]),
                visak=sorted(actual.keys() - expected.keys()))


def get(pattern, text):
    matches = re.findall(pattern, text, re.MULTILINE)
    require(len(matches) == 1)
    return matches[0]


def config_ok(config, variant, origin):
    server, android = config['server'], config['android']
    url = server.get('url')
    remote = (url == origin and server.get('errorPath') == PAGE) if variant == 'release' else (
        'url' not in server and 'errorPath' not in server)
    return (remote and server.get('cleartext') is False and android.get('allowMixedContent') is False
            and android.get('webContentsDebuggingEnabled') is (variant == 'debug'))


def sources():
    gradle, variables = read('android/app/build.gradle'), read('android/variables.gradle')
    app = get(r'^\s*applicationId\s+"([^"]+)"', gradle)
    version = get(r'^\s*versionName\s+"([\d.]+)"', gradle)
    code = get(r'^\s*versionCode\s+(\d+)', gradle)
    sdk = {k: get(r'^\s*'+k+r'Version\s*=\s*(\d+)', variables)
           for k in ('minSdk','targetSdk','compileSdk')}
    problems = []
    def check(value, reason):
        if not value:
            problems.append(reason)
    check((version, code) == ('1.0.16','16'), 'verzija_63')
    check(sdk == dict(minSdk='24',targetSdk='36',compileSdk='36'), 'SDK')
    for k in sdk:
        check(re.search(r'^\s*'+k+r'\s*=\s*rootProject\.ext\.'+k+r'Version\s*$',gradle,re.M), k)
    npm = data(read('package.json'))
    lock = data(read('package-lock.json'))
    check(npm['version'] == lock['version'] == lock['packages']['']['version'] == version, 'npm')
    for section in ('dependencies','devDependencies'):
        check(npm.get(section,{}) == lock['packages'][''].get(section,{}), section)
    for module in ('android','cli','core'):
        key = '@capacitor/'+module
        folder = 'node_modules/'+key
        declared = (npm.get('dependencies',{}) | npm.get('devDependencies',{})).get(key)
        check(declared == lock['packages'][folder]['version'] ==
              data(read(folder+'/package.json'))['version'] == '8.7.1', 'capacitor_'+module)
    cfg = data(read('capacitor.config.json'))
    origin = cfg['server']['url']
    parsed = urlsplit(origin)
    check(parsed.scheme == 'https' and parsed.hostname and not parsed.username and not parsed.password
          and parsed.path in ('','/') and not parsed.query and not parsed.fragment, 'release_https')
    check(cfg['appId'] == app and cfg['webDir'] == 'www', 'identitet')
    variants = {}
    for name in ('release','debug','qaLocal'):
        folder = 'main' if name == 'release' else name
        c = data(read(SRC / folder / 'assets/capacitor.config.json'))
        variants[name] = c
        check(c['appId'] == app and c['webDir'] == 'www' and config_ok(c,name,origin),name)
    check(variants['release'] == cfg,'kopija_config')
    check('href="'+origin+'"' in read(SRC/'release/assets/public'/PAGE),'ponovni_pokusaj')
    web = tree(ROOT/'www')
    public = tree(SRC/'main/assets/public')
    diff = differences(web,public)
    check(not diff['nedostaje'] and not diff['razlicito'] and
          diff['visak'] == ['cordova.js','cordova_plugins.js'], 'kopija_web')
    for variant in ('debug','qaLocal','release'):
        overrides = tree(SRC/variant/'assets/public')
        check(set(overrides) == ({PAGE} if variant=='release' else set()),'resursi_'+variant)
    manifest = ET.parse(SRC/'main/AndroidManifest.xml').find('application')
    for k in ('allowBackup','usesCleartextTraffic'):
        check(manifest.get('{'+ANDROID+'}'+k)=='false',k)
    return dict(app=app,version=version,code=code,sdk=sdk,variants=variants,origin=origin,
                web=web,public=public,problems=problems,extra={
                    'capacitor.plugins.json':digest(SRC/'main/assets/capacitor.plugins.json'),
                    'native-bridge.js':digest(ROOT/'node_modules/@capacitor/android/capacitor/src/main/assets/native-bridge.js')
                },page=digest(SRC/'release/assets/public'/PAGE))


# Android App Bundle koristi protobuf XmlNode. Čitaju se samo relevantna polja.
def fields(b):
    pos = 0
    def varint():
        nonlocal pos
        value = 0
        for shift in range(0,70,7):
            byte = b[pos]
            pos += 1
            value |= (byte & 127) << shift
            if byte < 128:
                return value
        raise ValueError()
    result = {}
    while pos < len(b):
        key = varint()
        wire = key & 7
        require(key >> 3)
        if wire == 0:
            v = varint()
        else:
            size = varint() if wire == 2 else {5:4,1:8}[wire]
            require(pos + size <= len(b))
            v = b[pos:pos+size]
            pos += size
        result.setdefault(key >> 3,[]).append(v)
    return result


def one(obj, key, default=None):
    values = obj.get(key,[default])
    require(len(values)==1)
    return values[0]


def proto(node, depth=0):
    x = fields(one(fields(node),1))
    tag = one(x,3).decode()
    attrs = {}
    for raw in x.get(4,[]):
        attr = fields(raw)
        name = one(attr,2).decode()
        value = one(attr,3,b'').decode()
        if name in ('package','versionCode','versionName','minSdkVersion','targetSdkVersion',
                    'usesCleartextTraffic','allowBackup','debuggable','testOnly','versionCodeMajor'):
            ns = one(attr,1,b'').decode()
            require(ns == ('' if name == 'package' else ANDROID) and name not in attrs)
            if 6 in attr:
                item = fields(one(attr,6))
                if 7 in item:
                    primitive = fields(one(item,7))
                    if name in ('debuggable','allowBackup','usesCleartextTraffic','testOnly'):
                        val = one(primitive,8)
                        require(val in (0,1))
                        compiled = str(bool(val)).lower()
                    else:
                        compiled = str(one(primitive,6))
                else:
                    compiled = one(fields(one(item,2)),1).decode()
                require(not value or value==compiled)
                value = compiled
            attrs[name] = value
    yield tag,attrs
    if depth==0:
        require(tag=='manifest')
        for child in x.get(5,[]):
            if 1 in fields(child):
                yield from proto(child,1)


# APK koristi binarni Android XML. APK služi samo inventaru.
def binary(b):
    def u(pos):
        return struct.unpack_from('<I',b,pos)[0]
    def h(pos):
        return struct.unpack_from('<H',b,pos)[0]
    p = 8
    pool = []
    while p<len(b):
        size = u(p+4)
        require(size>=8 and p+size<=len(b))
        if h(p)==1:
            for j in range(u(p+8)):
                q=p+u(p+20)+u(p+h(p+2)+4*j)
                if u(p+16)&256:
                    q+=1+(b[q]>>7)
                    q+=1+(b[q]>>7)
                    pool.append(b[q:b.index(b'\0',q)].decode())
                else:
                    pool.append(b[q+2:q+2+2*h(q)].decode('utf-16-le'))
        if h(p)==258:
            attrs={}
            q=p+16
            for j in range(h(q+12)):
                k=q+h(q+8)+j*h(q+10)
                val,typ=u(k+16),b[k+15]
                attrs[pool[u(k+4)]]=pool[val] if typ==3 else str(bool(val)).lower() if typ==18 else str(val)
            yield pool[u(q+4)],attrs
        p+=size


def signatures(paths):
    # Jedan prolaz JVM za grupu arhiva. Greška alata nikada ne znači prolaz.
    if not paths:
        return []
    failed = ['UNKNOWN'] * len(paths)
    try:
        java = shutil.which('java')
        if not java:
            return failed
        keep = ('SystemRoot','WINDIR','TEMP','TMP','TMPDIR','HOME','USERPROFILE')
        run = subprocess.run([java,'-Dcom.sun.security.enableCRLDP=false',
            '-Dcom.sun.security.enableAIAcaIssuers=false','-Djava.net.useSystemProxies=false',
            str(ROOT/'scripts/Potpis63.java'),*map(str,paths)],
            env={k:os.environ[k] for k in keep if k in os.environ},
            capture_output=True,text=True,timeout=180)
        states=run.stdout.splitlines()
        allowed={'INVALID','MIXED','VERIFIED','UNSIGNED','PARTIAL'}
        if len(states)!=len(paths) or not set(states)<=allowed:
            return failed
        if run.returncode != int(any(s!='VERIFIED' for s in states)):
            return failed
        return states
    except (OSError,subprocess.SubprocessError,UnicodeError):
        return failed


def inspect(path,source,variant):
    apk = path.suffix.lower()=='.apk'
    prefix = 'assets/' if apk else 'base/assets/'
    bad=[]
    def check(ok,label):
        if not ok:
            bad.append(label)
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        require(len(names)==len(set(names)))
        require(all(not p.startswith('/') and '\\' not in p and '..' not in p.split('/') for p in names))
        manifest = binary(archive.read('AndroidManifest.xml')) if apk else proto(
            archive.read('base/manifest/AndroidManifest.xml'))
        info=unique([(tag,v) for tag,v in manifest if tag in ('manifest','application','uses-sdk')])
        main,app,sdk=info['manifest'],info['application'],info['uses-sdk']
        version,code=main.get('versionName',''),main.get('versionCode','')
        check(main.get('package')==source['app'],'identitet')
        check(version==source['version'] and code==source['code']
              and main.get('versionCodeMajor','0')=='0','verzija')
        check(all(sdk.get(k+'Version')==source['sdk'][k] for k in ('targetSdk','minSdk')),'SDK')
        check(app.get('allowBackup')=='false','backup')
        check(app.get('usesCleartextTraffic')=='false','cleartext')
        check(app.get('debuggable','false')==str(variant=='debug').lower(),'debuggable')
        check(app.get('testOnly','false')=='false','testOnly')
        if not apk:
            check(all(f in names and archive.getinfo(f).file_size>0 for f in
                       ('BundleConfig.pb','base/dex/classes.dex','base/resources.pb')),'struktura')
        config = data(archive.read(prefix+'capacitor.config.json')) if prefix+'capacitor.config.json' in names else {}
        check(config==source['variants'][variant],'konfiguracija')
        remote = config.get('server',{}).get('url')
        if variant!='release':
            check(not remote,'udaljeno_odrediste')
        assets={}
        for name in names:
            if name.startswith(prefix) and not name.endswith('/') and name!=prefix+'capacitor.config.json':
                with archive.open(name) as f:
                    assets[name[len(prefix):]]=hashlib.file_digest(f,'sha256').hexdigest()
        web={k[7:]:v for k,v in assets.items() if k.startswith('public/')}
        check({k:v for k,v in assets.items() if not k.startswith('public/')}==source['extra'],'most_i_dodaci')
        error=web.pop(PAGE,None)
        check(error==(source['page'] if variant=='release' else None),'ekran_greske')
        for name in ('cordova.js','cordova_plugins.js'):
            check(web.pop(name,None)==source['public'].get(name),name)
        diff=differences(source['web'],web)
        check(not any(diff.values()),'web')
        return dict(verzija=version if re.fullmatch(r'[0-9.]{1,32}',version) else None,
            kod=code if re.fullmatch(r'\d{1,10}',code) else None,
            identitet='identitet' not in bad, SDK=[int(sdk[k]) if sdk.get(k,'').isdigit() else None
                for k in ('minSdkVersion','targetSdkVersion')],
            backup=app.get('allowBackup')=='true', udaljeno=bool(remote),
            isto_release_poreklo=remote==source['origin'],problemi=bad,
            web={k:len(v) for k,v in diff.items()})


def reject_reasons(source,item):
    errors = source['problems'] + item['problemi']
    if item['vrsta']!='aab' or item['varijanta']!='release' or item['uloga']!='izlaz':
        errors.append('nije_release_AAB')
    if item['potpis']!='VERIFIED':
        errors.append('potpis_'+item['potpis'])
    return errors


def scan(source,paths,candidate=False):
    result=[]
    hashes=[digest(p) for p in paths]
    aabs=[p for p in paths if p.suffix.lower()=='.aab']
    statuses=iter(signatures(aabs))
    for path,sha in zip(paths,hashes):
        name=path.name.lower()
        kind=path.suffix.lower()[1:]
        status=next(statuses) if kind=='aab' else 'APK_NOT_CHECKED'
        role='test' if 'androidtest' in name else 'medjupaket' if 'intermediates' in path.parts else 'izlaz'
        variant='release' if candidate else 'qaLocal' if 'qalocal' in name else 'debug' if 'debug' in name else 'release'
        try:
            item=inspect(path,source,variant)
        except Exception:
            item=dict(problemi=['necitljiv_paket'])
        if digest(path)!=sha:
            item['problemi'].append('promena_tok_pregleda')
        item.update(sha256=sha,vrsta=kind,varijanta=variant,uloga=role,potpis=status)
        if not candidate:
            item['putanja']=path.relative_to(ROOT).as_posix()
        item['odbijanje']=reject_reasons(source,item)
        result.append(item)
    return result


def inventory():
    result=[]
    for root,dirs,files in os.walk(ROOT):
        dirs[:]=[x for x in dirs if x not in ('node_modules','.git','.gradle','.codex')]
        for name in files:
            if name.lower().endswith(('.apk','.aab')):
                result.append(Path(root)/name)
    return sorted(result)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    group=parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--inventar',action='store_true')
    group.add_argument('--kandidat',type=Path)
    args=parser.parse_args()
    source=sources()
    if args.kandidat:
        path=args.kandidat.resolve(strict=True)
        require(path.is_file() and path.suffix.lower()=='.aab')
        item=scan(source,[path],True)[0]
        print(json.dumps(item,indent=2))
        return int(bool(item['odbijanje']))
    items=scan(source,inventory())
    groups={}
    for x in items:
        groups.setdefault(x['sha256'],[]).append(x['putanja'])
    print(json.dumps(dict(verzija=source['version'],kod=source['code'],sdk=source['sdk'],
          izvori=source['problems'],web=len(source['web']),paketi=items,
          duplikati=[v for v in groups.values() if len(v)>1]),indent=2))
    return int(bool(source['problems']) or any('necitljiv_paket' in x['problemi'] or
               x['potpis']=='UNKNOWN' or 'promena_tok_pregleda' in x['problemi'] for x in items))


if __name__=='__main__':
    try:
        sys.exit(main())
    except Exception:
        print('Provera nije završena. Kandidat nije prihvaćen.',file=sys.stderr)
        sys.exit(2)
