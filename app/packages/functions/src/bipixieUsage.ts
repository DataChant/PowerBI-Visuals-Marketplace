// bipixie-source: files 26cf93244c9d
// @ts-nocheck
/* eslint-disable */
// BI Pixie's usage function. function_app.ts registers it; see
// https://bipixie.com/docs/cloud/fabric-apps/
export const bipixieUsage = async (ctx, batch) => {
/* BI Pixie usage function, written into a published Fabric app by Add Pixies
   (REQ-FABRIC-APPS-PIXIES, #6979). It runs as the app owner (D-11) and appends
   the batch the page script sends to the customer's BI Pixie lakehouse, in the
   19 report event columns (fabric_etl/CONTRACT.md "Fabric apps root"). The
   person is written only when the app's registry says the account identifies
   viewers by email address (user_mode "email", S5); otherwise "anonymous". It writes
   only while the app's registry file exists, so Remove Pixies stops it, and it
   never throws: a failure returns a count of zero and the app keeps working.
   After a batch is written it tells BI Pixie one fact, that this app had usage
   (D-30): the heartbeat carries the workspace id, the app id and the app's own
   token, never a page, a person, a query or any event, and no time (BI Pixie
   stamps its own). A heartbeat that fails is ignored.
   Each activity lands in the columns a report Pixie fills for the same event type
   (D-40, D-41): a click's label, a choice's option and a drill-through value in the
   filtered values column, cut to 20 characters, with its count; a click's or a choice's
   field as the filtered column, "Table[Column]", when the app's own field names gave one
   (D-101), else a choice's control as "[label]"; a link, without its query or fragment, in the link
   column, with the name shown on it as its visual's name, cut to 20 characters as
   a report's is (Gil, 2026-11-21); a button pressed outside any visual, as the Bookmark a report's
   bookmark button sends, its label (20 characters) in the bookmark column
   (Gil, 2026-11-21; the ETL names it a button click); a query's text, in the
   filtered values column as before, for lineage; and a page's own title, in
   the filtered values column of its Page row (200 characters, D-72, #12633),
   which a Page row leaves empty otherwise.
   The app it reports as is the one it runs in (D-34, P-6): the workspace and app
   ids come from the function's own address at run time, so a copy that a
   deployment pipeline or a Git sync puts in another workspace reports as that
   copy, and writes nothing until BI Pixie registers it. The ids written in when
   BI Pixie added the function stand in only when the address cannot be read.
   What it writes follows the account's Tracking Setup, switch for switch, as a
   report's Pixies do (Gil, 2026-11-22, D-60): the registry's "track" object
   holds the switches as they stood when BI Pixie last added the Pixies. A
   visual click, a slicer choice, a button, a link, a drill-through and a query
   are each written only while their switch is on; with "values" off the label
   clicked, the option chosen and the drill-through value are left out, and
   with "fields" off so are the query and a slicer's control label. A page view
   is always written. A registry with no "track" is one from before D-60 and
   records everything, as every app did then.
   BI Pixie fills in only ids when it adds the function: where usage lands, the
   workspace and the app (D-79). The license key, the heartbeat and the two
   reader keys are read from the app's registry file when the function runs, so
   the same function can live in the app's own code without a key or secret
   (D-64). A function BI Pixie added before D-79 has them filled in here too, and
   uses those when its registry has none. */
const ROOT="https://onelake.dfs.fabric.microsoft.com/0e941ac2-a6ea-43a9-b327-36db25477dd3/0abaeddd-449f-4943-9268-8bcd4c7e304c/Files/bipixielake-fcd16b55-c949-4c14-b16b-46c6311b1b77-apps",ADDED_WS="c7e7c4b0-4c82-4a0c-a70e-892b3a2ca5a7",ADDED_APP="9b36273d-34d5-4bc6-bdd8-26e0204cce3b";
const HERE=/\/workspaces\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/appbackends\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i.exec(String(ctx&&ctx.baseUrl||""));
const WS=HERE?HERE[1]:ADDED_WS,APP=HERE?HERE[2]:ADDED_APP;
let LIC="",HB="",HBT="";
let RK="",MK="";
// A registry value wins when it is a non-empty string; else the one filled in here.
const pick=(r,k,v)=>r&&typeof r[k]==="string"&&r[k]?r[k]:v;
const ADDR=/^[^\s@\t]{1,128}@[^\s@\t]{1,128}$/,OID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const subtle=async()=>{try{if(globalThis.crypto&&globalThis.crypto.subtle)return globalThis.crypto.subtle}catch{}
try{const c=await import("node:crypto");return c.webcrypto&&c.webcrypto.subtle||null}catch{return null}};
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
const unhex=h=>new Uint8Array(h.match(/../g).map(x=>parseInt(x,16)));
const hmac=async(keyHex,text)=>{const s=await subtle();if(!s||!/^[0-9a-f]{64}$/.test(keyHex))return"";
const k=await s.importKey("raw",unhex(keyHex),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
return hex(await s.sign("HMAC",k,new TextEncoder().encode(text)))};
const sha=async text=>{const s=await subtle();return s?hex(await s.digest("SHA-256",new TextEncoder().encode(text))):""};
const KINDS={Page:1,Sense:1,VizClick:1,Slicer:1,Link:1,Drillthru:1,Bookmark:1,Query:1},MAX=50,TEXT=4000,VALUE=20,TITLE=200;
// The field a click or a choice named, from the app's own field names (D-101):
// Table[Column] only, as a report click writes it.
const FIELD_RE=/^[^[\]\t\r\n]{1,128}\[[^[\]\t\r\n]{1,128}\]$/,FIELDED={VizClick:1,Slicer:1};
const PICKED={VizClick:1,Slicer:1,Drillthru:1};
// A button's and a link's name is the text shown on it: cut as a report cuts it.
const NAMED_CUT={Bookmark:1,Link:1};
// The Tracking Setup switch each activity follows. Page and Sense follow none.
const SWITCH={VizClick:"visual_clicks",Slicer:"slicers",Bookmark:"buttons",Link:"links",Drillthru:"drillthrough",Query:"fields"};
const st=ctx&&ctx.Tokens&&ctx.Tokens.Storage;
if(!st)return{written:0};
const hdr=x=>Object.assign({Authorization:`Bearer ${st}`,"x-ms-version":"2023-11-03"},x||{});
const cell=v=>String(v==null?"":v).replace(/[\t\r\n]+/g," ").slice(0,TEXT);
const beat=async()=>{
try{
if(!HB||!HBT)return;
const ac=typeof AbortController==="function"?new AbortController():null;
const tm=ac?setTimeout(()=>ac.abort(),3000):null;
try{await fetch(HB,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({w:WS,a:APP,t:HBT}),signal:ac?ac.signal:undefined})}
finally{if(tm)clearTimeout(tm)}
}catch{}
};
try{
const reg=await fetch(`${ROOT}/_registry/${APP}.json`,{headers:hdr()});
if(reg.status!==200)return{written:0,registered:false};
let mode="anonymous",track=null;try{const r=await reg.json();if(r&&typeof r.user_mode==="string")mode=r.user_mode;if(r&&r.track&&typeof r.track==="object"&&!Array.isArray(r.track))track=r.track;
LIC=pick(r,"license_key",LIC);
// The heartbeat goes only to BI Pixie's heartbeat route; any other address is dropped.
HB=pick(r,"heartbeat_url",HB);if(HB&&!/^https:\/\/[a-z0-9][a-z0-9.-]{0,252}\/api\/fabric-apps\/heartbeat$/.test(HB))HB="";HBT=pick(r,"heartbeat_token",HBT);RK=pick(r,"reader_key",RK);MK=pick(r,"masked_key",MK)}catch{}
// A function with no license key anywhere writes nothing: its rows could not be counted.
if(!LIC)return{written:0};
// Off only when the registry says so: a switch it does not name stays on.
const off=k=>!!track&&track[k]===false;
let parsed;try{parsed=JSON.parse(String(batch||""))}catch{return{written:0}}
const items=Array.isArray(parsed&&parsed.events)?parsed.events.slice(0,MAX):[];
const ua=cell(parsed&&parsed.ua);
const rd=String(parsed&&parsed.r||"").trim().toLowerCase();
const oid=String(parsed&&parsed.o||"").trim().toLowerCase();
// Who the usage is credited to (S5). Email address: the sign-in name.
// Masked: the same masked id reports and Admin Monitoring give this person
// (Gil, "Same ID as reports"), keyed with the account's masking key. Not
// collected, and Masked without its key: no person, and a per-person
// anonymous id, a keyed one-way hash of the reader's Entra object id, in the
// masked-address column (Gil, "Approve"). No key, no id: never a name.
let who="anonymous",anon="unknown-ip";
try{
if(mode==="email"&&ADDR.test(rd))who=rd;
else if(mode==="masked"&&MK&&ADDR.test(rd)){const d=await sha(rd);const m=d?await hmac(MK,d):"";if(m)who=m.slice(0,32)+"@masked.bipixie"}
if(who==="anonymous"&&(mode==="masked"||mode==="not_collected")&&OID.test(oid)){const a=await hmac(RK,oid);if(a)anon=a.slice(0,32)}
}catch{who="anonymous";anon="unknown-ip"}
const folder=who==="anonymous"?"anonymous":who.endsWith("@masked.bipixie")?"masked":"email";
const now=new Date(),day=now.toISOString().slice(0,10),ms=now.toISOString().replace("T"," ").slice(0,23);
let lines="",n=0;
for(const e of items){
if(!e||!KINDS[e.e])continue;
if(SWITCH[e.e]&&off(SWITCH[e.e]))continue;
const us=String(n).padStart(3,"0");
const visual=e.v?`${cell(e.v.id).replace(/;/g,",")};${NAMED_CUT[e.e]?cell(e.v.name).trim().slice(0,VALUE):cell(e.v.name)}`:"";
const picked=PICKED[e.e]===1&&!off("values");
const count=picked&&Number.isInteger(e.n)&&e.n>=0&&e.n<=1000?String(e.n):"";
const field=FIELDED[e.e]===1&&!off("fields")&&typeof e.f==="string"&&FIELD_RE.test(e.f)?e.f:"";
const column=field||(e.e==="Slicer"&&!off("fields")?`[${cell(e.c).replace(/[[\]]/g,"").slice(0,200)}]`:"");
// A Page row's filtered values hold the page's own title (D-72), "" when none,
// and only while the "values" switch is on: a title can name what or whom a page
// shows, and with values off filtered values stay empty on every row.
const title=e.e==="Page"&&!off("values")?cell(e.t).replace(/\s+/g," ").trim().slice(0,TITLE):"";
const value=e.e==="Query"?cell(e.q):picked?cell(e.s).slice(0,VALUE):title.indexOf("@")>=0?"":title;
const link=e.e==="Link"?cell(e.l).split(/[?#]/)[0]:"";
const mark=e.e==="Bookmark"?cell(e.b).trim().slice(0,VALUE):"";
if(e.e==="Bookmark"&&!mark)continue;
lines+=[`${ms}${us}`,LIC,WS,APP,cell(e.p),e.e,who,mark,link,visual,cell(e.v&&e.v.type),column,count,value,anon,ua,cell(e.i),WS,""].join("\t")+"\n";
n++;
}
if(!n)return{written:0};
const file=`${ROOT}/events/${WS}/${APP}/${folder}/${day}.tsv`;
const body=new TextEncoder().encode(lines);
for(let attempt=0;attempt<4;attempt++){
const head=await fetch(file,{method:"HEAD",headers:hdr()});
let pos=0;
if(head.status===404){
const made=await fetch(`${file}?resource=file`,{method:"PUT",headers:hdr({"If-None-Match":"*"})});
if(made.status!==201&&made.status!==409)return{written:0};
}else if(head.ok){pos=Number(head.headers.get("content-length")||0)}else return{written:0};
const app=await fetch(`${file}?action=append&position=${pos}`,{method:"PATCH",headers:hdr({"Content-Type":"application/octet-stream"}),body});
if(app.status!==202){if(app.status===400||app.status===409||app.status===412)continue;return{written:0}}
const fl=await fetch(`${file}?action=flush&position=${pos+body.length}`,{method:"PATCH",headers:hdr()});
if(fl.status===200){await beat();return{written:n}}
if(fl.status!==400&&fl.status!==409&&fl.status!==412)return{written:0};
}
return{written:0};
}catch{return{written:0}}
};
