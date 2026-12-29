"""Edition-level writing, isolated from public feed collection and static rendering."""
import hashlib,json,os,time
from pathlib import Path
from datetime import date
from urllib.error import HTTPError
import providers
from model_report import record

def signature(issue):
    inputs=['analysis-v1',providers.sources(issue)]
    if issue.get('signal_context'):inputs.append(issue['signal_context'])
    return hashlib.sha256(json.dumps(inputs,ensure_ascii=False).encode()).hexdigest()

def enrich(state,locked=None,budget=330):
    from reports import issues
    if locked is None:
        from brief_store import read_records
        locked=read_records()
    today=date.fromisoformat(state['checked'][:10])
    cache=state.setdefault('writing',{})
    history=state.setdefault('writer_calls',{})
    live=set()
    stop=time.monotonic()+budget
    for name in providers.ENV:
        history[name]=[stamp for stamp in history.get(name,[]) if stamp>time.time()-86400]
    disabled=set()
    record(dict(type='start',keys=[bool(os.getenv(providers.ENV[k])) for k in ('gemini','openrouter')]))
    for i in (2,3):
        for editions in issues(state,i).values():
            live.update(e['path'] for e in editions)
            e=next((x for x in editions if x['closed']),None)
            if not e or e['path'] in locked or e['generated'] or not providers.sources(e):continue
            if (today-date.fromisoformat(e['stamp'][:10])).days>2:continue
            for model in (providers.PRIMARY,*providers.BACKUPS):
                name='gemini' if model==providers.PRIMARY else 'openrouter'
                key=os.getenv(providers.ENV[name])
                calls=history[name]
                if not key or name in disabled or len(calls)>=providers.LIMIT[name]:continue
                pause=max(0,calls[-1]+(13 if name=='gemini' else 4)-time.time()) if calls else 0
                if stop-time.monotonic()<pause+10:continue
                if pause:time.sleep(pause)
                calls.append(int(time.time()))
                start=time.monotonic()
                outcome='failure'
                accepted=0
                try:
                    result=providers.call(e,model,key,timeout=min(65,max(5,int(stop-time.monotonic()))))
                    cache[e['path']]=dict(result,digest=signature(e),model=model)
                    accepted=len(result['notes'])
                    outcome='accepted'
                    print(e['path'],model,'解读通过',len(result['notes']),'/',len(providers.sources(e)))
                    break
                except HTTPError as err:
                    outcome='http'+str(err.code)
                    print(e['path'],model,'HTTP',err.code)
                    if err.code in (401,402,403) or (err.code in (429,503) and name=='gemini'):disabled.add(name)
                except Exception as err:
                    outcome='rejected' if isinstance(err,(ValueError,KeyError,TypeError)) else 'network' if isinstance(err,OSError) else 'failure'
                    print(e['path'],model,type(err).__name__)
                finally:
                    record(dict(type='call',at=calls[-1],issue=e['path'],model=model,result=outcome,
                                ms=min(420000,round((time.monotonic()-start)*1000)),notes=accepted))
            else:
                record(dict(type='fallback',issue=e['path'],at=int(time.time())))
                print(e['path'],'保留原文与规则导读')
    for path in set(cache)-live:del cache[path]
    counts={k:len(history[k]) for k in providers.ENV}
    record(dict(type='finish',counts=[counts[k] for k in ('gemini','openrouter')]))
    return counts

if __name__=='__main__':
    target=Path(__file__).with_name('feeds.json')
    state=json.loads(target.read_text(encoding='utf8'))
    counts=enrich(state)
    temp=target.with_suffix('.tmp')
    temp.write_text(json.dumps(state,ensure_ascii=False,indent=1),encoding='utf8')
    temp.replace(target)
    if os.getenv('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'],'a',encoding='utf8') as log:
            print('近 24 小时简报请求（含失败，按缓存统计）',file=log)
            for key,count in counts.items():print(f'- {key} {count} / {providers.LIMIT[key]}',file=log)
