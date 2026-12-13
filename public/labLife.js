import { restroom } from './toiletQueue.js';
import { SNACK_TABLE_TOP, SNACK_STOOLS } from './labLayout.js';

export function createLabLife(k) {
  snacks(k); toilet(k); gym(k); storage(k);
}

function snacks(k){
  const {box,cyl,rod,ring,crate,cup,screen}=k;
  // The original snack arrival point (0, 0, 4) keeps a clear front apron.
  box('dark',[0,1.16,1.6],[5.13,.19,2.66],[0,0,0],true);
  const top = SNACK_TABLE_TOP;
  box('paper',[top.x,top.y,top.z],[top.width,top.height,top.depth],[0,0,0],true);
  box('steel',[0,1.299,3],[5.28,.055,.055]);
  box('steel',[2.64,1.29,1.6],[.05,.11,2.79]);
  for(const x of [-2.29,2.29])for(const z of [.55,2.65]){
    box('dark',[x,.6,z],[.115,1.2,.115]);box('rubber',[x,.045,z],[.21,.09,.21]);
  }
  box('edge',[0,.31,1.65],[4.55,.09,2.08]);
  rod('steel',[-2.27,.7,.57],[2.27,.7,.57],.04);
  for(const [x,z,w,h] of [[-1.45,1.1,.91,.68],[-.35,1.0,.95,.7],[.81,1.08,.91,.59],[1.78,1.46,.55,.61]])crate(x,.37,z,w,h,.81);
  crate(-1.27,1.34,.96,1.1,.71,.79);crate(-1.32,2.05,.96,1.04,.48,.76);
  crate(-.21,1.34,1.07,.83,.51,.69);
  box('paper',[-1.27,1.65,1.365],[.46,.18,.012]);
  // A compact espresso machine, with spout, tray and cup.
  // The cover must sit OUTSIDE the black body on every visible face. Their
  // fronts previously both ended at z=1.25, causing depth-buffer fighting.
  box('dark',[1.31,1.85,.85],[.9,1,.8],[0,0,0],true);
  box('steel',[1.31,2.18,.85],[.95,.56,.86],[0,0,0],true);
  box('edge',[1.31,1.38,1.10],[.98,.07,1.32]);
  box('rubber',[1.31,1.43,1.46],[.81,.035,.54]);
  for(let i=0;i<6;i++)box('steel',[1.03+i*.105,1.452,1.46],[.025,.012,.46]);
  rod('dark',[1.31,1.99,1.26],[1.31,1.99,1.52],.07);
  rod('steel',[1.31,1.99,1.5],[1.31,1.93,1.5],.044);
  rod('steel',[1.63,1.87,1.32],[1.75,1.62,1.4],.025);
  cyl('led',[1.08,2.15,1.30],.035,.03,[Math.PI/2,0,0]);
  cyl('dark',[1.49,2.15,1.305],.058,.04,[Math.PI/2,0,0]);
  ring('ceramic',[1.31,1.76,1.5],.134,[-Math.PI/2,0,0]);
  ring('ceramic',[1.46,1.63,1.5],.095,[0,Math.PI/2,0]);
  cup(-1.91,1.34,2.37);cup(1.92,1.34,2.61);
  for(const [x,z,mat,ry] of [[-1.02,2.36,'red',.15],[-.12,2.08,'blue',-.1],[.68,2.45,'ochre',.2]]){
    box(mat,[x,1.4,z],[.53,.12,.36],[0,ry,0]);
    box('paper',[x,1.468,z],[.33,.016,.27],[0,ry,0]);
    for(const dx of [-.25,.25])box('steel',[x+dx,1.41,z],[.02,.055,.34]);
  }
  cyl('ochre',[-.15,1.49,2.69],.2,.27);cyl('paper',[-.15,1.64,2.69],.2,.035);
  for(const [x,z,mat] of [[2.06,.6,'green'],[-2.02,1.61,'edge']]){
    cyl(mat,[x,1.53,z],.115,.39);cyl('steel',[x,1.733,z],.114,.02);
    ring('dark',[x,1.75,z],.032,[-Math.PI/2,0,0]);
  }
  screen(7,[-.18,1.61,1.424],[.64,.31]);
  for(const {x,z,radius} of SNACK_STOOLS){
    cyl('dark',[x,.63,z],radius,.08);cyl('ochre',[x,.71,z],radius-.01,.1);
    cyl('edge',[x,.34,z],.055,.6);
    ring('steel',[x,.26,z],.28,[-Math.PI/2,0,0]);
    for(let i=0;i<3;i++){
      const a=i*Math.PI*2/3;rod('edge',[x,.4,z],[x+Math.cos(a)*.28,.06,z+Math.sin(a)*.28],.025);
    }
  }
  box('paper',[-1.71,.035,2.28],[.38,.014,.26],[0,.4,0]);
  box('red',[1.56,.032,2.39],[.28,.017,.17],[0,-.7,0]);
}

function toilet(k){
  const {box,cyl,rod,screen,pad}=k;
  const {trackStart:z,leafWidth:w} = restroom;
  box('edge',[9.93,.025,8.03],[3.43,.07,4.30]);
  box('wall',[9.93,1.87,5.88],[3.57,3.7,.16],[0,0,0],true);
  box('wall',[8.18,1.96,6.12],[.14,3.88,.51]);
  box('wall',[8.18,1.96,z+2.5*w],[.14,3.88,w]);
  box('dark',[8.18,3.87,z+w],[.19,.21,2*w+.2]);
  for(const post of [z,z+2*w])box('steel',[8.18,1.93,post],[.2,3.83,.105]);
  box('dark',[9.93,3.77,5.88],[3.68,.18,.27]);
  box('dark',[8.18,3.94,z+2.5*w],[.28,.18,w+.07]);
  box('dark',[9.85,3.16,5.999],[1.75,.79,.06]);
  screen(5,[9.85,3.16,6.04],[1.57,.66]);
  box('cyan',[10.96,3.35,6.04],[.48,.12,.048]);
  pad('pool',[10.4,2.45,6.012],[3,2.5],[0,0,0]);
  pad('pool',[10,.083,7.55],[3.2,3.4]);
  const {bowl} = restroom;
  box('ceramic',[bowl.x,.97,6.39],[.82,.87,.37]);
  box('steel',[9.11,1.423,6.39],[.75,.024,.31]);
  cyl('ceramic',[9.11,.37,6.96],.26,.63);
  k.ball('ceramic',[9.11,.69,6.96],[.9,.45,1.15]);
  cyl('ceramic',[bowl.x,.897,bowl.z],.37,.055,[0,0,0],true);
  cyl('dark',[bowl.x,.925,bowl.z],.276,.013,[0,0,0],true);
  cyl('blue',[bowl.x,.933,bowl.z],.222,.006,[0,0,0],true);
  cyl('steel',[9.35,1.428,6.39],.06,.024);
  rod('steel',[8.32,.98,6.91],[8.58,.98,6.91],.025);
  cyl('paper',[8.56,.98,6.91],.12,.24,[0,0,Math.PI/2]);
  box('paper',[8.61,.86,7.04],[.18,.24,.016]);
  box('edge',[10.81,.74,6.38],[.79,.31,.61]);
  box('ceramic',[10.81,.925,6.38],[.85,.09,.64]);
  box('dark',[10.81,.976,6.37],[.48,.014,.36]);
  rod('steel',[10.83,.98,6.13],[10.83,1.23,6.13],.022);
  rod('steel',[10.83,1.23,6.13],[10.83,1.23,6.3],.022);
  box('dark',[10.83,1.87,6.006],[.9,1.17,.06]);
  box('steel',[10.83,1.87,6.044],[.77,1.03,.018]);
}

function gym(k){
  const {box,cyl,ring}=k;
  box('rubber',[-5.5,.024,7],[2.16,.049,3.16]);
  box('blue',[-5.5,.054,7],[2.04,.022,3.02]);
  for(let z=5.57;z<8.5;z+=.13)box('edge',[-5.5,.068,z],[1.88,.008,.009]);
  for(const [x,z] of [[-6.8,8.05],[-6.93,7.4]]){
    cyl('steel',[x,.2,z],.047,.72,[0,0,Math.PI/2]);
    for(const dx of [-.3,.3]){
      cyl('dark',[x+dx,.2,z],.18,.14,[0,0,Math.PI/2]);
      cyl('edge',[x+dx*1.22,.2,z],.12,.027,[0,0,Math.PI/2]);
    }
  }
  cyl('steel',[-4.24,.26,7.94],.115,.49);cyl('dark',[-4.24,.52,7.94],.094,.05);
  ring('dark',[-4.24,.58,7.94],.04,[0,0,0]);
  box('paper',[-4.18,.07,6.98],[.51,.06,.79]);
}

function storage(k){
  const {box,cyl,rod,ring,crate}=k;
  for(const y of [.16,1.05,1.95,2.85])box('edge',[-3.87,y,-7.17],[2.22,.075,1.03]);
  for(const x of [-4.89,-2.84])for(const z of [-7.62,-6.74])box('dark',[x,1.45,z],[.07,2.91,.07]);
  crate(-4.39,.21,-7.1,.72,.64,.72);crate(-3.44,.21,-7.1,.72,.65,.72);
  for(const x of [-4.45,-3.8,-3.16]){
    box('blue',[x,1.33,-7.14],[.53,.47,.66]);box('paper',[x,1.36,-6.798],[.26,.12,.016]);
  }
  crate(-4.24,1.99,-7.15,1.03,.6,.71);crate(-3.22,1.99,-7.15,.66,.45,.71);
  box('dark',[6.41,.56,10.12],[2.78,1.07,1.23],[0,0,0],true);
  box('steel',[6.39,1.16,10.12],[2.92,.12,1.42]);
  for(const x of [5.57,6.45,7.32]){
    box('edge',[x,.58,10.761],[.81,.88,.035]);
    rod('steel',[x-.22,.84,10.8],[x+.22,.84,10.8],.021);
  }
  cyl('steel',[5.75,1.47,10.13],.21,.57,[0,0,Math.PI/2]);
  ring('dark',[6.05,1.47,10.13],.16,[0,Math.PI/2,0]);
  box('ochre',[7.05,1.43,10.12],[.66,.45,.47]);
  rod('dark',[6.89,1.72,10.12],[7.2,1.72,10.12],.03);
  rod('steel',[6.36,1.245,10.38],[6.69,1.245,10.28],.027);
  ring('steel',[6.3,1.245,10.42],.09,[-Math.PI/2,0,0]);
  crate(-3.05,0,10.63,1.1,.79,.94);crate(-3.05,.79,10.63,.9,.49,.84);crate(-1.85,0,10.78,.79,.52,.74);
  cyl('red',[-11.53,.54,-.94],.17,.92);cyl('dark',[-11.53,1.04,-.94],.09,.12);
  box('paper',[-11.35,.54,-.94],[.018,.3,.21]);
  k.hose('rubber',[[-11.53,1.07,-.94],[-11.29,1.05,-.94],[-11.24,.32,-.94]],.025);
}
