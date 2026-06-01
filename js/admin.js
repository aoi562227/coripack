/* ════════════════════════════════════════════════════════
   admin.js  —  관리자 기능
   1) 템플릿 편집: 메일 문구 수정/추가/삭제
   2) 설정 관리: 회사정보, 제품 형태 목록, 월별 인사말
   3) 데이터 관리: 전체 백업/복원, 전체 삭제, 설정 초기화
   - Store(데이터 계층)를 통해서만 읽고 쓴다.
   ════════════════════════════════════════════════════════ */

const Admin = (() => {
  const esc = (s) => App.esc(s);     // 호출 시점에 App 참조 (로드 순서 무관)
  let activeSection = 'templates';   // templates | company | data

  // 관리자 화면 진입
  function open(){
    render();
  }

  function render(){
    const sec = activeSection;
    const nav = `
      <div class="admin-nav">
        <button class="admin-tab ${sec==='templates'?'active':''}" onclick="Admin.go('templates')">✉️ 메일 템플릿</button>
        <button class="admin-tab ${sec==='company'?'active':''}" onclick="Admin.go('company')">🏢 회사·설정</button>
        <button class="admin-tab ${sec==='paper'?'active':''}" onclick="Admin.go('paper')">📄 지대단가</button>
        <button class="admin-tab ${sec==='data'?'active':''}" onclick="Admin.go('data')">💾 데이터 관리</button>
      </div>`;
    let body='';
    if(sec==='templates') body=renderTemplates();
    else if(sec==='company') body=renderCompany();
    else if(sec==='paper') body=renderPaper();
    else if(sec==='data') body=renderData();
    document.getElementById('view-admin').innerHTML = nav + body;
  }

  function go(s){ activeSection=s; render(); }

  // ─────────── 1) 템플릿 편집 ───────────
  function renderTemplates(){
    const cfg = Store.config();
    const keys = Object.keys(cfg.templates);
    const tabs = keys.map((k,i)=>`<button class="tpl-tab ${i===0&&!_curTpl?'':(k===_curTpl?'active':'')}" onclick="Admin.editTpl('${esc(k)}')">${esc(k)}</button>`).join('');
    const cur = _curTpl || keys[0];
    const content = cfg.templates[cur]||'';

    return `
    <div class="panel">
      <h2><span class="dot"></span>메일 템플릿 편집</h2>
      <div class="var-guide">
        <b>치환 변수</b> (메일에 그대로 쓰면 자동 변환됩니다):
        <span class="var">000</span> 담당자명
        <span class="var">QTY</span> 수량
        <span class="var">SIZE</span> 규격(W×D×H)
        <span class="var">PPP</span> 이번달 인사말
        <span class="var">ADDR</span> 회사 주소·담당자
      </div>
      <div class="tpl-tabs">${tabs}</div>
      <input id="tplName" class="admin-input" value="${esc(cur)}" placeholder="템플릿 이름">
      <textarea id="tplBody" class="admin-textarea">${esc(content)}</textarea>
      <div class="admin-btn-row">
        <button class="btn-primary" onclick="Admin.saveTpl('${esc(cur)}')">💾 저장</button>
        <button class="btn-ghost" onclick="Admin.previewTpl()">👁️ 미리보기</button>
        <button class="btn-danger" onclick="Admin.deleteTpl('${esc(cur)}')">🗑️ 삭제</button>
      </div>
      <div class="admin-divider"></div>
      <div class="admin-btn-row">
        <input id="newTplName" class="admin-input" style="flex:1" placeholder="새 템플릿 이름 입력">
        <button class="btn-ghost" onclick="Admin.addTpl()">+ 새 템플릿 추가</button>
      </div>
      <div id="tplPreview"></div>
    </div>`;
  }

  let _curTpl = null;
  function editTpl(k){ _curTpl=k; render(); }

  async function saveTpl(oldName){
    const cfg = Store.config();
    const newName = document.getElementById('tplName').value.trim();
    const body = document.getElementById('tplBody').value;
    if(!newName){ alert('템플릿 이름을 입력하세요.'); return; }
    // 이름이 바뀌었으면 순서 유지하며 교체
    const entries = Object.entries(cfg.templates);
    const newTpls = {};
    for(const [k,v] of entries){
      if(k===oldName){ newTpls[newName]=body; }
      else newTpls[k]=v;
    }
    if(!(oldName in cfg.templates)) newTpls[newName]=body; // 신규
    cfg.templates = newTpls;
    await Store.saveConfig(cfg);
    _curTpl = newName;
    render();
    toast('저장되었습니다');
  }

  async function addTpl(){
    const cfg = Store.config();
    const name = document.getElementById('newTplName').value.trim();
    if(!name){ alert('새 템플릿 이름을 입력하세요.'); return; }
    if(cfg.templates[name]){ alert('이미 같은 이름의 템플릿이 있습니다.'); return; }
    cfg.templates[name] = '000 담당자님 안녕하세요.\n코리팩 이예찬입니다.\n\n\n\nPPP\n\n감사합니다.\n이예찬 드림';
    await Store.saveConfig(cfg);
    _curTpl = name;
    render();
    toast('새 템플릿이 추가되었습니다');
  }

  async function deleteTpl(name){
    const cfg = Store.config();
    if(Object.keys(cfg.templates).length<=1){ alert('템플릿이 1개뿐이라 삭제할 수 없습니다.'); return; }
    if(!confirm(`'${name}' 템플릿을 삭제할까요?`)) return;
    delete cfg.templates[name];
    await Store.saveConfig(cfg);
    _curTpl = Object.keys(cfg.templates)[0];
    render();
    toast('삭제되었습니다');
  }

  function previewTpl(){
    const body = document.getElementById('tplBody').value;
    const cfg = Store.config();
    const month = new Date().getMonth()+1;
    const addr = `주소\n${cfg.company.addr}\n\n담당자\n${cfg.company.manager} (${cfg.company.phone})`;
    let t = body
      .replace(/000/g,'윤지운')
      .replace(/ADDR/g,addr)
      .replace(/PPP/g,(cfg.greetings[month])||'')
      .replace(/QTY/g,'500')
      .replace(/SIZE/g,'450×310×150mm');
    document.getElementById('tplPreview').innerHTML =
      `<div class="admin-divider"></div><div class="block-title">👁️ 미리보기 (샘플 값 적용)</div><div class="mailbox">${esc(t)}</div>`;
  }

  // ─────────── 2) 회사·설정 ───────────
  function renderCompany(){
    const cfg = Store.config();
    const c = cfg.company;
    const formsList = (cfg.knownForms||[]).join(', ');
    const months = [1,2,3,4,5,6,7,8,9,10,11,12];
    const greetRows = months.map(m=>`
      <div class="greet-row">
        <label>${m}월</label>
        <textarea class="admin-textarea greet-ta" data-month="${m}">${esc(cfg.greetings[m]||'')}</textarea>
      </div>`).join('');

    return `
    <div class="panel">
      <h2><span class="dot"></span>회사 정보</h2>
      <div class="field"><label>회사명</label><input id="cfgName" class="admin-input" value="${esc(c.name)}"></div>
      <div class="field"><label>담당자</label><input id="cfgManager" class="admin-input" value="${esc(c.manager)}"></div>
      <div class="field"><label>연락처</label><input id="cfgPhone" class="admin-input" value="${esc(c.phone)}"></div>
      <div class="field"><label>주소</label><input id="cfgAddr" class="admin-input" value="${esc(c.addr)}"></div>
      <div class="field"><label>서명</label><input id="cfgSign" class="admin-input" value="${esc(c.sign)}"></div>
      <button class="btn-primary" onclick="Admin.saveCompany()">💾 회사정보 저장</button>
    </div>

    <div class="panel" style="margin-top:16px;">
      <h2><span class="dot"></span>제작 가능 제품 형태</h2>
      <p class="admin-hint">쉼표(,)로 구분. 여기 없는 형태로 문의가 오면 '표준 형태 아님' 경고가 뜹니다.</p>
      <textarea id="cfgForms" class="admin-textarea" style="min-height:70px;">${esc(formsList)}</textarea>
      <button class="btn-primary" onclick="Admin.saveForms()">💾 형태 목록 저장</button>
    </div>

    <div class="panel" style="margin-top:16px;">
      <h2><span class="dot"></span>월별 인사말 (PPP 자동 삽입)</h2>
      <p class="admin-hint">메일의 PPP 자리에 해당 월 인사말이 자동으로 들어갑니다.</p>
      <div class="greet-grid">${greetRows}</div>
      <button class="btn-primary" onclick="Admin.saveGreetings()">💾 인사말 전체 저장</button>
    </div>`;
  }

  async function saveCompany(){
    const cfg = Store.config();
    cfg.company = {
      name: document.getElementById('cfgName').value.trim(),
      manager: document.getElementById('cfgManager').value.trim(),
      phone: document.getElementById('cfgPhone').value.trim(),
      addr: document.getElementById('cfgAddr').value.trim(),
      sign: document.getElementById('cfgSign').value.trim(),
    };
    await Store.saveConfig(cfg);
    toast('회사정보가 저장되었습니다');
  }

  async function saveForms(){
    const cfg = Store.config();
    const raw = document.getElementById('cfgForms').value;
    cfg.knownForms = raw.split(',').map(s=>s.trim()).filter(Boolean);
    await Store.saveConfig(cfg);
    toast('제품 형태 목록이 저장되었습니다');
  }

  async function saveGreetings(){
    const cfg = Store.config();
    document.querySelectorAll('.greet-ta').forEach(ta=>{
      const m = ta.getAttribute('data-month');
      cfg.greetings[m] = ta.value;
    });
    await Store.saveConfig(cfg);
    toast('인사말이 저장되었습니다');
  }

  // ─────────── 지대단가 관리 ───────────
  // 지종 × 판형 그리드로 단가(원/R) 표시·수정. 빈칸은 미등록(추정 사용).
  const SHEET_COLS = [
    {id:'ha4',label:'하4'},{id:'ha2',label:'하2'},{id:'4x62',label:'4×62'},
    {id:'4x64',label:'4×64'},{id:'guk2',label:'국2'},{id:'guk',label:'국전'},{id:'46',label:'46전'},
  ];
  function renderPaper(){
    const cfg = Store.config();
    const papers = cfg.papers || [];
    const prices = cfg.paperPrices || {};
    const head = SHEET_COLS.map(c=>`<th>${c.label}</th>`).join('');
    const rows = papers.map(p=>{
      const cells = SHEET_COLS.map(c=>{
        const v = prices[p.id]?.[c.id] || '';
        return `<td><input class="paper-cell" data-paper="${esc(p.id)}" data-sheet="${esc(c.id)}" type="number" value="${v}" placeholder="-"></td>`;
      }).join('');
      return `<tr><td class="paper-name">${esc(p.label)}</td>${cells}</tr>`;
    }).join('');

    return `
    <div class="panel">
      <h2><span class="dot"></span>지대 단가표 (원/R)</h2>
      <p class="admin-hint">지종 × 판형별 1연(R)당 단가입니다. 빈칸은 미등록 → 견적 시 같은 지종의 가까운 판형에서 추정합니다. 값을 채우면 추정 대신 정확한 단가가 적용됩니다.</p>
      <div class="paper-table-wrap">
        <table class="paper-table">
          <thead><tr><th class="paper-name">지종</th>${head}</tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div class="admin-btn-row" style="margin-top:12px;">
        <button class="btn-primary" onclick="Admin.savePaper()">💾 단가표 저장</button>
      </div>
      <div class="admin-divider"></div>
      <h2><span class="dot"></span>지종 추가</h2>
      <p class="admin-hint">목록에 없는 지종을 추가합니다. (예: 매직콬 280g)</p>
      <div class="admin-btn-row">
        <input id="newPaperId" class="admin-input" style="flex:1" placeholder="코드 (예: MGC280)">
        <input id="newPaperLabel" class="admin-input" style="flex:2" placeholder="표시명 (예: 매직콬 280g)">
        <button class="btn-ghost" onclick="Admin.addPaper()">+ 추가</button>
      </div>
    </div>`;
  }

  async function savePaper(){
    const cfg = Store.config();
    const newPrices = {};
    document.querySelectorAll('.paper-cell').forEach(inp=>{
      const pid = inp.getAttribute('data-paper');
      const sid = inp.getAttribute('data-sheet');
      const v = parseInt(inp.value);
      if(v>0){ if(!newPrices[pid]) newPrices[pid]={}; newPrices[pid][sid]=v; }
    });
    cfg.paperPrices = newPrices;
    await Store.saveConfig(cfg);
    toast('지대 단가표가 저장되었습니다');
  }

  async function addPaper(){
    const cfg = Store.config();
    const id = document.getElementById('newPaperId').value.trim();
    const label = document.getElementById('newPaperLabel').value.trim();
    if(!id || !label){ alert('코드와 표시명을 모두 입력하세요.'); return; }
    if((cfg.papers||[]).some(p=>p.id===id)){ alert('이미 같은 코드의 지종이 있습니다.'); return; }
    if(!cfg.papers) cfg.papers=[];
    cfg.papers.push({id,label});
    await Store.saveConfig(cfg);
    render();
    toast('지종이 추가되었습니다');
  }

  // ─────────── 3) 데이터 관리 ───────────
  function renderData(){
    const recs = App.getRecords();
    const cfg = Store.config();
    const counts = {};
    recs.forEach(r=>{ counts[r.status]=(counts[r.status]||0)+1; });
    const statusLines = Object.entries(App.STATUS).map(([k,[lbl]])=>`${lbl} ${counts[k]||0}`).join(' · ');

    return `
    <div class="panel">
      <h2><span class="dot"></span>데이터 현황</h2>
      <div class="data-stat">
        <div>전체 문의 <b>${recs.length}</b>건</div>
        <div style="font-size:13px;color:var(--muted);margin-top:4px;">${statusLines}</div>
        <div style="font-size:13px;color:var(--muted);margin-top:4px;">템플릿 ${Object.keys(cfg.templates).length}개</div>
      </div>
    </div>

    <div class="panel" style="margin-top:16px;">
      <h2><span class="dot"></span>백업 / 복원</h2>
      <p class="admin-hint">문의 데이터를 JSON 파일로 내보내거나 불러옵니다. 정기적으로 백업해두세요 (브라우저 데이터는 캐시 삭제 시 사라집니다).</p>
      <div class="admin-btn-row">
        <button class="btn-primary" onclick="App.exportJSON()">⬇ 문의 데이터 백업</button>
        <button class="btn-ghost" onclick="document.getElementById('adminImport').click()">⬆ 문의 데이터 복원</button>
        <input type="file" id="adminImport" accept=".json" style="display:none" onchange="App.importJSON(event).then(()=>Admin.render())">
      </div>
      <div class="admin-divider"></div>
      <div class="admin-btn-row">
        <button class="btn-primary" onclick="Admin.exportSettings()">⬇ 설정(템플릿) 백업</button>
        <button class="btn-ghost" onclick="document.getElementById('settingImport').click()">⬆ 설정 복원</button>
        <input type="file" id="settingImport" accept=".json" style="display:none" onchange="Admin.importSettings(event)">
      </div>
    </div>

    <div class="panel" style="margin-top:16px;">
      <h2><span class="dot"></span>일괄 처리</h2>
      <div class="field">
        <label>상태 일괄 변경</label>
        <div class="admin-btn-row">
          <select id="bulkFrom" class="admin-input">${statusOptions()}</select>
          <span style="align-self:center;">→</span>
          <select id="bulkTo" class="admin-input">${statusOptions()}</select>
          <button class="btn-ghost" onclick="Admin.bulkStatus()">적용</button>
        </div>
      </div>
    </div>

    <div class="panel" style="margin-top:16px; border-color:var(--danger-line);">
      <h2><span class="dot" style="background:var(--danger-ink)"></span>위험 구역</h2>
      <p class="admin-hint">되돌릴 수 없습니다. 실행 전 백업을 권장합니다.</p>
      <div class="admin-btn-row">
        <button class="btn-danger" onclick="Admin.clearAll()">전체 문의 삭제</button>
        <button class="btn-danger" onclick="Admin.resetSettings()">설정 초기화 (템플릿 복원)</button>
      </div>
    </div>`;
  }

  function statusOptions(){
    return Object.entries(App.STATUS).map(([k,[lbl]])=>`<option value="${k}">${lbl}</option>`).join('');
  }

  async function bulkStatus(){
    const from=document.getElementById('bulkFrom').value;
    const to=document.getElementById('bulkTo').value;
    if(from===to){ alert('서로 다른 상태를 선택하세요.'); return; }
    const recs = App.getRecords().filter(r=>r.status===from);
    if(!recs.length){ alert('해당 상태의 문의가 없습니다.'); return; }
    if(!confirm(`${recs.length}건을 '${App.STATUS[from][0]}' → '${App.STATUS[to][0]}'(으)로 변경할까요?`)) return;
    for(const r of recs){ r.status=to; await Store.inqPut(r); }
    await App.refresh();
    render();
    toast(`${recs.length}건 변경 완료`);
  }

  async function clearAll(){
    if(!confirm('모든 문의 기록을 삭제합니다. 계속할까요?')) return;
    if(!confirm('정말 삭제하시겠습니까? 되돌릴 수 없습니다.')) return;
    await Store.inqClear();
    await App.refresh();
    render();
    toast('전체 문의가 삭제되었습니다');
  }

  async function resetSettings(){
    if(!confirm('템플릿·회사정보·인사말을 기본값으로 되돌립니다. 계속할까요?')) return;
    await Store.resetConfig();
    _curTpl=null;
    render();
    toast('설정이 초기화되었습니다');
  }

  // 설정 백업/복원
  function exportSettings(){
    const cfg = Store.config();
    const blob=new Blob([JSON.stringify(cfg,null,2)],{type:'application/json'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download='코리팩_설정백업_'+new Date().toISOString().slice(0,10)+'.json';
    a.click();
  }
  async function importSettings(e){
    const file=e.target.files[0]; if(!file)return;
    try{
      const obj=JSON.parse(await file.text());
      if(!obj.templates||!obj.company){ throw new Error('설정 파일 형식이 아닙니다'); }
      // key 필드 제거 후 저장
      delete obj.key;
      await Store.saveConfig(obj);
      _curTpl=null;
      render();
      toast('설정을 복원했습니다');
    }catch(err){ alert('복원 실패: '+err.message); }
    e.target.value='';
  }

  // 토스트
  function toast(msg){
    let t=document.getElementById('toast');
    if(!t){ t=document.createElement('div'); t.id='toast'; t.className='toast'; document.body.appendChild(t); }
    t.textContent='✓ '+msg; t.classList.add('show');
    setTimeout(()=>t.classList.remove('show'),1800);
  }

  return {
    open, render, go, editTpl, saveTpl, addTpl, deleteTpl, previewTpl,
    saveCompany, saveForms, saveGreetings,
    savePaper, addPaper,
    bulkStatus, clearAll, resetSettings, exportSettings, importSettings,
  };
})();
