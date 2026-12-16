import * as m from '/home/user/journey-voice/.claude/worktrees/agent-ab42752dc67f222e5/supabase/functions/_shared/until-done-tags.ts';
const {isDailyUntilDone:D,isArchiveExempt:X,planDailyPlacement:P}=m;
const j=(x)=>JSON.stringify(x);
const cases=[null,undefined,'daily-until-done','{daily-until-done}',[null],[null,'daily-until-done'],['daily-until-done','daily-until-done'],['Daily-Until-Done'],[' daily-until-done'],['daily-until-done '],['DAILY-UNTIL-DONE'],['daily_until_done'],['daily-until-done​'],['ｄaily-until-done'],[['daily-until-done']],{0:'daily-until-done',length:1},['keep-until-done'],['daily-until-done','keep-until-done'],['parking-lot','daily-until-done'],[]];
for (const c of cases) console.log('tags', j(c), 'daily=',D(c),'exempt=',X(c));
// over-eviction
console.log('\nA overevict', j(P({tagged:[{id:'T',duration:30,windows:['w']}],selected:[{id:'big',duration:120,window:'w',tagged:false},{id:'small',duration:5,window:'w',tagged:false}],windowRemaining:{w:20}})));
// many tagged, few slots
console.log('\nB many tagged', j(P({tagged:[1,2,3,4].map(i=>({id:'T'+i,duration:60,windows:['w']})),selected:[{id:'u1',duration:60,window:'w',tagged:false}],windowRemaining:{w:0}})));
// tagged already selected never displaced
console.log('\nC tagged sel', j(P({tagged:[{id:'T2',duration:60,windows:['w']}],selected:[{id:'T1',duration:60,window:'w',tagged:true},{id:'A',duration:60,window:'w',tagged:false,protected:true}],windowRemaining:{w:0}})));
// no windows
console.log('\nD nowin', j(P({tagged:[{id:'T',duration:30,windows:[]}],selected:[{id:'u',duration:60,window:'w',tagged:false}],windowRemaining:{w:0}})));
// duration 0 / NaN / negative
console.log('\nE dur NaN', j(P({tagged:[{id:'T',duration:NaN,windows:['w']}],selected:[],windowRemaining:{w:0}})));
console.log('E dur 0 on zero window', j(P({tagged:[{id:'T',duration:0,windows:['w']}],selected:[],windowRemaining:{w:0}})));
console.log('E negative remaining', j(P({tagged:[{id:'T',duration:30,windows:['w']}],selected:[{id:'u',duration:60,window:'w',tagged:false}],windowRemaining:{w:-90}})));
// window null victims
console.log('\nF null window victim', j(P({tagged:[{id:'T',duration:30,windows:['w']}],selected:[{id:'u',duration:60,window:null,tagged:false}],windowRemaining:{w:0}})));
// partial eviction then fail in w1, still succeeds w2? side effect check: victims only spliced on success
console.log('\nG fail w1 succeed w2', j(P({tagged:[{id:'T',duration:90,windows:['w1','w2']}],selected:[{id:'u1',duration:30,window:'w1',tagged:false},{id:'u2',duration:90,window:'w2',tagged:false}],windowRemaining:{w1:0,w2:0}})));
// prefer eviction in preferred window over free room in non-preferred window?
console.log('\nH free fallback window used before evicting in preferred', j(P({tagged:[{id:'T',duration:30,windows:['pref','other']}],selected:[{id:'u',duration:60,window:'pref',tagged:false}],windowRemaining:{pref:0,other:60}})));
// duplicate id tagged twice
console.log('\nI dup tagged', j(P({tagged:[{id:'T',duration:30,windows:['w']},{id:'T',duration:30,windows:['w']}],selected:[],windowRemaining:{w:60}})));
// purity
const inp={tagged:[{id:'T',duration:30,windows:['w']}],selected:[{id:'u',duration:60,window:'w',tagged:false}],windowRemaining:{w:0}};const s=j(inp);P(inp);console.log('\nJ pure', s===j(inp));
// unknown window key
console.log('\nK window not in remaining', j(P({tagged:[{id:'T',duration:30,windows:['ghost']}],selected:[{id:'u',duration:60,window:'ghost',tagged:false}],windowRemaining:{w:100}})));
