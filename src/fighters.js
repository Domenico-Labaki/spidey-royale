export const heroes=[
 {name:'Relay',role:'Momentum striker',color:'#ff4931',glow:'#80fffc',skill:'Overdrive',desc:'Chain lunges through nearby rivals and recharge on contact.',speed:1.1,power:1,hp:120,
 names:['Live wire','Switchback','Volt kick','Rail splitter','Rising current','Updraft','Arc flash','Signal flare','Red shift','Flash step','Corkscrew','High voltage','Power line','Blackout','Terminal velocity','Sonic boom']},
 {name:'Vesper',role:'Phase duelist',color:'#d3a3ff',glow:'#f598ff',skill:'Afterimage',desc:'Phase past your target, evade damage and strike from behind.',speed:1.26,power:.92,hp:108,
 names:['Foil','Split veil','Lunar arc','Feint','Skylark','Mistwalk','Encore','Half moon','Nightfall','Ghost step','Pirouette','Eclipse','Thread cut','Midnight','Starfall','Vanishing act']},
 {name:'Rift',role:'Abyss bruiser',color:'#26e2bd',glow:'#43ffd5',skill:'Maelstrom',desc:'Drag enemies into a shockwave and recover health per hit.',speed:.9,power:1.18,hp:145,
 names:['Clinch','Rip current','Breaker','Hull breach','Riptide','Undertow','Whitewater','Surge','Keelhaul','Reef rush','Hurricane','Depth charge','Dredge','Crush','Deep six','Tsunami']}
]
// Pattern, damage, vertical impulse, horizontal impulse, reach, attack type, explanation.
export const chains=[
 ['Z',9,2,2,12,1,'Close the gap and jab'],
 ['ZZ',11,3,2,13,2,'Cross into a second hit'],
 ['ZZZ',17,5,23,14,3,'Kick the target away'],
 ['ZX',15,7,6,15,2,'Break their guard'],
 ['X',13,21,1,13,4,'Launch and follow upward'],
 ['XZ',12,12,2,17,1,'Continue your aerial chase'],
 ['XZZ',13,8,2,18,2,'Suspend your rival'],
 ['XZX',19,17,12,18,3,'Lift with a spinning kick'],
 ['XZZX',28,-35,9,22,5,'Drive the target to the ground'],
 ['CZ',16,6,10,25,1,'Lunge out of a tether'],
 ['CZX',18,11,17,21,3,'Spin off the tether'],
 ['ZZX',18,23,3,16,4,'Launch after two strikes'],
 ['C',8,5,-12,36,6,'Pull an enemy close'],
 ['CX',19,16,3,22,4,'Tether into an uppercut'],
 ['ZXX',24,-29,14,19,5,'Finish with a diving blow'],
 ['ZZXZ',25,8,31,24,3,'Send a rival flying']
]
export function move(chain,key){
 const s=chain+key
 return chains.reduce((best,m)=>s.endsWith(m[0])&&(!best||m[0].length>best[0].length)?m:best,null)
}
export const buttons={W:1,S:2,A:4,D:8,Space:16,Shift:32,Z:64,X:128,C:256,E:512,Q:1024,F:2048,Ctrl:4096}
