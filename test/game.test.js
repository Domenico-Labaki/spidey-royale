import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Arena,dist,integrate} from '../src/sim.js'
import {chains,move,heroes} from '../src/fighters.js'
import {encode,decode} from '../src/wire.js'
const players=[{name:'One',k:0},{name:'Two',k:1}]
for(const fill of [true,false])test('two humans with bot fill '+fill,()=>{
 const game=new Arena(players,'royale',11,fill),replica=new Arena(players,'royale',11,fill)
 assert.equal(game.actors.filter(a=>!a.hench).length,fill?10:2)
 assert.equal(game.actors.filter(a=>a.hench).length,15)
 const prev=new Map()
 for(let i=0;i<300;i++){
 game.step([{mask:17,yaw:0}])
 if(i%3===2){decode(encode(game,0,prev).slice().buffer,replica,0);assert.ok(dist(game.actors[0],replica.actors[0])<.05)}
 }
})
test('all combos resolve and have distinct fighter titles',()=>{
 for(const [seq] of chains)assert.equal(move(seq.slice(0,-1),seq.at(-1))[0],seq)
 for(const h of heroes)assert.equal(new Set(h.names).size,chains.length)
})
test('tether, build speed and release',()=>{
 const p=new Arena(players).actors[0]
 for(let i=0;i<23;i++)integrate(p,{mask:17,yaw:0})
 assert.ok(p.rope&&p.z<150)
 integrate(p,{mask:1,yaw:0});assert.ok(!p.rope&&p.vy>0)
})
test('bandits can join a human without becoming win contenders',()=>{
 const g=new Arena(players,'royale',4,false)
 g.step([{mask:512,yaw:0}]);assert.equal(g.actors[2].owner,0)
 g.actors[1].hp=0;g.step();assert.ok(g.done);assert.equal(g.winner,0)
})
