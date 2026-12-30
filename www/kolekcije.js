// Broj slike je stalan i ne zavisi od redosleda stanica na mapi.
const Kolekcije = (() => {
    const gradovi = {
        'Sevilja': [1, 'Španija', 'Na Trgu Španije mostići vode preko kanala do klupa ukrašenih šarenim pločicama. Na njima su prikazane španske pokrajine.'],
        'Madrid': [2, 'Španija', 'Kroz pet otvora kapije Alkala nekada se ulazilo u Madrid. Danas se iza nje prostire park Retiro, sa jezerom po kome plove čamci.'],
        'Bilbao': [3, 'Španija', 'Na obali Nerviona blista muzej Gugenhajm. Njegove zakrivljene ploče od titanijuma podsećaju na brodove koji su se nekada gradili u gradu.'],
        'Pariz': [4, 'Francuska', 'Sa Ajfelove kule vidi se kako Sena vijuga kroz Pariz. Na jednom od njenih ostrva stoji katedrala Notr Dam.'],
        'London': [5, 'Ujedinjeno Kraljevstvo', 'Uz Temzu se uzdiže Elizabetina kula. Big Ben je ime velikog zvona koje se čuje iz njenog sata.'],
        'Amsterdam': [6, 'Holandija', 'Uz kanale se nižu uske kuće sa kukama na vrhu. Pomoću njih se kroz prozore podiže nameštaj koji teško prolazi stepenicama.'],
        'Berlin': [7, 'Nemačka', 'Na vrhu Brandenburške kapije stoje kola koja vuku četiri konja. Kapija je postala simbol ponovnog ujedinjenja Berlina.'],
        'Prag': [8, 'Češka', 'Kameni Karlov most vodi preko Vltave između kula starog Praga. Iznad crvenih krovova izdiže se Praški dvorac.'],
        'Beč': [9, 'Austrija', 'Žuti dvorac Šenbrun bio je letnja rezidencija Habzburgovaca. Među njegovim vrtovima krije se i lavirint od žive ograde.'],
        'Budimpešta': [10, 'Mađarska', 'Dunav razdvaja brdoviti Budim i ravničarsku Peštu. Na peštanskoj obali stoji zgrada parlamenta sa crvenom kupolom.'],
        'Beograd': [11, 'Srbija', 'Sa Beogradske tvrđave vidi se kako se Sava uliva u Dunav. Iznad ušća stoji Pobednik, jedan od najpoznatijih simbola grada.'],
        'Sofija': [12, 'Bugarska', 'Zlatne kupole hrama Aleksandra Nevskog vide se izdaleka. Iznad grada se uzdiže planina Vitoša.'],
        'Istanbul': [13, 'Turska', 'Trajekti preko Bosfora povezuju evropski i azijski deo Istanbula. Na evropskoj obali iznad starog grada vidi se kupola Aja Sofije.'],
        'Teheran': [14, 'Iran', 'Beli luk kule Azadi izdiže se na zapadu Teherana. Na severu se iza grada vide vrhovi planinskog venca Elburs.'],
        'Delhi': [15, 'Indija', 'U Nju Delhiju, delu šireg Delhija, stoji spomenik Kapija Indije. U starom delu grada uske ulice vode do Crvene tvrđave.'],
        'Bangkok': [16, 'Tajland', 'Sa reke Čao Praja vidi se Vat Arun, Hram zore. Njegove kule krase sitni komadi šarenog porcelana.'],
        'Singapur': [17, 'Singapur', 'Na obali zaliva Marina stoji Merlion, figura sa glavom lava i telom ribe. Riblji rep podseća na ribarsku prošlost ovog grada-države.'],
        'Peking': [18, 'Kina', 'U kompleksu Hrama neba nalazi se okrugla dvorana sa tri plava krova. U njoj su se carevi molili za dobru žetvu.'],
        'Tokio': [19, 'Japan', 'Crveno-beli Tokijski toranj nadvisuje gradske krovove. Za vedrih dana sa njegovog vidikovca može se videti planina Fudži.'],
        'Pert': [20, 'Australija', 'Kraj reke Svon stoji stakleni zvonik u kome zvone i zvona iz Londona. Na vodi se mogu videti crni labudovi, simbol Zapadne Australije.'],
        'Melburn': [21, 'Australija', 'Tramvaji prolaze uz žutu stanicu u ulici Flinders. Satovi iznad glavnog ulaza pokazuju vreme polaska vozova.'],
        'Sidnej': [22, 'Australija', 'Beli krovovi Opere nalik jedrima gledaju na sidnejsku luku. Preko vode se pruža veliki čelični luk Lučkog mosta.'],
        'Port Morsbi': [23, 'Papua Nova Gvineja', 'Glavni grad leži u Papuanskom zalivu. U priobalnim naseljima poput Hanuabade kuće na stubovima povezuju drvene staze iznad mora.'],
        'Okland': [24, 'Novi Zeland', 'Sa tornja Skaj vidi se mnoštvo jedrilica koje su Oklandu donele nadimak Grad jedara. U zalivu se ističe vulkansko ostrvo Rangitoto.'],
        'Vankuver': [25, 'Kanada', 'Uz pacifičku luku beli krovovi zdanja Kanada plejs liče na jedra. Iza njih se uzdižu planine prekrivene četinarskim šumama.'],
        'Sijetl': [26, 'SAD', 'Toranj Svemirska igla podignut je za Svetsku izložbu. Sa njegovog vidikovca za vedrih dana vidi se vulkan Rejnir.'],
        'San Francisko': [27, 'SAD', 'Narandžastocrveni most Golden gejt prelazi preko moreuza koji spaja zaliv sa Tihim okeanom. Magla često sakrije kolovoz, dok vrhovi stubova ostanu na suncu.'],
        'Los Anđeles': [28, 'SAD', 'Sa brda na kome je opservatorija Grifit vidi se veliki deo grada. U blizini su i čuvena bela slova Holivuda.'],
        'Meksiko Siti': [29, 'Meksiko', 'Palata lepih umetnosti prepoznaje se po narandžastoj kupoli i belom mermeru. U njenoj unutrašnjosti zidove prekrivaju veliki murali.'],
        'Havana': [30, 'Kuba', 'Šetalište Malekon prati morsku obalu Havane. Pored živopisnih fasada još uvek prolaze stari automobili jarkih boja.'],
        'Bogota': [31, 'Kolumbija', 'Žičara vodi do bele crkve na brdu Monserate. Odatle se vidi koliko se Bogota prostire po visoravni u Andima.'],
        'Kito': [32, 'Ekvador', 'Blizu ekvatora, pod vulkanom Pičinča, leži Kito. U starom gradu trgove okružuju crkve i kuće sa crvenim krovovima.'],
        'Lima': [33, 'Peru', 'U središtu Lime oko fontane se nižu zgrade sa rezbarenim drvenim balkonima. Grad se pruža sve do litica iznad Tihog okeana.'],
        'La Paz': [34, 'Bolivija', 'U La Pazu žičare služe kao gradski prevoz. Kabine prelaze preko strmih padina i povezuju grad sa susednim El Altom.'],
        'Santijago': [35, 'Čile', 'Iza staklenih kula Santijaga izdižu se Andi. Kroz grad teče reka Mapočo, koja izvire u tim planinama.'],
        'Buenos Ajres': [36, 'Argentina', 'Na širokoj Aveniji 9. jula stoji beli obelisk. U proleće krošnje žakarandi boje gradske ulice u ljubičasto.'],
        'Rio de Žaneiro': [37, 'Brazil', 'Žičara iznad zaliva vodi do vrha stene poznate kao Glava šećera. Odatle se vide ostrva i peščane plaže Rija.'],
        'Kazablanka': [38, 'Maroko', 'Na obali Atlantika stoji džamija Hasana Drugog. Talasi se razbijaju uz njen plato, a iznad njega se visoko uzdiže četvrtasti minaret.'],
        'Alžir': [39, 'Alžir', 'Bele kuće stare Kazbe spuštaju se niz padinu ka Sredozemnom moru. Uske uličice povezuju dvorišta, stepenice i male trgove.'],
        'Kairo': [40, 'Egipat', 'Nil protiče kroz Kairo, a na zapadnoj obali u susednoj Gizi počinje pustinja. Na njenom obodu stoje piramide i Velika sfinga.'],
        'Najrobi': [41, 'Kenija', 'Na samom rubu Najrobija nalazi se nacionalni park. Dok žirafe brste lišće akacija, u daljini se vide gradski neboderi.'],
        'Dar es Salam': [42, 'Tanzanija', 'U zaklonjenoj luci na Indijskom okeanu susreću se veliki brodovi i drvene jedrilice. Odavde trajekti polaze ka Zanzibaru.'],
        'Kejptaun': [43, 'Južnoafrička Republika', 'Iznad luke uzdiže se Stona planina sa gotovo ravnim vrhom. Kada se preko njega preliju oblaci, izgledaju kao beli stolnjak.']
    };

    const el = id => document.getElementById(id);
    const tekst = s => PodesavanjaManager.formatirajTekst(s);
    const slika = id => 'assets/kolekcije/' + id + '.png?v=2';
    let albumi, sve, album, izbor, pomeraj = 0;

    let otkljucane = new Set();

    const vrste = ['Gradovi', 'Države', 'Planine', 'Reke', 'Jezera', 'Ostrva', 'Znamenitosti'];
    const katalog = new Map(Object.entries(gradovi).map(([ime, [id, zemlja, opis]]) => {
        const kljuc = 'grad-' + id;
        return [kljuc, { kljuc, id, ime, zemlja, opis, vrsta: 'Gradovi' }];
    }));
    let pripremljenCiklus, vrsta;
    function pripremi() {
        const ciklus = KvartalniNivoManager.ciklus;
        if (pripremljenCiklus === ciklus) return;
        pripremljenCiklus = ciklus;
        const kartice = new Map();
        const kontinenti = new Map();
        for (const id of [...Ekspedicije.arhiva(ciklus).reverse(), ciklus]) {
            for (const nivo of Ekspedicije.ruta(id).nivoi) {
                if (!kontinenti.has(nivo.ime)) kontinenti.set(nivo.ime, new Map());
                for (const [, , , kljuc] of nivo.gradovi) {
                    const k = katalog.get(kljuc);
                    if (!k) continue;
                    kartice.set(kljuc, k);
                    kontinenti.get(nivo.ime).set(kljuc, k);
                }
            }
        }
        albumi = [...kontinenti].map(([ime, stavke]) => ({ ime, mesta: [...stavke.values()] }))
            .filter(a => a.mesta.length);
        album = albumi.find(a => a.ime === album?.ime);
        sve = [...kartice.values()];
    }

    function osvojena(k) {
        return otkljucane.has(k.kljuc);
    }

    const broj = mesta => mesta.filter(osvojena).length + ' / ' + mesta.length;
    function osvezi() {
        if (!el('album')) return;
        pripremi();
        otkljucane = Ekspedicije.kartice(KvartalniNivoManager.statistika);
        if (izbor && !osvojena(izbor)) izbor = null;
        el('album-broj').textContent = tekst('Put oko sveta · ' + broj(sve));
        const trofeji = el('put-trofeji');
        if (trofeji) {
            trofeji.replaceChildren();
            for (const id of (KvartalniNivoManager.statistika.trofejiPuta || []).slice().sort().reverse()) {
                if (!/^\d{4}-Q[1-4]$/.test(id)) continue;
                const bedz = document.createElement('div');
                const ikona = new Image();
                ikona.src = 'assets/pehar-clay-3d.png';
                ikona.alt = '';
                bedz.append(ikona, tekst(Ekspedicije.ruta(id).naziv + ' · ' + id + '\nOsvojen Antarktik'));
                trofeji.appendChild(bedz);
            }
        }
        if (el('album').open) prikazi(el('album-lista').scrollTop);
    }

    function prikazi(y = 0) {
        const lista = el('album-lista');
        const dostupne = vrste.filter(v => album?.mesta.some(k => k.vrsta === v));
        if (!dostupne.includes(vrsta)) vrsta = dostupne[0];
        const mesta = album ? album.mesta.filter(k => k.vrsta === vrsta) : sve;
        const s = KvartalniNivoManager.statistika;
        const ruta = Ekspedicije.ruta(s.ciklus);
        const sledeca = [...ruta.pragovi].find(([id]) => mesta.some(k => k.kljuc === id && !osvojena(k)));
        const preostalo = sledeca && sledeca[1] - (s.sezonskiPojmovi || 0);
        el('album-naslov').textContent = tekst(izbor?.ime || album?.ime || 'Kolekcije');
        el('album-serija').textContent = tekst(izbor ? album.ime + ' · ' + izbor.zemlja : (vrsta || 'Put oko sveta') + ' · ' + broj(mesta));
        el('album-nazad').textContent = tekst(izbor ? 'Nazad u album' : album ? 'Svi kontinenti' : 'Soba trofeja');
        if (izbor) {
            lista.innerHTML = `<article><img decoding="async" src="${slika(izbor.id)}" alt="${tekst(izbor.ime)}">
                <p>${tekst(izbor.opis)}</p></article>`;
        } else {
            const info = !album ? 'Kartice osvajaš na aktivnoj mapi. Ponovni dolazak do poznate lokacije donosi dukate.'
                : sledeca ? mesta.find(k => k.kljuc === sledeca[0]).ime + ' · Broj koraka do kartice: ' + preostalo
                : mesta.every(osvojena) ? 'Sve kartice su osvojene!' : 'Preostale kartice možeš osvojiti kada se lokacije ponovo pojave.';
            const elementi = album ? mesta : albumi;
            const filteri = dostupne.length > 1 ? dostupne.map(v =>
                `<button data-vrsta="${v}" aria-pressed="${vrsta === v}">${tekst(v)}</button>`).join('') : '';
            lista.innerHTML = `${filteri}<p>${tekst(info)}</p><div class="${album ? 'album-gradovi' : 'album-korice'}">` +
                elementi.map((item, i) => {
                    const zakljucano = album && !osvojena(item);
                    const naslovna = album ? item : item.mesta[Math.floor(item.mesta.length / 2)];
                    return `<button data-izbor="${album ? album.mesta.indexOf(item) : i}" ${zakljucano ? 'disabled' : ''}>
                        <img alt="" decoding="async" loading="lazy" src="${slika(zakljucano ? 'brava' : naslovna.id + '-m')}">
                        <strong>${tekst(item.ime)}</strong>
                        ${album ? '' : '<span>' + broj(item.mesta) + '</span>'}</button>`;
                }).join('') + '</div>';
        }
        lista.scrollTop = y;
    }

    // Jedan pokušaj druge veličine iste kartice. Brava nikad ne traži grad.
    el('album-lista').addEventListener('error', ({ target: img }) => {
        if (!img.matches?.('img')) return;
        const par = img.getAttribute('src')?.match(/^assets\/kolekcije\/(\d+)(-m)?\.png/);
        if (par && !img.dataset.rezerva) {
            img.dataset.rezerva = '1';
            img.src = slika(par[1] + (par[2] ? '' : '-m'));
        } else img.style.visibility = 'hidden';
    }, true);

    el('album-lista').addEventListener('click', e => {
        const tip = e.target.closest('button[data-vrsta]');
        if (tip) {
            vrsta = tip.dataset.vrsta;
            return prikazi();
        }
        const btn = e.target.closest('button[data-izbor]');
        if (!btn || btn.disabled) return;
        const i = Number(btn.dataset.izbor);
        if (album) {
            pomeraj = el('album-lista').scrollTop;
            izbor = album.mesta[i];
        } else album = albumi[i];
        prikazi();
    });

    function nazad() {
        if (izbor) {
            izbor = null;
            prikazi(pomeraj);
        } else if (album) {
            album = null;
            prikazi();
        } else el('album').close();
    }

    el('album').addEventListener('cancel', e => { e.preventDefault(); nazad(); });
    return {
        osvezi, nazad,
        podaciKartice(kljuc) {
            const k = katalog.get(kljuc);
            return k && { ime: k.ime, slika: slika(k.id + '-m') };
        },
        noveKartice(statistika, koraci) {
            pripremi();
            const osvojene = statistika.noveKartice || Ekspedicije.dodaj({
                ...statistika, sezonskiPojmovi: statistika.sezonskiPojmovi - koraci
            }, koraci).noveKartice;
            return sve.filter(k => osvojene.includes(k.kljuc))
                .map(k => ({ ime: k.ime, slika: slika(k.id + '-m') }));
        },
        otvori() {
            pripremi();
            album = izbor = null;
            osvezi();
            prikazi();
            el('album').showModal();
        }
    };
})();
