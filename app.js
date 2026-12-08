const $=id=>document.getElementById(id);
const palette=['#ffffb2','#fed976','#feb24c','#fd8d3c','#f03b20','#bd0026'];
const words={en:{categoryLabel:'DATA EXPLORER',categoryTitle:'Category',indicatorLabel:'Indicator',yearLabel:'Year',sectionTitle:'Selected area',downloadTitle:'Download data',sourceTitle:'Source and methodology',empty:'Select an area on the map.',missing:'No data',csv:'Selected indicator CSV',all:'All indicators CSV',long:'Historical CSV',geo:'Current boundary GeoJSON',gpkg:'GeoPackage',meta:'Metadata',section:'Census section',municipality:'Municipality',boundary:'Boundary year',loading:'Loading…',unit:'Indicator value',noYears:'No indicators with available boundaries.'},es:{categoryLabel:'EXPLORADOR DE DATOS',categoryTitle:'Categoría',indicatorLabel:'Indicador',yearLabel:'Año',sectionTitle:'Área seleccionada',downloadTitle:'Descargar datos',sourceTitle:'Fuente y metodología',empty:'Seleccione un área en el mapa.',missing:'Sin datos',csv:'CSV del indicador',all:'CSV de todos los indicadores',long:'CSV histórico',geo:'Límites GeoJSON',gpkg:'GeoPackage',meta:'Metadatos',section:'Sección censal',municipality:'Municipio',boundary:'Año de límites',loading:'Cargando…',unit:'Valor del indicador',noYears:'No hay indicadores con límites disponibles.'}};
let language='en',catalog=[],metadata,indicator,series,geometry,selected=null,chart=null,map,popup,activeLayer,revision=0,catRevision=0,ready=false;
const cache=new Map();
const t=k=>words[language][k];
let translations={categories:{},datasets:{},indicators:{}};
const label=i=>{
  if(i.geographic_level==='station') return i.network+' — '+(i['name_'+language]||i.name_en);
  const original=i.name_es;
  const ds=i.dataset||metadata?.dataset_id;
  const entry=translations.indicators[ds]?.[original];
  return entry?.[language]||i['display_'+language]||i['name_'+language]||original||i.name_en||i.id;
};
const categoryName=i=>translations.categories[i.id]?.[language]||i['name_'+language]||i.id;
const datasetName=g=>translations.datasets[g]?.[language]||g.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
const numeric=v=>typeof v==='number'&&Number.isFinite(v);
const fmt=v=>numeric(v)?new Intl.NumberFormat(language,{maximumFractionDigits:2}).format(v):t('missing');
const year=()=>indicator?.years[Number($('year').value)];
const value=(id,y)=>series?.values?.[id]?.[String(y)]??null;
const unit=()=>indicator?.['unit_'+language]||indicator?.unit||'';
const upctMode=()=>metadata?.dataset_id==='upct'&&!stationMode();
const vegetationMode=()=>metadata?.dataset_id==='marine_vegetation';
const waterMode=()=>metadata?.dataset_id==='water';
const electionMode=()=>metadata?.dataset_id==='elections';
const timeLabel=y=>upctMode()?(indicator?.geometry_by_year?.[y]?.timestamp||String(y)).replace('T',' ').replace(/\.0+$/,''):waterMode()&&y==='reference'?(language==='en'?'Reference layer':'Capa de referencia'):electionMode()&&/^\d{4}_\d{2}$/.test(String(y))?new Intl.DateTimeFormat(language,{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(Number(y.slice(0,4)),Number(y.slice(5))-1,1))):String(y);
const timeHeading=()=>{$('yearLabel').textContent=metadata?.dataset_id==='tourism'?(language==='en'?'Reference period':'Período de referencia'):upctMode()?(language==='en'?'Observation date':'Fecha de observación'):waterMode()?(language==='en'?'Reference period':'Período de referencia'):electionMode()?(language==='en'?'Election':'Elección'):t('yearLabel');};
const isRent=()=>metadata?.dataset_id==='rent';
const key=()=>({municipality:'cumun',census_district:'district_id',building:'atlas_building_id',land_polygon:'polygon_id',water_feature:'atlas_water_id',vegetation_polygon:'atlas_vegetation_id'}[indicator?.geographic_level]||'cusec');
const levelLabel=()=>vegetationMode()?(language==='en'?'Vegetation polygon':'Polígono de vegetación'):upctMode()?(language==='en'?'Grid cell':'Celda de la malla'):waterMode()?(language==='en'?'Water feature':'Elemento hídrico'):key()==='polygon_id'?(language==='en'?'Land polygon':'Polígono de suelo'):key()==='district_id'?(language==='en'?'Census district':'Distrito censal'):key()==='atlas_building_id'?(language==='en'?'Building':'Edificio'):t(key()==='cumun'?'municipality':'section');
const formattedValue=v=>indicator?.classes?.find(c=>c.value===v)?.[language]||(typeof v==='string'&&v?v:fmt(v));
const isBuildings=()=>metadata?.dataset_id==='buildings';
async function get(path){if(!cache.has(path)){const p=fetch('data/'+path,{cache:'no-store'}).then(async r=>{if(!r.ok)throw Error(`${path}: HTTP ${r.status}`);try{return await r.json()}catch(e){throw Error(`${path}: ${e.message}`)}});cache.set(path,p);p.catch(()=>cache.delete(path));}return cache.get(path)}
const tileMode=()=>metadata?.dataset_id==='land_cover';
let tileSelection=null, tileSignature='';
function removeTiles(){if(!ready)return;for(const id of ['land-selected','land-outline','land-fill'])if(map.getLayer(id))map.removeLayer(id);if(map.getSource('land-tiles'))map.removeSource('land-tiles');tileSignature='';}
function landColor(){const v=['get',indicator.id],{min:lo,max:hi}=indicator.color_scale;if(indicator.classes){const pairs=indicator.classes.flatMap(c=>[String(c.value),c.color]);return pairs.length?['match',['to-string',v],...pairs,'#d9d9d9']:'#d9d9d9';}const stops=palette.slice(1).flatMap((c,i)=>[lo+(hi-lo||1)*(i+1)/palette.length,c]);return ['case',['==',['typeof',v],'number'],['step',['number',v,lo],palette[0],...stops],'#d9d9d9'];}
function renderTiles(){if(!ready||!activeLayer?.tiles)return;const a=activeLayer.tiles;const sig=a.template;if(tileSignature!==sig){removeTiles();map.getSource('atlas').setData({type:'FeatureCollection',features:[]});const url=new URL('data/'+a.template,document.baseURI).href.replace(/%7B/gi,'{').replace(/%7D/gi,'}');map.addSource('land-tiles',{type:'vector',tiles:[url],minzoom:a.minzoom,maxzoom:a.maxzoom,bounds:activeLayer.bounds,promoteId:'polygon_id'});const base={source:'land-tiles','source-layer':a.source_layer};map.addLayer({id:'land-fill',type:'fill',...base,paint:{'fill-color':landColor(),'fill-opacity':0.8}});map.addLayer({id:'land-outline',type:'line',...base,minzoom:13,paint:{'line-color':'#51625e','line-width':0.3,'line-opacity':0.5}});map.addLayer({id:'land-selected',type:'line',...base,filter:['==',['get','polygon_id'],''],paint:{'line-color':'#123b40','line-width':3}});tileSignature=sig;}else map.setPaintProperty('land-fill','fill-color',landColor());map.setFilter('land-selected',['==',['get','polygon_id'],selected||'']);}

function status(msg='',error=false){$('status').textContent=msg;$('status').className=error?'error':'';}
function fail(e){status(e.message,true);console.error(e)}
function options(el,items,selectedValue){el.replaceChildren();for(const item of items){const o=document.createElement('option');o.value=item.id;o.textContent=categoryName(item);el.append(o)}if(items.some(i=>i.id===selectedValue))el.value=selectedValue;}
function fillIndicators(keep){const groups=new Map();$('indicator').replaceChildren();for(const i of metadata.indicators.filter(i=>i.years.length).sort((a,b)=>metadata.dataset_id==='monitoring'?Number(b.network==='UPCT')-Number(a.network==='UPCT'):0)){const g=i.dataset||metadata.dataset_id;if(!groups.has(g)){const opt=document.createElement('optgroup');opt.label=datasetName(g);groups.set(g,opt);$('indicator').append(opt)}const o=document.createElement('option');o.value=i.id;o.textContent=label(i)+(i.geographic_level==='municipality'?' · '+t('municipality'):'');groups.get(g).append(o)}if(keep&&metadata.indicators.some(i=>i.id===keep))$('indicator').value=keep;}
function clearSelection(){upctSelection=null;waterSelection=null;selected=null;tileSelection=null;renderSelection();if(ready){map.setFilter('selected',['==',['get','atlas_id'],'']);if(map.getLayer('land-selected'))map.setFilter('land-selected',['==',['get','polygon_id'],'']);}}
function setLanguage(){document.documentElement.lang=language;$('lang').textContent=language==='en'?'Español':'English';for(const id of ['categoryLabel','categoryTitle','indicatorLabel','yearLabel','sectionTitle','downloadTitle','sourceTitle'])$(id).textContent=t(id);options($('category'),catalog,$('category').value);timeHeading();if(metadata){fillIndicators(indicator?.id);if(geometry&&indicator)render();else renderSelection();}}
async function changeCategory(){const cr=++catRevision;++revision;status(t('loading'));clearSelection();indicator=null;series=null;geometry=null;activeLayer=null;$('indicator').replaceChildren();$('year').disabled=true;clearMap();const item=catalog.find(x=>x.id===$('category').value);try{const m=await get(item.metadata);if(cr!==catRevision)return;metadata=m;timeHeading();fillIndicators();if(!$('indicator').value){status(t('noYears'));return;}await changeIndicator();}catch(e){if(cr===catRevision)fail(e)}}
function clearMap(){removeStation();removeUpct();$('upctControls').hidden=true;removeWater();if(popup)popup.remove();removeTiles();if(ready)map.getSource('atlas').setData({type:'FeatureCollection',features:[]});$('legend').replaceChildren();$('downloads').replaceChildren();$('notes').textContent='';$('source').textContent='';$('yearValue').textContent='';}
async function changeIndicator(){const r=++revision;const oldYear=year();const oldTimestamp=upctMode()?indicator?.geometry_by_year?.[oldYear]?.timestamp:null;const oldKey=key();indicator=metadata.indicators.find(i=>i.id===$('indicator').value);if(!indicator)return;if(oldKey!==key())clearSelection();geometry=null;series=null;activeLayer=null;clearMap();status(t('loading'));$('year').disabled=true;const ys=indicator.years;$('year').max=ys.length-1;const matchingDate=upctMode()?ys.find(y=>indicator.geometry_by_year[y].timestamp===oldTimestamp):null;$('year').value=upctMode()?(matchingDate?ys.indexOf(matchingDate):ys.indexOf(indicator.default_year??ys.at(-1))):ys.includes(oldYear)?ys.indexOf(oldYear):ys.indexOf(indicator.default_year??ys.at(-1));try{if(stationMode()){await loadStation(r);return;}if(upctMode())setUpctControls(true);const data=(tileMode()||waterMode()||upctMode()||vegetationMode())?{}:isRent()?(await get('rent/'+metadata.files.timeseries))[indicator.id]:await get(indicator.timeseries);if(r!==revision)return;series=data;await changeYear();}catch(e){if(r===revision)fail(e)}}
async function changeYear(){if(stationMode()&&stationData){const periods=Object.keys(stationPeriodData()).sort();$('stationPeriod').value=periods[Number($('year').value)];renderStation();return;}const r=++revision;if(!indicator||!series)return;const y=year();$('yearValue').textContent=timeLabel(y);status(t('loading'));const layer=isRent()?{geojson:'rent/'+metadata.files.geometry,gpkg:metadata.files.geopackage?'rent/'+metadata.files.geopackage:null,boundary_year:metadata.geography.boundary_year,bounds:metadata.geography.bounds}:indicator.geometry_by_year[String(y)];if(!layer){clearMap();status(t('noYears'),true);return;}try{if(upctMode()){await loadUpct(layer,r);return;}if(tileMode()){if(!layer.tiles)throw Error('Land tiles not generated. Run export_land_tiles.py first.');clearSelection();geometry={type:'tiled',features:[]};activeLayer=layer;$('year').disabled=false;render();status();return;}const g=await get(layer.geojson);if(waterMode())cache.delete(layer.geojson);if(r!==revision)return;geometry=g;activeLayer=layer;if(metadata?.dataset_id==='tourism'&&ready&&layer.bounds?.length===4&&(!map.getBounds().contains(layer.bounds.slice(0,2))||!map.getBounds().contains(layer.bounds.slice(2,4)))){const b=layer.bounds;map.fitBounds([[b[0],b[1]],[b[2],b[3]]],{padding:30,duration:0});}if(vegetationMode()){selected=null;series={values:Object.fromEntries(g.features.map(f=>[String(f.properties.atlas_vegetation_id),{[String(y)]:f.properties.atlas_community}]))};if(ready&&layer.bounds?.length===4){const b=layer.bounds;map.fitBounds([[b[0],b[1]],[b[2],b[3]]],{padding:30,duration:0});}}if(waterMode()){selected=null;waterSelection=null;}if(isBuildings()&&ready&&key()==='atlas_building_id'&&map.getZoom()<11){const b=layer.bounds;if(b?.length===4)map.fitBounds([[b[0],b[1]],[b[2],b[3]]],{padding:30,duration:0});}if(selected&&!geometry.features.some(f=>String(f.properties[key()])===selected))selected=null;$('year').disabled=waterMode();render();status();}catch(e){if(r===revision){geometry=null;clearMap();if(upctMode()){setUpctControls(true);$('year').disabled=false;}fail(e)}}}
function render(){if(!geometry||!indicator||!series)return;if(stationMode()){renderStation();return;}if(upctMode()){renderUpct();return;}if(waterMode()){renderWater();return;}const y=year(),{min:lo,max:hi}=indicator.color_scale;if(tileMode()){renderTiles();}else{const features=geometry.features.map(f=>{const id=String(f.properties[key()]);const v=value(id,y);const bin=numeric(v)&&numeric(lo)&&numeric(hi)?Math.max(0,Math.min(palette.length-1,Math.floor((v-lo)/(hi-lo||1)*palette.length))):-1;return {...f,properties:{...f.properties,atlas_id:id,atlas_value:v,fill:indicator.classes?(indicator.classes.find(c=>c.value===v)?.color||'#d9d9d9'):(bin<0?'#d9d9d9':palette[bin])}}});if(ready){map.getSource('atlas').setData({...geometry,features});map.setFilter('selected',['==',['get','atlas_id'],selected||'']);}} $('yearValue').textContent=timeLabel(y);$('sectionTitle').textContent=levelLabel();$('legend').replaceChildren();const p=document.createElement('p');p.textContent=unit()||t('unit');$('legend').append(p);const ramp=document.createElement('div');ramp.className='ramp';ramp.style.background=`linear-gradient(to right,${palette.join(',')})`;$('legend').append(ramp);const labels=document.createElement('div');labels.className='legendlabels';for(const v of [lo,hi]){const s=document.createElement('span');s.textContent=fmt(v);labels.append(s)}$('legend').append(labels);if(indicator.classes){ramp.remove();labels.remove();for(const c of indicator.classes){const line=document.createElement('p');const swatch=document.createElement('span');swatch.style.cssText='display:inline-block;width:14px;height:12px;margin-right:6px;background:'+c.color;line.append(swatch,document.createTextNode(c[language]||String(c.value)));$('legend').append(line);}}const m=document.createElement('p');m.innerHTML='<span class="missing"></span>';m.append(t('missing'));$('legend').append(m);$('source').replaceChildren(document.createTextNode(metadata.source.name));if(indicator.source_url){const a=document.createElement('a');a.href=indicator.source_url;a.target='_blank';a.rel='noopener';a.textContent=electionMode()?' · Mapa Electoral':' · INE '+indicator.table_id;$('source').append(a)}$('notes').textContent=(vegetationMode()?'':`${t('boundary')}: ${activeLayer.boundary_year}. `)+(indicator['notes_'+language]|| (isRent()?(language==='en'?'All rental years use fixed boundaries.':'Todos los años utilizan límites fijos.'):(language==='en'?'Historical boundary assignment follows the notebook convention; check each table’s geographic reference date. Same-code historical charts are not boundary-harmonized.':'La asignación histórica sigue el criterio del cuaderno; consulte la referencia geográfica de cada tabla. Las series por código no están armonizadas.')));if(vegetationMode()){const a=document.createElement('a');a.href=metadata.source.url;a.target='_blank';a.rel='noopener';a.textContent=' · IEO';$('source').append(a);}renderDetailedDocumentation();renderSelection();downloads();}
function renderSelection(){if(stationMode()){stationSelection();return;}if(upctMode()){renderUpctSelection();return;}if(waterMode()){renderWaterSelection();return;}const p=$('selection');p.replaceChildren();if(chart){chart.destroy();chart=null}if(!selected||!geometry||!indicator||!series){p.textContent=t('empty');return;}const f=tileMode()?{properties:tileSelection||{}}:geometry.features.find(f=>String(f.properties[key()])===selected);const v=tileMode()?tileSelection?.[indicator.id]:value(selected,year());p.append(document.createTextNode(`${f?.properties.municipality_name||''} · ${selected}`),document.createElement('br'));const big=document.createElement('span');big.className='value';big.textContent=formattedValue(v)+(numeric(v)&&unit()?' '+unit():'');p.append(big);if(vegetationMode()){p.append(document.createElement('br'),document.createTextNode((language==='en'?'Clipped area: ':'Superficie recortada: ')+fmt(f?.properties.atlas_area_ha)+' ha'));return;}if(typeof Chart!=='undefined'&&!tileMode()&&indicator.years.length>1&&!indicator.classes)chart=new Chart($('history'),{type:'line',data:{labels:indicator.years.map(timeLabel),datasets:[{label:label(indicator),data:indicator.years.map(y=>value(selected,y)),borderColor:'#217b80',spanGaps:false,tension:0.1}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{y:{title:{display:!!unit(),text:unit()}}}}});}
function downloads(){const f=metadata.files;const list=isRent()?[[t('csv'),indicator.downloads?.csv&&'rent/'+indicator.downloads.csv],[t('all'),f.all_indicators&&'rent/'+f.all_indicators],[t('long'),f.long_data&&'rent/'+f.long_data],[t('geo'),activeLayer.geojson],[t('gpkg'),activeLayer.gpkg],[t('meta'),'rent/metadata.json']]:[[t('csv'),vegetationMode()?activeLayer.csv:indicator.downloads.csv],[t('all'),f.all_indicators],[t('geo'),activeLayer.geojson],[t('gpkg'),activeLayer.gpkg],[t('meta'),`${metadata.dataset_id}/metadata.json`]];if(vegetationMode()){list[1][0]=language==='en'?'Area by community CSV':'CSV de superficie por comunidad';list[2][0]=language==='en'?'Display GeoJSON':'GeoJSON de visualización';list.push([language==='en'?'Coverage report':'Informe de cobertura','marine_vegetation/coverage.csv']);}if(metadata.dataset_id==='tourism')list.push([language==='en'?'Coverage report':'Informe de cobertura','tourism/coverage.csv']);if(metadata.dataset_id==='tourism')list.push([language==='en'?'Original INE GeoPackage':'GeoPackage original del INE',activeLayer.original_gpkg],[language==='en'?'All original INE attributes CSV':'CSV de atributos originales del INE','tourism/downloads/all_original_ine_attributes.csv'],[language==='en'?'Historical join audit':'Auditoría de uniones históricas','tourism/historical_join_audit.csv'],[language==='en'?'Unmatched census sections':'Secciones censales sin correspondencia','tourism/unmatched_census_sections.csv']);if(metadata.dataset_id==='businesses')list.push([language==='en'?"Coverage audit":"Auditoría de cobertura","businesses/coverage.csv"],[language==='en'?"Original establishments CSV":"CSV original de establecimientos","businesses/downloads/original_historical_establishments.csv"],[language==='en'?"Original DIRCE CSV":"CSV original de DIRCE","businesses/downloads/original_dirce.csv"],[language==='en'?"Original historical sectors CSV":"CSV original de sectores históricos","businesses/downloads/original_historical_sectors.csv"]);if(metadata.dataset_id==='land_cover'){list.push([language==='en'?'Coverage report':'Informe de cobertura','land_cover/coverage.json'],[language==='en'?'Bilingual SIOSE classifications':'Clasificaciones bilingües de SIOSE','land_cover/siose_bilingual_classifications.csv'],[language==='en'?'Bilingual SIGPAC classifications':'Clasificaciones bilingües de SIGPAC','land_cover/sigpac_bilingual_classifications.csv']);for(const path of metadata.archives_by_year?.[String(year())]||[])list.push([path.split('/').at(-1),path]);}if(isBuildings()){list.push([language==='en'?'All building attributes CSV':'CSV de atributos de edificios',f.attributes],[language==='en'?'Complete building stock GeoPackage':'GeoPackage de todos los edificios',f.full_stock],[language==='en'?'Coverage report':'Informe de cobertura','buildings/coverage.json']);} $('downloads').replaceChildren();for(const [name,path] of list){if(!path)continue;const a=document.createElement('a');a.href='data/'+path;a.download='';a.textContent=name;$('downloads').append(a)}}

let waterSelection=null,waterSignature=null;
const waterLayers=['water-point','water-line','water-outline','water-fill'];
const waterColors={groundwater:'#377eb8',surface:'#228bb5',infrastructure:'#6251a5',network:'#2166ac',demand:'#b28b35',planning:'#6c8394',pressure:'#cb5625',protected:'#32854b'};
function removeWater(){if(!ready)return;for(const id of waterLayers)if(map.getLayer(id))map.removeLayer(id);if(map.getSource('water'))map.removeSource('water');waterSignature=null;}
function waterFeature(e){if(!ready||!map.getSource('water'))return null;const layers=waterLayers.filter(id=>map.getLayer(id));return layers.length?map.queryRenderedFeatures(e.point,{layers})[0]:null;}
function selectWater(e){const f=waterFeature(e);if(!f)return;waterSelection=f.properties;selected=String(f.properties.atlas_water_id);renderWaterSelection();}
function hoverWater(e){const f=waterFeature(e);if(!f){map.getCanvas().style.cursor='';popup?.remove();return;}map.getCanvas().style.cursor='pointer';popup.setLngLat(e.lngLat).setText(label(indicator)+' · '+(f.properties.NOMBRE||f.properties.Nombre||f.properties.nombre||f.properties.NAME||f.properties.atlas_water_id)).addTo(map);}
function renderWaterSelection(){const p=$('selection');p.replaceChildren();if(chart){chart.destroy();chart=null;}if(!waterSelection){p.textContent=language==='en'?'Select a feature on the map.':'Seleccione un elemento en el mapa.';return;}const d=document.createElement('dl');for(const [k,v] of Object.entries(waterSelection)){if(k==='atlas_water_id')continue;const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dt.style.fontWeight='600';dd.style.margin='0 0 5px';dd.style.overflowWrap='anywhere';dd.textContent=v===null||v===undefined||v===''?t('missing'):typeof v==='object'?JSON.stringify(v):String(v);d.append(dt,dd);}p.append(d);}
function renderWater(){const color=waterColors[indicator.dataset.replace('water_','')]||'#2171a5';if(ready&&waterSignature!==activeLayer.geojson){removeWater();removeTiles();map.getSource('atlas').setData({type:'FeatureCollection',features:[]});map.addSource('water',{type:'geojson',data:geometry});const base={source:'water'};map.addLayer({id:'water-fill',type:'fill',...base,filter:['==',['geometry-type'],'Polygon'],paint:{'fill-color':color,'fill-opacity':0.35}});map.addLayer({id:'water-outline',type:'line',...base,filter:['==',['geometry-type'],'Polygon'],paint:{'line-color':color,'line-width':1.4}});map.addLayer({id:'water-line',type:'line',...base,filter:['==',['geometry-type'],'LineString'],paint:{'line-color':color,'line-width':2}});map.addLayer({id:'water-point',type:'circle',...base,filter:['==',['geometry-type'],'Point'],paint:{'circle-color':color,'circle-radius':5,'circle-stroke-color':'#ffffff','circle-stroke-width':1}});waterSignature=activeLayer.geojson;const b=activeLayer.bounds;if(b?.length===4&&(!map.getBounds().contains([b[0],b[1]])||!map.getBounds().contains([b[2],b[3]])))map.fitBounds([[b[0],b[1]],[b[2],b[3]]],{padding:30,duration:0});}
$('yearValue').textContent=timeLabel(year());$('year').disabled=true;$('sectionTitle').textContent=levelLabel();$('legend').replaceChildren();const kinds={point:['Point features','Elementos puntuales'],line:['Linear features','Elementos lineales'],polygon:['Area features','Elementos de superficie']};for(const kind of activeLayer.geometry_types||[]){const row=document.createElement('p'),sw=document.createElement('span');sw.style.cssText='display:inline-block;width:15px;height:'+(kind==='line'?'3px':'12px')+';margin-right:6px;background:'+color+';border-radius:'+(kind==='point'?'50%':'0');row.append(sw,document.createTextNode(kinds[kind]?.[language==='en'?0:1]||kind));$('legend').append(row);}const count=document.createElement('p');count.textContent=(language==='en'?'Source features in extent: ':'Elementos de origen en la ventana: ')+fmt(indicator.feature_count);$('legend').append(count);$('source').replaceChildren(document.createTextNode(metadata.source.name+' · '));const a=document.createElement('a');a.href=indicator.source_url;a.target='_blank';a.rel='noopener';a.textContent=language==='en'?'CHS cartography':'Cartografía CHS';$('source').append(a);$('notes').textContent=indicator['notes_'+language]+' '+indicator.source_file;renderWaterDocumentation();renderWaterSelection();$('downloads').replaceChildren();for(const [name,path] of [[language==='en'?'Feature attributes CSV':'CSV de atributos',indicator.downloads.csv],[language==='en'?'Display GeoJSON':'GeoJSON de visualización',activeLayer.geojson],[t('gpkg'),activeLayer.gpkg],[t('meta'),'water/metadata.json'],[language==='en'?'Layer inventory CSV':'Inventario de capas CSV','water/coverage.csv']]){const link=document.createElement('a');link.href='data/'+path;link.download='';link.textContent=name;$('downloads').append(link);}}

async function init(){try{
const response=await fetch('translations.json',{cache:'no-store'});
if(!response.ok)throw Error('translations.json: HTTP '+response.status);
translations=await response.json();
document.documentElement.dataset.atlasVersion='bilingual-upct-v1';
catalog=[{id:'rent',name_en:'Housing / Rent',name_es:'Vivienda / Alquiler',metadata:'rent/metadata.json'}];try{catalog.push(...await get('catalog.json'))}catch(e){console.warn('Optional census catalog not loaded',e)}options($('category'),catalog);map=new maplibregl.Map({container:'map',style:{version:8,sources:{osm:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,maxzoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}},layers:[{id:'osm',type:'raster',source:'osm'}]},center:[-0.88,37.7],zoom:10});map.addControl(new maplibregl.NavigationControl());map.on('load',()=>{map.addSource('atlas',{type:'geojson',data:{type:'FeatureCollection',features:[]},promoteId:'atlas_id'});map.addLayer({id:'atlas-fill',type:'fill',source:'atlas',paint:{'fill-color':['coalesce',['get','fill'],'#d9d9d9'],'fill-opacity':0.77}});map.addLayer({id:'atlas-outline',type:'line',source:'atlas',paint:{'line-color':'#51625e','line-width':0.65}});map.addLayer({id:'selected',type:'line',source:'atlas',filter:['==',['get','atlas_id'],''],paint:{'line-color':'#123b40','line-width':3}});ready=true;popup=new maplibregl.Popup({closeButton:false,closeOnClick:false});map.on('click','atlas-fill',e=>{if(!geometry)return;selected=String(e.features[0].properties.atlas_id);map.setFilter('selected',['==',['get','atlas_id'],selected]);renderSelection()});map.on('mousemove','atlas-fill',e=>{map.getCanvas().style.cursor='pointer';const f=e.features[0];popup.setLngLat(e.lngLat).setText(`${f.properties.municipality_name||''} · ${f.properties.atlas_id}: ${formattedValue(f.properties.atlas_value)}`).addTo(map)});map.on('mouseleave','atlas-fill',()=>{map.getCanvas().style.cursor='';popup.remove()});map.on('click',e=>{if(stationMode()){stationClick(e);return;}if(upctMode()){selectUpct(e);return;}if(waterMode()){selectWater(e);return;}if(!tileMode()||!map.getLayer('land-fill'))return;const f=map.queryRenderedFeatures(e.point,{layers:['land-fill']})[0];if(!f)return;tileSelection=f.properties;selected=String(f.properties.polygon_id);map.setFilter('land-selected',['==',['get','polygon_id'],selected]);renderSelection();});map.on('mousemove',e=>{if(stationMode()){stationHover(e);return;}if(upctMode()){hoverUpct(e);return;}if(waterMode()){hoverWater(e);return;}if(!tileMode()||!map.getLayer('land-fill'))return;const f=map.queryRenderedFeatures(e.point,{layers:['land-fill']})[0];if(!f){map.getCanvas().style.cursor='';popup.remove();return;}map.getCanvas().style.cursor='pointer';popup.setLngLat(e.lngLat).setText(`${f.properties.polygon_id}: ${formattedValue(f.properties[indicator.id])}`).addTo(map);});map.on('error',e=>{if(tileMode()&&e.sourceId==='land-tiles'&&e.error?.status!==404)console.warn('Land tile loading:',e.error);});if(geometry){render();const b=activeLayer.bounds;if(b?.length===4)map.fitBounds([[b[0],b[1]],[b[2],b[3]]],{padding:30,duration:0});}});$('category').addEventListener('change',changeCategory);$('indicator').addEventListener('change',changeIndicator);$('year').addEventListener('input',changeYear);$('upctDepth').addEventListener('change',changeYear);$('upctDate').addEventListener('change',()=>{$('year').value=indicator.years.indexOf($('upctDate').value);changeYear();});for(const id of ['stationAgg','stationDepth','stationPeriod'])$(id).addEventListener('change',()=>renderStation());$('stationPick').addEventListener('change',()=>{stationSelected=$('stationPick').value;stationSelection();});$('lang').addEventListener('click',()=>{language=language==='en'?'es':'en';setLanguage()});await changeCategory();if(ready&&activeLayer?.bounds){const b=activeLayer.bounds;map.fitBounds([[b[0],b[1]],[b[2],b[3]]],{padding:30,duration:0});}}catch(e){fail(e)}}

let upctData=null,upctSelection=null,upctSignature='',upctBoundsSignature='';
const upctPalette=['#440154','#414487','#2a788e','#22a884','#7ad151','#fde725'];
const signedPalette=['#2166ac','#67a9cf','#d1e5f0','#fddbc7','#ef8a62','#b2182b'];
const mercY=lat=>Math.asinh(Math.tan(lat*Math.PI/180));
const invY=y=>Math.atan(Math.sinh(y))*180/Math.PI;
function removeUpct(){upctData=null;upctSelection=null;upctSignature='';upctBoundsSignature='';if(!ready)return;for(const id of ['upct-arrows','upct-raster'])if(map.getLayer(id))map.removeLayer(id);for(const id of ['upct-arrows','upct-image'])if(map.getSource(id))map.removeSource(id);}
function setUpctControls(reset=false){const d=$('upctDepth'),dates=$('upctDate');$('upctControls').hidden=false;$('upctDepthLabel').textContent=language==='en'?'Depth / model level':'Profundidad / nivel del modelo';$('upctDateLabel').textContent=language==='en'?'Choose observation':'Elegir observación';const old=reset?String(indicator.default_depth??0):d.value;d.replaceChildren();indicator.depths.forEach((v,i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=v[language];d.append(o);});d.value=old;d.disabled=indicator.depths.length===1;dates.replaceChildren();for(const y of indicator.years){const o=document.createElement('option');o.value=y;o.textContent=timeLabel(y);dates.append(o);}dates.value=year();}
async function loadUpct(layer,r){const k=Number($('upctDepth').value||0),path=layer.frames[k];if(!path)throw Error('Missing observation frame');$('upctDate').value=year();upctSelection=null;upctData=null;renderUpctSelection();if(ready&&map.getLayer('upct-raster'))map.setLayoutProperty('upct-raster','visibility','none');if(ready&&map.getLayer('upct-arrows'))map.setLayoutProperty('upct-arrows','visibility','none');const res=await fetch('data/'+path);if(!res.ok)throw Error(path+': HTTP '+res.status);if(!globalThis.DecompressionStream)throw Error('This browser does not support gzip decompression. Use current Chrome or Edge.');const raw=await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();if(r!==revision)return;const g=indicator.grid;if(raw.byteLength!==4*g.width*g.height*g.bands)throw Error('Unexpected grid byte length: '+path);upctData=new Float32Array(raw);activeLayer=layer;geometry={type:'raster',features:[]};$('year').disabled=indicator.years.length<2;render();status();}
function upctColor(v,pal,lo,hi){const j=Math.min(pal.length-1,Math.max(0,Math.floor((v-lo)/(hi-lo||1)*pal.length)));return parseInt(pal[j].slice(1),16);}
function upctImage(pal){const {width:w,height:h}=indicator.grid,{min:lo,max:hi}=indicator.color_scale;const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d'),img=ctx.createImageData(w,h);for(let i=0;i<w*h;i++){const v=upctData[i];if(!Number.isFinite(v))continue;const rgb=upctColor(v,pal,lo,hi);img.data[i*4]=rgb>>16;img.data[i*4+1]=(rgb>>8)&255;img.data[i*4+2]=rgb&255;img.data[i*4+3]=255;}ctx.putImageData(img,0,0);return c.toDataURL('image/png');}
function upctArrows(){const {width:w,height:h,bands}=indicator.grid;const features=[];if(bands!==3)return {type:'FeatureCollection',features};const [west,south,east,north]=activeLayer.bounds, ymax=mercY(north),ymin=mercY(south),dx=(east-west)*Math.PI/180/w,dy=(ymax-ymin)/h,step=Math.max(6,Math.round(Math.max(w,h)/22)),size=step*Math.min(dx,dy)*.7,hi=indicator.color_scale.max;const xy=(x,y)=>[x*180/Math.PI,invY(y)];for(let j=Math.floor(step/2);j<h;j+=step)for(let i=Math.floor(step/2);i<w;i+=step){const ix=j*w+i,a=upctData[ix+w*h],b=upctData[ix+2*w*h],mag=Math.hypot(a,b);if(!Number.isFinite(mag)||mag<=hi*.005)continue;const x=west*Math.PI/180+(i+.5)*dx,y=ymax-(j+.5)*dy,l=size*Math.min(1,mag/hi),ex=a/mag,ey=b/mag,tx=x+ex*l,ty=y+ey*l;const p=xy(x,y),q=xy(tx,ty),left=xy(tx-l*.3*ex-l*.17*ey,ty-l*.3*ey+l*.17*ex),right=xy(tx-l*.3*ex+l*.17*ey,ty-l*.3*ey-l*.17*ex);features.push({type:'Feature',properties:{},geometry:{type:'MultiLineString',coordinates:[[p,q],[left,q,right]]}});}return {type:'FeatureCollection',features};}
function renderUpct(){if(!upctData||!activeLayer)return;setUpctControls();const pal=indicator.color_scale.min<0&&indicator.color_scale.max>0?signedPalette:upctPalette;const b=activeLayer.bounds,[w,s,e,n]=b,coords=[[w,n],[e,n],[e,s],[w,s]];const sig=indicator.id+':'+year()+':'+$('upctDepth').value;if(ready&&upctSignature!==sig){const url=upctImage(pal);if(map.getSource('upct-image'))map.getSource('upct-image').updateImage({url,coordinates:coords});else{map.addSource('upct-image',{type:'image',url,coordinates:coords});map.addLayer({id:'upct-raster',type:'raster',source:'upct-image',paint:{'raster-opacity':0.9,'raster-resampling':'nearest','raster-fade-duration':0}});}map.setLayoutProperty('upct-raster','visibility','visible');const arrows=upctArrows();if(map.getSource('upct-arrows'))map.getSource('upct-arrows').setData(arrows);else{map.addSource('upct-arrows',{type:'geojson',data:arrows});map.addLayer({id:'upct-arrows',type:'line',source:'upct-arrows',paint:{'line-color':'#ffffff','line-width':1.6,'line-opacity':0.95}});}map.setLayoutProperty('upct-arrows','visibility',indicator.grid.bands===3?'visible':'none');upctSignature=sig;if(upctBoundsSignature!==indicator.id){map.fitBounds([[w,s],[e,n]],{padding:30,duration:0,maxZoom:14});upctBoundsSignature=indicator.id;}}
$('yearValue').textContent=timeLabel(year());$('sectionTitle').textContent=levelLabel();$('legend').replaceChildren();const p=document.createElement('p');p.textContent=unit()||t('unit');$('legend').append(p);const ramp=document.createElement('div');ramp.className='ramp';ramp.style.background=`linear-gradient(to right,${pal.join(',')})`;$('legend').append(ramp);const ends=document.createElement('div');ends.className='legendlabels';for(const v of [indicator.color_scale.min,indicator.color_scale.max]){const z=document.createElement('span');z.textContent=fmt(v);ends.append(z);}$('legend').append(ends);const msg=document.createElement('p');msg.textContent=(language==='en'?'Transparent: no data. Observation ':'Transparente: sin datos. Observación ')+(Number($('year').value)+1)+' / '+indicator.years.length;$('legend').append(msg);if(indicator.grid.bands===3){const p=document.createElement('p');p.textContent=language==='en'?'White arrows: modeled flow direction':'Flechas blancas: dirección del flujo modelado';$('legend').append(p);}$('source').textContent=(satelliteMode()?'mar-menor-chl · Sentinel-2':metadata.source.name)+' · '+indicator.source_file+' · '+indicator.variable;$('notes').textContent=indicator['notes_'+language];renderUpctDocumentation();renderUpctSelection();$('downloads').replaceChildren();for(const [name,path] of satelliteMode()?[[bi('Original GeoTIFF (10 m)','GeoTIFF original (10 m)'),activeLayer.originals[Number($('upctDepth').value)]],[bi('Original PNG and GIF maps ZIP','ZIP de mapas PNG y GIF'),'monitoring/satellite/original_maps.zip'],[bi('Raster statistics CSV','CSV de estadísticas'),'monitoring/satellite/summary.csv'],[bi('Display grid gzip','Malla de visualización gzip'),activeLayer.frames[Number($('upctDepth').value)]],[t('meta'),'monitoring/metadata.json']]:[[language==='en'?'Original NetCDF (all dates and depths)':'NetCDF original (todas las fechas y profundidades)',indicator.downloads.netcdf],[language==='en'?'Selected display grid (float32 gzip)':'Malla de visualización seleccionada (float32 gzip)',activeLayer.frames[Number($('upctDepth').value)]],[language==='en'?'Observation inventory CSV':'Inventario de observaciones CSV','upct/observations.csv'],[t('meta'),'upct/metadata.json']]){const a=document.createElement('a');a.href='data/'+path;a.download='';a.textContent=name;$('downloads').append(a);}}
function cellAt(e){if(!upctData||!activeLayer)return null;const {width:w,height:h,bands}=indicator.grid,[west,south,east,north]=activeLayer.bounds;const x=Math.floor((e.lngLat.lng-west)/(east-west)*w),y=Math.floor((mercY(north)-mercY(e.lngLat.lat))/(mercY(north)-mercY(south))*h);if(x<0||x>=w||y<0||y>=h)return null;const i=y*w+x;return {value:upctData[i],longitude:e.lngLat.lng,latitude:e.lngLat.lat,east:bands===3?upctData[i+w*h]:null,north:bands===3?upctData[i+2*w*h]:null};}
function selectUpct(e){upctSelection=cellAt(e);renderUpctSelection();}
function hoverUpct(e){const v=cellAt(e);if(!v||!Number.isFinite(v.value)){map.getCanvas().style.cursor='';popup?.remove();return;}map.getCanvas().style.cursor='crosshair';popup.setLngLat(e.lngLat).setText(`${label(indicator)}: ${fmt(v.value)} ${unit()}`).addTo(map);}
function renderUpctSelection(){const p=$('selection');p.replaceChildren();if(chart){chart.destroy();chart=null;}if(!upctSelection){p.textContent=language==='en'?'Select a grid cell on the map.':'Seleccione una celda en el mapa.';return;}const v=upctSelection;p.append(document.createTextNode(`${v.longitude.toFixed(5)}, ${v.latitude.toFixed(5)}`),document.createElement('br'));const b=document.createElement('span');b.className='value';b.textContent=fmt(v.value)+(Number.isFinite(v.value)&&unit()?' '+unit():'');p.append(b);if(Number.isFinite(v.east)&&Number.isFinite(v.north)){p.append(document.createElement('br'),document.createTextNode((language==='en'?'East / north: ':'Este / norte: ')+fmt(v.east)+' / '+fmt(v.north)+' '+unit()));}}

// MONITORING_DISPLAY_FIX_V2
let stationData=null,stationSelected=null;
const documentedStationCoords={"CTD-1": [-0.784483, 37.8118], "CTD-2": [-0.8078, 37.760617], "CTD-3": [-0.78355, 37.761783], "CTD-4": [-0.749617, 37.748233], "CTD-5": [-0.727117, 37.74045], "CTD-6": [-0.778383, 37.710417], "CTD-7": [-0.839783, 37.718], "CTD-8": [-0.8104, 37.694517], "CTD-9": [-0.809683, 37.666817], "CTD-10": [-0.781967, 37.659833], "CTD-11": [-0.728883, 37.6518], "CTD-12": [-0.783783, 37.68735]};
function stationMapCoords(){
 if(indicator.network==='UPCT') return documentedStationCoords;
 if(!$('stationApprox')?.checked) return {};
 return Object.fromEntries(Object.entries(documentedStationCoords).map(([s,c])=>[s.replace('CTD-','CTD-E'),c]));
}
function stationInlineControls(){
 if(!$('stationMapInfo')){
  const panel=document.createElement('div');panel.id='stationMapInfo';panel.style.cssText='margin:10px 0;font-size:12px;line-height:1.45';
  const opt=document.createElement('label');opt.id='stationApproxWrap';opt.style.cssText='margin-top:8px;font-weight:400';
  const cb=document.createElement('input');cb.type='checkbox';cb.id='stationApprox';cb.addEventListener('change',renderStation);
  const txt=document.createElement('span');txt.id='stationApproxText';opt.append(cb,txt);
  const msg=document.createElement('p');msg.id='stationMapMessage';const detail=document.createElement('p');detail.id='stationInlineDetail';detail.style.fontWeight='600';panel.append(opt,msg,detail);$('stationControls').append(panel);
 }
 $('stationApproxWrap').hidden=indicator.network!=='IMIDA';
 $('stationApproxText').textContent=bi(' Show approximate IMIDA locations (unverified)',' Mostrar ubicaciones IMIDA aproximadas (no verificadas)');
}

const stationMode=()=>indicator?.geographic_level==='station';
const satelliteMode=()=>indicator?.id==='satellite_chlorophyll';
const bi=(en,es)=>language==='en'?en:es;
function removeStation(){stationData=null;stationSelected=null;$('stationControls').hidden=true;if($('stationApprox'))$('stationApprox').checked=false;if(ready){if(map.getLayer('station-points'))map.removeLayer('station-points');if(map.getSource('station-points'))map.removeSource('station-points');}}
function stationOptions(el,vals,labels,keep){el.replaceChildren();for(let i=0;i<vals.length;i++){const o=document.createElement('option');o.value=vals[i];o.textContent=labels[i];el.append(o);}if(vals.includes(keep))el.value=keep;}
function stationDepthLabel(d){return d==='unknown'?bi('Unknown depth','Profundidad desconocida'):d==='independent'?bi('Depth independent','Sin profundidad de medición'):d+' m';}
function stationControls(reset=false){const a=$('stationAgg'),d=$('stationDepth'),p=$('stationPeriod'),s=$('stationPick');$('stationControls').hidden=false;$('stationAggLabel').textContent=bi('Temporal aggregation','Agregación temporal');$('stationDepthLabel').textContent=bi('Depth','Profundidad');$('stationPeriodLabel').textContent=bi('Choose period','Elegir período');$('stationPickLabel').textContent=bi('Choose station','Elegir estación');stationOptions(a,['raw','monthly','annual'],[bi('Source dates','Fechas originales'),bi('Monthly mean','Media mensual'),bi('Annual mean','Media anual')],reset?'raw':a.value);const depths=Object.keys(stationData.frames[a.value]).sort((x,y)=>(Number.isFinite(+x)?+x:Infinity)-(Number.isFinite(+y)?+y:Infinity));stationOptions(d,depths,depths.map(stationDepthLabel),reset?'':d.value);const periods=Object.keys(stationData.frames[a.value][d.value]).sort();stationOptions(p,periods,periods.map(x=>x.replace(/T00:00:00$/,'')),reset?'':p.value);if(reset)p.value=periods.at(-1);stationOptions(s,['',...stationData.stations],[bi('Select station','Seleccione estación'),...stationData.stations],stationSelected||'');$('year').max=periods.length-1;$('year').value=periods.indexOf(p.value);$('year').disabled=periods.length<2;}
function stationPeriodData(){return stationData.frames[$('stationAgg').value][$('stationDepth').value];}
function stationRows(){return stationPeriodData()[$('stationPeriod').value]||[];}
function stationSelection(){const p=$('selection');p.replaceChildren();if(chart){chart.destroy();chart=null;}if(!stationData||!stationSelected){if($('stationInlineDetail'))$('stationInlineDetail').textContent='';p.textContent=bi('Choose a station or select a map point.','Elija una estación o un punto del mapa.');return;}const row=stationRows().find(r=>r[0]===stationSelected);p.textContent=stationSelected+' · '+(row?fmt(row[1])+' · n='+row[2]:t('missing'));if($('stationInlineDetail'))$('stationInlineDetail').textContent=p.textContent+' — '+bi('History below','Serie histórica abajo');const periods=Object.keys(stationPeriodData()).sort();if(typeof Chart!=='undefined')chart=new Chart($('history'),{type:'line',data:{labels:periods,datasets:[{label:label(indicator),data:periods.map(x=>stationPeriodData()[x].find(r=>r[0]===stationSelected)?.[1]??null),borderColor:'#217b80',pointRadius:1,spanGaps:false}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}}}});}
function renderStation(){if(!stationData)return;stationControls();$('yearLabel').textContent=bi('Observation period','Período de observación');$('yearValue').textContent=$('stationPeriod').value.replace(/T00:00:00$/,'');$('sectionTitle').textContent=bi('Selected station','Estación seleccionada');const {min:lo,max:hi}=indicator.color_scale;stationInlineControls();const coords=stationMapCoords();const rows=new Map(stationRows().map(r=>[r[0],r]));const features=Object.entries(coords).map(([s,c])=>{const r=rows.get(s);return {type:'Feature',geometry:{type:'Point',coordinates:c},properties:{station:s,value:r?r[1]:null,n:r?r[2]:0,approx:indicator.network==='IMIDA',color:r?'#'+upctColor(r[1],upctPalette,lo,hi).toString(16).padStart(6,'0'):'#b0b8bc'}}});const n=features.filter(f=>f.properties.n>0).length;$('stationMapMessage').textContent=indicator.network==='IMIDA'&&!$('stationApprox').checked?bi('IMIDA coordinates are not verified. Select a station for its values, or enable approximate locations.','Coordenadas IMIDA no verificadas. Seleccione una estación para consultar sus valores o active las ubicaciones aproximadas.'): (indicator.network==='IMIDA'?bi('Approximate positions inferred from UPCT station numbers; not verified. ','Ubicaciones aproximadas inferidas de la numeración UPCT; no verificadas. '):'')+n+' / '+features.length+' '+bi('stations with data; gray = no data.','estaciones con datos; gris = sin datos.');if(ready){const data={type:'FeatureCollection',features};if(map.getSource('station-points'))map.getSource('station-points').setData(data);else{map.addSource('station-points',{type:'geojson',data});map.addLayer({id:'station-points',type:'circle',source:'station-points',paint:{'circle-color':['get','color'],'circle-radius':8,'circle-stroke-color':['case',['get','approx'],'#7b3c00','#ffffff'],'circle-stroke-width':2}});map.fitBounds([[-.88,37.63],[-.70,37.83]],{padding:30,duration:0});}}$('legend').replaceChildren();const l=document.createElement('p');l.textContent=bi('Source values — units not independently verified','Valores originales — unidades no verificadas');$('legend').append(l);const ramp=document.createElement('div');ramp.className='ramp';ramp.style.background=`linear-gradient(to right,${upctPalette.join(',')})`;$('legend').append(ramp);const ends=document.createElement('div');ends.className='legendlabels';ends.textContent=fmt(lo)+' — '+fmt(hi);$('legend').append(ends);if(indicator.network==='IMIDA'){const p=document.createElement('p');p.textContent=bi('IMIDA locations are unverified. Optional approximate points assume matching UPCT station numbers.','Ubicaciones IMIDA no verificadas. Los puntos aproximados opcionales suponen la misma numeración UPCT.');$('legend').append(p);}$('source').textContent='mar-menor-chl · '+indicator.network+' · '+indicator.source_file;$('notes').textContent=indicator['notes_'+language];$('downloads').replaceChildren();for(const [name,path] of [[bi('Original CSVs ZIP','ZIP de CSV originales'),indicator.downloads.original],[bi('All observations CSV','CSV de observaciones'),indicator.downloads.observations],[bi('Selected aggregation CSV','CSV de agregación seleccionada'),indicator.downloads[$('stationAgg').value]],[bi('Column audit CSV','CSV de auditoría'),'monitoring/column_audit.csv'],[bi('Coverage CSV','CSV de cobertura'),'monitoring/station_coverage.csv']]){const a=document.createElement('a');a.href='data/'+path;a.download='';a.textContent=name;$('downloads').append(a);}stationSelection();}
async function loadStation(r){const data=await get(indicator.station_data);if(r!==revision)return;stationData=data;series={};geometry={type:'station',features:[]};activeLayer={bounds:[-.88,37.63,-.70,37.83]};stationControls(true);renderStation();status();}
function stationClick(e){if(!map.getLayer('station-points'))return;const f=map.queryRenderedFeatures(e.point,{layers:['station-points']})[0];if(f){stationSelected=f.properties.station;$('stationPick').value=stationSelected;stationSelection();}}
function stationHover(e){const f=map.getLayer('station-points')&&map.queryRenderedFeatures(e.point,{layers:['station-points']})[0];if(!f){popup?.remove();map.getCanvas().style.cursor='';return;}map.getCanvas().style.cursor='pointer';popup.setLngLat(e.lngLat).setText(f.properties.station+': '+(f.properties.n?fmt(f.properties.value):t('missing'))+(f.properties.approx?bi(' (approximate location)',' (ubicación aproximada)'):'')).addTo(map);}

init();


// DETAILED_SOURCE_DOCUMENTATION_V1

function renderDetailedDocumentation() {

    
    // DYNAMIC_DOCUMENTATION_V2

    const rawDocs = metadata?.documentation?.[language];

    const availableYears = indicator?.years || [];

    
    const context = {

        // DYNAMIC_GEOGRAPHIC_LEVEL_V3

        geographic_level:
            indicator?.geographic_level === 'municipality'
                ? (language === 'en'
                    ? 'Municipality'
                    : 'Municipio')
                : indicator?.geographic_level === 'census_section'
                    ? (language === 'en'
                        ? 'Census section'
                        : 'Sección censal')
                    : (indicator?.geographic_level || ''),


        dataset_name: indicator
            ? datasetName(indicator.dataset || metadata.dataset_id)
            : '',

        table_id: indicator?.table_id || '',

        source_url: indicator?.source_url || '',

        dataset_description:
            metadata?.dataset_documentation?.[indicator?.dataset]?.[language]
            || '',

        indicator_name: indicator ? label(indicator) : '',

        available_years: availableYears.length
            ? availableYears.join(', ')
            : '',

        observation_year: indicator ? String(year()) : '',

        boundary_year: activeLayer?.boundary_year || ''

    };

    const substitute = value =>
        String(value ?? '').replace(
            /\{([a-z_]+)\}/g,
            (match, key) => context[key] ?? match
        );

    const docs = Array.isArray(rawDocs)
        ? rawDocs.map(item => ({
            ...item,
            label: substitute(item.label),
            text: substitute(item.text),
            url: item.url ? substitute(item.url) : undefined
        }))
        : rawDocs;


    if (!Array.isArray(docs) || !docs.length) return;

    const source = $('source');
    const notes = $('notes');

    source.replaceChildren();
    notes.replaceChildren();

    for (const item of docs) {

        const section = document.createElement('span');

        section.style.display = 'block';
        section.style.marginBottom = '10px';
        section.style.lineHeight = '1.5';

        const heading = document.createElement('strong');

        heading.textContent = item.label;
        heading.style.display = 'block';
        heading.style.marginBottom = '2px';

        section.append(heading);

        if (item.url) {

            const link = document.createElement('a');

            link.href = item.url;
            link.textContent = item.text;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.style.overflowWrap = 'anywhere';

            section.append(link);

        } else {

            section.append(
                document.createTextNode(item.text)
            );

        }

        source.append(section);
    }

    // PRESERVE_INDICATOR_NOTES_V2

    const extra = indicator?.['notes_' + language];

    if (extra && metadata?.dataset_id === 'population') {

        const section = document.createElement('span');

        section.style.display = 'block';
        section.style.marginBottom = '10px';

        const heading = document.createElement('strong');

        heading.style.display = 'block';

        heading.textContent = language === 'en'
            ? 'Indicator-specific methodology'
            : 'Metodología específica del indicador';

        section.append(
            heading,
            document.createTextNode(extra)
        );

        source.append(section);
    }
}




// CHS_DETAILED_DOCUMENTATION_V1

function renderWaterDocumentation() {

    const rawDocs = metadata?.documentation?.[language];

    if (!Array.isArray(rawDocs) || !rawDocs.length) return;

    const groups = {

        water_groundwater:
            ['Groundwater', 'Aguas subterráneas'],

        water_surface:
            ['Surface water', 'Aguas superficiales'],

        water_infrastructure:
            ['Hydraulic infrastructure', 'Infraestructuras hidráulicas'],

        water_network:
            ['Hydrographic networks', 'Redes hidrográficas'],

        water_demand:
            ['Agricultural water demand', 'Demanda de agua agrícola'],

        water_planning:
            ['Hydrological planning', 'Planificación hidrológica'],

        water_pressure:
            ['Environmental pressures', 'Presiones ambientales'],

        water_protected:
            ['Protected areas', 'Zonas protegidas']
    };

    const langIndex = language === 'en' ? 0 : 1;

    const geometryNames = {

        point: ['Point features', 'Elementos puntuales'],

        line: ['Linear features', 'Elementos lineales'],

        polygon: ['Polygon features', 'Elementos poligonales']
    };

    const period = String(year());

    const periodDescription = period === 'reference'

        ? (language === 'en'
            ? 'Reference layer; exact observation date not established.'
            : 'Capa de referencia; fecha exacta de observación no establecida.')

        : (language === 'en'
            ? period + ' — hydrological planning period, not annual observations.'
            : period + ' — periodo de planificación hidrológica, no observaciones anuales.');

    const context = {

        water_group:
            groups[indicator.dataset]?.[langIndex]
            || indicator.dataset,

        water_description:
            metadata.dataset_documentation?.[indicator.dataset]?.[language]
            || '',

        water_layer:
            label(indicator),

        water_source_url:
            indicator.source_url
            || 'https://www.chsegura.es/es/cuenca/cartografia/descarga-de-cartografia-en-formato-shp/',

        water_source_file:
            indicator.source_file || '',

        water_period:
            periodDescription,

        water_geometry:
            (activeLayer?.geometry_types || [])
                .map(kind => geometryNames[kind]?.[langIndex] || kind)
                .join(', '),

        water_feature_count:
            fmt(indicator.feature_count),

        water_notes:
            indicator['notes_' + language] || ''
    };

    const substitute = value =>
        String(value ?? '').replace(
            /\{([a-z_]+)\}/g,
            (match, key) => context[key] ?? match
        );

    const source = $('source');
    const notes = $('notes');

    source.replaceChildren();
    notes.replaceChildren();

    for (const item of rawDocs) {

        const content = substitute(item.text);

        if (!content.trim()) continue;

        const section = document.createElement('span');

        section.style.display = 'block';
        section.style.marginBottom = '10px';
        section.style.lineHeight = '1.5';

        const heading = document.createElement('strong');

        heading.style.display = 'block';
        heading.style.marginBottom = '2px';
        heading.textContent = substitute(item.label);

        section.append(heading);

        if (item.url) {

            const link = document.createElement('a');

            link.href = substitute(item.url);
            link.textContent = content;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.style.overflowWrap = 'anywhere';

            section.append(link);

        } else {

            section.append(
                document.createTextNode(content)
            );
        }

        source.append(section);
    }
}




// UPCT_DETAILED_DOCUMENTATION_V1

function renderUpctDocumentation() {

    const satellite =
        indicator.id === 'satellite_chlorophyll'
        || indicator.dataset === 'satellite_predictions';

    const rawDocs = satellite
        ? metadata?.satellite_documentation?.[language]
        : metadata?.documentation?.[language];

    if (!Array.isArray(rawDocs) || !rawDocs.length) return;

    const layers = indicator.geometry_by_year || {};

    const dates = Object.values(layers)
        .map(layer => String(layer.timestamp || ''))
        .filter(Boolean)
        .sort();

    // Flag suspicious Unix epoch timestamps in the
    // documentation without modifying the source data.
    const validDates = dates.filter(
        date => !date.startsWith('1970-01-01')
    );

    const displayDates = validDates.length
        ? validDates
        : dates;

    const dateRange = displayDates.length
        ? displayDates[0].slice(0,10)
            + ' — '
            + displayDates[displayDates.length-1].slice(0,10)
        : '';

    const depths = indicator.depths || [];

    const depthLabels = depths.map(
        depth => depth[language] ?? String(depth.value)
    );

    const depthIndex = Number(
        $('upctDepth').value || 0
    );

    const selectedDepth =
        depthLabels[depthIndex] || '';

    const sourceFile = indicator.source_file || '';

    const fileUrl = sourceFile.endsWith('.nc')
        ? 'https://marmenor.upct.es/thredds/catalog/L2/'
            + 'catalog.html?dataset=L2/'
            + encodeURIComponent(sourceFile)
        : '';

    const context = {

        dataset_name:
            datasetName(indicator.dataset),

        dataset_description:
            metadata.dataset_documentation
                ?.[indicator.dataset]?.[language] || '',

        variable_description:
            metadata.variable_documentation
                ?.[sourceFile]?.[language] || '',

        source_file: sourceFile,

        file_url: fileUrl,

        variable: indicator.variable || '',

        indicator_name: label(indicator),

        unit: unit() || '',

        date_range: dateRange,

        timestamp_count: String(
            indicator.years?.length || dates.length
        ),

        selected_timestamp:
            String(activeLayer?.timestamp || year())
                .replace('T',' '),

        depth_range:
            depthLabels.join(', '),

        selected_depth:
            selectedDepth,

        display_grid:
            indicator.grid.width + ' × '
            + indicator.grid.height + ' '
            + (language === 'en' ? 'cells' : 'celdas'),

        color_scale:
            fmt(indicator.color_scale.min)
            + ' — '
            + fmt(indicator.color_scale.max),

        original_notes:
            indicator['notes_' + language] || ''

    };

    const substitute = value =>
        String(value ?? '').replace(
            /\{([a-z_]+)\}/g,
            (match, key) => context[key] ?? match
        );

    const source = $('source');
    const notes = $('notes');

    source.replaceChildren();
    notes.replaceChildren();

    for (const item of rawDocs) {

        const content = substitute(item.text);

        if (!content.trim()) continue;

        const section = document.createElement('span');

        section.style.display = 'block';
        section.style.marginBottom = '10px';
        section.style.lineHeight = '1.5';

        const heading = document.createElement('strong');

        heading.style.display = 'block';
        heading.style.marginBottom = '2px';

        heading.textContent = substitute(item.label);

        section.append(heading);

        const url = item.url
            ? substitute(item.url)
            : '';

        if (url && url.startsWith('https://')) {

            const link = document.createElement('a');

            link.href = url;
            link.textContent = content;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.style.overflowWrap = 'anywhere';

            section.append(link);

        } else {

            section.append(
                document.createTextNode(content)
            );
        }

        source.append(section);
    }

    if (dates.some(date => date.startsWith('1970-01-01'))) {

        const warning = document.createElement('p');

        warning.textContent = language === 'en'
            ? 'Date quality note: the metadata contains a '
                + '1970-01-01 timestamp requiring verification. '
                + 'It is excluded from the descriptive date range.'
            : 'Nota de calidad temporal: los metadatos contienen '
                + 'una fecha 1970-01-01 pendiente de verificación. '
                + 'Se excluye del intervalo temporal descriptivo.';

        source.append(warning);
    }
}

