// Server-side Telegram signal delivery. Bot credentials are Vercel environment variables only.
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,error:'Method not allowed'});}
 const origin=req.headers.origin;
 const host=req.headers.host;
 if(origin){try{const u=new URL(origin);if(u.host!==host)return res.status(403).json({ok:false,error:'Origin rejected'});}catch(_){return res.status(403).json({ok:false,error:'Origin rejected'});}}
 const token=process.env.TELEGRAM_BOT_TOKEN,chatId=process.env.TELEGRAM_CHAT_ID;
 if(!token||!chatId)return res.status(503).json({ok:false,configured:false,error:'Telegram credentials are not configured in Vercel.'});
 const message=String(req.body?.message||'').trim();
 if(!message||message.length>1500)return res.status(400).json({ok:false,error:'Invalid message'});
 if(message==='بدون سیگنال'||message.includes('آزمایشی')||!/(خرید|فروش)/.test(message))return res.status(400).json({ok:false,error:'Only non-experimental buy/sell signals can be sent.'});
 try{
  const r=await fetch('https://api.telegram.org/bot'+token+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chatId,text:'🔔 سیگنال داشبورد\n'+message,disable_web_page_preview:true})});
  const data=await r.json();
  if(!r.ok||!data.ok)return res.status(502).json({ok:false,error:data.description||'Telegram delivery failed'});
  return res.status(200).json({ok:true,sent:true});
 }catch(e){return res.status(502).json({ok:false,error:e.message||'Telegram connection failed'});}
}
