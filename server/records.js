import {neon} from '@neondatabase/serverless'
const sql=process.env.DATABASE_URL?neon(process.env.DATABASE_URL):null
let ready,cache=[],expires=0
const init=()=>ready??=sql`CREATE TABLE IF NOT EXISTS sr_scores (
 guest uuid primary key, name varchar(16) NOT NULL, wins integer NOT NULL DEFAULT 0,
 kills integer NOT NULL DEFAULT 0, played integer NOT NULL DEFAULT 0)`.catch(e=>{ready=null;throw e})
export async function record(players,winner){
 if(!sql)return
 await init()
 await sql.transaction(players.map(({guest,name,kills,id})=>sql`
 INSERT INTO sr_scores (guest,name,wins,kills,played) VALUES (${guest},${name},${Number(id===winner)},${kills},1)
 ON CONFLICT (guest) DO UPDATE SET name=excluded.name,wins=sr_scores.wins+excluded.wins,
 kills=sr_scores.kills+excluded.kills,played=sr_scores.played+1`))
 expires=0
}
export async function leaders(){
 if(!sql)return null
 if(Date.now()<expires)return cache
 await init()
 cache=await sql`SELECT name, wins, kills, played FROM sr_scores ORDER BY wins DESC, kills DESC, played ASC LIMIT 20`
 expires=Date.now()+120000
 return cache
}
