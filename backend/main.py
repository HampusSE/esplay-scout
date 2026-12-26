from .versions import ANALYSIS_REVISION
from .profiles import rules_signature, profile_observations, materialize_profiles
import hashlib, tempfile, os, secrets, hmac
from contextlib import asynccontextmanager
from .pipeline import ImportQueue
from .demo_downloads import DemoDownloads, prepare_source
from .shared_sync import SharedSync
from datetime import datetime, timezone
from pathlib import Path
from fastapi import FastAPI, File, UploadFile, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select, delete, func
from sqlalchemy.exc import IntegrityError
from .database import database, MatchRow, PlayerRow, ParticipantRow, ObservationRow, ProfileRow, IdentityRow, ImportJobRow, PipelineStateRow, SyncOutboxRow
from .schema import Match, Strict
from pydantic import Field
from .analysis import observations, aggregate
from .parsers import parse_demo, DEMO_PARSER_VERSION
from .maps import MAPS, resolve_map_key, public_maps, LOCAL_PACK_DIR

def create_app(db_url=None):
    app=FastAPI(title='Scout för Esplay',version='0.8.0')
    sessions=database(db_url)
    app.state.sessions=sessions
    app.add_middleware(CORSMiddleware,allow_origins=['http://127.0.0.1:5173','http://localhost:5173','http://127.0.0.1:8000'],allow_methods=['GET','POST','DELETE'],allow_headers=['Content-Type'])

    extension_token=secrets.token_urlsafe(32)

    @app.middleware('http')
    async def local_only(request:Request,call_next):
        # Protect local mutations from cross-site form submissions / DNS rebinding.
        host=request.headers.get('host','').split(':')[0]
        origin=request.headers.get('origin')
        if request.url.path.startswith('/api/') and request.headers.get('sec-fetch-site')=='cross-site' and not (origin and (origin.startswith('chrome-extension://') or origin in ('http://127.0.0.1:8000','http://localhost:8000','http://127.0.0.1:5173'))):
            from fastapi.responses import JSONResponse
            return JSONResponse({'detail':'Främmande webbplats får inte starta lokala uppslag'},status_code=403)
        if host not in ('127.0.0.1','localhost','testserver'):
            from fastapi.responses import JSONResponse
            return JSONResponse({'detail':'Endast lokal åtkomst'},status_code=403)
        trusted_extension=bool(origin and origin.startswith('chrome-extension://') and request.url.path.startswith('/api/pipeline') and hmac.compare_digest(request.headers.get('x-scout-token',''),extension_token))
        if request.method not in ('GET','HEAD','OPTIONS') and origin and not trusted_extension and origin not in ('http://127.0.0.1:5173','http://localhost:5173','http://127.0.0.1:8000'):
            from fastapi.responses import JSONResponse
            return JSONResponse({'detail':'Otillåtet ursprung'},status_code=403)
        return await call_next(request)

    def listing(row):
        return {'id':row.id,'source':row.source,'source_id':row.source_id,'map':row.map,'completeness':row.completeness,'imported_at':row.imported_at,'rounds':len(row.payload['rounds']),'players':len(row.payload['players']),'limitations':row.payload.get('limitations',[])}

    def save(match):
        match.map=resolve_map_key(match.map) or match.map
        payload=match.model_dump(mode='json'); now=datetime.now(timezone.utc).isoformat()
        with sessions.begin() as db:
            affected={(p.id,match.map) for p in match.players}
            existing=db.scalar(select(MatchRow).where(MatchRow.source==match.source,MatchRow.source_id==match.source_id))
            if existing:
                parser_upgrade=match.source=='demo' and match.parser_version==DEMO_PARSER_VERSION and existing.payload.get('parser_version')!=DEMO_PARSER_VERSION
                if existing.payload==payload or (existing.completeness=='complete' and not parser_upgrade): return {'status':'duplicate','match':listing(existing)}
                # Replacing partial input requires a strict superset of round coverage.
                old={r['number'] for r in existing.payload['rounds']}; new={r.number for r in match.rounds}
                if not old < new and not parser_upgrade: raise HTTPException(409,'Matchen finns redan. Ny import måste utöka rundtäckningen; radera annars matchen först.')
                affected.update((p['id'],existing.map) for p in existing.payload['players'])
                db.delete(existing); db.flush()
            row=MatchRow(source=match.source,source_id=match.source_id,map=match.map,completeness=match.completeness,imported_at=now,payload=payload)
            db.add(row); db.flush()
            for p in match.players:
                player=db.get(PlayerRow,p.id)
                if player: player.name=p.name; player.last_observed=now
                else: db.add(PlayerRow(id=p.id,name=p.name,last_observed=now))
                db.flush()
                db.add(ParticipantRow(match_id=row.id,player_id=p.id,sides=sorted({v.side for r in match.rounds for v in r.positions if v.player_id==p.id})))
            db.add_all(ObservationRow(match_id=row.id,player_id=o['player_id'],data=o) for o in observations(match))
            materialize_profiles(db,affected)
            if match.source=='demo':db.add(SyncOutboxRow(match_id=row.id,status='pending'))
            return {'status':'imported','match':listing(row)}

    shared=SharedSync(sessions,load_local_config=db_url is None)
    app.state.shared_sync=shared
    queue=ImportQueue(sessions,save,folder=(Path(db_url.removeprefix('sqlite:///')).parent/'queue' if db_url and db_url.startswith('sqlite:///') else None))
    queue.shared=shared
    app.state.import_queue=queue
    downloads=DemoDownloads(queue)
    app.state.demo_downloads=downloads
    @asynccontextmanager
    async def lifespan(_):
        if db_url is None:
            from .storage_migrations import compact_legacy_storage
            compact_legacy_storage(sessions.kw['bind'],str(sessions.kw['bind'].url))
            signature=hashlib.sha256(__import__('json').dumps({'analysis':ANALYSIS_REVISION,'maps':{k:{a:m.get(a) for a in ('calibration','volumes','regions','callouts')} for k,m in MAPS.items()}},sort_keys=True).encode()).hexdigest()
            with sessions() as db:previous=db.get(PipelineStateRow,'analysis_signature');changed=not previous or previous.data.get('hash')!=signature
            if changed:
                rebuild()
                with sessions.begin() as db:
                    previous=db.get(PipelineStateRow,'analysis_signature')
                    if previous:previous.data={'hash':signature}
                    else:db.add(PipelineStateRow(key='analysis_signature',data={'hash':signature}))
            queue.start();shared.start()
        try:
            yield
        finally:
            downloads.close();queue.close();shared.close()
            sessions.kw['bind'].dispose()
    app.router.lifespan_context=lifespan

    class Reference(Strict):
        match_id:str=Field(pattern=r'^[A-Za-z0-9_-]{4,100}$')
        map:str|None=Field(default=None,max_length=80)
        played_at:str|None=Field(default=None,max_length=40)
    class PipelinePlan(Strict):
        opponents:list[str]=Field(default_factory=list,max_length=5)
        map:str|None=None
        target:int=Field(default=10,ge=1,le=10)
        side:str=Field(default='ct',pattern=r'^(ct|t)$')
        refresh_old:bool=True
        current_only:bool=True
        references:list[Reference]=Field(default_factory=list,max_length=50)
    class QueueAction(Strict):
        action:str=Field(pattern=r'^(pause|resume|cancel)$')
    class QueueOptions(Strict):
        concurrency:int=Field(ge=1,le=2)
        paused:bool|None=None
    class SourceIdentity(Strict):
        esplay_id:str=Field(pattern=r'^\d{1,12}$')
        player_id:str=Field(pattern=r'^\d{17}$')
        source_url:str=Field(pattern=r'^https://esplay\.com/u/[^/?#\s]{1,150}$')
    class LatestSource(Strict):
        match_id:str=Field(pattern=r'^[bcdfghjkmnpqrtvwBCDFGHJKMNPQRTVW]{12}$')
        map:str=Field(max_length=80)
        links:list[SourceIdentity]=Field(min_length=1,max_length=5)
    class AuthorizedDownload(Strict):
        match_id:str=Field(pattern=r'^[bcdfghjkmnpqrtvwBCDFGHJKMNPQRTVW]{12}$')
        url:str=Field(min_length=10,max_length=8192)
        lease:str=Field(pattern=r'^[a-f0-9]{32}$')
    class DownloadReservation(Strict):
        match_id:str=Field(pattern=r'^[bcdfghjkmnpqrtvwBCDFGHJKMNPQRTVW]{12}$')
        lease:str=Field(pattern=r'^[a-f0-9]{32}$')

    @app.post('/api/pipeline/release-latest')
    def pipeline_release(source:DownloadReservation):return downloads.release(source.match_id,source.lease)

    @app.post('/api/pipeline/prepare-latest')
    def pipeline_prepare(source:LatestSource):
        if source.map not in MAPS:raise HTTPException(422,'Okänd karta')
        if queue.options()['paused']:raise HTTPException(409,'Analyskön är pausad')
        try:return prepare_source(queue,source.match_id,source.map,[link.model_dump() for link in source.links])
        except ValueError as e:raise HTTPException(409,str(e))
    @app.post('/api/pipeline/download')
    def pipeline_download(source:AuthorizedDownload):
        try:return downloads.start(source.match_id,source.url,source.lease)
        except KeyError:raise HTTPException(404,'Förbered matchen före hämtning')
        except (ValueError,OSError):raise HTTPException(422,'Demolänken eller importens status kan inte användas')

    @app.get('/api/extension/session')
    def extension_session(request:Request):
        if request.headers.get('origin') and not request.headers['origin'].startswith('chrome-extension://'):raise HTTPException(403,'Endast lokal klient eller tillägget')
        return {'token':extension_token}
    @app.post('/api/pipeline/plan')
    def pipeline_plan(plan:PipelinePlan):
        import re
        if len(set(plan.opponents))!=len(plan.opponents):raise HTTPException(422,'Motståndarnas ID måste vara unika')
        if any(not re.fullmatch(r'(?:esplay:\d{1,12}|\d{17})',p) for p in plan.opponents):raise HTTPException(422,'Ogiltigt stabilt spelar-ID')
        return queue.plan(plan.opponents,plan.map,plan.target,plan.refresh_old,plan.current_only,[r.model_dump() for r in plan.references],side=plan.side)
    @app.get('/api/pipeline')
    def pipeline_status():
        return {'jobs':queue.list(),'options':queue.options(),'storage':queue.storage(),'provider':{'status':'browser_authorized','automatic_downloads':True,'terms':'https://esplay.com/terms','verified_at':'2026-11-08','quota_remaining':None}}
    class SharingConsent(Strict):
        accepted:bool
    @app.get('/api/pipeline/shared')
    def sharing_status():return shared.status()
    @app.post('/api/pipeline/consent')
    def sharing_consent(consent:SharingConsent):return shared.set_consent(consent.accepted)

    @app.post('/api/pipeline/cleanup')
    def pipeline_cleanup():return queue.cleanup()
    @app.post('/api/pipeline/options')
    def pipeline_options(options:QueueOptions):return queue.configure(**options.model_dump(exclude_none=True))
    @app.post('/api/pipeline/jobs/{mid}/action')
    def pipeline_action(mid:str,action:QueueAction):
        try:return queue.action(mid,action.action)
        except KeyError:raise HTTPException(404,'Köposten saknas')
    @app.post('/api/pipeline/jobs/{mid}/file')
    def pipeline_file(mid:str,file:UploadFile=File(...)):
        import uuid
        suffix=Path(file.filename or '').suffix.lower()
        if suffix not in ('.dem','.json'):raise HTTPException(422,'Välj en demo eller normaliserad JSON')
        target=queue.folder/(uuid.uuid4().hex+suffix)
        try:
            total=0
            with target.open('wb') as out:
                while chunk:=file.file.read(1024*1024):
                    total+=len(chunk)
                    if total>512*1024*1024:raise HTTPException(413,'Max 512 MB')
                    out.write(chunk)
            result=queue.attach(mid,target)
            if result['status']=='complete':target.unlink(missing_ok=True)
            return result
        except KeyError:target.unlink(missing_ok=True);raise HTTPException(404,'Köposten saknas')
        except ValueError:target.unlink(missing_ok=True);raise HTTPException(409,'Importen pågår redan eller filen kan inte köas')
        except Exception:
            target.unlink(missing_ok=True);raise

    @app.get('/api/health')
    def health(): return {'status':'ok','esplay_live':'unverified','demo_parser':'demoparser2'}

    @app.get('/api/maps')
    def maps(): return public_maps()

    @app.get('/api/map-coverage')
    def map_coverage():
        return {'verified_at':'2026-11-06','source':'https://esplay.com/api/globals/maps/get','total':len(MAPS),'exact_geometry':sum(bool(m.get('volumes')) for m in MAPS.values()),'maps':[{'id':k,'name':m['name'],'radar':m.get('radar_status'),'calibrated':bool(m.get('calibration')),'regions':len(m.get('volumes',[])),'blocker':None if m.get('volumes') else 'Spelkällan saknar namngivna volymer' if m.get('local_pack') else 'Lokalt kartpaket med verifierad spelgeometri saknas'} for k,m in MAPS.items()],'ready':sum(m.get('radar_status')=='ready' for m in MAPS.values()),'partial':sum(m.get('radar_status')=='partial' for m in MAPS.values()),'calibrated':sum(bool(m.get('calibration')) for m in MAPS.values()),'blocked':[{'name':m['name'],'reason':m.get('asset_blocker')} for m in MAPS.values() if not m.get('image')]}

    class IdentityLink(Strict):
        esplay_id:str=Field(pattern=r'^\d{1,12}$')
        player_id:str=Field(pattern=r'^\d{17}$')
        source_url:str=Field(pattern=r'^https://esplay\.com/u/[A-Za-z0-9_.%-]+$')

    @app.post('/api/identities')
    def link_identity(link:IdentityLink):
        with sessions.begin() as db:
            if not db.get(PlayerRow,link.player_id): raise HTTPException(404,'Steam-profilen saknar importerad matchdata')
            current=db.get(IdentityRow,link.esplay_id)
            if current and current.player_id!=link.player_id: raise HTTPException(409,'Identiteten är redan kopplad till en annan spelare')
            if not current: db.add(IdentityRow(**link.model_dump()))
        return {'status':'linked'}

    @app.get('/api/identities/batch')
    def resolve_identities(ids:str):
        # Bounded lookup of verified account links; names never establish identity.
        import re
        values=list(dict.fromkeys(ids.split(',')))
        if len(values)>20 or any(not re.fullmatch(r'\d{1,12}',value) for value in values):
            raise HTTPException(422,'Ange högst 20 giltiga interna konto-ID:n')
        with sessions() as db:
            links={row.esplay_id:row.player_id for row in db.scalars(select(IdentityRow).where(IdentityRow.esplay_id.in_(values)))}
        for value in values:
            if value not in links:
                resolved=shared.identity(value)
                if resolved:links[value]=resolved
        return {'identities':links}

    @app.get('/api/identities/resolve')
    def resolve_identity(esplay_id:str):
        with sessions() as db:
            link=db.get(IdentityRow,esplay_id)
            return {'player_id':link.player_id if link else None}

    @app.get('/api/scouting')
    def compact_scouting(player_id:str,map:str|None=None,side:str='ct'):
        with sessions() as db:
            if player_id.startswith('esplay:'):
                link=db.get(IdentityRow,player_id.split(':',1)[1])
                resolved=link.player_id if link else shared.identity(player_id.split(':',1)[1])
                if not resolved:
                    pending=shared.configured and player_id.split(':',1)[1] not in shared.negative_identities
                    return {'status':'pending' if pending else 'missing','reason':'identity_unlinked','text':'Söker delad scouting' if pending else 'Ingen verifierad Steam-koppling' if shared.configured else 'Ingen scoutingdata','map_status':'unknown'}
                player_id=resolved
            player=db.get(PlayerRow,player_id)
            if not player and not shared.configured:return {'status':'missing','text':'Ingen scoutingdata','map_status':'unknown'}
            count=db.scalar(select(func.count()).select_from(ParticipantRow).where(ParticipantRow.player_id==player_id))
            updated=db.scalar(select(func.max(ProfileRow.updated_at)).where(ProfileRow.player_id==player_id))
        if not map: return {'status':'waiting','text':f'{count} analyserade matcher · inväntar kartval'}
        try:result=profile(player_id,map,side)
        except HTTPException as e:
            if e.status_code==404 and shared.configured:return {'status':'missing' if shared.profile_state(player_id,map)=='missing' else 'pending','text':'Ingen delad kartdata' if shared.profile_state(player_id,map)=='missing' else 'Söker delad scouting'}
            raise
        dates=[d for m in result['metrics'] for d in (m.get('date_range') or [])]
        freshness='unknown' if not dates else 'stale' if (datetime.now(timezone.utc)-datetime.fromisoformat(max(dates)).replace(tzinfo=timezone.utc)).days>30 else 'recent'
        parts=[]
        positions=[m for m in result['metrics'] if m['sufficient'] and m['value'] and m['metric'].startswith('position_')]
        position=next((m for m in positions if m['metric']=='position_20s'),positions[0] if positions else None)
        if position: parts.append(f"{position['value']} vid {position['metric'].removeprefix('position_').removesuffix('s')} s")
        duel=next((m for m in result['metrics'] if m['metric']=='opening_duel' and m['sufficient']),None)
        if duel: parts.append(f"Första duellen {round(duel['numerator']/duel['denominator']*100)} %")
        latest=result.get('latest_match')
        if not parts and latest and latest['tags']:
            name=MAPS.get(map,{}).get('name',map.removeprefix('de_').capitalize())
            prefix=f"Senaste {name}-matchen i underlaget" if latest['scope']=='latest_known_match' else f"Senast analyserade {name}-matchen"
            return {'status':'single_match','map_status':'exact' if MAPS.get(map,{}).get('volumes') else 'partial','freshness':freshness,'text':prefix+': '+' · '.join(latest['tags']),'name':player.name if player else player_id,'map':map,'side':side,'matches':1,'updated_at':updated,'tags':[prefix+': '+latest['tags'][0],*latest['tags'][1:]],'metrics':latest['metrics'],'latest_match':latest,'notice':'1 match · inget fastställt spelmönster'}
        return {'status':result['status'],'map_status':'exact' if MAPS.get(map,{}).get('volumes') else 'partial' if MAPS.get(map,{}).get('calibration') else 'unsupported','freshness':freshness,'text':' · '.join(parts) if parts else 'Ingen mätbar observation på vald sida','name':player.name if player else player_id,'map':map,'side':side,'matches':max((m['matches'] for m in result['metrics']),default=0),'updated_at':updated,'tags':parts,'metrics':[{k:v for k,v in m.items() if k!='evidence'} for m in result['metrics']]}

    @app.post('/api/analysis/rebuild')
    def rebuild():
        with sessions.begin() as db:
            db.execute(delete(ProfileRow));db.execute(delete(ObservationRow))
            matches=db.scalars(select(MatchRow)).all()
            for row in matches:
                match=Match.model_validate(row.payload)
                canonical=resolve_map_key(match.map)
                if canonical and canonical!=match.map:
                    match.map=canonical;row.map=canonical;row.payload=match.model_dump(mode='json')
                db.add_all(ObservationRow(match_id=row.id,player_id=o['player_id'],data=o) for o in observations(match))
            materialize_profiles(db)
            return {'status':'rebuilt','matches':len(matches)}

    @app.get('/api/dashboard')
    def dashboard():
        with sessions() as db:
            matches=db.scalars(select(MatchRow).order_by(MatchRow.id.desc())).all()
            return {'matches':len(matches),'players':db.scalar(select(func.count()).select_from(PlayerRow)),'rounds':sum(len(m.payload['rounds']) for m in matches),'complete':sum(m.completeness=='complete' for m in matches),'recent':[listing(m) for m in matches[:8]],'esplay_live':'Auktoriserad hämtning via lagknappar; lokal demoanalys'}

    @app.post('/api/import/json')
    def import_json(match:Match):
        try: return save(match)
        except IntegrityError: raise HTTPException(409,'Matchen importerades samtidigt. Uppdatera listan.')

    def register_demo_reference(filename,result):
        import re,time
        stem=Path(filename or '').stem
        if not re.fullmatch(r'[A-Za-z0-9]{12}',stem):return result
        with sessions.begin() as db:
            job=db.get(ImportJobRow,stem)
            mid=result['match']['id']
            if job and job.map and job.map!=result['match']['map']:
                return {**result,'notice':'Filnamnets referens har en annan karta; ingen delningsreferens skapades.'}
            if job and job.result_id not in (None,mid):
                return {**result,'notice':'Filnamnets matchreferens är redan kopplad; ingen ny delningsreferens skapades.'}
            if not job:
                job=ImportJobRow(match_id=stem,map=result['match']['map'],status='complete',priority=0,updated_at=time.time(),result_id=mid,players=[],attempts=0,next_attempt=0)
                db.add(job)
            else:
                job.result_id=mid
                if job.status!='running':job.status='complete';job.reason=None;job.updated_at=time.time()
        queue.cleanup()
        shared.enqueue(mid)
        return result

    @app.post('/api/import/demo')
    def import_demo(file:UploadFile=File(...)):
        if not (file.filename or '').lower().endswith('.dem'): raise HTTPException(422,'Välj en .dem-fil')
        path=None
        try:
            with tempfile.NamedTemporaryFile(suffix='.dem',delete=False) as target:
                path=Path(target.name); total=0
                while chunk:=file.file.read(1024*1024):
                    total+=len(chunk)
                    if total>512*1024*1024: raise HTTPException(413,'Maximal filstorlek är 512 MB')
                    target.write(chunk)
            with path.open('rb') as source:
                if source.read(8)!=b'PBDEMS2\x00': raise HTTPException(422,'Filen är inte en CS2-demo')
                source.seek(0)
                source_id=hashlib.file_digest(source,'sha256').hexdigest()
            with sessions() as db:
                existing=db.scalar(select(MatchRow).where(MatchRow.source=='demo',MatchRow.source_id==source_id))
                if existing and existing.payload.get('parser_version')==DEMO_PARSER_VERSION: return register_demo_reference(file.filename,{'status':'duplicate','match':listing(existing)})
            return register_demo_reference(file.filename,save(parse_demo(path,source_id=source_id)))
        except HTTPException: raise
        except Exception as error:
            raise HTTPException(422,f'Demofilen kunde inte tolkas ({type(error).__name__}). Kontrollera filen och parserstödet.') from error
        finally:
            if path: path.unlink(missing_ok=True)

    @app.get('/api/matches')
    def matches():
        with sessions() as db: return [listing(m) for m in db.scalars(select(MatchRow).order_by(MatchRow.id.desc())).all()]

    @app.get('/api/matches/{match_id}')
    def match_detail(match_id:int):
        with sessions() as db:
            m=db.get(MatchRow,match_id)
            if not m: raise HTTPException(404,'Matchen hittades inte')
            return {**listing(m),'data':m.payload}

    @app.delete('/api/matches/{match_id}')
    def remove(match_id:int):
        with sessions.begin() as db:
            m=db.get(MatchRow,match_id)
            if not m: raise HTTPException(404,'Matchen hittades inte')
            affected={(p['id'],m.map) for p in m.payload['players']}
            db.delete(m);db.flush()
            db.execute(delete(PlayerRow).where(~PlayerRow.id.in_(select(ParticipantRow.player_id))))
            materialize_profiles(db,affected)
        return {'status':'deleted'}

    @app.get('/api/players')
    def players(q:str=''):
        with sessions() as db:
            query=select(PlayerRow,MatchRow.id,MatchRow.map).join(ParticipantRow,ParticipantRow.player_id==PlayerRow.id).join(MatchRow,MatchRow.id==ParticipantRow.match_id)
            result={}
            for p,mid,map_name in db.execute(query):
                if q.lower() not in p.name.lower() and q not in p.id:continue
                if p.id not in result:result[p.id]={'id':p.id,'name':p.name,'matches':0,'maps':set(),'last_observed':p.last_observed}
                result[p.id]['matches']+=1;result[p.id]['maps'].add(map_name)
            for player in result.values():player['maps']=sorted(player['maps'])
            return list(result.values())

    @app.get('/api/players/{player_id}/profile')
    def profile(player_id:str,map:str,side:str='ct'):
        if side not in ('ct','t','unknown'): raise HTTPException(422,'Ogiltig sida')
        remote=shared.cached(player_id,map) if shared.configured else []
        with sessions() as db:
            p=db.get(PlayerRow,player_id)
            if not p and not remote:raise HTTPException(404,'Spelaren saknar analyserade matcher')
            cached=db.get(ProfileRow,(player_id,map,side))
            if not shared.configured and cached and cached.data.get('rules')==rules_signature():
                return {**cached.data['profile'],'player':{'id':p.id,'name':p.name}}
            values=[dict(o.data) for o,_ in profile_observations(db,player_id,map) if o.data['side']==side] if p else []
            aliases={source_id:mid for source_id,mid in db.execute(select(MatchRow.source_id,ImportJobRow.match_id).join(ImportJobRow,ImportJobRow.result_id==MatchRow.id)).all() if __import__('re').fullmatch(r'[A-Za-z0-9]{12}',mid)}
        for row in remote:
            if row.get('provider_id'):aliases.setdefault(row['source_id'],row['provider_id'])
        unique={}
        for row in [r for r in remote if r['side']==side]+values:
            # Samma demo kan finnas både lokalt och i den delade databasen.
            canonical = row['source_id']
            if row['source'] == 'demo':
                canonical = row.get('provider_id') or aliases.get(canonical) or canonical
            normalized = {**row, 'source_id': canonical}
            if canonical != row['source_id'] and not row.get('shared'):
                normalized['local_source_id'] = row['source_id']
            unique[(row['source'], canonical, row['round'], row['metric'])] = normalized
        return {'player':{'id':player_id,'name':p.name if p else player_id},'map':map,'side':side,**aggregate(list(unique.values()))}

    if (LOCAL_PACK_DIR/'assets').exists():app.mount('/local-map-assets',StaticFiles(directory=LOCAL_PACK_DIR/'assets'),name='local-map-assets')

    dist=Path(__file__).resolve().parents[1]/'web'/'dist'
    if dist.exists(): app.mount('/',StaticFiles(directory=dist,html=True),name='web')
    return app

class Application:
    """Defer database initialization until ASGI startup, never during imports/tests."""
    instance = None
    async def __call__(self, scope, receive, send):
        if self.instance is None:self.instance=create_app()
        await self.instance(scope,receive,send)

app=Application()
