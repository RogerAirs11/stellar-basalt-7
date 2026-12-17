import type {ParticleSurface} from './surface'
export function simulation(g:WebGLRenderingContext,initial:Float32Array,s:ParticleSurface,mesh:Float32Array,speed0:Float32Array):{current:WebGLBuffer;previous:WebGLBuffer;restore(dst:Float32Array,speeds:Float32Array):void;dispose():void;step(...args:unknown[]):Float64Array}
