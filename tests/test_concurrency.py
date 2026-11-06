from concurrent.futures import ThreadPoolExecutor
from sqlalchemy import event
from tests.test_pipeline import client,fixture

def test_ten_simultaneous_profiles_are_read_only(client):
    client.post('/api/import/json',json=fixture())
    statements=[]
    engine=client.app.state.sessions.kw['bind']
    def record(_connection,_cursor,statement,*_):statements.append(statement.strip().split()[0].upper())
    event.listen(engine,'before_cursor_execute',record)
    try:
        with ThreadPoolExecutor(max_workers=10) as pool:
            responses=list(pool.map(lambda _:client.get('/api/players/test-player/profile?map=de_test&side=ct'),range(10)))
        assert all(r.status_code==200 for r in responses)
        assert all(r.json()['metrics'][0]['denominator']==1 for r in responses)
        assert not {'INSERT','UPDATE','DELETE'}.intersection(statements)
    finally:event.remove(engine,'before_cursor_execute',record)
