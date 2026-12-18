(() => {
  const CFG = window.APP_CONFIG;
  const $ = (id) => document.getElementById(id);

  const FALLBACK_CAR_SVG = "data:image/svg+xml," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 220">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0%" stop-color="#64748b"/><stop offset="100%" stop-color="#1e293b"/>' +
    '</linearGradient></defs>' +
    '<ellipse cx="300" cy="182" rx="230" ry="18" fill="rgba(0,0,0,0.45)"/>' +
    '<path d="M85 135 L110 90 Q150 48 245 48 L360 48 Q425 48 475 88 L525 102 Q545 108 545 132 L540 154 Q535 162 515 162 L92 162 Q75 162 78 145 Z" fill="url(#g)" stroke="#94a3b8" stroke-width="2"/>' +
    '<path d="M165 88 Q200 60 250 60 L355 60 Q405 60 435 88 Z" fill="#0f172a" opacity="0.85"/>' +
    '<circle cx="170" cy="160" r="34" fill="#090d16" stroke="#94a3b8" stroke-width="5"/>' +
    '<circle cx="170" cy="160" r="14" fill="#334155"/>' +
    '<circle cx="440" cy="160" r="34" fill="#090d16" stroke="#94a3b8" stroke-width="5"/>' +
    '<circle cx="440" cy="160" r="14" fill="#334155"/>' +
    '<rect x="505" y="108" width="28" height="8" rx="4" fill="#34d399"/>' +
    '</svg>'
  );

  const state = {
    isDemo: true,
    user: null,
    db: null,
    chargeMode: "home",
    fuelPrice: CFG.DEFAULT_FUEL_G95,
    charges: [],
    bills: [],
    maints: [],
    lastPrimaryValue: 0,
    theme: localStorage.getItem("q05_theme") || "nevo-dark",
    billDay: Number(localStorage.getItem("q05_bill_day")) || CFG.DEFAULT_BILL_DAY
  };

  function init() {
    applyTheme(state.theme);
    populateStatic();
    bindEvents();
    restorePrefs();
    initFirebase();
    calcCharge();
    calcTrip();
    checkReminder();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  function applyTheme(themeId) {
    state.theme = themeId;
    document.documentElement.setAttribute("data-theme", themeId);
    localStorage.setItem("q05_theme", themeId);
    document.querySelectorAll(".theme-chip").forEach((el) => {
      el.classList.toggle("active", el.dataset.themeId === themeId);
    });
  }

  function populateStatic() {
    const c = CFG.CAR;
    $("carTitle").textContent = c.name;
    $("carSub").textContent = `${c.plate} • ${c.color} • OBC ${c.obcKw}kW`;
    $("infoPlate").textContent = c.plate;
    $("infoVin").textContent = c.vin;
    $("homeFuelPrice").textContent = `${state.fuelPrice.toFixed(2)} ฿`;
    $("billDaySetting").value = state.billDay;

    const now = new Date();
    $("billMonth").value = now.toISOString().slice(0, 7);
    $("billDate").value = now.toISOString().slice(0, 10);

    const img = $("carImg");
    img.onerror = () => { img.src = FALLBACK_CAR_SVG; };

    const dcProviders = CFG.PROVIDERS.filter((p) => !p.isHome);
    $("providerSelect").innerHTML = dcProviders.map(
      (p) => `<option value="${p.id}">${p.name}</option>`
    ).join("");
    if (dcProviders.length) applyDcProvider(dcProviders[0]);

    $("maintCategory").innerHTML = CFG.MAINT_CATEGORIES.map(
      (m) => `<option value="${m.id}">${m.label}</option>`
    ).join("");

    $("themeGrid").innerHTML = CFG.THEMES.map((t) => `
      <button type="button" class="theme-chip ${t.id === state.theme ? "active" : ""}" data-theme-id="${t.id}">
        <span class="theme-dot" style="background:${t.swatch}"></span>
        <span>${t.name.split(" ")[0]}</span>
      </button>
    `).join("");
  }

  function restorePrefs() {
    const savedIce = localStorage.getItem("q05_ice_kml");
    const savedEv100 = localStorage.getItem("q05_ev_100");
    if (savedIce) $("iceKmPerL").value = savedIce;
    if (savedEv100) $("evKwh100").value = savedEv100;
  }

  function bindEvents() {
    $("loginTabGoogle").addEventListener("click", () => switchLoginTab("google"));
    $("loginTabEmail").addEventListener("click", () => switchLoginTab("email"));
    $("btnGoogleLogin").addEventListener("click", loginGoogle);
    $("btnEmailSignIn").addEventListener("click", loginEmail);
    $("btnEmailSignUp").addEventListener("click", signUpEmail);
    $("btnDemoLogin").addEventListener("click", enterDemoMode);
    $("btnLogout").addEventListener("click", logout);

    $("btnPrivacy").addEventListener("click", () => {
      document.querySelectorAll(".privacy").forEach((el) => el.classList.toggle("blur"));
    });

    $("btnGoBill").addEventListener("click", () => switchTab("bill"));
    $("btnQuick2080").addEventListener("click", () => quickHomeCharge(20, 80));
    $("btnQuick30100").addEventListener("click", () => quickHomeCharge(30, 100));

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll(".shortcut-card").forEach((card) => {
      card.addEventListener("click", () => {
        if (card.dataset.mode) setChargeMode(card.dataset.mode);
        switchTab(card.dataset.goto);
      });
    });

    document.querySelectorAll(".help-btn").forEach((b) => {
      b.addEventListener("click", () => alert(b.dataset.help));
    });

    $("themeGrid").addEventListener("click", (e) => {
      const chip = e.target.closest(".theme-chip");
      if (!chip) return;
      applyTheme(chip.dataset.themeId);
      if (!state.isDemo && state.db && state.user) {
        state.db.ref(`users/${state.user.uid}/settings/theme`).set(chip.dataset.themeId);
      }
    });

    $("billDaySetting").addEventListener("change", (e) => {
      state.billDay = Math.min(28, Math.max(1, Number(e.target.value) || 18));
      localStorage.setItem("q05_bill_day", String(state.billDay));
      checkReminder();
    });

    $("segHome").addEventListener("click", () => setChargeMode("home"));
    $("segDc").addEventListener("click", () => setChargeMode("dc"));

    document.querySelectorAll(".chip-btn").forEach((chip) => {
      chip.addEventListener("click", () => {
        const val = Number(chip.dataset.target);
        $("socEnd").value = val;
        $("socEndRange").value = val;
        calcCharge();
      });
    });

    $("socEndRange").addEventListener("input", (e) => {
      $("socEnd").value = e.target.value;
      calcCharge();
    });
    $("socEnd").addEventListener("input", (e) => {
      $("socEndRange").value = Math.min(100, Math.max(5, Number(e.target.value) || 80));
      calcCharge();
    });

    ["socStart", "unitRate", "effPct", "chargeKw", "discountBaht"].forEach((id) => {
      $(id).addEventListener("input", calcCharge);
    });

    $("providerSelect").addEventListener("change", (e) => {
      const p = CFG.PROVIDERS.find((x) => x.id === e.target.value);
      if (p) applyDcProvider(p);
    });

    $("btnCopyBudget").addEventListener("click", () => {
      navigator.clipboard.writeText(String(state.lastPrimaryValue));
    });
    $("btnSaveCharge").addEventListener("click", saveCharge);

    ["billMonth", "billDate", "billBaht", "billUnits", "billOdo", "evKwh100", "iceKmPerL"].forEach((id) => {
      $(id)?.addEventListener("input", () => {
        if (id === "iceKmPerL") localStorage.setItem("q05_ice_kml", $(id).value);
        if (id === "evKwh100") localStorage.setItem("q05_ev_100", $(id).value);
        calcReverseBill();
      });
    });

    $("btnSaveBill").addEventListener("click", saveBill);
    $("btnShareSummary").addEventListener("click", shareBillSummary);
    $("btnAddCalendar").addEventListener("click", downloadBillCalendarIcs);
    $("btnExportCsv").addEventListener("click", exportCSV);

    ["tripDist", "tripSoc", "tripSpeed"].forEach((id) => $(id).addEventListener("input", calcTrip));

    $("btnSaveMaint").addEventListener("click", saveMaintenance);
    $("btnCopyVin").addEventListener("click", () => navigator.clipboard.writeText(CFG.CAR.vin));
    $("btnSave12v").addEventListener("click", save12v);
    $("btnBackupJson").addEventListener("click", backupJson);
    $("restoreJsonInput").addEventListener("change", restoreJson);
  }

  function switchLoginTab(mode) {
    const isGoogle = mode === "google";
    $("loginTabGoogle").classList.toggle("active", isGoogle);
    $("loginTabEmail").classList.toggle("active", !isGoogle);
    $("googleLoginPane").classList.toggle("hidden", !isGoogle);
    $("emailLoginPane").classList.toggle("hidden", isGoogle);
  }

  function initFirebase() {
    if (!window.firebase || !CFG.FIREBASE.apiKey) return;
    firebase.initializeApp(CFG.FIREBASE);
    state.db = firebase.database();

    firebase.auth().getRedirectResult().catch(() => {});
    firebase.auth().onAuthStateChanged((user) => {
      if (user) {
        state.user = user;
        state.isDemo = false;
        showApp(user.email.split("@")[0].toUpperCase());
        loadData();
        loadFuelPrice();
      }
    });
  }

  async function loginGoogle() {
    if (!window.firebase || !firebase.apps.length) return alert("ไม่พบการตั้งค่า Firebase");
    const provider = new firebase.auth.GoogleAuthProvider();
    try {
      await firebase.auth().signInWithPopup(provider);
    } catch (err) {
      if (err.code === "auth/popup-blocked" || err.code === "auth/operation-not-supported-in-this-environment") {
        firebase.auth().signInWithRedirect(provider);
      } else {
        alert("ล็อกอิน Google ไม่สำเร็จ: " + err.message + "\nแนะนำใช้แท็บ อีเมล / รหัสผ่าน แทนบน Safari PWA");
      }
    }
  }

  async function loginEmail() {
    const email = $("authEmail").value.trim();
    const pass = $("authPassword").value;
    if (!email || !pass) return alert("กรุณากรอกอีเมลและรหัสผ่าน");
    try {
      await firebase.auth().signInWithEmailAndPassword(email, pass);
    } catch (err) {
      alert("เข้าสู่ระบบไม่สำเร็จ: " + err.message);
    }
  }

  async function signUpEmail() {
    const email = $("authEmail").value.trim();
    const pass = $("authPassword").value;
    if (!email || pass.length < 6) return alert("กรุณากรอกอีเมลและรหัสผ่านอย่างน้อย 6 ตัวอักษร");
    try {
      await firebase.auth().createUserWithEmailAndPassword(email, pass);
    } catch (err) {
      alert("สมัครสมาชิกไม่สำเร็จ: " + err.message);
    }
  }

  function enterDemoMode() {
    state.isDemo = true;
    state.user = { uid: "demo_local" };
    showApp("LOCAL");
    loadData();
  }

  function showApp(badge) {
    $("loginScreen").classList.add("hidden");
    $("mainApp").classList.remove("hidden");
    $("modeBadge").textContent = badge;
    calcCharge();
  }

  function logout() {
    if (!state.isDemo && window.firebase && firebase.apps.length) {
      firebase.auth().signOut();
    }
    location.reload();
  }

  function switchTab(id) {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".nav-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === id);
    });
    const el = $(`tab-${id}`);
    if (el) el.classList.add("active");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setChargeMode(mode) {
    state.chargeMode = mode;
    $("segHome").classList.toggle("active", mode === "home");
    $("segDc").classList.toggle("active", mode === "dc");
    $("dcFields").classList.toggle("hidden", mode === "home");
    calcCharge();
  }

  function applyDcProvider(p) {
    $("unitRate").value = p.rate;
    $("effPct").value = Math.round(p.eff * 100);
    $("chargeKw").value = p.kw;
    calcCharge();
  }

  function quickHomeCharge(start, end) {
    if (!confirm(`บันทึกชาร์จบ้าน AC ${start}% → ${end}% เลยใช่ไหมครับ?`)) return;
    const netKwh = CFG.CAR.batteryKwh * ((end - start) / 100);
    const meterKwh = netKwh / CFG.CAR.homeEfficiency;
    const item = {
      id: "chg_" + Date.now(),
      date: new Date().toISOString(),
      provider: "บ้าน • AC 13A",
      isHome: true,
      socStart: start,
      socEnd: end,
      meterKwh: Number(meterKwh.toFixed(2)),
      cost: 0
    };
    state.charges.unshift(item);
    persistList("charges", state.charges, item);
    renderAll();
    alert(`บันทึกเรียบร้อย (${item.meterKwh} kWh)`);
  }

  function calcCharge() {
    const start = Math.min(100, Math.max(0, Number($("socStart").value) || 0));
    const end = Math.min(100, Math.max(0, Number($("socEnd").value) || 0));
    const diff = Math.max(0, end - start);

    $("gaugeStartLbl").textContent = `${start}%`;
    $("gaugeEndLbl").textContent = `${end}%`;
    $("gaugeFill").style.left = `${start}%`;
    $("gaugeFill").style.width = `${diff}%`;

    document.querySelectorAll(".chip-btn").forEach((c) => {
      c.classList.toggle("active", Number(c.dataset.target) === end);
    });

    const netKwh = CFG.CAR.batteryKwh * (diff / 100);

    if (state.chargeMode === "home") {
      const meterKwh = netKwh / CFG.CAR.homeEfficiency;
      const mins = Math.round((meterKwh / CFG.CAR.homeKw) * 60);
      state.lastPrimaryValue = Number(meterKwh.toFixed(2));
      $("readoutLabel").textContent = "หน่วยไฟบ้าน (รวม Loss 15%)";
      $("resPrimary").textContent = `${meterKwh.toFixed(2)} kWh`;
      $("resMeta").innerHTML = `เข้าแบต ${netKwh.toFixed(2)} kWh<br/>≈ ${Math.floor(mins / 60)} ชม. ${mins % 60} นาที`;
    } else {
      const rate = Number($("unitRate").value) || 7.5;
      const eff = (Number($("effPct").value) || 93) / 100;
      const kw = Number($("chargeKw").value) || 45;
      const disc = Number($("discountBaht").value) || 0;
      const meterKwh = netKwh / eff;
      const cost = Math.ceil(Math.max(0, meterKwh * rate - disc));
      const mins = Math.round((meterKwh / kw) * 60);
      state.lastPrimaryValue = cost;
      $("readoutLabel").textContent = "งบประมาณที่แนะนำ";
      $("resPrimary").textContent = `${cost.toLocaleString()} ฿`;
      $("resMeta").innerHTML = `${meterKwh.toFixed(2)} kWh<br/>≈ ${Math.floor(mins / 60)} ชม. ${mins % 60} นาที`;
    }
  }

  function saveCharge() {
    const start = Number($("socStart").value) || 0;
    const end = Number($("socEnd").value) || 0;
    const diff = Math.max(0, end - start);
    if (diff <= 0) return;

    const netKwh = CFG.CAR.batteryKwh * (diff / 100);
    let item;
    if (state.chargeMode === "home") {
      const meterKwh = netKwh / CFG.CAR.homeEfficiency;
      item = {
        id: "chg_" + Date.now(),
        date: new Date().toISOString(),
        provider: "บ้าน • AC 13A",
        isHome: true,
        socStart: start,
        socEnd: end,
        meterKwh: Number(meterKwh.toFixed(2)),
        cost: 0
      };
    } else {
      const p = CFG.PROVIDERS.find((x) => x.id === $("providerSelect").value);
      const eff = (Number($("effPct").value) || 93) / 100;
      const meterKwh = netKwh / eff;
      item = {
        id: "chg_" + Date.now(),
        date: new Date().toISOString(),
        provider: p ? p.name : "DC Charger",
        isHome: false,
        socStart: start,
        socEnd: end,
        meterKwh: Number(meterKwh.toFixed(2)),
        cost: state.lastPrimaryValue
      };
    }

    state.charges.unshift(item);
    persistList("charges", state.charges, item);
    renderAll();
    switchTab("bill");
  }

  function deleteCharge(idx) {
    const target = state.charges[idx];
    if (!target || !confirm(`ลบรายการ "${target.provider}" (${target.meterKwh} kWh)?`)) return;
    state.charges.splice(idx, 1);
    syncCollection("charges", state.charges);
    renderAll();
  }

  function deleteMaint(idx) {
    const target = state.maints[idx];
    if (!target || !confirm(`ลบรายการ "${target.category}" (${target.cost} ฿)?`)) return;
    state.maints.splice(idx, 1);
    syncCollection("maintenance", state.maints);
    renderAll();
  }

  function getChargesForSelectedBillCycle() {
    const billDateStr = $("billDate").value;
    if (!billDateStr) return state.charges;
    const cutoff = new Date(billDateStr + "T23:59:59");
    const prevBillDates = state.bills
      .map((b) => b.billDate)
      .filter((d) => d && d < billDateStr)
      .sort()
      .reverse();
    const startDate = prevBillDates.length ? new Date(prevBillDates[0] + "T23:59:59") : new Date(0);
    return state.charges.filter((c) => {
      const cd = new Date(c.date);
      return cd > startDate && cd <= cutoff;
    });
  }

  function calcReverseBill() {
    const totalAcAll = state.charges.filter((c) => c.isHome).reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const totalDcAll = state.charges.filter((c) => !c.isHome).reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const totalDcCost = state.charges.filter((c) => !c.isHome).reduce((s, c) => s + (Number(c.cost) || 0), 0);

    const cycleCharges = getChargesForSelectedBillCycle();
    const acUnits = cycleCharges.filter((c) => c.isHome).reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const dcUnits = cycleCharges.filter((c) => !c.isHome).reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const dcCostCycle = cycleCharges.filter((c) => !c.isHome).reduce((s, c) => s + (Number(c.cost) || 0), 0);

    $("sumAcUnits").textContent = `${acUnits.toFixed(2)} kWh`;
    $("sumDcUnits").textContent = `${dcUnits.toFixed(2)} kWh`;
    $("homeAcKwh").textContent = `${totalAcAll.toFixed(1)} kWh`;

    const iceKmPerL = Number($("iceKmPerL").value) || CFG.ICE_KM_PER_LITER;
    const evKwh100 = Number($("evKwh100").value) || CFG.EV_KWH_PER_100KM;
    const evKmPerKwh = 100 / evKwh100;

    const icePerKm = state.fuelPrice / iceKmPerL;
    $("iceCostPerKm").textContent = `${icePerKm.toFixed(2)} ฿`;
    $("iceCompareLabel").textContent = `รถน้ำมัน (${iceKmPerL} กม./L)`;
    $("iceKmPerBaht").textContent = `≈ ${(1 / icePerKm).toFixed(2)} กม. ต่อ 1 บาท`;

    const estKmAll = (totalAcAll + totalDcAll) * evKmPerKwh;
    const iceCostAll = estKmAll * icePerKm;
    const evCostAll = (totalAcAll * CFG.CAR.homeDefaultRate) + totalDcCost;
    $("homeSaved").textContent = `${Math.max(0, Math.round(iceCostAll - evCostAll)).toLocaleString()} ฿`;

    // Calculate cycle distance from Odometer
    const billDateStr = $("billDate").value;
    const prevBills = state.bills.filter((b) => b.billDate && b.billDate < billDateStr && b.odo > 0).sort((a, b) => b.billDate.localeCompare(a.billDate));
    const lastOdo = prevBills.length ? Number(prevBills[0].odo) : 0;
    const currentOdo = Number($("billOdo").value) || 0;
    const cycleDist = currentOdo > lastOdo ? currentOdo - lastOdo : Math.round((acUnits + dcUnits) * evKmPerKwh);

    $("homeLatestOdo").textContent = currentOdo > 0 ? `${currentOdo.toLocaleString()} กม.` : (lastOdo > 0 ? `${lastOdo.toLocaleString()} กม.` : "- กม.");
    $("cycleDistKm").textContent = `${cycleDist.toLocaleString()} กม.`;

    const billBaht = Number($("billBaht").value) || 0;
    const billUnits = Number($("billUnits").value) || 0;

    if (billBaht > 0 && billUnits > 0) {
      const avg = billBaht / billUnits;
      const carCost = acUnits * avg;
      const homeCost = Math.max(0, billBaht - carCost);
      const diff = billBaht - CFG.HOME_BASE_BILL;

      const evPct = Math.min(100, Math.round((acUnits / billUnits) * 100));
      $("splitEv").style.width = `${evPct}%`;
      $("splitHome").style.width = `${100 - evPct}%`;
      $("legendEv").textContent = `รถ EV AC: ${evPct}%`;
      $("legendHome").textContent = `บ้าน: ${100 - evPct}%`;

      $("avgBillRate").textContent = `${avg.toFixed(2)} ฿/kWh`;
      $("revCarCost").textContent = `${carCost.toFixed(2)} ฿`;
      $("revHomeCost").textContent = `${homeCost.toFixed(2)} ฿`;
      $("diffFromBase").textContent = `${diff >= 0 ? "+" : ""}${diff.toFixed(2)} ฿`;

      const evTotalCycle = carCost + dcCostCycle;
      const evPerKm = cycleDist > 0 ? evTotalCycle / cycleDist : (avg * evKwh100) / 100;
      $("evCostPerKm").textContent = `${evPerKm.toFixed(2)} ฿`;
      $("evKmPerBaht").textContent = evPerKm > 0 ? `≈ ${(1 / evPerKm).toFixed(2)} กม. ต่อ 1 บาท` : "≈ -";

      // Real charging efficiency vs car screen
      const paidKwh = acUnits + dcUnits;
      if (paidKwh > 0 && cycleDist > 0) {
        const netUsed = (cycleDist / 100) * evKwh100;
        const effReal = Math.min(100, Math.round((netUsed / paidKwh) * 100));
        $("realEffPct").textContent = `${effReal}%`;
      } else {
        $("realEffPct").textContent = "-";
      }
    } else {
      const fallbackPerKm = (CFG.CAR.homeDefaultRate * evKwh100) / 100;
      $("evCostPerKm").textContent = `${fallbackPerKm.toFixed(2)} ฿`;
      $("evKmPerBaht").textContent = `≈ ${(1 / fallbackPerKm).toFixed(2)} กม. ต่อ 1 บาท`;
      $("realEffPct").textContent = "-";
    }
  }

  function saveBill() {
    const month = $("billMonth").value;
    const billDate = $("billDate").value;
    const billBaht = Number($("billBaht").value) || 0;
    const billUnits = Number($("billUnits").value) || 0;
    const odo = Number($("billOdo").value) || 0;
    const evKwh100 = Number($("evKwh100").value) || CFG.EV_KWH_PER_100KM;
    const iceKmPerL = Number($("iceKmPerL").value) || CFG.ICE_KM_PER_LITER;

    if (!month || !billDate || billBaht <= 0 || billUnits <= 0) {
      return alert("กรุณากรอกรอบบิล วันที่บิลออก ยอดเงิน และหน่วยรวมให้ครบ");
    }

    const cycleCharges = getChargesForSelectedBillCycle();
    const acUnits = cycleCharges.filter((c) => c.isHome).reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const dcUnits = cycleCharges.filter((c) => !c.isHome).reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const dcCost = cycleCharges.filter((c) => !c.isHome).reduce((s, c) => s + (Number(c.cost) || 0), 0);

    const avgRate = billBaht / billUnits;
    const carAcCost = acUnits * avgRate;
    const prevBills = state.bills.filter((b) => b.billDate && b.billDate < billDate && b.odo > 0).sort((a, b) => b.billDate.localeCompare(a.billDate));
    const lastOdo = prevBills.length ? Number(prevBills[0].odo) : 0;
    const estKm = odo > lastOdo ? odo - lastOdo : Math.round((acUnits + dcUnits) * (100 / evKwh100));

    const iceCost = (estKm / iceKmPerL) * state.fuelPrice;
    const saved = Math.max(0, Math.round(iceCost - (carAcCost + dcCost)));

    const record = {
      month,
      billDate,
      billBaht,
      billUnits,
      odo,
      cycleDist: estKm,
      acUnits: Number(acUnits.toFixed(2)),
      avgRate: Number(avgRate.toFixed(2)),
      carAcCost: Number(carAcCost.toFixed(2)),
      savedBaht: saved,
      createdAt: new Date().toISOString()
    };

    const existingIdx = state.bills.findIndex((b) => b.month === month);
    if (existingIdx >= 0) state.bills[existingIdx] = record;
    else state.bills.push(record);
    state.bills.sort((a, b) => a.month.localeCompare(b.month));

    if (state.isDemo || !state.db) localStorage.setItem("q05_bills", JSON.stringify(state.bills));
    else state.db.ref(`users/${state.user.uid}/bills/${month}`).set(record);

    renderAll();
    checkReminder();
    alert(`บันทึกบิลเดือน ${month} เรียบร้อยแล้ว`);
  }

  function shareBillSummary() {
    const month = $("billMonth").value || "-";
    const dist = $("cycleDistKm").textContent;
    const carCost = $("revCarCost").textContent;
    const homeCost = $("revHomeCost").textContent;
    const perKm = $("evCostPerKm").textContent;
    const text = `สรุปบิล My Q05 รอบ ${month}\n• ระยะทาง: ${dist}\n• ค่ารถ AC: ${carCost}\n• ค่าไฟบ้านสุทธิ: ${homeCost}\n• ต้นทุนเฉลี่ย: ${perKm}/กม.`;
    navigator.clipboard.writeText(text).then(() => {
      alert("คัดลอกสรุปแล้ว! นำไปวางส่งใน LINE ได้เลยครับ");
    });
  }

  function downloadBillCalendarIcs() {
    const d = state.billDay;
    const now = new Date();
    let y = now.getFullYear();
    let m = now.getMonth() + 1;
    if (now.getDate() >= d) {
      m += 1;
      if (m > 12) { m = 1; y += 1; }
    }
    const mm = String(m).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      `DTSTART:${y}${mm}${dd}T090000`,
      `DTEND:${y}${mm}${dd}T093000`,
      "RRULE:FREQ=MONTHLY",
      "SUMMARY:จดบิลค่าไฟ & เลขไมล์ My Q05",
      "DESCRIPTION:เปิดแอป My Q05 Companion เพื่อกรอกยอดบิลการไฟฟ้าและเลขไมล์รถ",
      "END:VEVENT",
      "END:VCALENDAR"
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "my-q05-bill-reminder.ics";
    a.click();
  }

  function checkReminder() {
    const now = new Date();
    const curMonth = now.toISOString().slice(0, 7);
    const hasThisMonth = state.bills.some((b) => b.month === curMonth);
    const banner = $("billReminder");
    if (!hasThisMonth && now.getDate() >= state.billDay) {
      banner.classList.remove("hidden");
      $("reminderText").textContent = `เลยวันที่ ${state.billDay} แล้ว อย่าลืมกรอกบิลและเลขไมล์เดือน ${curMonth}`;
    } else {
      banner.classList.add("hidden");
    }
  }

  function renderSavingsTrend() {
    const chartEl = $("savingsTrendChart");
    const listEl = $("billHistoryList");

    if (!state.bills.length) {
      chartEl.innerHTML = `<div class="empty" style="width:100%;">บันทึกบิลเดือนแรกเพื่อดูกราฟแนวโน้มความประหยัด</div>`;
      listEl.innerHTML = "";
      return;
    }

    const maxSaved = Math.max(...state.bills.map((b) => b.savedBaht || 0), 100);
    chartEl.innerHTML = state.bills.slice(-6).map((b) => {
      const hPct = Math.max(8, Math.round(((b.savedBaht || 0) / maxSaved) * 100));
      const shortM = b.month.slice(5) + "/" + b.month.slice(2, 4);
      return `
        <div class="trend-col">
          <div class="trend-val num">${b.savedBaht.toLocaleString()}</div>
          <div class="trend-bar" style="height:${hPct}%"></div>
          <div class="trend-lbl num">${shortM}</div>
        </div>
      `;
    }).join("");

    listEl.innerHTML = state.bills.slice().reverse().map((b) => `
      <div class="list-item">
        <div>
          <strong>รอบบิล ${b.month}</strong>
          <div class="list-sub num">ออก ${b.billDate} • วิ่ง ${b.cycleDist || 0} กม. • ค่ารถ ${b.carAcCost} ฿</div>
        </div>
        <strong class="num accent">+${b.savedBaht.toLocaleString()} ฿</strong>
      </div>
    `).join("");
  }

  function calcTrip() {
    const dist = Number($("tripDist").value) || 0;
    const soc = Number($("tripSoc").value) || 80;
    const speed = Number($("tripSpeed").value) || 100;
    $("tripSpeedLbl").textContent = speed;

    const round = dist * 2;
    const kmPerKwh = speed <= 90 ? 7.2 : speed <= 100 ? 6.5 : speed <= 110 ? 5.8 : speed <= 120 ? 5.2 : 4.7;
    const needKwh = round / kmPerKwh;
    const needPct = Math.round((needKwh / CFG.CAR.batteryKwh) * 100);
    const leftPct = soc - needPct;

    $("tripRound").textContent = `${round} กม.`;
    $("tripNeed").textContent = `${needPct}%`;
    $("tripLeft").textContent = `${leftPct}%`;

    const badge = $("tripStatus");
    if (leftPct >= 20) {
      badge.className = "trip-badge trip-green";
      badge.textContent = "🟢 ไป-กลับสบาย";
    } else if (leftPct >= 0) {
      badge.className = "trip-badge trip-yellow";
      badge.textContent = "🟡 ควรแวะชาร์จขากลับ";
    } else {
      badge.className = "trip-badge trip-red";
      badge.textContent = "🔴 ต้องชาร์จก่อนถึง";
    }
  }

  async function saveMaintenance() {
    const catId = $("maintCategory").value;
    const cost = Number($("maintCost").value) || 0;
    const odo = Number($("maintOdo").value) || 0;
    const note = $("maintNote").value.trim();
    const fileInput = $("maintFile");
    let fileUrl = "";

    if (fileInput.files.length > 0 && !state.isDemo && CFG.GAS_URL) {
      const file = fileInput.files[0];
      const base64 = await toBase64(file);
      try {
        const res = await fetch(CFG.GAS_URL, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({
            action: "upload",
            secret: CFG.GAS_SECRET,
            userId: state.user.uid,
            category: catId,
            fileName: `${Date.now()}_${file.name}`,
            mimeType: file.type,
            base64: base64.split(",")[1]
          })
        });
        const json = await res.json();
        if (json.status === "success") fileUrl = json.viewUrl;
      } catch (e) {
        alert(`อัปโหลดไม่สำเร็จ: ${e.message}`);
      }
    }

    const cat = CFG.MAINT_CATEGORIES.find((c) => c.id === catId);
    const item = {
      id: "mnt_" + Date.now(),
      date: new Date().toISOString(),
      category: cat ? cat.label : catId,
      cost,
      odo,
      note,
      fileUrl
    };
    state.maints.unshift(item);
    persistList("maintenance", state.maints, item);
    $("maintCost").value = "";
    $("maintOdo").value = "";
    $("maintNote").value = "";
    fileInput.value = "";
    renderAll();
  }

  function save12v() {
    const v = Number($("batt12vInput").value);
    if (!v) return;
    localStorage.setItem("q05_12v", String(v));
    $("batt12vStatus").textContent = v < 12.2
      ? `⚠️ แรงดัน ${v}V ต่ำกว่าเกณฑ์ ควรตรวจเช็กแบต 12V`
      : `✅ แรงดัน ${v}V ปกติ`;
  }

  function backupJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      theme: state.theme,
      billDay: state.billDay,
      charges: state.charges,
      bills: state.bills,
      maintenance: state.maints
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `my-q05-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  }

  function restoreJson(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (data.theme) applyTheme(data.theme);
        if (data.billDay) {
          state.billDay = Number(data.billDay);
          $("billDaySetting").value = state.billDay;
          localStorage.setItem("q05_bill_day", String(state.billDay));
        }
        if (Array.isArray(data.charges)) state.charges = data.charges;
        if (Array.isArray(data.bills)) state.bills = data.bills;
        if (Array.isArray(data.maintenance)) state.maints = data.maintenance;

        syncCollection("charges", state.charges);
        syncCollection("maintenance", state.maints);
        if (state.isDemo || !state.db) localStorage.setItem("q05_bills", JSON.stringify(state.bills));
        else {
          const obj = {};
          state.bills.forEach((b) => { if (b.month) obj[b.month] = b; });
          state.db.ref(`users/${state.user.uid}/bills`).set(obj);
        }
        renderAll();
        alert("กู้คืนข้อมูลเรียบร้อยแล้ว!");
      } catch (err) {
        alert("ไฟล์ไม่ถูกต้อง: " + err.message);
      }
    };
    reader.readAsText(file);
  }

  function loadFuelPrice() {
    if (!state.db) return;
    state.db.ref("global/fuel_price").on("value", (snap) => {
      const val = snap.val();
      if (val && val.gasohol95) {
        state.fuelPrice = Number(val.gasohol95);
        $("homeFuelPrice").textContent = `${state.fuelPrice.toFixed(2)} ฿`;
        calcReverseBill();
      }
    });
  }

  function persistList(node, list, item) {
    if (state.isDemo || !state.db) {
      localStorage.setItem(`q05_${node}`, JSON.stringify(list));
      return;
    }
    state.db.ref(`users/${state.user.uid}/${node}`).push(item);
  }

  function syncCollection(node, list) {
    if (state.isDemo || !state.db) {
      localStorage.setItem(`q05_${node}`, JSON.stringify(list));
      return;
    }
    state.db.ref(`users/${state.user.uid}/${node}`).set(list);
  }

  function loadData() {
    const v12 = localStorage.getItem("q05_12v");
    if (v12) {
      const v = Number(v12);
      $("batt12vStatus").textContent = v < 12.2 ? `⚠️ ${v}V ควรตรวจเช็ก` : `✅ ${v}V ปกติ`;
    }

    if (state.isDemo || !state.db) {
      state.charges = JSON.parse(localStorage.getItem("q05_charges") || "[]");
      state.maints = JSON.parse(localStorage.getItem("q05_maintenance") || "[]");
      state.bills = JSON.parse(localStorage.getItem("q05_bills") || "[]");
      renderAll();
      checkReminder();
      return;
    }

    state.db.ref(`users/${state.user.uid}/settings/theme`).once("value", (snap) => {
      if (snap.val()) applyTheme(snap.val());
    });
    state.db.ref(`users/${state.user.uid}/charges`).on("value", (snap) => {
      state.charges = snap.val() ? Object.values(snap.val()).filter(Boolean).reverse() : [];
      renderAll();
    });
    state.db.ref(`users/${state.user.uid}/bills`).on("value", (snap) => {
      state.bills = snap.val() ? Object.values(snap.val()).filter(Boolean).sort((a, b) => a.month.localeCompare(b.month)) : [];
      renderAll();
      checkReminder();
    });
    state.db.ref(`users/${state.user.uid}/maintenance`).on("value", (snap) => {
      state.maints = snap.val() ? Object.values(snap.val()).filter(Boolean).reverse() : [];
      renderAll();
    });
  }

  function renderAll() {
    calcReverseBill();
    renderSavingsTrend();

    $("chargeHistoryList").innerHTML = state.charges.length
      ? state.charges.slice(0, 15).map((c, idx) => `
          <div class="list-item">
            <div style="flex:1;">
              <strong>${c.provider}</strong>
              <div class="list-sub num">${c.socStart}% → ${c.socEnd}% • ${c.meterKwh} kWh</div>
            </div>
            <strong class="num privacy">${c.isHome ? "บิลบ้าน" : `${c.cost} ฿`}</strong>
            <button type="button" class="del-btn" data-del-charge="${idx}" title="ลบรายการ">🗑️</button>
          </div>
        `).join("")
      : `<div class="empty">ยังไม่มีประวัติการชาร์จ</div>`;

    $("maintHistoryList").innerHTML = state.maints.length
      ? state.maints.slice(0, 15).map((m, idx) => `
          <div class="list-item">
            <div style="flex:1;">
              <strong>${m.category}</strong>
              <div class="list-sub">${m.odo.toLocaleString()} กม.${m.note ? ` • ${m.note}` : ""}</div>
            </div>
            <div style="text-align:right;">
              <strong class="num privacy">${m.cost.toLocaleString()} ฿</strong>
              ${m.fileUrl ? `<div><a class="list-link" href="${m.fileUrl}" target="_blank" rel="noopener">เปิดไฟล์</a></div>` : ""}
            </div>
            <button type="button" class="del-btn" data-del-maint="${idx}" title="ลบรายการ">🗑️</button>
          </div>
        `).join("")
      : `<div class="empty">ยังไม่มีรายการบำรุงรักษา</div>`;

    document.querySelectorAll("[data-del-charge]").forEach((btn) => {
      btn.addEventListener("click", () => deleteCharge(Number(btn.dataset.delCharge)));
    });
    document.querySelectorAll("[data-del-maint]").forEach((btn) => {
      btn.addEventListener("click", () => deleteMaint(Number(btn.dataset.delMaint)));
    });
  }

  function exportCSV() {
    const header = ["Date", "Provider", "IsHome", "Start%", "End%", "MeterKwh", "CostBaht"];
    const rows = state.charges.map((c) => [c.date, c.provider, c.isHome, c.socStart, c.socEnd, c.meterKwh, c.cost]);
    const csv = [header, ...rows].map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "q05_charges.csv";
    a.click();
  }

  function toBase64(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
