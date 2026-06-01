/* ════════════════════════════════════════════════════════
   quote.js  —  견적 계산 엔진 (cria-quote v7.6 포팅)
   - 전개도 치수 계산 (구조별)
   - 판형 배치 계산 (up + 좌표) → SVG 배치도
   - R수(지대 수량) 계산 (19개 견적서 역산 공식)
   - 공정별 단가 → 개당단가
   - 지대단가는 Store.config().paperPrices 에서 가져옴 (관리자 수정 가능)
   ════════════════════════════════════════════════════════ */

const Quote = (() => {

  const BITE_MM = 30;  // 물림 여분

  // 원지 규격 (sheetsPerR: 연당 장수 / 대형전지 500, 소형 1000)
  const BASE_SHEETS = [
    { id:"ha4",  label:"하4 (444×597)",   w:444,  h:597,  sheetsPerR:1000 },
    { id:"ha2",  label:"하2 (888×597)",   w:888,  h:597,  sheetsPerR:1000 },
    { id:"4x62", label:"4×62 (788×545)",  w:788,  h:545,  sheetsPerR:1000 },
    { id:"4x64", label:"4×64 (545×394)",  w:545,  h:394,  sheetsPerR:1000 },
    { id:"guk2", label:"국2 (469×636)",   w:469,  h:636,  sheetsPerR:1000 },
    { id:"guk",  label:"국전 (636×939)",  w:636,  h:939,  sheetsPerR:500  },
    { id:"46",   label:"46전 (788×1091)", w:788,  h:1091, sheetsPerR:500  },
  ];

  const SHEET_CUT = { "46":1,"guk":1,"ha2":2,"4x62":2,"guk2":2,"ha4":2,"4x64":4 };

  const BOX_TYPES = [
    { id:"tuck_both",  label:"맞뚜껑 (상하 텍)" },
    { id:"cross",      label:"십자조립" },
    { id:"glue_3side", label:"삼면접착" },
    { id:"gtype",      label:"G형 (톰슨조립)" },
  ];

  // 공정 옵션
  const COAT_OPTS = [
    { id:"none",  label:"없음",       rpr_large:0,      rpr_small:0,     min:0      },
    { id:"matte", label:"무광코팅",   rpr_large:126000, rpr_small:62400, min:55000  },
    { id:"gloss", label:"유광코팅",   rpr_large:126000, rpr_small:62400, min:55000  },
    { id:"hg",    label:"글로스코팅", rpr_large:140000, rpr_small:70000, min:65000  },
    { id:"ir",    label:"IR코팅",     rpr_large:50000,  rpr_small:30000, min:30000  },
    { id:"epoxy", label:"에폭시",     rpr_large:120000, rpr_small:95000, min:95000  },
  ];
  const GLUE_OPTS = [
    { id:"none",   label:"없음",         ea:0  },
    { id:"dan",    label:"단면",         ea:15 },
    { id:"dan_20", label:"단면(특수지)", ea:20 },
    { id:"sam",    label:"삼면",         ea:20 },
    { id:"pull",   label:"풀발이",       ea:22 },
    { id:"pp",     label:"PP접착",       ea:70 },
  ];
  const THOMSON_OPTS = [
    { id:"s",     label:"단순형", rpr_large:60000, rpr_small:45000, min:45000 },
    { id:"n",     label:"일반형", rpr_large:80000, rpr_small:40000, min:45000 },
    { id:"c",     label:"복잡형", rpr_large:80000, rpr_small:60000, min:45000 },
    { id:"sp",    label:"측면풀발이", rpr_large:80000, rpr_small:80000, min:80000 },
    { id:"g_std", label:"G형 표준", rpr_large:45000, rpr_small:45000, min:45000 },
  ];

  // ─── 전개도 치수 ───
  function calcNetSize(W,D,H,boxType="tuck_both"){
    if(boxType==="gtype"){
      const ratio=D/H, useExt=ratio>0.8;
      let warning=null;
      if(ratio>=0.7&&ratio<=0.9) warning=`D/H=${ratio.toFixed(2)} 경계값 — 정확도 낮을 수 있음`;
      else if(ratio<0.2) warning=`D/H=${ratio.toFixed(2)} 극단 평판 — 오차 가능`;
      if(useExt) return {netW:W+4*D+14,netH:2*H+3*D+1,topLid:0,botFloor:0,glueTab:14,gtypeNoRotate:false,isGtype:true,warning};
      return {netW:W+2*D+14,netH:H+2*D,topLid:0,botFloor:0,glueTab:14,gtypeNoRotate:true,isGtype:true,warning};
    }
    const glueTab=14.3;
    const netW=2*(W+D)+glueTab;
    let topLid,botFloor;
    switch(boxType){
      case "tuck_both": topLid=D<=15?D/2+50:D/2+20; botFloor=D<=15?D/2+55:D/2+15; break;
      case "cross": topLid=D*7/8+5.5; botFloor=D*7/8+5.5; break;
      case "glue_3side": topLid=Math.round(D*0.059+12.65); botFloor=D*0.65+4; break;
      default: topLid=D/2+20; botFloor=D/2+15;
    }
    return {netW,netH:H+topLid+botFloor,topLid,botFloor,glueTab};
  }

  // ─── 판형 배치 (up + 좌표) ───
  function getLayoutInfo(netW,netH,sheetW,sheetH,glueTab=14.3,topLid=0,botFloor=0,gtypeNoRotate=false){
    const printW=sheetW-BITE_MM, printH=sheetH-BITE_MM;
    const cand=[];
    { const c=Math.floor(printW/netW),r=Math.floor(printH/netH); if(c>0&&r>0)cand.push({cols:c,rows:r,up:c*r,rotated:false,interlocked:false,boxW:netW,boxH:netH}); }
    if(!gtypeNoRotate){ const c=Math.floor(printW/netH),r=Math.floor(printH/netW); if(c>0&&r>0)cand.push({cols:c,rows:r,up:c*r,rotated:true,interlocked:false,boxW:netH,boxH:netW}); }
    if(topLid>0&&botFloor>0){ const c=Math.floor(printW/netW),ov=Math.min(topLid,botFloor),pairH=2*netH-ov,pairs=Math.floor((printH-netH)/pairH); if(c>0&&pairs>=1)cand.push({cols:c,rows:pairs*2,up:c*pairs*2,rotated:false,interlocked:true,boxW:netW,boxH:netH,pairH,overlap:ov}); }
    cand.sort((a,b)=>b.up-a.up);
    const best=cand[0];
    if(!best) return {up:0,boxes:[],lossPct:100,utilPct:0,printW,printH,cols:0,rows:0,rotated:false,interlocked:false};
    const boxes=[];
    const _pairH=best.pairH||(2*netH-Math.min(topLid,botFloor));
    for(let r=0;r<best.rows;r++)for(let c=0;c<best.cols;c++){
      const isFlipped=best.interlocked&&(r%2===1);
      let y;
      if(best.interlocked){ const pi=Math.floor(r/2); y=BITE_MM+pi*_pairH+(isFlipped?netH:0); }
      else y=BITE_MM+r*(best.rotated?netW:netH);
      boxes.push({x:BITE_MM+c*best.boxW,y,w:best.boxW,h:best.boxH,flipped:isFlipped});
    }
    const lossPct=Math.round((1-best.up*netW*netH/(sheetW*sheetH))*100);
    return {...best,boxes,lossPct,utilPct:100-lossPct,printW,printH};
  }

  // ─── 여분(Loss) ───
  function estimateLoss(qty,up,o={}){
    const net=Math.ceil(qty/up);
    if(net<500) return 25;
    let base=250;
    if(o.isLargeSheet) base+=50;
    if(o.hasUV||o.hasEmb||o.hasFoil) base+=100;
    if(o.isCorrugated) return base+350;
    const running=net>3000?Math.round(net*0.03):0;
    return base+running;
  }

  // ─── R수 ───
  function calcR(up,qty,totalColors,hasUv,sheetsPerR=1000,sheetId=null,o={}){
    if(!up) return 0;
    const net=Math.ceil(qty/up);
    let cut=(sheetId&&SHEET_CUT[sheetId])?SHEET_CUT[sheetId]:Math.round(sheetsPerR/500);
    const sheetsPerUnit=500*cut;
    const loss=estimateLoss(qty,up,{isLargeSheet:sheetsPerR<=500,hasUV:hasUv||o.hasUv,hasEmb:o.hasEmb,hasFoil:o.hasFoil,isCorrugated:o.isCorrugated});
    const R=Math.round(((net+loss)/sheetsPerUnit)*40)/40;
    return Math.max(0.25,R||0.25);
  }

  // ─── 지대 단가: Store 설정에서 가져옴 (관리자 수정 가능) + 면적비례 추정 ───
  const HA4_AREA = 444*597;
  function getPaperPriceInfo(paperId, sheetId, manualVal){
    if(manualVal && parseFloat(manualVal)>0) return {price:parseFloat(manualVal),confirmed:true,manual:true};
    const cfg = Store.config();
    const table = cfg.paperPrices || {};
    const tablePrice = table[paperId]?.[sheetId];
    if(tablePrice) return {price:tablePrice,confirmed:true};
    // 같은 지종의 확인된 다른 판형에서 면적비례 추정
    const sheet = BASE_SHEETS.find(s=>s.id===sheetId);
    if(!sheet) return {price:0,confirmed:false,noData:true};
    const targetArea = sheet.w*sheet.h;
    const confirmed = table[paperId]||{};
    const refs = Object.entries(confirmed).map(([refId,refPrice])=>{
      const rs=BASE_SHEETS.find(s=>s.id===refId);
      if(!rs) return null;
      return {id:refId,price:refPrice,area:rs.w*rs.h};
    }).filter(Boolean);
    if(refs.length>0){
      refs.sort((a,b)=>Math.abs(Math.log(a.area/targetArea))-Math.abs(Math.log(b.area/targetArea)));
      const best=refs[0];
      return {price:Math.round(best.price*targetArea/best.area),confirmed:false,estimateFrom:best.id};
    }
    return {price:0,confirmed:false,noData:true};
  }

  // ─── 전체 견적 계산 ───
  // opts: {W,D,H,qty,boxType,paperId,sheetId,manualPrice,
  //        fpSp,fpBk,fpUv, coatId,thomId,glueId, newDie,dieP,dieQ, sobooU}
  function compute(opts){
    const {
      W,D,H,qty, boxType="tuck_both",
      paperId, sheetId, manualPrice,
      fpSp=0, fpBk=false, fpUv=false,
      coatId="none", thomId="n", glueId="none",
      newDie=true, dieP=180000, dieQ=1, sobooU=11000,
    } = opts;

    if(!W||!D||!H||!qty) return {error:"규격·수량을 모두 입력하세요"};
    if(!sheetId) return {error:"판형을 선택하세요"};

    const ns = calcNetSize(W,D,H,boxType);
    const sh = BASE_SHEETS.find(s=>s.id===sheetId);
    if(!sh) return {error:"판형 정보 없음"};
    const lay = getLayoutInfo(ns.netW,ns.netH,sh.w,sh.h,ns.glueTab,ns.topLid,ns.botFloor,ns.gtypeNoRotate);
    if(!lay.up) return {error:`이 판형(${sh.label})에는 배치할 수 없습니다. 다른 판형을 선택하세요.`, netW:Math.round(ns.netW), netH:Math.round(ns.netH)};

    const up = lay.up;
    const spr = sh.sheetsPerR||1000;
    const totalColors = fpSp + (fpBk?1:0);
    const hasUv = fpUv;
    const R = calcR(up,qty,totalColors,hasUv,spr,sh.id,{hasUv});

    const priceInfo = getPaperPriceInfo(paperId, sh.id, manualPrice);
    const paperAmt = Math.round(R * priceInfo.price);

    const processBase = up>0 ? qty/up/1000 : 0;
    const isFixed = processBase < 1;
    const processR = isFixed ? 1 : Math.round(processBase*10)/10;
    const isLargeSheet = spr<=500;

    // 인쇄비
    function uvAmt(){ if(qty<=3000)return 200000; if(qty<=5000)return 250000; if(qty<=10000)return 350000; return Math.round(qty/1000*35000); }
    function printAmt(sp,bk,uv){
      if(uv) return uvAmt();
      if(sp===0&&!bk) return 0;
      if(sp>=4){
        const dо=sp+(bk?1:0);
        const lots=qty>20000?Math.max(1,Math.round(qty/1000*1.08)):Math.max(1,Math.round(qty/1000));
        return Math.max(dо,lots)*13000;
      }
      const tot=sp+(bk?1:0);
      if(isFixed) return tot>=3?45000:40000;
      return Math.round(processR*45000);
    }
    const printCost = printAmt(fpSp,fpBk,fpUv);

    // 코팅
    const fc = COAT_OPTS.find(c=>c.id===coatId)||COAT_OPTS[0];
    const fcRpr = isLargeSheet?fc.rpr_large:fc.rpr_small;
    const coatCost = coatId==="none"?0:(isFixed?fc.min:Math.round(processR*fcRpr));

    // 소부
    const sobooCost = totalColors * sobooU;

    // 톰슨
    const thom = THOMSON_OPTS.find(t=>t.id===thomId)||THOMSON_OPTS[1];
    const thomRpr = isLargeSheet?thom.rpr_large:thom.rpr_small;
    const thomCost = isFixed?thom.min:Math.round(processR*thomRpr);

    // 접착
    const glue = GLUE_OPTS.find(g=>g.id===glueId)||GLUE_OPTS[0];
    const glueCost = glueId==="none"?0:Math.max(qty*glue.ea,40000);

    // 관리비
    function adminAmt(){ if(qty<=5000)return 100000; if(qty<=10000)return 130000; if(qty<=50000)return 200000; if(qty<=100000)return 300000; return 350000; }
    const adminCost = adminAmt();

    const processTot = paperAmt+sobooCost+printCost+coatCost+thomCost+glueCost+adminCost;
    const dieAmt = newDie ? dieQ*dieP : 0;
    const grandTotal = processTot + dieAmt;
    // 개당단가 = 공정합계(목형비 제외) ÷ 수량
    const perEA = qty>0 ? Math.floor(processTot/qty) : 0;
    const vat = Math.round(processTot*0.1);

    return {
      ok:true,
      netW:Math.round(ns.netW), netH:Math.round(ns.netH),
      up, R, utilPct:lay.utilPct, layout:lay, sheet:sh,
      gtypeWarning: ns.warning||null,
      priceConfirmed: priceInfo.confirmed, priceEstimateFrom: priceInfo.estimateFrom,
      sheetPricePerR: priceInfo.price, noData: priceInfo.noData,
      breakdown: {
        paper:paperAmt, soboo:sobooCost, print:printCost, coat:coatCost,
        thom:thomCost, glue:glueCost, admin:adminCost,
      },
      processTot, dieAmt, grandTotal, perEA, vat,
    };
  }

  // ─── SVG 배치도 ───
  function renderLayoutSVG(sheet, lay, viewW=320){
    if(!lay||!lay.up) return '<div style="color:var(--muted);font-size:13px;padding:20px;text-align:center;">배치 불가</div>';
    const scale = viewW/sheet.w;
    const vh = Math.round(sheet.h*scale);
    let s=`<svg viewBox="0 0 ${viewW} ${vh}" width="${viewW}" height="${vh}" style="display:block;border-radius:8px;">`;
    s+=`<rect x="0" y="0" width="${viewW}" height="${vh}" fill="#f3faf6" stroke="#1a7a4c" stroke-width="2"/>`;
    s+=`<rect x="${(BITE_MM*scale).toFixed(1)}" y="${(BITE_MM*scale).toFixed(1)}" width="${(lay.printW*scale).toFixed(1)}" height="${(lay.printH*scale).toFixed(1)}" fill="none" stroke="#b9d4c4" stroke-dasharray="3 3"/>`;
    for(const b of lay.boxes){
      s+=`<rect x="${(b.x*scale).toFixed(1)}" y="${(b.y*scale).toFixed(1)}" width="${(b.w*scale).toFixed(1)}" height="${(b.h*scale).toFixed(1)}" fill="${b.flipped?'#7fc4a0':'#1a7a4c'}" fill-opacity="0.5" stroke="#12603a" stroke-width="0.6"/>`;
    }
    s+=`</svg>`;
    return s;
  }

  return {
    BASE_SHEETS, BOX_TYPES, COAT_OPTS, GLUE_OPTS, THOMSON_OPTS,
    calcNetSize, getLayoutInfo, calcR, estimateLoss,
    getPaperPriceInfo, compute, renderLayoutSVG,
  };
})();
