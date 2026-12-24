"""Write-only, authenticated delivery of bounded model status records, separate from prompts and keys."""
import hashlib,hmac,json,os,time
from pathlib import Path
from urllib import request
from urllib.error import HTTPError
from providers import NoRedirect

def record(event):
    path=os.getenv('WRITER_EVENTS')
    if not path:return
    try:
        with open(path,'a',encoding='utf8') as log:
            log.write(json.dumps(event,separators=(',',':'))+'\n')
    except OSError:
        print('::warning::Model activity log unavailable')

def deliver():
    key=os.getenv('MODEL_REPORT_KEY')
    if not key:
        print('::warning::Model reporting has not been configured')
        return
    path=Path(os.environ['WRITER_EVENTS'])
    if not path.is_file():raise ValueError('No activity file')
    rows=[json.loads(line) for line in path.read_text().splitlines()]
    run=os.environ['GITHUB_RUN_ID']+'-'+os.environ['GITHUB_RUN_ATTEMPT']
    raw=json.dumps(dict(run=run,stamp=int(time.time()),events=rows),separators=(',',':')).encode()
    signature=hmac.new(key.encode('ascii'),raw,hashlib.sha256).hexdigest()
    req=request.Request('https://admin.strivezs.com/internal/model-report',data=raw,
        headers={'User-Agent':'StriveZs-Publisher/1.0 (+https://strivezs.com/)',
                 'Content-Type':'application/json','X-Report-Signature':signature})
    with request.build_opener(request.ProxyHandler({}),NoRedirect()).open(req,timeout=12) as response:
        if response.status!=204:raise ValueError('Report not accepted')

if __name__=='__main__':
    try:deliver()
    except Exception as err:
        reason='HTTP '+str(err.code) if isinstance(err,HTTPError) else type(err).__name__
        print(f'::warning::Model report unavailable ({reason}). Publishing can continue.')
        raise SystemExit(1)
