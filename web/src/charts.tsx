import {useEffect,useRef} from 'react'
import {ResponsiveContainer,LineChart,Line,CartesianGrid,XAxis,YAxis,Tooltip} from 'recharts'

export function Trace({rows,unit,loss=false}:{rows:number[][],unit:string,loss?:boolean}){
  return <><div className="plot"><ResponsiveContainer width="100%" height="100%">
    <LineChart data={rows.map(([x,input,output])=>({x,input,output}))} margin={{right:12,top:8}}>
      <CartesianGrid vertical={false} stroke="#263342"/>
      <XAxis dataKey="x" type="number" domain={['dataMin','dataMax']} tickFormatter={v=>Number(v.toFixed(2)).toString()}/>
      <YAxis width={48} domain={['auto','auto']} tickFormatter={v=>Number(v.toFixed(3)).toString()}/>
      <Tooltip contentStyle={{background:'#101923',border:'1px solid #34475c'}}
        formatter={v=>Number(v).toFixed(5)} labelFormatter={v=>Number(v).toFixed(2)+' '+unit}/>
      <Line name={loss?'Log loss':'Input'} dataKey="input" dot={loss} stroke={loss?'#77baff':'#e9b978'} strokeDasharray={loss?'':'4 2'} isAnimationActive={false}/>
      {!loss&&<Line name="Output" dataKey="output" dot={false} stroke="#70bcff" strokeWidth={1.5} isAnimationActive={false}/>}
    </LineChart></ResponsiveContainer></div><small>{unit}</small></>
}

export function Heatmap({grid,fs,end}:{grid:number[][],fs:number,end:number}){
  const ref=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const ctx=ref.current!.getContext('2d')!
    grid.forEach((row,y)=>row.forEach((db,x)=>{
      const v=Math.min(1,Math.max(0,(db+100)/100))
      ctx.fillStyle='rgb('+[9+232*v**3,16+211*v**1.5,28+225*Math.sin(v*2)].join(',')+')'
      ctx.fillRect(x,grid.length-1-y,1,1)
    }))
  },[grid])
  return <><small>{fs/2} Hz</small>
    <canvas ref={ref} width={grid[0].length} height={grid.length} aria-label="Filtered STFT power over time"/>
    <div className="flex justify-between"><small>0 Hz · time from start</small>
    <small>−100 dB <i/> 0 dB</small><small>{end.toFixed(3)} s</small></div></>
}
