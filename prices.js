/* ===== Цены антенн и сумма заказа ===== */
const PRICE_SOURCE='https://spruttactical.com.ua/#catalog';
// С сайта: 1 разъём — RHCP или LHCP, 2 разъёма — RHCP+LHCP (+500 ₴).
const PRICE_SEED=(()=>{
 const base={'4-5|16':8700,'5-6|14':6500,'5-6|16':6800,'5-6|18':7100,'5-6|21':7700,'6-7|14':6100,'6-7|18':6800,'6-7|21':7400,'7-8|14':5500,'7-8|18':5900,'7-8|21':6700,'8-9|18':5800};
 const out={};
 TYPES.forEach(t=>{(t==='3-4'||t==='10-12'?[ND]:t==='5-6'?[14,16,18,19.5,21]:DEFAULT_DBIS).forEach(d=>[1,2].forEach(c=>{
  const p=base[t+'|'+d];
  out[t+'|'+d+'|'+c]=p==null?null:c===1?p:t==='8-9'?null:p+500;
 }))});
 out['10-12|'+ND+'|1']=5700;out['10-12|'+ND+'|2']=5700;
 return out;
})();
const priceSeed=()=>({...PRICE_SEED});
const priceKnown=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const priceOwn=(o,k)=>!!o&&Object.prototype.hasOwnProperty.call(o,k);
function fmtMoney(x){return priceKnown(x)?x.toLocaleString('ru-RU',{minimumFractionDigits:0,maximumFractionDigits:2})+'\u00a0₴':'—'}
function parsePrice(v){
 if(v==null)return null;
 const s=String(v).trim().replace(/\s/g,'').replace(',','.');
 if(s==='')return null;
 if(!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(s))throw Error('Укажите цену: число не меньше 0, не более двух знаков после запятой');
 const n=Number(s);
 if(!Number.isFinite(n)||n>100000000)throw Error('Цена слишком большая');
 return Math.round(n*100)/100;
}
function priceKey(l){
 const p=parseVariant(l),t=(typeof D!=='undefined'&&D&&D.types||[]).find(x=>x.id===p.typeId);
 const d=p.typeId==='3-4'||p.typeId==='10-12'||(t&&noDbiType(t))?ND:p.dbi;
 return p.typeId+'|'+d+'|'+p.conn;
}
function pricesWithV37(prices,applied){
 const out={...PRICE_SEED,...(prices||{})};
 if(!applied){out['10-12|'+ND+'|1']=5700;out['10-12|'+ND+'|2']=5700}
 return out;
}
function priceListMap(){if(typeof D!=='undefined'&&D&&D.priceList)return pricesWithV37(D.priceList,D.priceV37);return priceSeed()}
function priceListGet(l){const p=priceListMap()[priceKey(l)];return priceKnown(p)?p:null}
function pricingFromValues(lines,values){
 let cents=0,missing=0;
 const out=lines.map((l,i)=>{
  const p=parsePrice(values[i]);
  const sum=p==null?null:Math.round(Math.round(p*100)*(+l.qty||0))/100;
  if(p==null)missing++;else cents+=Math.round(sum*100);
  return{...l,unitPrice:p,lineTotal:sum};
 });
 return{lines:out,total:missing||!lines.length?null:cents/100,missing,subtotal:cents/100};
}
function pricePreview(lines,values){
 let cents=0,missing=0,invalid=0;
 const sums=lines.map((l,i)=>{
  try{const p=parsePrice(values[i]);if(p==null){missing++;return null}
   const c=Math.round(Math.round(p*100)*(Math.max(0,+l.qty||0)||0));cents+=c;return c/100;
  }catch(e){invalid++;return null}
 });
 return{sums,total:missing||invalid||!lines.length?null:cents/100,missing,invalid,subtotal:cents/100};
}
function pricePreviewNote(p){
 if(p.invalid)return'<div class="crm-error">Проверьте цену: нужно число не меньше 0, не более двух знаков после запятой.</div>';
 if(p.missing)return`<div class="pr-note">Не указана цена позиций: ${p.missing}. ${p.subtotal?`Сумма позиций с ценой: ${fmtMoney(p.subtotal)}. `:''}Заказ можно сохранить без общей суммы и указать цены позже.</div>`;
 return'';
}
function priceLabel(k){const p=parseVariant(k);return variantLabel(p.typeId,p.dbi,p.conn)}

let pricePage=false,priceDraft={},priceBusy=false,priceError='',orderPriceEdit=null;
function resetPriceState(){pricePage=false;priceDraft={};priceBusy=false;priceError='';orderPriceEdit=null}
function priceText(p){return priceKnown(p)?String(p):''}
function priceCard(){
 const m=priceListMap(),ls=new Set(listVariants(D).map(v=>priceKey({variant:v.id})));
 const keys=[...ls],n=keys.filter(k=>priceKnown(m[k])).length;
 return`<div class="card" id="priceCard"><h2>Цены</h2><p class="small">Цены антенн за 1 шт. Указаны для ${n} из ${keys.length} вариантов.</p><button class="btn-w" id="priceOpen" onclick="priceOpenPage()">Открыть цены</button></div>`;
}
function priceOpenPage(){pricePage=true;priceDraft={};priceError='';navPush();render();crmScroll()}
function priceClosePage(){
 if(priceBusy)return;
 if(Object.keys(priceDraft).length&&!confirm('Закрыть без сохранения изменений?'))return;
 pricePage=false;priceDraft={};priceError='';navReplace();render();crmScroll();
}
function priceDraftInput(k,v,el){
 if(!me().admin)return;
 const current=priceOwn(priceDraft,k)?priceDraft[k].before:priceListGet({variant:k});
 const now=priceKnown(current)?current:null;
 if(v===priceText(now))delete priceDraft[k];else priceDraft[k]={value:v,before:now};
 if(el)el.classList.toggle('pr-invalid',(()=>{try{parsePrice(v);return false}catch(e){return true}})());
}
function pricesView(){
 const admin=!!me().admin,m=priceListMap(),seen=new Set();
 const groups=[...(D.types||[])].sort((a,b)=>ghz(a)-ghz(b)).map(t=>{
  const rows=[];
  (noDbiType(t)||t.id==='3-4'||t.id==='10-12'?[ND]:(t.dbis||DEFAULT_DBIS)).forEach(d=>{
   const cells=(t.conns||DEFAULT_CONNS).map(c=>{
    const k=priceKey({variant:t.id+'|'+d+'|'+c});if(seen.has(k))return'';seen.add(k);
    const v=priceOwn(priceDraft,k)?priceDraft[k].value:priceText(m[k]);
    const label=priceLabel(k);
    const control=admin?`<input type="text" inputmode="decimal" autocomplete="off" data-price-key="${esc(k)}" aria-label="${esc(label)}, цена за 1 шт., ₴" placeholder="—" value="${esc(v)}" oninput="priceDraftInput(this.getAttribute('data-price-key'),this.value,this)" ${priceBusy?'disabled':''}>`:`<b class="pr-readonly">${fmtMoney(m[k])}</b>`;
    return`<label class="pr-cell"><span>${+c===1?'1 разъём':esc(c)+' разъёма'}</span>${control}</label>`;
   }).join('');
   rows.push(`<div class="pr-row${isND(d)?' pr-nd':''}">${isND(d)?'':'<b>'+esc(d)+' дБи</b>'}<div class="pr-cells">${cells}</div></div>`);
  });
  return`<div class="crm-card"><b class="crm-big">${esc(t.name||t.id)}</b>${rows.join('')}</div>`;
 }).join('');
 const save=admin?`<button class="crm-btn primary" id="priceSave" onclick="priceSave()" ${priceBusy?'disabled':''}>${priceBusy?'Сохраняю…':'Сохранить цены'}</button>`:'';
 return`<div class="crm pr-page" id="pricesView"><div class="crm-top"><button class="backbtn" id="priceBack" onclick="priceClosePage()">← Назад</button></div><h1>Цены</h1>
 <div class="crm-card"><div>Цена за 1 шт. в гривнах (₴). Пустое поле означает, что цена не указана.</div>
 <p class="crm-muted">Начальные цены: <a href="${PRICE_SOURCE}" target="_blank" rel="noopener">spruttactical.com.ua</a>. 1 разъём — RHCP или LHCP, 2 разъёма — RHCP+LHCP. Изменение прайса не меняет уже сохранённые заказы.</p>
 ${admin?'':'<p class="crm-muted">Изменять прайс может только администратор.</p>'}${priceError?`<div class="crm-error">${esc(priceError)}</div>`:''}${save}</div>
 <div class="pr-groups">${groups}</div>${admin?`<button class="crm-btn primary" id="priceSaveBottom" onclick="priceSave()" ${priceBusy?'disabled':''}>${priceBusy?'Сохраняю…':'Сохранить цены'}</button>`:''}</div>`;
}
async function priceSave(){
 if(priceBusy)return;
 if(!me().admin){bad('Только администратор');render();return}
 try{
  const changes={};
  Object.entries(priceDraft).forEach(([k,x])=>{changes[k]={value:parsePrice(x.value),before:x.before}});
  if(!Object.keys(changes).length){priceError='';ok('Нет изменений');render();return}
  priceBusy=true;priceError='';
  document.querySelectorAll('#pricesView button,#pricesView input').forEach(e=>e.disabled=true);
  const saved=await FB.savePrices(changes);
  D.priceList=saved;D.priceV37=true;priceDraft={};priceBusy=false;ok('Цены сохранены');
 }catch(e){priceBusy=false;priceError=FB.err(e)}
 render();
}

/* Цены в новом заказе */
function crmPriceRaw(l){if(priceOwn(l,'priceEdit'))return l.priceEdit;return priceText(priceListGet(l))}
function crmPricingLines(){return crmCurrentLines().map(l=>{const x={variant:l.variant,qty:l.qty};const raw=crmPriceRaw(l);x.unitPrice=parsePrice(raw);return x})}
function crmPriceEditor(i,l,scope){
 const raw=crmPriceRaw(l),p=pricePreview([l],[raw]);
 return`<div class="crm-priceedit"><div class="pr-col"><label class="crm-label" for="${scope}Price${i}">Цена за 1 шт., ₴</label><input id="${scope}Price${i}" data-line-price="${i}" type="text" inputmode="decimal" autocomplete="off" placeholder="Не указана" value="${esc(raw)}" oninput="crmSetLinePrice(${i},this.value)" ${crmBusy?'disabled':''}></div>
 <div class="pr-sum" id="${scope}Sum${i}">× ${fmtN(Math.max(0,+l.qty||0))} = <b>${fmtMoney(p.sums[0])}</b></div></div>`;
}
function crmSetLinePrice(i,v){
 if(!cw)return;
 if(i<cw.lines.length)cw.lines[i].priceEdit=v;
 else{const l=crmCurrentLines()[i];if(l)cw.priceEdit={variant:l.variant,value:v}}
 crmUpdatePricing();
}
function crmTotalHtml(p){return`<div class="crm-total-label">Общая сумма</div><div class="crm-total-value">${fmtMoney(p.total)}</div>${pricePreviewNote(p)}`}
function crmUpdatePricing(){
 if(!cw)return;
 const ls=crmCurrentLines(),vals=ls.map(crmPriceRaw),p=pricePreview(ls,vals);
 ['review','qty'].forEach(scope=>ls.forEach((l,i)=>{const el=document.getElementById(scope+'Sum'+i);if(el)el.innerHTML=`× ${fmtN(Math.max(0,+l.qty||0))} = <b>${fmtMoney(p.sums[i])}</b>`}));
 const total=$('#crmReviewTotal');if(total)total.innerHTML=crmTotalHtml(p);
}

/* Цены сохранённого заказа */
function orderTotalText(o){return fmtMoney(o&&o.total)}
function orderPriceSignature(o){return JSON.stringify({lines:(o.lines||[]).map(l=>[lineKey(l),+l.qty||0,priceKnown(l.unitPrice)?l.unitPrice:null]),total:priceKnown(o.total)?o.total:null})}
function orderPriceStart(id){
 const o=(D.orders||[]).find(x=>x._id===id);if(!o||crmBusy)return;
 orderPriceEdit={id,values:(o.lines||[]).map(l=>priceText(l.unitPrice)),direct:priceText(o.total),base:orderPriceSignature(o),error:''};
 render();
}
function orderPriceFill(){
 if(!orderPriceEdit)return;
 const o=(D.orders||[]).find(x=>x._id===orderPriceEdit.id);if(!o)return;
 (o.lines||[]).forEach((l,i)=>{if(String(orderPriceEdit.values[i]??'').trim()===''){const p=priceListGet(l);if(p!=null)orderPriceEdit.values[i]=String(p)}});
 render();
}
function orderPriceUpdate(){
 if(!orderPriceEdit)return;
 const o=(D.orders||[]).find(x=>x._id===orderPriceEdit.id);if(!o)return;
 const p=pricePreview(o.lines||[],orderPriceEdit.values);
 (o.lines||[]).forEach((l,i)=>{const el=document.getElementById('detailSum'+i);if(el)el.innerHTML=`× ${fmtN(l.qty)} = <b>${fmtMoney(p.sums[i])}</b>`});
 const el=$('#crmDetailEditTotal');if(el)el.innerHTML=crmTotalHtml(p);
}
function orderPriceDirect(){
 if(!orderPriceEdit)return;
 let v=null;try{v=parsePrice(orderPriceEdit.direct)}catch(e){}
 const el=$('#crmDetailEditTotal');if(el)el.innerHTML=`<div class="crm-total-label">Общая сумма</div><div class="crm-total-value">${fmtMoney(v)}</div>`;
}
async function orderPriceSave(){
 if(crmBusy||!orderPriceEdit)return;
 const e=orderPriceEdit,o=(D.orders||[]).find(x=>x._id===e.id);if(!o)return;
 try{
  let payload;
  if((o.lines||[]).length)payload={values:e.values.map(parsePrice)};
  else payload={direct:parsePrice(e.direct)};
  crmBusy=true;e.error='';
  const b=$('#crmOrderPriceSave');if(b)b.disabled=true;
  const saved=await FB.saveOrderPrices(e.id,payload,e.base);
  const cur=(D.orders||[]).findIndex(x=>x._id===e.id);if(cur>=0)D.orders[cur]={...D.orders[cur],...saved};
  orderPriceEdit=null;crmBusy=false;ok('Сумма заказа сохранена');
 }catch(err){crmBusy=false;e.error=FB.err(err)}
 render();
}
function orderPriceDetail(o){
 const id=esc(o._id),e=orderPriceEdit&&orderPriceEdit.id===o._id?orderPriceEdit:null,ls=o.lines||[];
 if(e){
  const p=pricePreview(ls,e.values);
  return`<div class="crm-card" id="crmOrderPrices"><b class="crm-big">Цены заказа</b>
  ${e.error?`<div class="crm-error">${esc(e.error)}</div>`:''}
  ${ls.map((l,i)=>`<div class="crm-line crm-pricedline"><b>${fmtN(l.qty)} × ${esc(crmLabel(l))}</b><div class="crm-priceedit"><div class="pr-col"><label class="crm-label" for="detailPrice${i}">Цена за 1 шт., ₴</label><input id="detailPrice${i}" type="text" inputmode="decimal" autocomplete="off" placeholder="Не указана" value="${esc(e.values[i])}" oninput="orderPriceEdit.values[${i}]=this.value;orderPriceUpdate()"></div><div class="pr-sum" id="detailSum${i}">× ${fmtN(l.qty)} = <b>${fmtMoney(p.sums[i])}</b></div></div></div>`).join('')}
  ${!ls.length?`<label class="crm-label" for="detailDirect">Общая сумма, ₴</label><input id="detailDirect" type="text" inputmode="decimal" autocomplete="off" value="${esc(e.direct)}" oninput="orderPriceEdit.direct=this.value;orderPriceDirect()">`:''}
  ${ls.length?`<button class="crm-btn" id="crmOrderPriceFill" onclick="orderPriceFill()">Заполнить пустые цены из прайса</button>`:''}
  <div class="crm-total" id="crmDetailEditTotal">${ls.length?crmTotalHtml(p):`<div class="crm-total-label">Общая сумма</div><div class="crm-total-value">${orderTotalText(o)}</div>`}</div>
  <button class="crm-btn primary" id="crmOrderPriceSave" onclick="orderPriceSave()" ${crmBusy?'disabled':''}>Сохранить сумму</button>
  <button class="crm-btn" id="crmOrderPriceCancel" onclick="if(!crmBusy){orderPriceEdit=null;render()}">Отмена</button></div>`;
 }
 return`<div class="crm-card" id="crmOrderPrices">
 ${ls.length&&ls.some(l=>priceKnown(l.unitPrice))?ls.map(l=>`<div class="pr-detail"><b>${esc(crmLabel(l))}</b><span>${fmtMoney(l.unitPrice)} × ${fmtN(l.qty)} = <b>${fmtMoney(priceKnown(l.lineTotal)?l.lineTotal:priceKnown(l.unitPrice)?Math.round(l.unitPrice*100*(+l.qty||0))/100:null)}</b></span></div>`).join(''):''}
 <div class="crm-total"><div class="crm-total-label">Общая сумма</div><div class="crm-total-value" id="crmDetailTotal">${orderTotalText(o)}</div></div>
 <button class="crm-btn" id="crmOrderPriceEdit" onclick="orderPriceStart('${id}')">${priceKnown(o.total)?'Изменить цены':'Указать цены'}</button></div>`;
}
