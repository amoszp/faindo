/* =====================================================================
   MODELO DE DATOS
   - Personas, lugares y objetos se enlazan por ID, nunca por nombre.
   - Un lugar es un solo tipo de cosa a cualquier nivel (parent = null en la raíz).
   - Al borrar un lugar o una persona se marca "deleted" (el historial sigue
     sabiendo cómo se llamaba) y nada de lo que contenía se pierde.
   ===================================================================== */
let ME='p-yo';
const MIN=60000, HOUR=60*MIN, DAY=24*HOUR;

/* Tipos de sitio: datos editables (Ajustes › Tipos de sitio), no una lista fija.
   view: cómo se ve por dentro → 'cards' (tarjetas), 'mueble' (frontal con cajones y baldas), 'armario' (frontal con puertas)
   slot: cómo se dibuja dentro de un mueble → 'cajon', 'balda', 'caja' u 'otro' */
const VIEWS={cards:'Tarjetas', mueble:'Mueble con cajones y baldas', armario:'Armario con puertas', cama:'Cama con sitio debajo'};
const SLOTS={cajon:'Como cajón', balda:'Como balda', hueco:'Como hueco abierto', barra:'Como barra de perchas', caja:'Como caja', columna:'Como columna', encima:'Encima del mueble', otro:'Como espacio'};
/* Aspecto de cada mueble: color de fuera, color de dentro (armarios), tiradores y número de puertas */
const COLORS={gris:['Gris','#394152'], madera:['Madera','#A9804F'], blanco:['Blanco','#F2F0EB'], negro:['Negro','#1E2128']};
const HANDLES={barra:'Barra', pomo:'Pomo', ninguno:'Sin tirador'};
function lookOf(p){ return Object.assign({color:'gris', inner:'gris', handle:'barra', doors:2}, p && p.look || {}); }
let KINDS;
function K(label,icon,view='cards',slot='otro'){ return {label,icon,view,slot,furniture:view!=='cards',doors:view==='armario'}; }
function kindOrder(){ return Object.keys(KINDS).filter(k=>!KINDS[k].deleted); }
function kind(id){ return KINDS[id] || K('Sitio','ic-cube'); }
/* Iconos disponibles para tipos de sitio (familia Phosphor) */
const ICON_CHOICES=[
  ['ic-house','Casa'],['ic-buildings','Edificio'],['ic-car','Coche'],['ic-bicycle','Bici'],['ic-door','Puerta'],['ic-bed','Cama'],
  ['ic-couch','Sofá'],['ic-bathtub','Baño'],['ic-cooking-pot','Cocina'],['ic-desk','Escritorio'],['ic-office-chair','Silla'],['ic-briefcase','Trabajo'],
  ['ic-garage','Garaje'],['ic-warehouse','Almacén'],['ic-tree','Jardín'],['ic-plant','Planta'],['ic-door-open','Armario'],['ic-armchair','Mueble'],
  ['ic-tray','Cajón'],['ic-rows','Balda'],['ic-package','Caja'],['ic-basket','Cesta'],['ic-backpack','Mochila'],['ic-suitcase','Maleta'],
  ['ic-toolbox','Herramientas'],['ic-books','Libros'],['ic-t-shirt','Ropa'],['ic-baby','Bebé'],['ic-lamp','Lámpara'],['ic-television','Tele'],
  ['ic-game-controller','Juegos'],['ic-laptop','Ordenador'],['ic-first-aid-kit','Botiquín'],['ic-cat','Gato'],['ic-dog','Perro'],['ic-star','Estrella'],
  ['ic-shapes','Formas'],['ic-coat-hanger','Perchas'],['ic-square','Hueco'],['ic-columns','Columnas'],['ic-arrow-line-up','Encima'],['ic-cube','Otro'],
];

let PEOPLE=[], PLACES=[], OBJECTS=[], PINS=[];
function defaultKinds(){
  return {
    casa:       K('Casa o edificio','ic-house'),
    vehiculo:   K('Vehículo','ic-car'),
    habitacion: K('Habitación o zona','ic-door'),
    armario:    K('Armario con puertas','ic-door-open','armario'),
    mueble:     K('Mueble','ic-armchair','mueble'),
    cama:       K('Cama','ic-bed','cama'),
    cajon:      K('Cajón','ic-tray','cards','cajon'),
    balda:      K('Balda','ic-rows','cards','balda'),
    hueco:      K('Hueco abierto','ic-square','cards','hueco'),
    barra:      K('Barra de perchas','ic-coat-hanger','cards','barra'),
    columna:    K('Columna','ic-columns','mueble','columna'),
    encima:     K('Encima del mueble','ic-arrow-line-up','cards','encima'),
    caja:       K('Caja o contenedor','ic-package','cards','caja'),
    otro:       K('Otro','ic-cube'),
  };
}
KINDS=defaultKinds();

/* ---------- Consultas ---------- */
const livePeople=()=>PEOPLE.filter(p=>!p.deleted);
const livePlaces=()=>PLACES.filter(p=>!p.deleted);
const person=id=>PEOPLE.find(p=>p.id===id);
const place=id=>PLACES.find(p=>p.id===id);
const childrenOf=id=>livePlaces().filter(p=>p.parent===id);
const objectsAt=id=>OBJECTS.filter(o=>o.place===id);
function pathOf(id){ const out=[]; let p=place(id); while(p){ out.unshift(p); p=p.parent?place(p.parent):null; } return out; }
function rootOf(id){ return pathOf(id)[0]; }
function descendants(id){ const s=new Set(); (function walk(pid){ childrenOf(pid).forEach(c=>{ s.add(c.id); walk(c.id); }); })(id); return s; }
function objectsUnder(id){ const ids=descendants(id); ids.add(id); return OBJECTS.filter(o=>ids.has(o.place)); }
function placeName(id){ const p=place(id); return p? p.name : 'Sitio sin nombre'; }
function placePathText(id){ return pathOf(id).map(p=>p.name).join(' › '); }
function personName(id){ const p=person(id); return p? p.name : 'Alguien'; }
function newId(prefix){ return prefix+'-'+Date.now().toString(36)+Math.random().toString(36).slice(2,8); }
const PHOTO_RE=/^f_[a-f0-9]{24}$/;
const hasPhoto=id=>typeof id==='string' && PHOTO_RE.test(id);
function photoURL(id){ return '/api/photos/'+id; }
function thumbHTML(photo,fallback){ return hasPhoto(photo) ? '<img src="'+photoURL(photo)+'" alt="" loading="lazy" decoding="async">' : icon(fallback); }
function hashNum(s){ let h=0; for(const c of String(s)) h=(h*31+c.charCodeAt(0))|0; return Math.abs(h); }
function isOverdue(o){ return !!(o.lent && o.lent.due && o.lent.due < Date.now()); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function icon(id,cls=''){ return '<svg class="icon '+cls+'" aria-hidden="true"><use href="#'+id+'"/></svg>'; }
function ownersText(o){
  if(o.owners.length===1) return o.owners[0]===ME ? 'Tuyo' : 'De '+personName(o.owners[0]);
  return 'Compartido: '+o.owners.map(personName).join(', ');
}

/* ---------- Fechas (formato local, 24 h) ---------- */
const MESES=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
function hhmm(t){ const d=new Date(t); return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); }
function dayMonth(t){ const d=new Date(t); return d.getDate()+' '+MESES[d.getMonth()]; }
function relTime(t){
  const d=new Date(t), today=new Date(); today.setHours(0,0,0,0);
  const diffDays=Math.floor((today.getTime()-new Date(d).setHours(0,0,0,0))/DAY);
  if(Date.now()-t<2*MIN) return 'Justo ahora';
  if(diffDays<=0) return 'Hoy, '+hhmm(t);
  if(diffDays===1) return 'Ayer, '+hhmm(t);
  if(diffDays<7) return 'Hace '+diffDays+' días';
  if(diffDays<30){ const w=Math.round(diffDays/7); return 'Hace '+w+(w===1?' semana':' semanas'); }
  if(diffDays<365){ const m=Math.round(diffDays/30); return 'Hace '+m+(m===1?' mes':' meses'); }
  return dayMonth(t)+' '+d.getFullYear();
}

/* =====================================================================
   BÚSQUEDA: sin tildes, sin mayúsculas, singular/plural aproximado.
   Busca también en personas (dueños, a quién se prestó, de quién es el sitio).
   ===================================================================== */
function normalize(s){
  var diacritics = new RegExp(String.fromCharCode(91,768,45,879,93), 'g');
  return String(s||'').toLowerCase().normalize('NFD').replace(diacritics,'').trim();
}
function singularize(s){
  return s.endsWith('es') ? s.slice(0,-2) : (s.endsWith('s') ? s.slice(0,-1) : s);
}
function tokenMatches(needle, haystack){
  const n=normalize(needle), h=normalize(haystack);
  if(!n) return false;
  if(h.includes(n)) return true;
  return singularize(h).includes(singularize(n));
}
function searchObjects(query){
  const q=normalize(query);
  if(!q) return [];
  return OBJECTS.map(o=>{
    const path=pathOf(o.place);
    const pathText=path.map(p=>p.name).join(' ');
    const peopleText=[...o.owners.map(personName), o.lent?personName(o.lent.person):'', path[0]&&path[0].owner?personName(path[0].owner):''].join(' ');
    let field=null;
    if(tokenMatches(q,o.name)) field='nombre';
    else if(o.tags.some(t=>tokenMatches(q,t))) field='etiqueta';
    else if(statusTags(o).some(t=>tokenMatches(q,t))) field='estado';
    else if(tokenMatches(q,peopleText)) field='persona';
    else if(tokenMatches(q,o.desc)) field='descripcion';
    else if(tokenMatches(q,o.uso)) field='uso';
    else if(tokenMatches(q,pathText)) field='lugar';
    return field? {o,field} : null;
  }).filter(Boolean);
}

/* =====================================================================
   HISTORIAL (deshacer en acciones difíciles de revertir, D-261)
   ===================================================================== */
let undoSnapshot=null;
function snapshot(){ undoSnapshot=JSON.parse(JSON.stringify({PEOPLE,PLACES,OBJECTS,KINDS,PINS})); }
function restoreSnapshot(){ if(!undoSnapshot) return; ({PEOPLE,PLACES,OBJECTS,KINDS,PINS}=JSON.parse(JSON.stringify(undoSnapshot))); undoSnapshot=null; }

/* =====================================================================
   RENDER: piezas comunes
   ===================================================================== */
function lendBadgeHTML(o){
  if(!o.lent) return '';
  return isOverdue(o)
    ? '<span class="badge-lent overdue">'+icon('ic-warn')+'Con retraso</span>'
    : '<span class="badge-lent ok">'+icon('ic-users')+'Prestado</span>';
}
/* Estado del préstamo como etiquetas automáticas: se buscan igual que las demás */
function statusTags(o){ return o.lent ? (isOverdue(o)? ['prestado','con retraso'] : ['prestado']) : []; }
function objCardHTML(o, matchTag, {noLend=false}={}){
  const tagsHTML = o.tags.slice(0,3).map(t=>'<span class="chip'+(t===matchTag?' match':'')+'">'+esc(t)+'</span>').join('');
  const ownerLine = (o.owners.length===1 && o.owners[0]===ME) ? '' : '<div class="obj-owner">'+icon('ic-user')+esc(ownersText(o))+'</div>';
  return '<button class="obj-card" data-open="'+o.id+'">'
    + '<div class="thumb">'+thumbHTML(o.photo,'ic-package')+'</div>'
    + '<div class="obj-info">'
      + '<div class="obj-name">'+esc(o.name)+'</div>'
      + '<div class="obj-place">'+icon('ic-pin')+'<span>'+esc(placePathText(o.place))+'</span></div>'
      + ownerLine
      + (tagsHTML?'<div class="obj-tags">'+tagsHTML+'</div>':'')
    + '</div>'
    + (noLend? '' : lendBadgeHTML(o))
  + '</button>';
}
function countLabel(n, one, many){ return n+' '+(n===1?one:many); }
function placeMetaText(p){
  const objs=objectsUnder(p.id).length, subs=descendants(p.id).size;
  const parts=[];
  parts.push(objs? countLabel(objs,'objeto','objetos') : 'Vacío');
  if(subs) parts.push(countLabel(subs,'sitio','sitios'));
  return parts.join(' · ');
}
function placeCardHTML(p){
  const root=!p.parent;
  const owner = root && p.owner && p.owner!==ME ? '<div class="owner">'+icon('ic-user')+'De '+esc(personName(p.owner))+'</div>' : '';
  return '<button class="pcard" data-place="'+p.id+'">'
    + '<div class="pic">'+thumbHTML(p.photo,kind(p.kind).icon)+'</div>'
    + '<div class="nm">'+esc(p.name)+'</div>'
    + owner
    + '<div class="meta">'+placeMetaText(p)+'</div>'
  + '</button>';
}
function addCardHTML(label, attrs){ return '<button class="pcard add" '+attrs+'><div class="pic">'+icon('ic-plus')+'</div>'+label+'</button>'; }

/* =====================================================================
   PANTALLAS
   ===================================================================== */
function renderInicio(){
  const hasPlaces=livePlaces().length>0;
  document.getElementById('inicio-main').hidden=!hasPlaces;
  const emptyEl=document.getElementById('inicio-empty');
  emptyEl.hidden=hasPlaces;
  if(!hasPlaces){
    emptyEl.innerHTML='<div class="onboard">'
      + '<div class="big-icon">'+icon('ic-house')+'</div>'
      + '<h2>Empieza por tus lugares</h2>'
      + '<p>Un lugar es donde guardas cosas. Crea el primero y luego ve entrando: habitaciones, muebles, cajones y cajas, tan dentro como quieras.</p>'
      + '<div class="examples"><span class="chip">Casa</span><span class="chip">Coche</span><span class="chip">Oficina</span><span class="chip">Trastero</span></div>'
      + '<button class="btn primary lg full" data-new-place="">'+icon('ic-plus')+'Crear el primer lugar</button>'
      + '</div>';
    return;
  }
  renderPins();
  // En Inicio no se muestran préstamos (Moe): se buscan como etiqueta en Buscar
  const recent = OBJECTS.slice().sort((a,b)=>b.seen-a.seen).slice(0,5);
  document.getElementById('inicio-recent').innerHTML = recent.map(o=>objCardHTML(o,null,{noLend:true})).join('') || '<div class="empty compact">Aún no hay objetos. Añade el primero con el botón +.</div>';
}

/* Sitios habituales: los que eliges tú; si no has elegido ninguno, los que más usas */
function usageScore(p){
  const recent=objectsUnder(p.id).filter(o=>Date.now()-o.seen < 14*DAY).length;
  return recent*10 + objectsUnder(p.id).length;
}
function renderPins(){
  let list=PINS.map(place).filter(p=>p && !p.deleted);
  const chosen=list.length>0;
  if(!chosen){
    list=livePlaces().filter(p=>p.parent && !kind(p.kind).furniture && kind(p.kind).slot==='otro')
      .sort((a,b)=>usageScore(b)-usageScore(a)).slice(0,2);
  }
  document.getElementById('pins-title').textContent = chosen ? 'Tus sitios' : 'Los que más usas';
  document.getElementById('inicio-pins').innerHTML = list.map((p,i)=>{
    const wide = list.length%2===1 && i===list.length-1;
    return '<button class="hcard'+(wide?' wide':'')+'" data-place="'+p.id+'">'
      + '<span class="pic">'+icon(kind(p.kind).icon)+'</span>'
      + '<span class="tx"><span class="nm">'+esc(p.name)+'</span>'
      + (p.parent ? '<span class="in">En '+esc(placeName(p.parent))+'</span>' : (p.owner && p.owner!==ME ? '<span class="in">De '+esc(personName(p.owner))+'</span>' : ''))
      + '</span><span class="meta">'+placeMetaText(p)+'</span></button>';
  }).join('');
}

function renderSearch(){
  const query=document.getElementById('search-input').value;
  const hint=document.getElementById('search-hint');
  const results=document.getElementById('search-results');
  if(!query){ results.innerHTML=''; hint.hidden=false; return; }
  hint.hidden=true;
  const matches=searchObjects(query);
  if(matches.length===0){
    results.innerHTML='<div class="empty">'+icon('ic-search')+'Sin resultados para "'+esc(query)+'".</div>';
    return;
  }
  results.innerHTML = matches.map(({o,field})=>{
    const matchTag = field==='etiqueta' ? o.tags.find(t=>tokenMatches(query,t)) : null;
    return objCardHTML(o, matchTag);
  }).join('');
}

/* ---- Lugares raíz: tarjetas o lista ---- */
let placesView='cards';
function renderPlacesRoot(){
  const root=document.getElementById('places-root');
  document.querySelectorAll('#places-view-seg button').forEach(b=>b.setAttribute('aria-pressed', String(b.dataset.view===placesView)));
  const tops=childrenOf(null);
  document.getElementById('places-view-seg').hidden = tops.length===0;
  if(tops.length===0){
    root.innerHTML='<div class="onboard">'
      + '<div class="big-icon">'+icon('ic-folders')+'</div>'
      + '<h2>Aún no hay lugares</h2>'
      + '<p>Crea tus propios lugares, como tu casa, el coche o la casa de alguien, y dentro de cada uno todos los niveles que necesites.</p>'
      + '<button class="btn primary lg full" data-new-place="">'+icon('ic-plus')+'Crear lugar</button>'
      + '</div>';
    return;
  }
  if(placesView==='cards'){
    root.innerHTML='<div class="card-grid">'+tops.map(placeCardHTML).join('')+addCardHTML('Crear lugar','data-new-place=""')+'</div>';
  } else {
    root.innerHTML='<div style="margin-top:16px">'+treeHTML(null)+'</div>'
      + '<button class="btn full" data-new-place="" style="margin-top:12px">'+icon('ic-plus')+'Crear lugar</button>';
  }
}
function treeHTML(parentId){
  return childrenOf(parentId).map(n=>{
    const count=objectsUnder(n.id).length;
    const kids=childrenOf(n.id).length>0;
    return '<div class="place-node'+(openTree.has(n.id)?' open':'')+'" data-node="'+n.id+'">'
      + '<div class="place-row">'
        + '<button class="row-main" '+(kids?'data-expand="'+n.id+'" aria-expanded="'+openTree.has(n.id)+'"':'data-place="'+n.id+'"')+'>'
          + icon(kind(n.kind).icon,'pin')
          + '<span class="pn">'+esc(n.name)+'</span>'
          + '<span class="pc">'+(count>0? count+' obj.':'vacío')+'</span>'
          + (kids? icon('ic-caret','caret') : '')
        + '</button>'
        + '<button class="open-btn" data-place="'+n.id+'" aria-label="Abrir '+esc(n.name)+'">'+icon('ic-arrows')+'</button>'
      + '</div>'
      + (kids ? '<div class="place-children">'+treeHTML(n.id)+'</div>' : '')
    + '</div>';
  }).join('');
}
const openTree=new Set();

/* ---- Un lugar a cualquier nivel ---- */
const openDoors=new Set();
let openComp=null;
function renderPlace(id){
  const p=place(id);
  if(!p || p.deleted){ back(); return; }
  const path=pathOf(id);
  document.getElementById('place-crumbs').innerHTML =
    '<button class="crumb-link" data-tab-link="lugares">Lugares</button>'
    + path.slice(0,-1).map(a=>'<span class="sep">›</span><button class="crumb-link" data-place="'+a.id+'">'+esc(a.name)+'</button>').join('');
  const k=kind(p.kind);
  const root=path[0];
  const meta=['<span>'+icon(k.icon)+esc(k.label)+'</span>'];
  if(root.owner && root.owner!==ME) meta.push('<span>'+icon('ic-user')+'De '+esc(personName(root.owner))+'</span>');
  meta.push('<span>'+placeMetaText(p)+'</span>');
  let html='<div class="place-head">'
    + '<div class="pic">'+thumbHTML(p.photo,k.icon)+'</div>'
    + '<div class="tx"><h2>'+esc(p.name)+'</h2><div class="meta">'+meta.join('')+'</div></div>'
    + '<button class="icon-btn" id="place-menu" aria-label="Opciones de '+esc(p.name)+'">'+icon('ic-dots')+'</button>'
  + '</div>'
  + (p.desc?'<p class="place-desc">'+esc(p.desc)+'</p>':'');

  const kids=childrenOf(id);
  const here=objectsAt(id);
  if(k.furniture){
    html+=furnitureHTML(p,kids);
    const bed=k.view==='cama';
    html+='<div class="row-actions">'
      + (bed ? '<button class="btn" data-new-place="'+id+'" data-kind="caja">'+icon('ic-plus')+'Añadir caja debajo</button>'
             : '<button class="btn" data-new-place="'+id+'" data-kind="cajon">'+icon('ic-plus')+'Añadir cajón o balda</button>')
      + '<button class="btn" data-add-object="'+id+'">'+icon('ic-plus')+(bed?'Añadir objeto suelto debajo':'Añadir objeto aquí')+'</button>'
      + '<button class="btn" data-parts="'+id+'">'+icon('ic-arrows')+'Ordenar y cambiar partes</button>'
      + '</div>';
    if(here.length) html+='<div class="section-title">'+(bed?'Sueltos debajo de la cama':'Sueltos en el mueble')+'</div><div class="obj-list">'+here.map(o=>objCardHTML(o)).join('')+'</div>';
  } else {
    const addLabel = p.kind==='casa' ? 'Añadir habitación o zona' : (p.kind==='vehiculo' ? 'Añadir una zona' : 'Añadir algo dentro');
    html+='<div class="section-title">Dentro</div>'
      + '<div class="card-grid">'+kids.map(placeCardHTML).join('')+addCardHTML(addLabel,'data-new-place="'+id+'"')+'</div>';
    html+='<div class="section-title">Objetos aquí</div>'
      + (here.length? '<div class="obj-list">'+here.map(o=>objCardHTML(o)).join('')+'</div>' : '<div class="empty compact">Nada guardado directamente aquí.</div>')
      + '<button class="btn full" data-add-object="'+id+'" style="margin-top:12px">'+icon('ic-plus')+'Añadir objeto aquí</button>';
  }
  document.getElementById('place-body').innerHTML=html;
}

/* Partes que se abren en un panel debajo del mueble (las estrechas, las de encima y las cajas de la cama) */
let narrowIds=new Set();
const slotOf=c=>kind(c.kind).slot||'otro';
function countTxt(c){ const n=objectsUnder(c.id).length; return n? countLabel(n,'objeto','objetos') : 'Vacío'; }
/* Etiqueta discreta: el nombre y, solo si hay algo dentro, cuántos objetos */
function badgeHTML(c){ const n=objectsUnder(c.id).length; return n? '<span class="cf-badge">'+countLabel(n,'objeto','objetos')+'</span>' : ''; }
function standingHTML(c,max=4){
  return childrenOf(c.id).slice(0,3).map(()=>'<span class="shelf-item box" style="height:30px">'+icon('ic-package')+'</span>').join('')
    + objectsAt(c.id).slice(0,max).map(o=>'<span class="shelf-item" style="height:'+(22+((hashNum(o.id)*7)%3)*9)+'px">'+icon('ic-package')+'</span>').join('');
}
function insideHTML(c){
  const inside = childrenOf(c.id).map(s=>'<button class="in-item" data-place="'+s.id+'">'+icon(kind(s.kind).icon)+esc(s.name)+'<span class="in-sub">'+placeMetaText(s)+'</span></button>').join('')
    + objectsAt(c.id).map(o=>'<button class="in-item" data-open="'+o.id+'">'+icon('ic-package')+esc(o.name)+(o.lent?'<span class="in-sub">'+(isOverdue(o)?'Con retraso':'Prestado')+'</span>':'')+'</button>').join('');
  return (inside? '<div class="in-list">'+inside+'</div>' : '<div class="empty-in">Vacío por ahora.</div>');
}
function panelHTML(furnId){
  if(!openComp || !narrowIds.has(openComp)) return '';
  const c=place(openComp); if(!c) return '';
  const path=pathOf(c.id); const fi=path.findIndex(x=>x.id===furnId);
  const where=path.slice(fi+1,-1).map(x=>x.name).join(' › ');
  return '<div class="furn-panel" id="furn-panel">'
    + '<div class="fp-head"><div><b>'+esc(c.name)+'</b>'+(where?'<span>'+esc(where)+'</span>':'')+'</div>'
    + '<button class="icon-btn" data-comp-toggle="'+c.id+'" aria-label="Cerrar '+esc(c.name)+'">'+icon('ic-x')+'</button></div>'
    + '<div class="comp-box" style="margin:0;border-top:1px solid #3A3A43;border-radius:6px">'+insideHTML(c)+'</div>'
    + '<button class="btn full" data-place="'+c.id+'">'+icon(kind(c.kind).icon)+'Entrar en '+esc(c.name)+'</button>'
  + '</div>';
}
function furnitureHTML(p,kids){
  const k=kind(p.kind), L=lookOf(p);
  narrowIds=new Set();
  if(k.view==='cama') return bedHTML(p,kids,L);
  const doors=!!k.doors;
  const open=openDoors.has(p.id);
  const onTop=kids.filter(c=>slotOf(c)==='encima');
  const rest=kids.filter(c=>slotOf(c)!=='encima');
  let inner;
  if(rest.length===0){
    inner='<div class="furn-empty">Este mueble aún no tiene cajones ni baldas.<br>Añádelos para verlo por dentro.</div>';
  } else {
    inner=stackHTML(rest,0);
  }
  const top=onTop.map(c=>{
    narrowIds.add(c.id);
    return '<button class="on-top" data-comp-toggle="'+c.id+'" aria-expanded="'+(openComp===c.id)+'">'
      + '<span class="shelf-items" aria-hidden="true">'+standingHTML(c,6)+'</span>'
      + '<span class="cf-label"><span class="cf-name">'+esc(c.name)+'</span>'+badgeHTML(c)+'</span></button>';
  }).join('');
  let doorsHTML='';
  if(doors){
    const n=Math.max(1,Math.min(6,L.doors|0)), w=100/n;
    for(let i=0;i<n;i++){
      const hingeLeft = n===1 || i%2===0;
      doorsHTML+='<button class="door '+(hingeLeft?'left':'right')+(i>0&&i<n-1?' inner':'')+'" data-doors="'+p.id+'" aria-label="Abrir puertas" tabindex="'+(!open&&i===0?0:-1)+'" style="left:'+(i*w)+'%;right:auto;width:'+w+'%"><span class="door-panel"></span><span class="door-handle"></span></button>';
    }
  }
  let html='<div class="furn-wrap">'+top+'<div class="furn look-'+L.color+' h-'+L.handle+(doors?' has-doors':'')+(open?' open':'')+'" id="furn">'
    + '<div class="furn-top"></div>'
    + '<div class="furn-body">'
      + '<div class="furn-interior in-'+(doors?L.inner:L.color)+'">'+inner+'</div>'
      + doorsHTML
    + '</div>'
    + '<div class="furn-feet"><span></span><span></span></div>'
  + '</div>';
  html+=panelHTML(p.id);
  if(doors) html+='<button class="btn full doors-btn" data-doors="'+p.id+'">'+icon('ic-door-open')+(open?'Cerrar puertas':'Abrir puertas')+'</button>';
  return html+'</div>';
}
/* Apila las partes de arriba abajo; las columnas seguidas van una al lado de otra */
function stackHTML(list,depth){
  let out='', i=0;
  while(i<list.length){
    if(slotOf(list[i])==='columna'){
      const cols=[];
      while(i<list.length && slotOf(list[i])==='columna'){ cols.push(list[i]); i++; }
      out+='<div class="furn-row split">'+cols.map(c=>{
        const kids=childrenOf(c.id).filter(x=>slotOf(x)!=='encima');
        return '<div class="furn-col">'+(depth===0?'<div class="col-cap">'+esc(c.name)+'</div>':'')
          + (kids.length? stackHTML(kids,depth+1) : '<div class="furn-empty" style="padding:12px 4px">Vacía</div>')+'</div>';
      }).join('')+'</div>';
    } else { out+=compHTML(list[i],depth); i++; }
  }
  return out;
}
function compHTML(c,depth=0){
  const isOpen=openComp===c.id;
  const slot = slotOf(c);
  const narrow=depth>=1;
  if(narrow) narrowIds.add(c.id);
  const label='<span class="cf-label" aria-label="'+esc(c.name)+', '+countTxt(c)+'"><span class="cf-name">'+esc(c.name)+'</span>'+badgeHTML(c)+'</span>';
  let face;
  if(slot==='cajon'){
    face='<span class="handle" aria-hidden="true"></span>'+label;
  } else if(slot==='barra'){
    const n=Math.min(narrow?5:10, Math.max(3, objectsUnder(c.id).length*3));
    const shades=['#55607A','#3F4A60','#7A8499','#6B5A62','#4E5B52','#8A7F6E'];
    const hang=Array.from({length:n},(_,i)=>'<span class="hanger">'+icon('ic-coat-hanger')+'<span class="garment" style="height:'+(38+((i*13)%4)*7)+'px;background:linear-gradient(180deg,'+shades[(i*5)%6]+','+shades[(i*5)%6]+'cc)"></span></span>').join('');
    face='<span class="rail" aria-hidden="true"></span><span class="hangers" aria-hidden="true">'+hang+'</span>'+label;
  } else {
    face=label+(depth>=2?'':'<span class="shelf-items" aria-hidden="true">'+standingHTML(c,narrow?2:4)+'</span>');
  }
  const cls='comp comp-'+slot+(narrow?' narrow':'')+(isOpen && !narrow?' open':'');
  return '<div class="'+cls+'" data-comp="'+c.id+'">'
    + '<button class="comp-face" data-comp-toggle="'+c.id+'" aria-expanded="'+isOpen+'"'+(isOpen&&narrow?' style="outline:2px solid var(--accent);outline-offset:-2px"':'')+'>'+face+'</button>'
    + (narrow? '' : '<div class="comp-inside"><div class="comp-inside-inner"><div class="comp-box">'
      + insideHTML(c)
      + '<button class="btn full" data-place="'+c.id+'">'+icon(kind(c.kind).icon)+'Entrar en '+esc(c.name)+'</button>'
    + '</div></div></div>')
  + '</div>';
}
/* Cama vista de frente, con lo que hay debajo */
function bedHTML(p,kids,L){
  kids.forEach(c=>narrowIds.add(c.id));
  const loose=objectsAt(p.id);
  const boxes=kids.map(c=>'<button class="bed-box" data-comp-toggle="'+c.id+'" aria-expanded="'+(openComp===c.id)+'">'+icon(kind(c.kind).icon)+esc(c.name)+'</button>').join('');
  const pile=loose.length? '<span class="bed-loose" aria-hidden="true">'+loose.slice(0,8).map(o=>'<span style="height:'+(10+((o.id*5)%3)*7)+'px"></span>').join('')+'</span>' : '';
  const cap=[kids.length? countLabel(kids.length,'caja','cajas') : '', loose.length? countLabel(loose.length,'cosa suelta','cosas sueltas') : ''].filter(Boolean).join(' y ');
  return '<div class="furn-wrap"><div class="furn bed look-'+L.color+'" id="furn">'
    + '<div class="bed-frame"><div class="bed-head"></div><div class="bed-mid"><div class="bed-top" aria-hidden="true"><span class="bed-pillow"></span><span class="bed-duvet"></span></div><div class="bed-mattress"></div><div class="bed-base"></div>'
    + '<div class="bed-under">'+(boxes||pile? boxes+pile : '<span class="furn-empty" style="padding:8px;width:100%">Nada debajo todavía</span>')+'</div>'
    + '</div><div class="bed-foot"></div></div><div class="bed-floor"></div>'
    + (cap? '<div class="bed-cap">Debajo: '+cap+'</div>' : '')
  + '</div>'+panelHTML(p.id)+'</div>';
}

/* ---- Detalle de objeto ---- */
let currentDetailId=null;
function renderDetail(id){
  const o=OBJECTS.find(x=>x.id===id);
  if(!o){ back(); return; }
  currentDetailId=o.id;
  document.getElementById('detalle-crumb').textContent = placePathText(o.place);
  document.getElementById('detalle-nombre').textContent=o.name;
  const path=pathOf(o.place);
  document.getElementById('detalle-lugar').innerHTML = path.map((p,i)=>(i?'<span class="sep">›</span>':'')+'<button class="crumb-link'+(i===path.length-1?' last':'')+'" data-place="'+p.id+'">'+esc(p.name)+'</button>').join('');
  document.getElementById('detalle-owners').innerHTML = o.owners.map(pid=>'<span class="person-chip">'+icon('ic-user')+esc(personName(pid))+'</span>').join('');
  document.getElementById('detalle-visto').textContent = relTime(o.seen);
  document.getElementById('detalle-uso').textContent = o.uso || 'Sin indicar';
  document.getElementById('detalle-desc').textContent = o.desc || 'Sin descripción';
  document.getElementById('detalle-tags').innerHTML = o.tags.length? o.tags.map(t=>'<span class="chip">'+esc(t)+'</span>').join('') : '<span class="fv">Sin etiquetas</span>';
  const dp=document.getElementById('detalle-photo'); dp.classList.toggle('has-photo',hasPhoto(o.photo)); dp.innerHTML = thumbHTML(o.photo,'ic-package');

  const lendSlot=document.getElementById('detalle-lend-slot');
  if(o.lent){
    const od=isOverdue(o);
    lendSlot.innerHTML = '<div class="lend-card '+(od?'overdue':'ok')+'">'
      + icon(od?'ic-warn':'ic-users')
      + '<div class="lb"><div class="lt">Prestado a '+esc(personName(o.lent.person))+'</div>'
      + '<div class="ld">Desde el '+dayMonth(o.lent.since)+(o.lent.due? ' · '+(od?'Debía volver el ':'Vuelve el ')+dayMonth(o.lent.due) : '')+'</div>'
      + '<button class="btn" id="btn-returned">'+icon('ic-check')+'Marcar como devuelto</button></div>'
    + '</div>';
  } else lendSlot.innerHTML='';

  document.getElementById('detalle-historial').innerHTML = o.history.map((h,i)=>{
    const isCur=i===o.history.length-1;
    const p=place(h.place);
    const name = p ? placePathText(h.place)+(p.deleted?' (ya no existe)':'') : 'Sitio eliminado';
    return '<div class="history-row">'+icon('ic-clock')+'<span><span'+(isCur?' class="cur"':'')+'>'+esc(name)+'</span><span class="when">'+relTime(h.at)+'</span></span></div>';
  }).join('');
}

/* =====================================================================
   GESTIÓN: la misma lista sirve en Ajustes y en una hoja desde cualquier ventana
   ===================================================================== */
const GESTION={lugares:'Lugares', tipos:'Tipos de sitio', personas:'Personas', inicio:'Sitios en Inicio'};
function managerHTML(type){
  if(type==='personas') return peopleManagerHTML();
  if(type==='tipos') return kindsManagerHTML();
  if(type==='lugares') return placesManagerHTML();
  return pinsManagerHTML();
}
function openManager(type){ genSheet(GESTION[type], managerHTML(type), {manager:type}); }
function renderGestion(type){
  document.getElementById('gestion-crumb').textContent='Ajustes › '+GESTION[type];
  document.getElementById('gestion-body').innerHTML=managerHTML(type);
}
function kindsManagerHTML(){
  return '<p class="g-help">Lo que puede ser cada sitio, como una habitación, un mueble o una caja. Crea los tuyos con su icono y elige cómo se ven por dentro.</p>'
    + kindOrder().map(k=>{
      const n=livePlaces().filter(p=>p.kind===k).length;
      return '<div class="mrow"><button class="mmain" data-edit-kind="'+k+'">'
        + '<span class="mpic">'+icon(KINDS[k].icon)+'</span>'
        + '<span class="mt"><span class="mn">'+esc(KINDS[k].label)+'</span><span class="mm">'+VIEWS[KINDS[k].view]+' · '+(n?countLabel(n,'sitio','sitios'):'Sin usar')+'</span></span>'
        + icon('ic-caret','caret')
      + '</button></div>';
    }).join('')
    + '<button class="btn primary full lg" data-add-kind style="margin-top:12px">'+icon('ic-plus')+'Añadir tipo de sitio</button>';
}
function placesManagerHTML(){
  const add='<button class="btn primary full lg" data-new-place="" style="margin-top:12px">'+icon('ic-plus')+'Crear lugar</button>';
  if(!livePlaces().length) return '<p class="g-help">Aún no hay lugares.</p>'+add;
  function rows(pid,d){
    return childrenOf(pid).map(p=>{
      const pinned=PINS.includes(p.id);
      return '<div class="mrow" style="margin-left:'+(d*14)+'px">'
        + '<button class="mmain" data-edit-place="'+p.id+'"><span class="mpic">'+icon(kind(p.kind).icon)+'</span>'
        + '<span class="mt"><span class="mn">'+esc(p.name)+'</span><span class="mm">'+esc(kind(p.kind).label)+' · '+placeMetaText(p)+'</span></span></button>'
        + '<button class="mact" data-pin-toggle="'+p.id+'" aria-pressed="'+pinned+'" aria-label="'+(pinned?'Quitar de Inicio: ':'Mostrar en Inicio: ')+esc(p.name)+'">'+icon('ic-push-pin')+'</button>'
      + '</div>' + rows(p.id,d+1);
    }).join('');
  }
  return '<p class="g-help">Toca un sitio para cambiarle el nombre, el tipo o dónde está, o para eliminarlo. Con la chincheta aparece en Inicio.</p>'+rows(null,0)+add;
}
function pinsManagerHTML(){
  const pinned=PINS.filter(id=>place(id) && !place(id).deleted);
  const others=[];
  (function walk(pid){ childrenOf(pid).forEach(p=>{ if(!pinned.includes(p.id)) others.push(p); walk(p.id); }); })(null);
  const row=(p,actions)=>'<div class="mrow"><div class="mmain" style="cursor:default"><span class="mpic">'+icon(kind(p.kind).icon)+'</span>'
    + '<span class="mt"><span class="mn">'+esc(p.name)+'</span><span class="mm">'+esc(p.parent? 'En '+placePathText(p.parent) : kind(p.kind).label)+'</span></span></div>'+actions+'</div>';
  return '<p class="g-help">Los sitios que más usas aparecen en tarjetas al abrir la app, en este orden.</p>'
    + '<div class="section-title" style="margin-top:0">En Inicio</div>'
    + (pinned.length ? pinned.map((id,i)=>{ const p=place(id); return row(p,
        '<button class="mact" data-pin-up="'+id+'" aria-label="Subir '+esc(p.name)+'"'+(i===0?' disabled':'')+'>'+icon('ic-arrow-up')+'</button>'
      + '<button class="mact" data-pin-down="'+id+'" aria-label="Bajar '+esc(p.name)+'"'+(i===pinned.length-1?' disabled':'')+'>'+icon('ic-arrow-down')+'</button>'
      + '<button class="mact" data-pin-toggle="'+id+'" aria-pressed="true" aria-label="Quitar de Inicio: '+esc(p.name)+'">'+icon('ic-x')+'</button>'); }).join('')
      : '<p class="g-help">Ninguno todavía. Mientras tanto, Inicio enseña los que más usas.</p>')
    + '<div class="section-title">Añadir a Inicio</div>'
    + (others.length ? others.map(p=>row(p,'<button class="mact" data-pin-toggle="'+p.id+'" aria-pressed="false" aria-label="Mostrar en Inicio: '+esc(p.name)+'">'+icon('ic-plus')+'</button>')).join('') : '<p class="g-help">Ya están todos.</p>');
}
function togglePin(id){
  if(PINS.includes(id)) PINS=PINS.filter(x=>x!==id); else PINS.push(id);
  refresh();
}
function movePin(id,dir){
  const i=PINS.indexOf(id), j=i+dir;
  if(i<0||j<0||j>=PINS.length) return;
  [PINS[i],PINS[j]]=[PINS[j],PINS[i]];
  refresh();
}

/* ---- Personas ---- */
function peopleManagerHTML(){
  return '<p class="g-help">Sirven para decir de quién es cada cosa, a quién se la has prestado y de quién es un lugar. Si cambias un nombre, cambia en todas partes.</p>'
    + peopleRowsHTML()
    + '<button class="btn primary full lg" data-add-person style="margin-top:12px">'+icon('ic-user-plus')+'Añadir persona</button>';
}
function peopleRowsHTML(){
  return livePeople().map(p=>{
    const owns=OBJECTS.filter(o=>o.owners.includes(p.id)).length;
    const lent=OBJECTS.filter(o=>o.lent && o.lent.person===p.id).length;
    const places=livePlaces().filter(pl=>!pl.parent && pl.owner===p.id && p.id!==ME).length;
    const meta=[countLabel(owns, p.me?'objeto tuyo':'objeto suyo', p.me?'objetos tuyos':'objetos suyos')];
    if(lent) meta.push(countLabel(lent,'prestado','prestados'));
    if(places) meta.push(countLabel(places,'lugar suyo','lugares suyos'));
    return '<button class="person-row" data-person="'+p.id+'">'
      + '<span class="av">'+icon('ic-user')+'</span>'
      + '<span class="pt"><span class="pnm">'+esc(p.name)+(p.me?'<span class="you-badge">Tú</span>':'')+'</span><span class="pmeta">'+meta.join(' · ')+'</span></span>'
      + icon('ic-caret','caret')
    + '</button>';
  }).join('');
}
function renderSettings(){
  document.getElementById('sv-lugares').textContent=livePlaces().length;
  document.getElementById('sv-tipos').textContent=kindOrder().length;
  document.getElementById('sv-personas').textContent=livePeople().length;
  document.getElementById('sv-pins').textContent=PINS.filter(id=>place(id)&&!place(id).deleted).length;
  document.getElementById('sv-tema').textContent=MODES[mode];
  document.getElementById('sv-user').textContent=account? (account.displayName? account.displayName+' · ' : '')+account.username : '';
}

/* =====================================================================
   NAVEGACIÓN (pila con parámetros)
   ===================================================================== */
let stack=[{name:'inicio'}];
const TAB_SCREENS=['inicio','buscar','lugares','ajustes'];
function go(name,arg,{reset=false}={}){
  if(reset) stack=[];
  openComp=null;
  stack.push({name,arg});
  render(true);
}
function back(){
  stack.pop();
  if(!stack.length) stack=[{name:'inicio'}];
  openComp=null;
  render(true);
}
function render(scrollTop=false){
  const cur=stack[stack.length-1];
  const screenId = cur.name==='place' ? 'place' : cur.name;
  document.querySelectorAll('.screen').forEach(s=>s.classList.toggle('active', s.id==='screen-'+screenId));
  const tabOf = s => s.name==='place' ? 'lugares' : (s.name==='gestion' ? 'ajustes' : (TAB_SCREENS.includes(s.name) ? s.name : null));
  const tab = stack.slice().reverse().map(tabOf).find(Boolean) || 'inicio';
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.toggle('active', b.dataset.tab===tab));
  renderInicio();
  renderSettings();
  if(cur.name==='buscar') renderSearch();
  if(cur.name==='lugares') renderPlacesRoot();
  if(cur.name==='place') renderPlace(cur.arg);
  if(cur.name==='detalle') renderDetail(cur.arg);
  if(cur.name==='gestion') renderGestion(cur.arg);
  // Hojas abiertas: se redibujan con los datos nuevos
  genStack.forEach(bd=>{ if(bd.dataset.manager) bd.querySelector('.sheet-body').innerHTML=managerHTML(bd.dataset.manager); });
  if(partsRedraw){ if(document.getElementById('parts-body')) partsRedraw(); else partsRedraw=null; }
  if(document.getElementById('sheet-add-backdrop').classList.contains('active')){ renderOwnerChips(); renderLentChips(); setLugarField(objForm.placeId); }
  if(document.getElementById('sheet-place-backdrop').classList.contains('active')){ renderKindChips(); renderPlaceOwnerChips(); renderPfParent(); }
  if(scrollTop){ const el=document.getElementById('screen-'+screenId); if(el) el.scrollTop=0; }
  sync();
}
const refresh=()=>render(false);

document.querySelectorAll('.nav-btn').forEach(btn=>btn.addEventListener('click',()=>go(btn.dataset.tab,null,{reset:true})));
document.querySelectorAll('[data-back]').forEach(btn=>btn.addEventListener('click',back));

/* Delegación de clics en pantallas */
document.getElementById('screens').addEventListener('click',(e)=>{
  const t=e.target.closest('button,[data-open],[data-place]');
  if(!t) return;
  if(t.dataset.tabLink){ go(t.dataset.tabLink,null,{reset:true}); return; }
  if(t.dataset.open){ go('detalle',t.dataset.open); return; }
  if(t.dataset.expand){
    const id=t.dataset.expand; openTree.has(id)?openTree.delete(id):openTree.add(id); refresh(); return;
  }
  if(t.dataset.place){
    const cur=stack[stack.length-1];
    if(cur.name==='place'){
      // Dentro de la vista de lugares, saltar a un antepasado no apila de más
      const idx=stack.findIndex(s=>s.name==='place' && s.arg===t.dataset.place);
      if(idx>=0){ stack=stack.slice(0,idx+1); openComp=null; render(true); return; }
    }
    go('place',t.dataset.place); return;
  }
  if(t.dataset.compToggle!==undefined){
    const prev=openComp;
    openComp = openComp===t.dataset.compToggle ? null : t.dataset.compToggle;
    if(narrowIds.has(prev) || narrowIds.has(openComp)){
      // Partes estrechas: el contenido sale en un panel debajo del mueble
      const y=document.getElementById('screens').scrollTop; refresh(); document.getElementById('screens').scrollTop=y;
      if(openComp && narrowIds.has(openComp)){ const pn=document.getElementById('furn-panel'); if(pn) pn.scrollIntoView({block:'nearest',behavior:'smooth'}); }
      return;
    }
    document.querySelectorAll('.comp').forEach(c=>{
      const on=c.dataset.comp===openComp;
      c.classList.toggle('open',on);
      c.querySelector('.comp-face').setAttribute('aria-expanded',String(on));
    });
    return;
  }
  if(t.dataset.doors){
    const id=t.dataset.doors;
    const furn=document.getElementById('furn');
    if(openDoors.has(id)){
      openDoors.delete(id);
      if(openComp && !(place(openComp) && slotOf(place(openComp))==='encima')){ openComp=null; const pn=document.getElementById('furn-panel'); if(pn) pn.remove(); }
    } else openDoors.add(id);
    const open=openDoors.has(id);
    furn.classList.toggle('open',open);
    furn.querySelectorAll('.comp').forEach(c=>c.classList.remove('open'));
    const btn=document.querySelector('.doors-btn');
    if(btn) btn.innerHTML=icon('ic-door-open')+(open?'Cerrar puertas':'Abrir puertas');
    furn.querySelectorAll('.door').forEach((d,i)=>d.tabIndex = open? -1 : (i===0?0:-1));
    return;
  }
  if(t.dataset.addObject){ openObjectForm({placeId:t.dataset.addObject}); return; }
  if(t.dataset.parts){ openPartsSheet(t.dataset.parts); return; }
  if(t.dataset.quickSearch){ const si=document.getElementById('search-input'); si.value=t.dataset.quickSearch; renderSearch(); return; }
  if(t.id==='place-menu'){ openPlaceMenu(stack[stack.length-1].arg); return; }
  if(t.id==='btn-returned'){ markReturned(); return; }
  if(t.id==='inicio-search'){ go('buscar',null,{reset:true}); setTimeout(()=>document.getElementById('search-input').focus(),30); return; }
  if(t.id==='edit-pins'){ openManager('inicio'); return; }
  if(t.dataset.gestion){ go('gestion',t.dataset.gestion); return; }
});

/* Delegación común (pantallas y hojas): gestión de lugares, tipos, personas e Inicio */
document.getElementById('phone').addEventListener('click',(e)=>{
  const t=e.target.closest('button'); if(!t || t.disabled) return;
  const d=t.dataset;
  if(d.newPlace!==undefined){ openPlaceForm({parent:d.newPlace||null, kind:d.kind}); return; }
  if(d.person){ openPersonForm(d.person); return; }
  if(d.addPerson!==undefined){ openPersonForm(null); return; }
  if(d.editKind){ openKindForm(d.editKind); return; }
  if(d.addKind!==undefined){ openKindForm(null); return; }
  if(d.editPlace){ openPlaceForm({editId:d.editPlace}); return; }
  if(d.pinToggle){ togglePin(d.pinToggle); return; }
  if(d.pinUp){ movePin(d.pinUp,-1); return; }
  if(d.pinDown){ movePin(d.pinDown,1); return; }
  if(d.manage){ openManager(d.manage); return; }
});

/* Segmentado Tarjetas / Lista */
document.getElementById('places-view-seg').addEventListener('click',(e)=>{
  const b=e.target.closest('button'); if(!b) return;
  placesView=b.dataset.view; refresh();
});

/* ---- Buscar ---- */
const searchInput=document.getElementById('search-input');
const searchWrap=document.getElementById('search-field-wrap');
searchInput.addEventListener('input',()=>{
  searchWrap.classList.toggle('has-text', searchInput.value.length>0);
  renderSearch();
});
document.getElementById('search-clear').addEventListener('click',()=>{
  searchInput.value='';
  searchWrap.classList.remove('has-text');
  renderSearch();
  searchInput.focus();
});

/* =====================================================================
   SHEETS
   ===================================================================== */
let zTop=30;
function openSheet(id){ const el=document.getElementById(id); el.style.zIndex=++zTop; el.classList.add('active'); }
function closeSheet(id){ document.getElementById(id).classList.remove('active'); }
document.querySelectorAll('[data-close-sheet]').forEach(btn=>btn.addEventListener('click',()=>closeSheet(btn.getAttribute('data-close-sheet'))));
document.querySelectorAll('.sheet-backdrop').forEach(bd=>bd.addEventListener('click',(e)=>{ if(e.target===bd) closeSheet(bd.id); }));
/* Hojas que se apilan: una encima de otra (p. ej. formulario de lugar › tipos › nuevo tipo) */
const genStack=[];
function genSheet(title, bodyHTML, {manager=null}={}){
  const bd=document.createElement('div');
  bd.className='sheet-backdrop active';
  bd.style.zIndex=++zTop;
  bd.innerHTML='<div class="sheet" role="dialog" aria-modal="true"><div class="sheet-handle"></div>'
    + '<div class="sheet-head"><h2></h2><button class="back-btn" aria-label="Cerrar">'+icon('ic-x')+'</button></div>'
    + '<div class="sheet-body"></div></div>';
  bd.querySelector('h2').textContent=title;
  const body=bd.querySelector('.sheet-body');
  body.innerHTML=bodyHTML;
  if(manager) bd.dataset.manager=manager;
  bd.querySelector('.sheet-head .back-btn').onclick=()=>closeGen(bd);
  bd.addEventListener('click',(e)=>{ if(e.target===bd) closeGen(bd); });
  document.getElementById('phone').appendChild(bd);
  genStack.push(bd);
  return body;
}
function closeGen(bd){
  bd = bd || genStack[genStack.length-1];
  if(!bd) return;
  const i=genStack.indexOf(bd); if(i>=0) genStack.splice(i,1);
  bd.remove();
}

/* ---- Toast con deshacer ---- */
let toastTimer=null;
function showToast(msg,{undo=true}={}){
  document.getElementById('toast-msg').textContent=msg;
  document.getElementById('toast-undo').hidden=!undo;
  const t=document.getElementById('toast');
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(hideToast,5000);
}
function hideToast(){ document.getElementById('toast').classList.remove('show'); }
document.getElementById('toast-undo').addEventListener('click',()=>{
  restoreSnapshot();
  hideToast();
  // si la pantalla actual ya no existe, volver
  stack=stack.filter(s=>!(s.name==='place' && (!place(s.arg)||place(s.arg).deleted)) && !(s.name==='detalle' && !OBJECTS.find(o=>o.id===s.arg)));
  if(!stack.length) stack=[{name:'inicio'}];
  refresh();
});

/* ---- Selector de lugar (árbol abierto) ---- */
function openPlacePicker(onPick,{title='Elegir lugar',exclude=new Set(),allowTop=false,highlight=null,noCreate=false}={}){
  document.getElementById('picker-title').textContent=title;
  const c=document.getElementById('places-tree-picker');
  const create=document.getElementById('picker-create');
  create.hidden=noCreate;
  create.onclick=()=>{ closeSheet('sheet-places-backdrop'); openPlaceForm({parent:null, then:(nid)=>onPick(nid)}); };
  if(livePlaces().length===0){
    c.innerHTML='<div class="empty compact">Aún no hay lugares.</div>';
  } else {
    function rows(parentId,depth){
      return childrenOf(parentId).filter(p=>!exclude.has(p.id)).map(p=>
        '<button class="picker-row" data-pick="'+p.id+'" style="margin-left:'+(depth*16)+'px;width:calc(100% - '+(depth*16)+'px)">'
        + icon(kind(p.kind).icon)+'<span>'+esc(p.name)+'</span>'+(p.id===highlight?'<span class="k">Ahora aquí</span>':'')+'</button>'
        + rows(p.id,depth+1)).join('');
    }
    c.innerHTML=(allowTop?'<button class="picker-row" data-pick="">'+icon('ic-folders')+'<span>Arriba del todo (lugar propio)</span></button>':'')+rows(null,0);
    c.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>{ closeSheet('sheet-places-backdrop'); onPick(b.dataset.pick||null); });
  }
  openSheet('sheet-places-backdrop');
}

/* =====================================================================
   OBJETOS: añadir / editar / mover / borrar
   ===================================================================== */
let objForm={editingId:null, placeId:null, owners:[ME], lentTo:null, photo:false};
function photoPickHTML(id){ return hasPhoto(id) ? '<img src="'+photoURL(id)+'" alt="Foto elegida">' : icon('ic-camera')+'Tocar para añadir una foto'; }
function paintPick(el,id){ el.classList.toggle('filled',hasPhoto(id)); el.innerHTML=photoPickHTML(id); }
function renderOwnerChips(){
  const box=document.getElementById('add-owners');
  box.innerHTML=livePeople().map(p=>'<button class="pchip" data-owner="'+p.id+'" aria-pressed="'+objForm.owners.includes(p.id)+'">'+icon('ic-user')+esc(p.name)+'</button>').join('')
    +'<button class="pchip ghost" data-owner-new>'+icon('ic-user-plus')+'Añadir persona</button>';
}
function renderLentChips(){
  const box=document.getElementById('add-lent-person');
  box.innerHTML=livePeople().filter(p=>!p.me).map(p=>'<button class="pchip" data-lent="'+p.id+'" aria-pressed="'+(objForm.lentTo===p.id)+'">'+icon('ic-user')+esc(p.name)+'</button>').join('')
    +'<button class="pchip ghost" data-lent-new>'+icon('ic-user-plus')+'Añadir persona</button>';
}
function setLugarField(id){
  objForm.placeId=id;
  const picker=document.getElementById('add-lugar-picker');
  document.getElementById('add-lugar-text').textContent = id? placePathText(id) : 'Elegir lugar';
  picker.classList.toggle('filled',!!id);
  document.getElementById('ff-lugar').classList.remove('error');
}
function openObjectForm({placeId=null, editId=null}={}){
  const o = editId? OBJECTS.find(x=>x.id===editId) : null;
  objForm={editingId: o?o.id:null, placeId:null, owners: o? [...o.owners] : [ME], lentTo: o&&o.lent? o.lent.person : null, photo: o? o.photo : false};
  document.getElementById('add-title').textContent = o? 'Editar objeto' : 'Nuevo objeto';
  document.getElementById('add-save').textContent = o? 'Guardar cambios' : 'Guardar objeto';
  document.getElementById('add-nombre').value = o? o.name : '';
  document.getElementById('add-tags').value = o? o.tags.join(', ') : '';
  document.getElementById('add-uso').value = o? o.uso : '';
  document.getElementById('add-desc').value = o? o.desc : '';
  const lentOn=!!(o && o.lent);
  document.getElementById('add-lent-switch').setAttribute('aria-checked',String(lentOn));
  document.getElementById('add-lent-fields').hidden=!lentOn;
  document.getElementById('add-lent-date').value = o&&o.lent&&o.lent.due ? new Date(o.lent.due).toISOString().slice(0,10) : '';
  const pp=document.getElementById('add-photo-pick'); paintPick(pp,objForm.photo);
  document.getElementById('ff-nombre').classList.remove('error');
  setLugarField(o? o.place : placeId);
  renderOwnerChips(); renderLentChips();
  openSheet('sheet-add-backdrop');
}
document.getElementById('btn-add').addEventListener('click',()=>{
  const cur=stack[stack.length-1];
  openObjectForm({placeId: cur.name==='place'? cur.arg : null});
});
document.getElementById('add-photo-pick').addEventListener('click',(e)=>pickPhoto(objForm,e.currentTarget));
document.getElementById('add-lent-switch').addEventListener('click',(e)=>{
  const on = e.currentTarget.getAttribute('aria-checked')==='true';
  e.currentTarget.setAttribute('aria-checked', String(!on));
  document.getElementById('add-lent-fields').hidden = on;
});
document.getElementById('add-lugar-picker').addEventListener('click',()=>{
  openPlacePicker(id=>setLugarField(id),{highlight:objForm.placeId});
});
document.getElementById('add-owners').addEventListener('click',(e)=>{
  const b=e.target.closest('button'); if(!b) return;
  if(b.dataset.ownerNew!==undefined){ openPersonForm(null,{then:(pid)=>{ objForm.owners.push(pid); renderOwnerChips(); renderLentChips(); }}); return; }
  const id=b.dataset.owner;
  if(objForm.owners.includes(id)){ if(objForm.owners.length>1) objForm.owners=objForm.owners.filter(x=>x!==id); }
  else objForm.owners.push(id);
  renderOwnerChips();
});
document.getElementById('add-lent-person').addEventListener('click',(e)=>{
  const b=e.target.closest('button'); if(!b) return;
  if(b.dataset.lentNew!==undefined){ openPersonForm(null,{then:(pid)=>{ objForm.lentTo=pid; renderOwnerChips(); renderLentChips(); }}); return; }
  objForm.lentTo = objForm.lentTo===b.dataset.lent ? null : b.dataset.lent;
  renderLentChips();
});
document.getElementById('add-save').addEventListener('click',()=>{
  if(objForm.uploading){ showToast('Espera a que termine de subir la foto',{undo:false}); return; }
  const name=document.getElementById('add-nombre').value.trim();
  let ok=true;
  if(!name){ document.getElementById('ff-nombre').classList.add('error'); ok=false; } else document.getElementById('ff-nombre').classList.remove('error');
  if(!objForm.placeId){ document.getElementById('ff-lugar').classList.add('error'); ok=false; }
  const lentField=document.getElementById('add-lent-person').closest('.form-field');
  if(document.getElementById('add-lent-switch').getAttribute('aria-checked')==='true' && !objForm.lentTo){ lentField.classList.add('error'); ok=false; } else lentField.classList.remove('error');
  if(!ok) return;
  const tags=document.getElementById('add-tags').value.split(',').map(s=>s.trim()).filter(Boolean);
  const lentOn=document.getElementById('add-lent-switch').getAttribute('aria-checked')==='true' && objForm.lentTo;
  const dueVal=document.getElementById('add-lent-date').value;
  const fields={
    name, tags,
    desc: document.getElementById('add-desc').value.trim(),
    uso: document.getElementById('add-uso').value.trim(),
    owners: objForm.owners.slice(),
    photo: objForm.photo,
  };
  if(objForm.editingId){
    const o=OBJECTS.find(x=>x.id===objForm.editingId);
    Object.assign(o,fields);
    if(o.place!==objForm.placeId){ o.place=objForm.placeId; o.history.push({place:o.place,at:Date.now()}); o.seen=Date.now(); }
    o.lent = lentOn ? {person:objForm.lentTo, since: (o.lent&&o.lent.person===objForm.lentTo)? o.lent.since : Date.now(), due: dueVal? new Date(dueVal+'T12:00').getTime() : null} : null;
    closeSheet('sheet-add-backdrop');
    refresh();
    showToast('Cambios guardados',{undo:false});
  } else {
    const id=newId('o');
    OBJECTS.push(Object.assign({id, place:objForm.placeId, seen:Date.now(), history:[{place:objForm.placeId,at:Date.now()}],
      lent: lentOn? {person:objForm.lentTo, since:Date.now(), due: dueVal? new Date(dueVal+'T12:00').getTime() : null} : null}, fields));
    closeSheet('sheet-add-backdrop');
    go('detalle', id);
    showToast('Objeto guardado en '+placeName(objForm.placeId),{undo:false});
  }
});

document.getElementById('btn-esta-aqui').addEventListener('click',()=>{
  const o=OBJECTS.find(x=>x.id===currentDetailId); if(!o) return;
  o.seen=Date.now(); refresh();
});
document.getElementById('btn-mover').addEventListener('click',()=>{
  const o=OBJECTS.find(x=>x.id===currentDetailId); if(!o) return;
  openPlacePicker((placeId)=>{
    if(!placeId || placeId===o.place) return;
    o.place=placeId; o.seen=Date.now();
    o.history.push({place:placeId, at:Date.now()});
    refresh();
    showToast('Movido a '+placeName(placeId),{undo:false});
  },{title:'Mover a', highlight:o.place});
});
document.getElementById('btn-editar').addEventListener('click',()=>openObjectForm({editId:currentDetailId}));
document.getElementById('btn-eliminar').addEventListener('click',()=>{
  const idx=OBJECTS.findIndex(x=>x.id===currentDetailId); if(idx<0) return;
  snapshot();
  OBJECTS.splice(idx,1);
  back();
  showToast('Objeto eliminado');
});
function markReturned(){
  const o=OBJECTS.find(x=>x.id===currentDetailId); if(!o||!o.lent) return;
  snapshot();
  const who=personName(o.lent.person);
  o.lent=null; o.seen=Date.now();
  refresh();
  showToast('Marcado como devuelto por '+who);
}

/* =====================================================================
   LUGARES: crear / editar / mover / borrar
   ===================================================================== */
let placeForm={editingId:null,parent:null,kind:'casa',owner:ME,photo:false,then:null};
function defaultKind(parentId){
  if(!parentId) return 'casa';
  const pk=place(parentId).kind;
  if(pk==='casa') return 'habitacion';
  if(pk==='vehiculo') return 'otro';
  if(pk==='habitacion') return 'mueble';
  if(kind(pk).furniture) return 'cajon';
  return 'caja';
}
function renderKindChips(){
  document.getElementById('pf-kind').innerHTML=kindOrder().map(k=>'<button class="pchip" data-kind-pick="'+k+'" aria-pressed="'+(placeForm.kind===k)+'">'+icon(kind(k).icon)+esc(kind(k).label)+'</button>').join('');
  renderLook();
}
/* ---- Cómo es el mueble: color, tiradores, puertas y, al crearlo, cuántas partes tiene ---- */
const PART_BASE={encima:'Encima',balda:'Balda',barra:'Barra de perchas',hueco:'Hueco',cajon:'Cajón',caja:'Caja',columna:'Columna'};
const PART_ORDER=['encima','balda','barra','hueco','cajon','caja'];
function partDefaults(k){
  const v=kind(k).view;
  if(v==='armario') return {balda:1,barra:1,hueco:0,cajon:2,caja:0,encima:false};
  if(v==='cama') return {balda:0,barra:0,hueco:0,cajon:0,caja:2,encima:false};
  return {balda:0,barra:0,hueco:0,cajon:3,caja:0,encima:false};
}
function stepperHTML(key,label,value,min,max,sub=''){
  return '<div class="stepper-row"><span class="tl">'+label+(sub?'<span class="ts">'+sub+'</span>':'')+'</span>'
    + '<div class="stepper" role="group" aria-label="'+label+'">'
    + '<button type="button" data-step="'+key+'" data-d="-1" aria-label="Quitar uno de '+label.toLowerCase()+'"'+(value<=min?' disabled':'')+'>'+icon('ic-minus')+'</button>'
    + '<output aria-live="polite">'+value+'</output>'
    + '<button type="button" data-step="'+key+'" data-d="1" aria-label="Añadir uno a '+label.toLowerCase()+'"'+(value>=max?' disabled':'')+'>'+icon('ic-plus')+'</button>'
    + '</div></div>';
}
const STEP_LIMITS={doors:[1,6],balda:[0,10],barra:[0,3],hueco:[0,4],cajon:[0,12],caja:[0,10]};
function renderLook(){
  const k=kind(placeForm.kind);
  const wrap=document.getElementById('pf-look-wrap');
  const show=k.furniture && k.slot!=='columna';
  wrap.hidden=!show; if(!show) return;
  const L=placeForm.look, bed=k.view==='cama', arm=k.view==='armario';
  const sw=v=>'<span class="swatch" style="background:'+COLORS[v][1]+'"></span>';
  document.getElementById('pf-color').innerHTML=Object.keys(COLORS).map(v=>'<button class="pchip" data-color="'+v+'" aria-pressed="'+(L.color===v)+'">'+sw(v)+COLORS[v][0]+'</button>').join('');
  document.getElementById('pf-inner-field').hidden=!arm;
  document.getElementById('pf-inner').innerHTML=Object.keys(COLORS).map(v=>'<button class="pchip" data-inner="'+v+'" aria-pressed="'+(L.inner===v)+'">'+sw(v)+COLORS[v][0]+'</button>').join('');
  document.getElementById('pf-handle-field').hidden=bed;
  document.getElementById('pf-handle').innerHTML=Object.keys(HANDLES).map(v=>'<button class="pchip" data-handle="'+v+'" aria-pressed="'+(L.handle===v)+'">'+HANDLES[v]+'</button>').join('');
  let st='';
  if(arm) st+=stepperHTML('doors','Puertas',L.doors,1,6);
  if(!placeForm.editingId){
    const P=placeForm.parts;
    st+='<span class="lbl" style="margin-top:12px">Qué tiene</span>';
    if(bed) st+=stepperHTML('caja','Cajas debajo',P.caja,0,10);
    else {
      st+=stepperHTML('balda','Baldas',P.balda,0,10);
      if(arm) st+=stepperHTML('barra','Barras de perchas',P.barra,0,3);
      st+=stepperHTML('hueco','Huecos abiertos',P.hueco,0,4,'Espacio sin cajón ni puerta');
      st+=stepperHTML('cajon','Cajones',P.cajon,0,12);
      st+='<div class="toggle-row"><div class="tl" id="pf-encima-l">Se guardan cosas encima</div><button class="switch" id="pf-encima" role="switch" aria-checked="'+P.encima+'" aria-labelledby="pf-encima-l"><div class="knob"></div></button></div>';
      st+='<p class="sheet-text" style="margin-top:8px">Después puedes cambiar el orden, por ejemplo dejar un hueco entre dos cajones, o ponerlo en columnas.</p>';
    }
  } else {
    st+='<button class="btn full" data-parts="'+placeForm.editingId+'" style="margin-top:8px">'+icon('ic-arrows')+'Ordenar y cambiar partes</button>';
  }
  document.getElementById('pf-steppers').innerHTML=st;
}
document.getElementById('pf-look-wrap').addEventListener('click',(e)=>{
  const b=e.target.closest('button'); if(!b || b.disabled) return;
  const L=placeForm.look;
  if(b.dataset.color){ L.color=b.dataset.color; if(kind(placeForm.kind).view!=='armario') L.inner=b.dataset.color; }
  else if(b.dataset.inner) L.inner=b.dataset.inner;
  else if(b.dataset.handle) L.handle=b.dataset.handle;
  else if(b.dataset.step){
    const key=b.dataset.step, d=+b.dataset.d, [mn,mx]=STEP_LIMITS[key];
    if(key==='doors') L.doors=Math.max(mn,Math.min(mx,L.doors+d));
    else placeForm.parts[key]=Math.max(mn,Math.min(mx,placeForm.parts[key]+d));
  }
  else if(b.id==='pf-encima') placeForm.parts.encima=!placeForm.parts.encima;
  else if(b.dataset.parts){ openPartsSheet(b.dataset.parts); return; }
  else return;
  renderLook();
});

/* ---- Ordenar y cambiar las partes de un mueble ---- */
let partsRedraw=null;
function movePart(id,dir){
  const c=place(id); const sibs=childrenOf(c.parent); const i=sibs.findIndex(x=>x.id===id), j=i+dir;
  if(j<0||j>=sibs.length) return;
  const a=PLACES.indexOf(c), b=PLACES.indexOf(sibs[j]);
  PLACES[a]=sibs[j]; PLACES[b]=c;
}
function addPart(pid,k,name){
  if(!name){
    const same=childrenOf(pid).filter(c=>c.kind===k).length;
    name = ['cajon','balda','columna','caja'].includes(k) || same>0 ? PART_BASE[k]+' '+(same+1) : PART_BASE[k];
  }
  const id=newId('l');
  PLACES.push({id,parent:pid,name,kind:k,desc:'',photo:false,owner:null});
  return id;
}
function openPartsSheet(fid){
  const f=place(fid);
  const body=genSheet('Partes de '+f.name,'<div id="parts-body"></div>');
  function rows(pid,d){
    return childrenOf(pid).map((c,i,arr)=>'<div class="order-row" style="padding-left:'+(d*20)+'px">'
      + '<span class="op">'+icon(kind(c.kind).icon)+'</span>'
      + '<span class="on">'+esc(c.name)+'<small>'+esc(kind(c.kind).label)+'</small></span>'
      + '<button class="icon-btn" data-up="'+c.id+'" aria-label="Subir '+esc(c.name)+'"'+(i===0?' disabled':'')+'>'+icon('ic-arrow-up')+'</button>'
      + '<button class="icon-btn" data-down="'+c.id+'" aria-label="Bajar '+esc(c.name)+'"'+(i===arr.length-1?' disabled':'')+'>'+icon('ic-arrow-down')+'</button>'
      + '<button class="icon-btn" data-edit="'+c.id+'" aria-label="Editar '+esc(c.name)+'">'+icon('ic-pencil')+'</button></div>'
      + (slotOf(c)==='columna'? rows(c.id,d+1) : '')).join('');
  }
  function draw(){
    const box=body.querySelector('#parts-body'); if(!box) return;
    const bed=kind(f.kind).view==='cama';
    const adds = bed? [['caja','Añadir caja']]
      : [['cajon','Añadir cajón'],['balda','Añadir balda'],['hueco','Añadir hueco'],['barra','Añadir barra de perchas'],['columna','Añadir columna']]
        .concat(childrenOf(fid).some(c=>slotOf(c)==='encima')? [] : [['encima','Añadir encima']]);
    box.innerHTML = (childrenOf(fid).length
        ? '<p class="sheet-text">'+(bed?'Lo que hay debajo de la cama.':'De arriba abajo. Las columnas seguidas se ven una al lado de otra.')+'</p>'+rows(fid,0)
        : '<div class="empty compact">Aún no tiene partes.</div>')
      + '<div class="quick-add">'+adds.map(([k,l])=>'<button class="btn" data-qadd="'+k+'">'+icon('ic-plus')+l+'</button>').join('')+'</div>';
  }
  draw();
  partsRedraw=draw;
  body.addEventListener('click',e=>{
    const b=e.target.closest('button'); if(!b || b.disabled) return;
    if(b.dataset.up||b.dataset.down){ movePart(b.dataset.up||b.dataset.down, b.dataset.up?-1:1); refresh(); }
    else if(b.dataset.edit){ openPlaceForm({editId:b.dataset.edit}); }
    else if(b.dataset.qadd){ addPart(fid,b.dataset.qadd); if(kind(f.kind).doors) openDoors.add(fid); refresh(); }
  });
}
function renderPlaceOwnerChips(){
  document.getElementById('pf-owner').innerHTML=livePeople().map(p=>'<button class="pchip" data-powner="'+p.id+'" aria-pressed="'+(placeForm.owner===p.id)+'">'+icon('ic-user')+esc(p.name)+'</button>').join('')
    +'<button class="pchip ghost" data-powner-new>'+icon('ic-user-plus')+'Añadir persona</button>';
}
function openPlaceForm({parent=null, kind=null, editId=null, then=null}={}){
  const p=editId? place(editId) : null;
  const parentId = p? p.parent : parent;
  placeForm={editingId:p?p.id:null, parent:parentId, kind: p? p.kind : (kind||defaultKind(parentId)), owner: p? (p.owner||ME) : ME, photo: p? p.photo:false, then, pin: p? PINS.includes(p.id) : false};
  placeForm.look=lookOf(p);
  placeForm.parts=partDefaults(placeForm.kind);
  document.getElementById('pf-title').textContent = p? 'Editar '+p.name : (parentId? 'Añadir dentro' : 'Nuevo lugar');
  renderPfParent();
  document.getElementById('pf-pin').setAttribute('aria-checked',String(placeForm.pin));
  document.getElementById('pf-delete-wrap').hidden = !p;
  if(p) document.getElementById('pf-delete-text').textContent='Eliminar '+p.name;
  document.getElementById('pf-name').value = p? p.name : '';
  document.getElementById('pf-name').placeholder = parentId? 'Ej. '+({habitacion:'Dormitorio',mueble:'Cómoda',cajon:'Cajón 2',caja:'Caja de cables',otro:'Maletero'}[placeForm.kind]||'Cajón 2') : 'Ej. Casa';
  document.getElementById('pf-desc').value = p? p.desc : '';
  document.getElementById('pf-save').textContent = p? 'Guardar cambios' : (parentId? 'Añadir' : 'Crear lugar');
  const ph=document.getElementById('pf-photo'); paintPick(ph,placeForm.photo);
  document.getElementById('ff-pf-name').classList.remove('error');
  renderKindChips(); renderPlaceOwnerChips();
  openSheet('sheet-place-backdrop');
  setTimeout(()=>document.getElementById('pf-name').focus(),50);
}
function renderPfParent(){
  const id=placeForm.parent;
  document.getElementById('pf-parent-text').textContent = id && place(id) && !place(id).deleted ? placePathText(id) : 'Arriba del todo (lugar propio)';
  document.getElementById('pf-owner-field').hidden = !!id;
}
document.getElementById('pf-parent').addEventListener('click',()=>{
  const ex = placeForm.editingId ? descendants(placeForm.editingId) : new Set();
  if(placeForm.editingId) ex.add(placeForm.editingId);
  openPlacePicker(target=>{ placeForm.parent=target; renderPfParent(); },{title:'Dónde está', exclude:ex, allowTop:true, highlight:placeForm.parent, noCreate:true});
});
document.getElementById('pf-pin').addEventListener('click',(e)=>{
  placeForm.pin=!placeForm.pin; e.currentTarget.setAttribute('aria-checked',String(placeForm.pin));
});
document.getElementById('pf-add-kind').addEventListener('click',()=>openKindForm(null,{then:(kid)=>{ placeForm.kind=kid; renderKindChips(); }}));
document.getElementById('pf-delete').addEventListener('click',()=>{ const id=placeForm.editingId; closeSheet('sheet-place-backdrop'); confirmDeletePlace(id); });
document.getElementById('pf-kind').addEventListener('click',(e)=>{ const b=e.target.closest('button'); if(!b) return; placeForm.kind=b.dataset.kindPick; if(!placeForm.editingId) placeForm.parts=partDefaults(placeForm.kind); renderKindChips(); });
document.getElementById('pf-owner').addEventListener('click',(e)=>{
  const b=e.target.closest('button'); if(!b) return;
  if(b.dataset.pownerNew!==undefined){ openPersonForm(null,{then:(pid)=>{ placeForm.owner=pid; renderPlaceOwnerChips(); }}); return; }
  placeForm.owner=b.dataset.powner; renderPlaceOwnerChips();
});
document.getElementById('pf-photo').addEventListener('click',(e)=>pickPhoto(placeForm,e.currentTarget));
document.getElementById('pf-save').addEventListener('click',()=>{
  if(placeForm.uploading){ showToast('Espera a que termine de subir la foto',{undo:false}); return; }
  const name=document.getElementById('pf-name').value.trim();
  if(!name){ document.getElementById('ff-pf-name').classList.add('error'); document.getElementById('pf-name').focus(); return; }
  const data={name, kind:placeForm.kind, desc:document.getElementById('pf-desc').value.trim(), photo:placeForm.photo, owner: placeForm.parent? null : placeForm.owner};
  const fk=kind(placeForm.kind);
  if(fk.furniture && fk.slot!=='columna') data.look=Object.assign({},placeForm.look);
  closeSheet('sheet-place-backdrop');
  const setPin=(id)=>{ const has=PINS.includes(id); if(placeForm.pin && !has) PINS.push(id); if(!placeForm.pin && has) PINS=PINS.filter(x=>x!==id); };
  if(placeForm.editingId){
    const pl=place(placeForm.editingId);
    Object.assign(pl, data);
    pl.parent=placeForm.parent;
    setPin(pl.id);
    refresh();
    showToast('Cambios guardados',{undo:false});
  } else {
    const id=newId('l');
    PLACES.push(Object.assign({id, parent:placeForm.parent}, data));
    setPin(id);
    if(data.look){
      const P=placeForm.parts;
      PART_ORDER.forEach(k=>{
        if(k==='encima'){ if(P.encima) addPart(id,'encima','Encima'); return; }
        const n=P[k]||0;
        for(let i=0;i<n;i++) addPart(id,k, n>1 || k==='cajon' || k==='balda' || k==='caja' ? PART_BASE[k]+' '+(i+1) : PART_BASE[k]);
      });
      if(fk.doors) openDoors.add(id);
    }
    if(placeForm.then){ placeForm.then(id); refresh(); return; }
    if(!placeForm.parent || !kind(place(placeForm.parent).kind).furniture) go('place',id);
    else { openDoors.add(placeForm.parent); openComp=id; refresh(); }
    showToast('Se creó '+name,{undo:false});
  }
});

function openPlaceMenu(id){
  const p=place(id);
  const body=genSheet(p.name,
    '<button class="menu-row" id="pm-edit">'+icon('ic-pencil')+'Editar nombre, tipo y foto</button>'
    + '<button class="menu-row" id="pm-move">'+icon('ic-move')+'Mover a otro sitio</button>'
    + '<button class="menu-row" id="pm-add">'+icon('ic-plus')+'Añadir algo dentro</button>'
    + '<button class="menu-row" id="pm-pin">'+icon('ic-push-pin')+(PINS.includes(id)?'Quitar de Inicio':'Mostrar en Inicio')+'</button>'
    + '<div class="sheet-sep"></div>'
    + '<button class="menu-row destructive" id="pm-delete">'+icon('ic-trash')+'Eliminar '+esc(p.name)+'</button>');
  body.querySelector('#pm-edit').onclick=()=>{ closeGen(); openPlaceForm({editId:id}); };
  body.querySelector('#pm-add').onclick=()=>{ closeGen(); openPlaceForm({parent:id}); };
  body.querySelector('#pm-move').onclick=()=>{
    closeGen();
    const ex=descendants(id); ex.add(id);
    openPlacePicker((target)=>{
      if(target===p.parent) return;
      snapshot();
      p.parent=target;
      if(!target && !p.owner) p.owner=ME;
      if(target) p.owner=null;
      refresh();
      showToast('Se movió '+p.name+' a '+(target? placeName(target) : 'Lugares'));
    },{title:'Mover '+p.name+' a', exclude:ex, allowTop:true, highlight:p.parent});
  };
  body.querySelector('#pm-pin').onclick=()=>{ closeGen(); const was=PINS.includes(id); togglePin(id); showToast(was? 'Se quitó '+p.name+' de Inicio' : p.name+' ya sale en Inicio',{undo:false}); };
  body.querySelector('#pm-delete').onclick=()=>{ closeGen(); confirmDeletePlace(id); };
}
function confirmDeletePlace(id){
  const p=place(id);
  const kids=childrenOf(id), objs=objectsAt(id);
  const total=objectsUnder(id).length;
  if(!kids.length && !objs.length){
    const body=genSheet('Eliminar '+p.name,
      '<p class="sheet-text">Está vacío, no se pierde nada.</p>'
      + '<div class="btn-stack"><button class="btn danger lg full" id="cd-ok">'+icon('ic-trash')+'Eliminar '+esc(p.name)+'</button>'
      + '<button class="btn lg full" data-close-gen>Cancelar</button></div>');
    body.querySelector('#cd-ok').onclick=()=>doDeletePlace(id,p.parent);
  } else {
    const what=[];
    if(kids.length) what.push(countLabel(kids.length,'sitio','sitios'));
    if(objs.length) what.push(countLabel(objs.length,'objeto','objetos'));
    const intoParent = p.parent ? '<button class="btn danger lg full" id="cd-parent">'+icon('ic-trash')+'Pasar a '+esc(placeName(p.parent))+' y eliminar</button>' : '';
    const body=genSheet('Eliminar '+p.name,
      '<p class="sheet-text">Dentro hay <b>'+what.join(' y ')+'</b>'+(total>objs.length?' ('+countLabel(total,'objeto','objetos')+' en total)':'')+'. Nada se borra con él: primero elige a dónde pasa lo que hay dentro.</p>'
      + '<div class="btn-stack">'+intoParent
      + '<button class="btn lg full" id="cd-pick">'+icon('ic-move')+'Elegir a dónde pasarlo</button>'
      + '<button class="btn lg full" data-close-gen>Cancelar</button></div>');
    if(p.parent) body.querySelector('#cd-parent').onclick=()=>doDeletePlace(id,p.parent);
    body.querySelector('#cd-pick').onclick=()=>{
      closeGen();
      const ex=descendants(id); ex.add(id);
      openPlacePicker((target)=>{ if(target) doDeletePlace(id,target); },{title:'Pasar lo de '+p.name+' a', exclude:ex});
    };
  }
  document.querySelectorAll('[data-close-gen]').forEach(b=>b.onclick=()=>closeGen());
}
function doDeletePlace(id,target){
  const p=place(id);
  snapshot();
  childrenOf(id).forEach(c=>{ c.parent=target; });
  objectsAt(id).forEach(o=>{ o.place=target; o.history.push({place:target,at:Date.now()}); });
  p.deleted=true;
  PINS=PINS.filter(x=>x!==id);
  openDoors.delete(id);
  closeGen();
  const cur=stack[stack.length-1];
  if(cur.name==='place' && cur.arg===id) back(); else refresh();
  showToast('Se eliminó '+p.name);
}

/* =====================================================================
   PERSONAS: crear / renombrar / borrar
   ===================================================================== */
/* ---- Tipos de sitio: crear / editar / borrar ---- */
function openKindForm(id,{then=null}={}){
  const k=id? KINDS[id] : null;
  const st={icon:k?k.icon:'ic-cube', view:k?k.view:'cards', slot:k?k.slot:'otro'};
  const used=id? livePlaces().filter(p=>p.kind===id).length : 0;
  const body=genSheet(k? 'Editar tipo' : 'Nuevo tipo de sitio',
    '<div class="kind-preview"><span class="mpic" id="kf-prev-icon"></span><span><span class="kn" id="kf-prev-name"></span><br><span class="km" id="kf-prev-view"></span></span></div>'
    + '<div class="form-field" id="ff-kf"><label for="kf-name">Nombre</label><input type="text" id="kf-name" value="'+(k?esc(k.label):'')+'" placeholder="Ej. Despensa"><div class="err">Escribe un nombre.</div></div>'
    + '<div class="form-field"><span class="lbl" id="kf-icon-l">Icono</span><div class="icon-grid" id="kf-icons" role="group" aria-labelledby="kf-icon-l"></div></div>'
    + '<div class="form-field"><span class="lbl" id="kf-view-l">Cómo se ve por dentro</span><div class="chip-group" id="kf-view" role="group" aria-labelledby="kf-view-l"></div></div>'
    + '<div class="form-field"><span class="lbl" id="kf-slot-l">Dentro de un mueble se dibuja</span><div class="chip-group" id="kf-slot" role="group" aria-labelledby="kf-slot-l"></div></div>'
    + '<button class="btn primary lg full" id="kf-save">'+(k?'Guardar cambios':'Crear tipo')+'</button>'
    + (k ? '<div class="sheet-sep"></div><button class="menu-row destructive" id="kf-del">'+icon('ic-trash')+'Eliminar el tipo '+esc(k.label)+'</button>' : ''));
  const nameIn=body.querySelector('#kf-name');
  function draw(){
    body.querySelector('#kf-prev-icon').innerHTML=icon(st.icon);
    body.querySelector('#kf-prev-name').textContent=nameIn.value.trim()||'Nuevo tipo';
    body.querySelector('#kf-prev-view').textContent=VIEWS[st.view]+(used?' · '+countLabel(used,'sitio','sitios'):'');
    body.querySelector('#kf-icons').innerHTML=ICON_CHOICES.map(([ic,lab])=>'<button class="icon-pick" data-ic="'+ic+'" aria-pressed="'+(st.icon===ic)+'" aria-label="'+lab+'">'+icon(ic)+'</button>').join('');
    body.querySelector('#kf-view').innerHTML=Object.keys(VIEWS).map(v=>'<button class="pchip" data-v="'+v+'" aria-pressed="'+(st.view===v)+'">'+VIEWS[v]+'</button>').join('');
    body.querySelector('#kf-slot').innerHTML=Object.keys(SLOTS).map(s=>'<button class="pchip" data-s="'+s+'" aria-pressed="'+(st.slot===s)+'">'+SLOTS[s]+'</button>').join('');
  }
  draw();
  nameIn.addEventListener('input',()=>{ body.querySelector('#kf-prev-name').textContent=nameIn.value.trim()||'Nuevo tipo'; });
  body.querySelector('#kf-icons').onclick=e=>{ const b=e.target.closest('button'); if(b){ st.icon=b.dataset.ic; draw(); } };
  body.querySelector('#kf-view').onclick=e=>{ const b=e.target.closest('button'); if(b){ st.view=b.dataset.v; draw(); } };
  body.querySelector('#kf-slot').onclick=e=>{ const b=e.target.closest('button'); if(b){ st.slot=b.dataset.s; draw(); } };
  setTimeout(()=>{ if(!k) nameIn.focus(); },50);
  body.querySelector('#kf-save').onclick=()=>{
    const name=nameIn.value.trim();
    if(!name){ body.querySelector('#ff-kf').classList.add('error'); nameIn.focus(); return; }
    let kid=id;
    if(k) Object.assign(k, K(name,st.icon,st.view,st.slot));
    else { kid=newId('k'); KINDS[kid]=K(name,st.icon,st.view,st.slot); }
    closeGen();
    if(then) then(kid);
    refresh();
    showToast(k? 'Cambios guardados' : 'Se creó el tipo '+name,{undo:false});
  };
  if(k) body.querySelector('#kf-del').onclick=()=>{ closeGen(); confirmDeleteKind(id); };
}
function confirmDeleteKind(id){
  const k=KINDS[id];
  const used=livePlaces().filter(p=>p.kind===id);
  const others=kindOrder().filter(x=>x!==id);
  if(!others.length){ showToast('Tiene que quedar al menos un tipo',{undo:false}); return; }
  let target=others.includes('otro')?'otro':others[0];
  const body=genSheet('Eliminar el tipo '+k.label,
    (used.length
      ? '<p class="sheet-text"><b>'+countLabel(used.length,'sitio usa','sitios usan')+'</b> este tipo. '+(used.length===1?'No se borra: pasa':'No se borran: pasan')+' a ser de este otro tipo:</p><div class="chip-group" id="dk-target" style="margin-bottom:16px"></div>'
      : '<p class="sheet-text">Ningún sitio lo usa. No se pierde nada.</p>')
    + '<div class="btn-stack"><button class="btn danger lg full" id="dk-ok">'+icon('ic-trash')+'Eliminar el tipo</button><button class="btn lg full" id="dk-no">Cancelar</button></div>');
  const box=body.querySelector('#dk-target');
  function drawT(){ if(box) box.innerHTML=others.map(x=>'<button class="pchip" data-t="'+x+'" aria-pressed="'+(target===x)+'">'+icon(KINDS[x].icon)+esc(KINDS[x].label)+'</button>').join(''); }
  drawT();
  if(box) box.onclick=e=>{ const b=e.target.closest('button'); if(b){ target=b.dataset.t; drawT(); } };
  body.querySelector('#dk-no').onclick=()=>closeGen();
  body.querySelector('#dk-ok').onclick=()=>{
    snapshot();
    used.forEach(p=>p.kind=target);
    k.deleted=true;
    if(placeForm.kind===id) placeForm.kind=target;
    closeGen();
    refresh();
    showToast('Se eliminó el tipo '+k.label);
  };
}

function openPersonForm(id,{then=null}={}){
  const p=id? person(id):null;
  const body=genSheet(p? p.name : 'Nueva persona',
    '<div class="form-field" id="ff-person"><label for="person-name">Nombre</label><input type="text" id="person-name" value="'+(p?esc(p.name):'')+'" placeholder="Ej. Mamá, Juan"><div class="err">Escribe un nombre.</div></div>'
    + (p && p.me ? '<p class="sheet-text">Eres tú. Puedes cambiar cómo te llamas aquí, pero no eliminarte.</p>' : '')
    + (p ? '<p class="sheet-text">Si cambias el nombre, se actualiza en todos sus objetos y lugares.</p>' : '')
    + '<button class="btn primary lg full" id="person-save">'+(p?'Guardar nombre':'Añadir persona')+'</button>'
    + (p && !p.me ? '<div class="sheet-sep"></div><button class="menu-row destructive" id="person-delete">'+icon('ic-trash')+'Eliminar a '+esc(p.name)+'</button>' : ''));
  // Mantener abierto el formulario que la llamó (objeto o lugar) debajo
  const input=body.querySelector('#person-name');
  setTimeout(()=>input.focus(),50);
  body.querySelector('#person-save').onclick=()=>{
    const name=input.value.trim();
    if(!name){ body.querySelector('#ff-person').classList.add('error'); return; }
    if(p){ p.name=name; closeGen(); refresh(); showToast('Nombre cambiado',{undo:false}); return; }
    const nid=newId('p');
    PEOPLE.push({id:nid,name});
    closeGen();
    if(then) then(nid);
    refresh();
    showToast('Se añadió a '+name,{undo:false});
  };
  if(p && !p.me) body.querySelector('#person-delete').onclick=()=>{ closeGen(); confirmDeletePerson(p.id); };
}
function confirmDeletePerson(id){
  const p=person(id);
  const sole=OBJECTS.filter(o=>o.owners.length===1 && o.owners[0]===id);
  const shared=OBJECTS.filter(o=>o.owners.length>1 && o.owners.includes(id));
  const lent=OBJECTS.filter(o=>o.lent && o.lent.person===id);
  const placesOwned=livePlaces().filter(pl=>!pl.parent && pl.owner===id);
  let target=ME;
  const others=livePeople().filter(x=>x.id!==id);
  const lines=[];
  if(sole.length||placesOwned.length){
    const w=[]; if(sole.length) w.push(countLabel(sole.length,'objeto','objetos')); if(placesOwned.length) w.push(countLabel(placesOwned.length,'lugar','lugares'));
    lines.push('<p class="sheet-text">'+esc(p.name)+' es el único dueño de <b>'+w.join(' y ')+'</b>. Pasarán a ser de:</p><div class="chip-group" id="dp-target" style="margin-bottom:16px"></div>');
  }
  if(shared.length) lines.push('<p class="sheet-text">En <b>'+countLabel(shared.length,'objeto compartido','objetos compartidos')+'</b> solo se quita su nombre; siguen siendo de los demás.</p>');
  if(lent.length) lines.push('<p class="sheet-text"><b>'+countLabel(lent.length,'objeto prestado','objetos prestados')+'</b> a '+esc(p.name)+(lent.length===1?' se marcará como devuelto.':' se marcarán como devueltos.')+'</p>');
  if(!lines.length) lines.push('<p class="sheet-text">No tiene objetos ni lugares. No se pierde nada.</p>');
  const body=genSheet('Eliminar a '+p.name, lines.join('')
    + '<div class="btn-stack"><button class="btn danger lg full" id="dp-ok">'+icon('ic-trash')+'Eliminar a '+esc(p.name)+'</button>'
    + '<button class="btn lg full" id="dp-cancel">Cancelar</button></div>');
  const tbox=body.querySelector('#dp-target');
  function drawTargets(){ if(tbox) tbox.innerHTML=others.map(x=>'<button class="pchip" data-t="'+x.id+'" aria-pressed="'+(target===x.id)+'">'+icon('ic-user')+esc(x.name)+'</button>').join(''); }
  drawTargets();
  if(tbox) tbox.onclick=(e)=>{ const b=e.target.closest('button'); if(!b) return; target=b.dataset.t; drawTargets(); };
  body.querySelector('#dp-cancel').onclick=()=>closeGen();
  body.querySelector('#dp-ok').onclick=()=>{
    snapshot();
    sole.forEach(o=>o.owners=[target]);
    shared.forEach(o=>o.owners=o.owners.filter(x=>x!==id));
    lent.forEach(o=>o.lent=null);
    placesOwned.forEach(pl=>pl.owner=target);
    p.deleted=true;
    closeGen();
    refresh();
    showToast('Se eliminó a '+p.name);
  };
}

/* =====================================================================
   AJUSTES: vaciar
   ===================================================================== */
document.getElementById('srow-empty-objects').addEventListener('click',()=>{
  const body=genSheet('Vaciar todos los objetos',
    '<p class="sheet-text">Se borran los <b>'+countLabel(OBJECTS.length,'objeto','objetos')+'</b>. Lugares y personas se quedan.</p>'
    + '<div class="btn-stack"><button class="btn danger lg full" id="eo-ok">'+icon('ic-trash')+'Vaciar objetos</button><button class="btn lg full" id="eo-no">Cancelar</button></div>');
  body.querySelector('#eo-no').onclick=()=>closeGen();
  body.querySelector('#eo-ok').onclick=()=>{ snapshot(); OBJECTS=[]; closeGen(); refresh(); showToast('Objetos vaciados'); };
});
document.getElementById('srow-empty-all').addEventListener('click',()=>{
  const body=genSheet('Borrar todo y empezar de cero',
    '<p class="sheet-text">Se borran todos los lugares, objetos y personas. Solo quedas tú.</p>'
    + '<div class="btn-stack"><button class="btn danger lg full" id="ea-ok">'+icon('ic-trash')+'Borrar todo</button><button class="btn lg full" id="ea-no">Cancelar</button></div>');
  body.querySelector('#ea-no').onclick=()=>closeGen();
  body.querySelector('#ea-ok').onclick=()=>{
    snapshot();
    PEOPLE=[{id:ME,name:person(ME).name,me:true}]; PLACES=[]; OBJECTS=[]; PINS=[];
    closeGen();
    stack=[{name:'inicio'}];
    render(true);
    showToast('Todo borrado');
  };
});

/* Teclado: Enter/Espacio en elementos role=button */
document.addEventListener('keydown',(e)=>{
  if((e.key==='Enter'||e.key===' ') && e.target.getAttribute && e.target.getAttribute('role')==='button'){ e.preventDefault(); e.target.click(); }
  if(e.key==='Escape'){
    if(genStack.length){ closeGen(); return; }
    const open=[...document.querySelectorAll('.sheet-backdrop.active')].sort((a,b)=>(+b.style.zIndex||0)-(+a.style.zIndex||0))[0];
    if(open) open.classList.remove('active');
  }
});
/* Botones "crear lugar" fuera de #screens (p. ej. en Inicio vacío) ya están dentro de #screens */

/* =====================================================================
   INICIO
   ===================================================================== */
/* =====================================================================
   SERVIDOR: cada cambio se aplica en pantalla al momento y se envía en orden.
   Sin conexión, los envíos esperan y se reintentan solos.
   ===================================================================== */
const $id=(i)=>document.getElementById(i);
let account=null;
class HttpError extends Error{ constructor(status,body){ super('HTTP '+status); this.status=status; this.body=body; } }
async function api(method,path,body){
  const headers={'x-faindo':'1'};
  let payload;
  if(body!==undefined){ headers['content-type']='application/json'; payload=JSON.stringify(body); }
  const res=await fetch(path,{method,headers,body:payload,credentials:'same-origin'});
  if(res.status===401 && !path.startsWith('/api/auth/')){ showLogin(); throw new HttpError(401); }
  if(!res.ok){ let b=null; try{ b=await res.json(); }catch{ /* no es JSON */ } throw new HttpError(res.status,b); }
  if(res.status===204) return null;
  const text=await res.text();
  return text? JSON.parse(text) : null;
}
const queue=[];
let flushing=false, offline=false;
function enqueue(op){ queue.push(op); flush(); }
async function flush(){
  if(flushing) return;
  flushing=true;
  while(queue.length){
    const op=queue[0];
    try{
      await api(op.method,op.path,op.body);
      queue.shift();
      setOffline(false);
    }catch(err){
      if(err.status===401){ flushing=false; return; }
      if(err.status && err.status<500 && err.status!==408 && err.status!==429){ queue.shift(); showToast('No se pudo guardar un cambio',{undo:false}); continue; }
      setOffline(true);
      await new Promise(r=>setTimeout(r,4000));
    }
  }
  flushing=false;
}
function settled(ms=6000){
  return new Promise(r=>{ const end=Date.now()+ms; const t=()=>(!queue.length&&!flushing)||Date.now()>end ? r(!queue.length) : setTimeout(t,150); t(); });
}
window.addEventListener('online',()=>flush());
window.addEventListener('beforeunload',(e)=>{ if(account) sync(); if(queue.length){ e.preventDefault(); e.returnValue=''; } });
function setOffline(on){ if(offline===on) return; offline=on; $id('offline').hidden=!on; }

/* Lo que hay en pantalla, como registros del servidor (tipo/id → JSON) */
function stateMap(){
  const m=new Map();
  const put=(kind,id,data)=>m.set(kind+'/'+id, JSON.stringify(Object.assign({},data,{id})));
  PLACES.forEach((p,i)=>put('lugar',p.id,Object.assign({},p,{pos:i})));
  OBJECTS.forEach(o=>put('objeto',o.id,o));
  PEOPLE.forEach(p=>put('persona',p.id,p));
  Object.keys(KINDS).forEach((k,i)=>put('tipo',k,Object.assign({},KINDS[k],{pos:i})));
  put('ajuste','pins',{list:PINS});
  put('ajuste','tema',{mode});
  return m;
}
let synced=new Map();
/* Compara con lo último enviado y manda solo lo que cambió, todo junto */
function sync(){
  if(!account) return;
  const now=stateMap(), ops=[];
  for(const [k,v] of now) if(synced.get(k)!==v){ const i=k.indexOf('/'); const data=JSON.parse(v); delete data.id; ops.push({op:'put',kind:k.slice(0,i),id:k.slice(i+1),data}); }
  for(const k of synced.keys()) if(!now.has(k)){ const i=k.indexOf('/'); ops.push({op:'del',kind:k.slice(0,i),id:k.slice(i+1)}); }
  synced=now;
  for(let i=0;i<ops.length;i+=400) enqueue({method:'POST',path:'/api/batch',body:{ops:ops.slice(i,i+400)}});
}
setInterval(sync,2000);

const arr=(v)=>Array.isArray(v)? v : [];
async function loadData(){
  const {items}=await api('GET','/api/data');
  const strip=({pos,...rest})=>rest;
  PLACES=arr(items.lugar).filter(p=>typeof p.name==='string').sort((a,b)=>(a.pos||0)-(b.pos||0)).map(strip);
  PEOPLE=arr(items.persona).filter(p=>typeof p.name==='string');
  const tipos=arr(items.tipo).filter(t=>typeof t.label==='string').sort((a,b)=>(a.pos||0)-(b.pos||0));
  if(tipos.length){ KINDS={}; tipos.forEach(t=>{ const {id,pos,...rest}=t; KINDS[id]=rest; }); } else KINDS=defaultKinds();
  let mine=PEOPLE.find(p=>p.me);
  if(!mine){ mine={id:'p-yo',name:(account&&account.displayName)||'Yo',me:true}; PEOPLE.unshift(mine); }
  ME=mine.id;
  OBJECTS=arr(items.objeto).filter(o=>typeof o.name==='string').map(o=>Object.assign({owners:[ME],tags:[],desc:'',uso:'',photo:null,lent:null,history:[],seen:Date.now()},o));
  OBJECTS.forEach(o=>{ o.owners=arr(o.owners).length? o.owners : [ME]; o.tags=arr(o.tags); o.history=arr(o.history); });
  const aj=arr(items.ajuste);
  const pins=aj.find(a=>a.id==='pins'); PINS=pins? arr(pins.list) : [];
  const tema=aj.find(a=>a.id==='tema'); if(tema && MODES[tema.mode]){ mode=tema.mode; saveModeLocal(); applyTheme(); }
  // Lo que ya está en el servidor no se reenvía; lo que falta (tipos por defecto, "Yo") sí.
  const server=new Set(Object.entries(items).flatMap(([k,list])=>arr(list).map(it=>k+'/'+it.id)));
  synced=stateMap();
  for(const k of [...synced.keys()]) if(!server.has(k)) synced.delete(k);
  undoSnapshot=null;
}

/* =====================================================================
   FOTOS: cámara o galería, reducidas en el móvil antes de subirlas
   ===================================================================== */
let photoTarget=null;
function pickPhoto(form,el){
  if(form.uploading) return;
  if(hasPhoto(form.photo)){
    const body=genSheet('Foto','<div class="btn-stack"><button class="btn lg full" id="ph-change">'+icon('ic-camera')+'Cambiar foto</button><button class="btn danger-ghost lg full" id="ph-remove">'+icon('ic-trash')+'Quitar foto</button></div>');
    body.querySelector('#ph-change').onclick=()=>{ closeGen(); choosePhoto(form,el); };
    body.querySelector('#ph-remove').onclick=()=>{ closeGen(); form.photo=null; paintPick(el,null); };
    return;
  }
  choosePhoto(form,el);
}
function choosePhoto(form,el){ photoTarget={form,el}; const inp=$id('photo-input'); inp.value=''; inp.click(); }
async function shrink(file){
  let img;
  try{ img=await createImageBitmap(file,{imageOrientation:'from-image'}); }
  catch{ img=await new Promise((res,rej)=>{ const im=new Image(); im.onload=()=>res(im); im.onerror=rej; im.src=URL.createObjectURL(file); }); }
  const w=img.width, h=img.height, s=Math.min(1,1600/Math.max(w,h));
  const c=document.createElement('canvas'); c.width=Math.max(1,Math.round(w*s)); c.height=Math.max(1,Math.round(h*s));
  c.getContext('2d').drawImage(img,0,0,c.width,c.height);
  return new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error('jpeg')),'image/jpeg',0.82));
}
$id('photo-input').addEventListener('change',async()=>{
  const file=$id('photo-input').files[0];
  if(!file || !photoTarget) return;
  const {form,el}=photoTarget; photoTarget=null;
  form.uploading=true;
  el.classList.add('loading'); el.classList.remove('filled');
  el.innerHTML=icon('ic-image')+'Subiendo la foto';
  try{
    const blob=await shrink(file);
    const res=await fetch('/api/photos',{method:'POST',headers:{'x-faindo':'1','content-type':'image/jpeg'},body:blob,credentials:'same-origin'});
    if(res.status===401){ showLogin(); return; }
    if(!res.ok) throw new Error('upload');
    form.photo=(await res.json()).id;
  }catch{
    showToast('No se pudo subir la foto. Prueba otra vez.',{undo:false});
  }finally{
    form.uploading=false;
    el.classList.remove('loading');
    paintPick(el,form.photo);
  }
});

/* =====================================================================
   TEMA: Sistema, Claro u Oscuro (se guarda al momento)
   ===================================================================== */
const MODES={system:'Sistema',light:'Claro',dark:'Oscuro'};
let mode='system';
try{ const m=localStorage.getItem('faindo-mode'); if(MODES[m]) mode=m; }catch{ /* sin almacenamiento */ }
function saveModeLocal(){ try{ localStorage.setItem('faindo-mode',mode); }catch{ /* sin almacenamiento */ } }
function applyTheme(){
  document.documentElement.dataset.mode=mode;
  const dark = mode==='dark' || (mode==='system' && !matchMedia('(prefers-color-scheme: light)').matches);
  $id('theme-color').setAttribute('content', dark? '#11141A' : '#F3F5F9');
}
applyTheme();
matchMedia('(prefers-color-scheme: light)').addEventListener('change',applyTheme);
$id('srow-tema').addEventListener('click',()=>{
  const body=genSheet('Tema','<div class="theme-opts" role="group" aria-label="Tema">'
    + Object.entries(MODES).map(([v,l])=>'<button class="pchip" data-mode="'+v+'" aria-pressed="'+(mode===v)+'">'+l+'</button>').join('')
    + '</div>');
  body.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{
    mode=b.dataset.mode; saveModeLocal(); applyTheme();
    body.querySelectorAll('[data-mode]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.mode===mode)));
    refresh();
  });
});

/* =====================================================================
   COPIA DE SEGURIDAD: exportar a un archivo e importar desde él
   ===================================================================== */
function localDate(){ const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
$id('srow-export').addEventListener('click',()=>{
  sync();
  const items={lugar:[],objeto:[],persona:[],tipo:[],ajuste:[]};
  for(const [k,v] of stateMap()) items[k.slice(0,k.indexOf('/'))].push(JSON.parse(v));
  const blob=new Blob([JSON.stringify({app:'faindo',version:1,exported:new Date().toISOString(),items},null,2)],{type:'application/json'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob); a.download='faindo-copia-'+localDate()+'.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  showToast('Copia descargada. Las fotos no van en la copia.',{undo:false});
});
$id('srow-import').addEventListener('click',()=>{ const inp=$id('import-input'); inp.value=''; inp.click(); });
$id('import-input').addEventListener('change',async()=>{
  const file=$id('import-input').files[0]; if(!file) return;
  let items=null;
  try{ const data=JSON.parse(await file.text()); items=data && data.items; }catch{ items=null; }
  const ok = items && typeof items==='object' && !Array.isArray(items) && Object.values(items).every(Array.isArray);
  if(!ok){ showToast('Ese archivo no es una copia de seguridad válida',{undo:false}); return; }
  const n=(k)=>arr(items[k]).length;
  const body=genSheet('Importar copia de seguridad',
    '<p class="sheet-text">Tus datos de ahora se cambian por los de la copia: <b>'+countLabel(n('lugar'),'lugar','lugares')+'</b>, <b>'+countLabel(n('objeto'),'objeto','objetos')+'</b> y <b>'+countLabel(n('persona'),'persona','personas')+'</b>. Puedes deshacerlo justo después.</p>'
    + '<div class="btn-stack"><button class="btn danger lg full" id="im-ok">'+icon('ic-upload-simple')+'Cambiar por la copia</button><button class="btn lg full" id="im-no">Cancelar</button></div>');
  body.querySelector('#im-no').onclick=()=>closeGen();
  body.querySelector('#im-ok').onclick=async()=>{
    const okBtn=body.querySelector('#im-ok'); okBtn.disabled=true;
    sync();
    if(!(await settled())){ okBtn.disabled=false; showToast('Sin conexión. Prueba otra vez en un momento.',{undo:false}); return; }
    const before=JSON.parse(JSON.stringify({PEOPLE,PLACES,OBJECTS,KINDS,PINS}));
    try{
      await api('POST','/api/import',{items});
      await loadData();
    }catch{
      okBtn.disabled=false; showToast('No se pudo importar la copia',{undo:false}); return;
    }
    undoSnapshot=before;
    closeGen();
    stack=[{name:'inicio'}];
    render(true);
    showToast('Copia importada');
  };
});

$id('srow-credits').addEventListener('click',()=>{
  genSheet('Créditos y licencias','<p class="sheet-text">Iconos: Phosphor Icons, de Helena Zhang y Tobias Fried, con licencia MIT.</p>');
});

/* =====================================================================
   CUENTA: entrar, crear cuenta y cerrar sesión
   ===================================================================== */
let loginMode='entrar';
function showLogin(){
  account=null;
  document.querySelectorAll('.sheet-backdrop.active').forEach(b=>b.classList.remove('active'));
  $id('login').hidden=false; $id('phone').hidden=true; $id('boot').hidden=true;
  renderLogin();
}
function renderLogin(){
  const alta=loginMode==='alta';
  $id('login-name-wrap').hidden=!alta;
  $id('login-pass').setAttribute('autocomplete', alta? 'new-password' : 'current-password');
  $id('login-go').textContent = alta? 'Crear cuenta' : 'Entrar';
  $id('login-switch').textContent = alta? 'Ya tengo cuenta' : 'Crear una cuenta';
  $id('login-err').hidden=true;
  loginValid();
}
const loginValid=()=>{ $id('login-go').disabled=!($id('login-user').value.trim() && $id('login-pass').value); };
['login-user','login-pass'].forEach(i=>$id(i).addEventListener('input',loginValid));
$id('login-switch').addEventListener('click',()=>{ loginMode = loginMode==='alta'? 'entrar' : 'alta'; renderLogin(); });
$id('f-login').addEventListener('submit',async(e)=>{
  e.preventDefault();
  if($id('login-go').disabled) return;
  const alta=loginMode==='alta';
  const body={username:$id('login-user').value.trim(), password:$id('login-pass').value};
  if(alta) body.displayName=$id('login-name').value.trim();
  $id('login-go').disabled=true;
  const err=$id('login-err');
  try{
    await api('POST', alta? '/api/auth/signup' : '/api/auth/login', body);
    $id('login-pass').value='';
    await start();
  }catch(ex){
    err.textContent = ex.status===429 ? 'Demasiados intentos. Prueba de nuevo dentro de 15 minutos.'
      : ex.status===409 ? 'Ese usuario ya existe. Elige otro.'
      : ex.status===400 && alta ? 'Revisa los datos: la contraseña necesita al menos 4 caracteres.'
      : ex.status===401 ? 'Usuario o contraseña incorrectos.'
      : 'No hay conexión con el servidor. Prueba de nuevo en un momento.';
    err.hidden=false;
    loginValid();
  }
});
$id('srow-logout').addEventListener('click',async()=>{
  sync();
  if(!(await settled())){ showToast('Aún hay cambios sin guardar. Espera a tener conexión.',{undo:false}); return; }
  try{ await api('POST','/api/auth/logout'); }catch{ /* la sesión se cierra igual en este móvil */ }
  PEOPLE=[]; PLACES=[]; OBJECTS=[]; PINS=[]; KINDS=defaultKinds(); synced=new Map(); undoSnapshot=null;
  stack=[{name:'inicio'}];
  hideToast();
  loginMode='entrar';
  showLogin();
});

async function start(){
  try{
    const {user}=await api('GET','/api/auth/me');
    if(!user) return showLogin();
    account=user;
    await loadData();
  }catch(err){
    if(err.status===401) return showLogin();
    account=null;
    $id('boot').hidden=false; $id('login').hidden=true;
    $id('boot').textContent='No hay conexión con el servidor. Vuelve a abrir la app en un momento.';
    return;
  }
  $id('login').hidden=true; $id('boot').hidden=true; $id('phone').hidden=false;
  stack=[{name:'inicio'}];
  render(true);
}
start();
