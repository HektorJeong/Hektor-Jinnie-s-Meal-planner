(() => {
  const API = '';  // 같은 서버에서 서빙

  // ── 상태 ───────────────────────────────────────
  let currentYear, currentMonth, selectedDate;
  let allMeals = {};
  let fridgeItems = [];
  let selectedType = '아침';
  let searchTimer = null;
  let ingredientTimer = null;
  let currentPage = 'planner';
  let allRecipes = [];
  let activeRecipeFilter = '전체';

  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const MEAL_TYPES = ['아침', '점심', '저녁', '간식'];
  const TYPE_EMOJI = { '아침': '🌅', '점심': '☀️', '저녁': '🌙', '간식': '🍪' };

  const QUICK_INGREDIENTS = [
    '계란','밥','김치','파','마늘','양파','두부','당근','감자','배추',
    '소고기','돼지고기','닭고기','새우','오징어','버섯','시금치','애호박',
    '간장','된장','고추장','참기름','소금','설탕','라면','햄','치즈','우유'
  ];

  // ── DOM 참조 ───────────────────────────────────
  const $ = id => document.getElementById(id);
  const dateTabs = $('dateTabs');
  const monthLabel = $('monthLabel');
  const selectedDateLabel = $('selectedDateLabel');
  const dailyCalories = $('dailyCalories');
  const mealList = $('mealList');
  const addModal = $('addModal');
  const foodSearch = $('foodSearch');
  const foodName = $('foodName');
  const caloriesInput = $('calories');
  const amountInput = $('amount');
  const searchResults = $('searchResults');
  const calSource = $('calSource');

  // ── 초기화 ─────────────────────────────────────
  function init() {
    const today = new Date();
    currentYear = today.getFullYear();
    currentMonth = today.getMonth() + 1;
    selectedDate = formatDate(today);

    $('prevMonth').addEventListener('click', () => changeMonth(-1));
    $('nextMonth').addEventListener('click', () => changeMonth(1));
    $('addMealBtn').addEventListener('click', openModal);
    $('modalClose').addEventListener('click', closeModal);
    $('modalBackdrop').addEventListener('click', closeModal);
    $('cancelBtn').addEventListener('click', closeModal);
    $('saveMealBtn').addEventListener('click', saveMeal);

    document.querySelectorAll('.type-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        selectedType = btn.dataset.type;
      });
    });

    // ── 페이지 탭 ────────────────────────────────
    document.querySelectorAll('.page-tab').forEach(tab => {
      tab.addEventListener('click', () => switchPage(tab.dataset.page));
    });

    // ── 냉장고 ───────────────────────────────────
    $('addIngredientBtn').addEventListener('click', addIngredient);
    $('ingredientInput').addEventListener('keydown', e => {
      if (e.key === 'Enter') addIngredient();
    });
    $('ingredientInput').addEventListener('input', onIngredientSearch);
    $('clearFridgeBtn').addEventListener('click', clearFridge);
    $('recommendBtn').addEventListener('click', openRecipeModal);

    // 추천 모달 닫기
    $('recipeBackdrop').addEventListener('click', closeRecipeModal);
    $('recipeModalClose').addEventListener('click', closeRecipeModal);

    document.addEventListener('click', e => {
      if (!e.target.closest('.search-wrap')) hideSearchResults();
      if (!e.target.closest('.fridge-search-wrap')) hideIngredientSuggest();
    });

    // ── 식비 ─────────────────────────────────────
    $('editBudgetBtn').addEventListener('click', toggleBudgetForm);
    $('cancelBudgetBtn').addEventListener('click', () => $('budgetSetForm').classList.add('hidden'));
    $('saveBudgetBtn').addEventListener('click', saveBudget);
    $('addExpenseBtn').addEventListener('click', addExpense);
    $('expenseDesc').addEventListener('keydown', e => { if (e.key === 'Enter') $('expenseAmount').focus(); });
    $('expenseAmount').addEventListener('keydown', e => { if (e.key === 'Enter') addExpense(); });

    // 날짜 기본값 오늘로
    $('expenseDate').value = formatDate(new Date());

    renderQuickTags();
    loadFridge();
    loadMonth();

    foodSearch.addEventListener('input', onFoodSearch);
    foodSearch.addEventListener('keydown', e => {
      if (e.key === 'Escape') hideSearchResults();
    });

    document.addEventListener('click', e => {
      if (!e.target.closest('.search-wrap')) hideSearchResults();
    });

    loadMonth();
  }

  // ── 날짜 유틸 ──────────────────────────────────
  function formatDate(d) {
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }

  function daysInMonth(y, m) {
    return new Date(y, m, 0).getDate();
  }

  function parseDate(str) {
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m-1, d);
  }

  // ── 월 로드 ────────────────────────────────────
  async function loadMonth() {
    monthLabel.textContent = `${currentYear}년 ${currentMonth}월`;

    try {
      const res = await fetch(`/api/meals/${currentYear}/${currentMonth}`);
      const meals = await res.json();

      allMeals = {};
      meals.forEach(m => {
        if (!allMeals[m.date]) allMeals[m.date] = [];
        allMeals[m.date].push(m);
      });
    } catch {
      allMeals = {};
    }

    renderDateTabs();

    // 선택된 날짜가 현재 월에 있으면 유지, 없으면 1일로
    const [sy, sm] = selectedDate.split('-').map(Number);
    if (sy !== currentYear || sm !== currentMonth) {
      const today = new Date();
      if (today.getFullYear() === currentYear && today.getMonth()+1 === currentMonth) {
        selectedDate = formatDate(today);
      } else {
        selectedDate = `${currentYear}-${String(currentMonth).padStart(2,'0')}-01`;
      }
    }

    selectDate(selectedDate);
    scrollToSelected();
  }

  // ── 날짜 탭 렌더 ──────────────────────────────
  function renderDateTabs() {
    dateTabs.innerHTML = '';
    const total = daysInMonth(currentYear, currentMonth);
    const today = formatDate(new Date());

    for (let d = 1; d <= total; d++) {
      const dateStr = `${currentYear}-${String(currentMonth).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
      const dateObj = parseDate(dateStr);
      const dow = dateObj.getDay(); // 0=일,6=토
      const isToday = dateStr === today;
      const isSelected = dateStr === selectedDate;
      const hasMeal = (allMeals[dateStr] || []).length > 0;

      const tab = document.createElement('button');
      tab.className = [
        'date-tab',
        isToday ? 'today' : '',
        isSelected ? 'active' : '',
        hasMeal ? 'has-meal' : ''
      ].filter(Boolean).join(' ');
      tab.dataset.date = dateStr;

      const dayClass = dow === 0 ? 'sun' : dow === 6 ? 'sat' : '';

      tab.innerHTML = `
        <span class="tab-day ${dayClass}">${DAYS[dow]}</span>
        <span class="tab-date ${dayClass}">${d}</span>
        <span class="tab-dot"></span>
      `;

      tab.addEventListener('click', () => selectDate(dateStr));
      dateTabs.appendChild(tab);
    }
  }

  function scrollToSelected() {
    const activeTab = dateTabs.querySelector('.date-tab.active');
    if (activeTab) {
      setTimeout(() => {
        activeTab.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }, 50);
    }
  }

  // ── 날짜 선택 ─────────────────────────────────
  function selectDate(dateStr) {
    selectedDate = dateStr;

    // 탭 active 업데이트
    document.querySelectorAll('.date-tab').forEach(tab => {
      tab.classList.toggle('active', tab.dataset.date === dateStr);
    });

    // 날짜 레이블
    const d = parseDate(dateStr);
    const dow = d.getDay();
    const dayClass = dow === 0 ? '(일)' : dow === 6 ? '(토)' : '';
    selectedDateLabel.textContent = `${d.getMonth()+1}월 ${d.getDate()}일 ${DAYS[dow]}요일 ${dayClass}`;

    renderMeals();
  }

  // ── 식단 렌더 ─────────────────────────────────
  function renderMeals() {
    const meals = allMeals[selectedDate] || [];
    mealList.innerHTML = '';

    if (meals.length === 0) {
      const total = 0;
      dailyCalories.textContent = '0 kcal';
      mealList.innerHTML = '<div class="empty-state">아직 등록된 식단이 없습니다<br><small>+ 메뉴 추가 버튼으로 추가해보세요</small></div>';
      return;
    }

    const totalCal = meals.reduce((sum, m) => sum + (m.calories || 0), 0);
    dailyCalories.textContent = `총 ${totalCal.toLocaleString()} kcal`;

    // 식사 구분별 그룹
    const groups = {};
    MEAL_TYPES.forEach(t => { groups[t] = []; });
    meals.forEach(m => {
      if (!groups[m.meal_type]) groups[m.meal_type] = [];
      groups[m.meal_type].push(m);
    });

    MEAL_TYPES.forEach(type => {
      const items = groups[type];
      if (!items || items.length === 0) return;

      const typeCal = items.reduce((s, m) => s + (m.calories || 0), 0);
      const group = document.createElement('div');
      group.className = 'meal-type-group';

      group.innerHTML = `
        <div class="meal-type-header">
          <span class="meal-type-title">${TYPE_EMOJI[type] || ''} ${type}</span>
          <span class="meal-type-cal">${typeCal.toLocaleString()} kcal</span>
        </div>
      `;

      items.forEach(meal => {
        const item = document.createElement('div');
        item.className = 'meal-item';
        item.innerHTML = `
          <div class="meal-info">
            <div class="meal-name">${escHtml(meal.food_name)}</div>
            ${meal.amount ? `<div class="meal-amount">${escHtml(meal.amount)}</div>` : ''}
          </div>
          <span class="meal-cal-badge">${(meal.calories || 0).toLocaleString()} kcal</span>
          <button class="meal-delete" data-id="${meal.id}" title="삭제">✕</button>
        `;
        item.querySelector('.meal-delete').addEventListener('click', () => deleteMeal(meal.id));
        group.appendChild(item);
      });

      mealList.appendChild(group);
    });
  }

  // ── 식단 삭제 ─────────────────────────────────
  async function deleteMeal(id) {
    try {
      await fetch(`/api/meals/${id}`, { method: 'DELETE' });
      allMeals[selectedDate] = (allMeals[selectedDate] || []).filter(m => m.id !== id);
      updateTabDot(selectedDate);
      renderMeals();
    } catch (e) {
      alert('삭제 중 오류가 발생했습니다.');
    }
  }

  // ── 월 변경 ────────────────────────────────────
  function changeMonth(delta) {
    currentMonth += delta;
    if (currentMonth > 12) { currentMonth = 1; currentYear++; }
    if (currentMonth < 1)  { currentMonth = 12; currentYear--; }
    loadMonth();
  }

  // ── 모달 ──────────────────────────────────────
  function openModal() {
    if (!selectedDate) return;
    // 폼 초기화
    foodSearch.value = '';
    foodName.value = '';
    caloriesInput.value = '';
    amountInput.value = '';
    hideSearchResults();
    calSource.classList.add('hidden');
    calSource.textContent = '';

    // 기본 meal_type 복원
    selectedType = '아침';
    document.querySelectorAll('.type-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.type === '아침');
    });

    addModal.classList.remove('hidden');
    setTimeout(() => foodSearch.focus(), 100);
  }

  function closeModal() {
    addModal.classList.add('hidden');
    hideSearchResults();
  }

  // ── 식단 저장 ─────────────────────────────────
  async function saveMeal() {
    const name = foodName.value.trim();
    const cal = parseInt(caloriesInput.value) || 0;
    const amt = amountInput.value.trim();

    if (!name) {
      foodName.focus();
      foodName.style.borderColor = 'red';
      setTimeout(() => foodName.style.borderColor = '', 1500);
      return;
    }

    try {
      const res = await fetch('/api/meals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: selectedDate,
          meal_type: selectedType,
          food_name: name,
          calories: cal,
          amount: amt
        })
      });
      const meal = await res.json();

      if (!allMeals[selectedDate]) allMeals[selectedDate] = [];
      allMeals[selectedDate].push(meal);
      updateTabDot(selectedDate);
      renderMeals();
      closeModal();
    } catch {
      alert('저장 중 오류가 발생했습니다.');
    }
  }

  // ── 음식 검색 ─────────────────────────────────
  function onFoodSearch() {
    const q = foodSearch.value.trim();
    clearTimeout(searchTimer);

    if (!q) {
      hideSearchResults();
      return;
    }

    showSearchLoading();
    searchTimer = setTimeout(() => doSearch(q), 350);
  }

  async function doSearch(q) {
    try {
      const res = await fetch(`/api/search-food?q=${encodeURIComponent(q)}`);
      const results = await res.json();
      showSearchResults(results);
    } catch {
      hideSearchResults();
    }
  }

  function showSearchLoading() {
    searchResults.classList.remove('hidden');
    searchResults.innerHTML = '<div class="search-loading">검색 중...</div>';
  }

  function showSearchResults(results) {
    if (results.length === 0) {
      searchResults.innerHTML = '<div class="search-loading">검색 결과가 없습니다</div>';
      searchResults.classList.remove('hidden');
      return;
    }

    searchResults.innerHTML = '';
    results.forEach(item => {
      const el = document.createElement('div');
      el.className = 'search-result-item';
      el.innerHTML = `
        <span class="result-name">${escHtml(item.name)}</span>
        <div class="result-cal-info">
          <div class="result-cal">${item.calories} kcal</div>
          <div class="result-unit">${escHtml(item.unit || '')}</div>
        </div>
      `;
      el.addEventListener('click', () => selectFood(item));
      searchResults.appendChild(el);
    });

    searchResults.classList.remove('hidden');
  }

  function selectFood(item) {
    foodName.value = item.name;
    caloriesInput.value = item.calories;
    amountInput.value = item.unit || '';
    hideSearchResults();
    foodSearch.value = '';

    calSource.innerHTML = `✅ 표준 칼로리 적용됨 — <strong>${item.calories} kcal</strong> (${item.unit || ''})${item.source === 'web' ? ' · 웹 검색' : ' · 식품 DB'}`;
    calSource.classList.remove('hidden');
  }

  function hideSearchResults() {
    searchResults.classList.add('hidden');
    searchResults.innerHTML = '';
  }

  // ── 탭 dot 업데이트 ───────────────────────────
  function updateTabDot(dateStr) {
    const tab = dateTabs.querySelector(`[data-date="${dateStr}"]`);
    if (tab) {
      tab.classList.toggle('has-meal', (allMeals[dateStr] || []).length > 0);
    }
  }

  // ── HTML 이스케이프 ───────────────────────────
  function escHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ════════════════════════════════════════════
  // 페이지 전환
  // ════════════════════════════════════════════
  function switchPage(page) {
    currentPage = page;
    document.querySelectorAll('.page-tab').forEach(t =>
      t.classList.toggle('active', t.dataset.page === page)
    );
    document.querySelectorAll('.page').forEach(p =>
      p.classList.toggle('hidden', p.id !== `page-${page}`)
    );
    $('monthNav').style.display = page === 'planner' ? '' : 'none';
    if (page === 'budget') loadBudget();
  }

  // ════════════════════════════════════════════
  // 냉장고 기능
  // ════════════════════════════════════════════
  async function loadFridge() {
    try {
      const res = await fetch('/api/fridge');
      fridgeItems = await res.json();
    } catch { fridgeItems = []; }
    renderFridge();
  }

  function renderFridge() {
    const list = $('fridgeList');
    $('fridgeCount').textContent = fridgeItems.length;

    if (fridgeItems.length === 0) {
      list.innerHTML = '<div class="empty-state">아직 재료가 없습니다<br><small>위에서 재료를 추가해보세요</small></div>';
      renderQuickTags();
      return;
    }

    list.innerHTML = '';
    fridgeItems.forEach(item => {
      const el = document.createElement('div');
      el.className = 'fridge-item';
      el.innerHTML = `<span>${escHtml(item.name)}</span><button class="fridge-item-del" data-id="${item.id}" title="삭제">✕</button>`;
      el.querySelector('.fridge-item-del').addEventListener('click', () => removeIngredient(item.id));
      list.appendChild(el);
    });

    renderQuickTags();
  }

  function renderQuickTags() {
    const container = $('quickTags');
    const inFridge = new Set(fridgeItems.map(f => f.name));
    container.innerHTML = '';
    QUICK_INGREDIENTS.forEach(name => {
      const tag = document.createElement('button');
      tag.className = 'quick-tag' + (inFridge.has(name) ? ' in-fridge' : '');
      tag.textContent = name;
      if (!inFridge.has(name)) {
        tag.addEventListener('click', () => addIngredientByName(name));
      }
      container.appendChild(tag);
    });
  }

  async function addIngredient() {
    const input = $('ingredientInput');
    const name = input.value.trim();
    if (!name) return;
    await addIngredientByName(name);
    input.value = '';
    hideIngredientSuggest();
  }

  async function addIngredientByName(name) {
    try {
      const res = await fetch('/api/fridge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
      if (res.status === 409) return; // 이미 있음
      const item = await res.json();
      fridgeItems.push(item);
      renderFridge();
    } catch {}
  }

  async function removeIngredient(id) {
    await fetch(`/api/fridge/${id}`, { method: 'DELETE' });
    fridgeItems = fridgeItems.filter(f => f.id !== id);
    renderFridge();
  }

  async function clearFridge() {
    if (!confirm('냉장고 재료를 모두 삭제하시겠어요?')) return;
    await fetch('/api/fridge', { method: 'DELETE' });
    fridgeItems = [];
    renderFridge();
  }

  // 재료 자동완성
  function onIngredientSearch() {
    const q = $('ingredientInput').value.trim();
    clearTimeout(ingredientTimer);
    if (!q) { hideIngredientSuggest(); return; }
    ingredientTimer = setTimeout(() => showIngredientSuggestions(q), 200);
  }

  function showIngredientSuggestions(q) {
    const inFridge = new Set(fridgeItems.map(f => f.name));
    const matches = QUICK_INGREDIENTS
      .filter(n => n.includes(q) && !inFridge.has(n))
      .slice(0, 6);

    const box = $('ingredientSuggest');
    if (matches.length === 0) { hideIngredientSuggest(); return; }

    box.innerHTML = '';
    matches.forEach(name => {
      const el = document.createElement('div');
      el.className = 'search-result-item';
      el.innerHTML = `<span class="result-name">${escHtml(name)}</span>`;
      el.addEventListener('click', async () => {
        $('ingredientInput').value = '';
        hideIngredientSuggest();
        await addIngredientByName(name);
      });
      box.appendChild(el);
    });
    box.classList.remove('hidden');
  }

  function hideIngredientSuggest() {
    const box = $('ingredientSuggest');
    if (box) { box.classList.add('hidden'); box.innerHTML = ''; }
  }

  // ════════════════════════════════════════════
  // 요리 추천
  // ════════════════════════════════════════════
  async function openRecipeModal() {
    if (fridgeItems.length === 0) {
      alert('냉장고에 재료를 먼저 추가해주세요!');
      return;
    }

    $('recipeModal').classList.remove('hidden');
    $('recipeModalBody').innerHTML = '<div class="loading-spinner">🍳 추천 요리를 찾고 있습니다...</div>';

    try {
      const res = await fetch('/api/recommend');
      allRecipes = await res.json();
    } catch {
      $('recipeModalBody').innerHTML = '<div class="recipe-empty">추천 중 오류가 발생했습니다.</div>';
      return;
    }

    renderRecipeModal('전체');
  }

  function closeRecipeModal() {
    $('recipeModal').classList.add('hidden');
  }

  const CUISINE_LABELS = {
    '전체': '🍽️ 전체',
    '한식': '🇰🇷 한식',
    '중식': '🇨🇳 중식',
    '양식': '🍝 양식',
    '일식': '🇯🇵 일식'
  };
  const CUISINE_ORDER = ['전체', '한식', '중식', '양식', '일식'];

  function renderRecipeModal(filter) {
    activeRecipeFilter = filter;
    const body = $('recipeModalBody');

    if (allRecipes.length === 0) {
      body.innerHTML = '<div class="recipe-empty">매칭되는 요리가 없습니다.<br>냉장고에 재료를 더 추가해보세요!</div>';
      return;
    }

    // cuisine 필터
    const cuisinesInResult = new Set(allRecipes.map(r => r.cuisine || '한식'));
    const tabs = CUISINE_ORDER.filter(c => c === '전체' || cuisinesInResult.has(c));
    const filtered = filter === '전체' ? allRecipes : allRecipes.filter(r => (r.cuisine || '한식') === filter);

    body.innerHTML = `
      <div class="recipe-filter-bar">
        ${tabs.map(c => `<button class="recipe-filter-btn${c === filter ? ' active' : ''}" data-cat="${escHtml(c)}">${escHtml(CUISINE_LABELS[c] || c)}</button>`).join('')}
      </div>
      <div class="recipe-list" id="recipeList"></div>
    `;

    body.querySelectorAll('.recipe-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => renderRecipeModal(btn.dataset.cat));
    });

    const list = body.querySelector('#recipeList');
    if (filtered.length === 0) {
      list.innerHTML = '<div class="recipe-empty">해당 카테고리에 매칭 요리가 없습니다.</div>';
      return;
    }

    filtered.forEach(recipe => {
      const pct = Math.round(recipe.matchRate * 100);
      const card = document.createElement('div');
      card.className = 'recipe-card';

      const haveIngTags = recipe.matched.map(i => `<span class="ing-tag ing-tag--have">✓ ${escHtml(i)}</span>`).join('');
      const missingTags = recipe.missing.map(i => `<span class="ing-tag ing-tag--missing">✗ ${escHtml(i)}</span>`).join('');
      const seasoningTags = (recipe.seasonings || []).map(i => `<span class="ing-tag ing-tag--seasoning">🧂 ${escHtml(i)}</span>`).join('');
      const optionalTags = (recipe.optional || []).map(i => `<span class="ing-tag ing-tag--optional">${escHtml(i)}</span>`).join('');
      const cuisineLabel = CUISINE_LABELS[recipe.cuisine] || recipe.cuisine || '';

      card.innerHTML = `
        <div class="recipe-card-top">
          <span class="recipe-name">${escHtml(recipe.name)}</span>
          <div class="recipe-meta">
            <span class="recipe-cuisine-badge cuisine-${escHtml(recipe.cuisine || '한식')}">${escHtml(cuisineLabel)}</span>
            <span class="recipe-cal">${recipe.calories} kcal</span>
            <span class="recipe-time">⏱ ${escHtml(recipe.time)}</span>
            <span class="recipe-difficulty difficulty-${escHtml(recipe.difficulty)}">${escHtml(recipe.difficulty)}</span>
          </div>
        </div>
        <div class="match-bar-wrap">
          <div class="match-bar-bg"><div class="match-bar-fill" style="width:${pct}%"></div></div>
          <span class="match-pct">${pct}%</span>
        </div>
        <div class="ingredient-tags">${haveIngTags}${missingTags}${seasoningTags}${optionalTags}</div>

        <!-- 항상 보이는 식단 추가 영역 -->
        <div class="recipe-add-row">
          <span class="recipe-add-label">📅 ${escHtml(selectedDate ? selectedDate.replace(/(\d+)-(\d+)-(\d+)/, '$2월 $3일') : '날짜 선택 후')} 식단에 추가</span>
          <button class="recipe-add-toggle-btn">+ 추가</button>
        </div>
        <div class="recipe-meal-type-select hidden">
          <span class="meal-select-label">식사 구분 선택</span>
          <div class="meal-select-btns">
            <button class="meal-select-btn" data-type="아침">🌅 아침</button>
            <button class="meal-select-btn" data-type="점심">☀️ 점심</button>
            <button class="meal-select-btn" data-type="저녁">🌙 저녁</button>
            <button class="meal-select-btn" data-type="간식">🍪 간식</button>
          </div>
        </div>
        <div class="recipe-add-success hidden">✅ 식단에 추가됐습니다!</div>
      `;

      // + 추가 버튼 → 식사구분 선택창 토글
      card.querySelector('.recipe-add-toggle-btn').addEventListener('click', e => {
        e.stopPropagation();
        const sel = card.querySelector('.recipe-meal-type-select');
        sel.classList.toggle('hidden');
      });

      // 식사구분 버튼 클릭 → 바로 저장
      card.querySelectorAll('.meal-select-btn').forEach(btn => {
        btn.addEventListener('click', async e => {
          e.stopPropagation();
          const mealType = btn.dataset.type;
          const dateToUse = selectedDate || formatDate(new Date());

          try {
            const res = await fetch('/api/meals', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                date: dateToUse,
                meal_type: mealType,
                food_name: recipe.name,
                calories: recipe.calories,
                amount: '1인분'
              })
            });
            const meal = await res.json();

            // 로컬 상태 업데이트
            if (!allMeals[dateToUse]) allMeals[dateToUse] = [];
            allMeals[dateToUse].push(meal);
            updateTabDot(dateToUse);

            // 성공 피드백
            card.querySelector('.recipe-meal-type-select').classList.add('hidden');
            const successEl = card.querySelector('.recipe-add-success');
            successEl.classList.remove('hidden');
            card.querySelector('.recipe-add-toggle-btn').textContent = '✓ 추가됨';
            card.querySelector('.recipe-add-toggle-btn').disabled = true;
            setTimeout(() => successEl.classList.add('hidden'), 2500);
          } catch {
            alert('저장 중 오류가 발생했습니다.');
          }
        });
      });

      list.appendChild(card);
    });
  }

  // ════════════════════════════════════════════
  // 식비 기능
  // ════════════════════════════════════════════
  let budgetData = null;

  async function loadBudget() {
    try {
      const res = await fetch('/api/budget');
      budgetData = await res.json();
    } catch { budgetData = null; return; }
    renderBudget();
  }

  function renderBudget() {
    if (!budgetData) return;
    const { startDate, endDate, budgetAmount, totalSpent, remaining, expenses } = budgetData;

    // 기간 표시
    const fmt = d => { const [y,m,day] = d.split('-'); return `${+m}월 ${+day}일`; };
    $('budgetPeriod').textContent = `${fmt(startDate)} ~ ${fmt(endDate)}`;

    // 금액 표시
    $('budgetTotal').textContent  = `₩${budgetAmount.toLocaleString()}`;
    $('budgetSpent').textContent  = `₩${totalSpent.toLocaleString()}`;
    $('budgetRemain').textContent = `₩${Math.abs(remaining).toLocaleString()}${remaining < 0 ? ' 초과' : ''}`;
    $('budgetRemain').className   = 'stat-value stat-remain' + (remaining < 0 ? ' over' : '');

    // 진행 바
    const pct = budgetAmount > 0 ? Math.min(Math.round((totalSpent / budgetAmount) * 100), 100) : 0;
    const bar = $('budgetBar');
    bar.style.width = pct + '%';
    bar.className = 'budget-bar-fill' + (pct >= 100 ? ' over' : pct >= 80 ? ' danger' : '');
    $('budgetPct').textContent = budgetAmount > 0 ? `${Math.round((totalSpent/budgetAmount)*100)}%` : '0%';

    // 지출 목록 (최근 10개)
    const list = $('expenseList');
    $('expenseCount').textContent = expenses.length;

    if (expenses.length === 0) {
      list.innerHTML = '<div class="empty-state">아직 지출 내역이 없습니다</div>';
      return;
    }

    list.innerHTML = '';
    expenses.slice(0, 10).forEach(exp => {
      const [, m, d] = exp.date.split('-');
      const el = document.createElement('div');
      el.className = 'expense-item';
      el.innerHTML = `
        <span class="expense-item-date">${+m}/${+d}</span>
        <span class="expense-item-desc">${escHtml(exp.description)}</span>
        <span class="expense-item-amount">-₩${exp.amount.toLocaleString()}</span>
        <button class="expense-item-del" data-id="${exp.id}" title="삭제">✕</button>
      `;
      el.querySelector('.expense-item-del').addEventListener('click', () => deleteExpense(exp.id));
      list.appendChild(el);
    });
  }

  function toggleBudgetForm() {
    const form = $('budgetSetForm');
    const isHidden = form.classList.contains('hidden');
    form.classList.toggle('hidden');
    if (isHidden) {
      $('budgetInput').value = budgetData?.budgetAmount || '';
      $('budgetInput').focus();
    }
  }

  async function saveBudget() {
    const amount = parseInt($('budgetInput').value) || 0;
    try {
      await fetch('/api/budget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount })
      });
      $('budgetSetForm').classList.add('hidden');
      await loadBudget();
    } catch { alert('저장 오류'); }
  }

  async function addExpense() {
    const desc   = $('expenseDesc').value.trim();
    const amount = parseInt($('expenseAmount').value) || 0;
    const date   = $('expenseDate').value || formatDate(new Date());

    if (!desc)   { $('expenseDesc').focus(); return; }
    if (!amount) { $('expenseAmount').focus(); return; }

    try {
      await fetch('/api/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: desc, amount, date })
      });
      $('expenseDesc').value   = '';
      $('expenseAmount').value = '';
      $('expenseDate').value   = formatDate(new Date());
      $('expenseDesc').focus();
      await loadBudget();
    } catch { alert('저장 오류'); }
  }

  async function deleteExpense(id) {
    await fetch(`/api/expenses/${id}`, { method: 'DELETE' });
    await loadBudget();
  }

  init();
})();
