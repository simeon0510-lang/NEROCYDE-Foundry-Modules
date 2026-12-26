import assert from "node:assert/strict";
globalThis.FormApplication=class{};globalThis.foundry={applications:{api:{ApplicationV2:class{},HandlebarsApplicationMixin:B=>B}}};globalThis.Hooks={on(){},once(){}};
const {attachAudioLayout}=await import("../modules/laplas-module-2/scripts/scene-audio-panel.mjs");
const {attachSurfaceCatalog}=await import("../modules/laplas-module-2/scripts/surface-library.mjs");
function element(dataset={},value=""){return {dataset,value,hidden:false,textContent:"",handlers:{},classList:{toggle(){}},setAttribute(){},addEventListener(e,fn){this.handlers[e]=fn;},querySelector(){return null;}};}
const nav=["ambience","footsteps","regions"].map(id=>element({audioPage:id}));const sections=nav.map(e=>element({audioSection:e.dataset.audioPage}));
const rows=Array.from({length:120},(_,i)=>{const r=element({regionName:"Zone "+i});const s=element({},i%2?"earth":"");s.selectedOptions=[{textContent:i%2?"Earth":"Scene surface"}];r.querySelector=()=>s;return r;});
const search=element(),filter=element({},"all"),count=element(),empty=element(),detail={scrollTo(){}};
const form={querySelectorAll:s=>s==="[data-audio-page]"?nav:s==="[data-audio-section]"?sections:rows,querySelector:s=>({"[data-region-search]":search,"[data-region-filter]":filter,"[data-region-count]":count,"[data-region-empty]":empty,".audio-detail":detail}[s])};
let page;const ctrl=attachAudioLayout(form,{onPage:p=>page=p});assert.equal(page,"ambience");assert.equal(sections.filter(e=>!e.hidden).length,1);nav[2].handlers.click();assert.equal(page,"regions");assert.equal(count.textContent,"120/120");filter.value="assigned";filter.handlers.change();assert.equal(count.textContent,"60/120");search.value="Zone 119";search.handlers.input();assert.equal(count.textContent,"1/120");assert(!rows[119].hidden);rows[119].querySelector().value="";rows[119].querySelector().handlers.change();assert.equal(count.textContent,"0/120");assert(!empty.hidden);ctrl.select("footsteps");assert.equal(rows.length,120);assert.equal(rows[119].querySelector().value,"");
const surfaceSearch=element(),surfaceCount=element(),surfaceEmpty=element(),sets=Array.from({length:200},(_,i)=>element({surfaceName:"Sound set "+i}));
const lib={querySelectorAll:()=>sets,querySelector:s=>({"[data-surface-search]":surfaceSearch,"[data-surface-count]":surfaceCount,"[data-surface-empty]":surfaceEmpty}[s])};
let query;attachSurfaceCatalog(lib,"set 199",q=>query=q);assert.equal(surfaceCount.textContent,"1/200");assert.equal(query,"set 199");surfaceSearch.value="nonsense";surfaceSearch.handlers.input();assert(!surfaceEmpty.hidden);assert.equal(sets.length,200);
console.log("PASS: fixed page navigation, 120 region filter/search, live assignment refresh, retained unsaved values, and 200 searchable sound sets.");
