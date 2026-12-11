import { NextRequest, NextResponse } from 'next/server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
type Kind='all'|'plants'|'refill';
const mask='places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.businessStatus,places.primaryTypeDisplayName';
function km(a:number,b:number,c:number,d:number){const r=(v:number)=>v*Math.PI/180,dl=r(c-a),dn=r(d-b),h=Math.sin(dl/2)**2+Math.cos(r(a))*Math.cos(r(c))*Math.sin(dn/2)**2;return 6371*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));}
export async function POST(req:NextRequest){
 const key=process.env.GOOGLE_MAPS_API_KEY;
 if(!key)return NextResponse.json({error:'Google Places is not configured. Add GOOGLE_MAPS_API_KEY to Vercel production environment.'},{status:503});
 let b:any;try{b=await req.json();}catch{return NextResponse.json({error:'Invalid request body.'},{status:400});}
 const lat=Number(b.latitude),lng=Number(b.longitude),radius=Number(b.radiusKm??20),kind:Kind=['plants','refill'].includes(b.kind)?b.kind:'all';
 if(!Number.isFinite(lat)||lat< -90||lat>90||!Number.isFinite(lng)||lng< -180||lng>180)return NextResponse.json({error:'A valid GPS location is required.'},{status:400});
 if(!Number.isFinite(radius)||radius<1||radius>50)return NextResponse.json({error:'Radius must be between 1 and 50 km.'},{status:400});
 const searches=[...(kind==='all'||kind==='plants'?[{q:'LPG gas plant or bulk LPG depot',category:'plant'}]:[]),...(kind==='all'||kind==='refill'?[{q:'LPG cooking gas cylinder refill station',category:'refill'}]:[])];
 try{
  const batches=await Promise.all(searches.map(async s=>{
   const res=await fetch('https://places.googleapis.com/v1/places:searchText',{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':key,'X-Goog-FieldMask':mask},body:JSON.stringify({textQuery:s.q,maxResultCount:20,locationBias:{circle:{center:{latitude:lat,longitude:lng},radius:radius*1000}}}),signal:AbortSignal.timeout(12000)});
   if(!res.ok){const details=await res.text();console.error('Google Places error',res.status,details.slice(0,1000));throw new Error(res.status===403?'Google rejected the key. Enable Places API (New) and check key restrictions.':'Google Places search failed. Please try again.');}
   const data=await res.json();return (data.places||[]).map((p:any)=>({...p,category:s.category}));
  }));
  const found=new Map<string,any>();
  for(const p of batches.flat()){const y=p.location?.latitude,x=p.location?.longitude;if(!p.id||typeof y!=='number'||typeof x!=='number')continue;const d=km(lat,lng,y,x);if(d>radius*1.25)continue;const old=found.get(p.id);if(!old||p.category==='plant')found.set(p.id,{...p,distanceKm:d});}
  const places=[...found.values()].sort((a,b)=>a.distanceKm-b.distanceKm).slice(0,30).map(p=>({id:p.id,name:p.displayName?.text||'Unnamed LPG business',address:p.formattedAddress||'Address not provided',latitude:p.location.latitude,longitude:p.location.longitude,mapsUrl:p.googleMapsUri||'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(p.displayName?.text||'LPG')+'&query_place_id='+p.id,businessStatus:p.businessStatus||'UNKNOWN',typeLabel:p.primaryTypeDisplayName?.text||'',category:p.category,distanceKm:Number(p.distanceKm.toFixed(1)),source:'Google Maps',verification:'Google listing only; regulatory status not verified'}));
  return NextResponse.json({places,count:places.length,radiusKm:radius,source:'Google Places API'});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Unable to search LPG businesses.'},{status:502});}
}