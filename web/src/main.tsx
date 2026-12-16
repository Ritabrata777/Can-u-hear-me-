import {useEffect,useState,FormEvent} from 'react'
import {createRoot} from 'react-dom/client'
import {Trace,Heatmap} from './charts'
import './style.css'

const api='/api/v1'
async function request(path:string,init?:RequestInit){
  const r=await fetch(api+path,init)
  const body=await r.json()
  if(!r.ok) throw Error(typeof body.detail==='string'?body.detail:JSON.stringify(body.detail))
  return body
}
const post=(body:object)=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
const pct=(n:number)=>(100*n).toFixed(1)+'%'
const download=(name:string,value:unknown)=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}))
  a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
type Quality={rmse:number,snr:number|null,exact:boolean}
type Analysis={fs:number,seconds:number,source:string,peak:number|null,grid:number[][],end:number,
  wave:number[][],fft:number[][],metrics:null|{before:Quality,after:Quality,clip:number}}
type Score={accuracy:number,f1:number,loss:number,matrix:number[][],curve:number[][],C:number,tree:number,dummy:number,shuffled:number}
type Result={scores:Record<string,Record<string,Score>>,comparisons:Record<string,number[]>,clipped_fraction:number}
type Run={id:string,created:string,state:string,progress:number,config:Record<string,string|number>,result?:Result,error?:string}
type Family={id:number,split:string,count:number,band:number}

function Field({label,name,value,min,max,options}:{label:string,name:string,value:string|number,min?:number,max?:number,options?:string[]}){
  return <label>{label}{options?<select name={name} defaultValue={value}>
    {options.map(o=><option key={o}>{o}</option>)}</select>:
    <input name={name} type="number" defaultValue={value} min={min} max={max} required/>}</label>
}
function SignalLab(){
  const [upload,setUpload]=useState(false), [data,setData]=useState<Analysis>()
  const [error,setError]=useState(''), [busy,setBusy]=useState(false)
  const [mode,setMode]=useState('lowpass')
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const f=new FormData(e.currentTarget)
    const num=(key:string)=>Number(f.get(key))
    const filter={mode,cutoff:num('cutoff')||1500,lower:num('lower')||200,normalize:f.has('normalize')}
    setBusy(true);setError('');setData(undefined)
    try{
      if(upload){
        const file=f.get('file') as File
        if(file.size>20*1024**2)throw Error('20 MiB limit')
        const q=new URLSearchParams({mode,cutoff:String(filter.cutoff),lower:String(filter.lower),
          normalize:String(filter.normalize),expires:String(f.get('expires')),consent:'research'})
        setData(await request('/datasets/import?'+q,{method:'POST',body:file,
          headers:{'Content-Type':'audio/wav','X-Consent-Reference':String(f.get('reference'))}}))
      }else setData(await request('/analyses',post({...filter,shape:f.get('shape'),frequency:num('frequency'),
        seed:num('seed'),snr:num('snr'),noise:f.get('noise'),bits:num('bits')})))
    }catch(err){setError(String(err))}finally{setBusy(false)}
  }
  return <div className="layout"><form onSubmit={submit}><h2>Signal source</h2>
    <select disabled={busy} value={upload?'wav':'synth'} aria-label="Signal source" onChange={e=>{setUpload(e.target.value==='wav');setData(undefined);setError('')}}>
    <option value="synth">Synthetic generator</option><option value="wav">Consented WAV</option></select>
    {upload?<><p>Local inspection only. Use an anonymous permission code. Clear the view when finished.</p>
    <input aria-label="WAV file" type="file" name="file" accept=".wav" required/>
    <label>Permission code<input name="reference" pattern="[a-zA-Z0-9_]{1,64}" required/></label>
    <label>Permission valid through<input name="expires" type="date" required/></label>
    <label><input type="checkbox" required/> I have explicit permission for research analysis.</label></>:
    <><Field label="Waveform" name="shape" value="burst" options={['burst','tone','chirp','square']}/>
    <Field label="Frequency / chirp end · Hz" name="frequency" value={1050} min={20} max={3500}/>
    <Field label="Noise" name="noise" value="white" options={['white','colored']}/>
    <div className="pair"><Field label="SNR · dB" name="snr" value={10} min={-10} max={60}/>
    <Field label="Bits" name="bits" value={12} min={3} max={16}/></div>
    <Field label="Seed" name="seed" value={1729} min={0} max={2147483647}/></>}
    <h2>Processing</h2><select aria-label="Filter" value={mode} onChange={e=>setMode(e.target.value)}>
    {['lowpass','highpass','bandpass','off'].map(v=><option key={v}>{v}</option>)}</select>
    {mode==='bandpass'&&<Field label="Lower edge · Hz" name="lower" value={200} min={1} max={3800}/>}
    {mode!=='off'&&<Field label="Cutoff / upper edge · Hz" name="cutoff" value={1500} min={10} max={3900}/>}
    <label><input type="checkbox" name="normalize"/> Normalize waveform display</label>
    <button disabled={busy} className="primary">{busy?'Processing…':'Analyze signal'}</button>
    {upload&&<button type="reset" disabled={busy} onClick={()=>{setData(undefined);setError('')}}>Clear file and plots</button>}
    <p role="alert">{error}</p></form>
    <div className="stack">{!data?<section className="empty"><h2>Signal monitor</h2>
    <p>Analyze a signal to inspect its waveform, spectrum and time varying power.</p></section>:
    <><section><small>LAST ANALYSIS · {data.source} · {data.fs} Hz · {data.seconds.toFixed(3)} s</small>
    <h2>Waveform <span>Input</span> <b>Output</b></h2><Trace rows={data.wave} unit="ms · 25 ms near input peak"/>
    {data.metrics&&<><div className="pair">{[data.metrics.before,data.metrics.after].map((m,i)=>
    <div className="stat" key={i}>{i?'Filtered':'Observed'} · {m.exact?'Exact':m.snr?.toFixed(2)+' dB SNR'}<br/>RMSE {m.rmse.toFixed(6)}</div>)}</div>
    <small>Clipped samples {pct(data.metrics.clip)} · relative to clean synthesis</small></>}</section>
    <section><h2>Frequency spectrum <b>Peak {data.peak?.toFixed(1)??'—'} Hz</b></h2>
    <Trace rows={data.fft} unit="Hz · peak hold / dB relative to unit amplitude"/></section>
    <section><h2>Output spectrogram</h2><Heatmap {...data}/></section></>}</div></div>
}

function Results({run}:{run:Run}){
  const [task,setTask]=useState('count'), [view,setView]=useState('spectrum')
  const result=run.result!
  const s=result.scores[task][view]
  return <><section><h2>Representation comparison</h2>
    <p>Test balanced accuracy · 180 families · synthetic only</p>
    <table><thead><tr><th>View</th><th>Count · utility</th><th>Band · disclosure</th></tr></thead>
    <tbody>{Object.keys(result.scores.count).map(k=><tr key={k}><td>{k}</td>
      {['count','band'].map(t=><td key={t}>{pct(result.scores[t][k].accuracy)}<progress max="1" value={result.scores[t][k].accuracy}/></td>)}</tr>)}</tbody></table>
    <p>Balanced chance is ⅓ for count and ½ for band. Lower band accuracy alone cannot prove privacy.</p>
    <h2>Bins minus spectrum</h2>
    {Object.entries(result.comparisons).map(([t,[d,l,h]])=><p key={t}>{t} · {pct(d)} difference · 95% interval [{pct(l)}, {pct(h)}]</p>)}
    <small>Clipped fraction {pct(result.clipped_fraction)} · intervals conditional on fitted models</small></section>
    <section><h2>Model diagnostics</h2><div className="pair">
    <select aria-label="Task" value={task} onChange={e=>setTask(e.target.value)}><option>count</option><option>band</option></select>
    <select aria-label="Representation" value={view} onChange={e=>setView(e.target.value)}>{Object.keys(result.scores[task]).map(k=><option key={k}>{k}</option>)}</select></div>
    <p>Macro F1 {s.f1.toFixed(3)} · Log loss {s.loss.toFixed(4)} · Selected C {s.C}</p>
    <p>Tree {pct(s.tree)} · Dummy {pct(s.dummy)} · Shuffled {pct(s.shuffled)}</p>
    <h2>Confusion matrix</h2><small>Rows actual · columns predicted</small>
    <table><thead><tr><th>Class</th>{s.matrix.map((_,i)=><th key={i}>{i+Number(task==='count')}</th>)}</tr></thead>
    <tbody>{s.matrix.map((row,i)=><tr key={i}><th>{i+Number(task==='count')}</th>{row.map((n,j)=>
    <td key={j} style={{background:'rgba(77,163,255,'+n/100+')'}}>{n}</td>)}</tr>)}</tbody></table>
    <h2>Validation log loss</h2><Trace rows={s.curve} unit="C · inverse regularization"/>
    <div className="flex flex-wrap gap-3"><a href={api+'/runs/'+run.id+'/report'}>Download HTML report</a>
    <button onClick={()=>download('can_u_hear_me-'+run.id,run)}>Export JSON</button></div></section></>
}

function Studies(){
  const [runs,setRuns]=useState<Run[]>([]), [run,setRun]=useState<Run>()
  const [families,setFamilies]=useState<Family[]>([]), [error,setError]=useState('')
  const refresh=()=>request('/runs').then(setRuns).catch(e=>setError(String(e)))
  useEffect(()=>{void refresh()},[])
  useEffect(()=>{
    if(!run||run.state!=='running')return
    let active=true
    const path='/runs/'+run.id
    const poll=()=>request(path).then(r=>{if(active){setRun(r);if(r.state!=='running')void refresh()}}).catch(e=>setError(String(e)))
    const socket=new WebSocket('ws://'+location.host+api+path+'/events')
    socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.state!=='running')void poll()
      else if(active)setRun(r=>r&&r.id===run.id?{...r,progress:m.progress}:r)}
    const timer=setInterval(poll,3000)
    return ()=>{active=false;clearInterval(timer);socket.close()}
  },[run?.id,run?.state])
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setError('')
    const f=new FormData(e.currentTarget)
    const c={seed:Number(f.get('seed')),noise:f.get('noise'),bits:Number(f.get('bits')),snr:Number(f.get('snr'))}
    try{
      const dataset=await request('/datasets/synthetic',post(c))
      setFamilies(dataset.families)
      download('families-'+c.seed,dataset)
    }catch(err){setError(String(err))}
  }
  async function launch(form:HTMLFormElement){
    if(!form.reportValidity())return
    const f=new FormData(form)
    setError('')
    try{
      const {id}=await request('/runs',post({seed:Number(f.get('seed')),noise:f.get('noise'),bits:Number(f.get('bits')),snr:Number(f.get('snr'))}))
      setRun(await request('/runs/'+id));void refresh()
    }catch(err){setError(String(err))}
  }
  return <div className="layout"><div className="stack"><form onSubmit={submit}>
    <h2>New simulation</h2><Field name="seed" label="Family seed" value={1729} min={0} max={2147483647}/>
    <Field name="noise" label="Noise" value="white" options={['white','colored']}/>
    <div className="pair"><Field name="snr" label="SNR · dB" value="10" options={['0','10','20']}/>
    <Field name="bits" label="Bits" value={12} min={3} max={16}/></div>
    <button type="button" className="primary" onClick={e=>void launch(e.currentTarget.form!)}>Train and evaluate</button>
    <button>Export split manifest</button>
    {families.length>0&&<small>{families.length} family records exported</small>}
    <p role="alert">{error}</p></form>
    <section><h2>Run history</h2><button onClick={refresh}>Refresh</button>
    {runs.map(r=><button key={r.id} onClick={()=>request('/runs/'+r.id).then(setRun).catch(e=>setError(String(e)))}>{r.created} UTC<br/>{r.id.slice(0,7)} · {r.state}</button>)}</section></div>
    <div className="stack"><section><small>SYNTHETIC DATASET · 8 kHz</small><h2>1,200 signal families</h2>
    <div className="split"><div>840 train</div><div>180 val</div><div>180 test</div></div>
    <p>Three burst counts × two tone bands × 200 families. Each clip lasts two seconds. All representations share the same split.</p>
    {run&&<><h2>{run.state} · {run.id.slice(0,7)}</h2><p>{JSON.stringify(run.config)}</p>
    {run.state==='running'&&<><progress value={run.progress} max={100}/><button onClick={()=>request('/runs/'+run.id,{method:'DELETE'}).then(refresh).catch(e=>setError(String(e)))}>Cancel study</button></>}
    <p>{run.error}</p></>}</section>
    {run?.result&&<Results run={run}/>}</div></div>
}
function App(){
  const [study,setStudy]=useState(false)
  return <main><header><strong><b>∿</b> can u hear me?</strong><small>LOCAL RESEARCH · 0.1</small></header>
    <nav><button aria-pressed={!study} onClick={()=>setStudy(false)}>Signal laboratory</button>
    <button aria-pressed={study} onClick={()=>setStudy(true)}>Experiments & privacy</button></nav>
    {study?<Studies/>:<SignalLab/>}</main>
}
createRoot(document.getElementById('root')!).render(<App/>)
