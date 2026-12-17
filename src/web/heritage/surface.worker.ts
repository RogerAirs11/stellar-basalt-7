import {buildSurface} from './surface'
self.onmessage=({data:d})=>{
 const result=buildSurface(d.base,d.indices,d.count,d.groups)
 const buffers=Object.values(result).flatMap(v=>typeof v==='number'?[]:[v.buffer])
 ;(self as unknown as Worker).postMessage(result,buffers)
}
