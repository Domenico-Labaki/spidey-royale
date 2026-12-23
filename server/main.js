import {createServer} from 'node:http'
import {randomInt} from 'node:crypto'
import {WebSocketServer} from 'ws'
import {Arena} from '../src/sim.js'
import {encode} from '../src/wire.js'
import {record,leaders} from './records.js'
const rooms=new Map(),maxRooms=Number(process.env.MAX_ROOMS||2)
const origins=(process.env.ORIGINS||'http://localhost:5173,http://127.0.0.1:5173,https://domenico-labaki.github.io').split(',')
let bytes=0
const http=createServer(async(req,res)=>{
 const origin=req.headers.origin
 if(origins.includes(origin))res.setHeader('Access-Control-Allow-Origin',origin)
 res.setHeader('Content-Type','application/json')
 if(req.url==='/health')res.end(JSON.stringify({ok:true,rooms:rooms.size,database:!!process.env.DATABASE_URL,bytesSinceBoot:bytes}))
 else if(req.url==='/leaders'&&origins.includes(origin)){
  try{res.end(JSON.stringify(await leaders()))}catch{res.writeHead(503).end('null')}
 }else res.writeHead(404).end('{}')
})
const wss=new WebSocketServer({noServer:true,maxPayload:512,perMessageDeflate:false})
http.on('upgrade',(req,socket,head)=>{
 if(req.url!=='/play'||!origins.includes(req.headers.origin)||wss.clients.size>=maxRooms*10+4)return socket.destroy()
 wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws))
})
function send(ws,data){
 if(ws.readyState!==1||ws.bufferedAmount>24000)return
 const msg=typeof data==='object'&&!(data instanceof Uint8Array)?JSON.stringify(data):data
 bytes+=Buffer.byteLength(msg)+4;ws.send(msg)
}
const code=()=>Array.from({length:5},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('')
function broadcast(room,msg){for(const c of room.clients)send(c.ws,msg)}
function lobby(r){
 if(r.quick&&r.clients.length<2)r.deadline=0
 if(r.quick&&r.clients.length>=2&&!r.deadline)r.deadline=Date.now()+12000
 r.clients.forEach((c,i)=>send(c.ws,{type:'lobby',host:i===0,fill:r.fill,code:r.code,quick:r.quick,names:r.clients.map(c=>c.name),startIn:r.quick&&r.deadline?Math.max(0,Math.ceil((r.deadline-Date.now())/1000)):0}))
}
function launch(r){
 if(r.game||r.clients.length<2)return
 const users=r.clients.map(({name,k})=>({name,k})),seed=randomInt(1e8)
 r.game=new Arena(users,'royale',seed,r.fill)
 r.clients.forEach((c,i)=>{c.id=i;send(c.ws,{type:'start',seed,users,id:i,fill:r.fill})})
}
wss.on('connection',ws=>{
 let c,r,count=0,now=Date.now()
 ws.on('error',()=>ws.terminate())
 const stop=reason=>ws.close(4000,reason)
 const timeout=setTimeout(()=>{if(!c)stop('Join timed out')},12000)
 ws.on('message',(buf,binary)=>{
  if(Date.now()-now>=1000){now=Date.now();count=0}
  if(++count>60)return stop('Too many messages')
  if(binary){
   if(!r?.game||buf.length!==6)return
   c.input.mask=buf.readUInt16LE(0)&8191;c.input.tap|=buf.readUInt16LE(2)&8191
   c.input.yaw=Math.max(-Math.PI,Math.min(Math.PI,buf.readInt16LE(4)/1000));c.last=Date.now()
   return
  }
  let m
  try{m=JSON.parse(buf.toString())}catch{return stop('Invalid request')}
  if(c){
 if(m?.type==='fill'&&!r.game&&!r.quick&&r.clients[0]===c){r.fill=!!m.fill;lobby(r)}
 if(m?.type==='launch'&&r.clients[0]===c)launch(r);return}
  if(!['quick','create','join'].includes(m?.type)||!/^([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/i.test(m.guest))return stop('Invalid guest')
  if(m.type==='join'){
   r=rooms.get(m.code)
   if(!r||r.game||r.clients.length>=10)return stop('Room closed, full or missing')
  }else{
   if(m.type==='quick')r=[...rooms.values()].find(a=>a.quick&&!a.game&&a.fill===(m.fill!==false))
   if(!r){
    if(rooms.size>=maxRooms)return stop('City full. Try another round shortly.')
    let key=code();while(rooms.has(key))key=code()
    r={code:key,clients:[],quick:m.type==='quick',fill:m.fill!==false,created:Date.now(),deadline:m.type==='quick'?0:Date.now()+300000}
    rooms.set(key,r)
   }
  }
  if(r.clients.some(a=>a.guest===m.guest))return stop('You are already in this room')
  c={ws,name:String(m.name||'Guest').replace(/[^\p{L}\p{N}_ .-]/gu,'').slice(0,16).trim()||'Guest',guest:m.guest,k:[0,1,2].includes(m.k)?m.k:0,input:{mask:0,tap:0,yaw:0},prev:new Map(),last:Date.now()}
  r.clients.push(c);lobby(r)
  if(r.clients.length===10)launch(r)
 })
 ws.on('close',()=>{
  clearTimeout(timeout)
  if(!c)return
  if(r.game){const a=r.game.actors[c.id];a.hp=0;for(const b of r.game.actors)if(b.owner===c.id)b.owner=-1}
  r.clients=r.clients.filter(a=>a!==c)
  if(!r.clients.length&&rooms.get(r.code)===r)rooms.delete(r.code)
  else if(!r.game)lobby(r)
 })
})
let ticks=0
setInterval(()=>{
 ticks++
 for(const r of rooms.values()){
  const g=r.game
  if(!g){
   if(!r.deadline&&Date.now()-r.created>300000){for(const c of r.clients)c.ws.close(4000,'Queue expired')}else if(r.deadline&&Date.now()>=r.deadline){
    if(r.quick)launch(r)
    else for(const c of r.clients)c.ws.close(4000,'Lobby expired')
   }else if(ticks%30===0&&r.quick&&r.deadline)lobby(r)
   continue
  }
  if(g.done)continue
  const inputs=[]
  for(const c of r.clients){
   if(Date.now()-c.last>45000)c.ws.terminate()
   inputs[c.id]=c.input
  }
  g.step(inputs)
  for(const c of r.clients){
   c.input.tap=0
   if(g.tick%3===0||g.done)send(c.ws,encode(g,c.id,c.prev))
   const events=g.events.filter(e=>e.a===c.id||e.b===c.id||e.type==='ko'&&!g.actors[e.b].hench)
   if(events.length)send(c.ws,{type:'events',events})
  }
  if(g.done){
   broadcast(r,{type:'end',winner:g.winner})
   rooms.delete(r.code)
   const rows=r.clients.map(c=>({guest:c.guest,name:c.name,id:c.id,kills:g.actors[c.id].kills}))
   if(g.tick>900)record(rows,g.winner).catch(()=>console.error('Score save unavailable'))
   for(const c of r.clients)c.ws.close(1000)
  }
 }
},1000/30)
http.listen(Number(process.env.PORT||8787) ,process.env.RENDER?'0.0.0.0':'127.0.0.1',()=>console.log('Arena listening on',http.address().port))
