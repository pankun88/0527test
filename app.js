// State Management
let state = {
  division: 'men_2', // Default: 남자 2부
  teams: [],         // Array of team objects
  matches: [],       // Array of match objects
  manualTiebreakers: {}, // Key: groupName, Value: array of team IDs in preferred order
  prelimType: {},    // Key: division_teamCount, Value: 'link' | 'league'
  theme: 'dark'
};

// Admin & Firebase settings
let isAdmin = false;

const firebaseConfig = {
  apiKey: "AIzaSyBUOI6q3TT3hSsToq7jGoA3JtpVa1jMfDc",
  authDomain: "test-jeju-volleyball.firebaseapp.com",
  projectId: "test-jeju-volleyball",
  storageBucket: "test-jeju-volleyball.firebasestorage.app",
  messagingSenderId: "250248311823",
  appId: "1:250248311823:web:3c2fc33653e55d6f749f7a",
  measurementId: "G-4PR7VEG2LZ"
};

let db = null;
let firebaseConnected = false;
let unsubscribeDoc = null;

// Tournament division configurations
const DIVISION_CONFIG = {
  men_1: {
    title: '남자 1부 (일반부)',
    courtWidth: '10.5m',
    courtLength: '21m',
    netHeight: '2.35m',
    courtWidthVal: 10.5,
    courtLengthVal: 21,
    netHeightVal: 2.35
  },
  men_2: {
    title: '남자 2부 (동호인)',
    courtWidth: '10.5m',
    courtLength: '21m',
    netHeight: '2.35m',
    courtWidthVal: 10.5,
    courtLengthVal: 21,
    netHeightVal: 2.35
  },
  women: {
    title: '여자부 (동호인)',
    courtWidth: '9m',
    courtLength: '18m',
    netHeight: '2.10m',
    courtWidthVal: 9,
    courtLengthVal: 18,
    netHeightVal: 2.10
  }
};

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
  loadState();
  initTheme();
  initFirebase();
  setupEventListeners();
  renderRosterInputs();
  switchTab('rules-tab');
  updateDivisionDisplay();
  updateAdminRoleUI();
  startSync();
  refreshUI();
  lucide.createIcons();
});

// Load & Save State
function loadState() {
  const savedState = localStorage.getItem('jeju_volleyball_state');
  if (savedState) {
    try {
      state = JSON.parse(savedState);
      if (!state.manualTiebreakers) state.manualTiebreakers = {};
      if (!state.prelimType) state.prelimType = {};
    } catch (e) {
      console.error("Failed to parse saved state, starting fresh.", e);
    }
  }
  
  // Recover Admin state from session
  if (sessionStorage.getItem('jeju_volleyball_is_admin') === 'true') {
    isAdmin = true;
  }
}

function saveState() {
  localStorage.setItem('jeju_volleyball_state', JSON.stringify(state));
  if (isAdmin) {
    pushStateToCloud();
  }
}

// Theme management
function initTheme() {
  document.documentElement.setAttribute('data-theme', state.theme || 'dark');
  updateThemeIcon();
}

function updateThemeIcon() {
  const icon = document.getElementById('theme-icon');
  const text = document.getElementById('theme-text');
  if (state.theme === 'light') {
    icon.setAttribute('data-lucide', 'moon');
    text.textContent = '다크 모드';
  } else {
    icon.setAttribute('data-lucide', 'sun');
    text.textContent = '라이트 모드';
  }
  lucide.createIcons();
}

// Setup Event Listeners
function setupEventListeners() {
  // Tab switching
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
      const tabId = item.getAttribute('data-tab');
      switchTab(tabId);
    });
  });

  // Theme toggle
  document.getElementById('theme-toggle').addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', state.theme);
    updateThemeIcon();
    saveState();
  });

  // Division selector
  document.getElementById('division-selector').addEventListener('change', (e) => {
    state.division = e.target.value;
    updateDivisionDisplay();
    startSync(); // Re-establish sync for new division document
    refreshUI();
    saveState();
  });

  // Roster inputs generator
  document.getElementById('quick-add-btn').addEventListener('click', () => {
    switchTab('teams-tab');
    document.getElementById('team-name-input').focus();
  });

  // Team Form Submit
  document.getElementById('team-form').addEventListener('submit', (e) => {
    e.preventDefault();
    saveTeam();
  });

  // Cancel edit
  document.getElementById('cancel-edit-btn').addEventListener('click', clearTeamForm);

  // Auto Schedule Matches
  document.getElementById('auto-schedule-btn').addEventListener('click', () => {
    if (confirm("기존 대진 일정 및 경기 결과가 모두 초기화됩니다. 계속하시겠습니까?")) {
      generateSchedule();
    }
  });

  // Save score modal button
  document.getElementById('save-score-btn').addEventListener('click', saveScore);

  // Save roster modal button
  document.getElementById('save-roster-btn').addEventListener('click', saveRoster);

  // Save tiebreaker modal button
  document.getElementById('save-tiebreaker-btn').addEventListener('click', saveTiebreakerOverrides);

  // Resolve tie-breaker manual trigger
  document.getElementById('resolve-tie-btn').addEventListener('click', openTiebreakerModal);

  // Print button
  document.getElementById('print-btn').addEventListener('click', () => {
    window.print();
  });

  // Export data
  document.getElementById('data-export-btn').addEventListener('click', exportData);

  // Import data triggers
  document.getElementById('data-import-btn').addEventListener('click', () => {
    document.getElementById('import-file').click();
  });
  document.getElementById('import-file').addEventListener('change', importData);

  // Reset database
  document.getElementById('reset-all-btn').addEventListener('click', () => {
    if (!isAdmin) return;
    if (confirm("정말로 모든 팀 데이터와 경기 일정을 완전히 초기화하시겠습니까? 이 작업은 되돌릴 수 없습니다.")) {
      localStorage.removeItem('jeju_volleyball_state');
      state = {
        division: 'men_2',
        teams: [],
        matches: [],
        manualTiebreakers: {},
        prelimType: {},
        theme: 'dark'
      };
      saveState();
      initTheme();
      updateDivisionDisplay();
      refreshUI();
      alert("전체 데이터가 초기화되었습니다.");
    }
  });

  // Admin Key Actions
  document.getElementById('admin-login-btn').addEventListener('click', () => {
    if (isAdmin) {
      isAdmin = false;
      sessionStorage.removeItem('jeju_volleyball_is_admin');
      updateAdminRoleUI();
      startSync();
      refreshUI();
      alert("로그아웃되었습니다. 관중 모드(읽기 전용)로 전환합니다.");
    } else {
      openModal('login-modal');
      document.getElementById('admin-passcode-input').focus();
    }
  });

  document.getElementById('login-submit-btn').addEventListener('click', submitAdminLogin);
  document.getElementById('admin-passcode-input').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') submitAdminLogin();
  });
}

// Tab switcher
function switchTab(tabId) {
  document.querySelectorAll('.tab-panel').forEach(panel => {
    panel.classList.remove('active');
  });
  document.querySelectorAll('.nav-item').forEach(item => {
    item.classList.remove('active');
  });

  const activePanel = document.getElementById(tabId);
  const activeItem = document.querySelector(`[data-tab="${tabId}"]`);
  
  if (activePanel && activeItem) {
    activePanel.classList.add('active');
    activeItem.classList.add('active');
    
    // Update headers
    const title = activeItem.querySelector('button').textContent.trim();
    document.getElementById('current-tab-title').textContent = title;
    
    let desc = "";
    if (tabId === 'rules-tab') desc = "대회 개요, 종목별 규격 및 공식 참가 자격 요건";
    else if (tabId === 'teams-tab') desc = "참가팀 관리 및 선수단 엔트리(최대 18인) 명단 작성";
    else if (tabId === 'prelims-tab') desc = "예선 경기별 순위 산출 및 링크제 대진 시각화 정보";
    else if (tabId === 'bracket-tab') desc = "예선 통과 팀 기반 결선 토너먼트 대진 및 진행 현황";
    else if (tabId === 'matches-tab') desc = "전체 대진 경기 일정 확인 및 세트 스코어 결과 기록";
    
    document.getElementById('current-tab-desc').textContent = desc;
  }
}

// Update Division Display Specs
function updateDivisionDisplay() {
  const config = DIVISION_CONFIG[state.division];
  if (!config) return;

  document.getElementById('court-division-title').textContent = config.title;
  document.getElementById('net-height-val').textContent = config.netHeight;
  document.getElementById('court-size-val').textContent = `${config.courtWidth} × ${config.courtLength}`;
  
  // Update SVGs text labels
  document.getElementById('court-width-lbl').textContent = `가로: ${config.courtWidth}`;
  document.getElementById('court-length-lbl').textContent = `세로: ${config.courtLength}`;
  
  // Adjust court aspect ratio if needed (Women's is 9x18, Men's is 10.5x21 - both are 1:2 ratio actually, so outer geometry remains same)
}

// Generate Player Input fields in modal
function renderRosterInputs() {
  const group1 = document.getElementById('player-inputs-group-1');
  const group2 = document.getElementById('player-inputs-group-2');
  
  group1.innerHTML = '';
  group2.innerHTML = '';
  
  for (let i = 1; i <= 15; i++) {
    const row = document.createElement('div');
    row.className = 'player-entry-row';
    row.innerHTML = `
      <input type="number" id="player-num-${i}" class="form-input player-num-input" placeholder="배번" min="1" max="99">
      <input type="text" id="player-name-${i}" class="form-input player-name-input" placeholder="선수명 ${i}">
    `;
    
    if (i <= 8) {
      group1.appendChild(row);
    } else {
      group2.appendChild(row);
    }
  }
}

// Refresh UI Elements
function refreshUI() {
  renderTeamList();
  renderPrelimStandings();
  renderMatches();
  renderFinalsBracket();
}

// Team Management functions
function saveTeam() {
  const teamId = document.getElementById('edit-team-id').value;
  const name = document.getElementById('team-name-input').value.trim();
  const color = document.getElementById('team-color-input').value.trim() || '화이트';
  const coach = document.getElementById('team-coach-input').value.trim() || '미지정';
  const staff1 = document.getElementById('team-staff1-input').value.trim();
  const staff2 = document.getElementById('team-staff2-input').value.trim();
  
  if (!name) {
    alert("팀 이름을 입력하세요.");
    return;
  }

  const staff = [];
  if (staff1) staff.push(staff1);
  if (staff2) staff.push(staff2);

  if (teamId) {
    // Edit existing team
    const teamIndex = state.teams.findIndex(t => t.id === teamId);
    if (teamIndex !== -1) {
      state.teams[teamIndex].name = name;
      state.teams[teamIndex].color = color;
      state.teams[teamIndex].coach = coach;
      state.teams[teamIndex].staff = staff;
    }
  } else {
    // Add new team
    const newTeam = {
      id: 'team_' + Date.now(),
      division: state.division,
      name: name,
      color: color,
      coach: coach,
      staff: staff,
      players: [] // Will edit in roster modal
    };
    state.teams.push(newTeam);
  }

  clearTeamForm();
  saveState();
  refreshUI();
}

function editTeam(id) {
  const team = state.teams.find(t => t.id === id);
  if (!team) return;

  document.getElementById('edit-team-id').value = team.id;
  document.getElementById('team-name-input').value = team.name;
  document.getElementById('team-color-input').value = team.color;
  document.getElementById('team-coach-input').value = team.coach;
  document.getElementById('team-staff1-input').value = team.staff[0] || '';
  document.getElementById('team-staff2-input').value = team.staff[1] || '';
  
  document.getElementById('form-card-title').innerHTML = `<i data-lucide="edit"></i> 팀 정보 수정`;
  document.getElementById('save-team-btn').innerHTML = `<i data-lucide="save"></i> 수정 완료`;
  document.getElementById('cancel-edit-btn').style.display = 'block';
  lucide.createIcons();
}

function deleteTeam(id) {
  if (confirm("이 팀을 삭제하시겠습니까? 팀 삭제 시 관련 경기 데이터에 영향을 미칠 수 있습니다.")) {
    state.teams = state.teams.filter(t => t.id !== id);
    // Also clean matches related to this team
    state.matches = state.matches.filter(m => m.teamA !== id && m.teamB !== id);
    saveState();
    refreshUI();
  }
}

function clearTeamForm() {
  document.getElementById('edit-team-id').value = '';
  document.getElementById('team-form').reset();
  document.getElementById('form-card-title').innerHTML = `<i data-lucide="user-plus"></i> 신규 참가팀 등록`;
  document.getElementById('save-team-btn').innerHTML = `<i data-lucide="check"></i> 등록 완료`;
  document.getElementById('cancel-edit-btn').style.display = 'none';
  lucide.createIcons();
}

function renderTeamList() {
  const container = document.getElementById('team-list');
  container.innerHTML = '';
  
  // Filter teams by active division
  const divTeams = state.teams.filter(t => t.division === state.division);
  document.getElementById('registered-teams-count').textContent = divTeams.length;

  if (divTeams.length === 0) {
    container.innerHTML = `
      <div class="alert-box info" style="grid-column: 1 / -1; margin-top: 0;">
        <i data-lucide="info"></i>
        <div class="alert-content">
          <h4>등록된 참가팀이 없습니다.</h4>
          <p>좌측의 입력 창 또는 우측 상단의 '팀 추가하기'를 이용하여 대회에 참가할 팀을 추가하세요.</p>
        </div>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  divTeams.forEach(team => {
    const card = document.createElement('div');
    card.className = 'team-card';
    
    const playersCount = team.players ? team.players.length : 0;
    const rosterTotal = playersCount + 1 + (team.staff ? team.staff.length : 0); // players + coach + staff
    
    let badgeClass = 'success';
    if (playersCount === 0) badgeClass = 'warning';
    else if (playersCount > 15 || rosterTotal > 18) badgeClass = 'error';

    card.innerHTML = `
      <div class="team-card-header">
        <h4 class="team-card-title">
          <span class="team-badge" style="color: ${getUniformColorHex(team.color)};"></span>
          ${escapeHtml(team.name)}
        </h4>
        <div class="team-card-actions">
          <button class="icon-btn" onclick="openRosterModal('${team.id}')" title="${isAdmin ? '엔트리 관리' : '엔트리 조회'}">
            <i data-lucide="${isAdmin ? 'user-check' : 'eye'}"></i>
          </button>
          <button class="icon-btn admin-only" onclick="editTeam('${team.id}')" title="팀 정보 수정">
            <i data-lucide="edit-3"></i>
          </button>
          <button class="icon-btn delete admin-only" onclick="deleteTeam('${team.id}')" title="팀 삭제">
            <i data-lucide="trash"></i>
          </button>
        </div>
      </div>
      <div class="team-info-list">
        <div class="team-info-row">
          <span>색상:</span>
          <span class="team-info-val">${escapeHtml(team.color)}</span>
        </div>
        <div class="team-info-row">
          <span>감독:</span>
          <span class="team-info-val">${escapeHtml(team.coach)}</span>
        </div>
        <div class="team-info-row">
          <span>임원:</span>
          <span class="team-info-val">${team.staff && team.staff.length > 0 ? escapeHtml(team.staff.join(', ')) : '없음'}</span>
        </div>
      </div>
      <span class="roster-count ${badgeClass}" onclick="openRosterModal('${team.id}')" style="cursor:pointer;">
        엔트리: ${playersCount}/15명 (총 ${rosterTotal}/18명)
      </span>
    `;
    container.appendChild(card);
  });
  lucide.createIcons();
}

function getUniformColorHex(colorName) {
  const colors = {
    '레드': '#ef4444', '빨강': '#ef4444',
    '블루': '#3b82f6', '파랑': '#3b82f6',
    '그린': '#10b981', '초록': '#10b981',
    '옐로우': '#f59e0b', '노랑': '#f59e0b',
    '네이비': '#1e3a8a', '곤색': '#1e3a8a',
    '블랙': '#111827', '검정': '#111827',
    '화이트': '#ffffff', '흰색': '#ffffff',
    '오렌지': '#f97316', '주황': '#f97316'
  };
  return colors[colorName.trim()] || '#30e8bf';
}

// Roster Modal Functions
function openRosterModal(teamId) {
  const team = state.teams.find(t => t.id === teamId);
  if (!team) return;

  document.getElementById('roster-team-id').value = teamId;
  
  const title = document.getElementById('roster-modal-title');
  const saveBtn = document.getElementById('save-roster-btn');
  
  if (isAdmin) {
    title.textContent = `${team.name} 선수단 엔트리 등록`;
    saveBtn.style.display = 'block';
  } else {
    title.textContent = `${team.name} 선수단 엔트리 조회`;
    saveBtn.style.display = 'none';
  }

  // Clear and lock/unlock inputs
  for (let i = 1; i <= 15; i++) {
    const numInput = document.getElementById(`player-num-${i}`);
    const nameInput = document.getElementById(`player-name-${i}`);
    numInput.value = '';
    nameInput.value = '';
    numInput.disabled = !isAdmin;
    nameInput.disabled = !isAdmin;
  }

  // Populate inputs if players exist
  if (team.players && team.players.length > 0) {
    team.players.forEach((p, idx) => {
      if (idx < 15) {
        document.getElementById(`player-num-${idx+1}`).value = p.number || '';
        document.getElementById(`player-name-${idx+1}`).value = p.name || '';
      }
    });
  }

  openModal('roster-modal');
}

function saveRoster() {
  const teamId = document.getElementById('roster-team-id').value;
  const team = state.teams.find(t => t.id === teamId);
  if (!team) return;

  const players = [];
  const activeNumbers = new Set();
  let duplicateWarning = false;

  for (let i = 1; i <= 15; i++) {
    const numVal = document.getElementById(`player-num-${i}`).value.trim();
    const nameVal = document.getElementById(`player-name-${i}`).value.trim();
    
    if (nameVal) {
      if (numVal) {
        if (activeNumbers.has(numVal)) {
          duplicateWarning = true;
        }
        activeNumbers.add(numVal);
      }
      players.push({
        number: numVal ? parseInt(numVal) : null,
        name: nameVal
      });
    }
  }

  if (duplicateWarning) {
    if (!confirm("동일한 배번이 여러 명 등록되었습니다. 그래도 저장하시겠습니까?")) {
      return;
    }
  }

  team.players = players;
  saveState();
  closeModal('roster-modal');
  refreshUI();
}

// Modal open/close utilities
function openModal(id) {
  document.getElementById(id).classList.add('active');
}

function closeModal(id) {
  document.getElementById(id).classList.remove('active');
}

// Match Scheduler Generator
function generateSchedule() {
  const divTeams = state.teams.filter(t => t.division === state.division);
  const count = divTeams.length;

  if (count < 3) {
    alert("경기를 자동 예약하기 위해서는 최소 3개 팀 이상 등록해야 합니다.");
    return;
  }

  // Clean previous matches of this division
  state.matches = state.matches.filter(m => {
    // Keep matches of other divisions
    const teamAObj = state.teams.find(t => t.id === m.teamA);
    const teamBObj = state.teams.find(t => t.id === m.teamB);
    return (teamAObj && teamAObj.division !== state.division) || (teamBObj && teamBObj.division !== state.division);
  });
  
  // Clear manual tiebreakers of this division
  Object.keys(state.manualTiebreakers).forEach(key => {
    if (key.startsWith(state.division)) {
      delete state.manualTiebreakers[key];
    }
  });

  const divisionMatches = [];
  
  if (count === 3) {
    // 3 teams: 1 group full league
    const groupMatches = scheduleRoundRobin(divTeams, 'A');
    divisionMatches.push(...groupMatches);
  }
  else if (count === 4 || count === 5) {
    // 4~5 teams: Check toggle. Default: League (user can customize in UI, let's defaults to Link for 4 teams, League for 5)
    const key = `${state.division}_${count}`;
    const type = state.prelimType[key] || (count === 4 ? 'link' : 'league');
    state.prelimType[key] = type;
    
    if (type === 'link') {
      const linkMatches = scheduleLinkSystem(divTeams, 'A');
      divisionMatches.push(...linkMatches);
    } else {
      const groupMatches = scheduleRoundRobin(divTeams, 'A');
      divisionMatches.push(...groupMatches);
    }
  }
  else if (count === 6) {
    // 6 teams: 2 groups of 3 (League)
    const grpA = divTeams.slice(0, 3);
    const grpB = divTeams.slice(3, 6);
    divisionMatches.push(...scheduleRoundRobin(grpA, 'A'));
    divisionMatches.push(...scheduleRoundRobin(grpB, 'B'));
  }
  else if (count === 7) {
    // 7 teams: Group A (3 teams League), Group B (4 teams Link)
    const grpA = divTeams.slice(0, 3);
    const grpB = divTeams.slice(3, 7);
    
    state.prelimType[`${state.division}_B`] = 'link'; // Set Group B as link system
    divisionMatches.push(...scheduleRoundRobin(grpA, 'A'));
    divisionMatches.push(...scheduleLinkSystem(grpB, 'B'));
  }
  else if (count === 8) {
    // 8 teams: Group A (4 teams Link), Group B (4 teams Link)
    const grpA = divTeams.slice(0, 4);
    const grpB = divTeams.slice(4, 8);
    
    state.prelimType[`${state.division}_A`] = 'link';
    state.prelimType[`${state.division}_B`] = 'link';
    divisionMatches.push(...scheduleLinkSystem(grpA, 'A'));
    divisionMatches.push(...scheduleLinkSystem(grpB, 'B'));
  }
  else if (count === 9) {
    // 9 teams: 3 groups of 3 (League)
    const grpA = divTeams.slice(0, 3);
    const grpB = divTeams.slice(3, 6);
    const grpC = divTeams.slice(6, 9);
    
    divisionMatches.push(...scheduleRoundRobin(grpA, 'A'));
    divisionMatches.push(...scheduleRoundRobin(grpB, 'B'));
    divisionMatches.push(...scheduleRoundRobin(grpC, 'C'));
  }
  else {
    // Over 9 teams: Dynamic split into 2/3/4 groups (Fallback standard league setup)
    const numGroups = Math.ceil(count / 4);
    const groups = Array.from({ length: numGroups }, () => []);
    divTeams.forEach((t, idx) => {
      groups[idx % numGroups].push(t);
    });
    
    groups.forEach((grp, grpIdx) => {
      const label = String.fromCharCode(65 + grpIdx); // A, B, C, D...
      divisionMatches.push(...scheduleRoundRobin(grp, label));
    });
  }

  // Assign IDs and save
  divisionMatches.forEach((m, idx) => {
    m.id = `${state.division}_m_${Date.now()}_${idx}`;
    m.matchNumber = idx + 1;
    state.matches.push(m);
  });

  // Generate blank bracket structure as well
  generateFinalsStructure();

  saveState();
  refreshUI();
}

// Generate Bracket matches structure
function generateFinalsStructure() {
  const divTeams = state.teams.filter(t => t.division === state.division);
  const count = divTeams.length;
  
  // Clean existing final stage matches for this division
  state.matches = state.matches.filter(m => !(m.stage === 'final' && m.id.startsWith(state.division)));

  if (count <= 3) {
    // Just 2-team finals
    state.matches.push({
      id: `${state.division}_f_final`,
      matchNumber: 100,
      stage: 'final',
      group: '결선',
      round: '결승',
      teamA: '',
      teamB: '',
      teamASource: '예선 1위',
      teamBSource: '예선 2위',
      scores: { set1: {a:0, b:0}, set2: {a:0, b:0}, set3: {a:0, b:0} },
      status: 'pending',
      winner: ''
    });
  }
  else if (count >= 4 && count <= 8) {
    // 4-team Semifinals (4강)
    // SF 1: A1 vs B2 (or A1 vs A4/A2 if single group)
    // SF 2: B1 vs A2 (or A2 vs A3 if single group)
    const isSingleGroup = (count <= 5 && (state.prelimType[`${state.division}_${count}`] !== 'league'));
    
    state.matches.push({
      id: `${state.division}_f_sf1`,
      matchNumber: 101,
      stage: 'final',
      group: '결선',
      round: '4강',
      teamA: '',
      teamB: '',
      teamASource: isSingleGroup ? '예선 1위' : 'A조 1위',
      teamBSource: isSingleGroup ? '예선 4위' : 'B조 2위',
      scores: { set1: {a:0, b:0}, set2: {a:0, b:0}, set3: {a:0, b:0} },
      status: 'pending',
      winner: ''
    });
    
    state.matches.push({
      id: `${state.division}_f_sf2`,
      matchNumber: 102,
      stage: 'final',
      group: '결선',
      round: '4강',
      teamA: '',
      teamB: '',
      teamASource: isSingleGroup ? '예선 2위' : 'B조 1위',
      teamBSource: isSingleGroup ? '예선 3위' : 'A조 2위',
      scores: { set1: {a:0, b:0}, set2: {a:0, b:0}, set3: {a:0, b:0} },
      status: 'pending',
      winner: ''
    });

    state.matches.push({
      id: `${state.division}_f_final`,
      matchNumber: 103,
      stage: 'final',
      group: '결선',
      round: '결승',
      teamA: '',
      teamB: '',
      teamASource: '4강 1경기 승자',
      teamBSource: '4강 2경기 승자',
      scores: { set1: {a:0, b:0}, set2: {a:0, b:0}, set3: {a:0, b:0} },
      status: 'pending',
      winner: ''
    });
  }
  else if (count === 9) {
    // 9 teams: 6-team bracket (6강)
    // QF 1: C1 vs A2
    // QF 2: B2 vs C2
    // SF 1: A1 vs Winner QF 2
    // SF 2: B1 vs Winner QF 1
    // Final: Winner SF1 vs Winner SF2
    state.matches.push({
      id: `${state.division}_f_qf1`,
      matchNumber: 101,
      stage: 'final',
      group: '결선',
      round: '6강',
      teamA: '',
      teamB: '',
      teamASource: 'C조 1위',
      teamBSource: 'A조 2위',
      scores: { set1: {a:0, b:0}, set2: {a:0, b:0}, set3: {a:0, b:0} },
      status: 'pending',
      winner: ''
    });

    state.matches.push({
      id: `${state.division}_f_qf2`,
      matchNumber: 102,
      stage: 'final',
      group: '결선',
      round: '6강',
      teamA: '',
      teamB: '',
      teamASource: 'B조 2위',
      teamBSource: 'C조 2위',
      scores: { set1: {a:0, b:0}, set2: {a:0, b:0}, set3: {a:0, b:0} },
      status: 'pending',
      winner: ''
    });

    state.matches.push({
      id: `${state.division}_f_sf1`,
      matchNumber: 103,
      stage: 'final',
      group: '결선',
      round: '4강',
      teamA: '',
      teamB: '',
      teamASource: 'A조 1위',
      teamBSource: '6강 2경기 승자',
      scores: { set1: {a:0, b:0}, set2: {a:0, b:0}, set3: {a:0, b:0} },
      status: 'pending',
      winner: ''
    });

    state.matches.push({
      id: `${state.division}_f_sf2`,
      matchNumber: 104,
      stage: 'final',
      group: '결선',
      round: '4강',
      teamA: '',
      teamB: '',
      teamASource: 'B조 1위',
      teamBSource: '6강 1경기 승자',
      scores: { set1: {a:0, b:0}, set2: {a:0, b:0}, set3: {a:0, b:0} },
      status: 'pending',
      winner: ''
    });

    state.matches.push({
      id: `${state.division}_f_final`,
      matchNumber: 105,
      stage: 'final',
      group: '결선',
      round: '결승',
      teamA: '',
      teamB: '',
      teamASource: '4강 1경기 승자',
      teamBSource: '4강 2경기 승자',
      scores: { set1: {a:0, b:0}, set2: {a:0, b:0}, set3: {a:0, b:0} },
      status: 'pending',
      winner: ''
    });
  }
}

// Berger Tables / Round Robin Scheduler
function scheduleRoundRobin(teamList, groupLabel) {
  const n = teamList.length;
  const list = [...teamList];
  
  if (n % 2 !== 0) {
    list.push({ id: 'bye', name: 'BYE' });
  }
  
  const numTeams = list.length;
  const numRounds = numTeams - 1;
  const matches = [];

  for (let r = 0; r < numRounds; r++) {
    for (let i = 0; i < numTeams / 2; i++) {
      const home = list[i];
      const away = list[numTeams - 1 - i];
      
      if (home.id !== 'bye' && away.id !== 'bye') {
        matches.push({
          stage: 'prelim',
          group: groupLabel,
          round: `예선 ${r+1}라운드`,
          teamA: home.id,
          teamB: away.id,
          scores: {
            set1: { a: 0, b: 0 },
            set2: { a: 0, b: 0 },
            set3: { a: 0, b: 0 }
          },
          status: 'pending',
          winner: ''
        });
      }
    }
    
    // Rotate teams (except first)
    list.splice(1, 0, list.pop());
  }
  
  return matches;
}

// Link System Scheduler
function scheduleLinkSystem(teamList, groupLabel) {
  const n = teamList.length;
  const matches = [];

  if (n < 3) return [];

  // Draw polygon edges
  // Teams are linked: 0-1, 1-2, 2-3, ... (n-1)-0
  for (let i = 0; i < n; i++) {
    const teamA = teamList[i];
    const teamB = teamList[(i + 1) % n];
    
    matches.push({
      stage: 'prelim',
      group: groupLabel,
      round: `예선 링크제 매치`,
      teamA: teamA.id,
      teamB: teamB.id,
      scores: {
        set1: { a: 0, b: 0 },
        set2: { a: 0, b: 0 },
        set3: { a: 0, b: 0 }
      },
      status: 'pending',
      winner: ''
    });
  }

  return matches;
}

// Standings Engine
function calculateStandings(groupLabel) {
  const divTeams = state.teams.filter(t => t.division === state.division);
  const divMatches = state.matches.filter(m => m.id.startsWith(state.division));
  
  // Find teams in this group
  let groupTeams = [];
  if (divTeams.length <= 5) {
    groupTeams = divTeams; // Single group
  } else {
    // Multi-group split: need to map teams to groups. We determine group by their matches!
    const groupTeamIds = new Set();
    divMatches.filter(m => m.stage === 'prelim' && m.group === groupLabel).forEach(m => {
      groupTeamIds.add(m.teamA);
      groupTeamIds.add(m.teamB);
    });
    groupTeams = divTeams.filter(t => groupTeamIds.has(t.id));
  }

  if (groupTeams.length === 0) return [];

  // Initialize standing stats
  let standings = groupTeams.map(team => ({
    id: team.id,
    name: team.name,
    played: 0,
    wins: 0,
    losses: 0,
    setsWon: 0,
    setsLost: 0,
    pointsWon: 0,
    pointsLost: 0,
    isDisqualified: false // Checked if they have a forfeit or manual DQ status
  }));

  // Map matches in this group
  const groupMatches = divMatches.filter(m => m.stage === 'prelim' && (divTeams.length <= 5 || m.group === groupLabel));

  // Determine if any team has forfeited (disqualified team)
  groupMatches.forEach(m => {
    if (m.status === 'forfeitA') {
      const t = standings.find(s => s.id === m.teamA);
      if (t) t.isDisqualified = true;
    }
    if (m.status === 'forfeitB') {
      const t = standings.find(s => s.id === m.teamB);
      if (t) t.isDisqualified = true;
    }
  });

  // Calculate scores
  groupMatches.forEach(m => {
    if (m.status === 'pending') return;

    const teamA = standings.find(s => s.id === m.teamA);
    const teamB = standings.find(s => s.id === m.teamB);

    if (!teamA || !teamB) return;

    teamA.played++;
    teamB.played++;

    // Calculate sets
    let setsA = 0;
    let setsB = 0;
    
    if (m.status === 'forfeitA') {
      setsA = 0;
      setsB = 2;
    } else if (m.status === 'forfeitB') {
      setsA = 2;
      setsB = 0;
    } else {
      // Normal or forfeit
      const s1a = m.scores.set1.a;
      const s1b = m.scores.set1.b;
      const s2a = m.scores.set2.a;
      const s2b = m.scores.set2.b;
      const s3a = m.scores.set3.a;
      const s3b = m.scores.set3.b;

      if (s1a > s1b) setsA++; else if (s1b > s1a) setsB++;
      if (s2a > s2b) setsA++; else if (s2b > s2a) setsB++;
      if (setsA < 2 && setsB < 2) {
        if (s3a > s3b) setsA++; else if (s3b > s3a) setsB++;
      }
    }

    teamA.setsWon += setsA;
    teamA.setsLost += setsB;
    teamB.setsWon += setsB;
    teamB.setsLost += setsA;

    if (setsA > setsB) {
      teamA.wins++;
      teamB.losses++;
    } else {
      teamB.wins++;
      teamA.losses++;
    }

    // Calculate points (forfeit points are NOT added to points ratio as per rules)
    if (m.status === 'completed') {
      const s1a = m.scores.set1.a;
      const s1b = m.scores.set1.b;
      const s2a = m.scores.set2.a;
      const s2b = m.scores.set2.b;
      const s3a = m.scores.set3.a;
      const s3b = m.scores.set3.b;

      let matchPointsA = s1a + s2a;
      let matchPointsB = s1b + s2b;
      if (setsA === 1 && setsB === 1 || (s3a > 0 || s3b > 0)) {
        matchPointsA += s3a;
        matchPointsB += s3b;
      }

      teamA.pointsWon += matchPointsA;
      teamA.pointsLost += matchPointsB;
      teamB.pointsWon += matchPointsB;
      teamB.pointsLost += matchPointsA;
    }
  });

  // Calculate Ratios
  standings.forEach(t => {
    t.setRatio = t.setsLost === 0 ? (t.setsWon > 0 ? 99.0 : 0.0) : Math.floor((t.setsWon / t.setsLost) * 10000) / 10000;
    t.pointRatio = t.pointsLost === 0 ? (t.pointsWon > 0 ? 99.0 : 0.0) : Math.floor((t.pointsWon / t.pointsLost) * 10000) / 10000;
  });

  // Sorting with Tie-breaker Rule
  // 1. Wins (승수)
  // 2. Set Ratio (세트득실률)
  // 3. Representative meeting override (대표자회의)
  // 4. Point Ratio (점수득실률)
  // Special exception: If teams are tied on Wins, check if there's a disqualified (몰수) team.
  // "예선리그 승패 동률로 순위 결정시 몰수 팀과의 경기결과는 제외한다."
  // So, if two or more teams are tied in wins, we run a special check:
  // - Extract those tied teams.
  // - Re-calculate their stats (wins, sets, points) ONLY among matches NOT involving the disqualified (isDisqualified=true) teams.
  // - Re-evaluate their ordering based on these filtered stats.

  // Let's implement this sorting recursively or via a custom comparator
  standings.sort((t1, t2) => {
    // 1. Wins
    if (t2.wins !== t1.wins) {
      return t2.wins - t1.wins;
    }
    
    // Check if we have a disqualified team in the group
    const hasDqTeam = standings.some(s => s.isDisqualified);
    if (hasDqTeam) {
      // We must recalculate the stats for t1 and t2 excluding matches with disqualified teams
      const stats1 = getFilteredStats(t1.id, groupMatches);
      const stats2 = getFilteredStats(t2.id, groupMatches);
      
      // Compare filtered wins
      if (stats2.wins !== stats1.wins) return stats2.wins - stats1.wins;
      // Compare filtered set ratio
      if (stats2.setRatio !== stats1.setRatio) return stats2.setRatio - stats1.setRatio;
      
      // Check manual tiebreaker overrides
      const overrideVal = checkManualTiebreaker(groupLabel, t1.id, t2.id);
      if (overrideVal !== 0) return overrideVal;
      
      // Compare filtered point ratio
      if (stats2.pointRatio !== stats1.pointRatio) return stats2.pointRatio - stats1.pointRatio;
    } else {
      // No DQ team - normal tie breaking
      // 2. Set Ratio
      if (t2.setRatio !== t1.setRatio) {
        return t2.setRatio - t1.setRatio;
      }

      // 3. Representative Meeting Override (대표자회의)
      const overrideVal = checkManualTiebreaker(groupLabel, t1.id, t2.id);
      if (overrideVal !== 0) return overrideVal;

      // 4. Point Ratio
      if (t2.pointRatio !== t1.pointRatio) {
        return t2.pointRatio - t1.pointRatio;
      }
    }

    return 0; // Absolute tie
  });

  return standings;
}

// Recalculate stats for a team by excluding matches with disqualified teams
function getFilteredStats(teamId, allMatches) {
  const dqTeams = new Set();
  
  // Find all teams that have forfeited
  allMatches.forEach(m => {
    if (m.status === 'forfeitA') dqTeams.add(m.teamA);
    if (m.status === 'forfeitB') dqTeams.add(m.teamB);
  });

  let wins = 0;
  let setsWon = 0;
  let setsLost = 0;
  let pointsWon = 0;
  let pointsLost = 0;

  allMatches.forEach(m => {
    if (m.status === 'pending') return;
    
    // Exclude matches involving any disqualified team
    if (dqTeams.has(m.teamA) || dqTeams.has(m.teamB)) return;
    
    if (m.teamA !== teamId && m.teamB !== teamId) return;

    let isTeamA = m.teamA === teamId;
    let setsA = 0;
    let setsB = 0;

    const s1a = m.scores.set1.a;
    const s1b = m.scores.set1.b;
    const s2a = m.scores.set2.a;
    const s2b = m.scores.set2.b;
    const s3a = m.scores.set3.a;
    const s3b = m.scores.set3.b;

    if (s1a > s1b) setsA++; else if (s1b > s1a) setsB++;
    if (s2a > s2b) setsA++; else if (s2b > s2a) setsB++;
    if (setsA < 2 && setsB < 2) {
      if (s3a > s3b) setsA++; else if (s3b > s3a) setsB++;
    }

    if (isTeamA) {
      setsWon += setsA;
      setsLost += setsB;
      if (setsA > setsB) wins++;
      if (m.status === 'completed') {
        pointsWon += s1a + s2a + (setsA === 1 && setsB === 1 ? s3a : 0);
        pointsLost += s1b + s2b + (setsA === 1 && setsB === 1 ? s3b : 0);
      }
    } else {
      setsWon += setsB;
      setsLost += setsA;
      if (setsB > setsA) wins++;
      if (m.status === 'completed') {
        pointsWon += s1b + s2b + (setsA === 1 && setsB === 1 ? s3b : 0);
        pointsLost += s1a + s2a + (setsA === 1 && setsB === 1 ? s3a : 0);
      }
    }
  });

  return {
    wins,
    setRatio: setsLost === 0 ? (setsWon > 0 ? 99.0 : 0.0) : setsWon / setsLost,
    pointRatio: pointsLost === 0 ? (pointsWon > 0 ? 99.0 : 0.0) : pointsWon / pointsLost
  };
}

// Check if user has entered manual tie breaker override
function checkManualTiebreaker(groupLabel, t1Id, t2Id) {
  const key = `${state.division}_${groupLabel}`;
  const overrides = state.manualTiebreakers[key];
  if (overrides && overrides.length > 0) {
    const idx1 = overrides.indexOf(t1Id);
    const idx2 = overrides.indexOf(t2Id);
    if (idx1 !== -1 && idx2 !== -1) {
      return idx1 - idx2; // Lower index is higher rank
    }
  }
  return 0;
}

// Find tie breaker candidates (teams tied in wins and setRatio)
function getTiedTeamsForGroup(groupLabel) {
  const standings = calculateStandings(groupLabel);
  if (standings.length < 2) return [];

  const ties = [];
  for (let i = 0; i < standings.length - 1; i++) {
    const t1 = standings[i];
    const t2 = standings[i+1];
    
    // Check if wins and setRatio are equal
    if (t1.wins === t2.wins && t1.setRatio === t2.setRatio) {
      let foundGroup = ties.find(g => g.some(t => t.id === t1.id));
      if (foundGroup) {
        if (!foundGroup.some(t => t.id === t2.id)) {
          foundGroup.push(t2);
        }
      } else {
        ties.push([t1, t2]);
      }
    }
  }
  return ties;
}

// Render Standings and Tabs
function renderPrelimStandings() {
  const divTeams = state.teams.filter(t => t.division === state.division);
  const count = divTeams.length;

  const tabContainer = document.getElementById('group-tabs');
  tabContainer.innerHTML = '';

  let groups = ['A'];
  if (count === 6 || count === 7 || count === 8) {
    groups = ['A', 'B'];
  } else if (count === 9) {
    groups = ['A', 'B', 'C'];
  } else if (count > 9) {
    const numGroups = Math.ceil(count / 4);
    groups = Array.from({ length: numGroups }, (_, i) => String.fromCharCode(65 + i));
  }

  // Get currently active group tab (or default to first)
  let activeGroup = localStorage.getItem('jeju_volleyball_active_group') || 'A';
  if (!groups.includes(activeGroup)) activeGroup = groups[0];

  groups.forEach(g => {
    const btn = document.createElement('button');
    btn.className = `group-tab-btn ${g === activeGroup ? 'active' : ''}`;
    btn.textContent = `${g}조`;
    btn.addEventListener('click', () => {
      localStorage.setItem('jeju_volleyball_active_group', g);
      renderPrelimStandings();
    });
    tabContainer.appendChild(btn);
  });

  document.getElementById('standing-group-title').innerHTML = `<i data-lucide="award"></i> 예선 ${activeGroup}조 순위표`;
  
  // Calculate standings
  const standings = calculateStandings(activeGroup);
  const tbody = document.getElementById('standings-tbody');
  tbody.innerHTML = '';

  if (standings.length === 0) {
    tbody.innerHTML = `<tr><td colspan="11" style="text-align:center; padding: 20px;">경기를 예약하거나 참가팀을 등록해 주세요.</td></tr>`;
    return;
  }

  standings.forEach((t, index) => {
    const tr = document.createElement('tr');
    
    // Color code seeding highlights
    if (index === 0) tr.className = 'qualify-seed-1';
    else if (index === 1) tr.className = 'qualify-seed-2';

    const setRatioStr = t.setsLost === 0 ? (t.setsWon > 0 ? 'MAX' : '0.0000') : t.setRatio.toFixed(4);
    const pointRatioStr = t.pointsLost === 0 ? (t.pointsWon > 0 ? 'MAX' : '0.0000') : t.pointRatio.toFixed(4);

    tr.innerHTML = `
      <td class="rank-col">${index + 1}</td>
      <td class="team-name-col">${escapeHtml(t.name)} ${t.isDisqualified ? '<span style="color:var(--danger); font-size:0.75rem;">(몰수)</span>' : ''}</td>
      <td class="num-col">${t.played}</td>
      <td class="num-col">${t.wins}</td>
      <td class="num-col">${t.losses}</td>
      <td class="num-col">${t.setsWon}</td>
      <td class="num-col">${t.setsLost}</td>
      <td class="ratio-col">${setRatioStr}</td>
      <td class="num-col">${t.pointsWon}</td>
      <td class="num-col">${t.pointsLost}</td>
      <td class="ratio-col">${pointRatioStr}</td>
    `;
    tbody.appendChild(tr);
  });

  // Render Link System graph if applicable
  renderLinkGraph(activeGroup);
  
  // Auto check for tie-breakers
  const tiedGroups = getTiedTeamsForGroup(activeGroup);
  const tieBtn = document.getElementById('resolve-tie-btn');
  if (tiedGroups.length > 0) {
    tieBtn.style.display = 'block';
    tieBtn.classList.add('btn-primary'); // Highlight it
  } else {
    tieBtn.style.display = 'none';
  }
}

// Link System Graph Visualizer (renders SVG graph)
function renderLinkGraph(groupLabel) {
  const svg = document.getElementById('link-graph-svg');
  svg.innerHTML = '';

  const divTeams = state.teams.filter(t => t.division === state.division);
  const count = divTeams.length;
  
  // Verify if this group is link system
  const key = count <= 5 ? `${state.division}_${count}` : `${state.division}_${groupLabel}`;
  const isLink = state.prelimType[key] === 'link';

  document.getElementById('visualizer-card-title').innerHTML = isLink ? `<i data-lucide="share-2"></i> 링크제 대진 구조` : `<i data-lucide="grid"></i> 조별리그 대진 구조`;
  document.getElementById('visualizer-desc').textContent = isLink 
    ? "바로 옆에 연결된 인접 팀들하고만 예선 경기를 치릅니다. (모든 팀 동일하게 2경기 배정)" 
    : "조 내부의 모든 상대와 경기를 치르는 풀리그 경기 방식입니다.";

  // Find teams in this group
  let groupTeams = [];
  if (count <= 5) {
    groupTeams = divTeams;
  } else {
    const divMatches = state.matches.filter(m => m.id.startsWith(state.division));
    const groupTeamIds = new Set();
    divMatches.filter(m => m.stage === 'prelim' && m.group === groupLabel).forEach(m => {
      groupTeamIds.add(m.teamA);
      groupTeamIds.add(m.teamB);
    });
    groupTeams = divTeams.filter(t => groupTeamIds.has(t.id));
  }

  const n = groupTeams.length;
  if (n === 0) return;

  const width = 300;
  const height = 300;
  const cx = width / 2;
  const cy = height / 2;
  const r = 90; // Node radius placement

  // Calculate coordinates of nodes
  const nodes = groupTeams.map((team, i) => {
    const angle = (i * 2 * Math.PI) / n - Math.PI / 2; // Start from top
    return {
      id: team.id,
      name: team.name,
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle)
    };
  });

  // Fetch matches in this group
  const groupMatches = state.matches.filter(m => 
    m.stage === 'prelim' && 
    (count <= 5 ? true : m.group === groupLabel) && 
    m.id.startsWith(state.division)
  );

  // Draw edges (lines)
  // For Link System, we only have links between adjacent nodes.
  // For League, we draw links between all nodes.
  if (isLink) {
    for (let i = 0; i < n; i++) {
      const nodeA = nodes[i];
      const nodeB = nodes[(i + 1) % n];
      
      // Find matching scheduled match
      const m = groupMatches.find(match => 
        (match.teamA === nodeA.id && match.teamB === nodeB.id) ||
        (match.teamA === nodeB.id && match.teamB === nodeA.id)
      );

      drawEdge(svg, nodeA, nodeB, m);
    }
  } else {
    // Full League - Draw all pairs
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const nodeA = nodes[i];
        const nodeB = nodes[j];
        
        const m = groupMatches.find(match => 
          (match.teamA === nodeA.id && match.teamB === nodeB.id) ||
          (match.teamA === nodeB.id && match.teamB === nodeA.id)
        );

        drawEdge(svg, nodeA, nodeB, m);
      }
    }
  }

  // Draw nodes (circles)
  nodes.forEach(node => {
    // Circle group
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.style.cursor = 'pointer';
    g.addEventListener('click', () => {
      // Filter matches by this team
      switchTab('matches-tab');
      // Force scroll/filter
    });

    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', node.x);
    circle.setAttribute('cy', node.y);
    circle.setAttribute('r', '22');
    circle.setAttribute('class', 'link-node-circle');
    g.appendChild(circle);

    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', node.x);
    text.setAttribute('y', node.y + 4);
    text.setAttribute('class', 'link-node-label');
    text.textContent = node.name.substring(0, 3); // Trim name
    g.appendChild(text);

    svg.appendChild(g);
  });
}

function drawEdge(svg, nodeA, nodeB, match) {
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  line.setAttribute('x1', nodeA.x);
  line.setAttribute('y1', nodeA.y);
  line.setAttribute('x2', nodeB.x);
  line.setAttribute('y2', nodeB.y);
  
  let className = 'link-edge-line';
  if (match) {
    if (match.status === 'completed' || match.status.startsWith('forfeit')) {
      className += ' completed';
    }
  }
  line.setAttribute('class', className);
  
  // Add tooltip or click
  if (match) {
    line.style.cursor = 'pointer';
    line.addEventListener('click', () => {
      openScoreModal(match.id);
    });
  }

  svg.appendChild(line);
}

// Tie-breaker Modal Handlers
function openTiebreakerModal() {
  const activeGroup = localStorage.getItem('jeju_volleyball_active_group') || 'A';
  const ties = getTiedTeamsForGroup(activeGroup);
  
  const container = document.getElementById('tiebreaker-forms-container');
  container.innerHTML = '';

  if (ties.length === 0) {
    alert("현재 예선 순위표 상 동률인 팀이 없습니다.");
    return;
  }

  const key = `${state.division}_${activeGroup}`;
  const currentOverrides = state.manualTiebreakers[key] || [];

  ties.forEach((group, idx) => {
    const wrap = document.createElement('div');
    wrap.style.display = 'flex';
    wrap.style.flexDirection = 'column';
    wrap.style.gap = '8px';
    wrap.innerHTML = `
      <h4 style="font-size:0.95rem; color:var(--accent-primary);">동률 그룹 ${idx+1} 우선순위 지정</h4>
      <p style="font-size:0.8rem; color:var(--text-secondary);">대표자회의 결과에 따라 우선하는(상위) 순서대로 배치하세요.</p>
    `;

    const selectList = document.createElement('div');
    selectList.style.display = 'flex';
    selectList.style.flexDirection = 'column';
    selectList.style.gap = '6px';
    
    // Render list that the user can prioritize
    // We can use standard dropdown selects or simple ranking index numbers.
    // Let's create dropdowns for Rank 1, Rank 2 etc.
    group.forEach((team, rIdx) => {
      const row = document.createElement('div');
      row.style.display = 'flex';
      row.style.alignItems = 'center';
      row.style.gap = '12px';
      
      let optionsHtml = '';
      group.forEach((t, oIdx) => {
        // Determine selected index
        const savedOrder = currentOverrides.indexOf(t.id);
        const isSelected = (savedOrder !== -1 && savedOrder === rIdx) || (savedOrder === -1 && oIdx === rIdx);
        optionsHtml += `<option value="${t.id}" ${isSelected ? 'selected' : ''}>${escapeHtml(t.name)}</option>`;
      });

      row.innerHTML = `
        <span style="font-size:0.9rem; font-weight:700; width:50px;">우선순위 ${rIdx+1}:</span>
        <select class="custom-select tie-team-select-${idx}" style="flex-grow:1; padding:6px 12px;">
          ${optionsHtml}
        </select>
      `;
      selectList.appendChild(row);
    });

    wrap.appendChild(selectList);
    container.appendChild(wrap);
  });

  openModal('tiebreaker-modal');
}

function saveTiebreakerOverrides() {
  const activeGroup = localStorage.getItem('jeju_volleyball_active_group') || 'A';
  const ties = getTiedTeamsForGroup(activeGroup);
  
  const key = `${state.division}_${activeGroup}`;
  state.manualTiebreakers[key] = [];

  // Fetch selections
  ties.forEach((group, idx) => {
    const selects = document.querySelectorAll(`.tie-team-select-${idx}`);
    const rankOrder = Array.from(selects).map(sel => sel.value);
    
    // Check duplicates in selection
    const duplicates = new Set(rankOrder).size !== rankOrder.length;
    if (duplicates) {
      alert("동일한 팀을 중복 선택할 수 없습니다.");
      return;
    }
    
    state.manualTiebreakers[key].push(...rankOrder);
  });

  closeModal('tiebreaker-modal');
  saveState();
  refreshUI();
}

// Match List Rendering
function renderMatches() {
  const container = document.getElementById('match-list-container');
  container.innerHTML = '';

  const divMatches = state.matches.filter(m => m.id.startsWith(state.division));
  
  // Get active filter
  const filterBtn = document.querySelector('[data-match-filter].active');
  const filter = filterBtn ? filterBtn.getAttribute('data-match-filter') : 'all';

  let filteredMatches = divMatches;
  if (filter === 'prelim') {
    filteredMatches = divMatches.filter(m => m.stage === 'prelim');
  } else if (filter === 'final') {
    filteredMatches = divMatches.filter(m => m.stage === 'final');
  }

  // Set filter listeners
  document.querySelectorAll('[data-match-filter]').forEach(btn => {
    if (!btn.dataset.listener) {
      btn.dataset.listener = 'true';
      btn.addEventListener('click', (e) => {
        document.querySelectorAll('[data-match-filter]').forEach(b => b.classList.remove('active'));
        e.target.classList.add('active');
        renderMatches();
      });
    }
  });

  if (filteredMatches.length === 0) {
    container.innerHTML = `
      <div class="alert-box info" style="margin-top: 0;">
        <i data-lucide="info"></i>
        <div class="alert-content">
          <h4>경기 일정이 없습니다.</h4>
          <p>참가팀을 3개 팀 이상 등록하고, 우측 상단의 '대진 경기 자동 생성'을 눌러 대진표를 구축하세요.</p>
        </div>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  filteredMatches.forEach(m => {
    const card = document.createElement('div');
    card.className = 'match-card';
    card.addEventListener('click', () => openScoreModal(m.id));

    // Get team names
    let nameA = m.teamASource || '예선팀';
    let nameB = m.teamBSource || '예선팀';
    
    const teamAObj = state.teams.find(t => t.id === m.teamA);
    const teamBObj = state.teams.find(t => t.id === m.teamB);
    
    if (teamAObj) nameA = teamAObj.name;
    if (teamBObj) nameB = teamBObj.name;

    // Check status
    let statusText = '경기 예정';
    let statusClass = 'pending';
    if (m.status === 'completed') {
      statusText = '경기 완료';
      statusClass = 'completed';
    } else if (m.status.startsWith('forfeit')) {
      statusText = '기권/몰수';
      statusClass = 'forfeit';
    }

    // Set score HTML bubble values
    let setsA = 0;
    let setsB = 0;
    let scoreBubbleHtml = '';

    if (m.status === 'completed') {
      const s1a = m.scores.set1.a;
      const s1b = m.scores.set1.b;
      const s2a = m.scores.set2.a;
      const s2b = m.scores.set2.b;
      const s3a = m.scores.set3.a;
      const s3b = m.scores.set3.b;

      if (s1a > s1b) setsA++; else setsB++;
      if (s2a > s2b) setsA++; else setsB++;
      if (setsA < 2 && setsB < 2) {
        if (s3a > s3b) setsA++; else setsB++;
      }

      scoreBubbleHtml = `
        <div class="match-score-bubble ${setsA > setsB ? 'won' : ''}">${setsA}</div>
        <span class="match-vs">:</span>
        <div class="match-score-bubble ${setsB > setsA ? 'won' : ''}">${setsB}</div>
      `;
    } else if (m.status === 'forfeitA') {
      scoreBubbleHtml = `
        <div class="match-score-bubble">0</div>
        <span class="match-vs">:</span>
        <div class="match-score-bubble won">2</div>
      `;
    } else if (m.status === 'forfeitB') {
      scoreBubbleHtml = `
        <div class="match-score-bubble won">2</div>
        <span class="match-vs">:</span>
        <div class="match-score-bubble">0</div>
      `;
    } else {
      scoreBubbleHtml = `
        <div class="match-score-bubble">-</div>
        <span class="match-vs">VS</span>
        <div class="match-score-bubble">-</div>
      `;
    }

    const roundLabel = m.stage === 'prelim' ? `${m.group}조 ${m.round}` : `결선 ${m.round}`;
    const winnerClassA = (m.status !== 'pending' && m.winner === m.teamA) ? 'winner' : (m.status !== 'pending' ? 'loser' : '');
    const winnerClassB = (m.status !== 'pending' && m.winner === m.teamB) ? 'winner' : (m.status !== 'pending' ? 'loser' : '');

    card.innerHTML = `
      <div class="match-meta">
        <span class="match-number">제 ${m.matchNumber}경기</span>
        <span class="match-stage-badge ${m.stage === 'final' ? 'final' : ''}">${roundLabel}</span>
      </div>
      <div class="match-teams-grid">
        <div class="match-team team-a ${winnerClassA}">
          <span class="match-team-name">${escapeHtml(nameA)}</span>
        </div>
        
        <div class="match-scores-container">
          ${scoreBubbleHtml}
        </div>

        <div class="match-team team-b ${winnerClassB}">
          <span class="match-team-name">${escapeHtml(nameB)}</span>
        </div>
      </div>
      <div class="match-status-wrap">
        <span class="match-status-text ${statusClass}">${statusText}</span>
        ${m.status === 'completed' ? `<span style="font-size:0.75rem; color:var(--text-muted);">${m.scores.set1.a}:${m.scores.set1.b}, ${m.scores.set2.a}:${m.scores.set2.b}${m.scores.set3.a > 0 || m.scores.set3.b > 0 ? `, ${m.scores.set3.a}:${m.scores.set3.b}` : ''}</span>` : ''}
      </div>
    `;

    container.appendChild(card);
  });
}

// Score Entry Modal Functions
function openScoreModal(matchId) {
  if (!isAdmin) return; // Exit if spectator
  const m = state.matches.find(match => match.id === matchId);
  if (!m) return;

  document.getElementById('score-match-id').value = matchId;
  
  // Fetch team names
  let nameA = m.teamASource || '예선팀';
  let nameB = m.teamBSource || '예선팀';
  
  const teamAObj = state.teams.find(t => t.id === m.teamA);
  const teamBObj = state.teams.find(t => t.id === m.teamB);
  
  if (teamAObj) nameA = teamAObj.name;
  if (teamBObj) nameB = teamBObj.name;

  document.getElementById('score-modal-title').textContent = `제 ${m.matchNumber}경기 결과 입력`;
  document.getElementById('score-teamA-name').textContent = nameA;
  document.getElementById('score-teamB-name').textContent = nameB;
  document.getElementById('forfeit-a-lbl').textContent = `${nameA} 기권/몰수 처리`;
  document.getElementById('forfeit-b-lbl').textContent = `${nameB} 기권/몰수 처리`;

  // Set scores
  document.getElementById('set1-a').value = m.scores.set1.a || 0;
  document.getElementById('set1-b').value = m.scores.set1.b || 0;
  document.getElementById('set2-a').value = m.scores.set2.a || 0;
  document.getElementById('set2-b').value = m.scores.set2.b || 0;
  document.getElementById('set3-a').value = m.scores.set3.a || 0;
  document.getElementById('set3-b').value = m.scores.set3.b || 0;

  // Set forfeits
  document.getElementById('forfeit-a-chk').checked = m.status === 'forfeitA';
  document.getElementById('forfeit-b-chk').checked = m.status === 'forfeitB';

  openModal('score-modal');
}

function saveScore() {
  const matchId = document.getElementById('score-match-id').value;
  const m = state.matches.find(match => match.id === matchId);
  if (!m) return;

  const forfeitA = document.getElementById('forfeit-a-chk').checked;
  const forfeitB = document.getElementById('forfeit-b-chk').checked;

  if (forfeitA && forfeitB) {
    alert("두 팀이 동시에 기권할 수 없습니다.");
    return;
  }

  if (forfeitA) {
    m.status = 'forfeitA';
    m.winner = m.teamB;
    m.scores = {
      set1: { a: 0, b: 21 },
      set2: { a: 0, b: 21 },
      set3: { a: 0, b: 0 }
    };
  } else if (forfeitB) {
    m.status = 'forfeitB';
    m.winner = m.teamA;
    m.scores = {
      set1: { a: 21, b: 0 },
      set2: { a: 21, b: 0 },
      set3: { a: 0, b: 0 }
    };
  } else {
    // Normal match score verification
    const s1a = parseInt(document.getElementById('set1-a').value) || 0;
    const s1b = parseInt(document.getElementById('set1-b').value) || 0;
    const s2a = parseInt(document.getElementById('set2-a').value) || 0;
    const s2b = parseInt(document.getElementById('set2-b').value) || 0;
    const s3a = parseInt(document.getElementById('set3-a').value) || 0;
    const s3b = parseInt(document.getElementById('set3-b').value) || 0;

    // Validate 9-person volleyball deuce rules: set 1 & 2 must reach 21 (and win by 2 points), set 3 must reach 15 (and win by 2)
    // To keep it flexible for user error, we check who won sets
    let setsWonA = 0;
    let setsWonB = 0;

    if (s1a > s1b) setsWonA++; else if (s1b > s1a) setsWonB++;
    if (s2a > s2b) setsWonA++; else if (s2b > s2a) setsWonB++;
    
    // Check if 3rd set is required
    if (setsWonA === 1 && setsWonB === 1) {
      if (s3a === 0 && s3b === 0) {
        alert("세트 스코어가 1:1입니다. 3세트 점수를 입력해 주세요.");
        return;
      }
      if (s3a > s3b) setsWonA++; else if (s3b > s3a) setsWonB++;
    }

    if (setsWonA === 0 && setsWonB === 0) {
      alert("경기 결과를 저장하기 전에 최소 한 세트 이상의 점수를 유효하게 기록해 주세요.");
      return;
    }

    m.status = 'completed';
    m.winner = setsWonA > setsWonB ? m.teamA : m.teamB;
    m.scores = {
      set1: { a: s1a, b: s1b },
      set2: { a: s2a, b: s2b },
      set3: { a: s3a, b: s3b }
    };
  }

  closeModal('score-modal');
  
  // Propagate advancements in bracket
  propagateBracketAdvancements();
  
  saveState();
  refreshUI();
}

// Propagate prelim seed ranks into bracket final matches
function propagateBracketAdvancements() {
  const divTeams = state.teams.filter(t => t.division === state.division);
  const count = divTeams.length;

  if (count < 3) return;

  const divMatches = state.matches.filter(m => m.id.startsWith(state.division));
  
  // Check if prelim matches are all completed
  const prelims = divMatches.filter(m => m.stage === 'prelim');
  const allPrelimsDone = prelims.length > 0 && prelims.every(m => m.status === 'completed' || m.status.startsWith('forfeit'));

  if (!allPrelimsDone) return;

  if (count <= 3) {
    // 2-team final
    const standings = calculateStandings('A');
    if (standings.length >= 2) {
      const finalMatch = state.matches.find(m => m.id === `${state.division}_f_final`);
      if (finalMatch) {
        finalMatch.teamA = standings[0].id;
        finalMatch.teamB = standings[1].id;
      }
    }
  }
  else if (count >= 4 && count <= 5) {
    // 4 or 5 teams
    const key = `${state.division}_${count}`;
    const type = state.prelimType[key] || (count === 4 ? 'link' : 'league');
    
    if (type === 'league') {
      // 4-team playoff from single group
      const standings = calculateStandings('A');
      if (standings.length >= 4) {
        const sf1 = state.matches.find(m => m.id === `${state.division}_f_sf1`);
        const sf2 = state.matches.find(m => m.id === `${state.division}_f_sf2`);
        
        if (sf1) {
          sf1.teamA = standings[0].id;
          sf1.teamB = standings[3].id;
        }
        if (sf2) {
          sf2.teamA = standings[1].id;
          sf2.teamB = standings[2].id;
        }
      }
    } else {
      // Link System single group: Rank top 4 teams
      const standings = calculateStandings('A');
      if (standings.length >= 4) {
        const sf1 = state.matches.find(m => m.id === `${state.division}_f_sf1`);
        const sf2 = state.matches.find(m => m.id === `${state.division}_f_sf2`);
        
        if (sf1) {
          sf1.teamA = standings[0].id;
          sf1.teamB = standings[3].id;
        }
        if (sf2) {
          sf2.teamA = standings[1].id;
          sf2.teamB = standings[2].id;
        }
      }
    }
  }
  else if (count === 6 || count === 7 || count === 8) {
    // 2 groups (A & B) -> 4-team Semifinals
    const stdA = calculateStandings('A');
    const stdB = calculateStandings('B');

    if (stdA.length >= 2 && stdB.length >= 2) {
      const sf1 = state.matches.find(m => m.id === `${state.division}_f_sf1`);
      const sf2 = state.matches.find(m => m.id === `${state.division}_f_sf2`);
      
      if (sf1) {
        sf1.teamA = stdA[0].id;
        sf1.teamB = stdB[1].id;
      }
      if (sf2) {
        sf2.teamA = stdB[0].id;
        sf2.teamB = stdA[1].id;
      }
    }
  }
  else if (count === 9) {
    // 3 groups (A, B, C) -> 6-team bracket
    const stdA = calculateStandings('A');
    const stdB = calculateStandings('B');
    const stdC = calculateStandings('C');

    if (stdA.length >= 2 && stdB.length >= 2 && stdC.length >= 2) {
      const qf1 = state.matches.find(m => m.id === `${state.division}_f_qf1`);
      const qf2 = state.matches.find(m => m.id === `${state.division}_f_qf2`);
      const sf1 = state.matches.find(m => m.id === `${state.division}_f_sf1`);
      const sf2 = state.matches.find(m => m.id === `${state.division}_f_sf2`);

      if (qf1) {
        qf1.teamA = stdC[0].id; // C1
        qf1.teamB = stdA[1].id; // A2
      }
      if (qf2) {
        qf2.teamA = stdB[1].id; // B2
        qf2.teamB = stdC[1].id; // C2
      }
      if (sf1) {
        sf1.teamA = stdA[0].id; // A1 (bye)
      }
      if (sf2) {
        sf2.teamB = stdB[0].id; // B1 (bye)
      }
    }
  }

  // Handle advancement inside the bracket (e.g. from SF to Final)
  advanceWithinFinals();
}

function advanceWithinFinals() {
  const divMatches = state.matches.filter(m => m.id.startsWith(state.division));
  
  // Semifinals to Finals propagation
  const sf1 = divMatches.find(m => m.id === `${state.division}_f_sf1`);
  const sf2 = divMatches.find(m => m.id === `${state.division}_f_sf2`);
  const final = divMatches.find(m => m.id === `${state.division}_f_final`);

  if (sf1 && sf2 && final) {
    if (sf1.status !== 'pending') {
      final.teamA = sf1.winner;
    }
    if (sf2.status !== 'pending') {
      final.teamB = sf2.winner;
    }
  }

  // 6-team Quarterfinals to Semifinals propagation
  const qf1 = divMatches.find(m => m.id === `${state.division}_f_qf1`);
  const qf2 = divMatches.find(m => m.id === `${state.division}_f_qf2`);
  
  if (qf1 && sf2) {
    if (qf1.status !== 'pending') {
      sf2.teamB = qf1.winner; // SF2: B1 vs Winner QF1
    }
  }
  if (qf2 && sf1) {
    if (qf2.status !== 'pending') {
      sf1.teamB = qf2.winner; // SF1: A1 vs Winner QF2
    }
  }
}

// Render Bracket UI Elements
function renderFinalsBracket() {
  const view = document.getElementById('bracket-view');
  view.innerHTML = '';

  const divTeams = state.teams.filter(t => t.division === state.division);
  const count = divTeams.length;

  if (count < 3) {
    view.innerHTML = `
      <div class="alert-box info" style="margin-top: 0; width: 100%;">
        <i data-lucide="info"></i>
        <div class="alert-content">
          <h4>결선 대진을 위한 팀이 부족합니다.</h4>
          <p>예선 경기가 모두 마무리되면 이 탭에 결선 토너먼트 매치가 자동으로 렌더링됩니다.</p>
        </div>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  const divMatches = state.matches.filter(m => m.id.startsWith(state.division));
  
  // Separate by round
  if (count <= 3) {
    // 1 match: Finals
    const final = divMatches.find(m => m.id === `${state.division}_f_final`);
    if (!final) return;
    
    view.appendChild(createRoundColumn('결승', [final]));
  }
  else if (count >= 4 && count <= 8) {
    // SF1, SF2, Final
    const sf1 = divMatches.find(m => m.id === `${state.division}_f_sf1`);
    const sf2 = divMatches.find(m => m.id === `${state.division}_f_sf2`);
    const final = divMatches.find(m => m.id === `${state.division}_f_final`);
    
    if (!sf1 || !sf2 || !final) return;

    view.appendChild(createRoundColumn('준결승 (4강)', [sf1, sf2]));
    view.appendChild(createRoundColumn('결승전', [final]));
  }
  else if (count === 9) {
    // QF1, QF2, SF1, SF2, Final
    const qf1 = divMatches.find(m => m.id === `${state.division}_f_qf1`);
    const qf2 = divMatches.find(m => m.id === `${state.division}_f_qf2`);
    const sf1 = divMatches.find(m => m.id === `${state.division}_f_sf1`);
    const sf2 = divMatches.find(m => m.id === `${state.division}_f_sf2`);
    const final = divMatches.find(m => m.id === `${state.division}_f_final`);

    if (!qf1 || !qf2 || !sf1 || !sf2 || !final) return;

    view.appendChild(createRoundColumn('준준결승 (6강)', [qf1, qf2]));
    view.appendChild(createRoundColumn('준결승 (4강)', [sf1, sf2]));
    view.appendChild(createRoundColumn('결승전', [final]));
  }
}

function createRoundColumn(title, roundMatches) {
  const col = document.createElement('div');
  col.className = 'bracket-round';
  
  const titleDiv = document.createElement('div');
  titleDiv.className = 'bracket-round-title';
  titleDiv.textContent = title;
  col.appendChild(titleDiv);

  roundMatches.forEach((m, idx) => {
    const wrap = document.createElement('div');
    wrap.className = 'bracket-match-wrapper';
    
    // Assign top/bottom alignment connector CSS tags
    if (roundMatches.length > 1) {
      wrap.className += (idx % 2 === 0) ? ' top-match' : ' bottom-match';
    }

    const card = document.createElement('div');
    card.className = 'bracket-match-card';
    card.addEventListener('click', () => openScoreModal(m.id));

    // Resolve team text details
    let tAName = m.teamASource || '예선팀';
    let tBName = m.teamBSource || '예선팀';
    let tAScore = '-';
    let tBScore = '-';

    const tAObj = state.teams.find(t => t.id === m.teamA);
    const tBObj = state.teams.find(t => t.id === m.teamB);

    if (tAObj) tAName = tAObj.name;
    if (tBObj) tBName = tBObj.name;

    if (m.status !== 'pending') {
      if (m.status === 'forfeitA') {
        tAScore = '0 (기권)';
        tBScore = '2';
      } else if (m.status === 'forfeitB') {
        tAScore = '2';
        tBScore = '0 (기권)';
      } else {
        // Calculate set scores
        let sA = 0;
        let sB = 0;
        if (m.scores.set1.a > m.scores.set1.b) sA++; else sB++;
        if (m.scores.set2.a > m.scores.set2.b) sA++; else sB++;
        if (sA < 2 && sB < 2) {
          if (m.scores.set3.a > m.scores.set3.b) sA++; else sB++;
        }
        tAScore = sA;
        tBScore = sB;
      }
    }

    const classA = (m.status !== 'pending' && m.winner === m.teamA) ? 'winner' : (m.status !== 'pending' ? 'loser' : '');
    const classB = (m.status !== 'pending' && m.winner === m.teamB) ? 'winner' : (m.status !== 'pending' ? 'loser' : '');

    card.innerHTML = `
      <div class="bracket-match-header">
        <span>경기 ${m.matchNumber}</span>
        <span style="color:var(--accent-secondary);">${escapeHtml(m.round)}</span>
      </div>
      <div class="bracket-team-row ${classA}">
        <span class="bracket-team-name">${escapeHtml(tAName)}</span>
        <span class="bracket-team-score">${tAScore}</span>
      </div>
      <div class="bracket-team-row ${classB}">
        <span class="bracket-team-name">${escapeHtml(tBName)}</span>
        <span class="bracket-team-score">${tBScore}</span>
      </div>
    `;

    wrap.appendChild(card);
    col.appendChild(wrap);
  });

  return col;
}

// Data Export & Import Systems
function exportData() {
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state));
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute("href", dataStr);
  downloadAnchor.setAttribute("download", `제26회_제주도지사배_배구대진표_${state.division}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
}

function importData(e) {
  const fileReader = new FileReader();
  fileReader.onload = function(event) {
    try {
      const imported = JSON.parse(event.target.result);
      if (imported.teams && imported.matches) {
        state = imported;
        saveState();
        initTheme();
        updateDivisionDisplay();
        refreshUI();
        alert("성공적으로 데이터를 가져왔습니다!");
      } else {
        alert("올바르지 않은 백업 파일 양식입니다.");
      }
    } catch (err) {
      alert("파일을 읽는 도중 오류가 발생했습니다: " + err.message);
    }
  };
  fileReader.readAsText(e.target.files[0]);
}

// Utility: HTML Escape
function escapeHtml(unsafe) {
  if (!unsafe) return '';
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Firebase Real-time Synchronization Functions
function initFirebase() {
  if (typeof firebase !== 'undefined') {
    try {
      firebase.initializeApp(firebaseConfig);
      db = firebase.firestore();
      firebaseConnected = true;
      console.log("Firebase Firestore initialized successfully.");
    } catch (e) {
      console.warn("Firebase initialization failed. Running in Local Mode (offline).", e);
      firebaseConnected = false;
    }
  } else {
    console.log("Firebase SDK not found. Running in Local Mode (offline).");
    firebaseConnected = false;
  }
}

function startSync() {
  if (unsubscribeDoc) unsubscribeDoc();
  
  if (!firebaseConnected || !db) return;

  const docRef = db.collection('divisions').doc(state.division);
  
  unsubscribeDoc = docRef.onSnapshot((doc) => {
    if (doc.exists) {
      const remoteState = doc.data();
      
      // Sync state if spectator (prevent overwriting admin local changes)
      if (!isAdmin) {
        state.teams = remoteState.teams || [];
        state.matches = remoteState.matches || [];
        state.manualTiebreakers = remoteState.manualTiebreakers || {};
        state.prelimType = remoteState.prelimType || {};
        
        refreshUI();
        console.log("State synced from Firebase Firestore.");
      }
    } else {
      if (isAdmin) {
        pushStateToCloud();
      }
    }
  }, (error) => {
    console.error("Firestore sync error: ", error);
  });
}

function pushStateToCloud() {
  if (!firebaseConnected || !db || !isAdmin) return;
  
  db.collection('divisions').doc(state.division).set({
    teams: state.teams,
    matches: state.matches,
    manualTiebreakers: state.manualTiebreakers,
    prelimType: state.prelimType
  })
  .then(() => {
    console.log("State pushed to Firebase Firestore.");
  })
  .catch(err => {
    console.error("Failed to push state to Firestore: ", err);
  });
}

function submitAdminLogin() {
  const passcode = document.getElementById('admin-passcode-input').value.trim();
  if (passcode === 'jeju2026') {
    isAdmin = true;
    sessionStorage.setItem('jeju_volleyball_is_admin', 'true');
    closeModal('login-modal');
    document.getElementById('admin-passcode-input').value = '';
    updateAdminRoleUI();
    
    // Push the current state to the cloud to initialize/ensure data exists
    pushStateToCloud();
    startSync();
    refreshUI();
    
    alert("관리자 모드로 전환되었습니다. 대진 수정 및 결과 입력이 가능합니다.");
  } else {
    alert("비밀번호가 올바르지 않습니다.");
  }
}

function updateAdminRoleUI() {
  const body = document.body;
  const statusBadge = document.getElementById('admin-status-badge');
  const loginText = document.getElementById('admin-login-text');
  const keyIcon = document.getElementById('admin-key-icon');

  if (isAdmin) {
    body.classList.add('admin-active');
    statusBadge.innerHTML = `<i data-lucide="unlock" style="width:12px; height:12px;"></i> 관리자 모드`;
    statusBadge.style.backgroundColor = 'rgba(16, 185, 129, 0.15)';
    statusBadge.style.color = 'var(--success)';
    
    loginText.textContent = '관리자 로그아웃';
    keyIcon.setAttribute('data-lucide', 'log-out');
  } else {
    body.classList.remove('admin-active');
    statusBadge.innerHTML = `<i data-lucide="lock" style="width:12px; height:12px;"></i> 관중 모드`;
    statusBadge.style.backgroundColor = 'rgba(239, 68, 68, 0.15)';
    statusBadge.style.color = 'var(--danger)';
    
    loginText.textContent = '관리자 로그인';
    keyIcon.setAttribute('data-lucide', 'key');
  }
  lucide.createIcons();
}
