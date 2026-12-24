const el = id => document.getElementById(id);
const chosen = new Set();
const escapeHtml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
for(const n of [...new Set(products.map(p=>p.ports))].sort((a,b)=>a-b)) el('ports').add(new Option(n,n));
function render(){
 const query=el('search').value.trim().toLowerCase();
 const matches=products.filter(p=>p.model.toLowerCase().includes(query)&&(!el('ports').value||p.ports===Number(el('ports').value))&&(!el('power').value||(p.watts>0)===(el('power').value==='yes')));
 el('count').textContent=matches.length+' models';
 el('compare').textContent='Compare ('+chosen.size+')';
 el('compare').disabled=chosen.size<2;
 el('grid').innerHTML=matches.map(p=>`<article><img src="images/${p.model}.png" alt="${p.model} switch"><small>TP-Link Omada</small><h2>${p.model}</h2><p>${p.ports} network ports · ${p.power}</p><div class="actions"><button data-model="${p.model}" aria-pressed="${chosen.has(p.model)}" ${chosen.size>=3&&!chosen.has(p.model)?'disabled':''}>Compare</button><button class="primary" data-quote="${p.model}">Request quote</button></div></article>`).join('')||'<p>No matching switches. Try another model or filter.</p>';
}
function quote(models){
 el('body').innerHTML='<h2>Prepare a quote request</h2><p>Download your request to share with sales. Price, VAT and availability are confirmed by quotation.</p><form>'+models.map(m=>`<label>${m} quantity<input type="number" min="1" max="99999" step="1" required name="${m}" value="1"></label>`).join('')+'<button class="primary">Download request</button></form><output id="notice"></output>';
 el('body').querySelector('form').onsubmit=e=>{
  e.preventDefault();
  const lines=Array.from(new FormData(e.target),([model,qty])=>model+' × '+qty);
  const url=URL.createObjectURL(new Blob([['DELVE Hardware quote request',...lines,'Please confirm unit price, VAT, availability and delivery.'].join('\n')],{type:'text/plain'}));
  const link=document.createElement('a'); link.href=url; link.download='DELVE-switch-quote-request.txt'; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  el('notice').textContent='Request prepared. Share the downloaded file with sales.';
 };
 if(!el('panel').open)el('panel').showModal();
}
el('grid').onclick=e=>{
 if(e.target.dataset.quote)return quote([e.target.dataset.quote]);
 const model=e.target.dataset.model;
 if(!model)return;
 if(chosen.has(model))chosen.delete(model);else if(chosen.size<3)chosen.add(model);
 render(); el('grid').querySelector('[data-model="'+model+'"]')?.focus();
};
el('compare').onclick=()=>{
 const items=products.filter(p=>chosen.has(p.model));
 const rows=[['Model','model'],['Network ports','ports'],['PoE budget','power'],['Interfaces','interfaces']];
 el('body').innerHTML='<h2>Compare switches</h2><div class="scroll"><table>'+rows.map(([label,key])=>'<tr><th scope="row">'+label+'</th>'+items.map(p=>'<td>'+escapeHtml(p[key])+'</td>').join('')+'</tr>').join('')+'</table></div><p><button class="primary" id="groupQuote">Request quote for selection</button></p>';
 el('groupQuote').onclick=()=>quote(items.map(p=>p.model));el('panel').showModal();
};
el('close').onclick=()=>el('panel').close();
for(const id of ['search','ports','power'])el(id).oninput=render;
render();
