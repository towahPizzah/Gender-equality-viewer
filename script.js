'use strict';
// Feminist Index — static client-side application. No external dependencies.
// Data is loaded from categories.json, countries.json, settings.json and map.json.
const $ = (id) => document.getElementById(id);
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const titleCase = s => s.charAt(0).toUpperCase()+s.slice(1);
const clamp = n => Math.max(0,Math.min(1,n));
const percent = n => `${Math.round(n*100)}%`;
const whole = n => n === null ? '—' : String(Math.round(n*100));
const color = n => n === null ? 'unknown' : Math.round(n*100) >= 80 ? 'good' : Math.round(n*100) >= 40 ? 'mixed' : 'bad';
const own = (obj,key) => Object.prototype.hasOwnProperty.call(obj ?? {},key);
const blank = x => x == null || (typeof x === 'string' && !x.trim());
const isRecord = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const numeric = x => typeof x === 'number' && Number.isFinite(x);
const slug = s => 'category-'+encodeURIComponent(s);
const countryURL = n => 'country.html?name='+encodeURIComponent(n);
const sourceURL = (n,k='') => 'sources.html?name='+encodeURIComponent(n)+(k?'&category='+encodeURIComponent(k)+'#'+slug(k):'');
const compareURL = (a,b) => 'compare.html?a='+encodeURIComponent(a)+'&b='+encodeURIComponent(b);
const query = new URLSearchParams(location.search);
const page = document.body.dataset.page;
const defaultSettings = {minimumRankCoverage:0,requireSourceForScore:false,provisionalCoverage:.8};
let categories={}, countries={}, settings=defaultSettings, results={}, groups={}, names=[];
let dimensionNames=['Legal rights','Statistical outcomes','Public opinion'];
function safeURL(url) { try { const u=new URL(url);return ['https:','http:'].includes(u.protocol)?u.href:''; } catch {return '';} }
function sourceRecords(source){
  if(blank(source)) return [];
  if(Array.isArray(source)) return source.flatMap(sourceRecords);
  if(typeof source==='string'){
    const match=source.match(/https?:\/\/[^\s<>]+/i);
    return [{title:source,url:match?safeURL(match[0].replace(/[.,;)]+$/,'')):''}];
  }
  if(!isRecord(source)) return [];
  const out={...source,url:safeURL(source.url)};
  return Object.entries(source).some(([k,v])=>!blank(v))?[out]:[];
}
function recordOf(name,key,dataset=countries){
  const rec=dataset[name]?.[key];
  if(Array.isArray(rec)) return {value:rec[0]??null,source:rec[1]??'',history:Array.isArray(rec[2])?rec[2]:[]};
  if(isRecord(rec)) return {value:rec.value??null,source:rec.sources??rec.source??'',history:Array.isArray(rec.history)?rec.history:[]};
  return {value:null,source:'',history:[]};
}
function applyFormula(x,rule){
  const f=rule.formula??{};
  switch(f.kind){
    case 'gap':return 1-Math.max(0,x);
    case 'inverse_power':return numeric(f.power)&&f.power>0?1-x**f.power:NaN;
    case 'target':return numeric(f.target)&&f.target>0?x/f.target:NaN;
    case 'inverse_scale':return numeric(f.halfScore)&&f.halfScore>0?1/(1+x/f.halfScore):NaN;
    case 'inverse_ratio':return 1/Math.max(1,x);
    case 'identity':return x;
    case 'linear':return numeric(f.slope)&&numeric(f.intercept)?f.slope*x+f.intercept:NaN;
    default:return NaN;
  }
}
function scoreValue(value,rule){
  if(blank(value))return {score:null,issue:'Not recorded'};
  if(!rule)return {score:null,issue:'Unknown category'};
  if(rule.type==='categorical'){
    if(typeof value!=='string'||!own(rule.options,value))return {score:null,issue:'Invalid option'};
    const s=rule.options[value];return numeric(s)&&s>=0&&s<=1?{score:s,issue:''}:{score:null,issue:'Invalid option weight'};
  }
  if(rule.type==='number'){
    if(!numeric(value))return {score:null,issue:'Expected a finite number'};
    if((numeric(rule.min)&&value<rule.min)||(numeric(rule.max)&&value>rule.max))return {score:null,issue:'Number outside permitted range'};
    const s=applyFormula(value,rule);return numeric(s)?{score:clamp(s),issue:''}:{score:null,issue:'Invalid scoring formula'};
  }
  return {score:null,issue:'Invalid category type'};
}
function observation(name,key,dataset=countries){
  const rec=recordOf(name,key,dataset), sources=sourceRecords(rec.source);
  const s=scoreValue(rec.value,categories[key]);
  if(settings.requireSourceForScore&&s.score!==null&&!sources.length)return {...rec,sources,score:null,issue:'Source required'};
  return {...rec,sources,...s};
}
function weight(rule){return numeric(rule.weight)&&rule.weight>=0?rule.weight:1;}
function aggregate(name,keys,dataset=countries){
  let sum=0,knownWeight=0,totalWeight=0,known=0,sourced=0;
  for(const key of keys){const w=weight(categories[key]),o=observation(name,key,dataset);totalWeight+=w;if(o.score!==null){sum+=w*o.score;knownWeight+=w;known++;if(o.sources.length)sourced++;}}
  return {score:knownWeight?clamp(sum/knownWeight):null,coverage:totalWeight?knownWeight/totalWeight:0,known,sourced,total:keys.length};
}
function recalculate(){
  results={};const keys=Object.keys(categories);
  for(const name of names){const r=aggregate(name,keys);r.name=name;r.rank=null;r.eligible=r.score!==null&&r.coverage>=settings.minimumRankCoverage;r.provisional=r.score!==null&&r.coverage<settings.provisionalCoverage;results[name]=r;}
  const eligible=Object.values(results).filter(r=>r.eligible).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name,'en'));
  let last=null,rank=0;eligible.forEach((r,i)=>{if(last===null||Math.abs(r.score-last)>1e-12)rank=i+1;r.rank=rank;last=r.score;});
}
function displayValue(value,rule){
  if(blank(value))return 'Not recorded';
  if(rule.type==='number'&&numeric(value)){
    const u=rule.units??'';
    if(u.startsWith('fraction')||u.startsWith('share')||u.startsWith('signed fraction')||u.startsWith('female share'))return `${+(value*100).toFixed(2)}%`;
    return value.toLocaleString('en',{maximumFractionDigits:4});
  }
  return typeof value==='string'?titleCase(value):String(value);
}
function valueHTML(o,k){return `<span class="${color(o.score)}">${esc(displayValue(o.value,categories[k]))}</span>`;}
function bar(n,scoreColor=false){return `<div class="track" aria-hidden="true"><span class="${scoreColor?color(n):''}" style="width:${n===null?0:clamp(n)*100}%"></span></div>`;}
function legend(){return '<div class="legend"><span><i class="dot good"></i>80–100</span><span><i class="dot mixed"></i>40–79</span><span><i class="dot bad"></i>0–39</span><span><i class="dot"></i>No score</span></div>';}
function coverage(r){return `${r.known}/${r.total} recorded · ${percent(r.coverage)} weighted coverage`;}
function metric(big,label){return `<div class="panel metric"><div class="big">${esc(big)}</div><div class="label">${esc(label)}</div></div>`;}
function selectedName(key='name',fallback='Afghanistan'){const n=query.get(key);return own(countries,n)?n:own(countries,fallback)?fallback:names[0];}
function shell(){
  let theme='dark';try{theme=localStorage.getItem('fi-theme')==='light'?'light':'dark';}catch{}
  document.documentElement.dataset.theme=theme;
  const nav=[['index','Rankings'],['country','Country profiles'],['compare','Compare'],['methodology','Methodology'],['editor','Data editor']];
  $('header').innerHTML=`<div class="nav-wrap"><a class="brand" href="index.html"><svg width="35" height="35" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="15" fill="#bba5f1"/><circle cx="32" cy="25" r="12" fill="none" stroke="#21192c" stroke-width="5"/><path d="M32 37v17M23 46h18" stroke="#21192c" stroke-width="5" stroke-linecap="round"/></svg> Feminist Index</a><nav class="nav" aria-label="Main navigation">${nav.map(([p,t])=>`<a href="${p==='country'?'country.html?name=Afghanistan':p+'.html'}" ${page===p||(p==='country'&&page==='sources')?'class="active" aria-current="page"':''}>${t}</a>`).join('')}</nav><button class="theme" id="theme" aria-label="Switch color theme">${theme==='dark'?'☀ Light':'☾ Dark'}</button></div>`;
  $('theme').onclick=()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=next;$('theme').textContent=next==='dark'?'☀ Light':'☾ Dark';try{localStorage.setItem('fi-theme',next);}catch{}};
  $('footer').innerHTML='<div class="footer-wrap"><span>Feminist Index · Independent, source-linked research project</span><span><a href="methodology.html">How scores work</a> · <a href="editor.html">Contribute data locally</a></span></div>';
}
function hero(eyebrow,heading,desc,actions=''){return `<div class="hero"><div><div class="eyebrow">${eyebrow}</div><h1>${esc(heading)}</h1><p class="lede">${desc}</p></div>${actions?`<div class="actions">${actions}</div>`:''}</div>`;}
function ranking(){
  const all=Object.values(results),ranked=all.filter(r=>r.eligible).length,known=all.reduce((s,r)=>s+r.known,0),sourced=all.reduce((s,r)=>s+r.sourced,0),total=names.length*Object.keys(categories).length;
  $('main').innerHTML=hero('Global rights explorer','Women’s rights, country by country.','Explore legal protections, lived outcomes and public opinion. Every recorded observation can be traced to its evidence.',`<a class="button primary" href="compare.html">Compare countries ↗</a>`)+
  `<div class="metrics">${metric(names.length,'Countries, territories & US states')}${metric(Object.keys(categories).length,'Rights & outcome indicators')}${metric(ranked,'Jurisdictions ranked')}${metric(percent(total?known/total:0),'Observations recorded')}</div>
  ${known===0?'<div class="notice"><strong>Database awaiting research.</strong> All values are intentionally blank. No jurisdiction has been assigned a score yet. <a href="editor.html">Start entering observations →</a></div>':`<div class="notice"><strong>${sourced.toLocaleString()} of ${known.toLocaleString()} valid observations have a source.</strong> Incomplete scores are provisional; compare data coverage before comparing ranks.</div>`}

  <div class="grid-layout"><section class="panel"><div class="section-head"><h2>Country rankings</h2><span class="small muted" id="result-count"></span></div><div class="filters"><input id="search" type="search" aria-label="Search jurisdictions" placeholder="Search country or US state…"><select id="scope" aria-label="Jurisdiction type"><option value="all">All jurisdictions</option><option value="country">Countries & territories</option><option value="state">US states only</option></select><select id="sort" aria-label="Sort rankings"><option value="rank">Score: highest first</option><option value="low">Score: lowest first</option><option value="name">Alphabetical</option><option value="coverage">Data coverage</option></select></div><div class="table-wrap" tabindex="0" aria-label="Scrollable ranking table"><table class="ranking"><thead><tr><th>Rank</th><th>Jurisdiction</th><th class="num">Score / 100</th><th>Coverage</th><th class="num">Data</th></tr></thead><tbody id="ranking-body"></tbody></table></div></section>
  <aside class="panel"><div class="eyebrow">About the index</div><h2>Evidence before rankings</h2><p>Each score is a weighted average of valid, available observations. Blank values never count as zero.</p><p>Equal category weights are the starting point. Scores reflect the chosen definitions and value judgments, not an official measure of feminism.</p><div class="notice">A country may have a high score but very little data. Coverage and the provisional label matter.</div><a href="methodology.html">Read the methodology →</a></aside></div>
  <div class="panel map-panel"><div class="section-head"><h2>Global overview</h2>${legend()}</div><div id="map-view" aria-label="World map of feminist scores" class="loading">Loading map…</div><p class="map-note">Select a mapped country to open its profile. Schematic, low-resolution Natural Earth boundaries; small territories and US states are searchable below. Boundaries are not a statement of political recognition.</p></div>`;
  const render=()=>{
    const term=$('search').value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,''),scope=$('scope').value,sort=$('sort').value;
    const rows=all.filter(r=>r.name.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'').includes(term)&&(scope==='all'||(scope==='state')===r.name.endsWith(' (US)')));
    const alpha=(a,b)=>a.name.localeCompare(b.name,'en');
    rows.sort((a,b)=>sort==='name'?alpha(a,b):sort==='coverage'?b.coverage-a.coverage||alpha(a,b):Number(b.eligible)-Number(a.eligible)||Number(b.score!==null)-Number(a.score!==null)||(sort==='low'?(a.score??0)-(b.score??0):(b.score??0)-(a.score??0))||alpha(a,b));
    $('result-count').textContent=`${rows.length} jurisdictions`;
    $('ranking-body').innerHTML=rows.length?rows.map(r=>`<tr><td class="muted inline-stat">${r.rank??'—'}</td><td><a href="${countryURL(r.name)}">${esc(r.name)}</a>${r.provisional?' <span class="tag">Provisional</span>':''}</td><td class="num"><span class="score ${color(r.score)}">${whole(r.score)}</span></td><td>${percent(r.coverage)}${bar(r.coverage)}</td><td class="num muted">${r.known}/${r.total}</td></tr>`).join(''):'<tr><td colspan="5" class="empty">No matching jurisdictions.</td></tr>';
  };
  $('search').addEventListener('input',render);$('scope').onchange=render;$('sort').onchange=render;render();
  loadMap();
}
async function loadMap(){
  try{const shapes=await readJSON('map.json');const node=$('map-view');if(!node)return;
    node.classList.remove('loading');node.innerHTML=`<svg viewBox="0 0 720 284" role="group" aria-label="Interactive world map">${shapes.filter(s=>own(results,s.name)).map(s=>{const r=results[s.name];return `<a href="${countryURL(s.name)}" aria-label="${esc(s.name)}: ${r.score===null?'not scored':whole(r.score)}"><path class="map-shape ${color(r.score)}" fill-rule="evenodd" d="${esc(s.d)}"><title>${esc(s.name)} · ${r.score===null?'No score':whole(r.score)+'/100'}</title></path></a>`;}).join('')}</svg>`;
  }catch(e){if($('map-view'))$('map-view').textContent='Map unavailable. Use the ranking table to navigate.';}
}
function scorePanel(name){const r=results[name];const dimensions=dimensionNames.map(d=>[d,aggregate(name,Object.keys(categories).filter(k=>categories[k].dimension===d))]);return `<div class="panel"><div class="eyebrow">Feminist score</div><div class="score-total ${color(r.score)}">${whole(r.score)} <span>/100</span></div>${bar(r.score,true)}<p class="small" style="margin-top:10px">${r.score===null?'Not scored · no valid observations':r.provisional?'Provisional score · incomplete data':'Score based on available data'}${r.rank!==null?` · Rank #${r.rank}`:''}</p>${dimensions.map(([d,a])=>`<div class="subscore"><div><span>${esc(d)}</span><strong class="${color(a.score)}">${whole(a.score)}</strong></div>${bar(a.score,true)}<div class="small muted">${a.known}/${a.total} recorded</div></div>`).join('')}</div><div class="panel"><div class="eyebrow">Data coverage</div><h2>${percent(r.coverage)}</h2>${bar(r.coverage)}<p class="small" style="margin-top:10px">${coverage(r)}<br>${r.sourced} valid observations with sources</p><a href="${sourceURL(name)}">View all sources →</a></div>`;}
function rightsCard(name,k){const o=observation(name,k),status=color(o.score),symbol={good:'✓',bad:'×',mixed:'~',unknown:'–'}[status];return `<a class="rights-card ${status}" href="${sourceURL(name,k)}"><span class="state-icon" aria-hidden="true">${symbol}</span><div><div class="card-label">${esc(titleCase(k))}</div><div class="card-value">${esc(displayValue(o.value,categories[k]))}</div><div class="card-meta">${o.score===null?esc(o.issue):whole(o.score)+'/100'} · ${o.sources.length?o.sources.length+' source'+(o.sources.length===1?'':'s'):'No source'}${o.history.length?' · '+o.history.length+' historical entries':''}</div></div><span class="chev" aria-hidden="true">›</span></a>`;}
function jurisdictionSelect(id,value){return `<select id="${id}" aria-label="Select jurisdiction">${names.map(n=>`<option value="${esc(n)}" ${n===value?'selected':''}>${esc(n)}</option>`).join('')}</select>`;}
function profile(){
  const name=selectedName();document.title=`${name} · Feminist Index`;
  $('main').innerHTML=`<div class="crumb"><a href="index.html">Rankings</a> / ${esc(name)}</div>`+hero('Jurisdiction profile',`Women’s rights in ${name}`,'Laws, statistics and public opinion at a glance. Select any indicator to inspect its source and scoring rule.',`<a class="button" href="${compareURL(name,name==='Norway'?'Sweden':'Norway')}">Compare ↗</a><a class="button" href="${sourceURL(name)}">All sources</a>`)+
  `<div class="filters"><label for="jump-country" class="muted small">Switch jurisdiction</label>${jurisdictionSelect('jump-country',name)}<input id="indicator-search" placeholder="Find an indicator…" type="search" aria-label="Find indicator"><select id="indicator-filter" aria-label="Filter indicators"><option value="all">All indicators</option><option value="recorded">Recorded only</option><option value="missing">Missing / invalid only</option></select></div><div class="profile-layout"><div><div class="section-head"><h2>Laws and statistics at a glance</h2>${legend()}</div><div id="rights-groups"></div></div><aside class="profile-side">${scorePanel(name)}</aside></div>`;
  $('jump-country').onchange=()=>location.href=countryURL($('jump-country').value);
  const render=()=>{const term=$('indicator-search').value.toLowerCase(),mode=$('indicator-filter').value;let count=0;$('rights-groups').innerHTML=Object.entries(groups).map(([g,keys])=>{const shown=keys.filter(k=>k.toLowerCase().includes(term)&&(mode==='all'||(mode==='recorded')===(observation(name,k).score!==null)));count+=shown.length;if(!shown.length)return '';const r=aggregate(name,keys);return `<section class="panel group"><div class="group-title"><h2>${esc(g)}</h2><span class="small muted">${r.known}/${r.total} recorded</span></div><div class="cards">${shown.map(k=>rightsCard(name,k)).join('')}</div></section>`;}).join('')||'<div class="panel empty">No indicators match your filters.</div>';};
  $('indicator-search').oninput=render;$('indicator-filter').onchange=render;render();
}
function sourceHTML(s){const url=safeURL(s.url),rest=Object.entries(s).filter(([k,v])=>!['title','url'].includes(k)&&!blank(v));return `<div class="source-record"><strong>${esc(s.title||'Source')}</strong>${url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)} ↗</a>`:''}${rest.length?`<dl>${rest.map(([k,v])=>`<dt>${esc(titleCase(k))}</dt><dd>${esc(typeof v==='object'?JSON.stringify(v):v)}</dd>`).join('')}</dl>`:''}</div>`;}
function formulaText(r){if(r.type==='categorical')return 'Selected option → its listed score';const f=r.formula??{};return ({gap:'1 − max(0, x)',inverse_power:`1 − x^${f.power}`,target:`min(1, x / ${f.target})`,inverse_scale:`1 / (1 + x / ${f.halfScore})`,inverse_ratio:'1 / max(1, x)',identity:'x',linear:`${f.slope}x + ${f.intercept}`})[f.kind]??'Invalid formula';}
function ruleDetails(k){const r=categories[k];return `<p class="small">${esc(r.description|| (r.type==='number'?r.units:'Choose the option that best represents the documented legal or policy situation.'))}</p><div class="formula">${esc(formulaText(r))}</div>${r.type==='categorical'?`<table class="rules"><thead><tr><th>Option</th><th class="num">Score</th></tr></thead><tbody>${Object.entries(r.options??{}).map(([v,s])=>`<tr><td>${esc(v)}</td><td class="num ${color(s)}">${numeric(s)?whole(s)+'/100':'Invalid'}</td></tr>`).join('')}</tbody></table>`:`<p class="small" style="margin-top:8px">Input: ${esc(r.units??'number')} · Allowed range: ${r.min??'−∞'} to ${r.max??'∞'} · Output clamped to 0–1.</p>`}<p class="small">Category weight: ${weight(r)} · Dimension: ${esc(r.dimension??'Unspecified')}</p>`;}
function sourcesPage(){
  const name=selectedName(),key=query.get('category');document.title=`Sources: ${name} · Feminist Index`;
  $('main').innerHTML=`<div class="crumb"><a href="index.html">Rankings</a> / <a href="${countryURL(name)}">${esc(name)}</a> / Sources</div>`+hero('Evidence library',`Sources for ${name}`,'Every indicator has its own evidence record. Links open in a new tab. Missing evidence remains explicitly visible.',`<a class="button" href="${countryURL(name)}">← Back to profile</a><a class="button primary" href="editor.html?name=${encodeURIComponent(name)}${own(categories,key)?'&category='+encodeURIComponent(key):''}">Edit data locally</a>`)+`<div class="filters"><input id="source-search" placeholder="Search indicators or source text…" type="search" aria-label="Search sources"><select id="source-filter" aria-label="Filter sources"><option value="all">All categories</option><option value="sourced">With sources</option><option value="unsourced">Without sources</option></select></div><div class="source-list" id="source-list"></div>`;
  const render=()=>{const term=$('source-search').value.toLowerCase(),mode=$('source-filter').value;let out=[];for(const [g,keys] of Object.entries(groups)){for(const k of keys){const o=observation(name,k);if(!`${k} ${JSON.stringify(o.sources)}`.toLowerCase().includes(term)||(mode!=='all'&&(mode==='sourced')!==!!o.sources.length))continue;out.push(`<article id="${esc(slug(k))}" class="panel source-item ${k===key?'highlight':''}"><div class="eyebrow">${esc(g)}${k===key?' · Selected indicator':''}</div><div class="section-head"><h3>${esc(titleCase(k))}</h3><strong class="${color(o.score)}">${whole(o.score)}${o.score===null?'':' /100'}</strong></div><p>Current value: ${valueHTML(o,k)}${o.issue?' · '+esc(o.issue):''}</p>${o.sources.length?o.sources.map(sourceHTML).join(''):'<p class="small">No source has been recorded for this indicator.</p>'}<details><summary>Scoring rule and definition</summary>${ruleDetails(k)}</details>${o.history.length?`<details class="history"><summary>Historical entries (${o.history.length})</summary>${o.history.map(h=>`<div class="history-entry"><strong>${esc(h?.date??'Undated')}</strong> · ${esc(displayValue(h?.value,categories[k]))}${sourceRecords(h?.sources??h?.source).map(sourceHTML).join('')}</div>`).join('')}</details>`:''}</article>`);}}$('source-list').innerHTML=out.join('')||'<div class="panel empty">No matching sources.</div>';};
  $('source-search').oninput=render;$('source-filter').onchange=render;render();if(own(categories,key))requestAnimationFrame(()=>$(slug(key))?.scrollIntoView({block:'start'}));
}
function compare(){
  const a=selectedName('a','Norway'),b=selectedName('b','Afghanistan');
  $('main').innerHTML=hero('Side-by-side analysis','Compare jurisdictions','Compare values, normalized scores and the underlying sources. Missing data is never interpreted as a difference.')+`<section class="panel"><div class="compare-selects"><label>Jurisdiction A${jurisdictionSelect('compare-a',a)}</label><label>Jurisdiction B${jurisdictionSelect('compare-b',b)}</label></div><div class="filters"><input id="compare-search" placeholder="Search indicators…" type="search" aria-label="Search comparison indicators"><select id="compare-filter" aria-label="Filter comparison"><option value="all">All indicators</option><option value="both">Both have data</option><option value="either">At least one has data</option><option value="different">Different scores (both recorded)</option></select></div><div id="comparison"></div></section>`;
  const render=()=>{const x=$('compare-a').value,y=$('compare-b').value,term=$('compare-search').value.toLowerCase(),mode=$('compare-filter').value,r=results[x],s=results[y];history.replaceState(null,'',compareURL(x,y));let rows='';
    for(const [g,keys] of Object.entries(groups)){const rendered=keys.map(k=>{const o=observation(x,k),p=observation(y,k);if(!k.includes(term)||mode==='both'&&(o.score===null||p.score===null)||mode==='either'&&o.score===null&&p.score===null||mode==='different'&&(o.score===null||p.score===null||Math.abs(o.score-p.score)<1e-12))return '';const cell=(n,v)=>`<td><a href="${sourceURL(n,k)}">${valueHTML(v,k)}</a><span class="small muted">${whole(v.score)}${v.score===null?'':'/100'} · ${v.sources.length} sources</span></td>`;return `<tr><td>${esc(titleCase(k))}</td>${cell(x,o)}${cell(y,p)}</tr>`;}).join('');if(rendered)rows+=`<tr class="group-row"><td colspan="3">${esc(g)}</td></tr>`+rendered;}
    $('comparison').innerHTML=`<div class="metrics" style="grid-template-columns:repeat(2,minmax(0,1fr))">${metric(whole(r.score)+'/100',x+' · '+percent(r.coverage)+' coverage')}${metric(whole(s.score)+'/100',y+' · '+percent(s.coverage)+' coverage')}</div><div class="table-wrap compare-wrap" tabindex="0" aria-label="Scrollable comparison"><table><thead><tr><th>Indicator</th><th><a href="${countryURL(x)}">${esc(x)}</a></th><th><a href="${countryURL(y)}">${esc(y)}</a></th></tr></thead><tbody>${rows||'<tr><td colspan="3" class="empty">No matching indicators.</td></tr>'}</tbody></table></div>`;
  };['compare-a','compare-b','compare-filter'].forEach(id=>$(id).onchange=render);$('compare-search').oninput=render;render();
}
function methodology(){
  $('main').innerHTML=hero('Transparent by design','Scoring methodology','An editable framework for tracking women’s rights — not a claim that feminism can be measured objectively.')+`<div class="method-layout"><div><section class="panel" id="calculation"><h2>1. Overall score</h2><p>Each valid observation is mapped to a value between 0 and 1. The overall score is a weighted average over available observations, rounded to the nearest whole number.</p><div class="formula">score = round(100 × Σ(wᵢ × fᵢ(xᵢ)) / Σ(wᵢ))</div><p style="margin-top:12px">The sums include only valid observations. If there is no positive weight with valid data, there is no score. Weights default to 1; a weight of 0 excludes that indicator from the weighted score.</p><h3>Missing data and ranking</h3><p>Coverage = weight of valid observations / total configured weight. The rank uses unrounded scores (ties share a rank). Minimum ranking coverage: ${percent(settings.minimumRankCoverage)}. Scores below ${percent(settings.provisionalCoverage)} coverage are marked provisional. ${settings.requireSourceForScore?'Sources are required to score observations.':'Unsourced observations may score, but their missing sources are flagged.'}</p><p>National and state observations are independent; state values are not automatically inherited or averaged into the national score.</p></section><section class="panel" id="interpretation"><h2>2. Interpretation and limitations</h2><p>The index measures women's rights and disadvantages, not symmetrical equality: some formulas give full credit when women outperform men. Legal protections, outcomes and survey opinions measure different concepts; their scores are also shown separately.</p><p>Equal indicator weights imply that groups with more indicators contribute more. The default weights and thresholds are subjective initial proposals, not validated scientific findings. A low-coverage country may appear to outperform a well-researched country. Laws and enforcement may diverge. Cross-country comparisons require matching definitions, populations and dates.</p><p>The geography roster follows the supplied list, not a position on sovereignty. Map geometry: <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Natural Earth</a>, low resolution, from a bundled dataset snapshot. It omits some small jurisdictions and is not a current boundary authority.</p></section><section class="panel" id="definitions"><h2>3. All indicator definitions</h2><p>Expand each indicator to see its available options, numerical formula and weight. Edit these in <code>categories.json</code>.</p>${Object.entries(groups).map(([g,keys])=>`<h3 style="margin-top:20px">${esc(g)}</h3>${keys.map(k=>`<details><summary>${esc(titleCase(k))} <span class="small muted">· ${esc(categories[k].type)}</span></summary>${ruleDetails(k)}</details>`).join('')}`).join('')}</section></div><aside class="panel toc"><h2>On this page</h2><a href="#calculation">Overall score</a><a href="#interpretation">Interpretation and limitations</a><a href="#definitions">All indicator definitions</a><hr style="border:0;border-top:1px solid var(--line);margin:16px 0"><a href="editor.html">Open data editor →</a></aside></div>`;
}
function editor(){
  // Editing is local to this tab; downloading the replacement JSON is explicit.
  const draft=JSON.parse(JSON.stringify(countries));let changes=0,dirty=false;
  const name=selectedName(),key=own(categories,query.get('category'))?query.get('category'):Object.keys(categories)[0];
  $('main').innerHTML=hero('Research workspace','Data editor','Enter values and citations without manually editing JSON. Changes stay in this tab until you export the replacement data file.')+`<div class="notice"><strong>Local editing only.</strong> This does not publish data or modify the hosted database. Save the observation, export <code>countries.json</code>, replace that file in your repository, and commit. For laws that changed, add previous observations to the optional history JSON.</div><div class="editor-grid"><section class="panel"><h2>Observation</h2><label class="field">Jurisdiction${jurisdictionSelect('edit-country',name)}</label><label class="field">Indicator<select id="edit-category">${Object.entries(groups).map(([g,keys])=>`<optgroup label="${esc(g)}">${keys.map(k=>`<option value="${esc(k)}" ${k===key?'selected':''}>${esc(titleCase(k))}</option>`).join('')}</optgroup>`).join('')}</select></label><div id="edit-value-container"></div><div id="edit-hint" class="small muted"></div><div class="notice" id="edit-preview" style="margin-top:14px"></div><label class="field">Sources (URL, text or JSON)<textarea id="edit-source" spellcheck="false" rows="7" placeholder='[{"title":"Report", "url":"https://…", "year":2025}]'></textarea></label><p class="small">Paste a plain URL or citation, or enter a JSON string, object, or array of sources. Include title, URL, year, page, quote or notes. Empty means no source.</p><label class="field">Historical observations (optional JSON array)<textarea id="edit-history" rows="4" spellcheck="false" placeholder='[{"date":"2020-01-01", "value":"…", "source":"https://…"}]'></textarea></label><div class="actions"><button id="save-observation" class="primary">Save observation to draft</button><button id="reset-observation">Reload saved value</button></div><p id="editor-status" role="status" class="small" style="margin:12px 0 0"></p></section><aside><section class="panel" style="margin-bottom:12px"><h2>Export your dataset</h2><p>All other observations are preserved. Export the full alphabetical dictionary, then upload it to GitHub.</p><p id="draft-summary" class="muted small">0 saved edits in this tab.</p><button id="export-draft" class="primary" style="width:100%">Download countries.json</button><p class="small" style="margin-top:12px">To continue later, load your latest exported file below. Import replaces the current tab's draft only.</p><label class="field">Import existing countries.json<input id="import-draft" type="file" accept=".json,application/json"></label></section><section class="panel"><h2>Scoring rule</h2><div id="editor-rule"></div></section></aside></div>`;
  function current(){return [$('edit-country').value,$('edit-category').value];}
  function getValue(){const rule=categories[$('edit-category').value],v=$('edit-value').value;return v===''?null:rule.type==='number'?Number(v):v;}
  function preview(){const s=scoreValue(getValue(),categories[$('edit-category').value]);$('edit-preview').innerHTML=`Normalized score: <strong class="${color(s.score)}">${whole(s.score)}${s.score===null?'':' / 100'}</strong> ${s.issue?'· '+esc(s.issue):''}`;}
  function load(){const [n,k]=current(),r=categories[k],o=recordOf(n,k,draft);$('edit-value-container').innerHTML=r.type==='categorical'?`<label class="field">Value<select id="edit-value"><option value="">Not recorded</option>${Object.keys(r.options??{}).map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('')}</select></label>`:`<label class="field">Numeric value<input id="edit-value" type="number" step="any" ${numeric(r.min)?'min="'+r.min+'"':''} ${numeric(r.max)?'max="'+r.max+'"':''} placeholder="Blank = unknown"></label>`;
    $('edit-value').value=blank(o.value)?'':o.value;$('edit-value').oninput=preview;$('edit-source').value=blank(o.source)?'':JSON.stringify(o.source,null,2);$('edit-history').value=o.history.length?JSON.stringify(o.history,null,2):'';$('edit-hint').textContent=r.units??r.description??'Select the option supported by your evidence.';$('editor-rule').innerHTML=ruleDetails(k);$('editor-status').textContent='';preview();}
  function status(message,error=false){$('editor-status').textContent=message;$('editor-status').className=error?'error':'small good';}
  function parseField(id,fallback){const t=$(id).value.trim();if(!t)return fallback;if(id==='edit-source'&&!['{','[','\"'].includes(t[0]))return t;return JSON.parse(t);}
  $('edit-country').onchange=load;$('edit-category').onchange=load;$('reset-observation').onclick=load;
  $('save-observation').onclick=()=>{try{const [n,k]=current(),value=getValue(),s=scoreValue(value,categories[k]);if(value!==null&&s.score===null)throw Error(s.issue);const source=parseField('edit-source',''),hist=parseField('edit-history',[]);if(!(source==null||typeof source==='string'||isRecord(source)||Array.isArray(source)))throw Error('Source must be a string, object or array.');if(!Array.isArray(hist)||hist.some(h=>!isRecord(h)))throw Error('History must be an array of objects.');if(!draft[n])draft[n]={};draft[n][k]=hist.length?[value,source,hist]:[value,source];changes++;dirty=true;$('draft-summary').textContent=`${changes} saved edits in this tab.`;status('Saved to draft. Export when ready.');}catch(e){status(e.message,true);}};
  $('export-draft').onclick=()=>{const ordered=Object.fromEntries(Object.keys(draft).sort((a,b)=>a.localeCompare(b,'en')).map(n=>[n,draft[n]]));const lines=Object.entries(ordered).map(([name,values])=>'  '+JSON.stringify(name)+': {\n'+Object.entries(values).map(([key,value])=>'    '+JSON.stringify(key)+': '+JSON.stringify(value)).join(',\n')+'\n  }');const blob=new Blob(['{\n'+lines.join(',\n')+'\n}\n'],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='countries.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);dirty=false;status('Export created. Replace countries.json in your repository.');};
  $('import-draft').onchange=async()=>{try{const file=$('import-draft').files[0];if(!file)return;const data=JSON.parse(await file.text());if(!isRecord(data)||Object.values(data).some(v=>!isRecord(v)))throw Error('Expected a country → category dictionary.');if(dirty&&!confirm('Replace unsaved draft edits with the imported dataset?'))return;for(const k of Object.keys(draft))delete draft[k];for(const [n,v] of Object.entries(data))Object.defineProperty(draft,n,{value:v,writable:true,enumerable:true,configurable:true});for(const n of names)if(!own(draft,n))draft[n]={};const importedNames=Object.keys(draft).sort((a,b)=>a.localeCompare(b,'en'));const select=$('edit-country'),prior=select.value;select.innerHTML=importedNames.map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('');select.value=own(draft,prior)?prior:importedNames[0];changes=0;dirty=false;$('draft-summary').textContent='Imported dataset · 0 new saved edits.';load();status('Imported successfully.');}catch(e){status('Import failed: '+e.message,true);}};
  window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});load();
}
async function readJSON(file){const res=await fetch(file);if(!res.ok)throw Error(`${file}: HTTP ${res.status}`);return res.json();}
async function init(){shell();try{const [c,d,s]=await Promise.all([readJSON('categories.json'),readJSON('countries.json'),readJSON('settings.json').catch(()=>defaultSettings)]);if(!isRecord(c)||!isRecord(d)||!Object.keys(c).length||!Object.keys(d).length)throw Error('Invalid or empty database dictionary');categories=c;countries=d;settings={...defaultSettings,...s};for(const k of ['minimumRankCoverage','provisionalCoverage'])settings[k]=numeric(settings[k])?clamp(settings[k]):defaultSettings[k];names=Object.keys(countries).sort((a,b)=>a.localeCompare(b,'en'));groups={};for(const [k,r] of Object.entries(categories)){if(!isRecord(r))throw Error(`Invalid category definition: ${k}`);const g=r.group??'Other';if(!own(groups,g))Object.defineProperty(groups,g,{value:[],enumerable:true});groups[g].push(k);}recalculate();({index:ranking,country:profile,sources:sourcesPage,compare,methodology,editor}[page]??ranking)();}catch(e){$('main').innerHTML=`<div class="panel"><h1>Unable to load the database</h1><p>${esc(e.message)}</p><p>Serve the folder using a local HTTP server or GitHub Pages. Opening the HTML file directly may block JSON loading. From the project folder, run:</p><div class="formula">python -m http.server 8000</div><p>Then open <a href="http://localhost:8000">http://localhost:8000</a>. Check your JSON files for syntax errors.</p></div>`;console.error(e);}}
init();
