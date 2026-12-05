from backend.maps import MAPS,landmark

def test_polygon_priority_and_floor_boundaries(monkeypatch):
    monkeypatch.setitem(MAPS,'synthetic-floor',{'calibration':{'posX':0,'posY':0,'scale':1,'radarSize':1024},'callouts':[], 'regions':[{'name':'Övre rummet','polygon':[[100,100],[200,100],[200,200],[100,200]],'min_z':0,'max_z':100},{'name':'Nedre rummet','polygon':[[100,100],[200,100],[200,200],[100,200]],'min_z':-100,'max_z':0}]})
    assert landmark('synthetic-floor',150,-150,0)['label']=='Övre rummet'
    assert landmark('synthetic-floor',150,-150,-1)['label']=='Nedre rummet'
    assert landmark('synthetic-floor',250,-150,0) is None
    assert landmark('synthetic-floor',150,-150,200) is None

def test_map_footprint_rejects_holes_even_near_a_label(monkeypatch):
    monkeypatch.setitem(MAPS,'synthetic-hole',{'calibration':{'posX':0,'posY':0,'scale':1,'radarSize':1024},'callouts':[{'name':'A','x':150,'y':150,'radius':100}],'footprint':[[[0,0],[300,0],[300,300],[0,300]],[[100,100],[200,100],[200,200],[100,200]]]})
    assert landmark('synthetic-hole',150,-150) is None
    assert landmark('synthetic-hole',90,-150)['label']=='Nära A'
