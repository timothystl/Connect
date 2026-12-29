// ── /admin/annual-report — the annual report builder's page ─────────────────────────────────────
// A standalone page (like /admin/backlog) rather than an app tab, because the page IS the printed
// report: what is on screen in Preview is what Print / PDF produces. Data and rules live in
// src/api-annual-report.js. Colors are the Open Sky tokens from src/frontend/html-head.js.
// No backticks or dollar-brace inside: the script is part of this template string.
export const ANNUAL_REPORT_HTML = String.raw`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Annual Report · Connect</title>
<link rel="icon" type="image/png" sizes="32x32" href="/icons/icon-32.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:ital,wght@0,400;0,600;0,700;1,400&display=swap" rel="stylesheet" media="print" onload="this.media='all'">
<style>
:root{--primary:#386781;--primary-hover:#2B5065;--accent:#C9973A;--page:#F3F7FA;--surface:#fff;--text:#293D49;--muted:#536B79;--tint:#DFEBF2;--info-bg:#EDF2F7;--border:#D7E2E9;--control-border:#718694;--error:#A12B24;--error-bg:#FDEEE8;--warning:#7A5A00;--warning-bg:#FFF8E1;--success:#1A5C3E}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;background:var(--page);color:var(--text);font:16px/1.5 'Source Sans 3',system-ui,-apple-system,'Segoe UI',sans-serif}
button,select,.btn{font:600 .9rem/1.2 inherit;font-family:inherit;cursor:pointer;padding:9px 14px;border:1px solid var(--control-border);background:var(--surface);color:var(--text);border-radius:8px;text-decoration:none}
button:hover,.btn:hover{background:var(--tint)}
button:disabled{opacity:.5;cursor:default}
button.primary{background:var(--primary);border-color:var(--primary);color:#fff}
button.primary:hover{background:var(--primary-hover)}
:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
.bar{position:sticky;top:0;z-index:5;background:var(--surface);border-bottom:1px solid var(--border);padding:10px 20px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.bar h1{font-size:1.15rem;margin:0;font-weight:700}
.bar .brand{display:flex;align-items:center;gap:8px;color:var(--muted);text-decoration:none;font-weight:600}
.bar .brand img{width:32px;height:32px}
#status{margin-right:auto;color:var(--muted);font-size:.9rem}
#status.bad{color:var(--error);font-weight:600}
#jump{max-width:230px}
.note{max-width:816px;margin:18px auto 0;padding:12px 16px;border-radius:12px;background:var(--info-bg);font-size:.95rem}
.note.warn{background:var(--warning-bg);color:var(--warning)}
.home{max-width:816px;margin:28px auto;padding:0 16px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:20px;margin-bottom:14px}
.card h2{margin:0 0 6px;font-size:1.15rem}
.card p{margin:0 0 14px;color:var(--muted)}
.years{display:grid;gap:10px}
.years a{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 16px;border:1px solid var(--border);border-radius:8px;color:var(--text);text-decoration:none;font-weight:600}
.years a:hover{background:var(--tint)}
.years span{color:var(--muted);font-weight:400;font-size:.9rem}
article{background:var(--surface);max-width:816px;margin:22px auto;padding:clamp(20px,6vw,60px);border:1px solid var(--border);border-top:4px solid var(--accent);border-radius:12px;scroll-margin-top:120px}
.group,article footer{font-weight:700;font-size:.78rem;letter-spacing:.12em;text-transform:uppercase;color:var(--primary)}
article footer{border-top:1px solid var(--border);padding-top:14px;margin-top:36px;font-size:.68rem;color:var(--muted)}
.title{font-size:2.5rem;line-height:1.12;font-weight:700;margin:12px 0 18px;overflow-wrap:anywhere}
.cover{text-align:center;position:relative}
.cover .tools{position:absolute;top:16px;right:16px;margin:0}
.cover .title{font-size:clamp(2.6rem,7vw,4.4rem)}
.cover .body{font-size:1.5rem;font-style:italic}
.seal{width:190px;height:190px;margin:8px auto 16px;display:block}
.body{font-size:1.15rem;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere;margin:18px 0}
.edit-on .body:empty{min-height:130px}
[contenteditable]:empty:before{content:attr(data-hint);color:var(--muted);font-style:italic;font-weight:400}
.title[contenteditable]:empty:before{font-size:1.6rem}
[contenteditable]{border-radius:4px}
[contenteditable]:hover{outline:1px solid var(--control-border);outline-offset:4px}
[contenteditable]:focus{outline:2px solid var(--primary);outline-offset:4px}
.tools{float:right;display:flex;gap:6px;margin:0 0 8px 12px}
.tools button,figure button,.tabletools button{font-size:.8rem;padding:6px 10px}
table{border-collapse:collapse;width:100%;margin:18px 0 8px;font-size:1rem}
td,th{border-bottom:1px solid var(--border);padding:8px 10px;text-align:right;font-variant-numeric:tabular-nums}
th{background:var(--tint);font-weight:700}
td:first-child,th:first-child{text-align:left}
td.num{width:22%}
td.x{width:34px;padding:0 0 0 4px;border:0}
td.x button{border:0;background:none;color:var(--muted);padding:6px}
tr.sum td{font-weight:700;border-top:2px solid var(--control-border)}
.edit-on td.auto{background:var(--info-bg)}
.tabletools{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px;font-size:.88rem;color:var(--muted)}
.drop{display:block;width:100%;border:2px dashed var(--control-border);background:var(--page);text-align:center;padding:22px;margin:14px 0;border-radius:12px;color:var(--primary)}
.photos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
figure{margin:0;break-inside:avoid}
figure:only-child,figure.wide{grid-column:1/-1}
figure img{display:block;width:100%;max-height:365px;object-fit:contain}
figcaption{font-style:italic;font-size:.95rem;padding:8px 0;overflow-wrap:anywhere}
.off>*:not(.tools):not(.title){display:none}
.off{opacity:.7;padding:20px}
.off .title{font-size:1.4rem;margin:0}
.conflict{background:var(--warning-bg);color:var(--warning);border-radius:8px;padding:12px;margin:0 0 14px;clear:both}
.conflict button{margin:8px 8px 0 0}
.locked p{color:var(--muted);font-style:italic}
.preview .edit,.preview .off,.preview .blank,.preview .locked,.preview .conflict,.preview figcaption:empty{display:none!important}
.preview article{border-radius:0}
@media(max-width:767px){.bar{padding:8px 12px}.title{font-size:1.9rem}.photos{grid-template-columns:1fr}.tools{float:none;justify-content:flex-end;margin:0 0 10px}td,th{padding:8px 6px}#jump{max-width:100%;flex:1}}
@page{size:letter;margin:.6in}
@media print{
  .bar{display:none!important}
  .edit,.off,.blank,.locked,.conflict,figcaption:empty,[contenteditable]:empty:before{display:none!important}
  body{background:#fff}
  article{border:0;border-top:4px solid var(--accent);border-radius:0;margin:0;padding:22px 0 0;max-width:none;break-before:page}
  article.first{break-before:auto}
  .body{font-size:12pt}.body:empty{display:none}.title{font-size:28pt}.cover .title{font-size:44pt}
  td,th{padding:5px 8px}tr{break-inside:avoid}
  td.auto{background:none!important}
  footer{break-before:avoid}
  *{print-color-adjust:exact;-webkit-print-color-adjust:exact}
}
</style>
</head>
<body>
<header class="bar">
  <a class="brand" href="/#reports" title="Back to Connect"><img src="/icons/connect-mark.png" alt="">Connect</a>
  <h1 id="heading">Annual Report</h1>
  <span id="status" role="status" aria-live="polite"></span>
  <span id="reportbar" hidden>
    <select id="jump" aria-label="Go to section"></select>
    <button id="add" hidden>Add section</button>
    <button id="view">Preview</button>
    <button id="print" class="primary">Print / PDF</button>
  </span>
</header>
<div id="notes"></div>
<main id="main"><p class="note">Loading…</p></main>
<script>
(function(){
var API='/admin/api/annual-reports';
var main=document.getElementById('main'),notes=document.getElementById('notes'),jump=document.getElementById('jump');
var year=Number((location.search.match(/[?&]year=(\d{4})/)||[])[1])||0;
var canEdit=false,sections=[],uploading=0,membershipSources=[];

function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;}
function button(txt,fn,cls){var b=el('button',cls||'',txt);b.type='button';b.onclick=fn;return b;}
function note(msg,cls){var d=el('div','note edit '+(cls||''),msg);notes.append(d);return d;}
function status(msg,bad){var s=document.getElementById('status');s.textContent=msg;s.className=bad?'bad':'';}
function api(method,path,body){
  var o={method:method,headers:{},credentials:'same-origin'};
  if(body instanceof FormData)o.body=body;
  else if(body){o.headers['Content-Type']='application/json';o.body=JSON.stringify(body);}
  return fetch(API+path,o).then(function(r){
    return r.json().catch(function(){return {};}).then(function(d){
      if(r.ok)return d;
      var e=new Error(r.status===401?'You have been signed out. Sign in to Connect in another tab; your changes stay here and will be saved.':(d.error||'Something went wrong. Please try again.'));
      e.status=r.status;e.data=d;throw e;
    });
  });
}

// ── Choosing a year ──
function showHome(){
  api('GET','').then(function(d){
    main.replaceChildren();
    var home=el('div','home');main.append(home);
    if(d.reports.length){
      var c=el('div','card');c.append(el('h2','','Reports'));
      var list=el('div','years');
      d.reports.forEach(function(r){
        var a=el('a','',r.year+' Annual Report');a.href='?year='+r.year;
        var when=r.updated_at?new Date(r.updated_at.replace(' ','T')+'Z').toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'}):'';
        a.append(el('span','',when?'Last changed '+when:''));list.append(a);
      });
      c.append(list);home.append(c);
    }
    if(d.can_edit){
      var now=new Date(),guess=now.getMonth()<6?now.getFullYear()-1:now.getFullYear(),taken=d.reports.map(function(r){return r.year;});
      var years=[now.getFullYear()+1,now.getFullYear(),now.getFullYear()-1].filter(function(y){return taken.indexOf(y)<0;});
      if(years.length){
        var n=el('div','card');n.append(el('h2','','Start a report'));
        n.append(el('p','','Sets up every section and fills in the membership, giving and attendance figures Connect knows.'));
        var sel=el('select');sel.setAttribute('aria-label','Report year');
        years.forEach(function(y){sel.append(new Option(y,y,y===guess,y===guess));});
        var go=button('Start report',function(){
          go.disabled=true;status('Setting up the report…');
          api('POST','',{year:Number(sel.value)}).then(function(r){location.search='?year='+r.year;},function(e){go.disabled=false;status(e.message,true);});
        },'primary');
        n.append(sel,' ',go);home.append(n);
      }
    }else if(!d.reports.length)home.append(el('p','note','No annual report has been started yet.'));
  },fail);
}
function fail(e){main.replaceChildren();notes.replaceChildren();note(e.status===401?'Please sign in to Connect, then open this page again.':e.message,'warn');}

// ── Saving: each section saves on its own, one request at a time ──
function touch(s){
  if(!canEdit||s.locked)return;
  s.dirty=true;blankCheck(s);if(s.conflict)return;
  clearTimeout(s.timer);s.timer=setTimeout(function(){save(s);},1000);status('Saving…');
}
function payload(s){return {rev:s.rev,group:s.group,title:s.title,body:s.body,table:s.table,photos:s.photos,hidden:s.hidden};}
function save(s){
  clearTimeout(s.timer);
  if(s.gone||s.conflict||!s.dirty)return Promise.resolve();
  if(s.saving)return s.saving.then(function(){return save(s);});
  s.dirty=false;
  s.saving=api('PUT','/'+year+'/sections/'+s.id,payload(s)).then(function(d){
    s.rev=d.rev;s.saving=null;s.failed=false;
    if(d.membership_sources)membershipSources=d.membership_sources;
    if(d.table&&!s.dirty){s.table=d.table;redraw(s);}
    settle();
  },function(e){
    s.saving=null;s.dirty=true;
    if(e.status===409&&e.data.section){showConflict(s,e.data.section);settle();return;}
    s.failed=true;status('Not saved: '+e.message,true);
    if(!e.status||e.status>=500||e.status===401)s.timer=setTimeout(function(){save(s);},8000);
  });
  return s.saving;
}
function pending(){return uploading>0||sections.some(function(s){return s.dirty||s.saving;});}
function settle(){
  if(sections.some(function(s){return s.failed;}))return;
  if(sections.some(function(s){return s.conflict;})){status('One section needs your attention',true);return;}
  status(pending()?'Saving…':'All changes saved');
}
function showConflict(s,theirs){
  s.conflict=true;
  var box=el('div','conflict','Someone else changed this section while you were working on it. Your version is still here and has not been saved.');
  box.append(el('br'),button('Keep my version',function(){s.rev=theirs.rev;s.conflict=false;box.remove();s.dirty=true;save(s);}),
    button('Use theirs',function(){s.conflict=false;s.dirty=false;s.failed=false;replace(s,theirs);settle();}));
  s.node.prepend(box);s.node.scrollIntoView();
}
function replace(s,fresh){
  var i=sections.indexOf(s),old=s.node;s.gone=true;clearTimeout(s.timer);
  sections[i]=fresh;old.replaceWith(render(fresh));blankCheck(fresh);nav();
}

// ── Drawing a section ──
function editable(tag,cls,value,hint,on){
  var e=el(tag,cls,value);
  if(canEdit){
    e.contentEditable='plaintext-only';if(e.contentEditable!=='plaintext-only')e.contentEditable='true';
    e.dataset.hint=hint||'';e.setAttribute('role','textbox');e.setAttribute('aria-label',hint||'Text');
    e.oninput=function(){var v=e.innerText.replace(/\u00a0/g,' ');if(!v.trim()){v='';if(e.innerHTML)e.textContent='';}on(v.replace(/\n$/,''));};
  }
  return e;
}
function blankCheck(s){
  var filled=s.key==='cover'||s.locked||(s.body||'').trim()||(s.photos||[]).length||(s.table&&s.table.rows.some(function(r){return r.cells.some(function(c){return c.v;});}));
  s.node.classList.toggle('blank',!filled);
  var first=sections.filter(function(x){return x.node&&!x.hidden&&!x.locked&&!x.node.classList.contains('blank');})[0];
  sections.forEach(function(x){if(x.node)x.node.classList.toggle('first',x===first);});
}
function render(s){
  var a=el('article');s.node=a;
  if(s.key==='cover')a.classList.add('cover');
  if(s.hidden)a.classList.add('off');
  if(s.locked){
    a.classList.add('locked');a.append(el('div','group',s.group),el('div','title',s.title),
      el('p','','These figures are kept by people with '+s.locked+' access, so they are not shown here or in your printout.'));
    return a;
  }
  if(canEdit){
    var t=el('div','tools edit');
    var up=button('↑',function(){move(s,-1);}),down=button('↓',function(){move(s,1);});
    up.setAttribute('aria-label','Move '+(s.title||'section')+' up');down.setAttribute('aria-label','Move '+(s.title||'section')+' down');
    var hide=button(s.hidden?'Show':'Hide',function(){s.hidden=!s.hidden;hide.textContent=s.hidden?'Show':'Hide';a.classList.toggle('off',s.hidden);touch(s);nav();});
    t.append(up,down,hide);
    if(!s.key)t.append(button('Delete',function(){
      if(!confirm('Delete this section with its text and photos? This cannot be undone.'))return;
      clearTimeout(s.timer);
      Promise.resolve(s.saving).then(function(){return api('DELETE','/'+year+'/sections/'+s.id);}).then(function(){s.gone=true;s.dirty=false;sections.splice(sections.indexOf(s),1);a.remove();nav();settle();},function(e){status(e.message,true);});
    }));
    a.append(t);
  }
  if(s.key==='cover'){var seal=el('img','seal');seal.src='/tlc-logo.png';seal.alt='Timothy Lutheran Church';a.append(seal);}
  a.append(editable('div','group',s.group,'Label',function(v){s.group=v;touch(s);}));
  var h=editable(s.key==='cover'?'h1':'h2','title',s.title,'Section title',function(v){s.title=v.replace(/\n/g,' ');touch(s);});h.onblur=nav;a.append(h);
  if(s.table)drawTable(s,a);
  a.append(editable('div','body',s.body,s.hint,function(v){s.body=v;touch(s);}));
  var ph=el('div','photos');s.photos.forEach(function(p){ph.append(figure(s,p));});a.append(ph);s.photoBox=ph;
  if(canEdit){
    var d=button('＋ Drop photos here or click to choose',function(){
      var i=document.createElement('input');i.type='file';i.multiple=true;i.accept='image/*';i.onchange=function(){addPhotos(s,i.files);};i.click();
    },'drop edit');a.append(d);
  }
  a.append(el('footer','','Timothy Lutheran Church · St. Louis, Missouri / '+year));
  return a;
}
var SUMS=/^(income-total|expense-total|net|total|average)$/;
function drawTable(s,a){
  var t=el('table'),head=t.insertRow();
  ['Measure'].concat(s.table.cols).forEach(function(c){var th=el('th','',c);th.scope='col';head.append(th);});
  s.table.rows.forEach(function(r){
    var tr=t.insertRow();if(SUMS.test(r.k))tr.className='sum';
    tr.append(editable('td','',r.label,'Measure',function(v){r.label=v;touch(s);}));
    r.cells.forEach(function(c,i){
      var td=editable('td','num'+(c.a?' auto':''),c.v,'—',function(v){r.cells[i]={v:v.trim()};td.classList.remove('auto');touch(s);});
      td.setAttribute('aria-label',r.label+', '+s.table.cols[i]);tr.append(td);
    });
    if(canEdit&&!r.k){var x=tr.insertCell();x.className='x edit';var b=button('✕',function(){s.table.rows.splice(s.table.rows.indexOf(r),1);tr.remove();touch(s);});b.setAttribute('aria-label','Remove row');x.append(b);}
  });
  a.append(t);s.tableNode=t;
  if(!canEdit)return;
  var bar=el('div','tabletools edit');
  if(s.fillable)bar.append(button('Fill in from Connect',function(){fillIn(s);}));
  if(s.key==='income')bar.append(button('Add up the totals',function(){addUp(s);}));
  bar.append(button('Add a row',function(){s.table.rows.push({k:'',label:'',cells:s.table.cols.map(function(){return {v:''};})});redraw(s);touch(s);}));
  if(s.fillable)bar.append(el('span','','Shaded figures came from Connect. Figures you type are never replaced.'));
  a.append(bar);
  if(s.key==='membership'){
    var sourceText=membershipSources.map(function(m){
      var source=m.source==='year-end'?'year-end snapshot saved '+new Date(m.captured_at).toLocaleString('en-US',{timeZone:'America/Chicago',dateStyle:'medium',timeStyle:'short'})+' CT':
        m.source==='live'?'current directory until year end':m.source==='legacy'?'no saved year-end snapshot; verify historical figures':'not available yet';
      return m.year+': '+source;
    });
    a.append(el('p','note edit','Baptized, confirmed and household counts — '+sourceText.join(' · ')+'. New member totals are entered manually.'));
  }
}
function redraw(s){var old=s.node;old.replaceWith(render(s));blankCheck(s);}
function fillIn(s){
  status('Getting figures…');
  save(s).then(function(){
    if(s.dirty||s.conflict)return;
    return api('POST','/'+year+'/sections/'+s.id+'/fill').then(function(d){
      if(d.membership_sources)membershipSources=d.membership_sources;
      if(s.dirty)return showConflict(s,d.section);
      replace(s,d.section);status(d.changed?d.changed+(d.changed===1?' figure':' figures')+' filled in':'Already up to date');
    });
  }).catch(function(e){if(e.status===409&&e.data.section)showConflict(s,e.data.section);status(e.message,true);});
}
function num(v){v=String(v||'').trim();var neg=/^\(.*\)$/.test(v)||/^[-−]/.test(v);var x=parseFloat(v.replace(/[^0-9.]/g,''));return isNaN(x)?null:(neg?-x:x);}
function money(x){var t=Math.abs(x).toLocaleString('en-US',x%1?{minimumFractionDigits:2,maximumFractionDigits:2}:{});return x<0?'('+t+')':t;}
function addUp(s){
  var rows=s.table.rows,at=function(k){return rows.findIndex(function(r){return r.k===k;});};
  var it=at('income-total'),et=at('expense-total'),nt=at('net');if(it<0||et<0||nt<0)return;
  s.table.cols.forEach(function(_,i){
    // Rows someone added sit at the bottom, below the totals, so only the named lines are summed.
    var sum=function(p){var got=false,x=0;rows.forEach(function(r){if(r.k.indexOf(p)!==0)return;var v=num(r.cells[i].v);if(v!==null){got=true;x+=v;}});return got?Math.round(x*100)/100:null;};
    var inc=sum('i-'),exp=sum('e-');
    if(inc!==null)rows[it].cells[i]={v:money(inc)};
    if(exp!==null)rows[et].cells[i]={v:money(exp)};
    if(inc!==null&&exp!==null)rows[nt].cells[i]={v:money(Math.round((inc-exp)*100)/100)};
  });
  redraw(s);touch(s);
}
function figure(s,p){
  var f=el('figure',p.wide?'wide':'');var img=el('img');img.src='/admin/r2photo/'+p.key;img.alt=p.caption||'';f.append(img);
  f.append(editable('figcaption','',p.caption,'Add caption or photo credit',function(v){p.caption=v;img.alt=v;touch(s);}));
  if(canEdit){
    var b=el('div','edit');
    b.append(button('Toggle width',function(){p.wide=p.wide?0:1;f.classList.toggle('wide',!!p.wide);touch(s);}),' ',
      button('Remove',function(){if(!confirm('Remove this photo and caption?'))return;s.photos.splice(s.photos.indexOf(p),1);f.remove();touch(s);}));
    f.append(b);
  }
  return f;
}
// Photos are shrunk in the browser before upload: 2200px prints sharply on a letter page.
function addPhotos(s,files){
  var list=Array.prototype.slice.call(files);
  return list.reduce(function(chain,file){return chain.then(function(){
    uploading++;status('Adding photo…');
    return createImageBitmap(file).catch(function(){throw new Error('Could not read '+file.name+'. Try a JPEG or PNG.');}).then(function(im){
      var k=Math.min(1,2200/Math.max(im.width,im.height)),c=document.createElement('canvas');
      c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);
      var x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);im.close();
      return new Promise(function(ok){c.toBlob(ok,'image/jpeg',.9);});
    }).then(function(blob){var fd=new FormData();fd.append('photo',blob,'photo.jpg');return api('POST','/'+year+'/photos',fd);})
    .then(function(d){var p={key:d.key,caption:'',wide:0};s.photos.push(p);s.photoBox.append(figure(s,p));uploading--;touch(s);},
      function(e){uploading--;alert(e.message);settle();});
  });},Promise.resolve());
}

// ── Whole report ──
function move(s,by){
  var i=sections.indexOf(s),j=i+by;if(j<0||j>=sections.length)return;
  sections.splice(i,1);sections.splice(j,0,s);
  if(by<0)sections[j+1].node.before(s.node);else sections[j-1].node.after(s.node);
  s.node.scrollIntoView();nav();blankCheck(s);saveOrder();
}
var ordering=Promise.resolve();
function saveOrder(){
  status('Saving…');
  ordering=ordering.then(function(){return api('PUT','/'+year+'/order',{ids:sections.map(function(x){return x.id;})});}).then(settle,function(e){status(e.message,true);});
}
function nav(){
  var preview=document.body.classList.contains('preview');
  jump.replaceChildren(new Option('Go to section…',''));
  sections.forEach(function(s){
    if(preview&&(s.hidden||s.locked||s.node.classList.contains('blank')))return;
    jump.add(new Option((s.title||'Untitled')+(s.hidden?' (hidden)':''),s.id));
  });
}
function openReport(){
  api('GET','/'+year).then(function(d){
    canEdit=d.can_edit;sections=d.sections;membershipSources=d.membership_sources||[];document.body.classList.toggle('edit-on',canEdit);
    document.title=year+' Annual Report · Timothy Lutheran Church';
    document.getElementById('heading').textContent=year+' Annual Report';
    document.getElementById('reportbar').hidden=false;document.getElementById('add').hidden=!canEdit;
    if(canEdit)note('Click any heading, text or number to change it. Everything saves as you go, and others can work on other sections at the same time. Hidden sections and sections with nothing in them are left out when you preview or print.');
    main.replaceChildren();sections.forEach(function(s){main.append(render(s));});
    sections.forEach(blankCheck);nav();
    if(!canEdit)setPreview(true);
  },fail);
}
function setPreview(on){
  document.body.classList.toggle('preview',on);
  document.getElementById('view').textContent=on?'Edit':'Preview';
  document.getElementById('view').hidden=!canEdit;
  main.querySelectorAll('[contenteditable]').forEach(function(e){e.contentEditable=on?'false':'plaintext-only';});
  nav();
}
jump.onchange=function(){var s=sections.filter(function(x){return String(x.id)===jump.value;})[0];if(s)s.node.scrollIntoView();jump.value='';};
document.getElementById('view').onclick=function(){setPreview(!document.body.classList.contains('preview'));};
document.getElementById('print').onclick=function(){window.print();};
document.getElementById('add').onclick=function(){
  if(document.body.classList.contains('preview'))setPreview(false);
  api('POST','/'+year+'/sections').then(function(d){
    sections.push(d.section);main.append(render(d.section));blankCheck(d.section);nav();
    d.section.node.scrollIntoView();d.section.node.querySelector('.title').focus();
  },function(e){status(e.message,true);});
};
window.addEventListener('dragover',function(e){e.preventDefault();});
window.addEventListener('drop',function(e){
  e.preventDefault();var a=e.target.closest&&e.target.closest('article');
  var s=sections.filter(function(x){return x.node===a;})[0];
  if(canEdit&&s&&!s.locked&&!document.body.classList.contains('preview')&&e.dataTransfer.files.length)addPhotos(s,e.dataTransfer.files);
});
window.addEventListener('beforeunload',function(e){if(pending()){sections.forEach(function(s){if(s.dirty)save(s);});e.preventDefault();e.returnValue='';}});
if(year)openReport();else showHome();
})();
</script>
</body>
</html>`;
