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
    currentTab: "home",
    chargeMode: "home",
    fuelPrice: CFG.DEFAULT_FUEL_G95,
    charges: [],
    bills: [],
    loans: [],
    maints: [],
    editingLoanIdx: -1,
    editingMaintIdx: -1,
    lastPrimaryValue: 0,
    dash: {
      odo: Number(localStorage.getItem("q05_dash_odo")) || 0,
      kwh100: Number(localStorage.getItem("q05_ev_100")) || CFG.EV_KWH_PER_100KM,
      updatedAt: localStorage.getItem("q05_dash_at") || ""
    },
    settings: {
      theme: localStorage.getItem("q05_theme") || "nevo-dark",
      iceKmPerL: Number(localStorage.getItem("q05_ice_kml")) || CFG.ICE_KM_PER_LITER,
      homeBaseBill: Number(localStorage.getItem("q05_base_bill")) || CFG.HOME_BASE_BILL,
      billDay: Number(localStorage.getItem("q05_bill_day")) || CFG.DEFAULT_BILL_DAY,
      nextServiceKm: Number(localStorage.getItem("q05_next_svc")) || CFG.DEFAULT_NEXT_SERVICE_KM,
      taxExpire: localStorage.getItem("q05_tax_expire") || "",
      loan: JSON.parse(localStorage.getItem("q05_loan_cfg") || "null") || { ...CFG.DEFAULT_LOAN }
    }
  };

  function init() {
    applyTheme(state.settings.theme);
    populateStatic();
    bindEvents();
    initFirebase();
    calcCharge();
    renderAll();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  function applyTheme(themeId) {
    state.settings.theme = themeId;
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

    const now = new Date();
    $("billMonth").value = now.toISOString().slice(0, 7);
    $("billDate").value = now.toISOString().slice(0, 10);
    $("loanPayDate").value = now.toISOString().slice(0, 10);

    syncDashInputs();
    syncSettingsInputs();

    const img = $("carImg");
    img.onerror = () => { img.src = FALLBACK_CAR_SVG; };

    const dcProviders = CFG.PROVIDERS.filter((p) => !p.isHome);
    $("providerSelect").innerHTML = dcProviders.map((p) => `<option value="${p.id}">${p.name}</option>`).join("");
    if (dcProviders.length) applyDcProvider(dcProviders[0]);

    $("maintCategory").innerHTML = CFG.MAINT_CATEGORIES.map((m) => `<option value="${m.id}">${m.label}</option>`).join("");

    $("themeGrid").innerHTML = CFG.THEMES.map((t) => `
      <button type="button" class="theme-chip ${t.id === state.settings.theme ? "active" : ""}" data-theme-id="${t.id}">
        <span class="theme-dot" style="background:${t.swatch}"></span>
        <span>${t.name.split(" ")[0]}</span>
      </button>
    `).join("");
  }

  function syncDashInputs() {
    if (state.dash.odo > 0) $("dashOdo").value = state.dash.odo;
    $("dashKwh100").value = state.dash.kwh100 || CFG.EV_KWH_PER_100KM;
    $("dashUpdatedBadge").textContent = state.dash.updatedAt ? state.dash.updatedAt.slice(0, 10) : "ยังไม่อัปเดต";
  }

  function syncSettingsInputs() {
    $("setIceKmPerL").value = state.settings.iceKmPerL;
    $("setHomeBaseBill").value = state.settings.homeBaseBill;
    $("setBillDay").value = state.settings.billDay;
    $("setNextServiceKm").value = state.settings.nextServiceKm;
    $("setTaxExpire").value = state.settings.taxExpire;

    $("setLoanBank").value = state.settings.loan.bank || "";
    $("setLoanContract").value = state.settings.loan.contractNo || "";
    $("setLoanMonthly").value = state.settings.loan.monthlyBaht || 8950;
    $("setLoanTotalMonths").value = state.settings.loan.totalMonths || 84;
    $("setLoanDueDay").value = state.settings.loan.dueDay || 5;

    if (!$("loanAmount").value) $("loanAmount").value = state.settings.loan.monthlyBaht || 8950;
    if (!$("loanNo").value) $("loanNo").value = state.loans.length + 1;
  }

  function bindEvents() {
    $("loginTabGoogle").addEventListener("click", () => switchLoginTab("google"));
    $("loginTabEmail").addEventListener("click", () => switchLoginTab("email"));
    $("btnGoogleLogin").addEventListener("click", loginGoogle);
    $("btnEmailSignIn").addEventListener("click", loginEmail);
    $("btnEmailSignUp").addEventListener("click", signUpEmail);
    $("btnDemoLogin").addEventListener("click", enterDemoMode);
    $("btnLogout").addEventListener("click", logout);

    $("btnOpenSettings").addEventListener("click", () => switchTab("settings"));
    $("btnPrivacy").addEventListener("click", () => {
      document.querySelectorAll(".privacy").forEach((el) => el.classList.toggle("blur"));
    });

    $("btnSaveDashStats").addEventListener("click", saveDashStats);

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
      saveSettingsToCloud();
    });

    $("btnSaveGeneralSettings").addEventListener("click", () => {
      state.settings.iceKmPerL = Number($("setIceKmPerL").value) || 12;
      state.settings.homeBaseBill = Number($("setHomeBaseBill").value) || 900;
      state.settings.billDay = Math.min(28, Math.max(1, Number($("setBillDay").value) || 18));
      state.settings.nextServiceKm = Number($("setNextServiceKm").value) || 10000;
      state.settings.taxExpire = $("setTaxExpire").value || "";
      localStorage.setItem("q05_ice_kml", String(state.settings.iceKmPerL));
      localStorage.setItem("q05_base_bill", String(state.settings.homeBaseBill));
      localStorage.setItem("q05_bill_day", String(state.settings.billDay));
      localStorage.setItem("q05_next_svc", String(state.settings.nextServiceKm));
      localStorage.setItem("q05_tax_expire", state.settings.taxExpire);
      saveSettingsToCloud();
      renderAll();
      alert("บันทึกการตั้งค่าบิล & แจ้งเตือนแล้วครับ");
    });

    $("btnSaveLoanSettings").addEventListener("click", () => {
      state.settings.loan = {
        bank: $("setLoanBank").value.trim(),
        contractNo: $("setLoanContract").value.trim(),
        monthlyBaht: Number($("setLoanMonthly").value) || 8950,
        totalMonths: Number($("setLoanTotalMonths").value) || 84,
        dueDay: Math.min(28, Math.max(1, Number($("setLoanDueDay").value) || 5))
      };
      localStorage.setItem("q05_loan_cfg", JSON.stringify(state.settings.loan));
      $("loanAmount").value = state.settings.loan.monthlyBaht;
      saveSettingsToCloud();
      renderAll();
      alert("บันทึกสัญญาไฟแนนซ์เรียบร้อยแล้วครับ");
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

    $("btnCopyBudget").addEventListener("click", () => navigator.clipboard.writeText(String(state.lastPrimaryValue)));
    $("btnSaveCharge").addEventListener("click", saveCharge);

    ["billMonth", "billDate", "billBaht", "billUnits"].forEach((id) => {
      $(id)?.addEventListener("input", calcReverseBill);
    });

    $("btnSaveBill").addEventListener("click", saveBill);
    $("btnShareSummary").addEventListener("click", shareBillSummary);
    $("btnAddCalendar").addEventListener("click", downloadBillCalendarIcs);
    $("btnExportCsv").addEventListener("click", exportCSV);

    $("btnSaveLoan").addEventListener("click", saveLoanPayment);
    $("btnCancelLoanEdit").addEventListener("click", resetLoanForm);

    $("btnSaveMaint").addEventListener("click", saveMaintenance);
    $("btnCancelMaintEdit").addEventListener("click", resetMaintForm);
    $("btnPrintPdf").addEventListener("click", () => window.print());

    $("btnCopyVin").addEventListener("click", () => navigator.clipboard.writeText(CFG.CAR.vin));
    $("btnSave12v").addEventListener("click", save12v);
    $("btnBackupJson").addEventListener("click", backupJson);
    $("restoreJsonInput").addEventListener("change", restoreJson);
  }

  function saveDashStats() {
    const odo = Number($("dashOdo").value) || 0;
    const kwh100 = Number($("dashKwh100").value) || CFG.EV_KWH_PER_100KM;
    state.dash = {
      odo,
      kwh100,
      updatedAt: new Date().toISOString()
    };
    localStorage.setItem("q05_dash_odo", String(odo));
    localStorage.setItem("q05_ev_100", String(kwh100));
    localStorage.setItem("q05_dash_at", state.dash.updatedAt);
    if (!state.isDemo && state.db && state.user) {
      state.db.ref(`users/${state.user.uid}/dash`).set(state.dash);
    }
    syncDashInputs();
    renderAll();
    alert("อัปเดตข้อมูลหน้าปัดรถเรียบร้อยแล้วครับ");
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
    renderAll();
  }

  function logout() {
    if (!state.isDemo && window.firebase && firebase.apps.length) firebase.auth().signOut();
    location.reload();
  }

  function switchTab(id) {
    state.currentTab = id;
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === id));
    $("btnOpenSettings").classList.toggle("active", id === "settings");
    const el = $(`tab-${id}`);
    if (el) el.classList.add("active");
    renderReminders();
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
    syncCollection("charges", state.charges);
    renderAll();
    switchTab("bill");
  }

  function deleteCharge(idx) {
    const t = state.charges[idx];
    if (!t || !confirm(`ลบรายการ "${t.provider}" (${t.meterKwh} kWh)?`)) return;
    state.charges.splice(idx, 1);
    syncCollection("charges", state.charges);
    renderAll();
  }

  function getLatestOdo() {
    const billOdos = state.bills.map((b) => Number(b.odo) || 0);
    const mntOdos = state.maints.map((m) => Number(m.odo) || 0);
    return Math.max(0, Number(state.dash.odo) || 0, ...billOdos, ...mntOdos);
  }

  function getChargesForSelectedBillCycle() {
    const billDateStr = $("billDate").value;
    if (!billDateStr) return state.charges;
    const cutoff = new Date(billDateStr + "T23:59:59");
    const prevBillDates = state.bills.map((b) => b.billDate).filter((d) => d && d < billDateStr).sort().reverse();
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

    const iceKmPerL = state.settings.iceKmPerL || 12;
    const baseBill = state.settings.homeBaseBill || 900;
    const evKwh100 = Number(state.dash.kwh100) || CFG.EV_KWH_PER_100KM;
    const evKmPerKwh = 100 / evKwh100;

    $("baseBillLabel").textContent = `เทียบฐานบิลเดิม (${baseBill.toLocaleString()} ฿)`;

    const icePerKm = state.fuelPrice / iceKmPerL;
    $("iceCostPerKm").textContent = `${icePerKm.toFixed(2)} ฿`;
    $("iceCompareLabel").textContent = `รถน้ำมัน (${iceKmPerL} กม./L)`;
    $("iceKmPerBaht").textContent = `≈ ${(1 / icePerKm).toFixed(2)} กม. ต่อ 1 บาท`;

    const estKmAll = (totalAcAll + totalDcAll) * evKmPerKwh;
    const iceCostAll = estKmAll * icePerKm;
    const evCostAll = (totalAcAll * CFG.CAR.homeDefaultRate) + totalDcCost;
    $("homeSaved").textContent = `${Math.max(0, Math.round(iceCostAll - evCostAll)).toLocaleString()} ฿`;

    const latestOdo = getLatestOdo();
    $("homeLatestOdo").textContent = latestOdo > 0 ? `${latestOdo.toLocaleString()} กม.` : "- กม.";
    $("billDashRef").textContent = `${latestOdo > 0 ? latestOdo.toLocaleString() : "-"} กม. • ${evKwh100} kWh/100km`;

    const billDateStr = $("billDate").value;
    const prevBills = state.bills.filter((b) => b.billDate && b.billDate < billDateStr && b.odo > 0).sort((a, b) => b.billDate.localeCompare(a.billDate));
    const lastOdo = prevBills.length ? Number(prevBills[0].odo) : 0;
    const currentOdo = Number(state.dash.odo) || latestOdo;
    const cycleDist = currentOdo > lastOdo ? currentOdo - lastOdo : Math.round((acUnits + dcUnits) * evKmPerKwh);

    $("cycleDistKm").textContent = `${cycleDist.toLocaleString()} กม.`;

    const billBaht = Number($("billBaht").value) || 0;
    const billUnits = Number($("billUnits").value) || 0;

    if (billBaht > 0 && billUnits > 0) {
      const avg = billBaht / billUnits;
      const carCost = acUnits * avg;
      const homeCost = Math.max(0, billBaht - carCost);
      const diff = billBaht - baseBill;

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

      const paidKwh = acUnits + dcUnits;
      if (paidKwh > 0 && cycleDist > 0) {
        const netUsed = (cycleDist / 100) * evKwh100;
        $("realEffPct").textContent = `${Math.min(100, Math.round((netUsed / paidKwh) * 100))}%`;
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
    const odo = getLatestOdo();
    const evKwh100 = Number(state.dash.kwh100) || CFG.EV_KWH_PER_100KM;
    const iceKmPerL = state.settings.iceKmPerL || 12;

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

    const idx = state.bills.findIndex((b) => b.month === month);
    if (idx >= 0) state.bills[idx] = record;
    else state.bills.push(record);
    state.bills.sort((a, b) => a.month.localeCompare(b.month));

    if (state.isDemo || !state.db) localStorage.setItem("q05_bills", JSON.stringify(state.bills));
    else state.db.ref(`users/${state.user.uid}/bills/${month}`).set(record);

    renderAll();
    alert(`บันทึกบิลเดือน ${month} เรียบร้อยแล้ว`);
  }

  function shareBillSummary() {
    const month = $("billMonth").value || "-";
    const dist = $("cycleDistKm").textContent;
    const carCost = $("revCarCost").textContent;
    const homeCost = $("revHomeCost").textContent;
    const perKm = $("evCostPerKm").textContent;
    const text = `สรุปบิล My Q05 รอบ ${month}\n• ระยะทาง: ${dist}\n• ค่ารถ AC: ${carCost}\n• ค่าไฟบ้านสุทธิ: ${homeCost}\n• ต้นทุนเฉลี่ย: ${perKm}/กม.`;
    navigator.clipboard.writeText(text).then(() => alert("คัดลอกสรุปแล้ว! นำไปวางส่งใน LINE ได้เลยครับ"));
  }

  function downloadBillCalendarIcs() {
    const d = state.settings.billDay;
    const now = new Date();
    let y = now.getFullYear(), m = now.getMonth() + 1;
    if (now.getDate() >= d) { m += 1; if (m > 12) { m = 1; y += 1; } }
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT",
      `DTSTART:${y}${String(m).padStart(2, "0")}${String(d).padStart(2, "0")}T090000`,
      `DTEND:${y}${String(m).padStart(2, "0")}${String(d).padStart(2, "0")}T093000`,
      "RRULE:FREQ=MONTHLY",
      "SUMMARY:จดบิลค่าไฟ & เลขไมล์ My Q05",
      "DESCRIPTION:เปิดแอป My Q05 Companion เพื่อกรอกยอดบิลการไฟฟ้าและอัปเดตหน้าปัดรถ",
      "END:VEVENT", "END:VCALENDAR"
    ].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    a.download = "my-q05-bill-reminder.ics";
    a.click();
  }

  // --- LOAN / INSTALLMENTS ---
  async function saveLoanPayment() {
    const no = Number($("loanNo").value) || (state.loans.length + 1);
    const payDate = $("loanPayDate").value || new Date().toISOString().slice(0, 10);
    const amount = Number($("loanAmount").value) || state.settings.loan.monthlyBaht;
    const note = $("loanNote").value.trim();
    const fileInput = $("loanSlipFile");
    let slipUrl = state.editingLoanIdx >= 0 ? (state.loans[state.editingLoanIdx].slipUrl || "") : "";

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
            category: "Installments",
            fileName: `installment_${String(no).padStart(2, "0")}_${Date.now()}_${file.name}`,
            mimeType: file.type,
            base64: base64.split(",")[1]
          })
        });
        const json = await res.json();
        if (json.status === "success") slipUrl = json.viewUrl;
      } catch (e) {
        alert(`อัปโหลดสลิปไม่สำเร็จ: ${e.message}`);
      }
    }

    const item = {
      id: state.editingLoanIdx >= 0 ? state.loans[state.editingLoanIdx].id : ("loan_" + Date.now()),
      no,
      payDate,
      amount,
      note,
      slipUrl
    };

    if (state.editingLoanIdx >= 0) state.loans[state.editingLoanIdx] = item;
    else state.loans.push(item);

    state.loans.sort((a, b) => a.no - b.no);
    syncCollection("loans", state.loans);
    resetLoanForm();
    renderAll();
    alert(`บันทึกค่างวดที่ ${no} เรียบร้อยแล้ว`);
  }

  function editLoan(idx) {
    const l = state.loans[idx];
    if (!l) return;
    state.editingLoanIdx = idx;
    $("loanFormTitle").textContent = `แก้ไขงวดที่ ${l.no}`;
    $("btnCancelLoanEdit").classList.remove("hidden");
    $("loanNo").value = l.no;
    $("loanPayDate").value = l.payDate;
    $("loanAmount").value = l.amount;
    $("loanNote").value = l.note || "";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetLoanForm() {
    state.editingLoanIdx = -1;
    $("loanFormTitle").textContent = "บันทึกการชำระค่างวด & สลิป";
    $("btnCancelLoanEdit").classList.add("hidden");
    $("loanNo").value = state.loans.length + 1;
    $("loanAmount").value = state.settings.loan.monthlyBaht;
    $("loanNote").value = "";
    $("loanSlipFile").value = "";
  }

  function deleteLoan(idx) {
    const l = state.loans[idx];
    if (!l || !confirm(`ลบประวัติงวดที่ ${l.no}?`)) return;
    state.loans.splice(idx, 1);
    syncCollection("loans", state.loans);
    renderAll();
  }

  function renderLoans() {
    const cfg = state.settings.loan;
    const totalM = cfg.totalMonths || 84;
    const paidCount = state.loans.length;
    const paidSum = state.loans.reduce((s, l) => s + (Number(l.amount) || 0), 0);
    const totalContract = totalM * (cfg.monthlyBaht || 0);
    const remainSum = Math.max(0, totalContract - paidSum);
    const pct = Math.min(100, Math.round((paidCount / totalM) * 100));

    $("homeLoanProgress").textContent = `${paidCount} / ${totalM}`;
    $("loanPctBadge").textContent = `${pct}%`;
    $("loanProgressBar").style.width = `${pct}%`;
    $("loanPaidLabel").textContent = `จ่ายแล้ว: ${paidCount} งวด`;
    $("loanRemainLabel").textContent = `เหลือ: ${Math.max(0, totalM - paidCount)} งวด`;
    $("loanTotalPaid").textContent = `${paidSum.toLocaleString()} ฿`;
    $("loanTotalRemain").textContent = `${remainSum.toLocaleString()} ฿`;
    $("loanBankInfo").textContent = [cfg.bank, cfg.contractNo].filter(Boolean).join(" • ") || "ตั้งค่าได้ที่ ⚙️";

    $("loanHistoryList").innerHTML = state.loans.length
      ? state.loans.slice().reverse().map((l, revIdx) => {
          const origIdx = state.loans.length - 1 - revIdx;
          return `
            <div class="list-item">
              <div style="flex:1;">
                <strong>งวดที่ ${l.no} / ${totalM}</strong>
                <div class="list-sub num">${l.payDate}${l.note ? ` • ${l.note}` : ""}</div>
              </div>
              <div style="text-align:right;">
                <strong class="num privacy">${Number(l.amount).toLocaleString()} ฿</strong>
                ${l.slipUrl ? `<div><a class="list-link" href="${l.slipUrl}" target="_blank" rel="noopener">ดูสลิป</a></div>` : ""}
              </div>
              <div class="item-actions">
                <button type="button" class="act-btn" data-edit-loan="${origIdx}" title="แก้ไข">✏️</button>
                <button type="button" class="act-btn del" data-del-loan="${origIdx}" title="ลบ">🗑️</button>
              </div>
            </div>
          `;
        }).join("")
      : `<div class="empty">ยังไม่มีประวัติการส่งงวด</div>`;

    document.querySelectorAll("[data-edit-loan]").forEach((b) => b.addEventListener("click", () => editLoan(Number(b.dataset.editLoan))));
    document.querySelectorAll("[data-del-loan]").forEach((b) => b.addEventListener("click", () => deleteLoan(Number(b.dataset.delLoan))));
  }

  // --- MAINTENANCE ---
  async function saveMaintenance() {
    const catId = $("maintCategory").value;
    const cost = Number($("maintCost").value) || 0;
    const odo = Number($("maintOdo").value) || 0;
    const note = $("maintNote").value.trim();
    const fileInput = $("maintFile");
    let fileUrl = state.editingMaintIdx >= 0 ? (state.maints[state.editingMaintIdx].fileUrl || "") : "";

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
      id: state.editingMaintIdx >= 0 ? state.maints[state.editingMaintIdx].id : ("mnt_" + Date.now()),
      date: state.editingMaintIdx >= 0 ? state.maints[state.editingMaintIdx].date : new Date().toISOString(),
      categoryId: catId,
      category: cat ? cat.label : catId,
      cost,
      odo,
      note,
      fileUrl
    };

    if (state.editingMaintIdx >= 0) state.maints[state.editingMaintIdx] = item;
    else state.maints.unshift(item);

    syncCollection("maintenance", state.maints);
    resetMaintForm();
    renderAll();
  }

  function editMaint(idx) {
    const m = state.maints[idx];
    if (!m) return;
    state.editingMaintIdx = idx;
    $("maintFormTitle").textContent = "แก้ไขรายการดูแลรถ";
    $("btnCancelMaintEdit").classList.remove("hidden");
    if (m.categoryId) $("maintCategory").value = m.categoryId;
    $("maintCost").value = m.cost;
    $("maintOdo").value = m.odo;
    $("maintNote").value = m.note || "";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetMaintForm() {
    state.editingMaintIdx = -1;
    $("maintFormTitle").textContent = "บันทึกดูแลรถ & เอกสาร";
    $("btnCancelMaintEdit").classList.add("hidden");
    $("maintCost").value = "";
    $("maintOdo").value = "";
    $("maintNote").value = "";
    $("maintFile").value = "";
  }

  function deleteMaint(idx) {
    const m = state.maints[idx];
    if (!m || !confirm(`ลบรายการ "${m.category}" (${m.cost} ฿)?`)) return;
    state.maints.splice(idx, 1);
    syncCollection("maintenance", state.maints);
    renderAll();
  }

  // --- SMART REMINDERS (ONLY ON HOME TAB) ---
  function renderReminders() {
    const box = $("homeReminders");
    if (state.currentTab !== "home") {
      box.innerHTML = "";
      return;
    }
    const alerts = [];
    const now = new Date();
    const curMonth = now.toISOString().slice(0, 7);

    if (!state.bills.some((b) => b.month === curMonth) && now.getDate() >= state.settings.billDay) {
      alerts.push({
        title: "ถึงรอบบิลค่าไฟแล้ว!",
        msg: `เลยวันที่ ${state.settings.billDay} แล้ว อย่าลืมกรอกบิลเดือน ${curMonth}`,
        btn: "กรอกเลย",
        tab: "bill"
      });
    }

    const hasLoanThisMonth = state.loans.some((l) => (l.payDate || "").slice(0, 7) === curMonth);
    if (!hasLoanThisMonth && now.getDate() >= (state.settings.loan.dueDay - 3)) {
      alerts.push({
        title: "ใกล้ครบกำหนดชำระค่างวด",
        msg: `ครบกำหนดวันที่ ${state.settings.loan.dueDay} (${Number(state.settings.loan.monthlyBaht).toLocaleString()} ฿)`,
        btn: "อัปสลิป",
        tab: "loan"
      });
    }

    const latestOdo = getLatestOdo();
    if (latestOdo > 0 && state.settings.nextServiceKm > 0 && (state.settings.nextServiceKm - latestOdo) <= 1000) {
      alerts.push({
        title: "ใกล้ถึงรอบเช็กระยะ",
        msg: `เลขไมล์ ${latestOdo.toLocaleString()} / เป้าหมาย ${state.settings.nextServiceKm.toLocaleString()} กม.`,
        btn: "ดูดูแลรถ",
        tab: "maint"
      });
    }

    if (state.settings.taxExpire) {
      const daysLeft = Math.ceil((new Date(state.settings.taxExpire) - now) / 86400000);
      if (daysLeft <= 30) {
        alerts.push({
          title: "ภาษี / ประกันใกล้หมดอายุ",
          msg: `เหลือเวลาอีก ${daysLeft} วัน (${state.settings.taxExpire})`,
          btn: "ตั้งค่า",
          tab: "settings"
        });
      }
    }

    box.innerHTML = alerts.map((a) => `
      <div class="reminder-banner">
        <div><strong>${a.title}</strong><span>${a.msg}</span></div>
        <button class="btn btn-primary btn-sm" data-rem-goto="${a.tab}">${a.btn}</button>
      </div>
    `).join("");

    box.querySelectorAll("[data-rem-goto]").forEach((b) => {
      b.addEventListener("click", () => switchTab(b.dataset.remGoto));
    });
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

  function save12v() {
    const v = Number($("batt12vInput").value);
    if (!v) return;
    localStorage.setItem("q05_12v", String(v));
    $("batt12vStatus").textContent = v < 12.2 ? `⚠️ แรงดัน ${v}V ต่ำกว่าเกณฑ์ ควรตรวจเช็กแบต 12V` : `✅ แรงดัน ${v}V ปกติ`;
  }

  function backupJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      dash: state.dash,
      settings: state.settings,
      charges: state.charges,
      bills: state.bills,
      loans: state.loans,
      maintenance: state.maints
    };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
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
        if (data.dash) {
          state.dash = { ...state.dash, ...data.dash };
          syncDashInputs();
        }
        if (data.settings) {
          state.settings = { ...state.settings, ...data.settings };
          applyTheme(state.settings.theme);
          syncSettingsInputs();
          saveSettingsToCloud();
        }
        if (Array.isArray(data.charges)) state.charges = data.charges;
        if (Array.isArray(data.bills)) state.bills = data.bills;
        if (Array.isArray(data.loans)) state.loans = data.loans;
        if (Array.isArray(data.maintenance)) state.maints = data.maintenance;

        syncCollection("charges", state.charges);
        syncCollection("loans", state.loans);
        syncCollection("maintenance", state.maints);
        if (state.isDemo || !state.db) localStorage.setItem("q05_bills", JSON.stringify(state.bills));
        else {
          const obj = {};
          state.bills.forEach((b) => { if (b.month) obj[b.month] = b; });
          state.db.ref(`users/${state.user.uid}/bills`).set(obj);
        }
        renderAll();
        alert("กู้คืนข้อมูลทั้งหมดเรียบร้อยแล้ว!");
      } catch (err) {
        alert("ไฟล์ไม่ถูกต้อง: " + err.message);
      }
    };
    reader.readAsText(file);
  }

  function saveSettingsToCloud() {
    if (state.isDemo || !state.db || !state.user) return;
    state.db.ref(`users/${state.user.uid}/settings`).set(state.settings);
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

  function syncCollection(node, list) {
    if (state.isDemo || !state.db) {
      localStorage.setItem(`q05_${node}`, JSON.stringify(list));
      return;
    }
    state.db.ref(`users/${state.user.uid}/${node}`).set(list);
  }

  function loadData() {
    const v12 = localStorage.getItem("q05_12v");
    if (v12) $("batt12vStatus").textContent = Number(v12) < 12.2 ? `⚠️ ${v12}V ควรตรวจเช็ก` : `✅ ${v12}V ปกติ`;

    if (state.isDemo || !state.db) {
      state.charges = JSON.parse(localStorage.getItem("q05_charges") || "[]");
      state.maints = JSON.parse(localStorage.getItem("q05_maintenance") || "[]");
      state.bills = JSON.parse(localStorage.getItem("q05_bills") || "[]");
      state.loans = JSON.parse(localStorage.getItem("q05_loans") || "[]");
      renderAll();
      return;
    }

    state.db.ref(`users/${state.user.uid}/dash`).once("value", (snap) => {
      if (snap.val()) {
        state.dash = { ...state.dash, ...snap.val() };
        syncDashInputs();
        renderAll();
      }
    });
    state.db.ref(`users/${state.user.uid}/settings`).once("value", (snap) => {
      if (snap.val()) {
        state.settings = { ...state.settings, ...snap.val() };
        applyTheme(state.settings.theme);
        syncSettingsInputs();
        renderAll();
      }
    });
    state.db.ref(`users/${state.user.uid}/charges`).on("value", (snap) => {
      state.charges = snap.val() ? Object.values(snap.val()).filter(Boolean) : [];
      renderAll();
    });
    state.db.ref(`users/${state.user.uid}/bills`).on("value", (snap) => {
      state.bills = snap.val() ? Object.values(snap.val()).filter(Boolean).sort((a, b) => a.month.localeCompare(b.month)) : [];
      renderAll();
    });
    state.db.ref(`users/${state.user.uid}/loans`).on("value", (snap) => {
      state.loans = snap.val() ? Object.values(snap.val()).filter(Boolean).sort((a, b) => a.no - b.no) : [];
      renderAll();
    });
    state.db.ref(`users/${state.user.uid}/maintenance`).on("value", (snap) => {
      state.maints = snap.val() ? Object.values(snap.val()).filter(Boolean) : [];
      renderAll();
    });
  }

  function renderAll() {
    calcReverseBill();
    renderSavingsTrend();
    renderLoans();
    renderReminders();

    $("chargeHistoryList").innerHTML = state.charges.length
      ? state.charges.slice(0, 15).map((c, idx) => `
          <div class="list-item">
            <div style="flex:1;">
              <strong>${c.provider}</strong>
              <div class="list-sub num">${c.socStart}% → ${c.socEnd}% • ${c.meterKwh} kWh</div>
            </div>
            <strong class="num privacy">${c.isHome ? "บิลบ้าน" : `${c.cost} ฿`}</strong>
            <button type="button" class="act-btn del" data-del-charge="${idx}" title="ลบรายการ">🗑️</button>
          </div>
        `).join("")
      : `<div class="empty">ยังไม่มีประวัติการชาร์จ</div>`;

    $("maintHistoryList").innerHTML = state.maints.length
      ? state.maints.slice(0, 15).map((m, idx) => `
          <div class="list-item">
            <div style="flex:1;">
              <strong>${m.category}</strong>
              <div class="list-sub">${Number(m.odo || 0).toLocaleString()} กม.${m.note ? ` • ${m.note}` : ""}</div>
            </div>
            <div style="text-align:right;">
              <strong class="num privacy">${Number(m.cost || 0).toLocaleString()} ฿</strong>
              ${m.fileUrl ? `<div><a class="list-link" href="${m.fileUrl}" target="_blank" rel="noopener">เปิดไฟล์</a></div>` : ""}
            </div>
            <div class="item-actions">
              <button type="button" class="act-btn" data-edit-maint="${idx}" title="แก้ไข">✏️</button>
              <button type="button" class="act-btn del" data-del-maint="${idx}" title="ลบ">🗑️</button>
            </div>
          </div>
        `).join("")
      : `<div class="empty">ยังไม่มีรายการบำรุงรักษา</div>`;

    document.querySelectorAll("[data-del-charge]").forEach((btn) => btn.addEventListener("click", () => deleteCharge(Number(btn.dataset.delCharge))));
    document.querySelectorAll("[data-edit-maint]").forEach((btn) => btn.addEventListener("click", () => editMaint(Number(btn.dataset.editMaint))));
    document.querySelectorAll("[data-del-maint]").forEach((btn) => btn.addEventListener("click", () => deleteMaint(Number(btn.dataset.delMaint))));
  }

  function exportCSV() {
    const header = ["Date", "Provider", "IsHome", "Start%", "End%", "MeterKwh", "CostBaht"];
    const rows = state.charges.map((c) => [c.date, c.provider, c.isHome, c.socStart, c.socEnd, c.meterKwh, c.cost]);
    const csv = [header, ...rows].map((r) => r.join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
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
