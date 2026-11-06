import hashlib, tempfile, os
from datetime import datetime, timezone
from pathlib import Path
from fastapi import FastAPI, File, UploadFile, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select, delete, func
from sqlalchemy.exc import IntegrityError
from .database import database, MatchRow, PlayerRow, ParticipantRow, RoundRow, PositionRow, EventRow, ObservationRow, ProfileRow, IdentityRow
from .schema import Match, Strict
from pydantic import Field
from .analysis import observations, aggregate
from .parsers import parse_demo, DEMO_PARSER_VERSION
from .maps import MAPS, resolve_map_key

def create_app(db_url=None):
    app=FastAPI(title='Esplay Scout',version='0.3.0')
    sessions=database(db_url)
    app.state.sessions=sessions
    app.add_middleware(CORSMiddleware,allow_origins=['http://127.0.0.1:5173','http://localhost:5173','http://127.0.0.1:8000'],allow_methods=['GET','POST','DELETE'],allow_headers=['Content-Type'])

    @app.middleware('http')
    async def local_only(request:Request,call_next):
        # Protect local mutations from cross-site form submissions / DNS rebinding.
        host=request.headers.get('host','').split(':')[0]
        origin=request.headers.get('origin')
        if host not in ('127.0.0.1','localhost','testserver'):
            from fastapi.responses import JSONResponse
            return JSONResponse({'detail':'Endast lokal åtkomst'},status_code=403)
        if request.method not in ('GET','HEAD','OPTIONS') and origin and origin not in ('http://127.0.0.1:5173','http://localhost:5173','http://127.0.0.1:8000'):
            from fastapi.responses import JSONResponse
            return JSONResponse({'detail':'Otillåtet ursprung'},status_code=403)
        return await call_next(request)

    def listing(row):
        return {'id':row.id,'source':row.source,'source_id':row.source_id,'map':row.map,'completeness':row.completeness,'imported_at':row.imported_at,'rounds':len(row.payload['rounds']),'players':len(row.payload['players']),'limitations':row.payload.get('limitations',[])}

    def rules_signature():
        return {'version':'0.2.1','day':datetime.now(timezone.utc).date().isoformat(),'rounds':os.getenv('SCOUT_MIN_ROUNDS','10'),'matches':os.getenv('SCOUT_MIN_MATCHES','3'),'half_life':os.getenv('SCOUT_HALF_LIFE_DAYS','60')}

    def profile_observations(db,player_id=None,map_name=None):
        # Do not join full match payloads onto every observation: decoding the same
        # multi-MB JSON repeatedly made a ten-player lobby saturate the server.
        query=select(MatchRow.id,MatchRow.map,MatchRow.source,MatchRow.payload['parser_version'].as_string().label('parser_version'))
        if map_name is not None: query=query.where(MatchRow.map==map_name)
        eligible={m.id:m.map for m in db.execute(query).all() if m.source!='demo' or m.parser_version==DEMO_PARSER_VERSION}
        if not eligible:return []
        query=select(ObservationRow).where(ObservationRow.match_id.in_(eligible))
        if player_id is not None: query=query.where(ObservationRow.player_id==player_id)
        return [(o,eligible[o.match_id]) for o in db.scalars(query).all()]

    def materialize_profiles(db):
        # Cache writes belong to import/rebuild/delete transactions. GET is read-only.
        db.flush()
        people={p.id:p for p in db.scalars(select(PlayerRow)).all()}
        grouped={}
        for observation,map_name in profile_observations(db):
            key=(observation.player_id,map_name,observation.data['side'])
            grouped.setdefault(key,[]).append(observation.data)
        for (player_id,map_name,side),values in grouped.items():
            player=people[player_id]
            result={'player':{'id':player.id,'name':player.name},'map':map_name,'side':side,**aggregate(values)}
            db.add(ProfileRow(player_id=player_id,map=map_name,side=side,updated_at=datetime.now(timezone.utc).isoformat(),data={'rules':rules_signature(),'profile':result}))

    def save(match):
        match.map=resolve_map_key(match.map) or match.map
        payload=match.model_dump(mode='json'); now=datetime.now(timezone.utc).isoformat()
        with sessions.begin() as db:
            existing=db.scalar(select(MatchRow).where(MatchRow.source==match.source,MatchRow.source_id==match.source_id))
            if existing:
                parser_upgrade=match.source=='demo' and match.parser_version==DEMO_PARSER_VERSION and existing.payload.get('parser_version')!=DEMO_PARSER_VERSION
                if existing.payload==payload or (existing.completeness=='complete' and not parser_upgrade): return {'status':'duplicate','match':listing(existing)}
                # Replacing partial input requires a strict superset of round coverage.
                old={r['number'] for r in existing.payload['rounds']}; new={r.number for r in match.rounds}
                if not old < new and not parser_upgrade: raise HTTPException(409,'Matchen finns redan. Ny import måste utöka rundtäckningen; radera annars matchen först.')
                db.delete(existing); db.flush()
            row=MatchRow(source=match.source,source_id=match.source_id,map=match.map,completeness=match.completeness,imported_at=now,payload=payload)
            db.add(row); db.flush()
            for p in match.players:
                player=db.get(PlayerRow,p.id)
                if player: player.name=p.name; player.last_observed=now
                else: db.add(PlayerRow(id=p.id,name=p.name,last_observed=now))
                db.flush()
                db.add(ParticipantRow(match_id=row.id,player_id=p.id,sides=sorted({v.side for r in match.rounds for v in r.positions if v.player_id==p.id})))
            for r in match.rounds:
                rr=RoundRow(match_id=row.id,number=r.number,data=r.model_dump(exclude={'positions','events'}));db.add(rr);db.flush()
                db.add_all(PositionRow(round_id=rr.id,player_id=p.player_id,t=p.t,data=p.model_dump()) for p in r.positions)
                db.add_all(EventRow(round_id=rr.id,data=e.model_dump()) for e in r.events)
            db.add_all(ObservationRow(match_id=row.id,player_id=o['player_id'],data=o) for o in observations(match))
            db.execute(delete(ProfileRow))
            materialize_profiles(db)
            return {'status':'imported','match':listing(row)}

    @app.get('/api/health')
    def health(): return {'status':'ok','esplay_live':'unverified','demo_parser':'demoparser2'}

    @app.get('/api/maps')
    def maps(): return MAPS

    @app.get('/api/map-coverage')
    def map_coverage():
        return {'verified_at':'2026-11-06','source':'https://esplay.com/api/globals/maps/get','total':len(MAPS),'ready':sum(m.get('radar_status')=='ready' for m in MAPS.values()),'partial':sum(m.get('radar_status')=='partial' for m in MAPS.values()),'calibrated':sum(bool(m.get('calibration')) for m in MAPS.values()),'blocked':[{'name':m['name'],'reason':m.get('asset_blocker')} for m in MAPS.values() if not m.get('image')]}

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
                if not link: return {'status':'missing','text':'Ingen scoutingdata'}
                player_id=link.player_id
            player=db.get(PlayerRow,player_id)
            if not player: return {'status':'missing','text':'Ingen scoutingdata'}
            count=db.scalar(select(func.count()).select_from(ParticipantRow).where(ParticipantRow.player_id==player_id))
            updated=db.scalar(select(func.max(ProfileRow.updated_at)).where(ProfileRow.player_id==player_id))
        if not map: return {'status':'waiting','text':f'{count} analyserade matcher · inväntar kartval'}
        result=profile(player_id,map,side)
        parts=[]
        positions=[m for m in result['metrics'] if m['sufficient'] and m['value'] and m['metric'].startswith('position_')]
        position=next((m for m in positions if m['metric']=='position_20s'),positions[0] if positions else None)
        if position: parts.append(f"{position['value']} vid {position['metric'].removeprefix('position_').removesuffix('s')} s")
        duel=next((m for m in result['metrics'] if m['metric']=='opening_duel' and m['sufficient']),None)
        if duel: parts.append(f"Första duellen {round(duel['numerator']/duel['denominator']*100)} %")
        return {'status':result['status'],'text':' · '.join(parts) if parts else ('Otillräcklig data' if result['metrics'] else 'Ingen scoutingdata'),'name':player.name,'map':map,'side':side,'matches':max((m['matches'] for m in result['metrics']),default=0),'updated_at':updated,'tags':parts,'metrics':[{k:v for k,v in m.items() if k!='evidence'} for m in result['metrics']]}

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
            return {'matches':len(matches),'players':db.scalar(select(func.count()).select_from(PlayerRow)),'rounds':sum(len(m.payload['rounds']) for m in matches),'complete':sum(m.completeness=='complete' for m in matches),'recent':[listing(m) for m in matches[:8]],'esplay_live':'Ej verifierad; automatisk import avstängd'}

    @app.post('/api/import/json')
    def import_json(match:Match):
        try: return save(match)
        except IntegrityError: raise HTTPException(409,'Matchen importerades samtidigt. Uppdatera listan.')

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
                if existing and existing.payload.get('parser_version')==DEMO_PARSER_VERSION: return {'status':'duplicate','match':listing(existing)}
            return save(parse_demo(path,source_id=source_id))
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
            db.delete(m);db.flush();db.execute(delete(ProfileRow))
            db.execute(delete(PlayerRow).where(~PlayerRow.id.in_(select(ParticipantRow.player_id))))
            materialize_profiles(db)
        return {'status':'deleted'}

    @app.get('/api/players')
    def players(q:str=''):
        with sessions() as db:
            result=[]
            for p in db.scalars(select(PlayerRow)).all():
                if q.lower() not in p.name.lower() and q not in p.id: continue
                ids=db.scalars(select(ParticipantRow.match_id).where(ParticipantRow.player_id==p.id)).all()
                ms=db.execute(select(MatchRow.id,MatchRow.map).where(MatchRow.id.in_(ids))).all()
                result.append({'id':p.id,'name':p.name,'matches':len(ms),'maps':sorted({m.map for m in ms}),'last_observed':p.last_observed})
            return result

    @app.get('/api/players/{player_id}/profile')
    def profile(player_id:str,map:str,side:str='ct'):
        if side not in ('ct','t','unknown'): raise HTTPException(422,'Ogiltig sida')
        with sessions() as db:
            p=db.get(PlayerRow,player_id)
            if not p: raise HTTPException(404,'Spelaren saknar analyserade matcher')
            cached=db.get(ProfileRow,(p.id,map,side))
            if cached and cached.data.get('rules')==rules_signature(): return cached.data['profile']
            values=[o.data for o,_ in profile_observations(db,p.id,map) if o.data['side']==side]
            return {'player':{'id':p.id,'name':p.name},'map':map,'side':side,**aggregate(values)}

    dist=Path(__file__).resolve().parents[1]/'web'/'dist'
    if dist.exists(): app.mount('/',StaticFiles(directory=dist,html=True),name='web')
    return app

app=create_app()
