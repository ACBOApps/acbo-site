/* Μέτρηση επισκεψιμότητας (Microsoft Clarity) για τους οδηγούς ΨΠΔ και Ψηφιακής Κάρτας.
   Φορτώνει το Clarity ΜΟΝΟ μετά από «Αποδοχή». Η επιλογή αποθηκεύεται στο ίδιο κλειδί με την αρχική σελίδα (acbo-consent). */
(function(){
"use strict";
var ID='ze57tjdxsw',KEY='acbo-consent',DAYS=365;
function get(){try{var c=JSON.parse(localStorage.getItem(KEY)||'null');if(c&&Date.now()-c.t<DAYS*864e5)return c.v}catch(e){}return null}
function set(v){try{localStorage.setItem(KEY,JSON.stringify({v:v,t:Date.now()}))}catch(e){}}
function cl(){try{if(window.clarity)window.clarity.apply(null,arguments)}catch(e){}}
function load(){if(window.clarity)return;
  (function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src='https://www.clarity.ms/tag/'+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y)})(window,document,'clarity','script',ID);
  window.clarity('consentv2',{ad_Storage:'denied',analytics_Storage:'granted'});
  var pg=(location.pathname.indexOf('karta')>-1)?'karta':'diakinisi';cl('set','guide',pg);start()}
function banner(){
  var d=document.createElement('div');d.setAttribute('role','dialog');d.setAttribute('aria-label','Συγκατάθεση για cookies');
  d.style.cssText='position:fixed;left:10px;right:10px;bottom:10px;z-index:9999;max-width:620px;margin:0 auto;background:#fff;color:#1c2b36;border:1px solid #c9d3db;border-radius:16px;padding:12px 16px;box-shadow:0 12px 40px rgba(0,0,0,.25);display:flex;gap:10px 14px;align-items:center;flex-wrap:wrap;font:13.5px/1.45 system-ui,Segoe UI,Arial,sans-serif';
  d.innerHTML='<p style="flex:1 1 300px;margin:0"><b>Βελτιώνουμε το site μας.</b> Με τη συγκατάθεσή σας καταγράφουμε ανώνυμα πώς χρησιμοποιείτε τις σελίδες (π.χ. ποια ενότητα διαβάζετε). Ό,τι γράφετε σε πεδία δεν καταγράφεται. <a href="./#aporrito" style="color:#0b5cab">Περισσότερα</a></p><div style="display:flex;gap:8px"><button type="button" id="tkNo" style="min-height:44px;padding:0 18px;border-radius:10px;border:1px solid #9fb0bd;background:#fff;color:#1c2b36;font:inherit;cursor:pointer">Απόρριψη</button><button type="button" id="tkYes" style="min-height:44px;padding:0 18px;border-radius:10px;border:0;background:#0b5cab;color:#fff;font:inherit;font-weight:600;cursor:pointer">Αποδοχή</button></div>';
  document.body.appendChild(d);
  d.querySelector('#tkYes').onclick=function(){set('yes');d.remove();load()};
  d.querySelector('#tkNo').onclick=function(){set('no');d.remove()}}
/* Τι βλέπει ο χρήστης: ετικέτες (tags) και γεγονότα που φαίνονται στο Clarity */
var seen={};
function txt(e){return (e.textContent||'').replace(/\s+/g,' ').trim().slice(0,70)}
function start(){
  document.addEventListener('click',function(e){
    var t=e.target.closest&&e.target.closest('.tab[data-t]');
    if(t){cl('set','tab',t.dataset.t);cl('event','tab_'+t.dataset.t)}
    var g=e.target.closest&&e.target.closest('.lsim [data-act="go"]');
    if(g){var k=(g.closest('.lsim')||{dataset:{}}).dataset.k;if(k){cl('set','simulation',k);cl('event','sim_step_'+k)}}
  },true);
  var tt=document.getElementById('dlgT');
  if(tt&&window.MutationObserver)new MutationObserver(function(){var v=txt(tt);if(v){cl('set','opened',v);cl('event','case_open')}}).observe(tt,{childList:true,characterData:true,subtree:true});
  if('IntersectionObserver' in window){
    var timers=new WeakMap(),io=new IntersectionObserver(function(en){en.forEach(function(x){
      if(x.isIntersecting){timers.set(x.target,setTimeout(function(){var v=txt(x.target);if(v&&!seen[v]){seen[v]=1;cl('set','seen',v)}},1500))}
      else{clearTimeout(timers.get(x.target))}})},{threshold:.6});
    var run=function(){document.querySelectorAll('h2.sec,.lane h3,.grp h2,.panel h2').forEach(function(h){if(!h._tk){h._tk=1;io.observe(h)}})};
    run();setInterval(run,4000)}
}
function init(){var v=get();if(v==='yes')load();else if(v===null)banner()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
