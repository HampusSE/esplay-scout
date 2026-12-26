"""Mätdefinitioner finns i docs/METRIKER.md. Inga taktiska etiketter gissas."""
import math, os
from collections import Counter, defaultdict
from datetime import datetime, timezone
from .maps import landmark

def observations(match):
    if match.source=='demo' and match.parser_version!='demo-v2': return []
    result=[]
    for r in match.rounds:
        alive = defaultdict(list)
        for point in r.positions:
            if point.alive:
                alive[point.player_id].append(point)
        for player in match.players:
            points = alive[player.id]
            sampled = {}
            for seconds in (0,10,20,30):
                target=r.freeze_end+seconds*1000
                eligible=[p for p in points if abs(p.t-target)<=1000]
                if not eligible: continue
                p=min(eligible,key=lambda p:abs(p.t-target))
                # Source last_place_name can lag behind movement. Only coordinates determine this metric.
                location=landmark(match.map,p.x,p.y,p.z,match.coordinate_space)
                label=location['label'] if location else None
                observation={'player_id':player.id,'round':r.number,'side':p.side,'metric':f'position_{seconds}s','value':label,'x':p.x,'y':p.y,'z':p.z,'coordinate_space':match.coordinate_space,'location':location,'t':p.t,'date':match.played_at.isoformat() if match.played_at else None,'source_id':match.source_id,'source':match.source,'partial':match.completeness=='partial'}
                result.append(observation)
                if seconds:
                    sampled[observation['metric']] = observation
            if len(sampled)==3 and all(o.get('location') and not o['location']['approximate'] for o in sampled.values()):
                sequence=[sampled[f'position_{t}s']['value'] for t in (10,20,30)]
                exemplar=sampled['position_10s'];result.append({**{k:exemplar[k] for k in ('player_id','round','side','date','source_id','source','partial')},'metric':'areas_10_30s','value':' → '.join(sequence)})
        starters={}
        for p in r.positions:
            if p.alive and abs(p.t-r.freeze_end)<=1000 and (p.player_id not in starters or abs(p.t-r.freeze_end)<abs(starters[p.player_id].t-r.freeze_end)):
                starters[p.player_id]=p
        def opposing(e):
            attacker=starters.get(e.player_id);victim=starters.get(e.target_id)
            return attacker and victim and {attacker.side,victim.side}=={'ct','t'} and e.player_id!=e.target_id
        # A negative needs the full event stream through the end of the window.
        end = r.freeze_end + 20000
        seen_end = (match.source == 'demo' and match.parser_version == 'demo-v2'
                    and r.end >= end and any(abs(p.t - end) <= 1000 for p in r.positions))
        dealers = {e.player_id for e in r.events if e.type == 'damage' and e.damage
                   and e.damage > 0 and r.freeze_end <= e.t <= end and opposing(e)}
        for player in match.players:
            start=starters.get(player.id)
            if start is None:continue
            dealt = player.id in dealers
            if dealt or seen_end:
                result.append({'player_id':player.id,'round':r.number,'side':start.side,'metric':'damage_0_20s','value':'Gör skada' if dealt else 'Ingen observerad skada','date':match.played_at.isoformat() if match.played_at else None,'source_id':match.source_id,'source':match.source,'partial':match.completeness=='partial'})
        kills=sorted([e for e in r.events if e.type=='kill' and e.t>=r.freeze_end and opposing(e)],key=lambda e:e.t)
        if kills:
            first=kills[0]
            for player in match.players:
                start=starters.get(player.id)
                if not start: continue
                side=start.side
                result.append({'player_id':player.id,'round':r.number,'side':side,'metric':'opening_duel','value':'Deltar' if player.id in (first.player_id,first.target_id) else 'Deltar inte','date':match.played_at.isoformat() if match.played_at else None,'source_id':match.source_id,'source':match.source,'partial':match.completeness=='partial'})
    return result

def area_summary(counts):
    ranked = sorted(counts.items(), key=lambda pair: (-pair[1], pair[0]))
    top = ranked[0][1] if ranked else 0
    ties = sum(n == top for _, n in ranked)
    label = ranked[0][0] if ranked else None
    if ties > 1:
        label = f"Lika vanligt i {ties} områden"
    return {
        "value": label, "numerator": top, "located": sum(counts.values()), "ties": ties,
        "distribution": [{"label": name, "rounds": n} for name, n in ranked[:3]],
    }


def aggregate(rows, min_rounds=None, min_matches=None):
    min_rounds=int(os.getenv('SCOUT_MIN_ROUNDS','10')) if min_rounds is None else min_rounds
    min_matches=int(os.getenv('SCOUT_MIN_MATCHES','3')) if min_matches is None else min_matches
    now=datetime.now(timezone.utc)
    half_life=float(os.getenv('SCOUT_HALF_LIFE_DAYS','60'))
    if half_life<=0: raise ValueError('Halveringstiden måste vara positiv')
    metrics=[]
    for metric in ('position_10s','position_20s','position_30s','position_0s','areas_10_30s','opening_duel','damage_0_20s'):
        evidence=[r for r in rows if r['metric']==metric]
        if not evidence: continue
        def public_name(value):
            return value if isinstance(value,str) and not any(bad in value.lower() for bad in ('världscell','radarcell','okänt område')) else None
        counts=Counter(public_name(r.get('value')) for r in evidence if public_name(r.get('value')))
        area = area_summary(counts) if metric.startswith('position_') else {}
        value,numerator=counts.most_common(1)[0] if counts else (None,0)
        if metric=='opening_duel': value='Deltar i första duellen';numerator=sum(r['value']=='Deltar' for r in evidence)
        if metric=='damage_0_20s':value='Gör skada under första 20 sekunderna';numerator=sum(r['value']=='Gör skada' for r in evidence)
        matches=len({(r['source'],r['source_id']) for r in evidence})
        weights=[]
        for row in evidence:
            date=datetime.fromisoformat(row['date']) if row['date'] else None
            if date and date.tzinfo is None: date=date.replace(tzinfo=timezone.utc)
            weights.append(2**(-max(0,(now-date).days)/half_life) if date else None)
        dated=all(w is not None for w in weights)
        dates=sorted(r['date'] for r in evidence if r['date'])
        sufficient=len(evidence)>=min_rounds and matches>=min_matches and value is not None
        metrics.append({'metric':metric,'value':value,'numerator':numerator,'denominator':len(evidence),'matches':matches,'date_range':[dates[0],dates[-1]] if dates else None,'confidence':'begränsat underlag' if not sufficient else 'måttligt underlag','sufficient':sufficient,'weighted_fraction':sum(w for r,w in zip(evidence,weights) if r['value']==('Deltar' if metric=='opening_duel' else 'Gör skada' if metric=='damage_0_20s' else value))/sum(weights) if dated else None,'limitations':(['Endast delar av matcher'] if any(r['partial'] for r in evidence) else [])+([] if dated else ['Matchdatum saknas; ingen aktualitetsviktning'])+['Endast rundor med levande spelare och prov inom ±1 sekund ingår.'],'evidence':evidence})
        if area:
            metrics[-1].update(area)
            if area["ties"] != 1:
                metrics[-1]["weighted_fraction"] = None
    summaries=[]
    for m in metrics:
        if not m['sufficient']: continue
        if m['metric']=='opening_duel': summaries.append(f"Deltar i första duellen i {round(m['numerator']/m['denominator']*100)} % av mätbara rundor.")
        elif m['metric']=='damage_0_20s':summaries.append(f"Gör skada under första 20 sekunderna i {round(m['numerator']/m['denominator']*100)} % av mätbara rundor.")
        elif m['metric']=='areas_10_30s':summaries.append('Observerade områden vid 10/20/30 sekunder: '+m['value']+'.')
        elif m['value']:
            seconds=m['metric'].removeprefix('position_').removesuffix('s')
            summaries.append(f"Vanligaste position efter {seconds} sekunder: {m['value']}.")
    return {'metrics':metrics,'summary':summaries,'status':'ready' if summaries else 'insufficient','latest_match':latest_match_report(rows),'unsupported':['re-peek','aggression','rotation efter lagkamrats död','granatlineups','eco jämfört med gun rounds'],'minimum':{'rounds':min_rounds,'matches':min_matches}}

def latest_match_report(rows):
    """Descriptive counts from one match, never evidence of a recurring habit."""
    grouped={}
    for row in rows:grouped.setdefault((row['source'],row['source_id']),[]).append(row)
    if not grouped:return None
    groups=list(grouped.values())
    dated=all(any(r.get('date') for r in group) for group in groups)
    latest=max(groups,key=lambda group:max(r.get('date') or '' for r in group)) if dated else groups[-1]
    metrics=[]
    for metric in ('position_20s','position_10s','position_30s','position_0s','opening_duel','damage_0_20s'):
        evidence=[r for r in latest if r['metric']==metric]
        if not evidence:continue
        counts=Counter(r.get('value') for r in evidence if isinstance(r.get('value'),str) and not any(s in r['value'].lower() for s in ('världscell','radarcell','okänt område')))
        binary='Deltar' if metric=='opening_duel' else 'Gör skada' if metric=='damage_0_20s' else None
        if not counts:continue
        value,numerator=(binary,counts[binary]) if binary else counts.most_common(1)[0]
        metrics.append({'metric':metric,'value':value,'numerator':numerator,'denominator':len(evidence),'matches':1,'sufficient':False,'confidence':'En match · observation, inte spelmönster'})
        if metric.startswith('position_'):
            metrics[-1].update(area_summary(counts))
    if not metrics:return None
    tags=[]
    position=next((m for m in metrics if m['metric'].startswith('position_')),None)
    if position:tags.append(f"{position['value']} vid {position['metric'][9:-1]} s: {position['numerator']}/{position['denominator']} rundor")
    duel=next((m for m in metrics if m['metric']=='opening_duel'),None)
    if duel:tags.append(f"Första duellen: {duel['numerator']}/{duel['denominator']} rundor")
    if not tags:
        damage=next((m for m in metrics if m['metric']=='damage_0_20s'),None)
        if damage:tags.append(f"Skada inom 20 s: {damage['numerator']}/{damage['denominator']} rundor")
    return {'scope':'latest_known_match' if dated else 'latest_analyzed_match','source_id':latest[0]['source_id'],'played_at':next((r['date'] for r in latest if r.get('date')),None),'rounds':len({r['round'] for r in latest}),'metrics':metrics,'tags':tags,'limitations':['En match visar vad som observerades, inte hur spelaren brukar spela.','Endast mätbara rundor ingår.']+(['Matchen är delvis observerad.'] if any(r.get('partial') for r in latest) else [])}
