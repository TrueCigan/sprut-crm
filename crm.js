/* ===== Заказы и клиенты: крупное меню (только интерфейс) ===== */
let crm={stack:[{p:'menu'}]},cw=null,crmEdit=null,crmBusy=false,crmSaved=null;
const crmQ={clients:'',orderClients:'',active:'',history:''};
let crmHist='all';
const CRM_ICONS={
 new:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M12 11v7M8.5 14.5h7"/>',
 clients:'<circle cx="8.5" cy="7" r="3.8"/><path d="M1.8 21v-2.5a6.7 6.7 0 0 1 13.4 0V21z"/><path d="M16 3.3a3.8 3.8 0 0 1 0 7.4M18.2 13a5.5 5.5 0 0 1 4 5.3V21h-3.8"/>',
 active:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 3"/>',
 history:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>'
};
const crmSvg=k=>`<svg class="crm-icon" viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${CRM_ICONS[k]}</svg>`;
const crmCur=()=>crm.stack[crm.stack.length-1]||{p:'menu'};
const crmNorm=s=>String(s??'').toLocaleLowerCase('ru-RU').trim();
function crmScroll(){const m=document.querySelector('main');if(m)m.scrollTop=0;window.scrollTo(0,0)}
function crmEnter(p='menu'){
 const cur=crmCur();
 view='crm';menuOpen=false;shipDlg=null;
 crm={stack:[{p:p,id:null}]};
 if(p==='new')crmNewInit();
 return cur;
}
function crmPush(p,extra={}){crm.stack=[...crm.stack,{p,...extra}];navPush();render();crmScroll()}
function crmReplace(p,extra={}){crm.stack=[...crm.stack.slice(0,-1),{p,...extra}];navReplace();render();crmScroll()}
function crmPop(){if(crm.stack.length>1)crm.stack=crm.stack.slice(0,-1);navReplace();render();crmScroll()}
function crmDate(n){const d=new Date(todayISO()+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function crmClients(){return[...(D.clients||[])].sort((a,b)=>coll.compare(a.name||'',b.name||''))}
function crmBelongs(o,c){if(o.clientId){if(o.clientId===c._id)return true;if((D.clients||[]).some(x=>x._id===o.clientId))return false}
 return !!o.clientName&&crmNorm(o.clientName)===crmNorm(c.name)}
function crmLabel(l){return l.label||l.name||l.variant||((l.type||'')+' ГГц')}
function crmSortActive(a){return a.sort((x,y)=>{const dx=String(x.deadline||'9999-12-31'),dy=String(y.deadline||'9999-12-31');return dx.localeCompare(dy)||(+x.id||0)-(+y.id||0)})}
function crmClosedDate(o){return String(o.doneAt||o.cancelledAt||shipDates(o).slice(-1)[0]||o.ts||'')}
function crmSortRecent(a){return a.sort((x,y)=>crmClosedDate(y).localeCompare(crmClosedDate(x))||(+y.id||0)-(+x.id||0))}

function crmBack(){
 if(crmBusy)return;
 const c=crmCur();
 if(c.p==='new'&&cw){
  cw.err='';
  const s=cw.step,t=(D.types||[]).find(x=>x.id===cw.typeId);
  if(s==='review'){cw.step='deadline'}
  else if(s==='deadline'){cw.step='qty'}
  else if(s==='qty'){cw.step=t&&(t.conns||DEFAULT_CONNS).length<=1?(t&&skipsDbi(t.id)?'type':'dbi'):'conn'}
  else if(s==='conn'){cw.step=t&&skipsDbi(t.id)?'type':'dbi'}
  else if(s==='dbi'){cw.step='type'}
  else if(s==='type'){
   if(cw.adding){cw.adding=false;cw.step='review'}
   else if(cw.fromClient){crmPop();return}
   else cw.step='client';
  }else{crmPop();return}
  navReplace();render();crmScroll();return;
 }
 if(c.p==='order'&&shipDlg){shipDlg=null}
 if(crm.stack.length>1){crmPop();return}
 go('home');
}
function crmFrame(title,body,extra=''){
 const c=crmCur();
 return`<div class="crm ${c.p==='menu'?'crm-menu':''}">${c.p==='menu'?`<div class="crm-top"><button class="backbtn" id="crmBack" onclick="crmBack()">← Назад</button><h1>${title}</h1></div>`:`<div class="crm-top"><button class="backbtn" id="crmBack" onclick="crmBack()">← Назад</button>${c.p!=='menu'&&crm.stack.length>2?`<button class="crm-tomenu" onclick="crmStackMenu()">К меню</button>`:''}</div><h1>${title}</h1>`}${extra}${body}</div>`;
}
function crmStackMenu(){if(crmBusy)return;shipDlg=null;crm={stack:[{p:'menu'}]};navReplace();render();crmScroll()}

function crmMenu(){
 const active=(D.orders||[]).filter(isOpenOrder).length;
 const closed=(D.orders||[]).length-active;
 const items=[['new','new','Новый заказ','Создать заказ'],['clients','clients','Клиенты','Всего: '+(D.clients||[]).length],['active','active','Активные заказы',active+' в работе'],['history','history','История заказов',closed+' в архиве']];
 return crmFrame('Заказы и клиенты',`<div class="crm-grid" id="crmGrid">${items.map(([id,ic,label,sub])=>`<button class="crm-tile" data-crm="${id}" onclick="crmSection('${id}')">${crmSvg(ic)}<span class="crm-tiletext"><span class="crm-tilelabel">${label}</span><span class="crm-tilesub">${sub}</span></span></button>`).join('')}</div>`);
}
function crmSection(s){
 if(s==='new'){crmNewInit();crmPush('new');return}
 if(s in crmQ)crmQ[s]='';
 if(s==='history')crmHist='all';
 crmPush(s);
}

function crmSearchBox(id,key,ph){return`<input type="search" class="crm-search" id="${id}" placeholder="${ph}" aria-label="${ph}" value="${esc(crmQ[key])}" oninput="crmSearch('${key}',this.value)">`}
function crmSearch(key,v){crmQ[key]=v;const el=$('#crmList');if(el)el.innerHTML=crmListHtml()}
function crmClientList(forOrder=false){
 const q=crmNorm(crmQ[forOrder?'orderClients':'clients']);
 const list=crmClients().filter(c=>!q||crmNorm([c.name,c.contact,c.phone,c.notes].join(' ')).includes(q));
 return list.map((c,i)=>{
  const os=(D.orders||[]).filter(o=>crmBelongs(o,c));
  const sub=[c.contact,c.phone].filter(Boolean).map(esc).join(' · ');
  const action=forOrder?`crmPickClient('${esc(c._id)}')`:`crmPush('client',{id:'${esc(c._id)}'})`;
  return`<button class="crm-row" data-client="${esc(c._id)}" onclick="${action}"><span class="crm-rowmain"><b>${esc(c.name)}</b>${sub?`<span>${sub}</span>`:''}<span>Активных: ${os.filter(isOpenOrder).length} · всего: ${os.length}</span></span><span class="crm-arrow">›</span></button>`;
 }).join('')||`<div class="crm-empty">${q?'Ничего не найдено':'Клиентов пока нет'}</div>`;
}
function crmDeadline(o){
 if(!o.deadline)return'<span>Без срока</span>';
 if(!isOpenOrder(o))return`<span>Срок: ${fmtD(o.deadline)}</span>`;
 const d=Math.round((Date.parse(o.deadline+'T00:00:00Z')-Date.parse(todayISO()+'T00:00:00Z'))/86400000);
 const txt=d<0?` · просрочен на ${-d} дн.`:d===0?' · сегодня':d===1?' · завтра':d<=2?` · через ${d} дн.`:'';
 return`<span class="${d<=2?'crm-red':''}">Срок: ${fmtD(o.deadline)}${txt}</span>`;
}
function crmMatchOrder(o,q){q=crmNorm(q).replace(/^#/,'');if(!q)return true;return crmNorm([o.id,o.clientName,o.note,linesSummary(o),STAGE[orderStage(o)]].join(' ')).includes(q)}
function crmOrderRow(o){
 const tot=orderTotals(o),open=isOpenOrder(o);
 const rem=(o.lines||[]).map((l,i)=>({l,rem:lineRemaining(o,i)})).filter(x=>x.rem>0);
 return`<button class="crm-row crm-order" data-order="${esc(o._id)}" onclick="crmOpenOrder('${esc(o._id)}')"><span class="crm-rowmain">
 <span class="crm-orderhead"><b>${esc(o.clientName||'—')}</b><span class="crm-num">#${esc(o.id)}</span></span>
 <span class="crm-deadline">${crmDeadline(o)}${STAGE[orderStage(o)]?'<span class="crm-status"> · '+esc(STAGE[orderStage(o)])+'</span>':''}</span>
 ${open?`<span class="crm-strong">${rem.length?'Осталось отгрузить: '+fmtN(tot.remaining)+' из '+fmtN(tot.total):'Отгружено всё'}</span>${rem.map(x=>`<span>${esc(crmLabel(x.l))} — ${fmtN(x.rem)} шт</span>`).join('')}${tot.shipped?`<span>Уже отгружено: ${fmtN(tot.shipped)}</span>`:''}`:`<span>${esc(linesSummary(o))}</span>`}
 <span class="crm-ordertotal">Общая сумма: <b>${orderTotalText(o)}</b></span>
 </span><span class="crm-arrow">›</span></button>`;
}
function crmMonth(s){if(!s)return'Без даты';const d=new Date(s.length===10?s+'T12:00:00':s);if(isNaN(d))return'Без даты';const t=d.toLocaleDateString('ru-RU',{month:'long',year:'numeric',timeZone:'Europe/Warsaw'});return t.charAt(0).toUpperCase()+t.slice(1)}
function crmListHtml(){
 const c=crmCur();
 if(c.p==='clients')return crmClientList(false);
 if(c.p==='new')return crmClientList(true);
 if(c.p==='active'){
  const all=crmSortActive((D.orders||[]).filter(o=>isOpenOrder(o)&&crmMatchOrder(o,crmQ.active)));
  return all.map(crmOrderRow).join('')||`<div class="crm-empty">${crmQ.active?'Ничего не найдено':'Активных заказов нет'}</div>`;
 }
 if(c.p==='history'){
  const all=crmSortRecent((D.orders||[]).filter(o=>!isOpenOrder(o)&&(crmHist==='all'||orderStage(o)===crmHist)&&crmMatchOrder(o,crmQ.history)));
  if(!all.length)return`<div class="crm-empty">${crmQ.history?'Ничего не найдено':'В истории пока пусто'}</div>`;
  const groups=new Map();all.forEach(o=>{const k=crmMonth(crmClosedDate(o));if(!groups.has(k))groups.set(k,[]);groups.get(k).push(o)});
  return[...groups].map(([k,list])=>`<h3 class="crm-group">${esc(k)}</h3>${list.map(crmOrderRow).join('')}`).join('');
 }
 return'';
}
function crmShortage(){
 const buys=liveShortfalls(D);
 if(!buyAlertVisible())return'';
 return`<details class="crm-card crm-shortage" id="crmShortage"${crmCur().p==='saved'?' open':''}><summary>Нужно докупить по заказам: ${buys.length} поз.</summary>${buys.map(p=>`<div class="crm-short crm-red">${esc(p.name)} — ${fmtN(p.short)}</div>`).join('')}<button class="crm-btn" onclick="dismissBuy()">Уже решено</button></details>`;
}
function crmOpenOrder(id){shipDlg=null;orderPriceEdit=null;crmPush('order',{id})}

function crmClientCard(id){
 const c=(D.clients||[]).find(x=>x._id===id);
 if(!c)return crmFrame('Клиент','<div class="crm-empty">Клиент не найден</div>');
 const os=(D.orders||[]).filter(o=>crmBelongs(o,c));
 const act=crmSortActive(os.filter(isOpenOrder)),old=crmSortRecent(os.filter(o=>!isOpenOrder(o)));
 return crmFrame(esc(c.name),`<div class="crm-card" id="crmClientCard">
 ${c.contact?`<div><span class="crm-label">Контактное лицо</span>${esc(c.contact)}</div>`:''}
 ${c.phone?`<div><span class="crm-label">Телефон</span><a href="tel:${esc(String(c.phone).replace(/[^\d+]/g,''))}">${esc(c.phone)}</a></div>`:''}
 ${c.notes?`<div class="crm-pre"><span class="crm-label">Заметки</span>${esc(c.notes)}</div>`:''}
 ${!c.contact&&!c.phone&&!c.notes?'<div>Контактные данные не указаны</div>':''}
 </div>
 <button class="crm-btn primary" id="crmClientNewOrder" onclick="crmNewInit('${esc(c._id)}');crmPush('new')">+ Новый заказ для клиента</button>
 <button class="crm-btn" id="crmClientEdit" onclick="crmEditClient('${esc(c._id)}')">Изменить клиента</button>
 <h3 class="crm-group">Активные заказы (${act.length})</h3>${act.map(crmOrderRow).join('')||'<div class="crm-empty">Активных заказов нет</div>'}
 <h3 class="crm-group">История заказов (${old.length})</h3>${old.map(crmOrderRow).join('')||'<div class="crm-empty">Закрытых заказов нет</div>'}`);
}
function crmEditClient(id){
 const c=id?(D.clients||[]).find(x=>x._id===id):null;
 if(id&&!c)return;
 crmEdit=c?{_id:c._id,name:c.name||'',contact:c.contact||'',phone:c.phone||'',notes:c.notes||''}:{name:'',contact:'',phone:'',notes:''};
 crmPush('clientEdit');
}
function crmEditView(){
 if(!crmEdit)return crmFrame('Клиент','<div class="crm-empty">Откройте клиента заново</div>');
 const e=crmEdit;
 const field=(k,label,type='text')=>`<label class="crm-label" for="crm-${k}">${label}</label>${type==='textarea'?`<textarea id="crm-${k}" oninput="crmEdit.${k}=this.value">${esc(e[k])}</textarea>`:`<input id="crm-${k}" type="${type}" value="${esc(e[k])}" oninput="crmEdit.${k}=this.value">`}`;
 return crmFrame(e._id?'Изменить клиента':'Новый клиент',`<div class="crm-card">${field('name','Имя / компания')}${field('contact','Контактное лицо')}${field('phone','Телефон','tel')}${field('notes','Заметки','textarea')}</div><button class="crm-btn primary big" id="crmSaveClient" onclick="crmSaveClient()" ${crmBusy?'disabled':''}>Сохранить</button>`);
}
async function crmSaveClient(){
 if(crmBusy||!crmEdit)return;
 crmBusy=true;
 const e={...crmEdit};
 try{
  const id=await FB.saveClient(e);
  const data={name:e.name.trim(),contact:e.contact.trim(),phone:e.phone.trim(),notes:e.notes.trim(),_id:id};
  const i=(D.clients||[]).findIndex(c=>c._id===id);
  if(!D.clients)D.clients=[];
  if(i>=0)D.clients[i]={...D.clients[i],...data};else D.clients.push(data);
  crmEdit=null;crmBusy=false;
  if(crm.stack.length>1&&crm.stack[crm.stack.length-2].p==='new'&&cw){
   crm.stack=crm.stack.slice(0,-1);cw.clientId=id;cw.step='type';navReplace();ok('Клиент сохранён');render();crmScroll();return;
  }
  if(e._id){ok('Клиент сохранён');crmPop();return}
  ok('Клиент сохранён');crmReplace('client',{id});
 }catch(err){crmBusy=false;bad(esc(FB.err(err)));render()}
}

/* Новый заказ по шагам */
function crmNewInit(clientId){
 cw={step:clientId?'type':'client',clientId:clientId||'',fromClient:!!clientId,lines:[],typeId:null,dbi:null,conn:null,qty:1,deadline:crmDate(7),note:'',err:'',adding:false};
 crmQ.orderClients='';
}
function crmStep(s){cw.step=s;cw.err='';navReplace();render();crmScroll()}
function crmPickClient(id){cw.clientId=id;crmStep('type')}
function crmType(){return(D.types||[]).find(t=>t.id===cw.typeId)}
function crmPickType(id){const t=(D.types||[]).find(x=>x.id===id);if(!t)return;if(cw.typeId!==id)cw.priceEdit=null;cw.typeId=id;cw.dbi=null;cw.conn=null;
 if(skipsDbi(t.id)){cw.dbi=t.dbis[0];crmAfterDbi()}else crmStep('dbi')}
function crmPickDbi(v){const n=dbiOf(v);if(cw.dbi!==n)cw.priceEdit=null;cw.dbi=n;crmAfterDbi()}
function crmAfterDbi(){const cs=crmType().conns||DEFAULT_CONNS;if(cs.length===1){cw.conn=cs[0];crmStep('qty')}else crmStep('conn')}
function crmPickConn(v){if(cw.conn!==+v)cw.priceEdit=null;cw.conn=+v;crmStep('qty')}
function crmQty(delta){const n=Math.trunc(+cw.qty)||1;cw.qty=Math.max(1,n+delta);const el=$('#crmQty');if(el)el.value=cw.qty;crmUpdatePricing()}
function crmQtyNext(){
 const n=+$('#crmQty').value;
 if(!Number.isInteger(n)||n<1){cw.err='Укажите целое количество, не меньше 1';render();return}
 cw.qty=n;crmStep(cw.adding?'review':'deadline');
}
function crmCurrentLines(){
 if(!cw)return[];
 const out=cw.lines.map(l=>({...l}));
 if(cw.typeId&&cw.dbi!=null&&cw.conn!=null){const l={variant:cw.typeId+'|'+cw.dbi+'|'+cw.conn,qty:+cw.qty};if(cw.priceEdit&&cw.priceEdit.variant===l.variant)l.priceEdit=cw.priceEdit.value;out.push(l)}
 return out;
}
function crmSetDays(n){cw.deadline=crmDate(n);render()}
function crmDeadlineNext(){if(!cw.deadline||!/^\d{4}-\d{2}-\d{2}$/.test(cw.deadline)){cw.err='Укажите дату срока';render();return}crmStep('review')}
function crmAddAnother(){
 cw.lines=crmCurrentLines();cw.priceEdit=null;cw.typeId=null;cw.dbi=null;cw.conn=null;cw.qty=1;cw.adding=true;crmStep('type');
}
function crmRemoveLine(i,current){
 if(current){cw.typeId=null;cw.dbi=null;cw.conn=null;cw.qty=1;cw.priceEdit=null;
  if(cw.lines.length){const l=cw.lines.pop(),p=parseVariant(l);cw.typeId=p.typeId;cw.dbi=p.dbi;cw.conn=p.conn;cw.qty=l.qty;if(priceOwn(l,'priceEdit'))cw.priceEdit={variant:l.variant,value:l.priceEdit}}
  else{cw.step='type'}
 }else cw.lines.splice(i,1);
 render();
}
function crmChoice(label,action,sub='',data=''){return`<button class="crm-choice" ${data} onclick="${action}"><span>${label}</span>${sub?`<small>${sub}</small>`:''}</button>`}
function crmWizard(){
 if(needsMig(D))return crmFrame('Новый заказ','<div class="crm-card">Сначала обновите схему склада (баннер выше).</div>');
 if(!cw)return crmFrame('Новый заказ','<button class="crm-btn primary" onclick="crmNewInit();render()">Начать новый заказ</button>');
 const cl=(D.clients||[]).find(c=>c._id===cw.clientId),t=crmType();
 const err=cw.err?`<div class="crm-error">${esc(cw.err)}</div>`:'';
 const crumb=cl?`<div class="crm-crumb">Новый заказ · ${esc(cl.name)}${t&&cw.step!=='type'?' · '+esc(t.name):''}${t&&!noDbiType(t)&&cw.dbi!=null&&['conn','qty','deadline'].includes(cw.step)?' · '+esc(cw.dbi)+' дБи':''}</div>`:'';
 const frame=(title,body)=>crmFrame(title,crumb+err+body);
 if(cw.step==='client')return frame('Выберите клиента',`${crmSearchBox('crmClientSearch','orderClients','Поиск клиента')}<div id="crmList" class="crm-list">${crmClientList(true)}</div><button class="crm-btn" id="crmWizardAddClient" onclick="crmEditClient('')">+ Добавить клиента</button>`);
 if(cw.step==='type')return frame('Диапазон (ГГц)',`<div class="crm-choices">${[...D.types].sort((a,b)=>ghz(a)-ghz(b)).map(x=>crmChoice(esc(x.name),`crmPickType('${esc(x.id)}')`,'',`data-crm-type="${esc(x.id)}"`)).join('')}</div>`);
 if(!t)return frame('Новый заказ','<button class="crm-btn" onclick="crmStep(\'type\')">Выберите диапазон</button>');
 if(cw.step==='dbi')return frame('Усиление',`<div class="crm-choices">${(t.dbis||DEFAULT_DBIS).map(d=>crmChoice(esc(d)+' дБи',`crmPickDbi('${esc(d)}')`,'готовых: '+fmtN(D.stock[t.id+'|'+d+'|horn']||0),`data-crm-dbi="${esc(d)}"`)).join('')}</div>`);
 if(cw.step==='conn')return frame('Сколько разъёмов?',`<div class="crm-choices">${(t.conns||DEFAULT_CONNS).map(c=>crmChoice(esc(c)+( +c===1?' разъём':' разъёма'),`crmPickConn(${+c})`,'стаканов: '+fmtN(D.stock[t.id+'|'+c+'|cup']||0),`data-crm-conn="${esc(c)}"`)).join('')}</div>`);
 if(cw.step==='qty')return frame('Сколько антенн?',`<div class="crm-card"><b>${esc(variantLabel(cw.typeId,cw.dbi,cw.conn))}</b>${crmPriceEditor(cw.lines.length,crmCurrentLines()[cw.lines.length],'qty')}</div><div class="crm-qty"><button aria-label="Меньше" onclick="crmQty(-1)">−</button><input id="crmQty" type="number" inputmode="numeric" min="1" step="1" value="${esc(cw.qty)}" oninput="cw.qty=this.value;crmUpdatePricing()"><button aria-label="Больше" onclick="crmQty(1)">+</button></div><div class="crm-presets">${[1,2,5,10].map(n=>`<button onclick="cw.qty=${n};$('#crmQty').value=${n};crmUpdatePricing()">${n}</button>`).join('')}</div><button class="crm-btn primary big" id="crmQtyNext" onclick="crmQtyNext()">Далее</button>`);
 if(cw.step==='deadline')return frame('Срок заказа',`<div class="crm-choices">${[[1,'Завтра'],[3,'Через 3 дня'],[7,'Через неделю'],[14,'Через 2 недели']].map(([n,l])=>`<button class="crm-choice ${cw.deadline===crmDate(n)?'selected':''}" data-crm-days="${n}" onclick="cw.deadline=crmDate(${n});crmDeadlineNext()"><span>${l}</span><small class="${cw.deadline===crmDate(n)?'crm-white':''}">${fmtD(crmDate(n))}</small></button>`).join('')}</div><label class="crm-label" for="crmDate">Или выберите дату</label><input class="crm-date" id="crmDate" type="date" value="${esc(cw.deadline)}" oninput="cw.deadline=this.value"><button class="crm-btn primary big" id="crmDeadlineNext" onclick="crmDeadlineNext()">Далее</button>`);

 const ls=crmCurrentLines(),req=requirements(D,ls),res=reservedMap(D);
 const warns=req.filter(x=>x.short>0);
 const reservedWarn=req.filter(x=>!x.short&&x.need>(x.have||0)-(res[x.key]||0));
 return crmFrame('Проверьте заказ',`${err}<div class="crm-card" id="crmReview">
 <div><span class="crm-label">Клиент</span><b class="crm-big">${esc(cl?cl.name:'—')}</b></div>
 <div><span class="crm-label">Срок</span><b class="crm-big">${fmtD(cw.deadline)}</b></div>
 ${ls.map((l,i)=>{const p=parseVariant(l),current=i===cw.lines.length;return`<div class="crm-line crm-pricedline"><b>${fmtN(l.qty)} × ${esc(variantLabel(p.typeId,p.dbi,p.conn))}</b>${ls.length>1?`<button class="crm-remove" aria-label="Убрать позицию" onclick="crmRemoveLine(${i},${current})">✕</button>`:''}${crmPriceEditor(i,l,'review')}</div>`}).join('')}
 </div>
 <div class="crm-total crm-total-review" id="crmReviewTotal" aria-live="polite">${crmTotalHtml(pricePreview(ls,ls.map(crmPriceRaw)))}</div>
 <div class="crm-card"><b class="crm-big">Потребуется</b><p>Детали будут обещаны в заказах. Со склада спишутся, когда запишете отгрузку.</p>
 <table class="crm-req"><tr><th>Деталь</th><th>Нужно</th><th>На складе</th></tr>${req.map(x=>`<tr><td>${esc(partName(D,x.key))}${(res[x.key]||0)?`<div class="crm-muted">уже обещано: ${fmtN(res[x.key])}</div>`:''}</td><td>${fmtN(x.need)}</td><td class="${x.short?'crm-red':''}">${fmtN(x.have)}</td></tr>`).join('')}</table></div>
 ${warns.length?`<div class="crm-card crm-warning" id="crmWarn"><b class="crm-red">Можно оформить, но на складе не хватает:</b>${warns.map(x=>`<div class="crm-red">${esc(partName(D,x.key))}: ${esc(shortPlain(D,x))}</div>`).join('')}</div>`:''}
 ${reservedWarn.length?`<div class="crm-card crm-warning"><b class="crm-red">Часть остатков уже обещана в других заказах:</b>${reservedWarn.map(x=>`<div class="crm-red">${esc(partName(D,x.key))}</div>`).join('')}</div>`:''}
 <label class="crm-label" for="crmNote">Комментарий (необязательно)</label><textarea id="crmNote" oninput="cw.note=this.value">${esc(cw.note)}</textarea>
 <button class="crm-btn primary big" id="crmSaveOrder" onclick="crmSaveOrder()" ${crmBusy||!req.length?'disabled':''}>${crmBusy?'Сохраняю…':'Сохранить заказ'}</button>
 <button class="crm-btn" id="crmAddAnother" onclick="crmAddAnother()" ${crmBusy?'disabled':''}>+ Добавить ещё антенну</button>`);
}
async function crmSaveOrder(){
 if(crmBusy||!cw)return;
 const cl=(D.clients||[]).find(c=>c._id===cw.clientId);
 try{
  if(!cl)throw Error('Выберите клиента');
  if(!cw.deadline)throw Error('Укажите дату срока');
  const ls=crmPricingLines();if(!ls.length)throw Error('Добавьте антенны');
  const review=document.querySelector('main .crm');
  let reviewHtml='';
  if(review){
   const copy=review.cloneNode(true),src=[...review.querySelectorAll('input,textarea')],dst=[...copy.querySelectorAll('input,textarea')];
   src.forEach((el,i)=>{if(el.tagName==='TEXTAREA')dst[i].textContent=el.value;else dst[i].setAttribute('value',el.value)});
   reviewHtml=copy.outerHTML;
  }
  const main=document.querySelector('main'),top=main?main.scrollTop:0,win=window.scrollY;
  crmBusy=true;
  const btn=$('#crmSaveOrder');if(btn){btn.disabled=true;btn.textContent='Сохраняю…'}
  const r=await FB.order(ls,{clientId:cl._id,clientName:cl.name,deadline:cw.deadline,note:(cw.note||'').trim(),priced:true});
  crmSaved={reviewHtml,id:typeof r==='object'?r.id:r,orderId:(r&&r.orderId)||'',order:(r&&r.order)||null,shortfalls:(r&&r.shortfalls)||[]};
  if(r&&r.order&&!D.orders.some(o=>o._id===r.orderId))D.orders=[r.order,...D.orders];
  crmBusy=false;cw=null;crm={stack:[{p:'menu'},{p:'saved'}]};navReplace();render();
  crmShowSaved();
 }catch(e){crmBusy=false;if(cw)cw.err=FB.err(e);render()}
}
function crmSavedConfirmation(o){
 return`<section class="crm-card crm-saved-confirmation" id="crmSavedSummary" aria-label="Заказ сохранён">
 <div class="crm-saved-title">✓ Заказ #${esc(o?o.id:crmSaved.id)} сохранён</div>
 ${o?`<div class="crm-saved-total">${esc(o.clientName||'')} · <b>${orderTotalText(o)}</b></div>`:''}
 <div class="crm-saved-hint">Чтобы получить счёт, выберите, от кого его выставить:</div>
 <div id="crmInvoiceActions">${invoiceControls(o)}</div>
 </section>`;
}
function crmShowSaved(){
 const el=document.getElementById('crmSavedSummary');
 if(!el)return;
 crmScroll();
 const main=document.querySelector('main');
 if(main){
  const delta=el.getBoundingClientRect().top-main.getBoundingClientRect().top-12;
  main.scrollTop=Math.max(0,main.scrollTop+delta);
 }
}
function crmSavedView(){
 if(!crmSaved)return crmMenu();
 if(crmSaved.reviewHtml){
  const o=(D.orders||[]).find(x=>crmSaved.orderId?x._id===crmSaved.orderId:String(x.id)===String(crmSaved.id))||crmSaved.order;
  const tpl=document.createElement('template');tpl.innerHTML=crmSaved.reviewHtml;
  const root=tpl.content.firstElementChild;
  root.querySelector('h1').textContent='Заказ #'+crmSaved.id+' сохранён';
  const top=root.querySelector('.crm-top .crm-tomenu');if(top)top.remove();
  const review=root.querySelector('#crmReview');if(review)review.id='crmSaved';
  root.querySelectorAll('input,textarea,select,.crm-remove').forEach(el=>{el.disabled=true;el.removeAttribute('oninput');el.removeAttribute('onclick')});
  const save=root.querySelector('#crmSaveOrder');
  if(save){save.id='crmSavedStatus';save.disabled=true;save.removeAttribute('onclick');save.textContent='Заказ сохранён'}
  const add=root.querySelector('#crmAddAnother');
  if(add)add.remove();
  root.querySelector('h1').insertAdjacentHTML('afterend',crmSavedConfirmation(o));
  root.insertAdjacentHTML('beforeend',`${o?`<button class="crm-btn" id="crmSavedOpen" onclick="crm.stack=[{p:'menu'},{p:'${isOpenOrder(o)?'active':'history'}'}];crmOpenOrder('${esc(o._id)}')">Открыть заказ</button>`:''}
  <button class="crm-btn" id="crmSavedActive" onclick="crm.stack=[{p:'menu'}];crmSection('active')">Активные заказы</button>
  <button class="crm-btn" onclick="crmStackMenu()">К меню заказов</button>`);
  return root.outerHTML;
 }
 const o=(D.orders||[]).find(x=>crmSaved.orderId?x._id===crmSaved.orderId:String(x.id)===String(crmSaved.id))||crmSaved.order;
 const sf=crmSaved.shortfalls||[];
 const ls=o?(o.lines||[]):[];
 let req=[];
 try{req=requirements(D,ls)}catch(e){req=[]}
 return crmFrame('Заказ #'+esc(crmSaved.id)+' сохранён',crmSavedConfirmation(o)+`<div class="crm-card" id="crmSaved">
 <div><span class="crm-label">Клиент</span><b class="crm-big">${esc(o?o.clientName||'—':'—')}</b></div>
 ${o?`<div><span class="crm-label">Срок</span><b class="crm-big">${fmtD(o.deadline)}</b></div>`:''}
 ${ls.map(l=>{const x=invoiceLine(l);return`<div class="crm-line crm-pricedline"><b>${fmtN(l.qty)} × ${esc(crmLabel(l))}</b><div class="crm-priceedit"><div class="pr-col"><span class="crm-label">Цена за 1 шт., ₴</span><div>${fmtMoney(x.unitPrice)}</div></div><div class="pr-sum">× ${fmtN(l.qty)} = <b>${fmtMoney(x.lineSum)}</b></div></div></div>`}).join('')}
 <div class="crm-muted">Детали обещаны в заказе. Со склада они спишутся при отгрузке.</div>
 </div>
 ${o?`<div class="crm-total crm-total-review" id="crmSavedTotal"><div class="crm-total-label">Общая сумма</div><div class="crm-total-value">${orderTotalText(o)}</div></div>`:''}
 ${req.length?`<div class="crm-card"><b class="crm-big">Потребуется</b><table class="crm-req"><tr><th>Деталь</th><th>Нужно</th><th>На складе</th></tr>${req.map(x=>`<tr><td>${esc(partName(D,x.key))}</td><td>${fmtN(x.need)}</td><td>${fmtN(x.have)}</td></tr>`).join('')}</table></div>`:''}
 ${sf.length?`<div class="crm-card crm-warning" id="crmSavedShort"><b class="crm-red">На складе не хватает:</b>${sf.map(p=>{const h=hornShortHint(D,p.key);return`<div class="crm-red">${esc(p.name)} — ${fmtN(p.short)}${h?' ('+esc(h)+')':''}</div>`}).join('')}</div>${crmShortage()}`:''}
 ${o&&o.note?`<div><span class="crm-label">Комментарий</span><div class="crm-pre">${esc(o.note)}</div></div>`:''}
 <button class="crm-btn primary big" disabled>Заказ сохранён</button>
 ${o?`<button class="crm-btn" id="crmSavedOpen" onclick="crm.stack=[{p:'menu'},{p:'${isOpenOrder(o)?'active':'history'}'}];crmOpenOrder('${esc(o._id)}')">Открыть заказ</button>`:''}
 <button class="crm-btn" id="crmSavedActive" onclick="crm.stack=[{p:'menu'}];crmSection('active')">Активные заказы</button>
 <button class="crm-btn" onclick="crmStackMenu()">К меню заказов</button>`);
}

function crmOrderDetail(id){
 const o=(D.orders||[]).find(x=>x._id===id);
 if(!o)return crmFrame('Заказ','<div class="crm-empty">Заказ не найден</div>');
 const tot=orderTotals(o),open=isOpenOrder(o),stage=orderStage(o),oid=esc(o._id);
 const cl=(D.clients||[]).find(c=>crmBelongs(o,c));
 const remLines=(o.lines||[]).map((l,i)=>({...l,qty:lineRemaining(o,i)})).filter(l=>+l.qty>0);
 const live=open?(isReserveOrder(o)?requirements(D,remLines).filter(x=>x.short>0):(o.shortfalls||[]).filter(p=>p.short>0)):[];
 return crmFrame('Заказ #'+esc(o.id),`<div class="crm-card crm-detail-invoice"><b>Счёт для клиента</b><div id="crmInvoiceActions">${invoiceControls(o)}</div></div><div class="crm-card" id="crmOrderDetail">
 <div><span class="crm-label">Клиент</span>${cl?`<button class="crm-link" onclick="crmPush('client',{id:'${esc(cl._id)}'})">${esc(o.clientName||cl.name)} ›</button>`:`<b class="crm-big">${esc(o.clientName||'—')}</b>`}</div>
 <div class="crm-deadline crm-big">${crmDeadline(o)}</div>
 <div><span class="chip">${esc(STAGE[stage]||stage)}</span></div>
 ${o.note?`<div class="crm-pre"><span class="crm-label">Комментарий</span>${esc(o.note)}</div>`:''}
 </div>
 ${orderPriceDetail(o)}
 ${live.length?`<div class="crm-card crm-warning"><b class="crm-red">Не хватает на складе:</b>${live.map(p=>`<div class="crm-red">${esc(p.name||partName(D,p.key))} ×${fmtN(p.short)}</div>`).join('')}</div>${crmShortage()}`:''}
 <div class="crm-card"><b class="crm-big">Отгружено ${fmtN(tot.shipped)} из ${fmtN(tot.total)}</b>${open&&tot.remaining?`<div>Осталось отгрузить: <b>${fmtN(tot.remaining)}</b></div>`:''}
 <table><tr><th>Позиция</th><th>Заказ</th><th>Отгружено</th><th>Осталось</th></tr>${(o.lines||[]).map((l,i)=>`<tr><td>${esc(crmLabel(l))}</td><td>${fmtN(l.qty)}</td><td>${fmtN(lineShipped(o,i))}</td><td>${fmtN(lineRemaining(o,i))}</td></tr>`).join('')||'<tr><td colspan="4">Нет позиций</td></tr>'}</table></div>
 ${open&&tot.remaining&&!shipDlg?`<button class="crm-btn primary big" id="crmShip" onclick="openShip('${oid}')">Отгрузить</button>`:''}
 ${shipDlg&&shipDlg.oid===o._id?crmShipForm(o):''}
 ${open?`<div class="crm-actions">${stage==='new'?`<button class="crm-btn" onclick="doStartWork('${oid}')">В работу</button>`:''}${tot.remaining?`<button class="crm-btn" id="crmComplete" onclick="doComplete('${oid}')">Отгрузить остаток</button>`:`<button class="crm-btn" onclick="doComplete('${oid}')">Закрыть заказ</button>`}<button class="crm-btn crm-cancel" id="crmCancel" onclick="doCancel('${oid}')">Отменить заказ</button></div>`:''}
 <details class="crm-card"><summary>Отгрузки (${(o.shipments||[]).length})</summary>${shipListHtml(o)}</details>
 <details class="crm-card"><summary>Комплектующие</summary>${partsBlock(o)}</details>`);
}
function crmShipForm(o){
 const tot=orderTotals(o);
 return`<div class="crm-card" id="sform"><b class="crm-big">Отгрузка</b>
 <label class="crm-label" for="sdate">Дата</label><input id="sdate" type="date" value="${esc(shipDlg.date||todayISO())}" oninput="shipDlg.date=this.value">
 ${(o.lines||[]).map((l,i)=>{const rem=lineRemaining(o,i);const v=shipDlg.qtys&&shipDlg.qtys[i]!=null?shipDlg.qtys[i]:'';
 return`<div class="crm-shipline"><span><b>${esc(crmLabel(l))}</b><br><span class="crm-muted">осталось ${rem} из ${l.qty}</span></span><input type="number" inputmode="numeric" min="0" max="${rem}" step="1" value="${esc(v)}" ${rem?'':'disabled'} aria-label="Количество к отгрузке" oninput="shipDlg.qtys=shipDlg.qtys||{};shipDlg.qtys[${i}]=this.value"></div>`}).join('')}
 <button class="crm-btn" onclick="fillRemainShip('${esc(o._id)}')">Всё оставшееся (${fmtN(tot.remaining)})</button>
 <label class="crm-label" for="snote">Комментарий (необязательно)</label><input id="snote" placeholder="Например: забрал водитель" value="${esc(shipDlg.note||'')}" oninput="shipDlg.note=this.value">
 <p class="crm-muted">${isReserveOrder(o)?'Комплектующие спишутся со склада при записи отгрузки.':'Склад повторно не списывается — комплектующие уже учтены при создании заказа.'}</p>
 <button class="crm-btn primary big" id="crmShipSave" onclick="crmDoShip('${esc(o._id)}')" ${crmBusy?'disabled':''}>Записать отгрузку</button>
 <button class="crm-btn" onclick="shipDlg=null;render()">Отмена</button></div>`;
}
async function crmDoShip(oid){
 const o=(D.orders||[]).find(x=>x._id===oid);if(!o||!shipDlg||crmBusy)return;
 const date=$('#sdate')&&$('#sdate').value;const note=$('#snote')&&$('#snote').value;
 const items=(o.lines||[]).map((_,i)=>({i,qty:+((shipDlg.qtys&&shipDlg.qtys[i])||0)})).filter(x=>x.qty>0);
 if(items.some(x=>!Number.isInteger(x.qty))){bad('Укажите целое количество');render();return}
 crmBusy=true;const b=$('#crmShipSave');if(b)b.disabled=true;
 try{const r=await FB.shipOrder(oid,items,date,note);shipDlg=null;
  ok(r.closed?'Заказ полностью отгружен и перенесён в архив':'Отгрузка записана: '+r.shipment.lines.map(x=>esc(x.label)+' ×'+x.qty).join(', '));
 }catch(e){bad(esc(FB.err(e)))}
 crmBusy=false;render();
}

function crmView(){
 const c=crmCur();
 switch(c.p){
 case 'menu':return crmMenu();
 case 'new':return crmWizard();
 case 'saved':return crmSavedView();
 case 'clients':return crmFrame('Клиенты',`<button class="crm-btn primary" id="crmAddClient" onclick="crmEditClient('')">+ Добавить клиента</button>${crmSearchBox('crmClientsSearch','clients','Имя или телефон')}<div id="crmList" class="crm-list">${crmListHtml()}</div>`);
 case 'client':return crmClientCard(c.id);
 case 'clientEdit':return crmEditView();
 case 'active':return crmFrame('Активные заказы',crmShortage()+crmSearchBox('crmActiveSearch','active','Клиент, номер или антенна')+`<div id="crmList" class="crm-list">${crmListHtml()}</div>`);
 case 'history':return crmFrame('История заказов',crmSearchBox('crmHistorySearch','history','Клиент, номер или антенна')+`<div class="crm-filters">${[['all','Все'],['done','Выполненные'],['cancelled','Отменённые']].map(([k,l])=>`<button class="${crmHist===k?'selected':''}" data-crm-hist="${k}" onclick="crmHist='${k}';render()">${l}</button>`).join('')}</div><div id="crmList" class="crm-list">${crmListHtml()}</div>`);
 case 'order':return crmOrderDetail(c.id);
 default:return crmMenu();
 }
}
