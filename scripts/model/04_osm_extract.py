#!/usr/bin/env python3
"""CityMETER · Resident — what OpenStreetMap says a building or a piece of land is used for (Geofabrik Thailand extract,
data to 2026-12-24T21:21:14Z, ODbL). Three tables, kept outside any repository:
  land.npz       areas that are land (not a building): use class, tag, area, WKB
  building.npz   areas with building=* whose tag (building=<use> or a POI key on the building) says the use
  node.npz       POI nodes with a use
Use classes: see USE below. Nothing is guessed: an area whose tags say nothing about use is not kept."""
import json, os, sys, time
import numpy as np
import osmium, shapely

PBF = os.environ.get('RES_PBF', 'work/thailand.osm.pbf')
OUT = os.environ.get('RES_WORK', 'work') + '/osm'
# use classes
RES, MIX, COM, OFF, HOT, IND, GOV, HEA, EDU, REL, TRA, LEI, AGR, MIL, SHOP = 1, 2, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 30, 40

B = {}
for v in 'house detached semidetached_house semi terrace terraced apartments apartment residential dormitory bungalow cabin houseboat hut static_caravan farm condominium townhouse townhome villa stilt_house duplex allotment_house tree_house trullo ger longhouse home houses condo flat flats row_house rowhouse semi_detached mobile_home barracks'.split(): B[v] = RES
for v in 'shophouse shop_house mixed mixed_use'.split(): B[v] = MIX
for v in 'commercial retail supermarket kiosk shop mall market marketplace shopping_centre shopping_mall shopping_center store restaurant bank department_store showroom cafe wholesale pavilion_shop shops food_court convenience pharmacy'.split(): B[v] = COM
for v in 'office offices'.split(): B[v] = OFF
for v in 'hotel guest_house hostel motel resort guesthouse chalet'.split(): B[v] = HOT
for v in 'industrial warehouse factory manufacture hangar silo storage_tank tank digester works storage depot workshop power substation transformer_tower water_tower pumping_station water_works container bunker service industry godown cold_storage boiler_house generator slaughterhouse sawmill rice_mill mill data_center data_centre tech_cab utility gasometer cooling_tower'.split(): B[v] = IND
for v in 'government public civic townhall fire_station police courthouse post_office military community_centre embassy prison administrative governmental library guardhouse checkpoint'.split(): B[v] = GOV
for v in 'hospital clinic healthcare health_center health_centre medical'.split(): B[v] = HEA
for v in 'school university college kindergarten education educational classroom academic laboratory childcare nursery gymnasium canteen'.split(): B[v] = EDU
for v in 'temple church mosque shrine religious monastery chapel cathedral pagoda stupa synagogue wayside_shrine buddhist_temple wat ubosot vihara sala bell_tower crematorium mausoleum presbytery chedi viharn monastery_building kuti tomb convent'.split(): B[v] = REL
for v in 'train_station transportation station terminal bus_station parking garage garages carport gas_station fuel ferry_terminal toll_booth bridge subway_entrance petrol_station parking_garage bus_stop shelter airport platform pier'.split(): B[v] = TRA
for v in 'stadium grandstand sports_hall sports_centre sport riding_hall museum pavilion theatre cinema theater arena swimming_pool gym amphitheatre castle palace monument historic tower exhibition convention_centre conference_centre toilets toilet roof gazebo sports club clubhouse casino fort ruins changing_rooms recreation lighthouse observation_tower tent canopy viewpoint amusement zoo aquarium fitness_centre'.split(): B[v] = LEI
for v in 'barn farm_auxiliary greenhouse cowshed sty stable shed poultry_house chicken_coop livestock granary conservatory slurry_tank pigsty livestock_shed henhouse hayloft boathouse stables greenhouses outbuilding fish_farm'.split(): B[v] = AGR

AMEN = {}
for v in 'school kindergarten college university childcare language_school music_school training research_institute prep_school dancing_school driving_school'.split(): AMEN[v] = EDU
for v in 'hospital clinic'.split(): AMEN[v] = HEA
for v in 'place_of_worship monastery crematorium grave_yard funeral_hall mortuary'.split(): AMEN[v] = REL
for v in 'townhall police fire_station courthouse prison public_building community_centre library embassy ranger_station'.split(): AMEN[v] = GOV
for v in 'marketplace food_court'.split(): AMEN[v] = COM
for v in 'bus_station ferry_terminal fuel parking vehicle_inspection car_rental taxi truck_stop'.split(): AMEN[v] = TRA
for v in 'theatre cinema arts_centre exhibition_centre conference_centre events_venue casino nightclub planetarium stadium swimming_pool'.split(): AMEN[v] = LEI
for v in 'restaurant cafe fast_food bar pub bank pharmacy doctors dentist veterinary post_office car_wash ice_cream internet_cafe coworking_space money_transfer bureau_de_change studio massage spa social_facility nursing_home payment_centre biergarten hookah_lounge stripclub'.split(): AMEN[v] = SHOP
LANDUSE = {'industrial': IND, 'commercial': COM, 'retail': COM, 'education': EDU, 'religious': REL, 'cemetery': REL, 'institutional': GOV, 'civic_admin': GOV, 'government': GOV,
           'military': MIL, 'residential': RES, 'railway': TRA, 'depot': IND, 'port': IND, 'landfill': IND, 'quarry': IND, 'greenhouse_horticulture': AGR,
           'recreation_ground': LEI, 'animal_keeping': AGR, 'garages': TRA, 'winter_sports': LEI, 'plant_nursery': AGR, 'salt_pond': AGR, 'aquaculture': AGR}
TOUR = {'hotel': HOT, 'motel': HOT, 'guest_house': HOT, 'hostel': HOT, 'resort': HOT, 'chalet': HOT, 'apartment': HOT, 'wilderness_hut': HOT, 'camp_site': HOT, 'caravan_site': HOT,
        'museum': LEI, 'zoo': LEI, 'theme_park': LEI, 'aquarium': LEI, 'gallery': LEI, 'attraction': LEI}
LEIS = {'stadium': LEI, 'sports_centre': LEI, 'golf_course': LEI, 'water_park': LEI, 'park': LEI, 'resort': HOT, 'sports_hall': LEI, 'fitness_centre': LEI, 'marina': LEI, 'horse_riding': LEI, 'swimming_pool': LEI, 'amusement_arcade': LEI, 'miniature_golf': LEI, 'track': LEI, 'pitch': LEI, 'nature_reserve': 0, 'garden': 0, 'playground': LEI, 'ice_rink': LEI, 'dance': LEI, 'bowling_alley': LEI}
BIGSHOP = {'mall', 'supermarket', 'department_store', 'wholesale', 'doityourself', 'hardware_store', 'car', 'furniture', 'trade', 'garden_centre', 'agrarian', 'building_materials', 'hypermarket', 'cash_and_carry', 'truck', 'motorcycle_dealer', 'boat', 'tractor'}

def use_of(t, is_building):
    """(class, tag) that the tags say, or (0, '')."""
    b = t.get('building')
    if is_building and b in B:
        # a POI key on the same building can say more than building=commercial; the class stays the building's
        return B[b], 'building=' + b
    for k, m in (('amenity', AMEN), ('tourism', TOUR), ('leisure', LEIS)):
        v = t.get(k)
        if v and m.get(v):
            return m[v], f'{k}={v}'
    v = t.get('shop')
    if v and v not in ('no', 'vacant'):
        return (COM if v in BIGSHOP else SHOP), 'shop=' + v
    v = t.get('healthcare')
    if v and v not in ('no',):
        return (HEA if v in ('hospital', 'clinic', 'centre', 'center') else SHOP), 'healthcare=' + v
    v = t.get('office')
    if v and v != 'no':
        return (GOV if v in ('government', 'administrative', 'diplomatic', 'military', 'subdistrict_administration') else OFF), 'office=' + v
    v = t.get('government')
    if v: return GOV, 'government=' + v
    v = t.get('aeroway')
    if v in ('aerodrome', 'terminal', 'hangar', 'heliport'): return TRA, 'aeroway=' + v
    v = t.get('railway')
    if v in ('station', 'halt', 'depot'): return TRA, 'railway=' + v
    if t.get('public_transport') == 'station': return TRA, 'public_transport=station'
    v = t.get('power')
    if v in ('plant', 'substation', 'generator'): return IND, 'power=' + v
    v = t.get('man_made')
    if v in ('works', 'wastewater_plant', 'water_works', 'storage_tank', 'silo', 'pumping_station', 'water_tower', 'gasometer', 'petroleum_well', 'kiln'): return IND, 'man_made=' + v
    v = t.get('industrial')
    if v: return IND, 'industrial=' + v
    v = t.get('craft')
    if v and v != 'no': return SHOP, 'craft=' + v
    v = t.get('historic')
    if v in ('temple', 'ruins', 'monument', 'archaeological_site', 'castle', 'fort', 'palace', 'wat', 'monastery', 'church', 'city_gate', 'memorial'): return LEI, 'historic=' + v
    v = t.get('military')
    if v in ('barracks', 'base', 'airfield', 'naval_base', 'office', 'training_area', 'range', 'checkpoint'): return MIL, 'military=' + v
    v = t.get('religion')
    if v and is_building: return REL, 'religion=' + v
    v = t.get('landuse')
    if v in LANDUSE: return LANDUSE[v], 'landuse=' + v
    if is_building and t.get('building:use') in ('residential', 'apartments', 'house'): return RES, 'building:use=' + t['building:use']
    if is_building and (t.get('residential') or t.get('building:flats')): return RES, 'residential'
    return 0, ''

KEYS = ('building', 'amenity', 'tourism', 'leisure', 'shop', 'healthcare', 'office', 'government', 'aeroway', 'railway', 'public_transport', 'power', 'man_made', 'industrial', 'craft', 'historic', 'military', 'landuse', 'religion')
t0 = time.time()
wkb = osmium.geom.WKBFactory()
land, bld, node = [], [], []
n_bld = n_yes = bad = 0
fp = osmium.FileProcessor(PBF).with_areas(osmium.filter.KeyFilter(*KEYS)).with_filter(osmium.filter.KeyFilter(*KEYS))
for o in fp:
    if o.is_node():
        t = {x.k: x.v for x in o.tags}
        c, tag = use_of(t, False)
        if c and c not in (RES, MIL) and o.location.valid():
            node.append((o.location.lon, o.location.lat, c, tag, t.get('name', '')[:60]))
        continue
    if not o.is_area():
        continue
    t = {x.k: x.v for x in o.tags}
    b = t.get('building')
    isb = bool(b) and b != 'no'
    if isb:
        n_bld += 1
    c, tag = use_of(t, isb)
    if not c:
        n_yes += isb
        continue
    try:
        g = wkb.create_multipolygon(o)
    except Exception:
        bad += 1
        continue
    pid = ('w' if o.from_way() else 'r') + str(o.orig_id())
    (bld if isb else land).append((g, c, tag, pid, t.get('name', '')[:60]))
    if (len(bld) + len(land)) % 200000 == 0:
        print(f'{time.time() - t0:.0f}s buildings {n_bld} (tagged use {len(bld)}) land {len(land)} nodes {len(node)}', flush=True)
print(f'{time.time() - t0:.0f}s read. buildings {n_bld}, no use tag {n_yes}, with use {len(bld)}, land {len(land)}, nodes {len(node)}, bad {bad}', flush=True)
def save(name, rows):
    tags = sorted({r[2] for r in rows}); ti = {v: i for i, v in enumerate(tags)}
    np.savez_compressed(f'{OUT}/{name}.npz', wkb=np.array([bytes.fromhex(r[0]) for r in rows], dtype=object), cls=np.array([r[1] for r in rows], np.int16),
                        tag=np.array([ti[r[2]] for r in rows], np.int32), tags=np.array(tags, dtype=object), pid=np.array([r[3] for r in rows], dtype=object), name=np.array([r[4] for r in rows], dtype=object))
save('land', land); save('building', bld)
tags = sorted({r[3] for r in node}); ti = {v: i for i, v in enumerate(tags)}
np.savez_compressed(f'{OUT}/node.npz', lon=np.array([r[0] for r in node]), lat=np.array([r[1] for r in node]), cls=np.array([r[2] for r in node], np.int16),
                    tag=np.array([ti[r[3]] for r in node], np.int32), tags=np.array(tags, dtype=object), name=np.array([r[4] for r in node], dtype=object))
json.dump({'pbf': PBF.split('/')[-1], 'buildings': n_bld, 'buildings_no_use': n_yes, 'buildings_use': len(bld), 'land': len(land), 'nodes': len(node), 'bad': bad}, open(f'{OUT}/extract.json', 'w'))
print(f'{time.time() - t0:.0f}s saved', flush=True)
