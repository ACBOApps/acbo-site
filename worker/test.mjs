import worker from './form-worker.js';
import assert from 'node:assert/strict';
const ORIGIN='https://www.acbo.gr';
const env={TURNSTILE_SECRET:'s',MAIL_TO:'info@acbo.gr',MAIL_FROM:'social@acbo.gr',MS_TENANT_ID:'t',MS_CLIENT_ID:'c',MS_CLIENT_SECRET:'x'};
let calls=[],ts=true,tsHost='www.acbo.gr',graph=202,token=true;
globalThis.fetch=async(u,o)=>{calls.push([String(u),o]);
 if(String(u).includes('turnstile'))return new Response(JSON.stringify({success:ts,hostname:tsHost}));
 if(String(u).includes('oauth2'))return token?new Response(JSON.stringify({access_token:'tok'})):new Response('{}',{status:400});
 if(String(u).includes('sendMail'))return new Response('',{status:graph});
 if(String(u).startsWith('https://www.dypa.gov.gr/')){const pg=(String(u).match(/page=(\d+)/)||[0,'1'])[1];if(pg==='1')return new Response('<div class="prog"><div class="status open"><div></div> Ανοιχτό </div><span class="name">Πρόγραμμα A &amp; B</span><a href="https://www.dypa.gov.gr/active-employment-policies/a" class="progLink"></a></div><div class="prog"><div class="status closed"><div></div></div><span class="name">Κλειστό</span><a href="https://www.dypa.gov.gr/active-employment-policies/b" class="progLink"></a></div>');return new Response('<p>τέλος</p>')}
 throw new Error('unexpected '+u)};
const post=(fields,{origin=ORIGIN,e=env,method='POST'}={})=>{const fd=new FormData();for(const[k,v]of Object.entries(fields))fd.append(k,v);
 return worker.fetch(new Request("https://w.test/",{method,headers:origin?{Origin:origin,"CF-Connecting-IP":"1.2.3.4"}:{},body:method==='POST'?fd:undefined}),e)};
const base={form:'contact',name:'Γιάννης',phone:'6912345678',email:'g@example.com',office:'Αθήνα',type:'Τήρηση βιβλίων',message:'Γεια',elapsed:'5000',cf_token:'ok',website:''};
let r,j;
r=await post(base,{method:'GET'});assert.equal(r.status,405);
r=await post(base,{origin:'https://evil.com'});assert.equal(r.status,403);assert.equal(r.headers.get('access-control-allow-origin'),null);
r=await worker.fetch(new Request('https://w.test/',{method:'OPTIONS',headers:{Origin:ORIGIN}}),env);assert.equal(r.status,204);assert.equal(r.headers.get('access-control-allow-origin'),ORIGIN);
r=await post(base,{e:{...env,MS_CLIENT_SECRET:''}});assert.equal(r.status,503);
calls=[];r=await post({...base,website:'spam'});assert.equal(r.status,200);assert.equal(calls.length,0);
r=await post({...base,elapsed:'500'});assert.equal(r.status,400);
r=await post({...base,name:''});assert.equal(r.status,400);
r=await post({...base,phone:'123'});assert.equal(r.status,400);
ts=false;r=await post(base);assert.equal(r.status,400);assert.match((await r.json()).error,/ασφαλείας/);ts=true;
tsHost='evil.com';r=await post(base);assert.equal(r.status,400);tsHost='www.acbo.gr';
{let n=0;const RL={limit:async()=>({success:++n<=5})};for(let i=0;i<5;i++){r=await post(base,{e:{...env,RL}});assert.equal(r.status,200)}
 r=await post(base,{e:{...env,RL}});assert.equal(r.status,429);
 r=await post(base,{e:{...env,RL:{limit:async()=>{throw new Error('x')}}}});assert.equal(r.status,200)}
calls=[];r=await post({...base,name:'<b>Γιάννης</b>\nBcc: x@y.z'});j=await r.json();assert.equal(r.status,200);assert.equal(j.ok,true);
const send=calls.find(c=>c[0].includes('sendMail'));const body=JSON.parse(send[1].body);
assert.equal(send[0],'https://graph.microsoft.com/v1.0/users/social%40acbo.gr/sendMail');assert.equal(send[1].headers.Authorization,'Bearer tok');
assert.equal(body.message.toRecipients[0].emailAddress.address,'info@acbo.gr');assert.equal(body.message.replyTo[0].emailAddress.address,'g@example.com');
assert.match(body.message.body.content,/Ονοματεπώνυμο: Γιάννης Bcc: x@y.z/);assert.ok(!body.message.body.content.includes('<b>'));assert.ok(!body.message.subject.includes('\n'));
r=await post({...base,email:'not-an-email'});assert.equal(r.status,200);
graph=500;r=await post(base);assert.equal(r.status,500);graph=202;
token=false;r=await post(base);assert.equal(r.status,500);token=true;
r=await post({form:'notify',channel:'email',contact:'a@b.gr',elapsed:'4000',cf_token:'ok'});assert.equal(r.status,400);
r=await post({...base,form:'other'});assert.equal(r.status,400);
calls=[];graph=400;r=await worker.fetch(new Request('https://w.test/health'),env);assert.equal(r.status,200);assert.equal((await r.json()).ok,true);
const hb=JSON.parse(calls.find(c=>c[0].includes('sendMail'))[1].body);assert.equal(hb.message.toRecipients.length,0);graph=202;
// Αυτόματη απάντηση
{const e2={...env,MAIL_AUTOREPLY_FROM:'no-reply@acbo.gr'};
 calls=[];r=await post(base,{e:e2});assert.equal(r.status,200);
 const sm=calls.filter(c=>c[0].includes('sendMail'));assert.equal(sm.length,2);
 const ar=sm.find(c=>c[0].includes('no-reply%40acbo.gr'));const ab=JSON.parse(ar[1].body);
 assert.equal(ab.message.toRecipients[0].emailAddress.address,'g@example.com');assert.equal(ab.message.replyTo[0].emailAddress.address,'info@acbo.gr');
 assert.match(ab.message.body.content,/αυτοματοποιημένη διεύθυνση/);assert.ok(!ab.message.body.content.includes('Γιάννης')&&!ab.message.body.content.includes('Γεια'));
 calls=[];r=await post({...base,email:''},{e:e2});assert.equal(r.status,200);assert.equal(calls.filter(c=>c[0].includes('sendMail')).length,1);
 calls=[];r=await post({...base,email:'not-an-email'},{e:e2});assert.equal(calls.filter(c=>c[0].includes('sendMail')).length,1);
 calls=[];r=await post(base);assert.equal(calls.filter(c=>c[0].includes('sendMail')).length,1);
 graph=500;calls=[];r=await post(base,{e:e2});assert.equal(calls.filter(c=>c[0].includes('sendMail')).length,1);graph=202;
 const bad=async(u,o)=>{if(String(u).includes('no-reply'))throw new Error('boom');return globalThis.__f(u,o)};globalThis.__f=globalThis.fetch;globalThis.fetch=bad;
 r=await post(base,{e:e2});assert.equal(r.status,200);globalThis.fetch=globalThis.__f}
console.log('ΟΛΑ ΤΑ ΤΕΣΤ ΠΕΡΑΣΑΝ');
{const r0=await worker.fetch(new Request('https://w.test/dypa',{headers:{Origin:ORIGIN}}),env,{});assert.equal(r0.headers.get('access-control-allow-origin'),ORIGIN);const r=await worker.fetch(new Request('https://w.test/dypa',{headers:{Origin:'https://evil.com'}}),env,{});assert.equal(r.headers.get('access-control-allow-origin'),null);const j=await r.json();assert.equal(r.status,200);assert.equal(j.ok,true);assert.deepEqual(j.items,[{title:'Πρόγραμμα A & B',link:'https://www.dypa.gov.gr/active-employment-policies/a'}]);console.log('dypa ok')}
