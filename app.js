let isDemo = true;
let currentUser = null;
let db = null;
let charges = [];
let maints = [];
let lastCalcCost = 0;

function initFirebase() {
  if (window.APP_CONFIG.FIREBASE.apiKey !== "YOUR_API_KEY") {
    firebase.initializeApp(window.APP_CONFIG.FIREBASE);
    db = firebase.database();
    firebase.auth().onAuthStateChanged(user => {
      if (user) {
        currentUser = user;
        isDemo = false;
        showApp(`Cloud: ${user.email.split('@')[0]}`);
        loadData();
      }
    });
  }
}

function loginWithGoogle() {
  if (!firebase.apps.length) {
    alert("กรุณาใส่ค่า Firebase Config ในไฟล์ config.js ก่อน หรือกดโหมดทดลองใช้งาน");
    return;
  }
  const provider = new firebase.auth.GoogleAuthProvider();
  firebase.auth().signInWithPopup(provider).catch(err => alert(err.message));
}

function enterDemoMode() {
  isDemo = true;
  currentUser = { uid: 'demo_local' };
  showApp("Demo Local");
  loadData();
}

function showApp(chipText) {
  document.getElementById('loginScreen').classList.add('hidden');
  document.getElementById('mainApp').classList.remove('hidden');
  document.getElementById('modeChip').textContent = chipText;
  calcCharge();
}

function logout() {
  if (!isDemo && firebase.apps.length) firebase.auth().signOut();
  location.reload();
}

function switchTab(id, el) {
  document.querySelectorAll('.tab-content').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  document.getElementById('tab-' + id).classList.add('active');
  el.classList.add('active');
}

function togglePrivacy() {
  document.querySelectorAll('.privacy-target').forEach(el => el.classList.toggle('badge-privacy'));
}

function onProviderChange() {
  const opt = document.getElementById('providerSelect').selectedOptions[0];
  document.getElementById('unitRate').value = opt.dataset.rate;
  document.getElementById('effPct').value = Math.round(Number(opt.dataset.eff) * 100);
  document.getElementById('chargeKw').value = opt.dataset.kw;
  calcCharge();
}

function calcCharge() {
  const cap = window.APP_CONFIG.DEFAULT_CAR.batteryKwh;
  const s = Number(document.getElementById('socStart').value) || 0;
  const e = Number(document.getElementById('socEnd').value) || 0;
  const rate = Number(document.getElementById('unitRate').value) || 0;
  const eff = (Number(document.getElementById('effPct').value) || 85) / 100;
  const kw = Number(document.getElementById('chargeKw').value) || 2.8;
  const disc = Number(document.getElementById('discountBaht').value) || 0;

  const pctDiff = Math.max(0, e - s);
  const netKwh = cap * (pctDiff / 100);
  const meterKwh = netKwh / eff;
  const cost = Math.max(0, (meterKwh * rate) - disc);
  const totalMin = Math.round((meterKwh / kw) * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;

  lastCalcCost = Math.ceil(cost);
  document.getElementById('resCost').textContent = lastCalcCost.toLocaleString();
  document.getElementById('resMeta').textContent =
    `เข้าแบต ${netKwh.toFixed(2)} kWh • ดึงจากตู้/มิเตอร์ ${meterKwh.toFixed(2)} kWh • ≈ ${h} ชม. ${m} นาที`;
}

function copyBudget() {
  navigator.clipboard.writeText(String(lastCalcCost));
  alert(`คัดลอกยอด ${lastCalcCost} บาทแล้ว`);
}

function saveChargeLog() {
  const opt = document.getElementById('providerSelect').selectedOptions[0];
  const s = Number(document.getElementById('socStart').value);
  const e = Number(document.getElementById('socEnd').value);
  const eff = (Number(document.getElementById('effPct').value) || 85) / 100;
  const cap = window.APP_CONFIG.DEFAULT_CAR.batteryKwh;
  const meterKwh = (cap * ((e - s) / 100)) / eff;

  const item = {
    date: new Date().toISOString(),
    provider: opt.text,
    providerId: opt.value,
    socStart: s,
    socEnd: e,
    meterKwh: Number(meterKwh.toFixed(2)),
    cost: lastCalcCost
  };

  charges.unshift(item);
  persistData('charges', item);
  renderLists();
  calcReverseBill();
  alert('บันทึกการชาร์จเรียบร้อยแล้ว');
}

function calcReverseBill() {
  const acUnits = charges
    .filter(c => c.providerId && c.providerId.startsWith('home_'))
    .reduce((sum, c) => sum + (c.meterKwh || 0), 0);
  const billBaht = Number(document.getElementById('billBaht').value) || 0;
  const billUnits = Number(document.getElementById('billUnits').value) || 0;

  document.getElementById('sumAcUnits').textContent = acUnits.toFixed(2) + ' kWh';
  if (billBaht > 0 && billUnits > 0) {
    const avgRate = billBaht / billUnits;
    const carCost = acUnits * avgRate;
    const netHome = Math.max(0, billUnits - acUnits);
    const diffBase = billBaht - window.APP_CONFIG.HOME_BASE_BILL;

    document.getElementById('avgBillRate').textContent = avgRate.toFixed(2) + ' บาท/หน่วย';
    document.getElementById('revCarCost').textContent = carCost.toFixed(2) + ' บาท';
    document.getElementById('netHomeUnits').textContent = netHome.toFixed(2) + ' kWh';
    document.getElementById('diffFromBase').textContent = (diffBase >= 0 ? '+' : '') + diffBase.toFixed(2) + ' บาท';
  }
}

async function saveMaintenance() {
  const category = document.getElementById('maintCategory').value;
  const cost = Number(document.getElementById('maintCost').value) || 0;
  const odo = Number(document.getElementById('maintOdo').value) || 0;
  const note = document.getElementById('maintNote').value || '';
  const fileInput = document.getElementById('maintFile');
  let fileUrl = '';

  if (fileInput.files.length > 0 && !isDemo && window.APP_CONFIG.GAS_URL.includes('script.google.com')) {
    const file = fileInput.files[0];
    const base64 = await toBase64(file);
    try {
      const res = await fetch(window.APP_CONFIG.GAS_URL, {
        method: 'POST',
        body: JSON.stringify({
          action: 'upload',
          secret: window.APP_CONFIG.GAS_SECRET,
          userId: currentUser.uid,
          category,
          fileName: `${Date.now()}_${file.name}`,
          mimeType: file.type,
          base64: base64.split(',')[1]
        })
      });
      const json = await res.json();
      if (json.status === 'success') fileUrl = json.viewUrl;
    } catch (e) {
      alert('อัปโหลดไฟล์เข้า Drive ไม่สำเร็จ: ' + e.message);
    }
  }

  const item = { date: new Date().toISOString(), category, cost, odo, note, fileUrl };
  maints.unshift(item);
  persistData('maintenance', item);
  renderLists();
  alert('บันทึกรายการเรียบร้อยแล้ว');
}

function toBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.readAsDataURL(file);
    r.onload = () => resolve(r.result);
    r.onerror = err => reject(err);
  });
}

function persistData(node, item) {
  if (isDemo || !db) {
    localStorage.setItem('q05_' + node, JSON.stringify(node === 'charges' ? charges : maints));
  } else {
    db.ref(`users/${currentUser.uid}/${node}`).push(item);
  }
}

function loadData() {
  if (isDemo || !db) {
    charges = JSON.parse(localStorage.getItem('q05_charges') || '[]');
    maints = JSON.parse(localStorage.getItem('q05_maintenance') || '[]');
    renderLists();
    calcReverseBill();
  } else {
    db.ref(`users/${currentUser.uid}/charges`).on('value', s => {
      charges = s.val() ? Object.values(s.val()).reverse() : [];
      renderLists();
      calcReverseBill();
    });
    db.ref(`users/${currentUser.uid}/maintenance`).on('value', s => {
      maints = s.val() ? Object.values(s.val()).reverse() : [];
      renderLists();
    });
  }
}

function renderLists() {
  document.getElementById('chargeHistoryList').innerHTML = charges.slice(0, 10).map(c =>
    `<div class="list-item"><b>${c.provider}</b> (${c.socStart}% → ${c.socEnd}%)<br>${c.meterKwh} kWh • <span class="privacy-target">${c.cost} บาท</span></div>`
  ).join('') || '<p style="font-size:0.8rem; color:var(--muted);">ยังไม่มีประวัติ</p>';

  document.getElementById('maintHistoryList').innerHTML = maints.slice(0, 10).map(m =>
    `<div class="list-item"><b>${m.category}</b> • ${m.cost} บาท (${m.odo} กม.)<br>${m.note} ${m.fileUrl ? `<a href="${m.fileUrl}" target="_blank" style="color:var(--accent);">[เปิดดูไฟล์]</a>` : ''}</div>`
  ).join('') || '<p style="font-size:0.8rem; color:var(--muted);">ยังไม่มีรายการ</p>';
}

async function refreshFuelPrice() {
  if (!window.APP_CONFIG.GAS_URL.includes('script.google.com')) {
    alert('กรุณาใส่ GAS_URL ใน config.js ก่อนเพื่อดึงราคาน้ำมันจริง');
    return;
  }
  const res = await fetch(window.APP_CONFIG.GAS_URL);
  const json = await res.json();
  if (json.status === 'success') {
    document.getElementById('fuelPriceDisplay').textContent = `${json.fuel.gasohol95} บาท/ลิตร`;
  }
}

function exportCSV() {
  const rows = [['Date', 'Provider', 'Start%', 'End%', 'MeterKwh', 'CostBaht']];
  charges.forEach(c => rows.push([c.date, c.provider, c.socStart, c.socEnd, c.meterKwh, c.cost]));
  const csv = rows.map(r => r.join(',')).join('
');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'q05_charges.csv';
  a.click();
}

initFirebase();
