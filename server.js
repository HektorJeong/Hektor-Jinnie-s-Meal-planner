const express = require('express');
const cors = require('cors');
const path = require('path');
const admin = require('firebase-admin');
const fetch = require('node-fetch');

// 로컬 개발 시 .env 파일 로드
if (process.env.NODE_ENV !== 'production') {
  try { require('dotenv').config(); } catch {}
}

const app = express();
const PORT = process.env.PORT || 3000;

// ── Firebase 초기화 ──────────────────────────────
if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
  console.error('\n❌ FIREBASE_SERVICE_ACCOUNT 환경 변수가 설정되지 않았습니다.');
  console.error('   Firebase 콘솔에서 서비스 계정 키를 발급받아 .env 파일에 붙여넣으세요.\n');
  process.exit(1);
}

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
// private_key 개행 처리
if (serviceAccount.private_key) {
  serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
}

admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();
console.log('✅ Firebase Firestore 연결 성공');

// ── 유틸: Firestore doc → JS 객체 (id 포함) ─────
function docToObj(doc) {
  return { id: doc.id, ...doc.data() };
}

// ── 식비 기간 계산 (매월 25일 리셋) ─────────────
function getCurrentPeriod() {
  const now = new Date();
  const day = now.getDate();
  let sYear = now.getFullYear();
  let sMonth = now.getMonth(); // 0-based

  if (day < 25) {
    sMonth -= 1;
    if (sMonth < 0) { sMonth = 11; sYear -= 1; }
  }

  const startDate = `${sYear}-${String(sMonth + 1).padStart(2,'0')}-25`;
  const endObj = new Date(sYear, sMonth + 1, 24);
  const endDate = `${endObj.getFullYear()}-${String(endObj.getMonth()+1).padStart(2,'0')}-24`;
  const periodKey = `${sYear}-${String(sMonth + 1).padStart(2,'0')}`;
  return { startDate, endDate, periodKey };
}

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── 특정 월의 식단 조회 ──────────────────────────
app.get('/api/meals/:year/:month', async (req, res) => {
  const { year, month } = req.params;
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  try {
    const snap = await db.collection('meals')
      .where('date', '>=', prefix + '-01')
      .where('date', '<=', prefix + '-31')
      .orderBy('date')
      .get();
    res.json(snap.docs.map(docToObj));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 식단 추가 ────────────────────────────────────
app.post('/api/meals', async (req, res) => {
  const { date, meal_type, food_name, calories, amount } = req.body;
  if (!date || !food_name) {
    return res.status(400).json({ error: '날짜와 음식 이름이 필요합니다.' });
  }
  try {
    const data = {
      date,
      meal_type: meal_type || '식사',
      food_name,
      calories: parseInt(calories) || 0,
      amount: amount || '',
      created_at: new Date().toISOString()
    };
    const ref = await db.collection('meals').add(data);
    res.json({ id: ref.id, ...data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 식단 삭제 ────────────────────────────────────
app.delete('/api/meals/:id', async (req, res) => {
  try {
    await db.collection('meals').doc(req.params.id).delete();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 냉장고 재료 조회 ─────────────────────────────
app.get('/api/fridge', async (req, res) => {
  try {
    const snap = await db.collection('fridge').orderBy('name').get();
    res.json(snap.docs.map(docToObj));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 냉장고 재료 추가 ─────────────────────────────
app.post('/api/fridge', async (req, res) => {
  const { name, category } = req.body;
  if (!name) return res.status(400).json({ error: '재료 이름이 필요합니다.' });

  try {
    // 중복 확인
    const existing = await db.collection('fridge').where('name', '==', name.trim()).get();
    if (!existing.empty) {
      return res.status(409).json({ error: '이미 추가된 재료입니다.' });
    }
    const data = {
      name: name.trim(),
      category: category || '기타',
      added_at: new Date().toISOString()
    };
    const ref = await db.collection('fridge').add(data);
    res.json({ id: ref.id, ...data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 냉장고 재료 삭제 ─────────────────────────────
app.delete('/api/fridge/:id', async (req, res) => {
  try {
    await db.collection('fridge').doc(req.params.id).delete();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 냉장고 재료 전체 삭제 ────────────────────────
app.delete('/api/fridge', async (req, res) => {
  try {
    const snap = await db.collection('fridge').get();
    const batch = db.batch();
    snap.docs.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 기본 양념 — 항상 있다고 간주해서 매칭 계산에서 제외
const BASIC_SEASONINGS = new Set([
  '간장', '된장', '고추장', '소금', '설탕', '참기름', '고춧가루', '후추',
  '식용유', '참깨', '깨소금', '새우젓', '물엿',
  '굴소스', '두반장', '전분', '생강', '팔각', '화자오', '중화간장',
  '올리브오일', '케첩', '마요네즈', '식초', '버터', '크림',
  '파마산치즈', '드레싱', '허브', '시나몬', '메이플시럽', '파슬리', '레몬',
  '토마토소스', '로즈마리', '타임', '바질', '오레가노', '우스터소스',
  '빵가루', '밀가루',
  '미림', '청주', '다시', '미소', '와사비', '폰즈', '쯔유', '쇼유',
  '카레가루'
]);

// ── 요리 추천 ────────────────────────────────────
app.get('/api/recommend', async (req, res) => {
  try {
    const recipes = require('./data/recipes.json');
    const snap = await db.collection('fridge').get();
    const myIngredients = new Set(snap.docs.map(d => d.data().name));

    if (myIngredients.size === 0) return res.json([]);

    const scored = recipes.map(recipe => {
      const allRequired = recipe.ingredients;
      const mainRequired = allRequired.filter(ing => !BASIC_SEASONINGS.has(ing));
      const seasoningsInRecipe = allRequired.filter(ing => BASIC_SEASONINGS.has(ing));
      const matchedMain = mainRequired.filter(ing => myIngredients.has(ing));
      const missingMain = mainRequired.filter(ing => !myIngredients.has(ing));
      const matchRate = mainRequired.length === 0 ? 1 : matchedMain.length / mainRequired.length;
      return { ...recipe, matched: matchedMain, missing: missingMain, seasonings: seasoningsInRecipe, matchRate, mainCount: mainRequired.length };
    });

    const matched = scored.filter(r => r.matched.length > 0);

    const CUISINES = ['한식', '중식', '양식', '일식'];
    const grouped = {};
    CUISINES.forEach(c => { grouped[c] = []; });
    matched.forEach(r => {
      const c = r.cuisine || '한식';
      if (!grouped[c]) grouped[c] = [];
      grouped[c].push(r);
    });

    const result = [];
    CUISINES.forEach(c => {
      const items = (grouped[c] || [])
        .sort((a, b) => b.matchRate - a.matchRate || a.mainCount - b.mainCount)
        .slice(0, 10);
      result.push(...items);
    });
    result.sort((a, b) => b.matchRate - a.matchRate || a.mainCount - b.mainCount);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 음식 칼로리 검색 ─────────────────────────────
app.get('/api/search-food', async (req, res) => {
  const query = (req.query.q || '').trim();
  if (!query) return res.json([]);

  const koreanFoods = require('./data/foods.json');
  const local = koreanFoods.filter(f => f.name.includes(query)).slice(0, 8);

  if (local.length >= 3) return res.json(local);

  try {
    const url = `https://world.openfoodfacts.org/cgi/search.pl?action=process&json=1&search_terms=${encodeURIComponent(query)}&fields=product_name,nutriments&page_size=5`;
    const response = await fetch(url, { timeout: 4000 });
    const data = await response.json();
    const external = (data.products || [])
      .filter(p => p.product_name && p.nutriments && p.nutriments['energy-kcal_100g'])
      .map(p => ({ name: p.product_name, calories: Math.round(p.nutriments['energy-kcal_100g']), unit: '100g당', source: 'web' }))
      .slice(0, 5);
    res.json([...local, ...external]);
  } catch {
    res.json(local);
  }
});

// ── 식비 현황 조회 ────────────────────────────────
app.get('/api/budget', async (req, res) => {
  try {
    const { startDate, endDate, periodKey } = getCurrentPeriod();

    const budgetDoc = await db.collection('budgets').doc(periodKey).get();
    const budgetAmount = budgetDoc.exists ? budgetDoc.data().amount : 0;

    const snap = await db.collection('expenses')
      .where('date', '>=', startDate)
      .where('date', '<=', endDate)
      .orderBy('date', 'desc')
      .get();

    const expenses = snap.docs.map(docToObj);
    const totalSpent = expenses.reduce((s, e) => s + e.amount, 0);

    res.json({ startDate, endDate, periodKey, budgetAmount, totalSpent, remaining: budgetAmount - totalSpent, expenses });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 예산 설정 ─────────────────────────────────────
app.post('/api/budget', async (req, res) => {
  try {
    const { amount } = req.body;
    const { periodKey } = getCurrentPeriod();
    await db.collection('budgets').doc(periodKey).set({ amount: parseInt(amount) || 0, periodKey });
    res.json({ periodKey, amount: parseInt(amount) || 0 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 지출 추가 ─────────────────────────────────────
app.post('/api/expenses', async (req, res) => {
  const { description, amount, date } = req.body;
  if (!description || !amount) return res.status(400).json({ error: '필수 항목 누락' });
  try {
    const data = {
      date: date || new Date().toISOString().slice(0, 10),
      description: description.trim(),
      amount: parseInt(amount) || 0,
      created_at: new Date().toISOString()
    };
    const ref = await db.collection('expenses').add(data);
    res.json({ id: ref.id, ...data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 지출 삭제 ─────────────────────────────────────
app.delete('/api/expenses/:id', async (req, res) => {
  try {
    await db.collection('expenses').doc(req.params.id).delete();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log('\n🍱 식단 플레너 실행 중');
  console.log(`📱 PC 접속: http://localhost:${PORT}`);
  const { networkInterfaces } = require('os');
  const nets = networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(`📶 휴대폰 접속 (같은 WiFi): http://${net.address}:${PORT}`);
      }
    }
  }
  console.log('');
});
