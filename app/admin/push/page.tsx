'use client';
import { useState } from 'react';
import { getAuth } from 'firebase/auth';
export default function PushCampaignPage(){
  const [title,setTitle]=useState('Happy New Year 2027!');
  const [body,setBody]=useState('From all of us at OGas, we wish you a safe and prosperous New Year. Safe Gas. Bigger Opportunities.');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  async function send(test:boolean){
    if(!test && !window.confirm('Send this announcement to all opted-in devices?')) return;
    setBusy(true);
    try{
      const user=getAuth().currentUser;
      if(!user) throw new Error('Sign in first.');
      const res=await fetch('/api/push/campaign',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+await user.getIdToken()},body:JSON.stringify({title,body,test,confirm:test?'':'SEND'})});
      const result=await res.json();
      if(!res.ok) throw new Error(result.error||'Send failed');
      setStatus('Accepted by FCM: '+result.success+'; failed: '+result.failed);
    }catch(e){setStatus(e instanceof Error?e.message:'Send failed');}finally{setBusy(false);}
  }
  return <main className="p-4 space-y-4"><h1>Push campaigns</h1><p>Admin only. Test on your opted-in device before broadcasting.</p><label>Title<input className="block border p-2" maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>Message<textarea className="block border p-2" maxLength={500} value={body} onChange={e=>setBody(e.target.value)}/></label><button disabled={busy} onClick={()=>send(true)}>Send test to me</button> <button disabled={busy} onClick={()=>send(false)}>Broadcast to opted-in devices</button><p role="status">{status}</p></main>;
}
