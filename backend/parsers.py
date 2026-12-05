import hashlib, math
from pathlib import Path
from .schema import Match

def normalize_world(x,y,origin_x,origin_y,scale,size=1024):
    if scale<=0 or size<=0: raise ValueError('Ogiltig kartskala')
    return ((x-origin_x)/(scale*size),(origin_y-y)/(scale*size))

def decode_esplay(raw, source_id, authorized_rounds):
    """Experimentell adapter efter offentligt klientformat; aldrig en nätverksklient.

    Anroparen måste ange behöriga rundnummer. Övriga rundor behandlas inte.
    Råformatet är ännu inte verifierat mot ett autentiskt Esplay-prov.
    """
    if raw.get('v')!=1: raise ValueError('Okänd replayversion')
    allowed=set(authorized_rounds)
    if not allowed: raise ValueError('Behöriga rundor måste anges')
    weapons=raw.get('w',[''])
    players=[]
    for i,p in enumerate(raw['p'],1):
        # Numeric Steam64 IDs may already have lost precision in a JavaScript client.
        stable=str(p[2]) if len(p)>2 and isinstance(p[2],str) and p[2].isdigit() else f'esplay:{source_id}:{i}'
        players.append({'id':stable,'name':str(p[0])})
    ids={i+1:p['id'] for i,p in enumerate(players)}
    rounds=[]
    for c in raw['r']:
        if c[0] not in allowed: continue
        start=c[1]; state={}; positions=[]; events=[]
        for frame in c[6]:
            for w in frame[1:]:
                pid=w[0]
                if len(w)==1: state.pop(pid,None); continue
                if len(w)<5: raise ValueError('Trasig spelarpost')
                old=state.get(pid)
                p={**(old or {}),'player_id':ids[pid],'x':(old['x'] if old else 0)+w[1]/10000,'y':(old['y'] if old else 0)+w[2]/10000,'z':(old['z'] if old else 0)+w[3],'angle':(old['angle'] if old else 0)+w[4]/10}
                flags=w[5] if len(w)>5 else 0; cursor=6
                for bit,key in [(1,'health'),(2,'armor'),(4,'weapon'),(8,'ammo'),(16,'state'),(32,'cash'),(64,'grenades')]:
                    if flags & bit: p[key]=w[cursor]; cursor+=1
                p['alive']=bool(p.get('state',16)&16)
                team=raw['p'][pid-1][1]; p['side']=('ct' if c[8]==1 else 't') if team==1 else ('t' if c[8]==1 else 'ct')
                state[pid]=p
            for p in state.values(): positions.append({k:v for k,v in {**p,'t':start+frame[0]}.items() if k in ('player_id','t','x','y','z','angle','alive','side')})
        for e in c[7]:
            out={'type':{0:'shot',1:'grenade',2:'kill',3:'bomb',4:'damage',5:'flash'}.get(e[0],'unknown'),'t':start+e[1]}
            if e[0] in (0,2,4): out['player_id']=ids.get(e[2])
            if e[0] in (2,4): out['target_id']=ids.get(e[3])
            if e[0]==4: out['damage']=e[4]
            events.append(out)
        rounds.append({'number':c[0],'start':start,'freeze_end':start+c[9],'end':start+c[2],'positions':positions,'events':events})
    return Match.model_validate({'source':'esplay','source_id':source_id,'map':raw['m']['n'],'coordinate_space':'radar','completeness':'partial','players':players,'rounds':rounds,'limitations':['Experimentellt Esplay-format; livekompatibilitet ej verifierad.','Numeriska spelar-ID:n används inte som stabila Steam64-ID:n.']})

DEMO_PARSER_VERSION='demo-v2'

def round_bounds(group):
    """Score increments before next freeze: discard prior round's post-end tail."""
    frozen=group[group['is_freeze_period'].fillna(False)]
    if frozen.empty: return None
    start=float(frozen['game_time'].min())
    live=group[(group['game_time']>=start)&~group['is_freeze_period'].fillna(True)]
    if live.empty: return None
    return start*1000,float(live['game_time'].min())*1000,float(group['game_time'].max())*1000

def parse_demo(path, source_id=None):
    from demoparser2 import DemoParser
    parser=DemoParser(str(path)); header=parser.parse_header()
    # game_time is read from the demo; never assume 64 tick time conversion.
    fields=['X','Y','Z','yaw','is_alive','team_num','game_time','total_rounds_played','is_warmup_period','is_freeze_period','last_place_name']
    df=parser.parse_ticks(fields)
    df=df[~df['is_warmup_period'].fillna(True)].copy()
    df=df.dropna(subset=['X','Y','Z','game_time','steamid','total_rounds_played'])
    if df.empty: raise ValueError('Inga giltiga matchpositioner i demofilen')
    df['steamid']=df['steamid'].map(lambda x:str(int(x)))
    df=df[df['steamid']!='0']
    players=[{'id':sid,'name':str(g['name'].iloc[-1])} for sid,g in df.groupby('steamid')]
    rounds=[]
    for number,group in df.groupby('total_rounds_played'):
        group=group.sort_values(['game_time','tick'])
        bounds=round_bounds(group)
        if bounds is None: continue
        start,freeze,end=bounds
        group=group[group['game_time']*1000>=start]
        # Keep approximately 2Hz, including source timestamps, not interpolated positions.
        group=group.assign(bucket=(group['game_time']*2).astype(int)).drop_duplicates(['steamid','bucket'])
        points=[]
        for p in group.to_dict('records'):
            values=[p['X'],p['Y'],p['Z'],p['yaw']]
            if not all(math.isfinite(float(x)) for x in values): continue
            points.append({'player_id':p['steamid'],'t':float(p['game_time'])*1000,'x':float(p['X']),'y':float(p['Y']),'z':float(p['Z']),'angle':float(p['yaw']),'alive':bool(p['is_alive']),'side':{2:'t',3:'ct'}.get(p['team_num'],'unknown'),'region':p['last_place_name'] if isinstance(p['last_place_name'],str) and p['last_place_name'] else None})
        rounds.append({'number':int(number)+1,'start':start,'freeze_end':freeze,'end':end,'positions':points,'events':[]})
    if not rounds: raise ValueError('Inga spelbara rundor')
    # Assign combat events using tick->game_time mapping, not a presumed tick rate.
    times=df.drop_duplicates('tick').set_index('tick')['game_time'].to_dict()
    for event_name,kind in [('player_death','kill'),('player_hurt','damage'),('weapon_fire','shot')]:
        events=parser.parse_event(event_name)
        for event in events.to_dict('records'):
            tick=event.get('tick')
            if tick not in times: continue
            t=float(times[tick])*1000
            r=next((r for r in rounds if r['start']<=t<=r['end']),None)
            if r is None: continue
            def pid(key):
                value=event.get(key)
                try: value=str(int(value))
                except (ValueError,TypeError,OverflowError): return None
                return value if any(p['id']==value for p in players) else None
            r['events'].append({'type':kind,'t':t,'player_id':pid('user_steamid' if kind=='shot' else 'attacker_steamid'),'target_id':pid('user_steamid') if kind!='shot' else None,'weapon':str(event.get('weapon','')),'damage':float(event['dmg_health']) if kind=='damage' and event.get('dmg_health') is not None else None})
    if not source_id:
        with Path(path).open('rb') as stream: source_id=hashlib.file_digest(stream,'sha256').hexdigest()
    return Match.model_validate({'source':'demo','parser_version':DEMO_PARSER_VERSION,'source_id':source_id,'map':header.get('map_name','unknown'),'coordinate_space':'world','players':players,'rounds':rounds,'completeness':'partial','limitations':['Demofilers fullständighet kan inte garanteras.','Positioner cirka 2 Hz; frysslut kräver observerad övergång från freeze till live.','Matchdatum okänt om det inte anges separat.','Navnamn är källmetadata; positionsmått beräknas från koordinater.']})
