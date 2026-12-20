const small = `শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয়
দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ
বিশ একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ ঊনত্রিশ
ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ ঊনচল্লিশ
চল্লিশ একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ ঊনপঞ্চাশ
পঞ্চাশ একান্ন বাহান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন ঊনষাট
ষাট একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি ঊনসত্তর
সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর ঊনআশি
আশি একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি আটাশি ঊননব্বই
নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই`.split(/\s+/);

function cardinal(n:number):string {
  if(n<100)return small[n];
  const unit=n>=10000000?10000000:n>=100000?100000:n>=1000?1000:100;
  const name=unit===100?"শো":unit===1000?" হাজার":unit===100000?" লাখ":" কোটি";
  return cardinal(Math.floor(n/unit))+name+(n%unit?" "+cardinal(n%unit):"");
}
const abbr:Record<string,string>={DVD:"ডিভিডি",CD:"সিডি",USB:"ইউএসবি",SMS:"এসএমএস",ID:"আইডি",TV:"টিভি",MP3:"এমপি থ্রি"};
const casual:Record<string,string>={"করছি":"করতেছি","করছে":"করতেছে","করছিলাম":"করতেছিলাম","করছিল":"করতেছিল","বলছি":"বলতেছি","বলছিল":"বলতেছিল","যাচ্ছি":"যাইতেছি","আসছি":"আসতেছি"};
const token=/[\p{L}\p{M}\p{N}\u200c\u200d]+/gu;
export function normalizeSpeech(text:string,auto:boolean,spoken:boolean) {
  if(!auto && !spoken)return text;
  return text.replace(token,(v,i)=>{
    if(spoken && Object.hasOwn(casual,v))return casual[v];
    if(!auto)return v;
    if(Object.hasOwn(abbr,v))return abbr[v];
    const digits=v.replace(/[০-৯]/g,c=>String(c.charCodeAt(0)-0x9e6));
    const hour=/^([1-9]|1[0-2])(টায়|টায়|টার|টা)$/.exec(digits);
    if(hour && !/[+#@:/.,০-৯0-9-]$/.test(text.slice(0,i)))
      return cardinal(Number(hour[1]))+hour[2];
    if(!/^(?:0|[1-9][0-9]{0,7})$/.test(digits))return v;
    // Do not guess codes, phones, dates, time stamps, decimals or separators.
    if(/[+#@-]$|[0-9০-৯][.,:/–-]$/.test(text.slice(Math.max(0,i-2),i)) ||
        /^[.,:/–-][0-9০-৯]/.test(text.slice(i+v.length)))return v;
    const n=Number(digits);
    if(n>=1100 && n<2000 && /^\s*সাল/.test(text.slice(i+v.length)))
      return small[Math.floor(n/100)]+"শো"+(n%100?" "+small[n%100]:"");
    return cardinal(n);
  });
}
