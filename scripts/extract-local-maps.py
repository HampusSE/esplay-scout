"""Extract private, local map packs from an installed CS2 using official VRF CLI.
No assets from unlicensed third-party repositories are incorporated or redistributed.
"""
import argparse,json,re,struct,subprocess,hashlib,math
from pathlib import Path

def balanced(text,start,opening='{',closing='}'):
    depth=0;quoted=False;escaped=False
    for i in range(start,len(text)):
        c=text[i]
        if c=='"' and not escaped:quoted=not quoted
        if not quoted:
            if c==opening:depth+=1
            elif c==closing:
                depth-=1
                if depth==0:return text[start:i+1]
        escaped=c=='\\' and not escaped
    raise ValueError('Unbalanced resource')

def vector(block,key,default):
    m=re.search(r'\b'+key+r'\s*=\s*\[([^\]]+)\]',block)
    return [float(x) for x in m[1].split(',') if x.strip()] if m else default

def hulls(text):
    result=[]
    for m in re.finditer(r'\bm_Hull\s*=\s*\{',text):
        block=balanced(text,text.index('{',m.start()))
        planes=re.findall(r'\bm_Planes\s*=\s*#\[([^\]]+)\]',block)
        vertices=re.search(r'\bm_VertexPositions\s*=\s*#\[([^\]]+)\]',block)
        if not planes or not vertices:continue
        raw=bytes.fromhex(planes[-1]);ps=[list(v) for v in struct.iter_unpack('<4f',raw)]
        vs=[list(v) for v in struct.iter_unpack('<3f',bytes.fromhex(vertices[1]))]
        if not ps or not vs or not all(math.isfinite(v) for a in ps+vs for v in a):continue
        if any(sum(p[i]*v[i] for i in range(3))>p[3]+.1 for p in ps for v in vs):raise ValueError('Physics planes do not contain source vertices')
        result.append({'planes':ps,'min':[min(v[i] for v in vs) for i in range(3)],'max':[max(v[i] for v in vs) for i in range(3)],'vertices':vs})
    return result

def entities(text):
    for m in re.finditer(r'\bvalues\s*=\s*\{',text):
        block=balanced(text,text.index('{',m.start()))
        if not re.search(r'classname\s*=\s*"env_cs_place"',block):continue
        name=re.search(r'place_name\s*=\s*"([^"\n]+)"',block);model=re.search(r'model\s*=\s*resource_name:"([^"\n]+)"',block)
        if name and model:yield {'name':name[1],'model':model[1]+'_c','origin':vector(block,'origin',[0,0,0]),'angles':vector(block,'angles',[0,0,0]),'scales':vector(block,'scales',[1,1,1])}

def overview(text):
    pairs=dict(re.findall(r'"(\w+)"\s+"([^"\n]+)"',text))
    c={'posX':float(pairs['pos_x']),'posY':float(pairs['pos_y']),'scale':float(pairs['scale']),'radarSize':1024}
    layers=[]
    for m in re.finditer(r'"(default|lower|upper)"[^\{]*\{',text):
        b=balanced(text,text.index('{',m.start()));p=dict(re.findall(r'"(\w+)"\s+"([^"\n]+)"',b))
        if 'AltitudeMin' in p:layers.append({'id':m[1],'name':{'default':'Övre plan','lower':'Undre plan','upper':'Övre plan'}[m[1]],'min_z':float(p['AltitudeMin']),'max_z':float(p['AltitudeMax'])})
    return c,layers,pairs

def extract(cli,game,out,keys=None):
    registry=json.loads((Path(__file__).parents[1]/'backend/map-data.json').read_text(encoding='utf-8'))
    out=Path(out).resolve();out.mkdir(parents=True,exist_ok=True);scratch=out/'extraction';scratch.mkdir(exist_ok=True)
    def run(*args):
        return subprocess.run([str(cli),*map(str,args)],check=True,capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
    pak=Path(game)/'pak01_dir.vpk'
    run('-i',pak,'-o',scratch/'overview','-f','resource/overviews/')
    run('-i',pak,'-o',out/'assets','-f','panorama/images/overheadmaps/','-d')
    report=[]
    for key,data in registry.items():
        if keys and key not in keys:continue
        name=data.get('internal_name') or key
        if '/' in name:name=Path(name).name
        vpk=Path(game)/'maps'/(name+'.vpk');ov=scratch/'overview/resource/overviews'/(name+'.txt')
        entry={'map':key,'status':'missing_local_map','volumes':0}
        if data.get('workshop_id'):
            directory=Path(game).parents[3]/'workshop/content/730'/str(data['workshop_id'])
            candidates=list(directory.glob('*_dir.vpk')) if directory.exists() else []
            if len(candidates)==1:vpk=candidates[0]
        if not vpk.exists():report.append(entry);continue
        if not ov.exists():
            listing=run('-i',vpk,'--vpk_list','-e','vents_c,txt')
            internal=set(re.findall(r'^maps/([^/]+)/entities/',listing,re.M))
            if len(internal)!=1:entry['status']='missing_verified_overview';report.append(entry);continue
            name=next(iter(internal));relative='resource/overviews/'+name+'.txt'
            if relative not in listing:entry['status']='missing_verified_overview';report.append(entry);continue
            local_overview=scratch/key/'embedded-overviews';ov=local_overview/relative;run('-i',vpk,'-o',ov,'-f',relative)
            run('-i',vpk,'-o',out/'assets','-f','panorama/images/overheadmaps/','-d')
        pack_path=out/(key+'.json')
        if pack_path.exists():
            previous=json.loads(pack_path.read_text(encoding='utf-8'))
            if previous.get('game_file_size')==vpk.stat().st_size and pack_path.stat().st_mtime>=vpk.stat().st_mtime and previous.get('image'):
                entry.update(status='cached',volumes=len(previous['volumes']),images=sum(bool(l.get('image')) for l in previous['layers']));report.append(entry);continue
        try:
            c,layers,meta=overview(ov.read_text(encoding='utf-8-sig'))
            directory=run('-i',vpk,'--vpk_list','-e','vents_c');files=re.findall(r'^([^\r\n]+\.vents_c) CRC:',directory,re.M)
            volumes=[]
            for ef in files:
                target=scratch/key/ef;run('-i',vpk,'-o',target,'-f',ef)
                for entity in entities(run('-i',target,'-a')):
                    model=scratch/key/entity['model'];run('-i',vpk,'-o',model,'-f',entity['model'])
                    entity['hulls']=hulls(run('-i',model,'-a'));entity.pop('model')
                    if entity['hulls']:volumes.append(entity)
            def image(layer='default'):
                suffix='_lower' if layer=='lower' else ''
                folder=out/'assets/panorama/images/overheadmaps'
                p=next((folder/(name+suffix+ending) for ending in ('_radar_psd.png','_radar.png','_radar_tga.png') if (folder/(name+suffix+ending)).exists()),folder/(name+suffix+'_radar_psd.png'))
                return '/local-map-assets/'+str(p.relative_to(out/'assets')).replace('\\','/') if p.exists() else None
            if not layers:layers=[{'id':'main','name':'Huvudplan'}]
            for layer in layers:layer['image']=image(layer['id'])
            pack={'version':1,'map':key,'calibration':c,'layers':layers,'image':image(),'volumes':volumes,'overview_points':{k:v for k,v in meta.items() if k.startswith(('CTSpawn','TSpawn','bomb'))},'source':'Local installed CS2 VPK via ValveResourceFormat CLI','license':'Valve game assets; local use only; not redistributed','game_file':vpk.name,'game_file_size':vpk.stat().st_size}
            (out/(key+'.json')).write_text(json.dumps(pack,ensure_ascii=False),encoding='utf-8')
            entry.update(status='extracted',volumes=len(volumes),images=sum(bool(l['image']) for l in layers))
        except Exception as e:entry.update(status='extraction_failed',reason=type(e).__name__)
        report.append(entry);print(json.dumps(entry),flush=True)
    (out/'coverage.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    return report

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--cli',required=True,type=Path);p.add_argument('--game',required=True,type=Path);p.add_argument('--output',default='data/map-packs');p.add_argument('--maps',nargs='*');a=p.parse_args();extract(a.cli,a.game,a.output,a.maps)
