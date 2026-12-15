"use client";
import { useState } from "react";
import ui from "@/app/owner/operations.module.css";

export const copy = {
 en:{menu:"Our menu",cart:"Your cart",order:"Place order",total:"Total",call:"Call waiter",notes:"Special instructions",all:"All categories",search:"Search",coupon:"Coupon",history:"My orders",track:"Track order and view bill",empty:"Your selected dishes will appear here.",pin:"Table PIN",veg:"Vegetarian",meat:"Non-vegetarian",standard:"Regular",discount:"Discount",tax:"Tax",service:"Service"},
 te:{menu:"మా మెనూ",cart:"మీ కార్ట్",order:"ఆర్డర్ చేయండి",total:"మొత్తం",call:"వెయిటర్‌ను పిలవండి",notes:"ప్రత్యేక సూచనలు",all:"అన్ని రకాలు",search:"వెతకండి",coupon:"కూపన్",history:"నా ఆర్డర్లు",track:"ఆర్డర్ మరియు బిల్లు చూడండి",empty:"మీరు ఎంచుకున్న వంటకాలు ఇక్కడ కనిపిస్తాయి.",pin:"టేబుల్ పిన్",veg:"శాకాహారం",meat:"మాంసాహారం",standard:"సాధారణ",discount:"తగ్గింపు",tax:"పన్ను",service:"సేవ"},
 hi:{menu:"हमारा मेन्यू",cart:"आपकी कार्ट",order:"ऑर्डर करें",total:"कुल",call:"वेटर बुलाएँ",notes:"विशेष निर्देश",all:"सभी श्रेणियाँ",search:"खोजें",coupon:"कूपन",history:"मेरे ऑर्डर",track:"ऑर्डर और बिल देखें",empty:"चुने हुए व्यंजन यहाँ दिखेंगे।",pin:"टेबल पिन",veg:"शाकाहारी",meat:"मांसाहारी",standard:"सामान्य",discount:"छूट",tax:"कर",service:"सेवा"},
};
type LocalOrder={id:string;key:string};
function history(token:string):LocalOrder[]{
  try{
    const rows=JSON.parse(localStorage.getItem("orders:"+token)??"[]");
    return rows.filter((o:LocalOrder)=>/^\d+$/.test(o.id)&&/^[a-f0-9]{64}$/.test(o.key));
  }catch{return [];}
}
export function remember(token:string,id:string,key:string){
  try{localStorage.setItem("orders:"+token,JSON.stringify([{id,key},...history(token).filter(o=>o.id!==id)].slice(0,15)));}catch{}
}
export function History({token,label}:{token:string;label:string}){
  const [list,setList]=useState<LocalOrder[]>();
  return <div>
    <button type="button" onClick={()=>setList(list?undefined:history(token))}>{label}</button>
    {list && <div className={ui.group}>
      <small>Saved on this device for this table. Clear before sharing your device.</small>
      {!list.length && <p>No saved orders.</p>}
      {list.map(o=><a key={o.id} href={`/t/${token}/order/${o.key}`} className={ui.link}>Order #{o.id}</a>)}
      <button onClick={()=>{localStorage.removeItem("orders:"+token);setList([]);}}>Clear history</button>
    </div>}
  </div>;
}
