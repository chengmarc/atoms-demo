// The runtime injected at the top of every generated app.
//
// Generated apps are served with a CSP `sandbox` (no allow-same-origin), so
// they run in an opaque origin: they cannot read Atelier's own storage or
// call its API with the owner's identity. The cost is that the real
// localStorage throws in an opaque origin. The bridge replaces it with a
// synchronous in-memory store, preloaded from D1 in the same response, that
// writes changes back to /api/kv/<project> in the background. Apps written
// against plain localStorage therefore get cloud persistence for free.
//
// It also reports runtime errors to the parent window, which is how the
// in-browser QA step sees whether a fresh version actually runs.

export function bridgeScript({ projectId, origin, data }) {
  const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
  return `<script>(function(){
var PID=${json(projectId)},API=${json(origin)}+"/api/kv/"+encodeURIComponent(PID);
var data=${json(data)},pending={},timer=null;
function report(m){try{parent.postMessage(Object.assign({source:"atelier-app"},m),"*")}catch(e){}}
function flush(){var b=pending;pending={};timer=null;if(!Object.keys(b).length)return;
 fetch(API,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(b),keepalive:true})
 .then(function(r){report({type:r.ok?"synced":"sync-error",keys:Object.keys(b)})})
 .catch(function(){report({type:"sync-error"})});}
function queue(k,v){pending[k]=v;if(!timer)timer=setTimeout(flush,250)}
var own=Object.prototype.hasOwnProperty;
var api={getItem:function(k){k=String(k);return own.call(data,k)?data[k]:null},
 setItem:function(k,v){k=String(k);v=String(v);if(data[k]===v)return;data[k]=v;queue(k,v)},
 removeItem:function(k){k=String(k);if(!own.call(data,k))return;delete data[k];queue(k,null)},
 clear:function(){Object.keys(data).forEach(function(k){queue(k,null)});data={}},
 key:function(i){var ks=Object.keys(data);return i<ks.length?ks[i]:null}};
var store=new Proxy(api,{get:function(t,p){if(p==="length")return Object.keys(data).length;if(own.call(api,p))return api[p];return typeof p==="string"&&own.call(data,p)?data[p]:undefined},
 set:function(t,p,v){api.setItem(p,v);return true},deleteProperty:function(t,p){api.removeItem(p);return true},
 has:function(t,p){return own.call(api,p)||own.call(data,p)},ownKeys:function(){return Object.keys(data)},
 getOwnPropertyDescriptor:function(t,p){return own.call(data,p)?{value:data[p],enumerable:true,configurable:true,writable:true}:undefined}});
var mem={},session={getItem:function(k){return own.call(mem,k)?mem[k]:null},setItem:function(k,v){mem[k]=String(v)},removeItem:function(k){delete mem[k]},clear:function(){mem={}},key:function(i){return Object.keys(mem)[i]||null}};
try{Object.defineProperty(window,"localStorage",{value:store,configurable:true})}catch(e){}
try{Object.defineProperty(window,"sessionStorage",{value:session,configurable:true})}catch(e){}
addEventListener("pagehide",flush);
addEventListener("error",function(e){report({type:"error",message:String(e.message||e.error||"Script error"),line:e.lineno||0})});
addEventListener("unhandledrejection",function(e){var r=e.reason;report({type:"error",message:"Unhandled promise rejection: "+String(r&&r.message||r)})});
var ce=console.error;console.error=function(){try{report({type:"console-error",message:[].map.call(arguments,function(a){return a&&a.stack?a.message:typeof a==="object"?JSON.stringify(a):String(a)}).join(" ")})}catch(e){}return ce.apply(console,arguments)};
addEventListener("load",function(){report({type:"loaded"});
 setTimeout(function(){var b=document.body,t=b?b.innerText.trim().length:0,h=b?b.scrollHeight:0,img=document.images.length;
  if(t<20&&img===0)report({type:"error",message:"Page renders blank: no visible text or images after load"});},1500);});
})();</script>`;
}

/** Insert the bridge as the first thing in <head> so it runs before any app script. */
export function injectBridge(html, script) {
  const m = /<head[^>]*>/i.exec(html);
  if (m) return html.slice(0, m.index + m[0].length) + script + html.slice(m.index + m[0].length);
  const h = /<html[^>]*>/i.exec(html);
  if (h) return html.slice(0, h.index + h[0].length) + '<head>' + script + '</head>' + html.slice(h.index + h[0].length);
  return script + html;
}
