"use client";

import { useEffect, useRef, useState } from "react";
import ui from "./operations.module.css";

function chime(context: AudioContext) {
  for (const [delay, frequency] of [[0, 660], [0.18, 880]]) {
    const tone = context.createOscillator();
    const level = context.createGain();
    const time = context.currentTime + delay;
    tone.frequency.value = frequency;
    level.gain.setValueAtTime(0.16, time);
    level.gain.exponentialRampToValueAtTime(0.001, time + 0.32);
    tone.connect(level).connect(context.destination);
    tone.start(time);
    tone.stop(time + 0.33);
  }
}

export function Alerts({ ids }: {ids:string[]}) {
  const audio = useRef<AudioContext | null>(null);
  const seen = useRef(new Set(ids));
  const [label,setLabel] = useState("Enable order sound");
  useEffect(() => {
    if (audio.current && ids.some(id=>!seen.current.has(id))) chime(audio.current);
    seen.current = new Set(ids);
  },[ids]);
  useEffect(()=>()=>{ void audio.current?.close(); },[]);
  async function toggle() {
    if (audio.current) {
      await audio.current.close();
      audio.current=null;
      setLabel("Enable order sound");
      return;
    }
    try {
      const ctx = new AudioContext();
      await ctx.resume();
      audio.current=ctx;
      chime(ctx);
      setLabel("Mute order sound");
    } catch { setLabel("Sound unavailable · retry"); }
  }
  return <button className={ui.action} onClick={toggle}>{label}</button>;
}

export function PrintBill() {
  return <button className={ui.action} onClick={()=>window.print()}>Print / Save PDF</button>;
}

export function Split({paise}:{paise:number}) {
  const [people,setPeople]=useState(2);
  const each=Math.floor(paise/people);
  const extra=paise%people;
  return <details className={ui.noPrint}>
    <summary>Split bill</summary>
    <label>Guests <select style={{fontSize:16}} value={people} onChange={e=>setPeople(Number(e.target.value))}>
      {Array.from({length:29},(_,i)=><option key={i}>{i+2}</option>)}
    </select></label>
    <p>{people-extra} × ₹{(each/100).toFixed(2)}{extra>0 && ` + ${extra} × ₹${((each+1)/100).toFixed(2)}`}</p>
  </details>;
}
