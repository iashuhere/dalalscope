import urllib.request, zipfile, io, json, csv
UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36','Accept':'*/*'}
D='20261229'
U=['https://nsearchives.nseindia.com/content/fo/BhavCopy_NSE_FO_0_0_0_%s_F_0000.csv.zip'%D,
'https://nsearchives.nseindia.com/content/cd/BhavCopy_NSE_CD_0_0_0_%s_F_0000.csv.zip'%D,
'https://nsearchives.nseindia.com/archives/cd/bhav/BhavCopy_NSE_CD_0_0_0_%s_F_0000.csv.zip'%D,
'https://nsearchives.nseindia.com/content/com/BhavCopy_NSE_CO_0_0_0_%s_F_0000.csv.zip'%D,
'https://nsearchives.nseindia.com/content/fo/fo_mktlots.csv',
'https://www.bseindia.com/download/Bhavcopy/Derivative/BhavCopy_BSE_FO_0_0_0_%s_F_0000.CSV'%D,
'https://public.fyers.in/sym_details/MCX_COM_sym_master.json',
'https://public.fyers.in/sym_details/NSE_CD_sym_master.json',
'https://public.fyers.in/sym_details/MCX_COM.csv',
'https://www.mcxindia.com/market-data/bhavcopy']
for u in U:
    print('\n=====',u)
    try:
        b=urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=40).read()
        print('OK',len(b))
        if u.endswith('.zip'):
            z=zipfile.ZipFile(io.BytesIO(b)); b=z.read(z.namelist()[0]); print(z.namelist())
        t=b.decode('utf-8','replace')
        if u.endswith('.json'):
            j=json.loads(t); print(len(j)); ks=list(j)
            for k in ks[:2]+ks[-1:]: print(k,json.dumps(j[k]))
        else:
            print(t[:900])
            if 'BhavCopy' in u:
                R=list(csv.DictReader(io.StringIO(t))); from collections import Counter
                print(Counter(r['FinInstrmTp'] for r in R)); seen=set()
                for r in R:
                    if r['FinInstrmTp'] in seen: continue
                    seen.add(r['FinInstrmTp']); print(dict(r))
    except Exception as e: print('FAIL',repr(e)[:200])
