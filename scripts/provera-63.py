"""Samoprovera kontrole izdanja bez izgradnje, potpisivanja ili izmene paketa."""
from pathlib import Path
import json
import runpy
import subprocess
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'scripts/paketi-63.py'
api = runpy.run_path(str(SCRIPT))


class Provera(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.src = api['sources']()

    def test_izvori(self):
        self.assertEqual(self.src['problems'], [])
        self.assertEqual((self.src['version'], self.src['code']), ('1.0.16','16'))
        self.assertEqual(len(self.src['web']), 519)
        self.assertEqual(len(self.src['public']), 521)

    def test_npm_samo_verzija(self):
        for name in ('package.json','package-lock.json'):
            old = json.loads((ROOT/'arhiva/paketi-63'/name).read_bytes())
            old['version'] = '1.0.16'
            if 'packages' in old:
                old['packages']['']['version'] = '1.0.16'
            self.assertTrue(old == json.loads((ROOT/name).read_bytes()))

    def test_lokalne_varijante(self):
        for name in ('debug','qaLocal'):
            config = self.src['variants'][name]
            changed = dict(config,server=dict(config['server'],url=self.src['origin']))
            self.assertFalse(api['config_ok'](changed,name,self.src['origin']))
            changed = dict(config,android=dict(config['android'],allowMixedContent=True))
            self.assertFalse(api['config_ok'](changed,name,self.src['origin']))

    def test_web_razlike(self):
        self.assertEqual(api['differences']({'a':1,'b':2},{'b':3,'c':4}),
                         dict(nedostaje=['a'],razlicito=['b'],visak=['c']))

    def test_odluka(self):
        # Sintetički proveravamo pojedinačne uslove, bez izrade AAB datoteke.
        base = dict(vrsta='aab',varijanta='release',uloga='izlaz',potpis='VERIFIED',problemi=[])
        reject = api['reject_reasons']
        self.assertEqual(reject(self.src,base),[])
        for status in ('UNSIGNED','UNKNOWN','PARTIAL','MIXED','INVALID'):
            self.assertTrue(reject(self.src,dict(base,potpis=status)))
        for reason in ('identitet','verzija','SDK','backup','cleartext','debuggable','testOnly',
                       'web','konfiguracija','ekran_greske','necitljiv_paket','promena_tok_pregleda'):
            self.assertTrue(reject(self.src,dict(base,problemi=[reason])))
        for change in (dict(uloga='medjupaket'), dict(vrsta='apk'), dict(varijanta='debug')):
            self.assertTrue(reject(self.src,dict(base,**change)))
        self.assertTrue(reject(dict(self.src,problems=['npm']),base))

    def test_nula_bez_dokaza_nije_potpis(self):
        for out in ('','jar verified.','UNSIGNED\n','VERIFIED\nUNSIGNED\n'):
            with patch('subprocess.run',return_value=subprocess.CompletedProcess([],0,out,'')):
                self.assertNotEqual(api['signatures']([SCRIPT]),['VERIFIED'])
        with patch('shutil.which',return_value=None):
            self.assertEqual(api['signatures']([SCRIPT]),['UNKNOWN'])

    def test_manifest_neispravan(self):
        with self.assertRaises((ValueError,TypeError,KeyError,IndexError)):
            list(api['proto'](b'\x0a\x7f'))
        with self.assertRaises(ValueError):
            list(api['binary'](bytes(16)))

    def test_stari_apk(self):
        for name in ('debug','qaLocal'):
            path = ROOT / f'android/app/build/outputs/apk/{name}/app-{name}.apk'
            item = api['inspect'](path,self.src,name)
            self.assertEqual((item['verzija'],item['kod']),('1.0.13','13'))
            self.assertEqual('udaljeno_odrediste' in item['problemi'],name=='debug')

    def test_stvarni_kandidati(self):
        for suffix,sign in (('-UNSIGNED','UNSIGNED'),('','VERIFIED')):
            path = ROOT / f'android/app/release/Zemljopis-1.0.16-16{suffix}.aab'
            run = subprocess.run([sys.executable,'-B','-I',str(SCRIPT),'--kandidat',str(path)],
                                 capture_output=True,text=True,timeout=200)
            self.assertEqual(run.returncode,1)
            result=json.loads(run.stdout)
            self.assertEqual(result['potpis'],sign)
            self.assertEqual(result['kod'],'16')
            self.assertTrue(result['identitet'])
            self.assertEqual(result['web'],dict(nedostaje=16,razlicito=44,visak=30))
            for reason in ('backup','cleartext','web','ekran_greske','konfiguracija'):
                self.assertIn(reason,result['odbijanje'])
            self.assertEqual('potpis_UNSIGNED' in result['odbijanje'],sign=='UNSIGNED')


if __name__=='__main__':
    unittest.main()
