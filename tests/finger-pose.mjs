import assert from "node:assert/strict";
import { waitingVector, fingerBend } from "../modules/true-eldritch-horror-entities/scripts/finger-pose.mjs";
for(const length of [30,80,160,400,1000]){
 const v=waitingVector({x:length,y:0},100); assert(v.x>0 && v.x<=Math.min(length*0.53,115)+1e-8);
 assert(fingerBend("watch",v.x,100,0,1450,1580)>0);
 assert(fingerBend("capture",v.x,100,0,1450,1580)>0);
 assert(fingerBend("capture",length,100,1580,1450,1580)===0);
 assert(fingerBend("grip",length,100,0,1450,1580)===0);
}
const diagonal=waitingVector({x:100,y:100},100);assert(diagonal.x===diagonal.y);
assert.deepEqual(waitingVector({x:0,y:0},100),{x:0,y:0});
console.log("PASS: waiting remains compact and curled, aims in target direction, uncoils at contact only");
