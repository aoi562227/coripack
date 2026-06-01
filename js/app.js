/* ════════════════════════════════════════════════════════
   app.js  —  사용자 기능 (프론트가 쓰는 기능)
   - 문의 분석 (폼 파싱 + 규칙 기반 누락/위험/질문)
   - 답장 템플릿 자동완성 (store의 templates/greetings 사용)
   - 문의 목록 / 검색 / 상태추적
   - 통계 대시보드
   - 모든 데이터는 Store(데이터 계층)를 통해서만 접근
   ════════════════════════════════════════════════════════ */

const App = (() => {

  // ─── 공용 유틸 ───
  function esc(s){ return (s||'').toString().replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function val(v){ return v&&v.toString().trim()?esc(v):'<span class="empty">미기재</span>'; }
  function numOnly(s){ const m=(s||'').match(/[\d,]+/); return m?m[0].replace(/,/g,''):''; }
  function fmtDate(ts){ const d=new Date(ts); return `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')}`; }

  // 한글 받침 → 은/는 (매크로 HasFinalConsonant 포팅)
  function hasFinalConsonant(ch){ if(!ch) return false; const c=ch.charCodeAt(0); if(c<0xAC00||c>0xD7A3) return false; return ((c-0xAC00)%28)!==0; }
  function eunNeun(name){ if(!name) return name; return name + (hasFinalConsonant(name[name.length-1])?'은':'는'); }

  const STATUS = {
    new:['접수','var(--s-new)'], quote:['견적발송','var(--s-quote)'], won:['수주','var(--s-won)'],
    prod:['제작중','var(--s-prod)'], done:['완료','var(--s-done)'], lost:['실주','var(--s-lost)']
  };

  // ─── 상태 ───
  let allRecords = [];
  let currentResult = null;
  let activeMailKey = '수신확인';

  async function refresh(){ allRecords = await Store.inqAll(); allRecords.sort((a,b)=>b.createdAt-a.createdAt); }

  // ─── 폼 파싱 ───
  function grabLine(keyword, lines){ for(const line of lines){ if(line.includes(keyword)){ const idx=line.indexOf(':'); if(idx>=0) return line.slice(idx+1).trim(); } } return ''; }
  function parseForm(text){
    const lines=text.split('\n'); const d={};
    d.company=grabLine('회사명',lines); d.name=grabLine('담당자',lines);
    d.phone=grabLine('연락처',lines); d.email=grabLine('메일주소',lines);
    d.budget=grabLine('예산',lines); d.form=grabLine('어떤 형태',lines);
    d.content=grabLine('어떤 내용물',lines);
    d.w=grabLine('가로',lines); d.h=grabLine('세로',lines); d.d=grabLine('높이',lines);
    d.weight=grabLine('예상 무게',lines); d.qty=grabLine('희망 수량',lines);
    let memo='';
    for(let i=0;i<lines.length;i++){ if(lines[i].includes('문의내용')){ const idx=lines[i].indexOf(':'); const sl=idx>=0?lines[i].slice(idx+1).trim():''; memo=(sl+'\n'+lines.slice(i+1).join('\n').trim()).trim(); break; } }
    d.memo=memo; return d;
  }

  // ─── 규칙 기반 분석 ───
  function analyzeRules(p){
    const cfg = Store.config();
    const knownForms = cfg.knownForms || [];
    const out={ missing:[], questions:[], risk:'', specNote:'', internal:[], partner:[] };

    if(!p.form) out.missing.push('제품 형태');
    if(!p.w||!p.h||!p.d) out.missing.push('정확한 규격');
    if(!p.qty) out.missing.push('희망 수량');
    out.missing.push('종이 재질/평량');
    out.missing.push('인쇄 도수');
    out.missing.push('후가공 여부');
    if(!p.memo || p.memo.length<5) out.missing.push('구체적 요청사항');

    const w=parseFloat(numOnly(p.w)), h=parseFloat(numOnly(p.h)), dd=parseFloat(numOnly(p.d)), wt=parseFloat(numOnly(p.weight));
    if(w&&h&&dd&&wt){
      const volCm3=(w/10)*(h/10)*(dd/10);
      if(wt>volCm3*3 && volCm3>0) out.specNote=`규격(${w}×${h}×${dd}mm) 대비 무게(${wt}g)가 과도합니다. 규격 단위가 cm인데 mm로 입력됐을 가능성을 확인하세요.`;
      if((w<30||h<30)&&wt>500) out.specNote=`규격이 ${Math.min(w,h)}mm로 매우 작은데 무게가 ${wt}g입니다. 단위 입력 오류(cm↔mm)가 의심됩니다.`;
    }

    const formKnown=knownForms.some(f=>(p.form||'').includes(f))||knownForms.some(f=>(p.memo||'').includes(f));
    if(!formKnown && p.form) out.risk=`'${p.form}'은(는) 표준 형태가 아닙니다. 제작 가능 여부를 내부/협력사에 먼저 확인하세요.`;

    if(!p.w||!p.h||!p.d) out.questions.push('제품의 완성 사이즈를 가로 × 세로 × 높이(mm) 기준으로 정확히 알려주시겠어요?');
    out.questions.push('원하시는 종이 재질과 평량(예: 백판지 400g, 아트지 등)이 있으실까요? 정해지지 않으셨다면 용도에 맞게 추천드리겠습니다.');
    out.questions.push('인쇄는 몇 도(색상)로 진행하실 예정인가요? (전면 컬러 4도 / 별색 / 무인쇄 등)');
    out.questions.push('금박·UV·라미네이팅 같은 후가공을 적용하실 계획이 있으신가요?');
    if(p.memo && (p.memo.includes('가능')||p.memo.includes('문의'))) out.questions.push('보유하신 디자인 시안이나 유사 패키지 이미지가 있으시면 공유 부탁드립니다.');
    out.questions.push('납품 희망일과 배송지(시/구)를 알려주시면 일정과 배송비를 함께 안내드리겠습니다.');

    const qn=parseInt(numOnly(p.qty)||'0');
    if(qn && qn<1000) out.internal.push(`소량 ${qn}개 — 최소수량(MOQ)·소량 단가 구간 확인`);
    out.internal.push('목형비(수지판비) 별도 고지 — 디자인 확정 후 3~5만원 내외');
    out.internal.push('배송비 별도 — 규격·무게 기준 택배/용달 판단');
    if(p.form && (p.form.includes('맞춤')||!formKnown)) out.internal.push('맞춤형 — CAD 도면 설계 후 정단가 산출');

    out.partner.push(`(인쇄소) ${p.form||'해당 형태'} ${p.qty||'소량'} 기준 제작 가능 여부 / 단가 / 납기?`);
    if(p.form && p.form.includes('싸바리')) out.partner.push('(싸바리업체) 싸바리 작업 가능 여부 및 작업비?');
    out.partner.push('(후가공업체) 금박/UV 등 적용 시 단가·납기 (사양 확정 후)');
    return out;
  }

  // ─── 템플릿 치환 ───
  function fillTemplate(tmplKey, p){
    const cfg = Store.config();
    let t = (cfg.templates[tmplKey]) || '';
    const month = new Date().getMonth()+1;
    const addr = `주소\n${cfg.company.addr}\n\n담당자\n${cfg.company.manager} (${cfg.company.phone})`;
    t = t.replace(/000/g, p.name||'고객');
    t = t.replace(/ADDR/g, addr);
    t = t.replace(/PPP/g, (cfg.greetings[month])||'');
    t = t.replace(/QTY/g, numOnly(p.qty)||'___');
    const size=(p.w&&p.h&&p.d)?`${numOnly(p.w)}×${numOnly(p.h)}×${numOnly(p.d)}mm`:'___';
    t = t.replace(/SIZE/g, size);
    return t;
  }

  // ─── 분석 실행 ───
  async function analyze(){
    const text=document.getElementById('input').value.trim();
    if(!text){ alert('문의 원문을 붙여넣어 주세요.'); return; }
    const p=parseForm(text); const a=analyzeRules(p);
    const rec={ id:'inq_'+Date.now(), createdAt:Date.now(), status:'new', raw:text, parsed:p, ai:a };
    await Store.inqPut(rec); await refresh(); currentResult=rec;
    // 첫 템플릿 키를 현재 설정 기준으로
    const keys=Object.keys(Store.config().templates);
    if(!keys.includes(activeMailKey)) activeMailKey=keys[0];
    render(p,a,true);
  }

  // ─── 결과 렌더 ───
  function render(p,a,showSaved){
    const specs=[
      ['회사명',p.company],['담당자',p.name],['연락처',p.phone],['이메일',p.email],
      ['제품 형태',p.form],['규격(W×D×H)',(numOnly(p.w)||'?')+' × '+(numOnly(p.h)||'?')+' × '+(numOnly(p.d)||'?')+' mm'],
      ['수량',p.qty],['예산',p.budget],['무게',p.weight],['내용물',p.content],
    ];
    let specHTML=specs.map(([k,v])=>`<div class="spec"><div class="k">${k}</div><div class="v">${val(v)}</div></div>`).join('');
    if(p.memo) specHTML+=`<div class="spec full"><div class="k">문의내용</div><div class="v" style="font-weight:400;font-size:13px;">${esc(p.memo)}</div></div>`;
    if(a.specNote) specHTML+=`<div class="spec full" style="background:var(--warn-bg)"><div class="k">규격 확인</div><div class="v" style="color:var(--warn-ink);font-size:13px;">⚠️ ${esc(a.specNote)}</div></div>`;

    const riskHTML=a.risk?`<div class="risk"><b>⚠️ 주의:</b> ${esc(a.risk)}</div>`:'';
    const missingHTML=a.missing.length?`<div class="block"><div class="block-title"><span class="num">!</span>누락된 정보 (견적 전 확인)</div><div class="missing">${a.missing.map(m=>`<span class="tag">${esc(m)}</span>`).join('')}</div></div>`:'';
    const qHTML=a.questions.length?`<div class="block"><div class="block-title"><span class="num">?</span>고객에게 물어볼 질문</div><ul class="qlist">${a.questions.map(q=>`<li>${esc(q)}</li>`).join('')}</ul></div>`:'';

    const keys=Object.keys(Store.config().templates);
    if(!keys.includes(activeMailKey)) activeMailKey=keys[0]||'';
    const mailTabs=keys.map(k=>`<button class="mail-tab ${k===activeMailKey?'active':''}" onclick="App.selectMail('${esc(k)}')">${esc(k)}</button>`).join('');
    const filled=activeMailKey?fillTemplate(activeMailKey,p):'';
    const mailHTML=`<div class="block"><div class="block-title"><span class="num">✉</span>답장 템플릿 <span style="font-weight:400;color:var(--muted);font-size:11px;">(상황 선택 → 자동 완성)</span></div><div class="mail-tabs">${mailTabs}</div><div style="position:relative;"><button class="copy-mini" onclick="App.copyMail()">📋 복사</button><div style="clear:both;"></div><div class="mailbox" id="mailbox">${esc(filled)}</div></div></div>`;

    const internalHTML=a.internal.length?`<div class="block"><div class="block-title">📋 내부 확인 사항</div><ul style="font-size:13.5px;">${a.internal.map(i=>`<li style="margin:4px 0 4px 18px;">${esc(i)}</li>`).join('')}</ul></div>`:'';
    const partnerHTML=a.partner.length?`<div class="block"><div class="block-title">🏭 협력사 문의 내용</div><ul style="font-size:13.5px;">${a.partner.map(i=>`<li style="margin:4px 0 4px 18px;">${esc(i)}</li>`).join('')}</ul></div>`:'';

    const savedHTML=showSaved?`<div class="saved-flag">✓ 문의 목록에 저장되었습니다</div>`:'';
    document.getElementById('result').innerHTML=savedHTML+`<div class="spec-grid">${specHTML}</div>`+riskHTML+missingHTML+qHTML+mailHTML+internalHTML+partnerHTML;
  }

  function selectMail(k){ activeMailKey=k; if(currentResult) render(currentResult.parsed,currentResult.ai,false); }
  function copyMail(){ const t=document.getElementById('mailbox').innerText; navigator.clipboard.writeText(t).then(()=>{ const b=document.querySelector('.copy-mini'); const o=b.textContent; b.textContent='✓ 복사됨'; setTimeout(()=>b.textContent=o,1500); }); }

  // ─── 샘플/입력 ───
  const SAMPLE="* 회사명 :\t제주해본\n* 담당자 :\t윤지운\n* 연락처 :\t010-5838-0479\n* 메일주소 :\twldns5429@gmail.com\n* 예산 :\t300 만원\n어떤 형태를 원하시나요? :\t맞춤형식\n어떤 내용물이 들어가나요? :\t식품/기타\n가로 :\t450 mm\n세로 :\t310 mm\n높이 :\t150 mm\n예상 무게 :\t5000 g\n희망 수량 :\t500 개\n문의내용 : \t\n스티로폼 박스용 슬리브를 제작하고싶습니다.";
  function loadSample(){ document.getElementById('input').value=SAMPLE; }
  function clearInput(){ document.getElementById('input').value=''; document.getElementById('result').innerHTML='<div class="placeholder"><div class="big">📦</div>왼쪽에 문의를 붙여넣고<br>정리 버튼을 누르세요.</div>'; }

  // ─── 목록 ───
  function renderList(){
    const q=(document.getElementById('search').value||'').toLowerCase();
    const sf=document.getElementById('statusFilter').value;
    let rows=allRecords.filter(r=>{ if(sf&&r.status!==sf) return false; if(q){ const hay=[r.parsed.company,r.parsed.name,r.parsed.form,r.parsed.memo,r.parsed.email].join(' ').toLowerCase(); if(!hay.includes(q)) return false; } return true; });
    if(!rows.length){ document.getElementById('listBody').innerHTML='<div class="empty-list">📭 저장된 문의가 없습니다.<br>분석 탭에서 문의를 정리하면 자동으로 여기 쌓입니다.</div>'; return; }
    let html='<table><thead><tr><th>날짜</th><th>회사명</th><th>담당자</th><th>형태</th><th>규격(mm)</th><th>수량</th><th>상태</th><th></th></tr></thead><tbody>';
    for(const r of rows){ const p=r.parsed; const opts=Object.entries(STATUS).map(([k,[lbl]])=>`<option value="${k}" ${r.status===k?'selected':''}>${lbl}</option>`).join('');
      html+=`<tr class="row" onclick="App.openDetail('${r.id}')"><td>${fmtDate(r.createdAt)}</td><td><b>${esc(p.company||'-')}</b></td><td>${esc(p.name||'-')}</td><td>${esc(p.form||'-')}</td><td style="font-size:12px;color:var(--muted)">${esc((numOnly(p.w)||'?')+'×'+(numOnly(p.h)||'?')+'×'+(numOnly(p.d)||'?'))}</td><td>${esc(p.qty||'-')}</td><td onclick="event.stopPropagation()"><select class="status-sel" onchange="App.changeStatus('${r.id}',this.value)">${opts}</select></td><td onclick="event.stopPropagation()"><button class="del-btn" onclick="App.delRecord('${r.id}')">삭제</button></td></tr>`;
    }
    html+='</tbody></table>'; document.getElementById('listBody').innerHTML=html;
  }
  async function changeStatus(id,status){ const r=await Store.inqGet(id); if(!r)return; r.status=status; await Store.inqPut(r); await refresh(); renderStats(); }
  async function delRecord(id){ if(!confirm('이 문의를 삭제할까요?'))return; await Store.inqDel(id); await refresh(); renderList(); renderStats(); }

  async function openDetail(id){
    const r=await Store.inqGet(id); if(!r)return;
    currentResult=r; const p=r.parsed,a=r.ai; const [lbl,color]=STATUS[r.status];
    render(p,a,false);
    let body=`<div class="modal-head"><h3>${esc(p.company||'문의')} <span class="status-pill" style="background:${color}">${lbl}</span></h3><button class="close-x" onclick="App.closeModal()">✕ 닫기</button></div>`;
    body+=`<div style="font-size:12px;color:var(--muted);margin-bottom:14px;">접수 ${fmtDate(r.createdAt)} · ${esc(p.name)} · ${esc(p.phone)} · ${esc(p.email)}</div>`;
    body+='<div>'+document.getElementById('result').innerHTML+'</div>';
    body+=`<details style="margin-top:14px;"><summary style="cursor:pointer;font-size:13px;color:var(--muted);">📄 원문 보기</summary><pre style="background:var(--green-lighter);padding:12px;border-radius:8px;font-size:12px;white-space:pre-wrap;margin-top:8px;">${esc(r.raw)}</pre></details>`;
    document.getElementById('modalContent').innerHTML=body;
    document.getElementById('modalBg').classList.add('show');
    renderList();
  }
  function closeModal(){ document.getElementById('modalBg').classList.remove('show'); }

  // ─── 통계 ───
  function renderStats(){
    const recs=allRecords; const now=new Date();
    const thisMonth=recs.filter(r=>{ const d=new Date(r.createdAt); return d.getFullYear()===now.getFullYear()&&d.getMonth()===now.getMonth(); });
    const won=recs.filter(r=>['won','prod','done'].includes(r.status)).length;
    const closed=recs.filter(r=>['won','prod','done','lost'].includes(r.status)).length;
    const winRate=closed?Math.round(won/closed*100):0;
    let cards=`<div class="stat-card"><div class="label">전체 문의</div><div class="num">${recs.length}</div><div class="sub">누적</div></div><div class="stat-card"><div class="label">이번 달</div><div class="num">${thisMonth.length}</div><div class="sub">${now.getMonth()+1}월 접수</div></div><div class="stat-card"><div class="label">수주(진행+완료)</div><div class="num">${won}</div><div class="sub">건</div></div><div class="stat-card"><div class="label">수주율</div><div class="num">${winRate}%</div><div class="sub">종결 ${closed}건 기준</div></div>`;
    const formCount={}; recs.forEach(r=>{ const f=r.parsed.form||'미분류'; formCount[f]=(formCount[f]||0)+1; });
    const formArr=Object.entries(formCount).sort((a,b)=>b[1]-a[1]).slice(0,8); const maxF=formArr.length?formArr[0][1]:1;
    let formBars=formArr.map(([f,c])=>`<div class="bar-row"><div class="bar-label">${esc(f)}</div><div class="bar-track"><div class="bar-fill" style="width:${c/maxF*100}%"></div></div><div class="bar-val">${c}</div></div>`).join('');
    const statCount={}; recs.forEach(r=>{ statCount[r.status]=(statCount[r.status]||0)+1; }); const maxS=Math.max(1,...Object.values(statCount));
    let statBars=Object.entries(STATUS).map(([k,[lbl,color]])=>{ const c=statCount[k]||0; return `<div class="bar-row"><div class="bar-label">${lbl}</div><div class="bar-track"><div class="bar-fill" style="width:${c/maxS*100}%;background:${color}"></div></div><div class="bar-val">${c}</div></div>`; }).join('');
    document.getElementById('statsBody').innerHTML=`<div class="stat-grid">${cards}</div><div class="two-col"><div class="panel"><h2><span class="dot"></span>형태별 분포 (TOP 8)</h2>${formBars||'<p style="color:var(--muted);font-size:13px;">데이터 없음</p>'}</div><div class="panel"><h2><span class="dot"></span>진행 상태별</h2>${statBars}</div></div>`;
  }

  // ─── 백업/복원 ───
  function exportJSON(){ const blob=new Blob([JSON.stringify(allRecords,null,2)],{type:'application/json'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='코리팩_문의백업_'+new Date().toISOString().slice(0,10)+'.json'; a.click(); }
  async function importJSON(e){ const file=e.target.files[0]; if(!file)return; try{ const arr=JSON.parse(await file.text()); if(!Array.isArray(arr)) throw new Error('형식 오류'); let n=0; for(const r of arr){ if(r.id){ await Store.inqPut(r); n++; } } await refresh(); renderList(); renderStats(); alert(n+'건 복원 완료'); }catch(err){ alert('복원 실패: '+err.message); } e.target.value=''; }

  return {
    refresh, analyze, render, selectMail, copyMail, loadSample, clearInput,
    renderList, changeStatus, delRecord, openDetail, closeModal, renderStats,
    exportJSON, importJSON,
    // admin.js / 외부에서 쓸 유틸
    esc, STATUS, getRecords: ()=>allRecords,
  };
})();
