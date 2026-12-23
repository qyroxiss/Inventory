// node test.mjs   clicks and types through the Sales Invoice (desktop and phone) without a browser.
import { readFileSync } from 'node:fs';
for (const f of ['ESale','ESalePhone']) {
 const src=readFileSync(new URL(`../screens/${f}.dc.html`,import.meta.url),'utf8'), code=/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/.exec(src)[1];
 class DCLogic{constructor(p){this.props=p;this.state={}} setState(o){const x=typeof o==='function'?o(this.state):o; this.state={...this.state,...x};}}
 const c=new (new Function('DCLogic',code+';return Component')(DCLogic))({}); const r=()=>c.renderVals(); let bad=0;
 const eq=(n,a,b)=>{ if(JSON.stringify(a)!==JSON.stringify(b)){bad++;console.log(f,'FAIL',n,a,'expected',b);} };
 const sum=()=>Object.fromEntries(r().sums.map(x=>[x.l,x.v])); const type=(k,v)=>r().on[k]({target:{value:v}});
 eq('start',[sum(),r().tot.net],[{Qty:'68.000','Sub Total':'6,677.40',CGST:'166.94',SGST:'166.93',Total:'7,011.27','Round Off':'-0.27'},'7,011.00']);
 r().add(); eq('needs item',r().msg,'Select an item first');
 r().showList(); eq('list',[r().listOpen,r().matches.length],[true,6]); r().onQ({target:{value:'pea'}}); eq('search',r().matches.map(m=>m.name),['Peanut Butter 450 G']);
 r().onQ({target:{value:'zzz'}}); eq('no match',r().noMatch,true); r().hideList(); eq('closed',r().listOpen,false);
 r().onQ({target:{value:'pea'}}); r().matches[0].pick(); eq('picked',[r().v.q,r().v.rate,r().otherText,r().listOpen],['Peanut Butter 450 G','110.00','PB-450',false]);
 r().add(); eq('needs qty',r().msg,'Quantity must be more than zero'); r().more(); r().more(); r().more(); r().less(); eq('plus/minus',r().v.qty,'2'); eq('amount',r().amount,'231.00');
 type('dp','10'); eq('disc amount',r().amount,'207.90'); r().add(); eq('added',[r().rows.length,r().rows[5].amount,r().v.q,r().v.qty],[6,'198.00','','']);
 r().rows[0].edit(); eq('edit',[r().addLabel,r().v.qty,r().v.q],['Update','4','Desi Ghee 1 L Jar']); type('qty','5'); r().add(); eq('updated',[r().rows.length,r().rows[0].amount,r().addLabel],[6,'2,450.00','Add']);
 r().rows[0].edit(); r().rows[5].remove(); eq('remove while editing',[r().rows.length,r().addLabel,r().v.q],[5,'Add','']);
 type('bp','10'); eq('bill discount',sum(),{Qty:'69.000','Sub Total':'7,167.40','Less Discount':'716.74',CGST:sum().CGST,SGST:sum().SGST,Total:sum().Total,'Round Off':sum()['Round Off']}); const s=sum(), num=(x)=>Number(x.replace(/,/g,'')); eq('adds up',(num(s['Sub Total'])-num(s['Less Discount'])+num(s.CGST)+num(s.SGST)).toFixed(2),num(s.Total).toFixed(2)); eq('gst 5%',Math.abs(num(s.CGST)+num(s.SGST)-6450.66*.05)<.04,true);
 r().setCash(); eq('cash',[r().isCash,r().cash],['true',true]); r().setCode(); r().showList(); eq('by code',[r().itemLabel,r().otherLabel],['Item Code','Item Name']); r().matches[2].pick(); eq('code picked',[r().v.q,r().otherText],['CS-225','Chocolate Spread 225 G']);
 // Enter key
 const mk=(id)=>({id,tagName:'INPUT',focus(){foc=id},select(){}}); let foc=''; const F=['name','saleType','date','location','q','qty','rate','dp','da','bp','ba'].map(mk); const press=(id,key='Enter')=>{const t=F.find(x=>x.id===id); r().keys({key,target:t,currentTarget:{querySelectorAll:()=>F},preventDefault(){}});return foc;};
 eq('enter name',press('name'),'saleType'); eq('enter item',press('q'),'qty'); type('qty','3'); eq('enter qty',press('qty'),'rate'); eq('enter last adds',[press('da'),r().rows.length],['q',6]); press('q','Escape'); eq('escape',r().listOpen,false);
 r().save(); eq('saved',r().saved,true); r().newBill(); eq('new bill',[r().rows.length,r().empty,r().saved,r().tot.net,r().v.name],[0,true,false,'0.00','']); r().save(); eq('empty save',[r().saved,r().msg],[false,'Add at least one item.']);
 r().toggleDark(); eq('dark',[r().mode,r().themeName],['dark','Light']); r().toggleMenu(); eq('menu',r().sideCls,'show'); r().s3.toggle(); eq('panel',r().panel.label,'Transactions'); r().close(); eq('panel closed',r().hasPanel,false);
 console.log(f, bad? bad+' failed':'all checks passed'); if(bad) process.exitCode=1;
}
