"""Refresh data/contracts.json: futures and options contracts with lot sizes and closing prices.

Stock and index F&O: NSE's end-of-day F&O bhavcopy, plus SENSEX and BANKEX from BSE's.
Currency: NSE's currency bhavcopy (rupee pairs). Commodity: MCX metal and energy contracts from
the public symbol list FYERS publishes, because MCX has no plain download.

Each group is replaced only when a complete, newer list was read; otherwise the last good one stays.
Shape: {"fo":{"date","list":[{"s","n","x","u","f":[[expiry,lot,price]],"o":[[expiry,lot,"strike:call:put|..."]]}]},"mcx":{},"cds":{}}
"""
import csv, datetime, io, json, os, sys, urllib.request, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'contracts.json')
IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'

INDEX = {'NIFTY': 'Nifty 50', 'BANKNIFTY': 'Nifty Bank', 'FINNIFTY': 'Nifty Financial Services', 'MIDCPNIFTY': 'Nifty Midcap Select',
         'NIFTYNXT50': 'Nifty Next 50', 'SENSEX': 'BSE Sensex', 'BANKEX': 'BSE Bankex'}
FX = {'USDINR': 'US dollar', 'EURINR': 'Euro', 'GBPINR': 'British pound', 'JPYINR': 'Japanese yen (per 100)'}
FX_LOT = 1000  # 1,000 units of the foreign currency; 1,00,000 yen quoted per 100, so 1,000 as well
# lot = how many quoted units one contract holds. Checked against the list on every run.
MCX = {'GOLD': ('Gold (1 kg)', 100), 'GOLDM': ('Gold Mini (100 g)', 10), 'GOLDTEN': ('Gold Ten (10 g)', 1), 'GOLDGUINEA': ('Gold Guinea (8 g)', 1),
       'GOLDPETAL': ('Gold Petal (1 g)', 1), 'SILVER': ('Silver (30 kg)', 30), 'SILVERM': ('Silver Mini (5 kg)', 5), 'SILVERMIC': ('Silver Micro (1 kg)', 1),
       'CRUDEOIL': ('Crude Oil (100 barrels)', 100), 'CRUDEOILM': ('Crude Oil Mini (10 barrels)', 10), 'NATURALGAS': ('Natural Gas (1,250 mmBtu)', 1250),
       'NATGASMINI': ('Natural Gas Mini (250 mmBtu)', 250), 'COPPER': ('Copper (2,500 kg)', 2500), 'ZINC': ('Zinc (5,000 kg)', 5000), 'ZINCMINI': ('Zinc Mini (1,000 kg)', 1000),
       'LEAD': ('Lead (5,000 kg)', 5000), 'LEADMINI': ('Lead Mini (1,000 kg)', 1000), 'ALUMINIUM': ('Aluminium (5,000 kg)', 5000), 'ALUMINI': ('Aluminium Mini (1,000 kg)', 1000)}


def get(url, referer=None):
    h = {'User-Agent': UA, 'Accept': '*/*'}
    if referer:
        h['Referer'] = referer
    with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=60) as r:
        return r.read()


def bhav(url, referer):
    try:
        b = get(url, referer)
        if b[:2] == b'PK':
            z = zipfile.ZipFile(io.BytesIO(b))
            b = z.read([n for n in z.namelist() if n.lower().endswith('.csv')][0])
        rows = list(csv.DictReader(io.StringIO(b.decode('utf-8', 'replace'))))
        return rows if rows and 'TckrSymb' in rows[0] else None
    except Exception as e:
        print('unavailable:', url.split('/')[-1], type(e).__name__, str(e)[:80])
        return None


def num(x):
    try:
        return float(x)
    except Exception:
        return 0.0


def fmt(p, dec=2):
    return ('%.*f' % (dec, p)).rstrip('0').rstrip('.')


def price(r):
    # a contract that did not trade keeps an old close, so use the day's settlement price instead
    return num(r['ClsPric']) if num(r['TtlTradgVol']) > 0 and num(r['ClsPric']) > 0 else num(r['SttlmPric'])


def near(strikes, spot, n):
    """n strikes each side of the money"""
    ks = sorted(strikes)
    i = min(range(len(ks)), key=lambda j: abs(ks[j] - spot))
    return ks[max(0, i - n):i + n + 1]


def chain(opts, spot, n, dec=2):
    """opts: {strike: {'CE': price, 'PE': price}}"""
    if not opts:
        return ''
    return '|'.join('%s:%s:%s' % (fmt(k, 4), fmt(opts[k].get('CE', 0), dec), fmt(opts[k].get('PE', 0), dec)) for k in near(opts, spot, n))


def pack(rows, day, names, exch, lot=None, dec=2):
    by = {}
    for r in rows:
        t, s, ex = r['FinInstrmTp'], r['TckrSymb'].strip(), r['XpryDt']
        if s not in names or ex <= day:
            continue
        kind = 'f' if t in ('STF', 'IDF', 'CDF') else 'o' if t in ('STO', 'IDO', 'CDO') else None
        l, p = lot or int(num(r['NewBrdLotQty'])), price(r)
        if not kind or l <= 0 or p <= 0:
            continue
        d = by.setdefault(s, {'u': 0, 'f': {}, 'o': {}})
        d['u'] = num(r['UndrlygPric']) or d['u']
        if kind == 'f':
            d['f'][ex] = [ex, l, round(p, dec)]
        else:
            o = d['o'].setdefault(ex, [l, {}])
            o[1].setdefault(num(r['StrkPric']), {})[r['OptnTp']] = p
    out = []
    for s, d in by.items():
        big = s in INDEX
        fut = [d['f'][k] for k in sorted(d['f'])][:3]
        opt = []
        for ex in sorted(d['o'])[:5 if big else 2]:
            l, o = d['o'][ex]
            c = chain(o, d['u'], 15 if big else 8, dec)
            if c:
                opt.append([ex, l, c])
        if fut or opt:
            out.append({'s': s, 'n': names[s], 'x': exch, 'u': d['u'], 'f': fut, 'o': opt})
    return out


def lot_names():
    try:
        t = get('https://nsearchives.nseindia.com/content/fo/fo_mktlots.csv', 'https://www.nseindia.com/').decode('utf-8', 'replace')
        return {r[1].strip(): ' '.join(r[0].split()) for r in csv.reader(io.StringIO(t)) if len(r) > 2 and r[1].strip()}
    except Exception as e:
        print('lot file unavailable:', e)
        return {}


def stock_names():
    try:
        return dict(l.split('|')[:2] for l in json.load(open(os.path.join(ROOT, 'data', 'prices.json')))['data'].split('\n'))
    except Exception:
        return {}


def days(have):
    today = datetime.datetime.now(IST).date()
    for back in range(8):
        d = today - datetime.timedelta(days=back)
        if d.isoformat() <= have:
            return
        if d.weekday() < 5:
            yield d


def fo(have):
    for d in days(have):
        ymd = d.strftime('%Y%m%d')
        rows = bhav('https://nsearchives.nseindia.com/content/fo/BhavCopy_NSE_FO_0_0_0_%s_F_0000.csv.zip' % ymd, 'https://www.nseindia.com/')
        if not rows:
            continue
        bse = bhav('https://www.bseindia.com/download/Bhavcopy/Derivative/BhavCopy_BSE_FO_0_0_0_%s_F_0000.CSV' % ymd, 'https://www.bseindia.com/')
        if not bse and d == datetime.datetime.now(IST).date():
            print('waiting for the BSE file of', d)
            continue
        names = {r['TckrSymb'].strip(): r['TckrSymb'].strip() for r in rows}
        names.update({k: v for k, v in {**lot_names(), **stock_names()}.items() if k in names})
        names.update({k: v for k, v in INDEX.items() if k in names})
        lst = pack(rows, d.isoformat(), names, 'NSE') + pack(bse or [], d.isoformat(), {k: INDEX[k] for k in ('SENSEX', 'BANKEX')}, 'BSE')
        idx = {x['s']: x for x in lst}
        if len(lst) < 100 or not idx.get('NIFTY', {}).get('o') or not idx.get('NIFTY', {}).get('f'):
            print('F&O sanity check failed', len(lst))
            return None
        order = {k: i for i, k in enumerate(['NIFTY', 'BANKNIFTY', 'SENSEX', 'FINNIFTY', 'MIDCPNIFTY', 'NIFTYNXT50', 'BANKEX'])}
        lst.sort(key=lambda x: (order.get(x['s'], 99), x['s']))
        return {'date': d.isoformat(), 'list': lst}
    return None


def cds(have):
    for d in days(have):
        rows = bhav('https://nsearchives.nseindia.com/archives/cd/bhav/BhavCopy_NSE_CD_0_0_0_%s_F_0000.csv.zip' % d.strftime('%Y%m%d'), 'https://www.nseindia.com/')
        if not rows:
            continue
        lst = pack(rows, d.isoformat(), FX, 'NSE', lot=FX_LOT, dec=4)
        lst.sort(key=lambda x: list(FX).index(x['s']))
        usd = next((x for x in lst if x['s'] == 'USDINR'), None)
        if not usd or not usd['f'] or not 50 < usd['f'][0][2] < 200:
            print('Currency sanity check failed')
            return None
        return {'date': d.isoformat(), 'list': lst}
    return None


def mcx(have):
    try:
        j = json.loads(get('https://public.fyers.in/sym_details/MCX_COM_sym_master.json'))
    except Exception as e:
        print('MCX list unavailable:', type(e).__name__, str(e)[:80])
        return None
    by, day = {}, ''
    today = datetime.datetime.now(IST).date().isoformat()
    for r in j.values():
        s = r.get('underSym')
        if s not in MCX or not r.get('previousClose'):
            continue
        if num(r.get('qtyMultiplier')) != MCX[s][1]:
            print('lot size changed for', s, r.get('qtyMultiplier'), '- skipped')
            continue
        ex = datetime.datetime.fromtimestamp(int(r['expiryDate']), IST).date().isoformat()
        if ex <= today:
            continue
        day = max(day, r.get('lastUpdate') or '')
        d = by.setdefault(s, {'f': {}, 'o': {}})
        p = float(r['previousClose'])
        if r['optType'] == 'XX':
            d['f'][ex] = [ex, MCX[s][1], round(p, 2)]
        elif num(r.get('previousOi')) > 0:  # skip options nobody holds: their close can be months old
            d['o'].setdefault(ex, {}).setdefault(float(r['strikePrice']), {})[r['optType']] = p
    lst = []
    for s in MCX:
        d = by.get(s)
        if not d or not d['f']:
            continue
        fut = [d['f'][k] for k in sorted(d['f'])]
        opt = []
        for ex in sorted(d['o'])[:2]:
            spot = next((f[2] for f in fut if f[0] >= ex), fut[-1][2])
            opt.append([ex, MCX[s][1], chain(d['o'][ex], spot, 8)])
        lst.append({'s': s, 'n': MCX[s][0], 'x': 'MCX', 'u': fut[0][2], 'f': fut[:3], 'o': opt})
    if len(lst) < 10 or not any(x['s'] == 'GOLD' for x in lst) or not any(x['s'] == 'CRUDEOIL' for x in lst):
        print('MCX sanity check failed', [x['s'] for x in lst])
        return None
    return {'date': day, 'list': lst} if day > have else None


def main():
    old = json.load(open(OUT)) if os.path.exists(OUT) else {}
    new = dict(old)
    for key, fn in (('fo', fo), ('mcx', mcx), ('cds', cds)):
        try:
            g = fn(old.get(key, {}).get('date', ''))
        except Exception as e:
            print(key, 'failed:', type(e).__name__, e)
            g = None
        if g:
            new[key] = g
            print(key, g['date'], len(g['list']), 'underlyings,', sum(len(x['f']) for x in g['list']), 'futures')
    if new == old:
        print('No newer contracts')
        return 0
    json.dump(new, open(OUT, 'w'), ensure_ascii=False, separators=(',', ':'))
    print('bytes', os.path.getsize(OUT))
    return 0


if __name__ == '__main__':
    sys.exit(main())
