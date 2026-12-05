import pandas as pd, zipfile, json
def load(z,n,cols=None): 
    with zipfile.ZipFile(z) as zf: return pd.read_csv(zf.open(n),dtype=str,usecols=cols)
def stop_routes(z):
    st=load(z,'stops.txt'); r=load(z,'routes.txt',['route_id','route_short_name']); t=load(z,'trips.txt',['route_id','trip_id'])
    with zipfile.ZipFile(z) as zf:
        stt=pd.read_csv(zf.open('stop_times.txt'),dtype=str,usecols=['trip_id','stop_id']).drop_duplicates()
    m=stt.merge(t,on='trip_id').merge(r,on='route_id')[['stop_id','route_short_name']].drop_duplicates()
    return st,m.groupby('stop_id')['route_short_name'].apply(lambda s:sorted(set(s)))
# subway
st,g=stop_routes('gtfs_subway.zip')
st['routes']=st.stop_id.map(g)
parents=st[st.location_type=='1']
kids=st[st.location_type!='1'].copy(); kids['parent']=kids.parent_station
agg=kids.groupby('parent')['routes'].apply(lambda s:sorted(set(x for l in s if isinstance(l,list) for x in l)))
sub=[]
for _,p in parents.iterrows():
    rts=agg.get(p.stop_id,[])
    sub.append([round(float(p.stop_lat),5),round(float(p.stop_lon),5),p.stop_name,' '.join(rts)])
print('subway',len(sub))
bus=[];seen=set()
for z in ['gtfs_bx','gtfs_b','gtfs_q','gtfs_m','gtfs_si']:
    st,g=stop_routes(z+'.zip')
    st=st[st.location_type.fillna('0')=='0']
    for _,s in st.iterrows():
        rts=g.get(s.stop_id)
        if rts is None: continue
        key=s.stop_id
        if key in seen: continue
        seen.add(key)
        bus.append([round(float(s.stop_lat),5),round(float(s.stop_lon),5),s.stop_name,' '.join(rts)])
    print(z,len(bus))
json.dump({'src':'MTA GTFS static, fetched 2026-12-05','subway':sub,'bus':bus},open('../transit.json','w'),separators=(',',':'),ensure_ascii=False)
