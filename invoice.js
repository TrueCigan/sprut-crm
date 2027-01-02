/* ===== Запросы на счета Бухгалтеру ===== */
const INVOICE_DEFAULT_ISSUERS=[
 {full:'ФОП Прочан Костянтин Віталійович',short:'Прочан К.В.'},
 {full:'ФОП Прочан Віталій Володимирович',short:'Прочан В.В.'}
];
let invoiceUI={},invoiceIssuersDraft=null,invoiceIssuersBase=null,invoiceIssuersBusy=false,invoiceIssuersError='';
const invoiceClone=x=>JSON.parse(JSON.stringify(x));
function invoiceIssuers(){return D&&Array.isArray(D.invoiceIssuers)?D.invoiceIssuers:INVOICE_DEFAULT_ISSUERS}
function resetInvoiceState(){invoiceUI={};invoiceIssuersDraft=null;invoiceIssuersBase=null;invoiceIssuersBusy=false;invoiceIssuersError=''}
function invoiceState(id){return invoiceUI[id]||(invoiceUI[id]={confirm:null,sending:false,success:'',error:''})}
function invoiceSameIssuer(a,b){if(!a||!b)return false;const x=typeof a==='string'?{full:a,short:a}:a;return x.full===b.full||(!!x.short&&x.short===b.short)}
function invoicePrevious(o,issuer){return(o&&Array.isArray(o.invoiceRequests)?o.invoiceRequests:[]).filter(r=>invoiceSameIssuer(r.issuer,issuer))}
function invoiceIssuerName(i){return typeof i==='string'?i:(i&&(i.short||i.full))||''}
function invoiceLocalOrder(id){return(D&&D.orders||[]).find(o=>o._id===id)}

function invoiceDate(ts){
 if(!ts)return'';
 const s=String(ts);if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;
 const d=new Date(ts);if(isNaN(d))return s;
 return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kiev',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
}
function invoiceLine(l){
 const p=parseVariant(l),noDbi=p.typeId==='3-4'||p.typeId==='10-12'||isND(p.dbi);
 const dbi=noDbi?null:p.dbi;
 const conn=p.conn===1?'1 разъём':p.conn===2?'2 разъёма':p.conn+' разъёмов';
 const variant=p.typeId&&p.typeId!=='undefined'?`${p.typeId} ГГц${dbi!=null?' '+dbi+' дБи':''}, ${conn}`:crmLabel(l);
 const unitPrice=priceKnown(l.unitPrice)?l.unitPrice:null;
 const lineSum=priceKnown(l.lineTotal)?l.lineTotal:unitPrice!=null?Math.round(unitPrice*100*(+l.qty||0))/100:null;
 return{variant,range:p.typeId||'',dBi:dbi,connectors:Number.isFinite(p.conn)?p.conn:null,qty:+l.qty||0,unitPrice,lineSum};
}
function invoicePayload(o,issuer){
 const c=(D.clients||[]).find(c=>crmBelongs(o,c))||{};
 const client={name:c.name||o.clientName||'',phone:c.phone||''};
 const city=c.city||c.cityName||'';if(city)client.city=city;
 const requisites=c.requisites||c.requisite||'';if(requisites)client.requisites=requisites;
 if(c.notes)client.notes=c.notes;
 if(c.address)client.address=c.address;
 if(c.contact)client.contact=c.contact;
 const u=me();
 return{type:'invoice_request',orderId:o._id,orderNumber:o.id,orderDate:invoiceDate(o.ts||o.date),client,
  issuer:{full:issuer.full,short:issuer.short},lines:(o.lines||[]).map(invoiceLine),
  total:priceKnown(o.total)?o.total:null,currency:'UAH',deadline:o.deadline||'',comment:o.note||'',
  requestedBy:u.name||u.login||u.displayName||U||''};
}
// Proxy on Render signs and forwards the request to the Бухгалтер webhook.
const INVOICE_PROXY_URL='https://sprut-invoice-proxy.onrender.com';
const INVOICE_PROXY_EMU='http://127.0.0.1:8787';
const INVOICE_TIMEOUT_MS=90000;
function invoiceProxyUrl(){
 const emu=new URLSearchParams(location.search).has('emu');
 if(emu){
  const override=new URLSearchParams(location.search).get('proxy');
  const base=override||INVOICE_PROXY_EMU;
  const u=new URL(base);
  if(!['127.0.0.1','localhost'].includes(u.hostname))throw Error('В тестовом режиме отправка на внешний сервер отключена.');
  return u.origin+'/invoice';
 }
 return INVOICE_PROXY_URL.replace(/\/+$/,'')+'/invoice';
}

function invoiceOrderId(el){return el.closest('[data-invoice]').dataset.invoice}
function invoiceAsk(id,index){
 const o=invoiceLocalOrder(id),issuer=invoiceIssuers()[index],st=invoiceState(id);
 if(!o||!issuer||st.sending)return;
 st.error='';
 if(!priceKnown(o.total)){st.confirm=null;st.error='У заказа не указана общая сумма. Укажите цены в карточке заказа и повторите запрос.';render();return}
 if(orderPriceEdit&&orderPriceEdit.id===id){st.confirm=null;st.error='Сначала сохраните или отмените изменение цен.';render();return}
 st.confirm={issuer:invoiceClone(issuer),previous:invoicePrevious(o,issuer).length,total:o.total,signature:orderPriceSignature(o)};
 render();
}
function invoiceCancel(id){const st=invoiceState(id);if(st.sending)return;st.confirm=null;st.error='';render()}
function invoiceUpdateLocal(id,record){
 const o=invoiceLocalOrder(id);if(!o)return;
 const list=Array.isArray(o.invoiceRequests)?o.invoiceRequests:[];
 if(!list.some(r=>r.requestId&&r.requestId===record.requestId))o.invoiceRequests=[...list,record];
}
async function invoiceSend(id){
 const st=invoiceState(id);if(st.sending||!st.confirm)return;
 const confirmation=st.confirm,owner=D,issuer=confirmation.issuer;
 st.sending=true;st.error='';st.success='';
 document.querySelectorAll('[data-invoice] button').forEach(b=>{if(b.closest('[data-invoice]').dataset.invoice===id)b.disabled=true});
 render();
 let lock=null,sent=false,record=null;
 const token=(crypto.randomUUID?crypto.randomUUID():String(Date.now())+'-'+Math.random().toString(36).slice(2));
 try{
  const url=invoiceProxyUrl();
  const order=await FB.beginInvoiceRequest(id,issuer,confirmation,token);
  lock=token;
  if(order.reconfirm){
   lock=null;
   st.confirm={issuer,previous:invoicePrevious(order.order,issuer).length,total:order.order.total,signature:orderPriceSignature(order.order),unresolved:!!order.unresolved};
   throw Error('Заказ или история запросов изменились. Проверьте данные и подтвердите отправку ещё раз.');
  }
  const o={...order.order,_id:id};
  const payload=invoicePayload(o,issuer);
  payload.requestId=token;
  const rawBody=JSON.stringify(payload);
  const idToken=await FB.getIdToken();
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),INVOICE_TIMEOUT_MS);
  let response;
  try{
   response=await fetch(url,{method:'POST',mode:'cors',credentials:'omit',redirect:'error',
    headers:{'Content-Type':'application/json','Authorization':'Bearer '+idToken},body:rawBody,signal:controller.signal});
  }catch(e){
   throw Error(e.name==='AbortError'?'Сервер не ответил вовремя. Перед повторной отправкой проверьте чат Бухгалтера.':'Не удалось отправить запрос Бухгалтеру. Проверьте интернет; также браузер мог заблокировать запрос (CORS).');
  }finally{clearTimeout(timer)}
  if(!response.ok){
   let code='';try{code=(await response.clone().json()).error||''}catch(x){}
   if(response.status===401)throw Error('Не удалось подтвердить вход в CRM. Выйдите и войдите снова, затем повторите запрос.');
   if(response.status===403)throw Error('Отправка счетов для этого пользователя запрещена.');
   if(response.status===503||code==='proxy_not_configured')throw Error('Отправка счетов ещё не настроена на сервере.');
   throw Error('Не удалось отправить запрос Бухгалтеру: сервер ответил '+response.status+'.');
  }
  sent=true;
  record={requestId:token,issuer:{full:issuer.full,short:issuer.short},at:new Date().toISOString(),by:payload.requestedBy,total:payload.total};
  await FB.finishInvoiceRequest(id,token,record);
  lock=null;
  if(D===owner)invoiceUpdateLocal(id,record);
  st.confirm=null;
  st.success='Запрос отправлен — счёт появится в чате Бухгалтера';
 }catch(e){
  if(sent){
   st.confirm=null;st.unrecorded=record;
   st.success='Запрос отправлен — счёт появится в чате Бухгалтера';
   st.error='Запрос отправлен, но не удалось записать это в заказ. Не отправляйте его повторно без проверки чата Бухгалтера.';
   if(D===owner)invoiceUpdateLocal(id,record);
   // Retain the database lock so other users also see a warning before resending.
  }else{
   st.error=FB.err(e);
   if(lock){try{await FB.finishInvoiceRequest(id,lock,null)}catch(x){console.error('Не удалось снять блокировку запроса на счёт')}}
  }
 }
 st.sending=false;
 if(D===owner&&U)render();
}

function invoiceControls(o){
 if(!o)return'<div class="inv-controls"><p class="crm-muted">Заказ загружается…</p></div>';
 const st=invoiceUI[o._id]||{},list=invoiceIssuers(),history=Array.isArray(o.invoiceRequests)?o.invoiceRequests:[];
 const c=st.confirm;
 let body=`<div class="inv-buttons">${list.map((i,n)=>`<button type="button" class="inv-btn" data-invoice-issuer="${n}" title="${esc(i.full)}" onclick="invoiceAsk(invoiceOrderId(this),${n})" ${st.sending?'disabled':''}>Счёт от ${esc(i.short)}</button>`).join('')}</div>`;
 if(c){
  const repeated=c.previous>0;
  body+=`<div class="inv-confirm" role="group" aria-label="Подтверждение запроса на счёт">
   <b>${repeated?'Запрос на счёт от '+esc(c.issuer.short)+' уже отправлялся. Отправить повторно?':'Отправить запрос на счёт Бухгалтеру?'}</b>
   ${c.unresolved?'<div>Предыдущая отправка не завершилась записью в заказе. Проверьте чат Бухгалтера перед повторной отправкой.</div>':''}
   <div class="inv-small">${esc(c.issuer.full)} · ${fmtMoney(c.total)}</div>
   ${orderStage(o)==='cancelled'?'<div class="inv-error">Этот заказ отменён.</div>':''}
   <div class="inv-buttons"><button type="button" class="inv-btn inv-yes" data-invoice-yes onclick="invoiceSend(invoiceOrderId(this))" ${st.sending?'disabled':''}>${st.sending?'Отправляю… (первый запрос может идти до минуты)':repeated?'Да, отправить повторно':'Да, отправить'}</button>
   <button type="button" class="inv-btn" data-invoice-cancel onclick="invoiceCancel(invoiceOrderId(this))" ${st.sending?'disabled':''}>Отмена</button></div>
  </div>`;
 }
 if(st.error)body+=`<div class="inv-error" role="alert">${esc(st.error)}</div>`;
 if(st.success)body+=`<div class="inv-success" role="status">${esc(st.success)}</div>`;
 if(history.length)body+=`<div class="inv-history">${history.map(r=>`<div>Счёт от ${esc(invoiceIssuerName(r.issuer))}: запрос отправлен ${esc(r.at?fmt(r.at):'')}${r.by?' · '+esc(r.by):''} · ${fmtMoney(r.total)}</div>`).join('')}</div>`;
 return`<div class="inv-controls" data-invoice="${esc(o._id)}">${body}</div>`;
}

function invoiceIssuersEdit(){
 if(!me().admin||invoiceIssuersBusy)return;
 invoiceIssuersBase=invoiceClone(invoiceIssuers());
 invoiceIssuersDraft=invoiceClone(invoiceIssuers());
 invoiceIssuersError='';render();
}
function invoiceIssuerInput(i,k,v){if(invoiceIssuersDraft&&invoiceIssuersDraft[i])invoiceIssuersDraft[i][k]=v}
function invoiceIssuerAdd(){if(!invoiceIssuersDraft||invoiceIssuersBusy)return;invoiceIssuersDraft.push({full:'',short:''});invoiceIssuersRender()}
function invoiceIssuerRemove(i){if(!invoiceIssuersDraft||invoiceIssuersBusy)return;invoiceIssuersDraft.splice(i,1);invoiceIssuersRender()}
function invoiceIssuersRender(){
 const el=document.getElementById('invoiceIssuers');
 if(el)el.outerHTML=invoiceIssuersCard();else render();
}
async function invoiceIssuersSave(){
 if(invoiceIssuersBusy||!invoiceIssuersDraft)return;
 try{
  if(!me().admin)throw Error('Только администратор');
  const list=invoiceIssuersDraft.map(x=>({full:String(x.full||'').trim(),short:String(x.short||'').trim()}));
  if(list.some(x=>!x.full||!x.short))throw Error('Укажите полное и короткое название для каждого отправителя');
  const full=new Set(list.map(x=>x.full.toLowerCase())),short=new Set(list.map(x=>x.short.toLowerCase()));
  if(full.size!==list.length||short.size!==list.length)throw Error('Названия отправителей не должны повторяться');
  invoiceIssuersBusy=true;invoiceIssuersError='';invoiceIssuersRender();
  await FB.saveInvoiceIssuers(list,invoiceIssuersBase);
  D.invoiceIssuers=list;invoiceIssuersDraft=null;invoiceIssuersBase=null;
 }catch(e){invoiceIssuersError=FB.err(e)}
 invoiceIssuersBusy=false;render();
}
function invoiceIssuersCard(){
 const admin=!!me().admin,edit=admin&&invoiceIssuersDraft;
 const list=edit?invoiceIssuersDraft:invoiceIssuers();
 const dis=invoiceIssuersBusy?'disabled':'';
 return`<div class="card" id="invoiceIssuers"><h2>От кого выставляется счёт</h2>
 ${edit?list.map((x,i)=>`<div class="inv-issuer"><label class="small" for="invFull${i}">Полное название</label><input id="invFull${i}" data-issuer-full="${i}" value="${esc(x.full)}" oninput="invoiceIssuerInput(${i},'full',this.value)" ${dis}>
 <label class="small" for="invShort${i}">Короткое название</label><input id="invShort${i}" data-issuer-short="${i}" value="${esc(x.short)}" oninput="invoiceIssuerInput(${i},'short',this.value)" ${dis}>
 <button type="button" class="inv-btn" onclick="invoiceIssuerRemove(${i})" ${dis}>Удалить</button></div>`).join('')+
 `<div class="inv-buttons"><button type="button" class="inv-btn" id="invoiceIssuerAdd" onclick="invoiceIssuerAdd()" ${dis}>+ Добавить</button><button type="button" class="p" id="invoiceIssuersSave" onclick="invoiceIssuersSave()" ${dis}>Сохранить</button><button type="button" id="invoiceIssuersCancel" onclick="invoiceIssuersDraft=null;invoiceIssuersBase=null;invoiceIssuersError='';render()" ${dis}>Отмена</button></div>`
 :list.map(x=>`<div class="inv-issuer"><b>${esc(x.full)}</b><div class="small">${esc(x.short)}</div></div>`).join('')+(admin?'<button type="button" id="invoiceIssuersEdit" onclick="invoiceIssuersEdit()">Изменить</button>':'')}
 ${invoiceIssuersError?`<div class="inv-error" role="alert">${esc(invoiceIssuersError)}</div>`:''}</div>`;
}

// Keep the same order screen in place when confirming or sending an invoice.
const invoiceOriginalRender=render;
render=function(){
 let before=null;
 try{
  if(typeof view!=='undefined'&&view==='crm'&&typeof crm!=='undefined'){
   const c=crmCur(),m=document.querySelector('main');
   if(m&&(c.p==='saved'||c.p==='order'||(c.p==='new'&&cw&&crmBusy)))
    before={key:JSON.stringify(c),page:c.p,top:m.scrollTop};
  }
 }catch(e){before=null}
 const result=invoiceOriginalRender.apply(this,arguments);
 if(before&&view==='crm'&&typeof crm!=='undefined'&&JSON.stringify(crmCur())===before.key){
  const m=document.querySelector('main');if(m)m.scrollTop=before.top;
 }
 return result;
};
