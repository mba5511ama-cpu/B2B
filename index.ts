import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
const h={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Content-Type':'application/json'};
const out=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:h});
const GOV=['بغداد','نينوى','البصرة','أربيل','السليمانية','دهوك','كركوك','الأنبار','صلاح الدين','ديالى','بابل','كربلاء','النجف','واسط','القادسية','ميسان','ذي قار','المثنى','حلبجة'];
const clean=(s:unknown)=>String(s??'').replace(/[+\d٠-٩][\d٠-٩\s\-]{8,}[\d٠-٩]/g,'…');
async function claude(body:Record<string,unknown>){
 const key=Deno.env.get('ANTHROPIC_API_KEY'); if(!key) throw new Error('nokey');
 const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'x-api-key':key,'anthropic-version':'2023-06-01','content-type':'application/json'},body:JSON.stringify({model:Deno.env.get('AI_MODEL')||'claude-haiku-5-5',max_tokens:700,...body})});
 if(!r.ok) throw new Error('ai '+r.status); return await r.json();
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS') return out({});
 try{
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const {data:{user}}=await db.auth.getUser((req.headers.get('Authorization')||'').replace('Bearer ',''));
  const {data:office}=user?await db.from('offices').select('governorate,active').eq('id',user.id).maybeSingle():{data:null};
  if(!office?.active) return out({error:'سجّل دخولك أولاً'},401);
  const b=await req.json();
  if(b.describe){
   const keys=['title','deal','type','governorate','price','size','rooms','bathrooms','skylights','floors','details'];
   const data=Object.fromEntries(keys.map(k=>[k,clean(b.describe[k]).slice(0,800)]));
   const r=await claude({system:'اكتب وصفاً عقارياً عربياً مرتباً ومختصراً جاهزاً للنشر من البيانات فقط. لا تخترع ميزات ولا تذكر أسماء أو أرقام هواتف. السعر بالدينار العراقي.',messages:[{role:'user',content:JSON.stringify(data)}]});
   return out({description:clean(r.content.find((c:any)=>c.type==='text')?.text)});
  }
  const messages=(Array.isArray(b.messages)?b.messages:[]).slice(-8).map((m:any)=>({role:m.role==='assistant'?'assistant':'user',content:String(m.content).slice(0,500)}));
  while(messages[0]?.role==='assistant') messages.shift();
  if(!messages.length) return out({error:'رسالة فارغة'},400);
  const num={type:'number'};
  const r=await claude({
   system:`أنت مساعد موقع «عقاري» في العراق. تفهم اللهجات العراقية (بغدادي، جنوبي، غربي، موصلي) والتركمانية والكردية (سوراني وباديني)، وترد بنفس لغة المستخدم، وإن خلط فبعربية بسيطة. ردك قصير جداً. محافظة المستخدم المثبتة: ${office.governorate}. لا تسأله عنها. ضع governorate فقط إذا ذكر محافظة صراحة. لا تذكر أبداً اسم أو رقم أي مالك أو مكتب. للتواصل أو المعاينة: وجّهه لزرّي الاتصال والواتساب داخل صفحة العقار. لا تصف نتائج لم ترها.`,
   messages,
   tools:[{name:'respond',description:'الرد على المستخدم',input_schema:{type:'object',required:['reply','search'],properties:{reply:{type:'string',description:'رد قصير. عند البحث: جملة تمهيدية فقط'},empty:{type:'string',description:'بلغة المستخدم: لا توجد نتائج مطابقة'},outside:{type:'string',description:'بلغة المستخدم: هذه النتائج خارج محافظتك المثبتة'},search:{type:'boolean'},purpose:{type:'string',enum:['بيع','إيجار']},type:{type:'string',enum:['منزل','شقة','أرض','تجاري','أخرى']},governorate:{type:'string',enum:GOV},price_min:num,price_max:num,rooms:num,floors:num,area_min:num}}}],
   tool_choice:{type:'tool',name:'respond'}
  });
  const a=r.content.find((c:any)=>c.type==='tool_use').input;
  if(!a.search) return out({reply:clean(a.reply),results:[]});
  const gov=GOV.includes(a.governorate)?a.governorate:office.governorate;
  let q=db.from('properties').select('serial,title,type,deal,governorate,price,size,rooms,bathrooms,skylights,floors,details,photos,status,offices!inner(active)').eq('governorate',gov).eq('hidden',false).neq('status','تم بيعه').eq('offices.active',true);
  if(a.purpose) q=q.eq('deal',a.purpose);
  if(a.type) q=q.eq('type',a.type);
  if(a.price_min) q=q.gte('price',a.price_min);
  if(a.price_max) q=q.lte('price',a.price_max);
  if(a.rooms) q=q.gte('rooms',a.rooms);
  if(a.floors) q=q.gte('floors',a.floors);
  if(a.area_min) q=q.gte('size',a.area_min);
  const {data,error}=await q.order('serial',{ascending:false}).limit(6);
  if(error) throw error;
  const results=data.map(({offices,...p}:any)=>({...p,title:clean(p.title),details:clean(p.details)}));
  let reply=results.length?a.reply:(a.empty||'ماكو نتائج مطابقة.');
  if(gov!==office.governorate) reply+='\n'+(a.outside||'ملاحظة: هذا البحث خارج محافظتك المثبتة.');
  return out({reply:clean(reply),results});
 }catch(e){
  return out({error:(e as Error).message==='nokey'?'المساعد غير مفعّل بعد: لم يُضف مفتاح الذكاء الاصطناعي.':'تعذر الرد الآن، حاول بعد قليل.'});
 }
});
