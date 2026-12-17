const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
const dir=process.argv[2], dest='src/idlearmy/trial/original/';
fs.mkdirSync(dest,{recursive:true});
(async()=>{
const b=await chromium.launch({channel:'msedge',args:['--allow-file-access-from-files','--disable-webgl']});
try{
const p=await b.newPage();
p.on('pageerror',e=>console.log(e.message));
await p.goto(require('url').pathToFileURL(path.join(dir,'index.html')).href);
await p.waitForFunction(()=>window.__prototype?.library().ready,null,{timeout:8000});
const fixtures=JSON.parse(fs.readFileSync(path.join(dir,'fixtures_v05.json'))).fixtures;
for(const map of ['M01','M02','M03']){
const fixture=fixtures.find(f=>f.id===map+'-L-default');
const result=await p.evaluate(id=>{
Object.assign(state,{map:id,preset:'L',preview:true});
renderArmy=()=>{};
rebuild();
canvas.width=2400;canvas.height=Math.round(2400*sn);
Object.assign(state.cam,{x:0,z:0,zoom:canvas.height/240});
softwareDraw(canvas.width,canvas.height);
return {sn,hills:worldTerrain().hills,data:canvas.toDataURL('image/webp',.95)};
},map);
console.log(map,result.sn,result.hills.length);
if(JSON.stringify(result.hills.map(h=>h.x))!==JSON.stringify(fixture.terrain.hills.map(h=>h.x)))throw Error('geometry mismatch');
fs.writeFileSync(dest+map+'.webp',Buffer.from(result.data.split(',')[1],'base64'));
fs.writeFileSync(dest+map+'.json',JSON.stringify(fixture.terrain,null,2));
}
}finally{await b.close()}
})();
