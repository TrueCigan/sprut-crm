// Firestore/Auth data layer. UI (index.html) holds the in-memory copy D; this module keeps it in sync.
const V='10.12.2',G=`https://www.gstatic.com/firebasejs/${V}/`;
const {initializeApp}=await import(G+'firebase-app.js');
const {connectAuthEmulator,getAuth,signInWithEmailAndPassword,createUserWithEmailAndPassword,signOut,onAuthStateChanged,updatePassword,setPersistence,browserLocalPersistence}=await import(G+'firebase-auth.js');
const F=await import(G+'firebase-firestore.js');
const {firebaseConfig}=await import('./firebase-config.js');
const W=window;
if(!firebaseConfig.apiKey||firebaseConfig.apiKey.startsWith('PASTE')){W.STATUS='noconfig';STATUS='noconfig';render();throw Error('no config')}
const app=initializeApp(firebaseConfig),auth=getAuth(app);
const EMU=new URLSearchParams(location.search).has('emu');
// Connect before restoring a saved session, which may refresh the user's token.
if(EMU)connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
let db;
if(EMU){db=F.initializeFirestore(app,{localCache:F.memoryLocalCache()})}
else{db=F.initializeFirestore(app,{localCache:F.persistentLocalCache({tabManager:F.persistentMultipleTabManager()})})}
await setPersistence(auth,browserLocalPersistence);
if(EMU){F.connectFirestoreEmulator(db,'127.0.0.1',8080)}
const R={pub:F.doc(db,'meta','public'),cfg:F.doc(db,'config','main'),stock:F.doc(db,'stock','main')};
// login name -> synthetic email (hex of UTF-8 so Cyrillic logins work)
const email=l=>'u'+[...new TextEncoder().encode(l.trim().toLowerCase())].map(b=>b.toString(16).padStart(2,'0')).join('')+'@sprut.local';
let plugArchivePending=false;
let subs=[];const unsub=()=>{subs.forEach(f=>f());subs=[]};
const ERR={'auth/invalid-credential':'Неверный логин или пароль','auth/wrong-password':'Неверный логин или пароль','auth/user-not-found':'Неверный логин или пароль',
'auth/invalid-email':'Неверный логин','auth/email-already-in-use':'Такой логин уже зарегистрирован в Firebase (удалите его в Console → Authentication)','auth/weak-password':'Пароль слишком простой (мин. 6 символов)',
'auth/network-request-failed':'Нет связи с сервером','auth/too-many-requests':'Слишком много попыток, подождите','permission-denied':'Нет прав (доступ отключён?)','unavailable':'Нет связи — операция требует интернет',
'auth/requires-recent-login':'Выйдите и войдите заново, затем повторите'};
const err=e=>ERR[e.code]||e.message||String(e);
async function checkBoot(){try{BOOT=(await F.getDoc(R.pub)).exists()}catch(e){BOOT=true}}
const docs=s=>s.docs.map(d=>({...d.data(),_id:d.id}));
function startSync(){D={types:[],shared:[],thr:{},stock:{},expected:{},buyDismissedThrough:0,orders:[],log:[],users:[],clients:[],partners:[],welding:[],weldingLog:[],schema:0,vbom:null,inventoryApplied:null,xlsxImportApplied:null,weldingSeeded:false};let got={cfg:0,stock:0};
 const done=()=>{if(got.cfg&&got.stock){STATUS='ready';if(!D.types.length){const s=seed();D.types=s.types;D.shared=s.shared;D.thr=s.thr;D.schema=s.schema;D.vbom=s.vbom;D.weldingSeeded=!!s.weldingSeeded;D.expected=s.expected||D.expected||{}}remote()}};
 subs.push(F.onSnapshot(R.cfg,s=>{const c=s.data()||{};D.types=catalogTypes(c.types||[]);if(ME&&ME.admin&&+c.schema>=15&&catalogNeedsArchive(c.types||[])){const owner=D;F.runTransaction(db,async tx=>{const cur=await tx.get(R.cfg);if(cur.exists()&&+cur.data().schema>=15&&catalogNeedsArchive(cur.data().types||[]))tx.update(R.cfg,{types:catalogTypes(cur.data().types||[])})}).catch(e=>{if(D===owner)console.error(e)})}D.shared=archivePlugParts(c.shared||[]);D.types=D.types.map(t=>Array.isArray(t.parts)?{...t,parts:archivePlugParts(t.parts)}:t);
  if(ME&&ME.admin&&plugsNeedArchive(c)&&!plugArchivePending){plugArchivePending=true;F.runTransaction(db,async tx=>{const cur=await tx.get(R.cfg);if(!cur.exists())return;const v=cur.data();if(!plugsNeedArchive(v))return;const patch={shared:archivePlugParts(v.shared||[])};if((v.types||[]).some(t=>(t.parts||[]).some(removedPlugPart)))patch.types=v.types.map(t=>Array.isArray(t.parts)?{...t,parts:archivePlugParts(t.parts)}:t);tx.update(R.cfg,patch)}).catch(e=>console.error(e)).finally(()=>{plugArchivePending=false})}
  D.thr=c.thr||{};D.schema=c.schema||0;D.vbom=c.vbom||null;D.inventoryApplied=c.inventoryApplied||null;D.xlsxImportApplied=c.xlsxImportApplied||null;D.xlsxImportAppliedAt=c.xlsxImportAppliedAt||null;D.weldingSeeded=!!c.weldingSeeded;got.cfg=1;done()},e=>fail(e)));
 const priceRef=F.doc(db,'config','prices'),priceD=D;
 let priceSeedStarted=false;
 subs.push(F.onSnapshot(priceRef,{includeMetadataChanges:true},s=>{
  if(D!==priceD)return;
  const next=s.exists()?(s.data().prices||{}):null;
  const nextV37=!!(s.exists()&&s.data().priceV37);
  const changed=JSON.stringify(D.priceList??null)!==JSON.stringify(next)||!!D.priceV37!==nextV37;
  D.priceList=next;D.priceV37=nextV37;
  if((!s.exists()||!nextV37)&&!s.metadata.fromCache&&ME&&ME.admin&&!priceSeedStarted){
   priceSeedStarted=true;
   F.runTransaction(db,async tx=>{const cur=await tx.get(priceRef);if(!cur.exists())tx.set(priceRef,{prices:priceSeed(),priceV37:true,currency:'UAH',source:PRICE_SOURCE,updated:new Date().toISOString(),updatedBy:U||''});else if(!cur.data().priceV37)tx.update(priceRef,{prices:pricesWithV37(cur.data().prices||{},false),priceV37:true,updated:new Date().toISOString(),updatedBy:U||''})}).catch(e=>{console.error(e);priceSeedStarted=false});
  }
  if(changed)done();
 },e=>{console.error(e)}));
 const issuerD=D;
 subs.push(F.onSnapshot(F.doc(db,'config','invoiceIssuers'),s=>{if(D!==issuerD)return;D.invoiceIssuers=s.exists()&&Array.isArray(s.data().issuers)?s.data().issuers:null;done()},e=>console.error(e)));
 subs.push(F.onSnapshot(R.stock,s=>{const x=s.data()||{};D.stock=x.stock||{};D.expected=x.expected||{};D.buyDismissedThrough=+x.buyDismissedThrough||0;D.buyDismissedSig=x.buyDismissedSig||'';D.buyDismissedAt=x.buyDismissedAt||null;got.stock=1;done()},e=>fail(e)));
 subs.push(F.onSnapshot(F.collection(db,'users'),{includeMetadataChanges:true},s=>{if(D!==priceD)return;D.users=docs(s).map(u=>({...u,uid:u._id}));const m=D.users.find(u=>u.uid===ME.uid);
   if(!m&&s.metadata.fromCache)return;if(!m||m.active===false){bad('Доступ отключён администратором');FB.logout();return}ME=m;done()},e=>fail(e)));
 subs.push(F.onSnapshot(F.query(F.collection(db,'orders'),F.orderBy('id','desc'),F.limit(500)),s=>{D.orders=docs(s);done()},e=>fail(e)));
 subs.push(F.onSnapshot(F.query(F.collection(db,'log'),F.orderBy('ts','desc'),F.limit(300)),s=>{D.log=docs(s);done()},e=>fail(e)));
 subs.push(F.onSnapshot(F.query(F.collection(db,'clients'),F.orderBy('name'),F.limit(500)),s=>{D.clients=docs(s);done()},e=>fail(e)));
 subs.push(F.onSnapshot(F.collection(db,'partners'),s=>{D.partners=docs(s);done()},e=>fail(e)));
 subs.push(F.onSnapshot(F.collection(db,'welding'),s=>{D.welding=docs(s);done()},e=>fail(e)));
 subs.push(F.onSnapshot(F.query(F.collection(db,'weldingLog'),F.orderBy('ts','desc'),F.limit(200)),s=>{D.weldingLog=docs(s);done()},e=>fail(e)));
}
function fail(e){console.error(e);bad(err(e));if(e.code==='permission-denied'){FB.logout()}else{if(STATUS==='loading'&&auth.currentUser){AUTH_ERROR=err(e);STATUS='autherror'}render()}}
let BOOTING=false;
let authGeneration=0,AUTH_ERROR='';
onAuthStateChanged(auth,async u=>{if(BOOTING)return;const gen=++authGeneration;unsub();resetPriceState();resetInvoiceState();
 if(!u){U=ME=D=null;await checkBoot();if(gen!==authGeneration||auth.currentUser)return;STATUS='ready';render();return}
 const current=()=>gen===authGeneration&&auth.currentUser&&auth.currentUser.uid===u.uid;
 STATUS='loading';AUTH_ERROR='';D=null;render();
 try{const p=await F.getDoc(F.doc(db,'users',u.uid));if(!current())return;const d=p.data();
  if(!d||d.active===false){bad(d?'Доступ отключён администратором':'Пользователь не найден в списке доверенных');await signOut(auth);return}
  ME={...d,uid:u.uid};U=d.login;
  startSync()
 }catch(e){
  if(!current())return;
  console.error(e);unsub();AUTH_ERROR=err(e);STATUS='autherror';D=null;render();
 }});
// run a stock-changing operation atomically: read fresh stock, apply core function, write stock + log (+ order)
async function txStock(fn,returnOrder=false){const ts=new Date().toISOString();return F.runTransaction(db,async tx=>{const s=(await tx.get(R.stock)).data()||{stock:{},next:1};
 const d={types:D.types,shared:D.shared,thr:D.thr,vbom:D.vbom,schema:D.schema,stock:{...s.stock},expected:{...(s.expected||{})},orders:[],log:[]};const r=fn(d,s,tx);
 tx.update(R.stock,{stock:d.stock,expected:d.expected,next:d._next!=null?d._next:(d.orders.length?d.orders[0].id+1:(s.next||1))});
 d.log.forEach(l=>tx.set(F.doc(F.collection(db,'log')),{...l,uid:ME.uid}));d.orders.forEach(o=>{const ref=F.doc(F.collection(db,'orders')),data={...o,uid:ME.uid};tx.set(ref,data);if(returnOrder){r.orderId=ref.id;r.order={...data,_id:ref.id}}});return r})}
const withTimeout=(p,ms=15000)=>Promise.race([p,new Promise((_,j)=>setTimeout(()=>j({code:'unavailable'}),ms))]);
const cfgData=()=>({types:D.types,shared:D.shared,thr:D.thr,schema:D.schema||9,vbom:D.vbom||{horn:{name:'Рупор',unit:'шт',qty:1},cup:{name:'Стакан',unit:'шт',qty:1},blank:{name:'Заготовка рупора',unit:'шт',qty:2}},inventoryApplied:D.inventoryApplied||null,xlsxImportApplied:D.xlsxImportApplied||null,xlsxImportAppliedAt:D.xlsxImportAppliedAt||null,weldingSeeded:!!D.weldingSeeded});
async function seedWelding(batch,force){
  const notes=[];
  for(const p of WELD_SEED_PARTNERS){
    const ref=F.doc(db,'partners',p.id);
    const snap=await F.getDoc(ref);
    if(!snap.exists()){batch.set(ref,{name:p.name,active:true,created:new Date().toISOString(),seed:true});notes.push('Партнёр «'+p.name+'»')}
    else if(force){/* keep existing names/totals */}
  }
  for(const row of WELD_SEED_ROWS){
    const id=weldDocId(row.partnerId,row.code);
    const ref=F.doc(db,'welding',id);
    const snap=await F.getDoc(ref);
    const parsed=parseWeldCode(row.code);
    if(!snap.exists()){
      batch.set(ref,{partnerId:row.partnerId,code:row.code,typeId:parsed.typeId,dbi:parsed.dbi,conn:parsed.conn,received:row.received,returned:row.returned,seed:true,updated:new Date().toISOString()});
      notes.push(row.partnerId+': '+row.code+' '+row.received+'/'+row.returned);
    }
  }
  return notes;
}
async function migratePartners(batch){
  const notes=[];
  for(const p of WELD_SEED_PARTNERS){
    const ref=F.doc(db,'partners',p.id);
    const snap=await F.getDoc(ref);
    if(!snap.exists()){batch.set(ref,{name:p.name,active:true,created:new Date().toISOString(),seed:true});notes.push('Добавлен партнёр «'+p.name+'»')}
    else{const cur=snap.data()||{};if(cur.name!==p.name){batch.set(ref,{name:p.name,updated:new Date().toISOString()},{merge:true});notes.push('«'+(cur.name||p.id)+'» → «'+p.name+'»')}}
  }
  return notes;
}
async function migrateWeldingDocs(batch){
  const notes=[];
  const snap=await F.getDocs(F.collection(db,'welding'));
  const docs=snap.docs.map(doc=>({ref:doc.ref,id:doc.id,data:doc.data()||{}}));
  const byNew={};const dels=[];
  for(const doc of docs){
    const w=doc.data;const parsed=parseWeldCode(w.code||'',{types:(D&&D.types)||[]});
    if(!parsed){notes.push('Пропущен документ сварки '+doc.id);continue}
    const newCode=parsed.code,newId=weldDocId(w.partnerId,newCode);
    const legacy=doc.id!==newId||(w.code&&w.code!==newCode);
    if(!legacy)continue;
    if(!byNew[newId]){
      const existing=docs.find(x=>x.id===newId);
      const base=existing?existing.data:{};
      byNew[newId]={partnerId:w.partnerId,code:newCode,typeId:parsed.typeId,dbi:parsed.dbi,received:+base.received||0,returned:+base.returned||0,updated:new Date().toISOString()};
    }
    byNew[newId].received+=(+w.received||0);
    byNew[newId].returned+=(+w.returned||0);
    dels.push(doc.ref);
  }
  Object.entries(byNew).forEach(([id,rec])=>{
    batch.set(F.doc(db,'welding',id),rec,{merge:true});
    notes.push((rec.partnerId||'')+': '+rec.code+' → получено '+rec.received+' / вернули '+rec.returned+' (на сварке '+Math.max(0,rec.received-rec.returned)+')');
  });
  dels.forEach(ref=>batch.delete(ref));
  if(dels.length)notes.push('Старые записи сварки (код с разъёмами) объединены по ГГц+дБи: '+dels.length+' шт.');
  else notes.push('Записи сварки уже в формате ГГц+дБи (идемпотентно).');
  return notes;
}
W.FB={err,email,authError(){return AUTH_ERROR},
 async savePrices(changes){
  if(!ME||!me().admin)throw Error('Только администратор');
  const ref=F.doc(db,'config','prices');
  return withTimeout(F.runTransaction(db,async tx=>{
   const us=await tx.get(F.doc(db,'users',auth.currentUser.uid));
   const u=us.data();if(!u||!u.admin||u.active!==true)throw Error('Только администратор');
   const snap=await tx.get(ref);
   const prices=snap.exists()?pricesWithV37(snap.data().prices||{},!!snap.data().priceV37):priceSeed();
   Object.entries(changes).forEach(([k,c])=>{
    const cur=priceKnown(prices[k])?prices[k]:null;
    if(cur!==c.before)throw Error('Цена «'+priceLabel(k)+'» уже изменена другим администратором. Откройте прайс заново.');
    prices[k]=parsePrice(c.value);
   });
   tx.set(ref,{...(snap.exists()?snap.data():{currency:'UAH',source:PRICE_SOURCE}),prices,priceV37:true,currency:'UAH',updated:new Date().toISOString(),updatedBy:U||''});
   return prices;
  }));
 },
 async saveOrderPrices(oid,payload,base){
  if(!ME||!auth.currentUser)throw Error('Требуется вход');
  return withTimeout(F.runTransaction(db,async tx=>{
   const ref=F.doc(db,'orders',oid),snap=await tx.get(ref);
   if(!snap.exists())throw Error('Заказ не найден');
   const o=snap.data();
   if(orderPriceSignature(o)!==base)throw Error('Заказ или его цены изменились. Отмените редактирование и откройте его снова.');
   let patch;
   if((o.lines||[]).length){
    if(!Array.isArray(payload.values)||payload.values.length!==o.lines.length)throw Error('Укажите цены для позиций заказа');
    const pr=pricingFromValues(o.lines,payload.values);
    patch={lines:pr.lines,total:pr.total,currency:'UAH'};
   }else patch={total:parsePrice(payload.direct),currency:'UAH'};
   patch.pricesUpdatedAt=new Date().toISOString();patch.pricesUpdatedBy=U||'';
   tx.update(ref,patch);return patch;
  }));
 },
 async getIdToken(){if(!auth.currentUser||!ME)throw Error('Требуется вход');return withTimeout(auth.currentUser.getIdToken(),20000)},
 async saveInvoiceIssuers(list,base){
  if(!ME||!me().admin)throw Error('Только администратор');
  return withTimeout(F.runTransaction(db,async tx=>{
   const ref=F.doc(db,'config','invoiceIssuers'),s=await tx.get(ref);
   const cur=s.exists()&&Array.isArray(s.data().issuers)?s.data().issuers:INVOICE_DEFAULT_ISSUERS;
   const normalized=a=>JSON.stringify(a.map(x=>[x.full,x.short]));
   if(normalized(cur)!==normalized(base))throw Error('Список отправителей уже изменён другим администратором. Отмените изменения и откройте его снова.');
   tx.set(ref,{issuers:list,updated:new Date().toISOString(),updatedBy:U||''});
  }));
 },
 async beginInvoiceRequest(id,issuer,confirmation,token){
  if(!ME||!auth.currentUser)throw Error('Требуется вход');
  return withTimeout(F.runTransaction(db,async tx=>{
   const ref=F.doc(db,'orders',id),s=await tx.get(ref);
   if(!s.exists())throw Error('Заказ не найден');
   const o={...s.data(),_id:id},lock=o.invoiceSending;
   if(!priceKnown(o.total))throw Error('У заказа не указана общая сумма. Укажите цены в карточке заказа.');
   if(lock&&Date.now()-Date.parse(lock.at)<60000)throw Error('Запрос на счёт по этому заказу уже отправляется. Подождите.');
   if((lock&&!confirmation.unresolved)||invoicePrevious(o,issuer).length!==confirmation.previous||o.total!==confirmation.total||orderPriceSignature(o)!==confirmation.signature)
     return{reconfirm:true,unresolved:!!lock,order:o};
   tx.update(ref,{invoiceSending:{token,at:new Date().toISOString(),uid:ME.uid}});
   return{order:o};
  }));
 },
 async finishInvoiceRequest(id,token,record){
  return withTimeout(F.runTransaction(db,async tx=>{
   const ref=F.doc(db,'orders',id),s=await tx.get(ref);
   if(!s.exists())throw Error('Заказ не найден');
   const o=s.data(),patch={};
   if(record)patch.invoiceRequests=[...(Array.isArray(o.invoiceRequests)?o.invoiceRequests:[]).filter(r=>r.requestId!==record.requestId),record];
   if(o.invoiceSending&&o.invoiceSending.token===token)patch.invoiceSending=F.deleteField();
   if(Object.keys(patch).length)tx.update(ref,patch);
  }));
 },
 async reconcile0101(changes){
  if(!ME||!me().admin)throw Error('Только администратор');
  if(!auth.currentUser)throw Error('Требуется вход');
  const uid=auth.currentUser.uid,ts=new Date().toISOString();
  if(!Array.isArray(changes)||!changes.length)return 0;
  return withTimeout(F.runTransaction(db,async tx=>{
   const us=await tx.get(F.doc(db,'users',uid)),cs=await tx.get(R.cfg),ss=await tx.get(R.stock);
   const user=us.data();
   if(!user||!user.admin||user.active===false)throw Error('Только администратор');
   if(!cs.exists()||!ss.exists())throw Error('Нет данных склада');
   const cfg=cs.data(),s=ss.data(),stock={...(s.stock||{})};
   const d={...cfg,types:cfg.types||[],shared:cfg.shared||[],stock};
   if((+cfg.schema||0)<12||needsMig(d))throw Error('Сначала обновите схему склада');
   const all=[...RECON_20270101.items,...RECON_20270101.optional,...rjAbsentItems(d)],seen=new Set(),logs=[];
   changes.forEach(c=>{
    const x=all.find(x=>x.key===c.key);
    if(!x||seen.has(c.key))throw Error('Неизвестная или повторяющаяся позиция сверки');
    seen.add(c.key);
    const problem=rjProblem(d,x);if(problem)throw Error(partName(d,x.key)+': '+problem);
    const old=+(stock[x.key]||0);
    if(old===x.value)return;
    if(old!==+c.before)throw Error('Остаток «'+partName(d,x.key)+'» изменился после предпросмотра (сейчас '+old+'). Ничего не записано; проверьте новый предпросмотр.');
    stock[x.key]=x.value;
    logs.push({ts,user:user.login||user.name||U,uid,key:x.key,name:rjDisplayName(d,x),delta:r3(x.value-old),before:old,after:x.value,kind:x.absent?RJ_LABEL+' — нет в таблице, обнулено':RJ_LABEL,...(x.absent?{absent:true}:{})});
   });
   if(logs.length){tx.update(R.stock,{stock});logs.forEach(l=>tx.set(F.doc(F.collection(db,'log')),l))}
   return logs.length;
  }));
 },

 async login(l,p){await signInWithEmailAndPassword(auth,email(l),p)},
 logout(){unsub();return signOut(auth)},
 async bootstrap(l,p){await checkBoot();if(BOOT)throw Error('Администратор уже создан — войдите');BOOTING=true;try{const c=await createUserWithEmailAndPassword(auth,email(l),p);
  const s=seed(),b=F.writeBatch(db);b.set(F.doc(db,'users',c.user.uid),{login:l.trim(),name:l.trim(),admin:true,active:true,created:new Date().toISOString()});
  b.set(R.pub,{bootstrapped:true});b.set(R.cfg,{types:s.types,shared:s.shared,thr:s.thr,schema:s.schema,vbom:s.vbom,weldingSeeded:true});b.set(R.stock,{stock:s.stock,expected:s.expected||{},next:1});
  WELD_SEED_PARTNERS.forEach(p=>b.set(F.doc(db,'partners',p.id),{name:p.name,active:true,created:new Date().toISOString(),seed:true}));
  WELD_SEED_ROWS.forEach(row=>{const parsed=parseWeldCode(row.code);b.set(F.doc(db,'welding',weldDocId(row.partnerId,row.code)),{partnerId:row.partnerId,code:row.code,typeId:parsed.typeId,dbi:parsed.dbi,conn:parsed.conn,received:row.received,returned:row.returned,seed:true,updated:new Date().toISOString()})});
  await b.commit();
  ME={login:l.trim(),name:l.trim(),admin:true,active:true,uid:c.user.uid};U=ME.login;STATUS='ready';unsub();startSync()}finally{BOOTING=false}},
 order(lines,meta){return withTimeout(txStock((d,s)=>{d.orders=[{id:(s.next||1)-1}];const r=placeOrder(d,lines,U,meta);d.orders=d.orders.filter(o=>o.lines);d._next=(r.id||r)+1;return r},true))},
 adjust(k,v,m,note){return withTimeout(txStock(d=>adjust(d,k,v,m,U,note)))},
 manualMove(k,q,dir){return withTimeout(txStock(d=>manualMove(d,k,q,dir,U)))},
 antennaWriteOff(typeId,dbi,conn,n){return withTimeout(txStock(d=>antennaWriteOff(d,typeId,dbi,conn,n,U)))},
 async applyInventory(map){if(!me().admin)throw Error('Только администратор');
  return withTimeout(F.runTransaction(db,async tx=>{const s=(await tx.get(R.stock)).data()||{stock:{},next:1};
   const stock={...s.stock};const ts=new Date().toISOString();const logs=[];let changed=0;
   Object.entries(map).forEach(([k,v])=>{const nv=+v;if(isNaN(nv)||nv<0)return;const old=stock[k]||0;if(old===nv)return;
    stock[k]=nv;changed++;logs.push({ts,user:U,uid:ME.uid,key:k,name:partName(D,k),delta:nv-old,kind:'Корректировка: Инвентарь 09.11.2026'})});
   tx.update(R.stock,{stock,next:s.next||1});
   logs.forEach(l=>tx.set(F.doc(F.collection(db,'log')),l));
   tx.update(R.cfg,{inventoryApplied:'2026-11-09'});
   return{changed,total:Object.keys(map).length}}))},

 async applyXlsxImport(force){if(!me().admin)throw Error('Только администратор');
  const pack=typeof XLSX_IMPORT_20261129!=='undefined'?XLSX_IMPORT_20261129:null;
  if(!pack||!pack.stock)throw Error('Нет данных импорта');
  if(D.xlsxImportApplied==='2026-11-30'||D.xlsxImportApplied==='2026-12-08')throw Error('Импорт 29.11 нельзя повторить: уже применены более новые обновления таблиц');
  if(!force&&D.xlsxImportApplied===pack.id)return{already:true};
  const ts=new Date().toISOString();
  const norm=s=>String(s||'').replace(/\s+/g,' ').trim().toLowerCase();
  const stSnap=await F.getDoc(R.stock);const st=stSnap.data()||{stock:{},next:1,expected:{}};
  const stock={...st.stock};const logs=[];let stockChanged=0;
  Object.entries(pack.stock).forEach(([k,v])=>{const nv=+v;if(isNaN(nv)||nv<0)return;const old=stock[k]||0;if(old===nv)return;
   stock[k]=nv;stockChanged++;logs.push({ts,user:U,uid:ME.uid,key:k,name:partName(D,k),delta:nv-old,kind:'Импорт таблиц 29.11.2026'})});
  const cliSnap=await F.getDocs(F.collection(db,'clients'));
  const byName={};const byKey={};
  cliSnap.docs.forEach(d=>{const x=d.data()||{};byName[norm(x.name)]=d;if(x.importFull)byName[norm(x.importFull)]=d;if(x.importKey)byKey[x.importKey]=d});
  const clientIds={};const cliWrites=[];
  (pack.clients||[]).forEach(c=>{
    const existing=byKey[c.importKey]||byName[norm(c.name)]||byName[norm(c.full)];
    const id=existing?existing.id:c.docHint;
    const prev=existing?existing.data():{};
    const data={name:c.name,phone:c.phone||prev.phone||'',notes:c.notes||prev.notes||'',contact:prev.contact||'',importKey:c.importKey,importFull:c.full,importId:pack.id,updated:ts};
    if(!existing)data.created=ts;
    cliWrites.push({id,data});clientIds[c.full]=id;clientIds[c.name]=id});
  const partWrites=[];
  [{'id':'roman','name':'Сварщик 1'},{'id':'dmytro','name':'Сварщик 2'}].forEach(p=>{partWrites.push({id:p.id,data:{name:p.name,active:true,updated:ts},merge:true})});
  const weldWrites=(pack.welding||[]).map(w=>{
    const code=w.code||(w.typeId+'-'+w.dbi);
    return{id:weldDocId(w.partnerId,code),data:{partnerId:w.partnerId,code,typeId:w.typeId,dbi:w.dbi,received:+w.received||0,returned:+w.returned||0,updated:ts,importId:pack.id},merge:true}});
  const orderWrites=(pack.orders||[]).map(o=>{
    const clientId=clientIds[o.clientFull]||clientIds[o.clientName]||'';
    const body={id:o.id,ts:o.ts,user:o.user||'импорт',status:o.status,stockMode:o.stockMode,clientId,clientName:o.clientName,deadline:o.deadline||'',note:o.note||'',lines:o.lines||[],shipments:o.shipments||[],parts:o.parts||[],shortfalls:o.shortfalls||[],hasShortfall:!!o.hasShortfall,importId:pack.id,importKey:o.importKey,uid:ME.uid};
    if(o.doneAt){body.doneAt=o.doneAt;body.doneDate=o.doneDate||'';body.doneBy=o.doneBy||'импорт';body.doneHow=o.doneHow||'shipped'}
    return{id:o.docId,data:body}});
  const next=Math.max(+st.next||1, 9020);
  const ops=[];
  ops.push(()=>{const b=F.writeBatch(db);
    b.set(R.stock,{stock,expected:st.expected||{},next,buyDismissedThrough:st.buyDismissedThrough||0,buyDismissedSig:st.buyDismissedSig||'',buyDismissedAt:st.buyDismissedAt||null,buyDismissedBy:st.buyDismissedBy||null},{merge:true});
    b.set(R.cfg,{xlsxImportApplied:pack.id,xlsxImportAppliedAt:ts},{merge:true});
    cliWrites.forEach(x=>b.set(F.doc(db,'clients',x.id),x.data,{merge:true}));
    partWrites.forEach(x=>b.set(F.doc(db,'partners',x.id),x.data,{merge:true}));
    weldWrites.forEach(x=>b.set(F.doc(db,'welding',x.id),x.data,{merge:true}));
    orderWrites.forEach(x=>b.set(F.doc(db,'orders',x.id),x.data));
    return b.commit()});
  // logs in a second batch if many
  for(let i=0;i<logs.length;i+=400){
    const chunk=logs.slice(i,i+400);
    ops.push(()=>{const b=F.writeBatch(db);chunk.forEach(l=>b.set(F.doc(F.collection(db,'log')),l));return b.commit()});
  }
  for(const op of ops)await op();
  D.xlsxImportApplied=pack.id;D.xlsxImportAppliedAt=ts;D.stock=stock;
  const notes=Object.values((pack.skipped||{}));
  notes.unshift('Импорт таблиц 29.11.2026: остатков изменено '+stockChanged+' из '+Object.keys(pack.stock).length+'; клиентов '+cliWrites.length+'; заказов '+orderWrites.length+' (выполненных '+(pack.orders.filter(o=>o.status==='done').length)+', частично '+(pack.orders.filter(o=>o.status==='partial').length)+', в работе '+(pack.orders.filter(o=>o.status==='active').length)+'); записей сварки '+weldWrites.length+'. Повтор не дублирует заказы (те же id).');
  return{stockChanged,stockTotal:Object.keys(pack.stock).length,clients:cliWrites.length,orders:orderWrites.length,welding:weldWrites.length,notes}},

 async applyXlsxImport30(force){if(!me().admin)throw Error('Только администратор');
  const pack=typeof XLSX_IMPORT_20261130!=='undefined'?XLSX_IMPORT_20261130:null;
  if(!pack||!pack.id)throw Error('Нет данных обновления 30.11');
  const rank=(D.xlsxImportApplied==='2026-11-30'||D.xlsxImportApplied==='2026-12-08')?2:D.xlsxImportApplied==='2026-11-29'?1:0;
  if(rank<1)throw Error('Сначала выполните импорт таблиц 29.11.2026');
  if(!force&&rank>=2)return{already:true};
  const keepId=D.xlsxImportApplied==='2026-12-08'?'2026-12-08':pack.id;
  const ts=new Date().toISOString();
  const norm=s=>String(s||'').replace(/\s+/g,' ').trim().toLowerCase();
  const stSnap=await F.getDoc(R.stock);const st=stSnap.data()||{stock:{},next:1,expected:{}};
  const d={types:D.types,shared:D.shared,thr:D.thr,vbom:D.vbom,stock:{...st.stock},log:[]};
  const notes=[];
  const cliSnap=await F.getDocs(F.collection(db,'clients'));
  const cliByKey={};const cliByName={};
  cliSnap.docs.forEach(doc=>{const x=doc.data()||{};if(x.importKey)cliByKey[x.importKey]=doc;cliByName[norm(x.name)]=doc;if(x.importFull)cliByName[norm(x.importFull)]=doc});
  const cliWrites=[];
  (pack.clients||[]).forEach(c=>{
    const existing=cliByKey[c.importKey]||cliByName[norm(c.name)]||cliByName[norm(c.full)];
    if(!existing){notes.push('Клиент '+(c.name||c.importKey)+' не найден — пропущен');return}
    const prev=existing.data()||{};
    const add=c.notesAdd||c.notes||'';
    let notes0=prev.notes||'';
    if(add&&notes0.indexOf(add)<0)notes0=(notes0?String(notes0).replace(/\s+$/,'')+'. ':'')+add;
    const data={notes:notes0,updated:ts};
    if(c.importFull)data.importFull=c.importFull;
    cliWrites.push({id:existing.id,data})});
  const ordSnap=await F.getDocs(F.collection(db,'orders'));
  const byKey={};const usedIds=new Set();
  ordSnap.docs.forEach(doc=>{const x=doc.data()||{};if(x.importKey)byKey[x.importKey]={ref:doc.ref,id:doc.id,data:x};if(x.id)usedIds.add(+x.id)});
  const orderWrites=[];
  let shipmentsAdded=0,ordersCreated=0,ordersUpdated=0,skippedShips=0;
  const applyShips=(o,spec)=>{
    if(o.status==='cancelled'){notes.push('Заказ #'+o.id+' отменён в приложении — отгрузки 30.11 не записывались');return o}
    o.shipments=o.shipments||[];
    const have=new Set(o.shipments.map(s=>s.id));
    (spec.shipments||[]).forEach(sh=>{
      if(have.has(sh.id))return;
      const overflow=(sh.lines||[]).some(l=>{
        const i=l.i!=null?+l.i:(o.lines||[]).findIndex(x=>lineKey(x)===lineKey(l));
        if(i<0||!(o.lines||[])[i])return true;
        return(+l.qty||0)>lineRemaining(o,i)});
      if(overflow){skippedShips++;notes.push('Отгрузка '+sh.date+' по заказу #'+o.id+' не записана: в заказе уже есть отгрузки, остатка не хватает');return}
      const lines=(sh.lines||[]).map(l=>{
        const i=l.i!=null?+l.i:(o.lines||[]).findIndex(x=>lineKey(x)===lineKey(l));
        const line=(o.lines||[])[i];
        return{i,variant:line?lineKey(line):l.variant,label:(line&&line.label)||l.label||l.variant,qty:+l.qty}});
      const rec={id:sh.id,date:sh.date,ts:sh.ts||(sh.date+'T12:00:00.000Z'),user:sh.user||'импорт',note:sh.note||'',lines,importId:pack.id};
      if(isReserveOrder(o)){deductShip(d,o,lines.map(l=>({i:l.i,qty:l.qty})),rec.ts,rec.user);rec.stockDeducted=true}
      o.shipments.push(rec);have.add(rec.id);shipmentsAdded++});
    const tot=orderTotals(o);
    if(tot.remaining<=0){o.status='done';o.doneAt=o.doneAt||ts;o.doneDate=o.doneDate||((o.shipments.slice(-1)[0]||{}).date||'');o.doneBy=o.doneBy||'импорт';o.doneHow=o.doneHow||'shipped'}
    else if(tot.shipped>0)o.status='partial';
    if(spec.noteAdd&&String(o.note||'').indexOf(spec.noteAdd)<0)o.note=(o.note?String(o.note).replace(/\s+$/,'')+'. ':'')+spec.noteAdd;
    o.updated=ts;o.importUpdate=pack.id;return o};
  (pack.orders||[]).forEach(spec=>{
    const existing=byKey[spec.importKey];
    if(existing){const o=JSON.parse(JSON.stringify(existing.data));applyShips(o,spec);orderWrites.push({ref:existing.ref,data:o});ordersUpdated++;return}
    if(!spec.create){notes.push('Заказ '+spec.importKey+' не найден — пропущен');return}
    let id=+spec.id||0;if(!id||usedIds.has(id)){id=Math.max(+st.next||1,9020,...usedIds);while(usedIds.has(id))id++}
    usedIds.add(id);
    const o={id,ts:spec.ts,user:spec.user||'импорт',status:spec.status||'active',stockMode:'reserve',clientId:'',clientName:spec.clientName,deadline:spec.deadline||'',note:spec.note||'',lines:spec.lines||[],shipments:[],parts:[],shortfalls:[],hasShortfall:false,importId:pack.id,importKey:spec.importKey,uid:ME.uid,created:ts};
    const cli=cliByName[norm(spec.clientName)]||cliByName[norm(spec.clientFull)]||cliByKey['xlsx-2026-11-29|client|'+(spec.clientFull||spec.clientName)];
    if(cli)o.clientId=cli.id;
    applyShips(o,spec);
    const ref=F.doc(db,'orders',spec.docId||('imp-20261130-'+id));
    orderWrites.push({ref,data:o});ordersCreated++;byKey[spec.importKey]={ref,id:spec.docId,data:o}});
  const next=Math.max(+st.next||1,9021,...[...usedIds].map(n=>n+1));
  const logs=d.log.map(l=>({...l,uid:ME.uid}));
  const ops=[];
  ops.push(()=>{const b=F.writeBatch(db);
    b.set(R.stock,{stock:d.stock,expected:st.expected||{},next,buyDismissedThrough:st.buyDismissedThrough||0,buyDismissedSig:st.buyDismissedSig||'',buyDismissedAt:st.buyDismissedAt||null,buyDismissedBy:st.buyDismissedBy||null},{merge:true});
    b.set(R.cfg,{xlsxImportApplied:keepId,xlsxImportAppliedAt:ts},{merge:true});
    cliWrites.forEach(x=>b.set(F.doc(db,'clients',x.id),x.data,{merge:true}));
    orderWrites.forEach(x=>b.set(x.ref,x.data));
    return b.commit()});
  for(let i=0;i<logs.length;i+=400){const chunk=logs.slice(i,i+400);
    ops.push(()=>{const b=F.writeBatch(db);chunk.forEach(l=>b.set(F.doc(F.collection(db,'log')),l));return b.commit()})}
  for(const op of ops)await op();
  D.xlsxImportApplied=keepId;D.xlsxImportAppliedAt=ts;D.stock=d.stock;
  notes.unshift('Обновление 30.11.2026: новых заказов '+ordersCreated+', обновлено заказов '+ordersUpdated+', новых отгрузок '+shipmentsAdded+(skippedShips?', пропущено отгрузок '+skippedShips:'')+', записей списания '+logs.length+'. Повтор не дублирует отгрузки и не списывает склад дважды. Ноябрьская история и заказы из приложения не удалялись.');
  return{ordersCreated,ordersUpdated,shipmentsAdded,skippedShips,stockLogs:logs.length,notes:notes.concat(Object.values(pack.skipped||{}))}},

 async applyXlsxImport1208(force,dry){if(!me().admin)throw Error('Только администратор');
  const pack=typeof XLSX_IMPORT_20261208!=='undefined'?XLSX_IMPORT_20261208:null;
  if(!pack||!pack.id)throw Error('Нет данных обновления 08.12');
  const rank=D.xlsxImportApplied==='2026-12-08'?3:D.xlsxImportApplied==='2026-11-30'?2:D.xlsxImportApplied==='2026-11-29'?1:0;
  if(rank<2)throw Error('Сначала выполните обновление 30.11.2026');
  if(!dry&&!force&&rank>=3)return{already:true};
  const ts=new Date().toISOString();
  const norm=s=>String(s||'').replace(/\s+/g,' ').trim().toLowerCase();
  const stSnap=await F.getDoc(R.stock);const st=stSnap.data()||{stock:{},next:1,expected:{}};
  const d={types:D.types,shared:D.shared,thr:D.thr,vbom:D.vbom,stock:{...st.stock},log:[]};
  const notes=[];
  const cliSnap=await F.getDocs(F.collection(db,'clients'));
  const cliByKey={},cliByName={};
  cliSnap.docs.forEach(doc=>{const x=doc.data()||{};if(x.importKey)cliByKey[x.importKey]=doc;cliByName[norm(x.name)]=doc;if(x.importFull)cliByName[norm(x.importFull)]=doc});
  const cliWrites=[];const newCli={};
  (pack.clients||[]).forEach(c=>{
    const ex=cliByKey[c.importKey]||cliByName[norm(c.name)]||cliByName[norm(c.full)];
    if(ex){newCli[c.full]=ex.id;newCli[c.name]=ex.id;return}
    const id='imp-cli-20261208-'+(cliWrites.length+1);
    cliWrites.push({id,data:{name:c.name,phone:c.phone||'',notes:'',contact:'',importKey:c.importKey,importFull:c.full,importId:pack.id,created:ts,updated:ts}});
    newCli[c.full]=id;newCli[c.name]=id});
  const ordSnap=await F.getDocs(F.collection(db,'orders'));
  const byKey={};const usedIds=new Set();const appOrders=[];
  ordSnap.docs.forEach(doc=>{const x=doc.data()||{};if(x.importKey)byKey[x.importKey]={ref:doc.ref,id:doc.id,data:x};else appOrders.push(x);if(x.id)usedIds.add(+x.id)});
  const orderWrites=[];
  let shipmentsAdded=0,shipUnits=0,ordersCreated=0,ordersUpdated=0,skippedOrders=0,skippedShips=0;
  const isAppShip=s=>s.user!=='импорт'&&!s.importId;
  const applyShips=(o,spec)=>{
    if(o.status==='cancelled'){notes.push('Заказ #'+o.id+' отменён в приложении — отгрузки 08.12 не записывались');skippedShips+=(spec.shipments||[]).length;return null}
    o.shipments=o.shipments||[];
    const have=new Set(o.shipments.map(s=>s.id));
    const pending=(spec.shipments||[]).filter(sh=>!have.has(sh.id));
    if(!pending.length)return null;
    if(o.shipments.some(isAppShip)){skippedShips+=pending.length;notes.push('Заказ #'+o.id+' ('+(o.clientName||'')+'): в приложении уже есть отгрузки, введённые вручную — отгрузки из таблицы 08.12 ('+pending.length+') не записывались. Проверьте вручную.');return null}
    let added=0;
    pending.forEach(sh=>{
      const overflow=(sh.lines||[]).some(l=>{
        const i=l.i!=null?+l.i:(o.lines||[]).findIndex(x=>lineKey(x)===lineKey(l));
        if(i<0||!(o.lines||[])[i])return true;
        return(+l.qty||0)>lineRemaining(o,i)});
      if(overflow){skippedShips++;notes.push('Отгрузка '+sh.date+' по заказу #'+o.id+' не записана: остатка в заказе не хватает');return}
      const lines=(sh.lines||[]).map(l=>{
        const i=l.i!=null?+l.i:(o.lines||[]).findIndex(x=>lineKey(x)===lineKey(l));
        const line=(o.lines||[])[i];
        return{i,variant:line?lineKey(line):l.variant,label:(line&&line.label)||l.label||l.variant,qty:+l.qty}});
      const rec={id:sh.id,date:sh.date,ts:sh.ts||(sh.date+'T12:00:00.000Z'),user:sh.user||'импорт',note:sh.note||'',lines,importId:pack.id};
      if(isReserveOrder(o)){deductShip(d,o,lines.map(l=>({i:l.i,qty:l.qty})),rec.ts,rec.user);rec.stockDeducted=true}
      o.shipments.push(rec);have.add(rec.id);added++;shipmentsAdded++;shipUnits+=lines.reduce((s,l)=>s+l.qty,0)});
    if(!added)return null;
    const tot=orderTotals(o);
    if(tot.remaining<=0){o.status='done';o.doneAt=o.doneAt||ts;o.doneDate=o.doneDate||((o.shipments.slice(-1)[0]||{}).date||'');o.doneBy=o.doneBy||'импорт';o.doneHow=o.doneHow||'shipped'}
    else if(tot.shipped>0)o.status='partial';
    o.updated=ts;o.importUpdate=pack.id;return o};
  const created=[];
  let nextId=Math.max(+st.next||1,9022,...[...usedIds].map(n=>n+1));
  (pack.orders||[]).forEach(spec=>{
    const existing=byKey[spec.importKey];
    if(existing){const o=JSON.parse(JSON.stringify(existing.data));const r=applyShips(o,spec);if(r){orderWrites.push({ref:existing.ref,data:o});ordersUpdated++}return}
    if(!spec.create){notes.push('Заказ '+spec.importKey+' не найден — пропущен');return}
    const vs=new Set((spec.lines||[]).map(l=>l.variant));
    const dup=appOrders.find(a=>a.status!=='cancelled'&&norm(a.clientName)===norm(spec.clientName)&&String(a.ts||a.created||'')>='2026-11-30'&&(a.lines||[]).some(l=>vs.has(lineKey(l))));
    if(dup){skippedOrders++;notes.push('Заказ '+spec.clientName+' (таблица '+spec.ts.slice(0,10)+', '+spec.lines.map(l=>l.qty+'×'+l.variant).join(', ')+') похож на заказ #'+dup.id+' из приложения — не создавался (проверьте вручную)');return}
    while(usedIds.has(nextId))nextId++;
    const id=nextId;usedIds.add(id);nextId++;
    const o={id,ts:spec.ts,user:spec.user||'импорт',status:spec.status||'active',stockMode:'reserve',clientId:newCli[spec.clientFull]||newCli[spec.clientName]||(cliByName[norm(spec.clientFull)]||cliByName[norm(spec.clientName)]||{}).id||'',clientName:spec.clientName,deadline:spec.deadline||'',note:spec.note||'',lines:spec.lines||[],shipments:[],parts:[],shortfalls:[],hasShortfall:false,importId:pack.id,importKey:spec.importKey,uid:ME.uid,created:ts};
    applyShips(o,spec);
    created.push(o);
    orderWrites.push({ref:F.doc(db,'orders',spec.docId||('imp-20261208-'+id)),data:o});ordersCreated++});
  const next=Math.max(+st.next||1,nextId);
  const logs=d.log.map(l=>({...l,uid:ME.uid}));
  const stockDelta={};Object.keys(d.stock).forEach(k=>{const dv=(d.stock[k]||0)-((st.stock||{})[k]||0);if(dv)stockDelta[k]=dv});
  notes.unshift('Обновление 08.12.2026: новых заказов '+ordersCreated+', обновлено заказов '+ordersUpdated+', новых отгрузок '+shipmentsAdded+' ('+shipUnits+' шт.)'+(skippedOrders?', пропущено заказов '+skippedOrders:'')+(skippedShips?', пропущено отгрузок '+skippedShips:'')+', записей списания '+logs.length+', новых клиентов '+cliWrites.length+'. Остатки склада из таблицы не записывались. Повтор не дублирует и не списывает склад дважды.');
  const result={ordersCreated,ordersUpdated,shipmentsAdded,shipUnits,skippedOrders,skippedShips,clientsCreated:cliWrites.length,stockLogs:logs.length,stockDelta,notes:notes.concat(Object.values(pack.skipped||{}))};
  if(dry)return{dry:true,...result};
  const ops=[];
  ops.push(()=>{const b=F.writeBatch(db);
    b.set(R.stock,{stock:d.stock,expected:st.expected||{},next,buyDismissedThrough:st.buyDismissedThrough||0,buyDismissedSig:st.buyDismissedSig||'',buyDismissedAt:st.buyDismissedAt||null,buyDismissedBy:st.buyDismissedBy||null},{merge:true});
    b.set(R.cfg,{xlsxImportApplied:pack.id,xlsxImportAppliedAt:ts},{merge:true});
    cliWrites.forEach(x=>b.set(F.doc(db,'clients',x.id),x.data,{merge:true}));
    orderWrites.forEach(x=>b.set(x.ref,x.data));
    return b.commit()});
  for(let i=0;i<logs.length;i+=400){const chunk=logs.slice(i,i+400);
    ops.push(()=>{const b=F.writeBatch(db);chunk.forEach(l=>b.set(F.doc(F.collection(db,'log')),l));return b.commit()})}
  for(const op of ops)await op();
  D.xlsxImportApplied=pack.id;D.xlsxImportAppliedAt=ts;D.stock=d.stock;
  return result},

 saveConfig(){return F.setDoc(R.cfg,cfgData())},
 async createUser(l,p,admin){const a2=initializeApp(firebaseConfig,'sec'+Date.now()),au2=getAuth(a2);
  if(EMU)connectAuthEmulator(au2,'http://127.0.0.1:9099',{disableWarnings:true});
  try{const c=await createUserWithEmailAndPassword(au2,email(l),p);await F.setDoc(F.doc(db,'users',c.user.uid),{login:l.trim(),name:l.trim(),admin:!!admin,active:true,created:new Date().toISOString()});await signOut(au2)}
  finally{const {deleteApp}=await import(G+'firebase-app.js');deleteApp(a2)}},
 setUser(uid,patch){return F.updateDoc(F.doc(db,'users',uid),patch)},
 delUser(uid){return F.deleteDoc(F.doc(db,'users',uid))},
 changeMyPassword(p){return updatePassword(auth.currentUser,p)},
 async saveClient(c){const data={name:(c.name||'').trim(),contact:(c.contact||'').trim(),phone:(c.phone||'').trim(),notes:(c.notes||'').trim(),updated:new Date().toISOString()};
  if(!data.name)throw Error('Укажите имя клиента');
  if(c._id){await F.updateDoc(F.doc(db,'clients',c._id),data);return c._id}
  data.created=data.updated;data.uid=ME.uid;const ref=await F.addDoc(F.collection(db,'clients'),data);return ref.id},
 delClient(id){return F.deleteDoc(F.doc(db,'clients',id))},
 async savePartner(c){const name=(c.name||'').trim();const data={updated:new Date().toISOString()};
  if(c.name!=null){if(!name)throw Error('Укажите имя партнёра');data.name=name}
  if(c.active!=null)data.active=!!c.active;
  if(c._id){await F.setDoc(F.doc(db,'partners',c._id),data,{merge:true});return c._id}
  data.name=name;data.active=true;data.created=data.updated;data.uid=ME.uid;
  const ref=await F.addDoc(F.collection(db,'partners'),data);return ref.id},
 delPartner(id){return F.deleteDoc(F.doc(db,'partners',id))},
 async weldSend(partnerId,code,qty){const n=+qty;if(!(n>0))throw Error('Укажите количество');
  const parsed=parseWeldCode(code);if(!parsed)throw Error('Неверный тип рупора');
  const codeN=parsed.code;
  const partner=(D.partners||[]).find(p=>p._id===partnerId);if(!partner||partner.active===false)throw Error('Выберите партнёра');
  return withTimeout(F.runTransaction(db,async tx=>{
   const s=(await tx.get(R.stock)).data()||{stock:{},expected:{},next:1};
   const wref=F.doc(db,'welding',weldDocId(partnerId,codeN));
   const wsnap=await tx.get(wref);
   const rec=wsnap.exists()?{...wsnap.data()}:{partnerId,code:codeN,typeId:parsed.typeId,dbi:parsed.dbi,received:0,returned:0};
   rec.partnerId=partnerId;rec.code=codeN;rec.typeId=parsed.typeId;rec.dbi=parsed.dbi;if('conn' in rec)delete rec.conn;
   const d={types:D.types,shared:D.shared,thr:D.thr,vbom:D.vbom,schema:D.schema,stock:{...s.stock},expected:{...(s.expected||{})},orders:[],log:[]};
   const r=weldSendCore(d,rec,n,U,partner.name);
   tx.update(R.stock,{stock:d.stock,expected:d.expected,next:s.next||1});
   tx.set(wref,{...rec,updated:new Date().toISOString()},{merge:true});
   d.log.forEach(l=>tx.set(F.doc(F.collection(db,'log')),{...l,uid:ME.uid}));
   tx.set(F.doc(F.collection(db,'weldingLog')),{ts:new Date().toISOString(),user:U,uid:ME.uid,kind:'Отправить',partnerId,partnerName:partner.name,code:codeN,qty:n,deducted:r.deducted,short:r.short});
   return{n,deducted:r.deducted,short:r.short,received:r.received}}))},
 async weldRecv(partnerId,code,qty){const m=+qty;if(!(m>0))throw Error('Укажите количество');
  const parsed=parseWeldCode(code);if(!parsed)throw Error('Неверный тип рупора');
  const codeN=parsed.code;
  const partner=(D.partners||[]).find(p=>p._id===partnerId);if(!partner||partner.active===false)throw Error('Выберите партнёра');
  return withTimeout(F.runTransaction(db,async tx=>{
   const s=(await tx.get(R.stock)).data()||{stock:{},expected:{},next:1};
   const wref=F.doc(db,'welding',weldDocId(partnerId,codeN));
   const wsnap=await tx.get(wref);
   if(!wsnap.exists())throw Error('У партнёра нет остатка по этому типу');
   const rec={...wsnap.data()};
   rec.partnerId=partnerId;rec.code=codeN;rec.typeId=parsed.typeId;rec.dbi=parsed.dbi;if('conn' in rec)delete rec.conn;
   const d={types:D.types,shared:D.shared,thr:D.thr,vbom:D.vbom,schema:D.schema,stock:{...s.stock},expected:{...(s.expected||{})},orders:[],log:[]};
   const r=weldRecvCore(d,rec,m,U,partner.name);
   tx.update(R.stock,{stock:d.stock,expected:d.expected,next:s.next||1});
   tx.set(wref,{...rec,updated:new Date().toISOString()},{merge:true});
   d.log.forEach(l=>tx.set(F.doc(F.collection(db,'log')),{...l,uid:ME.uid}));
   tx.set(F.doc(F.collection(db,'weldingLog')),{ts:new Date().toISOString(),user:U,uid:ME.uid,kind:'Принять',partnerId,partnerName:partner.name,code:codeN,qty:m,remainder:r.remainder});
   return{m,remainder:r.remainder,returned:r.returned}}))},
 async expectAdd(typeId,dbi,qty){const n=+qty;if(!(n>0)||n!==Math.floor(n))throw Error('Укажите целое количество');
  const k=expectKey(typeId,dbi),bk=blankKey(typeId,dbi);
  return withTimeout(F.runTransaction(db,async tx=>{
   const s=(await tx.get(R.stock)).data()||{stock:{},expected:{},next:1};
   const expected={...(s.expected||{})};expected[k]=(+expected[k]||0)+n;
   tx.update(R.stock,{expected});
   tx.set(F.doc(F.collection(db,'log')),{ts:new Date().toISOString(),user:U,uid:ME.uid,key:bk,name:partName(D,bk),delta:0,kind:'Ожидается от поставщика +'+n});
   return{n,expected:expected[k]}}))},
 async expectRecv(typeId,dbi,qty){const n=+qty;if(!(n>0)||n!==Math.floor(n))throw Error('Укажите целое количество');
  const k=expectKey(typeId,dbi),bk=blankKey(typeId,dbi);
  return withTimeout(F.runTransaction(db,async tx=>{
   const s=(await tx.get(R.stock)).data()||{stock:{},expected:{},next:1};
   const expected={...(s.expected||{})},stock={...s.stock};const have=+expected[k]||0;
   if(n>have)throw Error('Нельзя принять больше ожидаемого ('+have+')');
   expected[k]=have-n;stock[bk]=(stock[bk]||0)+n;
   tx.update(R.stock,{stock,expected,next:s.next||1});
   tx.set(F.doc(F.collection(db,'log')),{ts:new Date().toISOString(),user:U,uid:ME.uid,key:bk,name:partName(D,bk),delta:n,kind:'Приход от поставщика (ожидалось)'});
   return{n,expected:expected[k],stock:stock[bk]}}))},
 async dismissBuyAlert(){const sig=shortageSig(liveShortfalls(D));
  return withTimeout(F.runTransaction(db,async tx=>{
   const s=await tx.get(R.stock);if(!s.exists)throw Error('Нет документа склада');
   tx.update(R.stock,{buyDismissedSig:sig,buyDismissedAt:new Date().toISOString(),buyDismissedBy:U});
   return{sig}}))},
 async shipOrder(oid,items,date,note){return withTimeout(F.runTransaction(db,async tx=>{
   const ref=F.doc(db,'orders',oid);const snap=await tx.get(ref);if(!snap.exists())throw Error('Заказ не найден');
   const o={...snap.data(),_id:snap.id,shipments:Array.isArray(snap.data().shipments)?snap.data().shipments.slice():[],parts:Array.isArray(snap.data().parts)?snap.data().parts.map(p=>({...p})):[]};
   if(!isOpenOrder(o))throw Error('Заказ уже не в работе');
   const st=(await tx.get(R.stock)).data()||{stock:{},next:1};
   const d={types:D.types,shared:D.shared,thr:D.thr,vbom:D.vbom,schema:D.schema,stock:{...st.stock},orders:[],log:[]};
   const r=shipCore(o,items,date,note,U);
   const ts=new Date().toISOString();
   deductShip(d,o,r.lines||items,ts,U);
   const patch={shipments:o.shipments,status:o.status,parts:o.parts};
   if(r.closed){patch.status='done';patch.doneAt=o.doneAt;patch.doneBy=o.doneBy;patch.doneDate=o.doneDate;patch.doneHow=o.doneHow||'shipped'}
   if(d.log.length){tx.update(R.stock,{stock:d.stock,next:st.next||1});d.log.forEach(l=>tx.set(F.doc(F.collection(db,'log')),{...l,uid:ME.uid}))}
   tx.update(ref,patch);return r}))},
 async completeOrder(oid){return withTimeout(F.runTransaction(db,async tx=>{const ref=F.doc(db,'orders',oid);const snap=await tx.get(ref);const o0=snap.data();
  if(!o0)throw Error('Заказ не найден');
  const o={...o0,_id:snap.id,shipments:Array.isArray(o0.shipments)?o0.shipments.slice():[],parts:Array.isArray(o0.parts)?o0.parts.map(p=>({...p})):[]};
  if(!isOpenOrder(o))throw Error('Заказ уже не в работе');
  const rem=orderTotals(o).remaining;const ts=new Date().toISOString();
  const st=(await tx.get(R.stock)).data()||{stock:{},next:1};
  const d={types:D.types,shared:D.shared,thr:D.thr,vbom:D.vbom,schema:D.schema,stock:{...st.stock},orders:[],log:[]};
  if(rem>0){const items=(o.lines||[]).map((l,i)=>({i,qty:lineRemaining(o,i)})).filter(x=>x.qty>0);
   const r=shipCore(o,items,todayISO(),'',U);o.doneHow='complete';
   deductShip(d,o,r.lines||items,ts,U);
   if(d.log.length){tx.update(R.stock,{stock:d.stock,next:st.next||1});d.log.forEach(l=>tx.set(F.doc(F.collection(db,'log')),{...l,uid:ME.uid}))}
   tx.update(ref,{shipments:o.shipments,status:'done',parts:o.parts,doneAt:o.doneAt||ts,doneBy:o.doneBy||U,doneDate:o.doneDate||todayISO(),doneHow:'complete'});
   return{...r,closed:true}}
  tx.update(ref,{status:'done',doneAt:ts,doneBy:U,doneHow:'complete'});return{closed:true,totals:orderTotals(o)}}))},
 async cancelOrder(oid){return withTimeout(F.runTransaction(db,async tx=>{const oref=F.doc(db,'orders',oid);const o0=(await tx.get(oref)).data();
  if(!o0)throw Error('Заказ не найден');
  const o={...o0,_id:oid,shipments:Array.isArray(o0.shipments)?o0.shipments.slice():[],parts:Array.isArray(o0.parts)?o0.parts.map(p=>({...p})):[]};
  if(!isOpenOrder(o))throw Error('Заказ уже не в работе');
  const s=(await tx.get(R.stock)).data()||{stock:{},next:1};
  const d={types:D.types,shared:D.shared,thr:D.thr,vbom:D.vbom,schema:D.schema,stock:{...s.stock},orders:[],log:[]};
  const ts=new Date().toISOString();
  cancelCore(d,o,ts,U);
  if(d.log.length){tx.update(R.stock,{stock:d.stock,next:s.next||1});d.log.forEach(l=>tx.set(F.doc(F.collection(db,'log')),{...l,uid:ME.uid}))}
  tx.update(oref,{status:'cancelled',cancelledAt:ts,cancelledBy:U})}))},
 async startWork(oid){return withTimeout(F.runTransaction(db,async tx=>{
  const ref=F.doc(db,'orders',oid);const snap=await tx.get(ref);const o=snap.data();
  if(!o)throw Error('Заказ не найден');if(!isOpenOrder({...o,_id:oid}))throw Error('Заказ уже не в работе');
  if(orderStage({...o,_id:oid})==='partial'){tx.update(ref,{status:'partial'});return{status:'partial'}}
  tx.update(ref,{status:'active'});return{status:'active'}}))},
 async migrateSchema(){if(!me().admin)throw Error('Только администратор');
  const cfgSnap=await F.getDoc(R.cfg);const stSnap=await F.getDoc(R.stock);
  const cfg=cfgSnap.data()||{};const st=stSnap.data()||{stock:{},next:1};
  const d={types:JSON.parse(JSON.stringify(cfg.types||[])),shared:JSON.parse(JSON.stringify(cfg.shared||[])),thr:JSON.parse(JSON.stringify(cfg.thr||{})),vbom:cfg.vbom?JSON.parse(JSON.stringify(cfg.vbom)):null,schema:cfg.schema||0,stock:JSON.parse(JSON.stringify(st.stock||{})),expected:JSON.parse(JSON.stringify(st.expected||{})),orders:[],log:[],users:[],weldingSeeded:!!cfg.weldingSeeded};
  migrate(d);
  try{const oq=await F.getDocs(F.collection(db,'orders'));d.orders=oq.docs.map(x=>({...x.data(),_id:x.id}))}catch(e){d.orders=null}
  try{const wq=await F.getDocs(F.collection(db,'welding'));d.welding=wq.docs.map(x=>({...x.data(),_id:x.id}))}catch(e){d.welding=null}
  const {notes}=runMigrations(d);
  const batch=F.writeBatch(db);
  const mergeNotes=await migrateWeldingDocs(batch);
  if(mergeNotes.length)notes.push(...mergeNotes);
  const partNotes=await migratePartners(batch);
  if(partNotes.length)notes.push(...partNotes);
  const weldNotes=await seedWelding(batch,false);
  if(weldNotes.length)notes.push('Сиды сварки: '+weldNotes.join('; '));
  else if(!cfg.weldingSeeded)notes.push('Партнёры и строки сварки уже на месте (идемпотентно).');
  notes.push('Исторические «вернули» не добавляют рупоры на склад — они уже учтены в остатках.');
  batch.set(R.cfg,{types:d.types,shared:d.shared,thr:d.thr,schema:d.schema,vbom:d.vbom,inventoryApplied:cfg.inventoryApplied||null,xlsxImportApplied:cfg.xlsxImportApplied||null,xlsxImportAppliedAt:cfg.xlsxImportAppliedAt||null,weldingSeeded:true});
  batch.update(R.stock,{stock:d.stock,expected:d.expected||{},next:st.next||1});
  (d._migLog||[]).forEach(l=>batch.set(F.doc(F.collection(db,'log')),{...l,user:U||l.user,uid:ME.uid}));
  await batch.commit();
  if((d._cansConverted||[]).length){try{
    const oq=await F.getDocs(F.query(F.collection(db,'orders'),F.limit(500)));let n=0;
    const conv=v=>v==null?v:Math.round(((+v||0)/400)*10)/10;
    for(const doc of oq.docs){const o=doc.data()||{};let ch=false;const patch={};
     ['parts','shortfalls'].forEach(f=>{if(!Array.isArray(o[f]))return;const arr=o[f].map(x=>{if(!x||!d._cansConverted.includes(x.key))return x;ch=true;const y={...x};['need','reserved','deducted','short','have'].forEach(k=>{if(y[k]!=null)y[k]=conv(y[k])});return y});patch[f]=arr});
     if(ch){await F.updateDoc(doc.ref,patch);n++}}
    if(n)notes.push('Записанные в заказах количества краски/грунта пересчитаны из мл в баллоны: заказов '+n+'.');
   }catch(e){notes.push('Пересчёт краски/грунта в заказах отложен: '+((e&&e.message)||e))}}
  try{
    const oq=await F.getDocs(F.query(F.collection(db,'orders'),F.limit(500)));
    const toPatch=oq.docs.map(doc=>{const o=doc.data()||{};const patch=legacyPatch({...o,_id:doc.id});return Object.keys(patch).length?{ref:doc.ref,patch,o}:null}).filter(Boolean);
    for(let i=0;i<toPatch.length;i+=400){
      const b=F.writeBatch(db);
      toPatch.slice(i,i+400).forEach(x=>b.update(x.ref,x.patch));
      await b.commit();
    }
    const leg=toPatch.filter(x=>x.patch.stockMode==='legacy').length;
    const st=toPatch.filter(x=>x.patch.status==='done'&&x.patch.legacy).length;
    const part=toPatch.filter(x=>x.patch.status==='partial').length;
    if(leg)notes.push('Открытые и старые заказы помечены как «уже списаны» (legacy), без изменения остатков: '+leg);
    if(st)notes.push('Старые заказы без статуса помечены как «Выполнен»: '+st);
    if(part)notes.push('Заказы с частичной отгрузкой: статус «Частично отгружен»: '+part);
    if(!toPatch.length)notes.push('Пометка заказов не потребовалась (уже схема 9, идемпотентно).');
  }catch(e){notes.push('Схема склада обновлена. Пометка старых заказов отложена — опубликуйте firestore.rules, затем нажмите обновление ещё раз.')}
  D.types=d.types;D.shared=d.shared;D.thr=d.thr;D.schema=d.schema;D.vbom=d.vbom;D.stock=d.stock;D.expected=d.expected||{};D.weldingSeeded=true;D.inventoryApplied=cfg.inventoryApplied||null;D._migNotes=notes;
  return notes},
 async importLocal(o){migrate(o);if(needsMig(o))runMigrations(o);
  o.shared=archivePlugParts(o.shared);o.types=(o.types||[]).map(t=>Array.isArray(t.parts)?{...t,parts:archivePlugParts(t.parts)}:t);
  const ops=[[R.cfg,{types:o.types,shared:o.shared,thr:o.thr,schema:o.schema||9,vbom:o.vbom,weldingSeeded:!!o.weldingSeeded,inventoryApplied:o.inventoryApplied||null,xlsxImportApplied:o.xlsxImportApplied||null}],[R.stock,{stock:o.stock,expected:o.expected||{},next:(o.orders.reduce((m,x)=>Math.max(m,x.id||0),0))+1,buyDismissedThrough:o.buyDismissedThrough||0,buyDismissedAt:o.buyDismissedAt||null}],
  ...o.orders.map(x=>[F.doc(db,'orders',String(x.id).padStart(6,'0')),{status:'done',doneAt:x.ts,...x,uid:ME.uid}]),...o.log.map(x=>[F.doc(F.collection(db,'log')),{...x,name:x.name||partName(o,x.key),uid:ME.uid}])];
  for(let i=0;i<ops.length;i+=400){const b=F.writeBatch(db);ops.slice(i,i+400).forEach(([r,v])=>b.set(r,JSON.parse(JSON.stringify(v))));await b.commit()}}
};
