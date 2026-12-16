import { FileCheck2 } from 'lucide-react';
import { px, type Horse } from '../data';
import { useI18n } from '../i18n';
import { Img } from './ui';
import { cn } from '../utils/cn';
import '../pages/workspace.css';
export function HorseThumbnail({horse,width=80,height=80,className,alt=''}:{horse:Horse;width?:number;height?:number;className?:string;alt?:string}){
  const {tx}=useI18n();
  if(horse.registryFacts)return <span role="img" aria-label={tx('No public horse photo','عکس عمومی اسب موجود نیست')} className={cn('mh-thumbnail',className)}><FileCheck2 aria-hidden="true"/></span>;
  return <Img src={px(horse.photo,width,height)} pos={horse.pos} alt={alt} className={className??''}/>;
}
