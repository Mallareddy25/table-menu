export type Choice = { name:string; price:number };
export type Choices = { variants:Choice[]; extras:Choice[] };
export type Settings = {
  opens:string; closes:string; tax:number; service:number; discount:number;
  coupon:string; eta:number; logo:string; cover:string;
};
export const defaults:Settings={opens:"",closes:"",tax:0,service:0,discount:0,coupon:"",eta:0,logo:"",cover:""};
export function parseOptions(text:string):Choice[] {
  const lines=text.split(/\r?\n/).filter(s=>s.trim());
  if(lines.length>6) throw Error("Too many options");
  const result=lines.map(line=>{
    const match=/^([^:]{1,30}):\s*(\d{1,6}(?:\.\d{1,2})?)$/.exec(line.trim());
    if(!match || !match[1].trim()) throw Error("Invalid option");
    return {name:match[1].trim(),price:Math.round(Number(match[2])*100)};
  });
  if(new Set(result.map(v=>v.name)).size!==lines.length) throw Error("Repeated name");
  return result;
}
export function isOpen(config:Settings, now:Date) {
  if(!config.opens || !config.closes || config.opens===config.closes) return true;
  const time=new Date(now.getTime()+19800000).toISOString().slice(11,16);
  return config.opens<config.closes ? time>=config.opens && time<config.closes :
    time>=config.opens || time<config.closes;
}
export function selection(price:string, choices:Choices|null, variant:string, extras:string[]){
  const selected=choices?.variants.find(v=>v.name===variant);
  if(variant && !selected) return null;
  const additions=choices?.extras.filter(v=>extras.includes(v.name))??[];
  if(additions.length!==extras.length) return null;
  const amount=(selected?.price??Math.round(Number(price)*100))+additions.reduce((n,a)=>n+a.price,0);
  return {amount,label:[variant,...additions.map(v=>v.name)].filter(Boolean).join(" + ")};
}
export function bill(subtotal:number,settings:Settings,coupon:string) {
  const eligible=!settings.coupon || settings.coupon===coupon.trim().toUpperCase();
  const discount=eligible?Math.round(subtotal*settings.discount/100):0;
  const net=subtotal-discount;
  const service=Math.round(net*settings.service/100);
  const tax=Math.round(net*settings.tax/100);
  return {discount,service,tax,total:net+service+tax};
}
export const money=(n:number)=>(n/100).toFixed(2);
