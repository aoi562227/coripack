/* ════════════════════════════════════════════════════════
   store.js  —  데이터 계층 (백엔드 역할)
   - IndexedDB 연결 및 CRUD
   - 문의 기록 저장소 (inquiries)
   - 설정 저장소 (settings: 템플릿, 회사정보, 제품형태, 인사말)
   - 화면(app.js / admin.js)은 이 계층의 함수만 호출한다.
   ════════════════════════════════════════════════════════ */

const Store = (() => {
  const DB_NAME = 'koripak_db';
  const DB_VER = 2;                  // settings store 추가로 버전 업
  const INQ_STORE = 'inquiries';
  const SET_STORE = 'settings';
  const SET_KEY = 'config';          // 설정은 단일 레코드로 보관

  let db;

  // ─── 기본값 (최초 실행 시 settings에 주입) ───
  const DEFAULT_CONFIG = {
    company: {
      name: '코리팩',
      manager: '이예찬',
      phone: '010-8077-4432',
      addr: '서울시 영등포구 경인로 775, 에이스하이테크시티 2동 908호',
      sign: '이예찬 드림',
    },
    // 코리팩 제작 가능 형태 (거절/위험 판단용)
    knownForms: ['단상자','맞뚜껑','십자조립','하단조립','4면접착','싸바리','쇼핑백','슬리브','파우치','택배박스','기프트','톰슨','끈손잡이','맞춤'],
    // 메일 템플릿 (견적_메일_매크로.xlsm 원본)
    templates: {
      '수신확인': '000 담당자님 안녕하세요.\n코리팩 이예찬입니다.\n\n문의 주셔서 감사드립니다.\n\n보내주신 내용은 모두 확인하였습니다.\n현재 제작 부서와 관련 사항을 검토 중이며, 내부 협의가 완료되는 대로 바로 안내드리겠습니다.\n\nPPP\n\n다시 한 번 문의 주심에 깊이 감사드립니다.\n이예찬 드림',
      '패키지 가견적': '000 담당자님 안녕하세요.\n코리팩 이예찬입니다.\n\n문의 주셔서 진심으로 감사드립니다.\n\n보내주신 내용을 검토한 후 아래와 같이 안내드립니다.\n\nMOQ : QTY개 기준\n\n예상 단가 : 개당 약 ___원\n\n정확한 제작 단가는 CAD 도면 설계가 완료된 이후에 산출이 가능합니다.\n또한 보다 정확한 사양 확인과 원활한 상담을 위해 방문 상담을 권해드립니다.\n\nADDR\n\nPPP\n\n다시 한 번 문의 주심에 진심으로 감사드립니다.\n이예찬 드림',
      'CT 가견적': '000 담당자님 안녕하세요.\n코리팩 이예찬입니다.\n\n코리팩에 문의 주셔서 감사드립니다.\n\n보내주신 내용 확인 후 아래와 같이 안내드립니다.\n\nA형 박스 견적\n-규격: SIZE\n-재질: ___ / ___ 인쇄\n-수량: QTY개\n-단가: ___원 (부가세 별도)\n\n※ 배송비는 별도이며, 수지판비는 디자인 확정 후 추가됩니다. (예상 비용: 3~5만 원 내외)\n※ 제작 기간은 약 2주 소요됩니다.\n\nPPP\n\n다시 한 번 문의 주심에 깊이 감사드립니다.\n\n이예찬 드림',
      '견적서 발송': '000 담당자님 안녕하세요.\n코리팩 이예찬입니다.\n\n문의 주셔서 감사드립니다.\n\n문의하신 내용을 검토 후 견적서를 작성하여, 첨부파일로 전달드립니다.\n확인 후 궁금한 점이나 추가 문의 사항이 있으시면 명함에 기재된 메일 또는 연락처로 편하게 연락 부탁드립니다.\n\nPPP\n\n귀사의 원활한 업무 진행에 도움이 될 수 있도록 최선을 다하겠습니다.\n감사합니다.\n이예찬 드림',
      '샘플·방문상담': '000 담당자님 안녕하세요.\n이예찬입니다.\n\n문의 주셔서 진심으로 감사드립니다.\n\n보내주신 사양을 확인해보았으나, 현재 정보만으로는 정확한 견적 산출이 어려운 상황입니다.\n제작 형식뿐 아니라 종이 재질, 인쇄 및 후가공 방식 등 추가 사양이 함께 확정되어야 정확한 비용 안내가 가능합니다.\n\n저희는 제품 포장 작업까지 모두 대응 가능하며,\n정확한 비용 산정을 위해 실제 제품 사양과 포장 방식에 대한 확인이 필요합니다.\n가능하시다면 유사 패키지 이미지를 공유해 주시면 요구사항 파악에 큰 도움이 됩니다.\n\n또한 보다 정확한 상담을 위해 샘플을 보내주시거나 방문 상담도 가능하니 편하게 말씀 부탁드립니다.\n\nADDR\n\nPPP\n\n다시 한 번 문의 주심에 깊이 감사드립니다.\n이예찬 드림',
      '검토중': '000 담당자님 안녕하세요.\n코리팩 이예찬입니다.\n\n문의하신 내용을 확인했습니다.\n현재 요청하신 견적서를 정확하게 산출하기 위해 필요한 검토와 작업에 조금 더 시간이 소요되고 있습니다.\n더욱 만족스러운 결과를 드릴 수 있도록 최선을 다하고 있으며, 완료되는 즉시 빠르게 안내드리겠습니다.\n\n추가로 궁금하신 점이나 요청사항이 있으시면\n명함에 기재된 메일 또는 연락처로 언제든 편하게 문의 부탁드립니다.\n\nPPP\n\n귀사의 원활한 업무 진행에 도움이 될 수 있도록 최선을 다하겠습니다.\n감사합니다.\n이예찬 드림',
      '가견적 확인요청': '000 담당자님 안녕하세요.\n코리팩 이예찬입니다.\n\n이전에 전달드린 가견적 내용과 관련하여 확인 차 다시 한번 연락드립니다.\n\n가견적 내용 검토 후,\n궁금하신 점이나 추가로 문의 사항이 있으시면\n명함에 기재된 메일 또는 연락처로 편하게 말씀 부탁드립니다.\n\n참고로 가견적 기준은 아래와 같습니다.\n\nMOQ: QTY개 기준\n\n예상 단가: 개당 약 ___원\n\n확인 부탁드리며,\n좋은 방향으로 논의가 이어질 수 있도록 최선을 다하겠습니다.\n\n감사합니다.\n이예찬 드림',
      '문의 거절': '000 담당자님 안녕하세요.\n코리팩 이예찬입니다.\n\n문의 주셔서 진심으로 감사드립니다.\n\n보내주신 내용을 검토한 결과,\n아쉽게도 현재 저희 시스템으로는 요청하신 제품은 제작이 어려운 점 양해 부탁드립니다.\n도움을 드리지 못해 죄송합니다.\n\nPPP\n\n다시 한 번 문의 주신 데 깊이 감사드리며,\n앞으로도 도움이 필요하시면 언제든 편하게 말씀 부탁드립니다.\n\n감사합니다.\n이예찬 드림',
    },
    // 월별 인사말 (PPP 치환)
    greetings: {
      1:'2026년 새해를 맞아 작년에 이루지 못한 목표를 달성하시고,\n새롭게 세우신 계획들 또한 모두 이루시는 뜻깊은 한 해가 되시길 기원합니다.',
      2:'2월의 차가운 바람 속에도 따뜻한 기운이 함께 하기를 바랍니다.\n새해가 시작된 지 벌써 한 달이 지났습니다. 이 한 달 동안 이루고자 하셨던 목표들에 대해 점검하시며, 남은 시간 동안 더 큰 성과를 이루시기를 기원합니다.',
      3:'3월은 새로운 도약을 준비하는 달입니다. 지난 두 달을 돌아보며 계획을 점검하고, 더 큰 성장을 향해 나아가는 뜻깊은 시간이 되시길 바라고, 건강과 행복도 함께하는 달이 되시길 바랍니다.',
      4:'따뜻한 봄과 함께 시작된 4월, 귀사에 더욱 풍요롭고 의미 있는 한 달이 되시길 바랍니다.\n저희 또한 더욱 좋은 품질과 서비스로 보답할 수 있도록 최선을 다하겠습니다.',
      5:'산뜻한 5월의 시작과 함께, 귀사에도 기분 좋은 변화와 성장이 가득하길 바랍니다.\n저희도 더욱 신뢰받는 품질과 서비스로 보답할 수 있도록 노력하겠습니다.',
      6:'싱그러운 초여름의 시작, 6월을 맞아\n귀사에도 활기찬 에너지와 풍성한 결실이 함께하길 바랍니다.\n저희도 더욱 신뢰받는 품질과 서비스로 보답할 수 있도록 최선을 다하겠습니다.',
      7:'본격적인 여름이 시작되는 7월,\n귀사에도 활기찬 에너지와 시원한 성과가 가득하길 바랍니다.\n저희 역시 더욱 신뢰받는 품질과 서비스로 보답할 수 있도록 최선을 다하겠습니다.',
      8:'한여름의 열기 속에서도 귀사의 모든 여정이 순조롭고 유익하길 바랍니다.\n8월 한 달도 의미 있는 성과로 가득하시길 기원하며,\n저희도 한층 더 나은 품질과 서비스로 믿음에 보답하겠습니다.',
      9:'선선한 가을바람과 함께 9월, 귀사에 알찬 결실과 좋은 성과가 가득하시길 바랍니다.\n저희도 더욱 신뢰받는 품질과 서비스로 보답하겠습니다.',
      10:'청명한 가을 하늘처럼 귀사의 앞날도 맑고 순조롭기를 바랍니다.\n10월 한 달도 풍성한 결실로 가득하시길 기원합니다.',
      11:'한 해의 마무리를 준비하는 11월, 귀사에 따뜻하고 보람찬 시간이 되시길 바랍니다.\n저희도 끝까지 최선을 다해 보답하겠습니다.',
      12:'기온이 내려가 감기에 걸리기 쉬운 날씨입니다.\n옷차림에 신경 쓰시고\n올 한 해 잘 마무리하시길 바랍니다.',
    },
    // 견적용 지종 목록 (id, 표시명)
    papers: [
      { id:"AB270",   label:"AB 270g" },
      { id:"AB300",   label:"AB 300g" },
      { id:"AB350",   label:"AB 350g" },
      { id:"AB400",   label:"AB 400g" },
      { id:"AB295L",  label:"ABL 295g (라이트)" },
      { id:"ABL325",  label:"ABL 325g (라이트)" },
      { id:"ALK325",  label:"알리킹 325g" },
      { id:"ACPK300", label:"아코팩 300g" },
      { id:"ACPK350", label:"아코팩 350g" },
      { id:"BT350",   label:"뷰티팩 350g" },
      { id:"MK350",   label:"밍크지 Bold 350g" },
      { id:"CCP350",  label:"CCP 350g" },
      { id:"SC350",   label:"SC 350g (스노우)" },
      { id:"SC400",   label:"SC 400g (스노우)" },
    ],
    // 지대 단가표 [지종][판형] = 원/R (견적서 확인값). 관리자에서 추가·수정 가능.
    paperPrices: {
      "AB270":   { "4x62":231140 },
      "AB300":   { "ha4":245000,  "4x64":323454 },
      "AB350":   { "ha4":518196,  "4x62":378612,  "4x64":399651,  "guk2":292530 },
      "AB400":   { "4x62":427672, "4x64":427672,  "guk2":300888,  "46":455232 },
      "AB295L":  { "ha4":300747,  "ha2":319600,   "4x64":300747,  "4x62":318438, "guk2":208394 },
      "ABL325":  { "4x62":312032, "guk":243216,   "46":351036 },
      "ALK325":  { "4x62":253890, "ha2":311922,   "guk2":217217 },
      "ACPK300": { "ha4":357500,  "4x64":357500 },
      "ACPK350": { "ha4":580000,  "4x62":580000,  "4x64":517000 },
      "BT350":   { "ha4":465098 },
      "MK350":   { "ha4":743200,  "4x64":743200 },
      "CCP350":  { "ha4":547615 },
      "SC350":   { "4x64":190395 },
      "SC400":   { "4x64":213624 },
    },
  };

  // ─── DB 열기 ───
  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = (e) => {
        const d = e.target.result;
        if (!d.objectStoreNames.contains(INQ_STORE)) d.createObjectStore(INQ_STORE, { keyPath: 'id' });
        if (!d.objectStoreNames.contains(SET_STORE)) d.createObjectStore(SET_STORE, { keyPath: 'key' });
      };
      req.onsuccess = (e) => { db = e.target.result; resolve(db); };
      req.onerror = (e) => reject(e);
    });
  }

  // ─── 문의(inquiries) CRUD ───
  function inqPut(rec) {
    return new Promise((res, rej) => { const tx = db.transaction(INQ_STORE, 'readwrite'); tx.objectStore(INQ_STORE).put(rec); tx.oncomplete = res; tx.onerror = rej; });
  }
  function inqAll() {
    return new Promise((res, rej) => { const tx = db.transaction(INQ_STORE, 'readonly'); const r = tx.objectStore(INQ_STORE).getAll(); r.onsuccess = () => res(r.result); r.onerror = rej; });
  }
  function inqGet(id) {
    return new Promise((res, rej) => { const tx = db.transaction(INQ_STORE, 'readonly'); const r = tx.objectStore(INQ_STORE).get(id); r.onsuccess = () => res(r.result); r.onerror = rej; });
  }
  function inqDel(id) {
    return new Promise((res, rej) => { const tx = db.transaction(INQ_STORE, 'readwrite'); tx.objectStore(INQ_STORE).delete(id); tx.oncomplete = res; tx.onerror = rej; });
  }
  function inqClear() {
    return new Promise((res, rej) => { const tx = db.transaction(INQ_STORE, 'readwrite'); tx.objectStore(INQ_STORE).clear(); tx.oncomplete = res; tx.onerror = rej; });
  }

  // ─── 설정(settings) CRUD ───
  function setRaw(config) {
    return new Promise((res, rej) => { const tx = db.transaction(SET_STORE, 'readwrite'); tx.objectStore(SET_STORE).put({ key: SET_KEY, ...config }); tx.oncomplete = res; tx.onerror = rej; });
  }
  function getRaw() {
    return new Promise((res, rej) => { const tx = db.transaction(SET_STORE, 'readonly'); const r = tx.objectStore(SET_STORE).get(SET_KEY); r.onsuccess = () => res(r.result); r.onerror = rej; });
  }

  // 설정 초기화 (없으면 기본값 주입). deep clone 으로 기본값 오염 방지.
  async function ensureConfig() {
    let cfg = await getRaw();
    if (!cfg) {
      const fresh = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
      await setRaw(fresh);
      cfg = await getRaw();
      return cfg;
    }
    // 기존 사용자: 새로 추가된 최상위 필드가 없으면 기본값으로 보충 (버전 업 호환)
    let patched = false;
    for (const key of Object.keys(DEFAULT_CONFIG)) {
      if (cfg[key] === undefined) {
        cfg[key] = JSON.parse(JSON.stringify(DEFAULT_CONFIG[key]));
        patched = true;
      }
    }
    if (patched) { await setRaw(cfg); cfg = await getRaw(); }
    return cfg;
  }

  // 캐시된 설정 (앱 시작 시 load)
  let _config = null;
  async function loadConfig() { _config = await ensureConfig(); return _config; }
  function config() { return _config; }                 // 동기 접근용 (load 이후)
  async function saveConfig(newCfg) { _config = newCfg; await setRaw(newCfg); }

  // 기본값으로 리셋
  async function resetConfig() {
    const fresh = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
    await saveConfig(fresh);
    return fresh;
  }

  // ─── 초기화: DB 열고 설정 로드 ───
  async function init() {
    await open();
    await loadConfig();
  }

  return {
    init,
    // 문의
    inqPut, inqAll, inqGet, inqDel, inqClear,
    // 설정
    config, loadConfig, saveConfig, resetConfig,
    DEFAULT_CONFIG,
  };
})();
