import {it,expect,vi,afterEach} from "vitest";
import {compareHeard,differences,referenceFor,reviewFlags,risk,verdict,wav64} from "@/lib/audio/listening";
import {chooseTargets} from "@/lib/audio/autoDirector";
import {POST} from "@/app/api/voice-review/route";
import {isOpen} from "@/proxy";
const r={transcript:"আম্মা এল।",voice:"unclear" as const,delivery:"fits" as const,reason:"স্বাভাবিক"};
const base={...r,compared:false,diff:[]};
const audio=wav64(new Float32Array(1200));
const req=(data:unknown,key="dummy-local-no-credentials")=>new Request("https://localhost/",{method:"POST",headers:{"x-openrouter-key":key},body:JSON.stringify(data)});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it("compares the spoken text including missing, extra and changed words",()=>{
 expect(differences("রাত ১১টায়, মা।","রাত এগারোটায় মা!")).toEqual([]);
 expect(differences("আমার আম্মাকে একটু দেখব রে","আমার আম্মাকে দেখব রে।")).toEqual(["− একটু"]);
 expect(differences("মা মা","মা মা মা")).toEqual(["+ মা"]);
 expect(differences("কাল সকালে","আজ সকালে")).toEqual(["কাল → আজ"]);
 expect(()=>verdict({...r,delivery:"unknown"})).toThrow();
 expect(reviewFlags({...base,voice:"changed"})).toEqual([]);
 expect(reviewFlags({...base,compared:true,voice:"changed"})).toContain("Voice may differ");
 expect(risk({...base,delivery:"wrong"})).toBeGreaterThan(risk(base));
});
it("compares only a recurring cast member against a usable clip",()=>{
 const a={level:-20,pitch:122,expressive:false,clipped:false,silence:0,group:"a"};
 const rows=[a,{...a,group:"b"},a];
 const clips=rows.map(()=>new Float32Array(240000));
 expect(referenceFor(1,rows,clips)).toBeUndefined();
 expect(referenceFor(2,rows,clips)?.buffer).toBe(clips[0].buffer);
 expect(referenceFor(2,rows,clips)?.length).toBe(144000);
 const list=rows.map((_,i)=>({speaker:"narrator",text:"এক",segIds:[i],pauseAfterMs:0}));
 expect(chooseTargets(list,{0:"hurt"},rows,[base,{...base,diff:["x","y"]},{...base,delivery:"wrong"}])).toEqual([2,1]);
});
it("rejects bad input without sending audio and keeps unavailable reviews explicit",async()=>{
 expect(isOpen("/api/voice-review")).toBe("api");
 expect((await POST(req({},"bad"))).status).toBe(401);
 expect((await POST(req({moods:["tease"],audio:"garbage"}))).status).toBe(400);
 expect((await POST(req({moods:["untrusted"],audio}))).status).toBe(400);
 vi.stubEnv("OPENROUTER_BASE_URL","http://localhost:3998");
 vi.stubGlobal("fetch",vi.fn(async()=>Response.json({data:[]})));
 expect((await POST(req({moods:["hurt"],audio}))).status).toBe(503);
});
it("uses live audio-capable models, sends no expected text, validates output",async()=>{
 vi.stubEnv("OPENROUTER_BASE_URL","http://localhost:3997");
 const mock=vi.fn(async(url:string,opts:RequestInit)=>{
  if(url.endsWith("/models"))return Response.json({data:[{id:"google/gemini-2.5-flash-lite",architecture:{input_modalities:["text","audio"],output_modalities:["text"]}}]});
  const body=JSON.parse(opts.body as string);
  expect(body.messages[1].content.filter((x:{type:string})=>x.type==="input_audio")).toHaveLength(2);
  expect(opts.body).not.toContain("গোপন");
  return Response.json({choices:[{message:{content:JSON.stringify(r)}}]});
 });
 vi.stubGlobal("fetch",mock);
 const res=await POST(req({audio,reference:audio,moods:["natural"],text:"গোপন"}));
 expect(await res.json()).toEqual(r);
 expect(mock).toHaveBeenCalledTimes(2);
});
it("fits a 55 second listening copy in the request without cutting its end",()=>{
 const input=new Float32Array(55*24000);
 input.fill(.25,input.length-200);
 const encoded=wav64(input);
 const bytes=Buffer.from(encoded,"base64");
 expect(bytes.readUInt32LE(24)).toBe(12000);
 expect(encoded.length).toBeLessThan(3400000);
 expect(bytes.length).toBe(44+55*24000);
 expect(bytes.readInt16LE(bytes.length-40)).toBeGreaterThan(7000);
 expect(input.at(-1)).toBe(.25);
});
it("removes a reference echo without hiding genuine additional speech",()=>{
 const ref="আমি বললাম পাখি ডাকলে আমার ভালো লাগে না।";
 const line="মিতু খুব আস্তে বলল।";
 expect(compareHeard(line,line+" "+ref,ref)).toEqual({referenceTail:true,diff:[]});
 expect(compareHeard(line,line+" আমি বললাম",ref).diff).toHaveLength(2);
 expect(compareHeard(line+" "+ref,line+" "+ref,ref).diff).toEqual([]);
 expect(compareHeard(line,line+" আজ তুমি চলে আসবে।",ref).diff).toHaveLength(4);
 expect(differences("ছোট বোন কলিংবেল দেড়শো টাকা","ছোটবোন কলিং বেল ১৫০ টাকা")).toEqual([]);
 expect(differences("পুরনো কলিংবেল আজ","পুরোনো কলিং বেল কাল")).toEqual(["আজ → কাল"]);
});
