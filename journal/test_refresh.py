import json
import unittest
from datetime import date
from unittest.mock import patch
from front import popular
import intelligence,radar,os
from refresh import trending, canonical, merge, refresh, parse_news, bilibili, japan, iso, BASE
from publishing import daily, week_dates
from reports import bounds, edition_day, snapshot, issues, publish
from xml.etree import ElementTree as ET

SOURCE='本次发布披露了测试条件、计算资源与评价方式，所有结果都来自厂商的内部测试。'
NOTE='评估同一项任务时，模型可调用的工具会改变完成任务的方式。若允许查阅文档，模型可以检索到缺少的知识。若没有外部工具，模型只能使用输入提供的线索。两种测试的分数直接比较，可能把工具的作用算到模型本身。'
WATCH='后续可对照相同任务、相同工具权限和推理预算下的结果，查看优势在条件一致时是否仍然存在。'
INTRO='厂商披露的评测结果给出了理解模型能力的起点。判断它们是否适合实际工作，先检查任务内容和可用工具，再比较消耗的资源。还要注意测试由谁执行，内部结果仍需要独立的评测验证。'
def example():
    return dict(overview=INTRO,items=[dict(id=0,explanation=NOTE,watch=WATCH)])

class IndexingTests(unittest.TestCase):
    def test_paper_links_skip_old_academic_entry(self):
        from release import canonical_links
        before='<a href="../../../../research.html#p-Paper_123-x">Paper</a>'
        self.assertEqual(canonical_links(before),'<a href="https://research.strivezs.com/#p-Paper_123-x">Paper</a>')
        other='<a href="https://example.org/research.html#p-1">Other</a>'
        self.assertEqual(canonical_links(other),other)

    def test_public_pages_must_remain_indexable(self):
        from release import Links
        for name,content in [('robots','follow, NOINDEX'),('Googlebot','none')]:
            with self.assertRaisesRegex(ValueError,'Indexing blocked'):
                Links(BASE/'index.html').feed(f'<meta name="{name}" content="{content}"><meta name="robots" content="index">')


class CatchupTests(unittest.TestCase):
    def test_schedule_gaps_and_cutoff(self):
        from catchup import reason
        from datetime import datetime, timezone, timedelta
        t = datetime(2026, 12, 23, 13, 39, tzinfo=timezone.utc)
        titles = [f'{name}-daily-2026-12-23.html' for name in ('ai', 'finance')]
        self.assertFalse(reason(t, t-timedelta(minutes=119), titles))
        self.assertTrue(reason(t, t-timedelta(hours=2), titles))
        self.assertTrue(reason(t, None, titles))
        self.assertTrue(reason(t, t, {}))
        self.assertTrue(reason(t, t-timedelta(minutes=39), titles[:1]))
        self.assertFalse(reason(t, t-timedelta(minutes=12), titles[:1]))
        # Local midnight must not move the deadline to the next evening.
        after = t+timedelta(hours=4)
        self.assertFalse(reason(after, t+timedelta(hours=3), titles))
        self.assertTrue(reason(after, t+timedelta(hours=3), titles[1:]))
        self.assertTrue(reason(t+timedelta(days=1), t+timedelta(hours=23), titles))

    def test_fresh_archive_client_skips_duplicate_release(self):
        import catchup
        from datetime import datetime, timezone, timedelta
        from email.utils import format_datetime
        from io import BytesIO
        now = datetime.now(timezone.utc)
        deadline = (now - timedelta(hours=13)).date()
        files = [f'{name}-daily-{deadline}.html' for name in ('ai', 'finance')]
        response = BytesIO(json.dumps(files).encode())
        response.headers = {'Last-Modified': format_datetime(now, usegmt=True)}
        with patch('catchup.urllib.request.urlopen', return_value=response) as fetch:
            self.assertFalse(catchup.check())
            self.assertTrue(fetch.call_args.args[0].get_header('User-agent').startswith('StriveZs-Archive/'))

    def test_unknown_publication_gets_a_normal_checked_build(self):
        import catchup
        with patch('catchup.urllib.request.urlopen', side_effect=TimeoutError()):
            self.assertTrue(catchup.check())


class InternationalReading(unittest.TestCase):
    def test_english_edition_links_and_guides(self):
        from fieldnotes import GUIDES
        from lab import TOOLS
        files=set(json.loads((BASE/'en-files.json').read_text()))
        for tool in TOOLS:
            path='en/lab-'+tool+'.html'
            self.assertIn(path,files)
            self.assertIn('Runs in your browser',(BASE/path).read_text())
        for original,slug,*_ in GUIDES:
            page=(BASE/'en'/('note-'+slug+'.html')).read_text()
            self.assertIn('Chinese original',page)
            self.assertIn('hreflang="zh-CN"',page)
            self.assertIn('class="prose essay"',page)
        for page in files:
            self.assertIn('<html lang="en">',(BASE/page).read_text())
        self.assertIn('href="notes.html"',(BASE/'en/index.html').read_text())

    def test_search_body_indexes(self):
        def index(group):
            data=(BASE/('full-'+group+'.js')).read_text()
            return json.loads(data.removeprefix('window.full_'+group+'=').strip().removesuffix(';'))
        notes=index('notes')
        self.assertEqual(len(notes),len(json.loads((BASE/'archive.json').read_text())))
        self.assertTrue(any('先验概率' in text for body in notes.values() for text in body))
        self.assertIn('coin',' '.join(index('english')['en/note-maximum-likelihood.html']))
        briefs=index('briefs')
        self.assertEqual(set(briefs),set(json.loads((BASE/'issue-files.json').read_text())))
        for key,parts in briefs.items():
            page=(BASE/key).read_text()
            self.assertIn('story-0',parts)
            for anchor in parts:
                if anchor:self.assertIn('id="'+anchor+'"',page)

    def test_english_sources_remain_in_period(self):
        from english import select_editions
        row=['kind','Source','A local research release','2026-12-20 12:00','An English summary.','https://example.org/a']
        zh=['类别','来源','中文标题','2026-12-20 13:00','正文','https://example.org/b']
        issue=dict(path='ai-daily-2026-12-20.html',closed=True,rows=[zh],texts={zh[-1]:[zh[2],zh[4]]})
        def items():
            return select_editions({2:{'daily':[issue]}},{'news':{2:[row]}})[2]
        self.assertEqual(items(),{})
        issue['closed']=False
        self.assertEqual(items()['daily'][0]['rows'][0][1],row[2])
        row[3]='2026-12-20 21:00'
        self.assertEqual(items(),{})


class ReaderUpdates(unittest.TestCase):
    def test_photo_ranking_uses_subject_and_visible_context(self):
        from article_photos import candidates
        a='https://www.ifanr.com/1703424'
        host='https://s3.ifanr.com/wp-content/uploads/2026/12/'
        html=f"""<div class="c-article-content"><img src="{host}cover.png" alt="星空风景">
        <figure><img src="{host}chart.png"><figcaption>Claude 深度评测结果</figcaption></figure>
        <img src="{host}best.png" alt="Claude 深度评测结果对比">
        <img src="{host}ifanr-1797898665390-12.jpg!720" alt="Claude 深度评测"></div>"""
        choices=candidates(a,html,'Claude 深度评测结果对比')
        self.assertEqual([x['url'] for x in choices],[host+'best.png',host+'chart.png'])
        self.assertGreater(choices[0]['match'],choices[1]['match'])

    def test_trade_share_requires_matching_period_and_city(self):
        from perspective import trade_share
        sample='今年1月至11月，浙江宁波余姚市民营企业进出口值首次突破千亿元，达1017.3亿元，同比增长17.1%。\n数据显示，今年前11个月，余姚全市进出口总值首次突破1200亿元，达1246.3亿元，同比增长16.4%。'
        self.assertIn('81.6%',trade_share(sample)[1])
        self.assertIsNone(trade_share(sample.replace('余姚全市','宁波全市')))
        self.assertIsNone(trade_share(sample.replace('前11个','前10个')))

    def test_claim_units_and_cutoff(self):
        import providers
        for bad in ['利率增长了5个百分点','利率增长了5倍','午后收盘上涨5%']:
            with self.assertRaises(ValueError):providers.check_claims(bad,'午间上涨5%。')
        providers.check_claims('午间上涨5.0％','午间上涨5%。')

    def test_cross_issue_tracking_has_no_future_links(self):
        from perspective import thread,calculation
        def edition(day,url):
            title='OpenAI 研究 & <公告>'
            return dict(path=f'ai-daily-{day}.html',span=day,closed=True,
                rows=[['模型','来源',title,day,'',url]],texts={url:[title,'正文']})
        current=edition('2026-12-20','c')
        daily=[edition('2026-12-21','d'),current,edition('2026-12-18','a'),edition('2026-12-16','a')]
        links=thread({'daily':daily},current,'daily')
        self.assertIn('ai-daily-2026-12-16.html#story-0',links)
        self.assertIn('&lt;公告&gt;',links)
        self.assertNotIn('12-21',links)
        self.assertNotIn('12-18',links)
        self.assertIn('5 倍',calculation('每百万输入和输出 token 分别为 1.5 美元和 7.5 美元')[1])
        self.assertIsNone(calculation('单价分别为 1.5 元和 7.5 美元'))

class Updates(unittest.TestCase):
    def setUp(self):
        self.now=iso('2026-12-18 17:00')
        self.mon=date(2026,12,14)
        self.state=json.loads((BASE/'feeds.json').read_text(encoding='utf8'))

    def test_boards(self):
        html=b'<article><h2><a href="/org/repo">repo</a></h2><p>Data &amp; AI</p>1,203 stars today</article>'
        self.assertEqual(radar.parse('day',html),[['org/repo','Data & AI','',1203]])
        with self.assertRaises(ValueError):radar.parse('day',b'<article>none</article>')
        state={'boards':{'day':dict(rows=[1],at='2026-12-17 11:00',ok=True)}}
        def fail(*args):raise OSError()
        with patch('builtins.print'):radar.refresh_boards(state,self.now,fail,'',True)
        self.assertFalse(state['boards']['day']['ok'])
        self.assertEqual(state['boards']['day']['rows'],[1])

    @patch.dict(os.environ,{'OPENROUTER_API_KEY':'fixture','GEMINI_API_KEY':''})
    @patch('intelligence.time.sleep',lambda x:None)
    @patch('providers.request.build_opener')
    def test_generation(self,opener):
        row=['模型','Example','News','2026-05-31 18:00',SOURCE,'https://example.org']
        state=dict(checked='2026-05-31 20:00',news=[[],[],[row],[]])
        snapshot(state)
        intelligence.enrich(state)
        opener.assert_not_called()
        state['checked']='2026-05-31 21:10'
        snapshot(state)
        answer=example()
        response=opener.return_value.open.return_value.__enter__.return_value
        response.read.return_value=json.dumps(dict(choices=[dict(message=dict(content=json.dumps(answer)))]))
        intelligence.enrich(state)
        intelligence.enrich(state)
        self.assertEqual(opener.call_count,3)
        book=issues(state,2)
        import brief_store,reports
        self.assertEqual(book['monthly'][0]['overview'],'AI 导读 · '+INTRO)
        e=book['weekly'][0]
        self.assertIn('News',e['lead'])
        self.assertEqual(e['texts'][row[5]],[row[2],SOURCE+'\nAI 解读 · '+NOTE+'\n继续观察 · '+WATCH])
        frozen=brief_store.freeze(e)
        self.assertEqual(brief_store.freeze(brief_store.thaw(frozen,{})),frozen)
        html=reports.render(2,book,'weekly',0,state['checked'])
        self.assertIn('class="editor-note"',html)
        self.assertIn(WATCH,html)
        self.assertNotIn('AI 摘要',html)
        with self.assertRaises(ValueError):intelligence.providers.check(answer,[0,1])
        answer['items'][0]['explanation']='<script>不可信</script>'+NOTE
        with self.assertRaises(ValueError):intelligence.providers.compose(e,answer)
        state['writing']={}
        response.read.return_value=b'not valid JSON'
        with patch('builtins.print'):intelligence.enrich(state)
        self.assertFalse(issues(state,2)['daily'][0]['generated'])

    @patch.dict(os.environ,{'GEMINI_API_KEY':'fake','OPENROUTER_API_KEY':'fake'})
    @patch('intelligence.time.sleep',lambda x:None)
    @patch('providers.call')
    def test_provider_switch_and_archive_lock(self,call):
        from providers import PRIMARY,BACKUPS,LIMIT
        from urllib.error import HTTPError
        import time
        row=['模型','来源','新模型','2026-05-31 18:00',SOURCE,'https://example.org/a']
        state=dict(checked='2026-05-31 21:01',news=[[],[],[row],[]])
        snapshot(state)
        locked={'ai-monthly-2026-05-31.html'}
        draft=dict(overview=INTRO,notes={'0':[NOTE,WATCH]})
        call.side_effect=[HTTPError('',503,'unavailable',{},None),draft,draft]
        intelligence.enrich(state,locked)
        self.assertEqual([x.args[1] for x in call.call_args_list],[PRIMARY,BACKUPS[0],BACKUPS[0]])
        self.assertTrue(locked.isdisjoint(state['writing']))
        state['writing']={}
        state['writer_calls']={k:[int(time.time())]*n for k,n in LIMIT.items()}
        intelligence.enrich(state,locked)
        self.assertEqual(call.call_count,3)
        self.assertFalse(state['writing'])

    @patch('providers.request.build_opener')
    def test_gemini_shape_and_claims(self,opener):
        import providers
        response=opener.return_value.open.return_value.__enter__.return_value
        issue=dict(path='finance-weekly-2026-12-20.html',title='金融周报',
          rows=[['中国','来源','沪指微涨','2026-12-18 15:06','12月18日沪指收涨0.10%','https://example.org']],
          texts={'https://example.org':['沪指微涨','12月18日沪指收涨0.10%']})
        issue['texts']['https://example.org'][1]+='，其他主要指数出现分化，多个板块表现不同。'
        data=example()
        data['items'][0]['explanation']='12月18日沪指上涨0.1%。指数权重会影响涨跌方向，跨市场对照时还要核对成分股范围。只看涨跌家数，无法得知每只股票在指数中占多大权重，也看不出权重较大的品种对当日指数的具体贡献。'
        response.read.return_value=json.dumps(dict(status='completed',steps=[
            dict(type='model_output',content=[dict(type='text',text=json.dumps(data))])]))
        result=providers.call(issue,providers.PRIMARY,'fixture')
        self.assertEqual(result['overview'],data['overview'])
        for text in ['12月18日上涨5%','本周A股虽指数微涨','18月12日沪指微涨']:
            with self.assertRaises(ValueError):providers.check_claims(text,issue['texts']['https://example.org'][1])
        with self.assertRaises(ValueError):providers.call(issue,'paid-model','fixture')
        self.assertEqual(opener.call_count,1)

    def test_editorial_quality(self):
        import providers
        from copy import deepcopy
        issue=dict(path='ai-daily-2026-12-18.html',title='测试日报',
            rows=[['应用','来源','标题','2026-12-18 12:00','',str(i)] for i in range(9)],
            texts={str(i):['标题',SOURCE if i else ''] for i in range(9)})
        for period,count in [('monthly',8),('weekly',6),('daily',4)]:
            issue['path']='ai-'+period+'-2026-12-18.html'
            self.assertEqual(len(providers.sources(issue)),count)
        draft=dict(overview='短导读',items=[dict(id=i,explanation=NOTE,watch=WATCH) for i in range(1,5)])
        draft['items'][0]['explanation']='太短'
        draft['items'][1]['explanation']=SOURCE*4
        result=providers.compose(issue,draft)
        self.assertEqual(result,dict(overview='',notes={'3':[NOTE,WATCH]}))
        bad=deepcopy(draft)
        bad['items'].reverse()
        with self.assertRaises(ValueError):providers.compose(issue,bad)
        for item in draft['items']:item['watch']=WATCH+'增长了956%。'
        with self.assertRaises(ValueError):providers.compose(issue,draft)
        original=intelligence.signature(issue)
        issue['context']={'1':'原始材料附加解释'}
        self.assertNotEqual(original,intelligence.signature(issue))

    def test_timeline_index(self):
        import timeline,brief_store
        records=brief_store.read_records()
        rows=json.loads(timeline.timeline(records).split('=',1)[1].strip().rstrip(';'))
        self.assertTrue(rows)
        self.assertEqual(len(rows),len({r[7] for r in rows}))
        self.assertEqual([r[0] for r in rows],sorted([r[0] for r in rows],reverse=True))
        for row in rows:
            path,n=row[6].split('#story-')
            self.assertTrue(path.startswith('ai-daily-'))
            self.assertEqual(records[path]['stories'][int(n)][5],row[7])
        self.assertIn('3D 与世界模型',timeline.matches(timeline.TOPICS,'3D generation'))

    def test_source_controls(self):
        from refresh import configure,restore_settings
        row=['应用','OpenAI','标题','2026-12-18 09:10','摘要','https://example.org/1']
        state=dict(news=[[],[],[row],[],[]],status={'OpenAI':{}},editions={'2':{
            '2026-12-18':dict(rows=[row],closed=False),'2026-12-17':dict(rows=[row],closed=True)}})
        config={'settings':{'OpenAI':'off','arXiv ML':'high'},'revision':3}
        active=configure(state,config)
        self.assertNotIn('OpenAI',active)
        self.assertFalse(state['news'][2])
        self.assertNotIn('2026-12-18',state['editions']['2'])
        self.assertIn('2026-12-17',state['editions']['2'])
        self.assertEqual(state['source_boosts']['arXiv ML'],3)
        with patch('refresh.download',side_effect=OSError()),patch('builtins.print'):
            self.assertEqual(restore_settings(state,''),active)
        with self.assertRaises(ValueError):configure(state,{'settings':{'OpenAI':'unknown'},'revision':4})

    def test_cinema_priority_respects_day(self):
        from refresh import cinema_stream
        rows=[['影视','TVLine','a','2026-12-18 20:00'],['动画','Anime Corner','b','2026-12-18 11:00'],
              ['影视','TVLine','c','2026-12-19 06:00']]
        ranked=cinema_stream(rows,{'Anime Corner':3,'TVLine':-3})
        self.assertEqual([r[2] for r in ranked],['c','b','a'])
        self.assertEqual([r[2] for r in rows],['a','b','c'])

    def test_daily_market_data(self):
        import markets
        body=b'observation_date,DGS10\n2026-12-14,4.6\n2026-12-15,.\n2026-12-16,4.65\n2026-12-20,4.8'
        points=markets.parse('DGS10',body,self.now)
        self.assertEqual(len(points),2)
        self.assertEqual(markets.delta('DGS10',4.6,4.65),'+5 bp')
        state=dict(markets=dict(DGS10=dict(ok=True,points=points)),checked='2026-12-22 15:00')
        self.assertIn('延迟',markets.board(state))
        self.assertIn('暂不可用',markets.board({}))
        with patch('builtins.print'):markets.refresh(state,self.now,lambda *a:(b'',None),force=True)
        self.assertFalse(state['markets']['DGS10']['ok'])
        self.assertEqual(state['markets']['DGS10']['points'],points)

    def test_leaderboard_history(self):
        entry=dict(ok=True,at='2026-12-18 12:00',rows=[['org/repo','AI assistant','Python',7],['org/pkg','other','C',90]])
        state=dict(boards={'day':entry},checked=entry['at'],status={},rank_history={'2026-12-17':{'day':['org/old','org/repo']}})
        radar.track(state,self.now)
        self.assertEqual(state['rank_history']['2026-12-18']['day'],['org/repo'])
        self.assertIn('↑1',radar.leaderboard(state,[]))
        entry['at']='2026-12-17 21:00'
        self.assertNotIn('↑1',radar.leaderboard(state,[]))

    def test_rss(self):
        sample=b'<rss><item><title>&lt;b&gt;hello&lt;/b&gt;</title><link>http://test.org/x?utm_medium=a&amp;k=v#ref</link><pubDate>Thu, 17 Dec 2026 20:00:00 GMT</pubDate></item></rss>'
        self.assertEqual(list(parse_news('OpenAI',sample))[0][2:],['hello','2026-12-18 04:00','','https://test.org/x?k=v'])
        with self.assertRaises(ValueError): list(parse_news('OpenAI',b'<!DOCTYPE doc><foo/>'))
        with self.assertRaises(ValueError):canonical('javascript:alert(1)')

    def test_retention(self):
        rows=[['模型','Test',str(i),'2026-12-18 12:00','',f'https://example.com/{i}'] for i in range(50)]
        rows.append(['模型','Test2','expired','2025-01-01','','https://example.com/old'])
        rows.append(['模型','Test3','future','2027-01-01','','https://example.com/new'])
        keep=merge([],rows,self.now)
        self.assertEqual(len(keep),15)
        self.assertEqual(merge(keep,rows,self.now),keep)
        self.assertEqual(len(daily([[],[],keep,[],[]])['2026-12-18'][2]),1)

    def test_paper_selection(self):
        def paper(pid,votes,stamp='2026-12-17T04:00:00Z'):
            return dict(paper=dict(id=pid,title='Paper '+pid,upvotes=votes,publishedAt=stamp))
        entries=[paper('2612.12222',12),paper('2612.12223',15),paper('2612.12224',0),
                 paper('invalid',200),paper('2612.12225',100,'2025-01-01'),paper('2612.12226',90,'2027-01-01')]
        rows=trending(json.dumps(entries),self.now)
        self.assertEqual([r['votes'] for r in rows],[15,12])
        state=dict(checked='2026-12-18 17:00',status={'HF Papers':{'trending':rows}})
        picks=popular(state,[dict(title='Other version',arxiv='2612.12223')])
        self.assertEqual([p[0]['votes'] for p in picks],[12])
        state['checked']='2026-12-26 12:00'
        self.assertEqual(popular(state,[]),[])
        self.assertEqual(popular(dict(checked='2026-12-18 14:00',status={}),[]),[])

    def test_extra_formats(self):
        atom=b'<feed><entry><title>v1</title><link rel="alternate" href="https://example.org/item"/><link rel="replies" href="https://example.org/comments"/><updated>2026-12-18T04:00:00Z</updated><content>Example</content></entry></feed>'
        self.assertEqual(next(parse_news('vLLM',atom))[2:],['vLLM · v1','2026-12-18 12:00','Example','https://example.org/item'])
        paper=dict(id='2612.10001',title='Test',publishedAt='2026-12-18T06:00:00Z')
        self.assertEqual(next(parse_news('HF Papers',json.dumps([dict(paper=paper)])))[5],'https://huggingface.co/papers/2612.10001')
        paper['id']='../fake'
        self.assertFalse(list(parse_news('HF Papers',json.dumps([dict(paper=paper)]))))
        hn=dict(hits=[dict(title='AI',created_at='2026-12-18T01:00:00Z',objectID=42)])
        self.assertEqual(next(parse_news('Hacker News',json.dumps(hn)))[5],'https://news.ycombinator.com/item?id=42')

    def test_boundaries(self):
        self.assertEqual(bounds(date(2028,2,1),'monthly')[1],date(2028,2,29))
        self.assertEqual(bounds(date(2027,1,1),'weekly'),(date(2026,12,28),date(2027,1,3)))
        self.assertEqual(edition_day('2026-12-31 21:00'),date(2027,1,1))

    @patch('reports.rss')
    def test_sunday_month_end(self,_):
        row=['模型','test','one','2026-05-31 19:00','','https://example.org/1']
        state=dict(checked='2026-05-31 20:59',news=[[],[],[row],[]])
        snapshot(state)
        before=[]
        publish(2,issues(state,2),before,[])
        self.assertEqual(before,[])
        state['checked']='2026-05-31 21:08'
        snapshot(state)
        after=[]
        publish(2,issues(state,2),after,[])
        self.assertEqual(len({r[5] for r in after}),3)
        state['news'][2]=[]
        state['checked']='2026-06-01 08:00'
        snapshot(state)
        again=[]
        publish(2,issues(state,2),again,[])
        self.assertEqual(after,again)
        state['checked']='2026-11-01 08:00'
        snapshot(state)
        self.assertFalse(state['editions']['2'])

    def test_issue_feeds(self):
        paths=json.loads((BASE/'issue-files.json').read_text())
        for filename in ['reports.xml']+[f'{slug}-{k}.xml' for slug in ['ai','finance'] for k in ['daily','weekly','monthly']]:
            items=ET.parse(BASE/filename).findall('./channel/item')
            guids=[r.findtext('guid') for r in items]
            self.assertEqual(len(guids),len(set(guids)))
            for guid in guids:
                path=guid.split('/')[-1]
                self.assertIn(path,paths)
                self.assertLessEqual(path[-15:-5]+' 21:00',self.state['checked'])

    def test_bili(self):
        week=[dict(date_ts=int(iso(d).timestamp()),episodes=[]) for d in week_dates(self.mon.isoformat())]
        week[0]['episodes']=[dict(season_id=2,episode_id=1,published=1,pub_time='23:00',title='demo',delay=1)]
        payload=json.dumps(dict(code=0,result=week))
        self.assertEqual(len(bilibili(payload,self.mon)[0][0][3]),1)
        with self.assertRaises(ValueError): bilibili(payload,date(2026,12,21))

    def test_week_boundary(self):
        self.assertEqual(week_dates('2026-12-28')[-1],'2027-01-03')
        data=dict(items=[dict(type='tv',lang='ja',title='test',broadcast='R/2026-12-13T16:45:00Z/P7D',sites=[dict(site='bangumi',id='1')])])
        self.assertEqual(japan(json.dumps(data),self.mon)[0][0][:2],['00:45','test'])

    @patch('builtins.print')
    @patch('refresh.download')
    def test_recent_cache_and_failed_retries(self,download,_):
        download.side_effect=OSError()
        self.state['status']={'OpenAI':dict(time='2026-12-18 16:59',ok=True)}
        s=refresh(self.state,self.now)
        self.assertTrue(s['status']['OpenAI']['ok'])
        self.assertFalse(s['status']['arXiv AI']['ok'])
        self.assertEqual(s['checked'],'2026-12-18 17:00')
        with self.assertRaises(RuntimeError):
            refresh(s,iso('2026-12-18 18:00'))

    @patch('builtins.print')
    @patch('refresh.download')
    def test_outage(self,download,_):
        download.side_effect=OSError()
        with self.assertRaises(RuntimeError):refresh(self.state,self.now,force=True)

    @patch('builtins.print')
    @patch('refresh.download')
    def test_partial(self,download,_):
        def result(url,*ignored):
            if 'openai.com' in url:return b'<rss><item><title>new</title><link>https://example.com</link><pubDate>Fri, 18 Dec 2026 00:00:00 GMT</pubDate></item></rss>',None
            raise OSError()
        download.side_effect=result
        self.state['week']='2026-12-14'
        self.state['news'][3]=[['美国','美联储','old','2026-12-17','','https://test.org/']]
        s=refresh(self.state,self.now,force=True)
        self.assertFalse(s['status']['美联储']['ok'])
        self.assertEqual(s['news'][3][0][2],'old')
        s=refresh(s,iso('2026-12-21 03:00'),force=True)
        self.assertEqual(s['week'],'2026-12-21')
        self.assertFalse(any(s['schedule'][0]))
        self.assertNotIn('etag',s['status']['bangumi-data'])

class Reading(unittest.TestCase):
    url='https://www.ithome.com/1/044/691.htm'
    para='本月调查中的观察对象为符合条件的当地居民家庭，主要询问日常消费情况。'
    def test_extraction(self):
        from reading import extract,clean_text,public_path
        html=f'<nav><p>推广</p></nav><div class="post_content"><p>{self.para}</p><p>据统计，今年的受访家庭中有 6.1% 报告至少有一笔支出。</p><aside><p>推荐你关注</p></aside></div>'
        text=extract(self.url,html,'标题')
        self.assertIn('6.1%',text)
        self.assertIn(self.para,text)
        self.assertNotIn('推荐',text)
        self.assertEqual(clean_text(self.para+' #欢迎关注爱范儿官方微信公众号'),self.para)
        self.assertEqual(clean_text('Signed-off-by: test@example.org'),'')
        self.assertEqual(clean_text('https://example.org'),'')
        self.assertFalse(public_path('https://www.ithome.com.evil.test/1/044/691.htm'))
        self.assertFalse(public_path('https://www.ithome.com/1/044/691.htm?redirect=x'))
        self.assertFalse(extract(self.url,'<meta name="robots" content="nosnippet">'+html,'标题'))
    def test_extract_cache(self):
        from reading import collect
        def fetch(url,proxy):
            if url.endswith('robots.txt'):return 'User-agent: *\nAllow: /'
            return '<div class="post_content"><p>'+self.para+'</p></div>'
        row=['模型','test','news','2026-05-31 19:00','',self.url]
        state=dict(checked='2026-05-31 21:05',news=[[],[],[row],[]])
        snapshot(state)
        with patch('builtins.print'):
            collect(state,request=lambda *_:'User-agent: *\nDisallow: /')
            self.assertFalse(state['extracts'])
            collect(state,request=fetch)
            self.assertEqual(state['extracts'][self.url],self.para)
            self.assertEqual(state['editor_context'][self.url],self.para)
            collect(state,request=lambda *_:self.fail('unexpected re-fetch'))
    def test_market_chart(self):
        from editorial import market_chart
        sample='截至收盘，沪指涨0.10%，深证成指跌0.84%，创业板指跌1.19%。'
        self.assertEqual(market_chart(sample)[2][-1],('创业板指',-1.19))
        self.assertIsNone(market_chart(sample.replace('收盘','午间')))
        self.assertIsNone(market_chart('收盘时沪指上涨0.10%。'))
    def test_edition_layout(self):
        for name in json.loads((BASE/'issue-files.json').read_text()):
            page=(BASE/name).read_text()
            for text in ('class="focus-story"','class="read-progress"','本期目录','分钟','查看原文'):
                self.assertIn(text,page,name)
            for text in ('欢迎关注爱范儿','样本分布 ·','Signed-off-by:'):
                self.assertNotIn(text,page,name)

class SourcePictures(unittest.TestCase):
    article='https://www.ifanr.com/1702691'
    host='https://s3.ifanr.com/wp-content/uploads/2026/12/'

    def test_home_covers_use_channel_art(self):
        import re
        for name,prefix in [('index.html',''),('en/index.html','../')]:
            page=(BASE/name).read_text()
            cards=re.findall(r'<a class="feature (ai|finance)" data-period-art="(\w+)" href="([^"]+)">(.*?)</a>',page,re.S)
            self.assertTrue(cards,name)
            for channel,period,href,card in cards:
                with self.subTest(page=name,href=href):
                    self.assertIn(period,('daily','weekly','monthly'))
                    self.assertIn(f'{channel}-{period}-',href)
                    self.assertIn(f'src="{prefix}media/{channel}-900.jpg"',card)
                    self.assertIn(f'{prefix}media/{channel}-1560.jpg 1560w',card)
                    self.assertNotIn('article-images/',card)
                    self.assertEqual(card.count('<img '),1)

    def test_select_body_image(self):
        from article_photos import candidates
        base=self.host
        html=f"""<img src="{base}outside.jpg"><div class="c-article-content">
          <aside><img src="{base}aside.jpg"></aside>
          <div class="related-items"><img src="{base}related.png"></div>
          <img src="{base}download.jpg" alt="扫描二维码">
          <img src="https://other.example/tracker.jpg">
          <img src="{base}cover.jpg">
          <p>模型测试对比</p><img src="blank.png" data-original="{base}figure.png">
          <img src="{base}figure.png">
          <img srcset="{base}ifanr-1797641207191-3.jpg!720 720w">
          </div>"""
        picks=candidates(self.article,html)
        self.assertEqual([o["url"][len(base):] for o in picks],
                         ['ifanr-1797641207191-3.jpg!720','figure.png','cover.jpg'])
        self.assertIn('任务成本',picks[0]['alt'])
        self.assertEqual(candidates(self.article,'<meta name="robots" content="noimageindex">'+html),[])
        self.assertEqual(candidates('https://www.ithome.com/1/2/3.htm',html),[])

    def test_same_page_fetch(self):
        from reading import collect
        row=['模型','爱范儿','发布会','2026-12-19 11:00','',self.article]
        state=dict(checked='2026-12-19 12:00',editions={'2':{'2026-12-19':dict(rows=[row])},'3':{}})
        html=f'<div class="c-article-content"><p>这段文字用于验证从同一篇公开文章中读取正文和文章配图，且只需要一次请求。</p><img data-src="{self.host}model.png"></div>'
        calls=[]
        def fetch(url,proxy):
            if url.endswith('/robots.txt'):return 'User-agent: *\nAllow: /'
            calls.append(url)
            return html
        with patch('builtins.print'):
            collect(state,request=fetch)
            collect(state,request=fetch)
        self.assertEqual(calls,[self.article])
        self.assertIn('文章配图',state['extracts'][self.article])
        self.assertEqual(state['picture_options'][self.article][0]['url'],self.host+'model.png')

    def test_asset_and_origin(self):
        from article_photos import asset,allowed,candidates,LIMIT
        self.assertIsNone(asset(b'<html>no image</html>'*200))
        self.assertIsNone(asset(b'x'*(LIMIT+1)))
        self.assertFalse(allowed(self.article,self.host+'photo.png?tracking=1'))
        self.assertFalse(allowed(self.article,self.host+'../logo.png'))
        article='https://news.mit.edu/2026/example'
        src='/sites/default/files/styles/news_article__image_gallery/public/images/202612/MIT-test.jpg'
        html=f'<div class="news-article--images-gallery"><img data-src="{src}"></div>'
        item=candidates(article,html)[0]
        self.assertEqual(item['url'],'https://news.mit.edu'+src)
    def test_auto_photo_publish_and_cache(self):
        import article_photos as photos
        import tempfile
        from pathlib import Path
        from types import SimpleNamespace
        image=(BASE/'media/ai-900.jpg').read_bytes()
        self.assertTrue(photos.asset(image))
        options=[dict(url=self.host+name,alt='图片示例',credit='') for name in ('broken.jpg','example.jpg')]
        state=dict(checked='2026-12-20 13:00',picture_options={self.article:options})
        with tempfile.TemporaryDirectory() as tmp, patch.object(photos,'ROOT',Path(tmp).resolve()), \
             patch.object(photos,'FOLDER',Path(tmp).resolve()/'article-images'),patch('time.sleep'), \
             patch('article_photos.policy') as policy,patch('subprocess.run') as run:
            policy.return_value.can_fetch.return_value=True
            run.side_effect=[OSError('offline'),SimpleNamespace(stdout=image+b'\n200')]
            photos.download(state)
            self.assertEqual(run.call_count,2)
            photos.save_index(state)
            self.assertEqual(photos.published_images()[self.article]['url'],options[1]['url'])
            state.update(photos.load_index())
            photos.download(state)
            self.assertEqual(run.call_count,2)
            file=photos.ROOT/state['pictures'][self.article]['path']
            file.write_bytes(b'broken')
            self.assertFalse(photos.published_images())
            run.side_effect=OSError('offline')
            photos.download(state)
            photos.download(state)
            self.assertEqual(run.call_count,3)
            self.assertFalse(state['pictures'])

    def test_reading_thumbnails(self):
        from article_photos import allowed,candidates
        from front import featured_story
        url='https://www.tvline.com/1234567/actor-profile/'
        photo='https://www.tvline.com/img/gallery/actor-profile/l-intro-1234567.jpg'
        html=f'<meta property="og:image" content="{photo}">'
        self.assertEqual(candidates(url,html)[0]['url'],photo)
        self.assertFalse(candidates(url,'<meta name="robots" content="noimageindex">'+html))
        self.assertFalse(candidates(url,html.replace('www.tvline.com','other.example')))
        paper='https://huggingface.co/papers/2612.23279'
        thumb='https://cdn-thumbnails.huggingface.co/social-thumbnails/papers/2612.23279.png'
        self.assertTrue(allowed(paper,thumb))
        self.assertFalse(allowed(paper,thumb.replace('23279','23280')))
        e=dict(rows=[['']*5+[key] for key in ('a','b','c')],
               texts={'a':('新闻','正文'),'b':('早报｜多条消息','汇总'),'c':('演员访谈','访谈正文')},
               pictures={'b':{'path':'other.jpg'},'c':{'path':'interview.jpg'}})
        self.assertEqual(featured_story(e),(2,{'path':'interview.jpg'}))
        del e['pictures']['c']
        self.assertEqual(featured_story(e),(0,None))

    def test_photo_denied_or_expired(self):
        import article_photos as photos
        state=dict(checked='2026-12-20 13:00',picture_options={self.article:[dict(url=self.host+'model.png')]},
                   pictures={'https://www.ifanr.com/999':dict(url=self.host+'old.png')})
        with patch('article_photos.policy') as policy,patch('subprocess.run') as run:
            policy.return_value.can_fetch.return_value=False
            photos.download(state)
            run.assert_not_called()
            self.assertFalse(state['pictures'])

class EditorialChecks(unittest.TestCase):
    def test_digest_headlines_keep_symbols_and_sources(self):
        from coverage_news import same_event
        phrase='本年度财报显示主营业务收入首次超过一千万元'
        self.assertFalse(same_event('甲公司'+phrase,'乙公司'+phrase))
        self.assertFalse(same_event(phrase+'−12%',phrase+'12%'))
        rows=[['金融',src,'营业收入同比'+change,'2026-12-18 12:00','',f'https://example.org/{n}']
              for n,(src,change) in enumerate([('甲','1.2%'),('甲','12%'),('乙','1.2%')])]
        self.assertEqual(len(merge([],rows,iso('2026-12-18 17:00'),digest=True)),3)
        self.assertEqual(len(merge([],rows,iso('2026-12-18 17:00'))),1)

    def test_cluster_and_archive(self):
        import brief_store,reports
        from coverage_news import same_event
        a='OpenAI 正式发布 GPT-6.1 模型，支持实时多模态语音交互'
        b='OpenAI 推出 GPT-6.1 模型，支持实时多模态语音交互'
        self.assertTrue(same_event(a,b.replace('推出','宣布推出')))
        for title in [a.replace('6.1','6.2'),a.replace('正式','拟'),a.replace('正式','否认')]:
            self.assertFalse(same_event(a,title))
        for x,y in [('上涨','下跌'),('午盘','收盘'),('同比','环比'),('1.2%','12%')]:
            self.assertFalse(same_event('企业财报披露营业收入同比变化'+x,'企业财报披露营业收入同比变化'+y))
        rows=[['模型',name,title,'2026-05-31 18:00',SOURCE,'https://example.org/'+str(i)] for i,(name,title) in enumerate([('甲',a),('乙',a),('丙',a.replace('6.1','6.2'))])]
        state=dict(checked='2026-05-31 21:01',news=[[],[],rows,[]])
        snapshot(state)
        book=issues(state,2)
        e=book['daily'][0]
        self.assertEqual(len(e['rows']),2)
        self.assertIn('同题报道',reports.render(2,book,'daily',0,state['checked']))
        frozen=brief_store.freeze(e)
        self.assertEqual(brief_store.freeze(brief_store.thaw(frozen,{})),frozen)
        frozen['related'][rows[0][5]][0][2]='javascript:invalid'
        with self.assertRaises(ValueError):brief_store.thaw(frozen,{})
    def test_pulse(self):
        from coverage_news import pulse
        def item(n):
            url='https://example.org/'+str(n)
            return dict(span=f'2026-12-{n}',path=f'ai-daily-2026-12-{n}.html',closed=True,
                rows=[['模型','报刊','',None,None,url]],texts={url:[f'OpenAI <{n}>','']})
        items=list(map(item,[12,14,15,18,20,21]))
        html=pulse({'daily':items},items[-2],['OpenAI'],[])
        self.assertIn('4 天 · 4 篇报道',html)
        self.assertEqual(html.count('<a href='),4)
        self.assertIn('&lt;18&gt;',html)
        for t in ['12-12','12-21']:self.assertNotIn(t,html)
    def test_market_pulse_groups_index_and_market_close(self):
        from coverage_news import pulse
        def edition(day,title):
            url='https://example.org/'+day
            return dict(span=day,path='finance-daily-'+day+'.html',closed=True,
                rows=[['金融','市场','',None,None,url]],texts={url:[title,'']})
        data=[edition('2026-12-18','沪指微涨'),edition('2026-12-19','A股公司年报'),
              edition('2026-12-24','A股收评：三大指数收涨')]
        html=pulse({'daily':data},data[-1],['沪指'],[])
        self.assertIn('A 股行情 · 2 天 · 2 篇报道',html)
        self.assertNotIn('公司年报',html)

    def test_model_report_identifies_publisher(self):
        import model_report,tempfile
        with tempfile.TemporaryDirectory() as folder:
            env=dict(WRITER_EVENTS=folder+'/events',MODEL_REPORT_KEY='a'*64,GITHUB_RUN_ID='123',GITHUB_RUN_ATTEMPT='1')
            with patch.dict(os.environ,env),patch('model_report.request.build_opener') as opener:
                model_report.record(dict(type='start',keys=[False,False]))
                opener.return_value.open.return_value.__enter__.return_value.status=204
                model_report.deliver()
                req=opener.return_value.open.call_args.args[0]
                self.assertIn('StriveZs-Publisher',req.get_header('User-agent'))
                self.assertEqual(len(req.get_header('X-report-signature')),64)
                self.assertNotIn(env['MODEL_REPORT_KEY'].encode(),req.data)

    def test_model_report_is_redacted(self):
        from urllib.error import HTTPError
        from providers import PRIMARY
        row=['模型','来源','新模型','2026-05-31 18:00',SOURCE,'https://example.org/a']
        state=dict(checked='2026-05-31 21:01',news=[[],[],[row],[]])
        snapshot(state)
        with patch.dict(os.environ,{'GEMINI_API_KEY':'PRIVATE_VALUE','OPENROUTER_API_KEY':''}),patch('intelligence.record') as log,patch('providers.call',side_effect=HTTPError('',503,'PRIVATE_RESPONSE',{},None)):
            intelligence.enrich(state,set())
        items=[x.args[0] for x in log.call_args_list]
        self.assertEqual(items[1]['result'],'http503')
        self.assertEqual(items[1]['model'],PRIMARY)
        self.assertEqual(items[-1]['counts'],[1,0])
        self.assertNotIn('PRIVATE',json.dumps(items))
        self.assertNotIn('example.org',json.dumps(items))

class SearchAndTopics(unittest.TestCase):
    def test_bilingual_is_optional_validated_and_preserved(self):
        import providers,brief_store,english
        url='https://example.org/a'
        row=['模型','来源','多模态模型测试','2026-05-31 18:00',SOURCE,url]
        state=dict(checked='2026-05-31 21:01',news=[[],[],[row],[]])
        snapshot(state)
        issue=issues(state,2)['daily'][0]
        answer=example()
        item=answer['items'][0]
        item.update(en_title='Multimodal models under review',en_summary='The team documented the test conditions and the compute budget. The comparison still depends on how the authors selected the baseline.')
        result=providers.compose(issue,answer)
        self.assertIn(url,result['translations'])
        state['writing']={issue['path']:dict(result,digest=intelligence.signature(issue))}
        current=issues(state,2)['daily'][0]
        frozen=brief_store.freeze(current)
        restored=brief_store.thaw(frozen,{})
        self.assertEqual(frozen,brief_store.freeze(restored))
        en=english.select_editions({2:{'daily':[restored]}},{})[2]['daily'][0]
        self.assertEqual(en['rows'][0][1],item['en_title'])
        for invalid in [' unsafe <script>',' invented 157%',' https://example.org',' unsupported $125']:
            item['en_summary']=result['translations'][url][1]+invalid
            self.assertNotIn('translations',providers.compose(issue,answer))
        frozen['translations']['https://unlisted.org/']=['bad','body']
        with self.assertRaises(ValueError):brief_store.thaw(frozen,{})

    def test_topic_deduplication_and_language_specific_anchors(self):
        from topics import stories
        def issue(day,closed):
            return dict(span=day,path='ai-daily-'+day+'.html',closed=closed,rows=[
                ('src','A general headline',day,'','https://example.org/plain'),
                ('src','An LLM benchmark',day,'','https://example.org/llm')])
        book={'daily':[issue('2026-02-02',True),issue('2026-02-03',True),issue('2026-02-04',False)]}
        result=list(stories('LLM',book,True))
        self.assertEqual(len(result),1)
        self.assertEqual(result[0][1],'ai-daily-2026-02-03.html#story-1')

    def test_verification_fields_only_accept_public_tokens(self):
        import seo
        with patch.dict(os.environ,{'GOOGLE_SITE_VERIFICATION':'x'*42,'BING_SITE_VERIFICATION':'a'*32}):
            self.assertIn('google-site-verification',seo.verification())
            self.assertIn('msvalidate.01',seo.verification())
            os.environ['BING_SITE_VERIFICATION']='"><script>'
            with self.assertRaises(ValueError):seo.verification()
        self.assertIn('source media="(max-width: 700px)" srcset="media/home-900.jpg"',seo.banner('home'))

    def test_public_topics_and_issue_titles(self):
        from topics import paths
        for path in paths():
            for prefix in ('','en/'):
                html=(BASE/(prefix+path)).read_text()
                self.assertIn('CollectionPage',html)
                self.assertIn('topic-tabs',html)
                self.assertIn('hreflang="zh-CN"',html)
        import re
        for path in json.loads((BASE/'issue-files.json').read_text()):
            title=re.search(r'<title>(.*?)</title>',(BASE/path).read_text())[1]
            self.assertIn(path[-15:-5],title)


class ReadingUpgradeTest(unittest.TestCase):
    def test_stable_story_url(self):
        from insight import story_id
        a,b=['https://example.com/'+x for x in ['a','b']]
        self.assertNotEqual(story_id(a),story_id(b))
        self.assertEqual(story_id(a),list(map(story_id,[b,a]))[1])
        self.assertRegex(story_id(a),r'^item-[0-9a-f]{16}$')

    def test_context_is_bounded_escaped_and_factual(self):
        from insight import analysis
        from providers import MARK,FOLLOW
        def issue(day,title,body='材料',closed=True):
            return dict(path='ai-daily-'+day+'.html',span=day,closed=closed,
                rows=[['模型','消息','',day,'',day]],texts={day:[title,body]})
        today=issue('2026-12-21','OpenAI 智能体 <测试>')
        book={'daily':[today,issue('2026-12-20','OpenAI 前情'),issue('2026-12-22','OpenAI 未来'),
                      issue('2026-12-16','OpenAI 未发布',closed=False)]}
        html,lines=analysis(book,today,'daily',{},MARK,FOLLOW)
        self.assertIn('前情',html)
        self.assertIn('&lt;测试&gt;',html)
        self.assertNotIn('未来',html)
        self.assertNotIn('未发布',html)
        self.assertIn('后续观察',''.join(lines))
        self.assertEqual(analysis(book,issue('2026-12-21','GPT 模型',''),'daily',{},MARK,FOLLOW),('',[]))
        for period in ('weekly','monthly'):
            report={**today,'span':'2026-12-15 — 2026-12-21','path':'ai-'+period+'-2026-12-21.html'}
            html,_=analysis(book,report,period,{},MARK,FOLLOW)
            self.assertIn('2 期日报',html)
            self.assertNotIn('未来',html)


class ResearchDeskTests(unittest.TestCase):
    def test_research_retention_sort_counts_and_source_fallback(self):
        import pulse
        state={'checked':'2026-12-20 18:00','boards':{},'status':{'HF Papers':{
          'time':'2026-12-20 13:00','ok':True,'trending':[
          dict(id='2612.12345',title='Vision <example>',votes=9,date='2026-12-18',summary='New paper')]}},
          'news':{2:[['论文','arXiv AI','Other paper','2026-12-17','','https://arxiv.org/abs/2612.22222'],
          ['论文','arXiv AI','Too old','2026-11-15','','https://arxiv.org/abs/2611.22222']]},
          'research_days':{'2026-12-13':{},'2026-12-19':{'2612.12345':['Vision <example>',4,'2026-12-18']}}}
        pulse.refresh(state,iso(state['checked']))
        pulse.refresh(state,iso(state['checked']))
        self.assertEqual(len(state['research_days']),2)
        result=pulse.desk(state,[])
        for value in ['2 天上榜','+5','Other paper','Vision &lt;example&gt;','data-fields="vision"']:
            self.assertIn(value,result)
        self.assertNotIn('Too old',result)
        self.assertNotIn('Vision &lt;example&gt;',pulse.desk(state,[dict(title='Private',arxiv='2612.12345')]))
        state['status']['HF Papers']['ok']=False
        pulse.refresh(state,iso('2026-12-21 18:00'))
        self.assertFalse(state['research_days']['2026-12-21'])

    def test_tracking_parameters_do_not_create_stories(self):
        from coverage_news import cluster
        rows=[['AI','A',str(n),'2026-12-21','','https://example.org/post?id='+suffix]
              for n,suffix in enumerate(['2&utm_source=test','2&fbclid=def','3'])]
        self.assertEqual(len(cluster(rows,lambda row:1)[0]),2)

    def test_editorial_photo_gate(self):
        from article_photos import suitable
        item={'url':'https://example.org/image.png','alt':'AI 资料图','match':8}
        self.assertFalse(suitable(item,'智能体执行任务'))
        self.assertFalse(suitable(dict(item,alt='体育赛事',match=0),'居民消费支出'))
        self.assertTrue(suitable(dict(item,alt='居民消费结构',match=0),'居民消费支出'))

    def test_cross_edition_translations_preserve_source_and_date(self):
        from english import select_editions
        url='https://example.org/one'
        row=['分类','来源','示例标题','2026-12-19 13:00','中文内容',url]
        data=dict(closed=True,rows=[row],texts={url:row[2:5:2]})
        daily=dict(data,path='ai-daily-2026-12-19.html',translations={url:['Title','Body']})
        week=dict(data,path='ai-weekly-2026-12-20.html')
        def items():return select_editions({2:dict(daily=[daily],weekly=[week])},{})[2]
        self.assertEqual(items()['weekly'][0]['rows'][0][1],'Title')
        week['texts']={url:['修改后的标题','正文']}
        self.assertNotIn('weekly',items())
        week['texts']=daily['texts']
        daily['path']='ai-daily-2026-12-21.html'
        self.assertNotIn('weekly',items())


class SubscriptionTests(unittest.TestCase):
    def test_preferences_and_public_feeds(self):
        import subscriptions,xml.etree.ElementTree as ET
        keys=set(subscriptions.FEEDS)
        self.assertEqual(len(keys),9)
        catalog=json.loads((BASE/'brief-data/following.json').read_text())
        self.assertEqual(sorted(row[0] for row in catalog),json.loads((BASE/'brief-data/index.json').read_text()))
        for path,_,title,feeds in catalog:
            self.assertIn(path[:-16],feeds)
            self.assertLessEqual(set(feeds),keys)
            if title:self.assertTrue((BASE/'en'/path).exists())
        for key in keys:
            links=[n.text for n in ET.parse(BASE/(key+'.xml')).findall('./channel/item/link')]
            expected=['https://strivezs.com/'+row[0] for row in catalog if key in row[3]]
            self.assertEqual(links,expected[:60 if key.startswith('topic') else 90])
        for language in ('','en'):
            page=(BASE/language/'subscribe.html').read_text()
            self.assertNotIn('type="email"',page)
            self.assertIn('sub-export',page)
            self.assertIn(subscriptions.ACCOUNT['qr'],page)
            for key in keys:self.assertIn('data-feed="'+key+'"',page)

    def test_wechat_assets(self):
        import subscriptions
        data=json.loads((BASE/'brief-data/wechat.json').read_text())
        self.assertEqual(data['account'],subscriptions.ACCOUNT)
        for path,_,credit in data['photos'].values():
            if path in data['photoRefs']:
                self.assertEqual(credit,'图片来源')
                self.assertTrue(data['photoRefs'][path].startswith('https://'))
        for asset in subscriptions.assets():self.assertTrue((BASE/asset).is_file())
        for path,_,_ in data['photos'].values():
            self.assertRegex(path,r'^article-images/[a-f0-9]{64}\.(png|jpg|webp|avif)$')
            self.assertTrue((BASE/path).is_file())

class DailyDiscoveryTests(unittest.TestCase):
    page='<h1>AI资讯日报｜2026年12月28日</h1><h3>研究</h3><ol><li>独家文案<a href="https://arxiv.org/abs/2612.12345">论文</a></li><li>重复<a href="https://arxiv.org/abs/2612.12345">论文</a></li></ol><h3>社媒</h3><ol><li><a href="https://x.com/example/status/1">未证实</a></li></ol><h2>其他</h2><ol><li>广告</li></ol>'
    def test_day_and_safety(self):
        import hexi
        rows=hexi.parse(self.page,'2026-12-28')
        self.assertEqual(len(rows),3)
        self.assertNotIn('独家文案',str(rows))
        with self.assertRaises(ValueError):hexi.parse(self.page,'2026-12-27')
        for u in ['https://arxiv.org@localhost/abs/2612.12345','https://github.com/../abc',
                  'https://github.com/test/path?next=x','https://x.com/a/status/1','http://arxiv.org/abs/2612.12345']:
            self.assertFalse(hexi.origin(u))

    @patch('hexi.time.sleep')
    def test_collect_only_linked_material_and_cooldown(self,_):
        import hexi
        calls=[]
        def get(url,proxy,allow_missing=False):
            calls.append(url)
            if allow_missing:return 'User-agent: *\nAllow: /'
            if url==hexi.INDEX:return '<a href="/docs/2026-12/2026-12-28/">'
            if url==hexi.page('2026-12-28'):return self.page
            if url=='https://arxiv.org/abs/2612.12345':
                return '<meta property="og:title" content="来自论文作者的题目"><meta property="og:description" content="'+SOURCE+'">'
            raise AssertionError(url)
        state={'news':[[],[],[]]}
        t=iso('2026-12-28 13:10')
        hexi.collect(state,t,request=get)
        self.assertEqual(calls.count('https://arxiv.org/abs/2612.12345'),1)
        rows,via=hexi.candidates(state)
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0][2],'来自论文作者的题目')
        self.assertNotIn('独家文案',str(state))
        self.assertFalse(any('x.com/' in u for u in calls))
        before=calls[:]
        hexi.collect(state,t,request=get)
        self.assertEqual(calls,before)
        state['source_config']={'settings':{'何夕日报':'off'}}
        self.assertEqual(hexi.candidates(state),([],{}))

    def test_duplicate_versions_progress_and_paper_aliases(self):
        from coverage_news import duplicate,cluster
        def row(t,url):return ['模型','来源',t,'2026-12-28 09:20',SOURCE,url]
        a=row('OpenAI 正式发布 GPT-6.1','https://example.org/1')
        b=row('GPT-6.1 来了，OpenAI 推出新模型','https://example.org/2')
        self.assertTrue(duplicate(a,b))
        for text in ['OpenAI 拟发布 GPT-6.1','OpenAI 发布 GPT-6.2','OpenAI 发布 GPT-6.1 mini','OpenAI 否认发布 GPT-6.1','OpenAI 发布 GPT-6.1 评测']:
            self.assertFalse(duplicate(a,row(text,'https://example.org/3')),text)
        a=row('原始论文题目','https://arxiv.org/abs/2612.12345')
        b=row('Translated title','https://huggingface.co/papers/2612.12345')
        b[1]='HF Papers'
        pool,links=cluster([a,b],lambda r:0)
        self.assertEqual(pool,[a])
        self.assertEqual(links[a[5]][0][2],b[5])

    def test_next_day_and_closed_edition(self):
        import brief_store
        rows=[['模型','A','发布 GPT-6.1 正式版','2026-12-27 11:00',SOURCE,'https://example.org/1'],
              ['模型','B','GPT-6.1 今天推出','2026-12-28 09:00',SOURCE,'https://example.org/2'],
              ['模型','C','GPT-6.2 已发布','2026-12-28 10:00',SOURCE,'https://example.org/3']]
        state=dict(checked='2026-12-28 21:10',news=[[],[],rows,[]],
                   hexi={'2026-12-28':dict(entries=[['发布',[rows[2][5]],[]]],rows=[])})
        snapshot(state)
        e=issues(state,2)['daily'][0]
        self.assertEqual(e['rows'],[rows[2]])
        self.assertEqual(e['via'],{rows[2][5]:'2026-12-28'})
        item=brief_store.freeze(e)
        self.assertEqual(item,brief_store.freeze(brief_store.thaw(item,{})))
        state['news'][2]=rows[:1]
        snapshot(state)
        self.assertEqual(brief_store.freeze(issues(state,2)['daily'][0]),item)
        item['via'][rows[2][5]]='bad'
        with self.assertRaises(ValueError):brief_store.thaw(item,{})

    def test_viewpoint_grounding_and_archive(self):
        import providers,viewpoint,brief_store,reports
        rows=[['研究',s,t,'2026-12-28 16:00',t+SOURCE,'https://example.org/'+s] for s,t in [('A','推理成本下降'),('B','缓存命中提高')]]
        state=dict(checked='2026-12-28 21:01',news=[[],[],rows,[]])
        snapshot(state)
        e=issues(state,2)['daily'][0]
        view=dict(ids=[0,1],claim='推理成本下降不一定能让每个用户的账单变小。',reason='推理成本下降与缓存命中提高需要分开看。'+NOTE,test=WATCH)
        draft=dict(overview=INTRO,items=[dict(id=n,explanation=NOTE,watch=WATCH) for n in range(2)],viewpoint=view)
        result=providers.compose(e,draft)
        self.assertEqual(result['viewpoint'],view)
        state['writing']={e['path']:dict(result,digest=intelligence.signature(e))}
        book=issues(state,2)
        item=brief_store.freeze(book['daily'][0])
        self.assertEqual(item,brief_store.freeze(brief_store.thaw(item,{})))
        self.assertIn('本站观察',reports.render(2,book,'daily',0,state['checked']))
        for bad in [dict(ids=[0,0]),dict(ids=[1,9]),dict(reason=NOTE),dict(test=WATCH+'下降99%'),dict(claim='我亲自完成测试，声明这些消息全部属实。')]:
            self.assertNotIn('viewpoint',providers.compose(e,dict(draft,viewpoint=dict(view,**bad))))
        item['viewpoint']['refs'][0]='https://unrelated.invalid/'
        with self.assertRaises(ValueError):brief_store.thaw(item,{})

    def test_uncapped_ai_day_and_archive(self):
        import brief_store,reports
        rows=[['模型','来源'+str(i),'独立测试项目 '+str(i)+' 的模型进展','2026-12-28 10:00',SOURCE,'https://example.org/'+str(i)] for i in range(46)]
        state=dict(checked='2026-12-28 21:01',news=[[],[],rows,[]],hexi={'2026-12-28':dict(
            entries=[['研究',[row[5]],[]] for row in rows[:35]],rows=[],at='2026-12-28 10:10')})
        snapshot(state)
        book=issues(state,2)
        e=book['daily'][0]
        self.assertEqual(len(e['rows']),46)
        self.assertEqual(len(e['via']),35)
        item=brief_store.freeze(e)
        self.assertEqual(brief_store.freeze(brief_store.thaw(item,{})),item)
        html=reports.render(2,book,'daily',0,state['checked'])
        self.assertIn('46 条报道',html)
        self.assertIn('id="story-45"',html)

    def test_group_signals_photos_and_dedup(self):
        import hexi,brief_store,reports
        url='https://x.com/test/status/12345'
        image='https://source.hex2077.dev/media/'+'a'*64+'.avif'
        part='<li><a href="'+url+'">机器人验证</a><img src="'+image+'" alt="机器人操作演示"></li>'
        details={}
        entries=hexi.parse(self.page.replace('<li><a href="https://x.com/example/status/1">未证实</a></li>',part*2),'2026-12-28',details)
        row=['论文','原始论文','今日论文测试研究','2026-12-28 10:00',SOURCE,'https://huggingface.co/papers/2612.12345']
        state=dict(checked='2026-12-28 21:01',news=[[],[],[row],[]],hexi={'2026-12-28':dict(
            entries=entries,details=details,rows=[],at='2026-12-28 10:10')})
        snapshot(state)
        book=issues(state,2)
        e=book['daily'][0]
        self.assertEqual(len(e['signals']),1)
        self.assertEqual(e['signals'][0]['url'],url)
        self.assertFalse(book['weekly'][0]['signals'])
        self.assertNotIn('独家文案',str(brief_store.freeze(e)))
        photo=next(hexi.attached(state))[1]
        self.assertEqual(photo['url'],image)
        e['pictures'][url]=dict(photo,credit='何夕2077 · 2026-12-28',path='article-images/test.avif',width=640,height=400)
        html=reports.render(2,book,'daily',0,state['checked'])
        self.assertIn('社区观点',html)
        self.assertIn('图片来源',html)
        self.assertIn(url,html)
        self.assertIn('待核实',html)
        for content in (html,reports.render(2,book,'weekly',0,state['checked'])):
            self.assertNotIn('选题参考',content)
            self.assertNotIn('何夕',content)
        self.assertEqual(html.count('class="short-lead"'),1)
        details={}
        hexi.parse(self.page.replace('</li>','<img src="'+image+'" alt="扫码关注公众号"></li>'),'2026-12-28',details)
        self.assertFalse(any(r.get('photo') for r in details.values()))

    def test_public_health_excludes_lead_index(self):
        from publishing import status
        feeds={'status':{'何夕日报':{'ok':True},'爱范儿':{'ok':True}}}
        html=status(feeds,feeds['status'])
        self.assertIn('爱范儿',html)
        self.assertNotIn('何夕',html)
        self.assertEqual(status(feeds,['何夕日报']),'')

    def test_unverified_question_validation(self):
        import providers
        issue=dict(path='ai-daily-2026-12-29.html',title='日报',
          rows=[['研究','来源','研究','2026-12-29',SOURCE,'https://example.org/a']],
          texts={'https://example.org/a':['研究',SOURCE]},signal_context=['机器人测试覆盖了哪些场景？'])
        q='机器人测试更换场景之后，失败任务主要集中在哪些操作步骤？'
        answer=dict(example(),questions=[dict(id=0,question=q)])
        self.assertEqual(providers.compose(issue,answer)['questions'],{'0':q})
        answer['questions'][0]['question']='机器人测试完成了99次之后，能否证明实验结果足够可靠吗？'
        self.assertNotIn('questions',providers.compose(issue,answer))

if __name__=='__main__':unittest.main()
