import * as T from 'three'
import { SPECIMENS } from '../src/game/specimens.js'

const TAU = Math.PI * 2
const ivory = '#efdab0', ink = '#342d2a'
const paint = {
  forager: { belly:[234,222,168], flank:[144,161,83], back:[76,106,65], mark:[63,85,58], bars:[[.12,.60],[.22,.57],[.31,.61],[.47,.74],[.62,.65],[.74,.65]] },
  triceratops: { belly:[207,181,135], flank:[136,130,103], back:[96,93,76], mark:[98,83,64], bars:[[.16,.65],[.29,.71],[.38,.69],[.51,.60],[.58,.65]] },
  pteranodon: { belly:[248,224,175], flank:[197,133,81], back:[133,77,53], mark:[94,60,54], bars:[[.2,.56],[.28,.6],[.39,.66],[.68,.74]] },
  trex: { belly:[202,188,153], flank:[108,133,126], back:[62,80,85], mark:[49,59,64], bars:[[.08,.44],[.17,.54],[.26,.45],[.36,.63],[.42,.59],[.55,.56],[.63,.66],[.72,.60]] },
}

function eye(k, x, y, z, r) {
  for (const s of [1,-1]) {
    k.oval([x,y,s*z],[r*1.35,r,.42*r],'Skull',ink)
    k.oval([x+.12*r,y,s*(z+.28*r)],[.86*r,.76*r,.3*r],'Skull','#f0b857')
    k.oval([x+.33*r,y+.02*r,s*(z+.52*r)],[.34*r,.52*r,.14*r],'Skull','#201e23')
    k.oval([x+.41*r,y+.22*r,s*(z+.63*r)],[.11*r,.13*r,.07*r],'Skull','#fff7db')
  }
}

function core(k, positions) {
  for (const [name, parent, x, y] of positions) k.joint(name,parent,[x,y,0])
}

// Each leg has its own joints; broad padded toes for the quadruped, splayed toes for bipeds.
function leg(k, id, points, widths, color, pad = false) {
  const names = ['Hip','Knee','Hock','Foot'].map((name) => name + id)
  points.forEach((p,i) => k.joint(names[i],i ? names[i-1] : 'Pelvis',p))
  const rows = points.map((p,i) => [...p,widths[i],widths[i]*1.17,names[i]])
  k.loft('FieldMarks',rows,{ tint:color, sides:12, steps:3 })
  const [x,y,z] = points[3], toe = widths[3], foot = names[3]
  if (pad) k.oval([x+.65*toe,y,z],[toe*1.4,toe*.65,toe*1.1],foot,color)
  for (const s of [-1,0,1]) {
    const tip = pad ? 1.75*toe : (s ? 3.5 : 4.5)*toe
    k.filament([[x,y,z],[x+.48*tip,y*.68,z+s*toe*.72],[x+tip,.32*toe,z+s*toe*1.2]],
      [toe*.61,toe*.41,toe*.19],foot,pad ? '#a9997e' : '#aa9475')
    k.filament([[x+tip-.3*toe,.36*toe,z+s*toe*1.2],[x+tip+.6*toe,.19*toe,z+s*toe*1.34]],
      [toe*.28,.025],foot,pad ? '#716956' : ink)
  }
  return { names, points }
}

function walkPose(legs, stride, duty, lift, bounce, t) {
  const pose = { lift:bounce }
  legs.forEach(({names,points}, i) => {
    const phase = (t + (legs.length === 4 ? [0,.5,.68,.18][i] : i*.5)) % 1
    const swing = phase >= duty
    const u = swing ? (phase-duty)/(1-duty) : phase/duty
    const [hip,knee,hock,foot] = points
    const shift = stride*duty*(swing ? T.MathUtils.smoothstep(u,0,1)-.5 : .5-u)
    const dx = hock[0]-hip[0]+shift
    const dy = hock[1]-hip[1]-bounce+(swing ? lift*Math.sin(u*Math.PI)**1.4 : 0)
    const a = Math.atan2(knee[1]-hip[1],knee[0]-hip[0]), b = Math.atan2(hock[1]-knee[1],hock[0]-knee[0])
    const l1=Math.hypot(knee[0]-hip[0],knee[1]-hip[1]), l2=Math.hypot(hock[0]-knee[0],hock[1]-knee[1])
    const bend=Math.sign(Math.sin(b-a))*Math.acos(T.MathUtils.clamp((dx*dx+dy*dy-l1*l1-l2*l2)/(2*l1*l2),-1,1))
    const angle=Math.atan2(dy,dx)-Math.atan2(l2*Math.sin(bend),l1+l2*Math.cos(bend))
    const upper=T.MathUtils.radToDeg(angle-a), lower=T.MathUtils.radToDeg(bend-b+a)
    pose[names[0]]=[0,0,upper]
    pose[names[1]]=[0,0,lower]
    pose[names[2]]=[0,0,-upper-lower]
    pose[names[3]]=[0,0,swing ? -12*Math.sin(TAU*u) : 0]
  })
  return pose
}

function cargo(k) {
  const add = (mount,geo,color,at) => {
    const m = new T.Mesh(geo,new T.MeshStandardMaterial({color,roughness:.82}))
    m.position.set(...at); mount.add(m)
    return m
  }
  const food=k.socket('CargoFood','CargoSocket'), wood=k.socket('CargoWood','CargoSocket'), stone=k.socket('CargoStone','CargoSocket')
  for (const [x,y,z] of [[-1.6,1.3,-1.3],[1.5,1.4,-1.4],[0,1,1.3],[0,3.3,0]]) {
    add(food,new T.SphereGeometry(1.7,9,7),'#bd4937',[x,y,z])
  }
  for (const [y,z] of [[1,-1.2],[1,1.2],[2.9,0]]) {
    add(wood,new T.CylinderGeometry(1.25,1.45,7,8).rotateZ(Math.PI/2),'#97623b',[0,y,z])
  }
  add(wood,new T.TorusGeometry(2.45,.32,5,12).rotateY(Math.PI/2),'#d0b782',[-1.3,1.7,0])
  add(stone,new T.IcosahedronGeometry(3,0).scale(1.35,.72,.95),'#a6a6a0',[0,1.9,0])
}

function compy(k) {
  core(k,[['Pelvis',null,-2.5,10.6],['Breast','Pelvis',2.2,11.3],['Throat','Breast',5.1,13.2],
    ['Skull','Throat',8.4,18.3],['Mandible','Skull',9.3,17.4],['TailBase','Pelvis',-6,11.3],
    ['TailTip','TailBase',-14,13.3],['CargoSocket','Breast',-.1,14.7]])
  k.loft('PaintedHide',[[-20,14.2,0,.1,.1,'TailTip'],[-13,13.2,0,.75,.73,'TailTip'],
    [-6.4,11.4,0,1.85,1.7,'TailBase'],[-2.8,11,0,3.1,3.15,'Pelvis'],[1.4,11.1,0,3.15,3.7,'Breast'],
    [4.4,12.3,0,2,2.6,'Breast'],[5.6,14.4,0,1.15,1.55,'Throat'],[6.1,16.9,0,1,1.4,'Throat'],
    [8.4,18.5,0,1.7,1.9,'Skull'],[10.5,18.6,0,1.86,1.9,'Skull'],[12.4,18.15,0,1.13,.97,'Skull'],
    [15.1,18,0,.3,.31,'Skull']],{sides:16})
  k.loft('FieldMarks',[[9.3,17.35,0,1.2,.55,'Mandible'],[12,17.12,0,.98,.41,'Mandible'],
    [14.75,17.6,0,.21,.15,'Mandible']],{tint:'#e6d6a2',sides:9})
  eye(k,10.7,19.1,1.55,.77)
  const legs=[]
  for (const [s,n] of [[1,'L'],[-1,'R']]) {
    legs.push(leg(k,n,[[-2.5,10.6,s*2],[.4,6.6,s*2.35],[-2.65,3.65,s*2.5],[-1.35,.85,s*2.6]],
      [1.85,1.16,.59,.56],'#92945f'))
    k.joint('Palm'+n,'Breast',[3.8,11.3,s*2.35])
    k.filament([[3.8,11.3,s*2.35],[4.4,8.8,s*2.9],[6.5,9,s*3.65],[7.3,8.45,s*3.7]],
      [.81,.64,.38,.09],'Palm'+n,'#b3a574')
    k.filament([[-2.4,13.4,s*1.9],[-1.9,12.2,s*3.25],[-1.15,9.3,s*2.9]],
      [.31,.34,.29],'Breast','#655236')
  }
  k.append('CrestPigment',new T.SphereGeometry(1,14,8).scale(3.2,.82,2.75).translate(-.1,14.4,0),'Breast','#f1e7c7')
  cargo(k)
  return {
    legs,stride:23,duty:.36,lift:3.75,
    rest:(a,b)=>({Breast:[0,0,1.6*a],Throat:[0,6*b,3*a],Skull:[0,-2*a,2*b],TailBase:[0,4*b,1.6*a]}),
    move:(a)=>({Breast:[0,1.7*a,-5],Throat:[0,0,-5+2*a],TailBase:[0,8*a,2],PalmL:[0,0,9*a],PalmR:[0,0,-9*a]}),
    action:(s)=>({Breast:[0,0,-9*s],Throat:[0,0,-39*s],Skull:[0,0,-15*s],Mandible:[0,0,-13*s],
      PalmL:[0,0,-14*s],PalmR:[0,0,10*s],TailBase:[0,0,-8*s]}),
  }
}

function frill(k) {
  const zWidth=14, yHeight=10.4, segs=40, vertices=[12.1,24.4,0], indices=[], colors=['#b57b50']
  for (const [j,r] of [.56,.84,1].entries()) {
    for (let i=0;i<segs;i++) {
      const a=i*TAU/segs, scallop=r*(1+.055*Math.cos(10*a)), y=24.4+yHeight*scallop*Math.sin(a)
      vertices.push(12-.46*(y-24.4)-1.9*r*r,y,zWidth*scallop*Math.cos(a))
      colors.push(j===2 ? '#dec49a' : j===1 ? '#8b5e43' : '#bc8560')
      const b=1+j*segs+i, next=1+j*segs+(i+1)%segs
      if (!j) indices.push(0,b,next)
      else indices.push(b-segs,b,next,next,next-segs,b-segs)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3)); geo.setIndex(indices); geo.computeVertexNormals()
  k.append('FieldMarks',geo,'Skull',(i)=>colors[i])
  for (const s of [1,-1]) {
    k.oval([9.05,29.3,s*5.7],[.64,1.98,2.4],'Skull','#654a38')
    k.append('CrestPigment',new T.SphereGeometry(1,12,8).scale(.72,1.35,1.8).translate(9.49,29.5,s*5.7),'Skull','#ece2cd')
    k.oval([10.95,25.3,s*10],[.55,1.15,1.52],'Skull','#e3b880')
  }
}

function trike(k) {
  core(k,[['Pelvis',null,-9,16.3],['Breast','Pelvis',2.8,18.8],['Throat','Breast',9.7,17.7],
    ['Skull','Throat',13,17],['Mandible','Skull',15,14],['TailBase','Pelvis',-16,16],['TailTip','TailBase',-27,12.2]])
  k.loft('PaintedHide',[[-35,10.8,0,.1,.15,'TailTip'],[-26,12.3,0,2,1.7,'TailTip'],[-17,15.7,0,5.6,4.8,'TailBase'],
    [-11,17,0,9.1,8.0,'Pelvis'],[-4.8,17.9,0,10.3,9.2,'Pelvis'],[2.2,18.3,0,9.4,9.7,'Breast'],
    [7.6,17.4,0,7.7,8.1,'Breast'],[11,16.8,0,6.2,6,'Throat'],[15.5,16.6,0,6.6,6.3,'Skull'],
    [19.9,15.7,0,5.1,4.4,'Skull'],[23,14,0,3.5,2.9,'Skull'],[26,13.3,0,1.3,1.75,'Skull']],{sides:20,square:.85})
  frill(k)
  k.loft('FieldMarks',[[22.5,13.6,0,3.6,2.15,'Skull'],[25.7,13.45,0,2.65,1.95,'Skull'],
    [27.2,12.4,0,.55,1.62,'Skull'],[26.9,11.3,0,.15,.25,'Skull']],{tint:'#514638',sides:10,square:.72})
  k.loft('FieldMarks',[[16.5,13.6,0,4.4,1.4,'Mandible'],[22.3,11.7,0,2.85,1.4,'Mandible'],
    [25.9,11.5,0,.9,.52,'Mandible']],{tint:'#c4af8a',sides:12})
  eye(k,18,18.2,5.45,.94)
  for (const s of [1,-1]) {
    k.oval([17.1,19.6,s*4.85],[2.95,1.28,1.15],'Skull','#82775c')
    k.filament([[16.9,20.3,s*4.65],[19.4,22.5,s*5.45],[25,24.4,s*6.4],[31,25,s*6.65],[35.8,26.8,s*6.3]],
      [2.6,2.05,1.52,.83,.075],'Skull',ivory)
  }
  k.filament([[22.7,16.1,0],[24.8,19.25,0],[26.5,22.5,0]],[1.85,1.17,.085],'Skull',ivory)
  const legs=[]
  for (const [axle,x] of [['Front',6.9],['Rear',-10.5]]) for (const [s,n] of [[1,'L'],[-1,'R']]) {
    const front=axle==='Front'
    legs.push(leg(k,axle+n,[[x,15.5,s*6.2],[x+(front?-2.8:3.6),9.2,s*7.1],
      [x+(front?-.6:-.9),4.3,s*7.6],[x+.6,1.2,s*7.8]], [front?3.2:4.15,2.55,1.85,1.78],'#907f63',true))
  }
  return {legs,stride:17,duty:.58,lift:2.55,
    rest:(a,b)=>({Breast:[0,0,.85*a],Throat:[0,1.8*b,-2+2*a],Skull:[0,1.6*a,b],TailBase:[0,2.6*b,0]}),
    move:(a)=>({Breast:[1.6*a,0,-1.5],Throat:[0,1.8*a,-2.3*a],Skull:[0,1.1*a,a],TailBase:[0,4.5*a,1.4]}),
    action:(s,t)=>({Throat:[0,0,-14*s],Skull:[0,0,(t<.45?-14:12)*s],TailBase:[0,0,-4*s]}),
  }
}

function ptera(k) {
  core(k,[['Pelvis',null,-3,1],['Breast','Pelvis',2,2],['Throat','Breast',5.2,3],['Skull','Throat',9.7,5.85],['Mandible','Skull',10,4.1]])
  k.loft('PaintedHide',[[-13.2,.5,0,.15,.17,'Pelvis'],[-9,.75,0,1.9,1.75,'Pelvis'],
    [-4.6,1,0,3.55,3.0,'Pelvis'],[.7,1.9,0,4,3.35,'Breast'],[4.9,2.7,0,2.9,2.7,'Breast'],
    [7.4,3.9,0,1.35,1.55,'Throat'],[9.8,5.55,0,1.9,2.2,'Skull'],[12,5.8,0,2.35,2.45,'Skull'],
    [14.6,5.38,0,1.85,1.62,'Skull'],[16.2,5.2,0,.8,.93,'Skull']],{sides:14})
  k.loft('FieldMarks',[[14,5.1,0,2,1.43,'Skull'],[19.3,5.15,0,1.68,1.15,'Skull'],[25.9,5.62,0,.89,.76,'Skull'],
    [32,6.8,0,.07,.095,'Skull']],{tint:'#d7aa69',square:.74})
  k.loft('FieldMarks',[[10.1,4.1,0,1.32,.68,'Mandible'],[16.2,3.83,0,1.63,.5,'Mandible'],
    [24,4.6,0,.85,.39,'Mandible'],[30.8,6.03,0,.08,.08,'Mandible']],{tint:'#715643'})
  k.loft('CrestPigment',[[12,6.55,0,1.72,1.36,'Skull'],[8.6,8.8,0,1.4,1.8,'Skull'],[3.4,10.9,0,.94,1.19,'Skull'],
    [-3.6,13.2,0,.08,.13,'Skull']],{tint:'#e3dbc6',sides:12})
  eye(k,12.3,6.5,1.99,.78)
  for (const [s,n] of [[1,'L'],[-1,'R']]) {
    const shoulder='Shoulder'+n, elbow='Elbow'+n, wrist='Wrist'+n, tip='Finger'+n
    k.joint(shoulder,'Breast',[2,2.4,s*2.8]); k.joint(elbow,shoulder,[-2.5,3.9,s*12])
    k.joint(wrist,elbow,[5,5.55,s*22]); k.joint(tip,wrist,[1,4.3,s*31.5])
    const stations=[[2.5,2.7,2.6,13,'Breast'],[-.9,3.3,7.5,11,shoulder],[-2.5,3.9,12,10.4,elbow],
      [1.3,4.75,16,12.9,elbow],[5,5.55,22,15.5,wrist],[3.3,4.8,26.6,11,wrist],[1,4.3,31.5,8,tip],
      [-3.2,3.3,37,4.8,tip],[-10,1.95,42,.16,tip]]
    const pos=[], idx=[], weights=[], tones=[]
    for (let i=0;i<=(stations.length-1)*3;i++) {
      const j=Math.min(stations.length-2,Math.floor(i/3)), t=i/3-j, a=stations[j], b=stations[j+1]
      const at=(d)=>T.MathUtils.lerp(a[d],b[d],t)
      for (let col=0;col<=5;col++) {
        const q=col/5
        pos.push(at(0)-q*at(3),at(1)+1.55*Math.sin(Math.PI*q)-q*(1.9+.3*Math.cos(i*.5)),s*at(2))
        weights.push([a[4],b[4],t])
        tones.push(i>21||col===5?'#604843':col===0?'#ab7948':j===4&&col>=2?'#e1b779':col===3?'#ae7450':'#c8895c')
        if (i<(stations.length-1)*3 && col<5) {
          const v=i*6+col
          if (s>0) idx.push(v,v+1,v+6,v+1,v+7,v+6)
          else idx.push(v,v+6,v+1,v+1,v+6,v+7)
        }
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3)); g.setIndex(idx); g.computeVertexNormals()
    k.append('FieldMarks',g,(i)=>weights[i],(i)=>tones[i])
    k.loft('FieldMarks',stations.map(([x,y,z,,bone],i)=>[x,y,s*z,.99-i*.095,.85-i*.09,bone]),{sides:8,steps:2,tint:'#805e42'})
    for (let f=0;f<3;f++) k.filament([[4.8,5.65,s*(21.6+f*.42)],[6.5+f*.16,6.3,s*(21.1+f*.58)],[7.5+f*.15,5.85,s*(20.8+f*.6)]],
      [.3,.24,.055],wrist,ink)
    k.filament([[-6.3,-.25,s*2.4],[-9,-1.55,s*3.8],[-13,-1.9,s*5.3],[-15,-1.7,s*6.4]],
      [1.3,.92,.4,.12],'Pelvis','#a17955')
  }
  function wings(t,amp) {
    const pose={}, a=Math.sin(TAU*t), b=Math.sin(TAU*t-.75)
    for (const [s,n] of [[1,'L'],[-1,'R']]) {
      pose['Shoulder'+n]=[-s*(4+amp*a),0,0]
      pose['Elbow'+n]=[s*amp*.25*b,s*amp*.14*b,0]
      pose['Wrist'+n]=[-s*amp*.44*b,0,0]
      pose['Finger'+n]=[s*amp*.25*Math.cos(TAU*t),0,0]
    }
    return pose
  }
  return {stride:60,
    rest:(a,b,t)=>({...wings(t,4),lift:1.6*a,Throat:[0,2*b,a],Skull:[0,2*a,0]}),
    move:(a,b,t)=>({...wings(t,25),lift:2.1*b,Breast:[0,0,-2.2*a],Throat:[0,0,2*a]}),
    action:(s)=>({Breast:[0,0,-15*s],Throat:[0,0,-8*s],Mandible:[0,0,-14*s],WristL:[13*s,18*s,0],WristR:[-13*s,-18*s,0]}),
  }
}

function rex(k) {
  core(k,[['Pelvis',null,-7,22.5],['Breast','Pelvis',2.5,24.1],['Throat','Breast',10.3,29],
    ['Skull','Throat',15.8,33],['Mandible','Skull',16.2,30.1],['TailBase','Pelvis',-13.7,23.6],
    ['TailMid','TailBase',-25.5,25.4],['TailTip','TailMid',-38,25.6]])
  k.loft('PaintedHide',[[-46,24.2,0,.18,.22,'TailTip'],[-37,25.6,0,1.45,1.7,'TailTip'],[-27,25.6,0,2.75,3.0,'TailMid'],
    [-17.2,24.2,0,5.1,5.2,'TailBase'],[-8.2,23.5,0,8.1,8.2,'Pelvis'],[-2.8,23.2,0,8.6,9.3,'Pelvis'],
    [3.9,24.4,0,7.6,8.5,'Breast'],[8.5,27.2,0,5.2,6.25,'Throat'],[12.5,31.2,0,5.45,6.4,'Throat'],
    [16.4,33.2,0,6.0,6.55,'Skull'],[20.3,34.4,0,6.25,6.3,'Skull'],[24.7,34.2,0,5.45,5.1,'Skull'],
    [28,33.55,0,4.85,4.4,'Skull'],[32.6,33.55,0,4.6,4.1,'Skull'],[35.3,33.1,0,3.25,3.45,'Skull'],
    [36.05,33.15,0,1.75,2.25,'Skull']],{sides:22,square:.68})
  k.loft('FieldMarks',[[15.5,29.9,0,4.1,2.9,'Mandible'],[20,28.4,0,5.0,2.4,'Mandible'],
    [26,27.97,0,4.25,1.6,'Mandible'],[32.2,28.5,0,3.85,1.44,'Mandible'],[35.2,29.2,0,2.1,.79,'Mandible']],{tint:'#baab8a',sides:18,square:.72})
  eye(k,22.1,36.1,5.8,1.31)
  const legs=[]
  for (const [s,n] of [[1,'L'],[-1,'R']]) {
    k.oval([20.9,37.65,s*5.25],[3.45,1.34,1.27],'Skull','#63736a')
    k.oval([32.5,35.35,s*4.25],[1.1,.58,.35],'Skull',ink)
    for (let i=0;i<9;i++) {
      const x=22.2+i*1.34,z=s*(4.4-i*.106),y=30-.35*Math.sin(i*.48)
      k.filament([[x,y,z],[x-.2,y-.8,z],[x-.62,y-(i%3===0?2.12:1.55),z*.97]],[.44,.32,.035],'Skull',ivory)
    }
    legs.push(leg(k,n,[[-7.6,22.5,s*5.7],[-2.65,13.7,s*6.1],[-8.4,6.4,s*6.6],[-5.8,1.65,s*6.9]],
      [4.85,3.25,1.92,1.38],'#758177'))
    k.joint('Arm'+n,'Breast',[7.6,22.1,s*5.3])
    k.filament([[7.6,22.1,s*5.3],[8,18.4,s*6.6],[10.9,18.2,s*7.3]],[1.27,.85,.59],'Arm'+n,'#899482')
    for(const f of [-1,1]) k.filament([[10.7,18.2,s*7.25],[11.9,17.7,s*(7.3+f*.4)],[12.15,16.8,s*(7.45+f*.5)]],[.37,.28,.05],'Arm'+n,ink)
    k.append('CrestPigment',new T.SphereGeometry(1,14,8).scale(3.2,1.2,.5).rotateZ(-.35).translate(12.1,33.5,s*5.22),'Throat','#ecd8ae')
    for (let i=0;i<4;i++) k.oval([-10+i*3.7,30.1+i*.35,s*2.3],[1.24,.75,.98],i<2?'Pelvis':'Breast','#596563')
  }
  return {legs,stride:30,duty:.47,lift:4.8,
    rest:(a,b)=>({Breast:[.6*b,0,1.25*a],Throat:[0,1.6*b,a],Mandible:[0,0,-2-2*a],TailBase:[0,2.8*b,.8*a]}),
    move:(a)=>({Breast:[1.8*a,1.6*a,-2.6],Throat:[0,0,-2.4*a],Skull:[0,0,1.7*a],TailBase:[0,5.5*a,1.2]}),
    action:(s,t)=>({lift:3.2*Math.sin(t*TAU)*s,Breast:[0,0,(t<.4?9:-12)*s],Throat:[0,0,-12*s],
      Mandible:[0,0,-30*Math.sin(Math.PI*Math.min(1,t/.78))**2],TailBase:[0,0,-8*s],HipL:[0,0,10*s],KneeL:[0,0,-12*s]}),
  }
}

export function sculptAnimal(type,k) {
  const d={forager:compy,triceratops:trike,pteranodon:ptera,trex:rex}[type](k)
  const [rest,move,act]=SPECIMENS[type].clips
  const idle=k.clip(rest,type==='trex'?3.6:2.65,(t)=>d.rest(Math.sin(t*TAU),Math.sin(t*TAU+.9),t),24)
  const gait=k.clip(move,({forager:.42,triceratops:1.05,pteranodon:.8,trex:.96})[type],(t)=>({
    ...(d.legs ? walkPose(d.legs,d.stride,d.duty,d.lift,.34-.68*Math.cos(t*TAU*2),t):{}),
    ...d.move(Math.sin(t*TAU),Math.sin(t*TAU-.4),t),
  }),32)
  const action=k.clip(act,({forager:.72,triceratops:.62,pteranodon:.55,trex:.88})[type],
    (t)=>d.action(Math.sin(Math.PI*t)**2,t),20)
  return {stride:d.stride, animations:[idle,gait,action], pigment:paint[type]}
}
