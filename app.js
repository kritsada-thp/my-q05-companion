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

  const todayISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const escapeHtml = (s) => String(s || "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

  const defaultSettings = {
    theme: localStorage.getItem("q05_theme") || "nevo-dark",
    billAllocMode: localStorage.getItem("q05_bill_alloc") || "avg",
    homeBaseUnits: Number(localStorage.getItem("q05_base_units")) || CFG.HOME_BASE_UNITS,
    homeBaseBill: Number(localStorage.getItem("q05_base_bill")) || CFG.HOME_BASE_BILL,
    acEff13a: Number(localStorage.getItem("q05_eff_13a")) || 85,
    acEff7kw: Number(localStorage.getItem("q05_eff_7kw")) || 90,
    iceKmPerL: Number(localStorage.getItem("q05_ice_kml")) || CFG.ICE_KM_PER_LITER,
    fallbackFuel: Number(localStorage.getItem("q05_fallback_fuel")) || CFG.DEFAULT_FUEL_G95,
    billDay: Number(localStorage.getItem("q05_bill_day")) || CFG.DEFAULT_BILL_DAY,
    nextServiceKm: Number(localStorage.getItem("q05_next_svc")) || CFG.DEFAULT_NEXT_SERVICE_KM,
    taxExpire: localStorage.getItem("q05_tax_expire") || "",
    loan: JSON.parse(localStorage.getItem("q05_loan_cfg") || "null") || { ...CFG.DEFAULT_LOAN }
  };

  const state = {
    isDemo: true,
    user: null,
    db: null,
    currentTab: "home",
    chargeMode: "home",
    chargeFilter: "all",
    billMode: "verified",
    fuelPrice: defaultSettings.fallbackFuel,
    fuelUpdatedAt: "",
    fuelIsLive: false,
    charges: [],
    bills: [],
    loans: [],
    maints: [],
    dashHistory: [],
    editingChargeIdx: -1,
    editingBillMonth: null,
    editingLoanIdx: -1,
    editingMaintIdx: -1,
    editingDashIdx: -1,
    pendingMilestoneKm: null,
    lastPrimaryValue: 0,
    lastBillPreview: null,
    dash: {
      odo: Number(localStorage.getItem("q05_dash_odo")) || 0,
      kwh100: Number(localStorage.getItem("q05_ev_100")) || CFG.EV_KWH_PER_100KM,
      updatedAt: localStorage.getItem("q05_dash_at") || ""
    },
    settings: defaultSettings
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

    const today = todayISO();
    $("dashDate").value = today;
    $("chargeDate").value = today;
    $("billMonth").value = today.slice(0, 7);
    $("billDate").value = today;
    $("loanPayDate").value = today;

    const homeChargers = CFG.PROVIDERS.filter((p) => p.isHome);
    $("homeChargerSelect").innerHTML = homeChargers.map((p) => `<option value="${p.id}">${p.name}</option>`).join("");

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

    const img = $("carImg");
    img.onerror = () => { img.src = FALLBACK_CAR_SVG; };

    syncDashInputs();
    syncSettingsInputs();
    syncBillOdoDefaults();
    syncLoanDefaults();
  }

  function syncDashInputs() {
    if (state.dash.odo > 0 && state.editingDashIdx < 0) $("dashOdo").value = state.dash.odo;
    if (state.editingDashIdx < 0) $("dashKwh100").value = state.dash.kwh100 || CFG.EV_KWH_PER_100KM;
    $("dashUpdatedBadge").textContent = state.dash.updatedAt ? state.dash.updatedAt.slice(0, 10) : "ยังไม่อัปเดต";
    checkDashSanity();
  }

  function checkDashSanity() {
    const k = Number($("dashKwh100").value) || 0;
    const box = $("dashSanityWarn");
    if (k > 0 && (k < 12.0 || k > 25.0)) {
      box.classList.remove("hidden");
      box.textContent = k < 12.0
        ? `⚠ ค่า ${k} kWh/100km ค่อนข้างต่ำกว่าปกติของรถ SUV — ตรวจสอบว่าเป็นค่าเฉลี่ยสะสม (Accumulated) ไม่ใช่ Trip สั้นๆ นะครับ`
        : `⚠ ค่า ${k} kWh/100km ค่อนข้างสูงกว่าปกติ — ตรวจสอบหน่วยบนหน้าปัดอีกครั้งนะครับ`;
    } else {
      box.classList.add("hidden");
    }
  }

  function syncSettingsInputs() {
    const s = state.settings;
    $("setBillAllocMode").value = s.billAllocMode || "avg";
    $("setHomeBaseUnits").value = s.homeBaseUnits || CFG.HOME_BASE_UNITS;
    $("setHomeBaseBill").value = s.homeBaseBill || CFG.HOME_BASE_BILL;
    $("setAcEff13a").value = s.acEff13a || 85;
    $("setAcEff7kw").value = s.acEff7kw || 90;
    $("setIceKmPerL").value = s.iceKmPerL || CFG.ICE_KM_PER_LITER;
    $("setFallbackFuel").value = s.fallbackFuel || CFG.DEFAULT_FUEL_G95;
    $("setBillDay").value = s.billDay || CFG.DEFAULT_BILL_DAY;
    $("setNextServiceKm").value = s.nextServiceKm || CFG.DEFAULT_NEXT_SERVICE_KM;
    $("setTaxExpire").value = s.taxExpire || "";

    $("setLoanBank").value = s.loan.bank || "";
    $("setLoanContract").value = s.loan.contractNo || "";
    $("setLoanMonthly").value = s.loan.monthlyBaht || 7474;
    $("setLoanTotalMonths").value = s.loan.totalMonths || 84;
    $("setLoanDueDay").value = s.loan.dueDay || 5;

    $("billAllocHint").textContent = s.billAllocMode === "marginal"
      ? "โหมดคิดค่าไฟปัจจุบัน: ส่วนเพิ่มขั้นบน (หากไม่กรอกเรทขั้นบนจะใช้เรทเฉลี่ยแทน)"
      : "โหมดคิดค่าไฟปัจจุบัน: เฉลี่ยทั้งบิล (เปลี่ยนได้ใน ⚙️ ตั้งค่า)";
  }

  function getNextLoanNo() {
    if (!state.loans.length) return 1;
    return Math.max(...state.loans.map((l) => Number(l.no) || 0)) + 1;
  }

  function syncLoanDefaults() {
    if (state.editingLoanIdx >= 0) return;
    $("loanNo").value = getNextLoanNo();
    $("loanAmount").value = state.settings.loan.monthlyBaht || 7474;
  }

  function getPrevBillForDate(billDateStr) {
    if (!billDateStr) return null;
    const prev = state.bills
      .filter((b) => b.billDate && b.billDate < billDateStr && b.month !== state.editingBillMonth)
      .sort((a, b) => b.billDate.localeCompare(a.billDate));
    return prev.length ? prev[0] : null;
  }

  function syncBillOdoDefaults() {
    if (state.editingBillMonth) return;
    const billDateStr = $("billDate").value;
    const prevBill = getPrevBillForDate(billDateStr);
    const startOdo = prevBill && Number(prevBill.odo) > 0 ? Number(prevBill.odo) : 0;
    $("billOdoStart").value = startOdo;

    // Pick closest dash snapshot <= billDateStr or latest odo
    const latestOdo = getLatestOdo();
    const snapBefore = state.dashHistory
      .filter((d) => d.date && d.date <= billDateStr && Number(d.odo) > 0)
      .sort((a, b) => b.date.localeCompare(a.date));
    const endOdo = snapBefore.length ? Number(snapBefore[0].odo) : latestOdo;
    if (endOdo > 0) $("billOdoEnd").value = endOdo;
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
    $("dashKwh100").addEventListener("input", checkDashSanity);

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
      b.addEventListener("click", (e) => {
        e.preventDefault();
        alert(b.dataset.help);
      });
    });

    // Settings
    $("themeGrid").addEventListener("click", (e) => {
      const chip = e.target.closest(".theme-chip");
      if (!chip) return;
      applyTheme(chip.dataset.themeId);
      saveSettingsToCloud();
    });

    $("btnSaveGeneralSettings").addEventListener("click", () => {
      const s = state.settings;
      s.billAllocMode = $("setBillAllocMode").value || "avg";
      s.homeBaseUnits = Math.max(0, Number($("setHomeBaseUnits").value) || 200);
      s.homeBaseBill = Math.max(0, Number($("setHomeBaseBill").value) || 900);
      s.acEff13a = Math.min(100, Math.max(60, Number($("setAcEff13a").value) || 85));
      s.acEff7kw = Math.min(100, Math.max(60, Number($("setAcEff7kw").value) || 90));
      s.iceKmPerL = Math.max(1, Number($("setIceKmPerL").value) || 12);
      s.fallbackFuel = Math.max(1, Number($("setFallbackFuel").value) || 35.5);
      s.billDay = Math.min(28, Math.max(1, Number($("setBillDay").value) || 18));
      s.nextServiceKm = Math.max(0, Number($("setNextServiceKm").value) || 15000);
      s.taxExpire = $("setTaxExpire").value || "";

      localStorage.setItem("q05_bill_alloc", s.billAllocMode);
      localStorage.setItem("q05_base_units", String(s.homeBaseUnits));
      localStorage.setItem("q05_base_bill", String(s.homeBaseBill));
      localStorage.setItem("q05_eff_13a", String(s.acEff13a));
      localStorage.setItem("q05_eff_7kw", String(s.acEff7kw));
      localStorage.setItem("q05_ice_kml", String(s.iceKmPerL));
      localStorage.setItem("q05_fallback_fuel", String(s.fallbackFuel));
      localStorage.setItem("q05_bill_day", String(s.billDay));
      localStorage.setItem("q05_next_svc", String(s.nextServiceKm));
      localStorage.setItem("q05_tax_expire", s.taxExpire);

      if (!state.fuelIsLive) state.fuelPrice = s.fallbackFuel;
      syncSettingsInputs();
      saveSettingsToCloud();
      calcCharge();
      renderAll();
      alert("บันทึกการตั้งค่าบิล & แจ้งเตือนเรียบร้อยครับ");
    });

    $("btnSaveLoanSettings").addEventListener("click", () => {
      state.settings.loan = {
        bank: $("setLoanBank").value.trim(),
        contractNo: $("setLoanContract").value.trim(),
        monthlyBaht: Number($("setLoanMonthly").value) || 7474,
        totalMonths: Number($("setLoanTotalMonths").value) || 84,
        dueDay: Math.min(28, Math.max(1, Number($("setLoanDueDay").value) || 5))
      };
      localStorage.setItem("q05_loan_cfg", JSON.stringify(state.settings.loan));
      syncLoanDefaults();
      saveSettingsToCloud();
      renderAll();
      alert("บันทึกสัญญาไฟแนนซ์เรียบร้อยแล้วครับ");
    });

    // Charge
    $("segHome").addEventListener("click", () => setChargeMode("home"));
    $("segDc").addEventListener("click", () => setChargeMode("dc"));
    $("btnCancelChargeEdit").addEventListener("click", resetChargeForm);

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

    ["socStart", "homeChargerSelect", "acActualKwh", "unitRate", "effPct", "chargeKw", "discountBaht", "dcActualKwh", "dcActualCost"].forEach((id) => {
      $(id).addEventListener("input", calcCharge);
      $(id).addEventListener("change", calcCharge);
    });

    $("providerSelect").addEventListener("change", (e) => {
      const p = CFG.PROVIDERS.find((x) => x.id === e.target.value);
      if (p) applyDcProvider(p);
    });

    $("btnCopyBudget").addEventListener("click", () => navigator.clipboard.writeText(String(state.lastPrimaryValue)));
    $("btnSaveCharge").addEventListener("click", saveCharge);

    $("chargeFilterRow").addEventListener("click", (e) => {
      const chip = e.target.closest(".filter-chip");
      if (!chip) return;
      state.chargeFilter = chip.dataset.filter;
      document.querySelectorAll("#chargeFilterRow .filter-chip").forEach((c) => c.classList.toggle("active", c === chip));
      renderChargeHistory();
    });

    // Bill
    $("billModeVerified").addEventListener("click", () => setBillMode("verified"));
    $("billModeEstimated").addEventListener("click", () => setBillMode("estimated"));
    $("btnCancelBillEdit").addEventListener("click", resetBillForm);

    $("billDate").addEventListener("change", () => {
      if (!state.editingBillMonth) syncBillOdoDefaults();
      calcReverseBill();
    });

    ["billMonth", "billBaht", "billUnits", "billOdoStart", "billOdoEnd", "backfillMethod", "billEstDcKwh", "billEstDcCost", "billFt", "billTopRate"].forEach((id) => {
      $(id)?.addEventListener("input", calcReverseBill);
      $(id)?.addEventListener("change", calcReverseBill);
    });

    $("btnSaveBill").addEventListener("click", saveBill);
    $("btnShareSummary").addEventListener("click", shareBillSummary);
    $("btnAddCalendar").addEventListener("click", downloadBillCalendarIcs);
    $("btnExportCsv").addEventListener("click", exportCSV);

    // Loan
    $("btnSaveLoan").addEventListener("click", saveLoanPayment);
    $("btnCancelLoanEdit").addEventListener("click", resetLoanForm);

    // Maintenance
    $("btnSaveMaint").addEventListener("click", saveMaintenance);
    $("btnCancelMaintEdit").addEventListener("click", resetMaintForm);
    $("btnPrintPdf").addEventListener("click", () => window.print());

    // Car Vault & Backup
    $("btnCopyVin").addEventListener("click", () => navigator.clipboard.writeText(CFG.CAR.vin));
    $("btnSave12v").addEventListener("click", save12v);
    $("btnBackupJson").addEventListener("click", backupJson);
    $("restoreJsonInput").addEventListener("change", restoreJson);
  }

  // --- DASHBOARD ODO & kWh/100km SNAPSHOTS ---
  function saveDashStats() {
    const date = $("dashDate").value || todayISO();
    const odo = Number($("dashOdo").value) || 0;
    const kwh100 = Number($("dashKwh100").value) || CFG.EV_KWH_PER_100KM;
    const note = $("dashNote").value.trim();
    if (odo <= 0) return alert("กรุณากรอกเลขไมล์ปัจจุบัน (กม.)");

    const item = {
      id: state.editingDashIdx >= 0 ? state.dashHistory[state.editingDashIdx].id : ("dash_" + Date.now()),
      date,
      odo,
      kwh100,
      note
    };

    if (state.editingDashIdx >= 0) {
      state.dashHistory[state.editingDashIdx] = item;
      state.editingDashIdx = -1;
      $("btnSaveDashStats").textContent = "อัปเดตข้อมูลหน้าปัด";
    } else {
      state.dashHistory.push(item);
    }

    state.dashHistory.sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.odo - a.odo));
    const latest = state.dashHistory[0];
    state.dash = {
      odo: latest.odo,
      kwh100: latest.kwh100,
      updatedAt: latest.date
    };

    localStorage.setItem("q05_dash_odo", String(state.dash.odo));
    localStorage.setItem("q05_ev_100", String(state.dash.kwh100));
    localStorage.setItem("q05_dash_at", state.dash.updatedAt);

    syncCollection("dashHistory", state.dashHistory);
    if (!state.isDemo && state.db && state.user) {
      state.db.ref(`users/${state.user.uid}/dash`).set(state.dash);
    }

    $("dashNote").value = "";
    $("dashDate").value = todayISO();
    syncDashInputs();
    syncBillOdoDefaults();
    renderAll();
    alert("บันทึกข้อมูลหน้าปัดรถเรียบร้อยครับ");
  }

  function editDash(idx) {
    const d = state.dashHistory[idx];
    if (!d) return;
    state.editingDashIdx = idx;
    $("dashDate").value = d.date;
    $("dashOdo").value = d.odo;
    $("dashKwh100").value = d.kwh100;
    $("dashNote").value = d.note || "";
    $("btnSaveDashStats").textContent = "บันทึกการแก้ไขหน้าปัด";
    checkDashSanity();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function deleteDash(idx) {
    const d = state.dashHistory[idx];
    if (!d || !confirm(`ลบบันทึกหน้าปัดวันที่ ${d.date} (${d.odo.toLocaleString()} กม.)?`)) return;
    state.dashHistory.splice(idx, 1);
    syncCollection("dashHistory", state.dashHistory);
    if (state.dashHistory.length) {
      state.dashHistory.sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.odo - a.odo));
      const latest = state.dashHistory[0];
      state.dash = { odo: latest.odo, kwh100: latest.kwh100, updatedAt: latest.date };
      if (!state.isDemo && state.db && state.user) state.db.ref(`users/${state.user.uid}/dash`).set(state.dash);
    }
    syncDashInputs();
    renderAll();
  }

  function renderDashHistory() {
    $("dashHistoryCount").textContent = state.dashHistory.length;
    $("dashHistoryList").innerHTML = state.dashHistory.length
      ? state.dashHistory.slice(0, 10).map((d, idx) => `
          <div class="list-item">
            <div style="flex:1;">
              <strong class="num">${Number(d.odo).toLocaleString()} กม. • ${d.kwh100} kWh/100km</strong>
              <div class="list-sub num">${d.date}${d.note ? ` • ${escapeHtml(d.note)}` : ""}</div>
            </div>
            <div class="item-actions">
              <button type="button" class="act-btn" data-edit-dash="${idx}" title="แก้ไข">✏️</button>
              <button type="button" class="act-btn del" data-del-dash="${idx}" title="ลบ">🗑️</button>
            </div>
          </div>
        `).join("")
      : `<div class="empty">ยังไม่มีประวัติบันทึกหน้าปัด</div>`;

    document.querySelectorAll("[data-edit-dash]").forEach((b) => b.addEventListener("click", () => editDash(Number(b.dataset.editDash))));
    document.querySelectorAll("[data-del-dash]").forEach((b) => b.addEventListener("click", () => deleteDash(Number(b.dataset.delDash))));
  }

  // --- LOGIN / FIREBASE ---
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
    if (id === "maint" && !$("maintOdo").value && state.editingMaintIdx < 0) {
      const odo = getLatestOdo();
      if (odo > 0) $("maintOdo").placeholder = String(odo);
    }
    if (id === "bill" && !state.editingBillMonth) {
      syncBillOdoDefaults();
      calcReverseBill();
    }
    renderReminders();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // --- CHARGE CALCULATOR (AC & DC) ---
  function setChargeMode(mode) {
    state.chargeMode = mode;
    $("segHome").classList.toggle("active", mode === "home");
    $("segDc").classList.toggle("active", mode === "dc");
    $("acFields").classList.toggle("hidden", mode !== "home");
    $("dcFields").classList.toggle("hidden", mode === "home");
    calcCharge();
  }

  function applyDcProvider(p) {
    $("unitRate").value = p.rate;
    $("effPct").value = Math.round(p.eff * 100);
    $("chargeKw").value = p.kw;
    calcCharge();
  }

  function getLatestHomeRate() {
    const verifiedBills = state.bills
      .filter((b) => b.avgRate > 0)
      .sort((a, b) => (b.month || "").localeCompare(a.month || ""));
    return verifiedBills.length ? Number(verifiedBills[0].avgRate) : CFG.CAR.homeDefaultRate;
  }

  function getAcEfficiency(providerId) {
    if (providerId === "home_7kw") return (state.settings.acEff7kw || 90) / 100;
    return (state.settings.acEff13a || 85) / 100;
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
    const homeRateRef = getLatestHomeRate();

    if (state.chargeMode === "home") {
      const homeId = $("homeChargerSelect").value || "home_13a";
      const p = CFG.PROVIDERS.find((x) => x.id === homeId) || CFG.PROVIDERS[0];
      const eff = getAcEfficiency(homeId);
      const actKwh = Number($("acActualKwh").value) || 0;
      const meterKwh = actKwh > 0 ? actKwh : netKwh / eff;
      const estCost = meterKwh * homeRateRef;
      const mins = Math.round((meterKwh / p.kw) * 60);
      state.lastPrimaryValue = Number(meterKwh.toFixed(2));
      $("readoutLabel").textContent = actKwh > 0
        ? "หน่วยไฟจริง (มิเตอร์/ปลั๊ก)"
        : `หน่วยไฟบ้าน (Eff ${Math.round(eff * 100)}%)`;
      $("resPrimary").textContent = `${meterKwh.toFixed(2)} kWh`;
      $("resMeta").innerHTML = `เข้าแบต ${netKwh.toFixed(2)} kWh<br/>≈ ${Math.round(estCost)} ฿ (${homeRateRef.toFixed(2)}/น.)<br/>≈ ${Math.floor(mins / 60)} ชม. ${mins % 60} นาที`;
      $("dcCompareHint").classList.add("hidden");
    } else {
      const rate = Number($("unitRate").value) || 7.5;
      const eff = (Number($("effPct").value) || 93) / 100;
      const kw = Number($("chargeKw").value) || 45;
      const disc = Number($("discountBaht").value) || 0;
      const actKwh = Number($("dcActualKwh").value) || 0;
      const actCost = Number($("dcActualCost").value) || 0;

      const meterKwh = actKwh > 0 ? actKwh : (netKwh / eff);
      const calcCost = Math.ceil(Math.max(0, meterKwh * rate - disc));
      const finalCost = actCost > 0 ? actCost : calcCost;
      const effRate = meterKwh > 0 ? finalCost / meterKwh : rate;
      const realEff = actKwh > 0 && netKwh > 0 ? Math.min(100, Math.round((netKwh / actKwh) * 100)) : null;
      const mins = Math.round((meterKwh / kw) * 60);
      state.lastPrimaryValue = Number(finalCost.toFixed(2));

      $("readoutLabel").textContent = actCost > 0 ? "ยอดจ่ายจริงตามสลิป" : "งบประมาณที่แนะนำ";
      $("resPrimary").textContent = `${Number(finalCost).toLocaleString()} ฿`;
      $("resMeta").innerHTML = `${meterKwh.toFixed(2)} kWh (${effRate.toFixed(2)} ฿/น.)<br/>${realEff ? `Eff จริง ${realEff}% • ` : ""}≈ ${Math.floor(mins / 60)} ชม. ${mins % 60} นาที`;

      // Compare with charging same net kWh at home AC 13A
      const homeEquivKwh = netKwh / getAcEfficiency("home_13a");
      const homeEquivCost = homeEquivKwh * homeRateRef;
      const delta = finalCost - homeEquivCost;
      const hint = $("dcCompareHint");
      hint.classList.remove("hidden");
      hint.textContent = delta >= 0
        ? `เทียบชาร์จบ้าน AC (${homeRateRef.toFixed(2)} ฿/น.): ≈ ${Math.round(homeEquivCost)} ฿ (แพงกว่าบ้าน +${Math.round(delta)} ฿)`
        : `เทียบชาร์จบ้าน AC: ถูกกว่าบ้าน ${Math.round(Math.abs(delta))} ฿`;
    }
  }

  function saveCharge() {
    const start = Math.min(100, Math.max(0, Number($("socStart").value) || 0));
    const end = Math.min(100, Math.max(0, Number($("socEnd").value) || 0));
    const diff = Math.max(0, end - start);
    const dateVal = $("chargeDate").value || todayISO();
    const note = $("chargeNote").value.trim();

    const actAc = Number($("acActualKwh").value) || 0;
    const actDcKwh = Number($("dcActualKwh").value) || 0;
    const actDcCost = Number($("dcActualCost").value) || 0;

    if (diff <= 0 && actAc <= 0 && actDcKwh <= 0) {
      return alert("กรุณาระบุ % แบตเริ่ม-จบ หรือหน่วยไฟจริง (kWh)");
    }

    const netKwh = CFG.CAR.batteryKwh * (diff / 100);
    const prevItem = state.editingChargeIdx >= 0 ? state.charges[state.editingChargeIdx] : null;
    const itemDate = dateVal === todayISO() && !prevItem ? new Date().toISOString() : (dateVal + "T12:00:00.000Z");

    let item;
    if (state.chargeMode === "home") {
      const homeId = $("homeChargerSelect").value || "home_13a";
      const p = CFG.PROVIDERS.find((x) => x.id === homeId) || CFG.PROVIDERS[0];
      const eff = getAcEfficiency(homeId);
      const meterKwh = actAc > 0 ? actAc : netKwh / eff;
      item = {
        id: prevItem ? prevItem.id : ("chg_" + Date.now()),
        date: itemDate,
        providerId: homeId,
        provider: p.name,
        isHome: true,
        socStart: start,
        socEnd: end,
        netKwh: Number(netKwh.toFixed(2)),
        meterKwh: Number(meterKwh.toFixed(2)),
        eff: Number((netKwh > 0 && meterKwh > 0 ? netKwh / meterKwh : eff).toFixed(3)),
        cost: 0,
        rate: 0,
        isActual: actAc > 0,
        note
      };
    } else {
      const dcId = $("providerSelect").value;
      const p = CFG.PROVIDERS.find((x) => x.id === dcId);
      const rate = Number($("unitRate").value) || 7.5;
      const eff = (Number($("effPct").value) || 93) / 100;
      const disc = Number($("discountBaht").value) || 0;
      const meterKwh = actDcKwh > 0 ? actDcKwh : (netKwh / eff);
      const calcCost = Math.ceil(Math.max(0, meterKwh * rate - disc));
      const finalCost = actDcCost > 0 ? actDcCost : calcCost;
      item = {
        id: prevItem ? prevItem.id : ("chg_" + Date.now()),
        date: itemDate,
        providerId: dcId,
        provider: p ? p.name : "DC Charger",
        isHome: false,
        socStart: start,
        socEnd: end,
        netKwh: Number(netKwh.toFixed(2)),
        meterKwh: Number(meterKwh.toFixed(2)),
        eff: Number((netKwh > 0 && meterKwh > 0 ? Math.min(1, netKwh / meterKwh) : eff).toFixed(3)),
        cost: Number(finalCost.toFixed(2)),
        rate: Number((meterKwh > 0 ? finalCost / meterKwh : rate).toFixed(2)),
        isActual: actDcKwh > 0 || actDcCost > 0,
        note
      };
    }

    if (state.editingChargeIdx >= 0) state.charges[state.editingChargeIdx] = item;
    else state.charges.push(item);

    state.charges.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    syncCollection("charges", state.charges);
    resetChargeForm();
    renderAll();
    alert("บันทึกประวัติการชาร์จเรียบร้อยครับ");
  }

  function editCharge(idx) {
    const c = state.charges[idx];
    if (!c) return;
    state.editingChargeIdx = idx;
    $("chargeFormTitle").textContent = "แก้ไขรายการชาร์จ";
    $("btnCancelChargeEdit").classList.remove("hidden");
    setChargeMode(c.isHome ? "home" : "dc");
    $("chargeDate").value = (c.date || todayISO()).slice(0, 10);
    $("chargeNote").value = c.note || "";
    $("socStart").value = c.socStart ?? 25;
    $("socEnd").value = c.socEnd ?? 80;
    $("socEndRange").value = Math.min(100, Math.max(5, Number(c.socEnd) || 80));

    if (c.isHome) {
      const matchedHome = CFG.PROVIDERS.find((p) => p.isHome && (p.id === c.providerId || p.name === c.provider));
      $("homeChargerSelect").value = matchedHome ? matchedHome.id : "home_13a";
      $("acActualKwh").value = c.isActual ? c.meterKwh : "";
    } else {
      const matchedDc = CFG.PROVIDERS.find((p) => !p.isHome && (p.id === c.providerId || p.name === c.provider));
      if (matchedDc) $("providerSelect").value = matchedDc.id;
      $("unitRate").value = c.rate || 7.5;
      $("effPct").value = c.eff ? Math.round(c.eff * 100) : 93;
      $("dcActualKwh").value = c.isActual ? c.meterKwh : "";
      $("dcActualCost").value = c.isActual ? c.cost : "";
    }

    calcCharge();
    switchTab("charge");
  }

  function resetChargeForm() {
    state.editingChargeIdx = -1;
    $("chargeFormTitle").textContent = "บันทึกการชาร์จ";
    $("btnCancelChargeEdit").classList.add("hidden");
    $("chargeDate").value = todayISO();
    $("chargeNote").value = "";
    $("acActualKwh").value = "";
    $("dcActualKwh").value = "";
    $("dcActualCost").value = "";
    $("discountBaht").value = 0;
    calcCharge();
  }

  function deleteCharge(idx) {
    const t = state.charges[idx];
    if (!t || !confirm(`ลบรายการ "${t.provider}" (${t.meterKwh} kWh)?`)) return;
    state.charges.splice(idx, 1);
    syncCollection("charges", state.charges);
    renderAll();
  }

  function renderAcDcSummary() {
    const acList = state.charges.filter((c) => c.isHome);
    const dcList = state.charges.filter((c) => !c.isHome);
    const acKwh = acList.reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const dcKwh = dcList.reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const dcCost = dcList.reduce((s, c) => s + (Number(c.cost) || 0), 0);
    const total = acKwh + dcKwh;

    const acPct = total > 0 ? Math.round((acKwh / total) * 100) : 0;
    const dcPct = total > 0 ? 100 - acPct : 0;

    $("chgCountBadge").textContent = `${state.charges.length} ครั้ง`;
    $("mixAcBar").style.width = `${total > 0 ? acPct : 100}%`;
    $("mixDcBar").style.width = `${dcPct}%`;
    $("mixAcLegend").textContent = `AC บ้าน: ${acKwh.toFixed(1)} kWh (${acPct}%)`;
    $("mixDcLegend").textContent = `DC ตู้: ${dcKwh.toFixed(1)} kWh (${dcPct}%)`;

    const acRate = getLatestHomeRate();
    const dcRate = dcKwh > 0 ? dcCost / dcKwh : 0;
    $("statAcRate").textContent = `${acRate.toFixed(2)} ฿/kWh`;
    $("statDcRate").textContent = dcKwh > 0 ? `${dcRate.toFixed(2)} ฿/kWh` : "- ฿/kWh";
    $("statDcTotalCost").textContent = `${Math.round(dcCost).toLocaleString()} ฿`;

    // Real DC efficiency from actual-receipt charges that have both netKwh & meterKwh
    const dcReal = dcList.filter((c) => c.isActual && c.netKwh > 0 && c.meterKwh > 0);
    if (dcReal.length) {
      const sumNet = dcReal.reduce((s, c) => s + Number(c.netKwh), 0);
      const sumMeter = dcReal.reduce((s, c) => s + Number(c.meterKwh), 0);
      $("statDcRealEff").textContent = `${Math.min(100, Math.round((sumNet / sumMeter) * 100))}% (${dcReal.length} บิล)`;
    } else {
      $("statDcRealEff").textContent = "รอสลิป DC จริง";
    }

    // Home card mirrors
    $("homeAcDcSplit").textContent = total > 0 ? `${acPct}% / ${dcPct}%` : "0% / 0%";
    $("homeTotalKwh").textContent = `${total.toFixed(1)} kWh`;
  }

  // --- BILLING & 3-WAY RECONCILIATION ---
  function setBillMode(mode) {
    state.billMode = mode;
    $("billModeVerified").classList.toggle("active", mode === "verified");
    $("billModeEstimated").classList.toggle("active", mode === "estimated");
    $("backfillBox").classList.toggle("hidden", mode !== "estimated");
    calcReverseBill();
  }

  function getLatestOdo() {
    const billOdos = state.bills.map((b) => Number(b.odo) || 0);
    const mntOdos = state.maints.map((m) => Number(m.odo) || 0);
    const dashOdos = state.dashHistory.map((d) => Number(d.odo) || 0);
    return Math.max(0, Number(state.dash.odo) || 0, ...billOdos, ...mntOdos, ...dashOdos);
  }

  function getChargesForBillCycle(billDateStr) {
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

  function isLegacySuspiciousBill(b) {
    if (!b) return false;
    const noEnergy = (Number(b.acUnits) || 0) === 0 && (Number(b.dcUnits) || 0) === 0 && (Number(b.carAcCost) || 0) === 0;
    const hasDist = (Number(b.cycleDist) || 0) > 0;
    const missingMode = !b.mode && (Number(b.billBaht) || 0) > 0;
    return noEnergy && (hasDist || missingMode);
  }

  function calcReverseBill() {
    const billDateStr = $("billDate").value;
    const cycleCharges = getChargesForBillCycle(billDateStr);
    const loggedAcItems = cycleCharges.filter((c) => c.isHome);
    const loggedDcItems = cycleCharges.filter((c) => !c.isHome);
    const loggedAcUnits = loggedAcItems.reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const loggedDcUnits = loggedDcItems.reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const loggedDcCost = loggedDcItems.reduce((s, c) => s + (Number(c.cost) || 0), 0);

    const iceKmPerL = state.settings.iceKmPerL || 12;
    const baseUnits = state.settings.homeBaseUnits || 200;
    const baseBill = state.settings.homeBaseBill || 900;
    const evKwh100 = Number(state.dash.kwh100) || CFG.EV_KWH_PER_100KM;
    const evKmPerKwh = 100 / evKwh100;
    const defaultAcEff = getAcEfficiency("home_13a");
    const icePerKm = state.fuelPrice / iceKmPerL;

    $("baseUnitsLabel").textContent = `เทียบฐานบ้านปกติ (${baseUnits.toLocaleString()} kWh)`;
    $("baseBillLabel").textContent = `เทียบฐานบิลเดิม (${baseBill.toLocaleString()} ฿)`;
    $("iceCompareLabel").textContent = `รถน้ำมัน (${iceKmPerL} กม./L)`;
    $("iceCostPerKm").textContent = `${icePerKm.toFixed(2)} ฿/กม.`;
    $("iceKmPerBaht").textContent = `≈ ${(1 / icePerKm).toFixed(2)} กม. ต่อ 1 บาท`;

    const latestOdo = getLatestOdo();
    const odoStart = Number($("billOdoStart").value) || 0;
    const odoEnd = Number($("billOdoEnd").value) || 0;
    const hasOdoDelta = odoEnd > odoStart;
    const realDist = hasOdoDelta ? (odoEnd - odoStart) : 0;

    $("billDashRef").textContent = `${latestOdo > 0 ? latestOdo.toLocaleString() : "-"} กม. • ${evKwh100} kWh/100km`;

    const billBaht = Number($("billBaht").value) || 0;
    const billUnits = Number($("billUnits").value) || 0;
    const topRate = Number($("billTopRate").value) || 0;
    const ftVal = Number($("billFt").value) || 0;

    const estDcKwh = Number($("billEstDcKwh").value) || 0;
    const estDcCost = Number($("billEstDcCost").value) || 0;

    const isEstimated = state.billMode === "estimated";
    const effDcUnits = isEstimated ? (estDcKwh > 0 ? estDcKwh : loggedDcUnits) : loggedDcUnits;
    const effDcCost = isEstimated ? (estDcCost > 0 ? estDcCost : loggedDcCost) : loggedDcCost;

    // Determine AC units
    let acUnits = loggedAcUnits;
    if (isEstimated) {
      const method = $("backfillMethod").value;
      if (method === "base_units" && billUnits > 0) {
        acUnits = Math.max(0, billUnits - baseUnits);
      } else if (realDist > 0) {
        const netNeeded = (realDist / 100) * evKwh100;
        const acNetNeeded = Math.max(0, netNeeded - effDcUnits * 0.93);
        acUnits = acNetNeeded / defaultAcEff;
      } else if (billUnits > 0) {
        acUnits = Math.max(0, billUnits - baseUnits);
      }
      if (billUnits > 0) acUnits = Math.min(billUnits, acUnits);
    }

    // Distance text (no silent phantom km!)
    const distFromLogs = (loggedAcUnits + loggedDcUnits) * evKmPerKwh;
    const effDist = hasOdoDelta ? realDist : 0;
    if (hasOdoDelta) {
      $("cycleDistKm").textContent = `${realDist.toLocaleString()} กม. (ไมล์จริง)`;
    } else if (distFromLogs > 0) {
      $("cycleDistKm").textContent = `ยังไม่กรอกช่วงไมล์ (อิงชาร์จ ~${Math.round(distFromLogs)} กม.)`;
    } else {
      $("cycleDistKm").textContent = "ยังไม่มีข้อมูลระยะทาง";
    }

    $("sumAcUnits").textContent = `${acUnits.toFixed(2)} kWh ${isEstimated ? "(ประมาณ)" : `(${loggedAcItems.length} ครั้ง)`}`;
    $("sumDcUnits").textContent = `${effDcUnits.toFixed(2)} kWh (${effDcCost.toLocaleString()} ฿)`;

    const avgBillRate = (billBaht > 0 && billUnits > 0) ? (billBaht / billUnits) : 0;
    const useMarginal = state.settings.billAllocMode === "marginal" && topRate > 0;
    const appliedAcRate = useMarginal ? topRate : (avgBillRate > 0 ? avgBillRate : CFG.CAR.homeDefaultRate);

    const carAcCost = billBaht > 0 && billUnits > 0 ? Math.min(billBaht, acUnits * appliedAcRate) : acUnits * appliedAcRate;
    const totalEvCost = carAcCost + effDcCost;
    const homeCost = billBaht > 0 ? Math.max(0, billBaht - carAcCost) : 0;

    if (billBaht > 0 && billUnits > 0) {
      const evPct = Math.min(100, Math.round((acUnits / billUnits) * 100));
      $("splitEv").style.width = `${evPct}%`;
      $("splitHome").style.width = `${100 - evPct}%`;
      $("legendEv").textContent = `รถ EV AC (บิลบ้าน): ${evPct}%`;
      $("legendHome").textContent = `บ้าน: ${100 - evPct}%`;

      $("avgBillRate").textContent = useMarginal
        ? `${appliedAcRate.toFixed(2)} ฿/kWh (ขั้นบน)`
        : `${avgBillRate.toFixed(2)} ฿/kWh (เฉลี่ย)`;
      $("revCarCost").textContent = `${carAcCost.toFixed(2)} ฿`;
      $("revDcCost").textContent = `${effDcCost.toFixed(2)} ฿`;
      $("revTotalEvCost").textContent = `${totalEvCost.toFixed(2)} ฿`;
      $("revHomeCost").textContent = `${homeCost.toFixed(2)} ฿`;

      const unitDiff = (billUnits - acUnits) - baseUnits;
      $("diffFromBaseUnits").textContent = `${unitDiff >= 0 ? "+" : ""}${unitDiff.toFixed(0)} kWh`;
      const bahtDiff = billBaht - baseBill;
      $("diffFromBase").textContent = `${bahtDiff >= 0 ? "+" : ""}${bahtDiff.toFixed(2)} ฿`;
    } else {
      $("splitEv").style.width = "0%";
      $("splitHome").style.width = "100%";
      $("legendEv").textContent = "รถ EV AC (บิลบ้าน): 0%";
      $("legendHome").textContent = "บ้าน: 100%";
      $("avgBillRate").textContent = `รอข้อมูลบิล (อ้างอิง ${CFG.CAR.homeDefaultRate} ฿/น.)`;
      $("revCarCost").textContent = `${carAcCost.toFixed(2)} ฿ (ประมาณ)`;
      $("revDcCost").textContent = `${effDcCost.toFixed(2)} ฿`;
      $("revTotalEvCost").textContent = `${totalEvCost.toFixed(2)} ฿`;
      $("revHomeCost").textContent = "0.00 ฿";
      $("diffFromBaseUnits").textContent = "-";
      $("diffFromBase").textContent = "-";
    }

    // DC vs Home comparison note for cycle
    const dcNote = $("dcBillCompareNote");
    if (effDcUnits > 0 && effDcCost > 0) {
      const dcAvgRate = effDcCost / effDcUnits;
      const equivHomeKwh = effDcUnits * (0.93 / defaultAcEff);
      const equivHomeCost = equivHomeKwh * appliedAcRate;
      const extraCost = effDcCost - equivHomeCost;
      dcNote.classList.remove("hidden");
      dcNote.innerHTML = `<strong>เทียบ AC vs DC รอบนี้:</strong> ตู้ DC เฉลี่ย <b>${dcAvgRate.toFixed(2)} ฿/kWh</b> vs บ้าน <b>${appliedAcRate.toFixed(2)} ฿/kWh</b> (รวมส่วนต่าง Loss AC ${Math.round(defaultAcEff * 100)}%) → ${extraCost >= 0 ? `แพงกว่าชาร์จบ้าน ~<b>${Math.round(extraCost).toLocaleString()} ฿</b>` : `ถูกกว่าชาร์จบ้าน ~<b>${Math.round(Math.abs(extraCost)).toLocaleString()} ฿</b>`}`;
    } else {
      dcNote.classList.add("hidden");
    }

    // Cost per km
    const paidKwh = acUnits + effDcUnits;
    const distForCalc = hasOdoDelta ? realDist : distFromLogs;
    const evPerKm = distForCalc > 0 && totalEvCost > 0
      ? totalEvCost / distForCalc
      : (appliedAcRate * evKwh100) / 100;
    $("evCostPerKm").textContent = `${evPerKm.toFixed(2)} ฿/กม.`;
    $("evKmPerBaht").textContent = evPerKm > 0 ? `≈ ${(1 / evPerKm).toFixed(2)} กม. ต่อ 1 บาท` : "≈ -";

    // 3-Way Reconciliation
    const loggedTotal = loggedAcUnits + loggedDcUnits;
    const dashNetKwh = hasOdoDelta ? (realDist / 100) * evKwh100 : 0;
    $("reconPaid").textContent = paidKwh.toFixed(1);
    $("reconLogged").textContent = loggedTotal.toFixed(1);
    $("reconDash").textContent = dashNetKwh > 0 ? dashNetKwh.toFixed(1) : "-";

    const badge = $("reconBadge");
    const explain = $("reconExplain");
    if (isEstimated) {
      badge.className = "tag tag-bad";
      badge.textContent = "🔴 ประมาณการ";
      explain.textContent = "บิลนี้ใช้โหมดประมาณการย้อนหลัง (ไม่ได้จดการชาร์จครบทุกรอบ) ระบบจะติดป้าย [ประมาณการ] ในกราฟและไม่นำมาคำนวณค่า Efficiency จริง";
      $("realEffPct").textContent = "-";
    } else if (billBaht > 0 && billUnits > 0 && hasOdoDelta && paidKwh > 0) {
      const effReal = Math.min(100, Math.round((dashNetKwh / paidKwh) * 100));
      $("realEffPct").textContent = `${effReal}%`;
      const gapPct = paidKwh > 0 ? Math.abs(paidKwh - loggedTotal) / paidKwh : 0;
      if (effReal >= 70 && effReal <= 98 && gapPct <= 0.15) {
        badge.className = "tag tag-ok";
        badge.textContent = "🟢 แม่นยำ";
        explain.textContent = "ข้อมูลการจดชาร์จ AC/DC บิลไฟ และเลขไมล์สอดคล้องกันดีมากครับ";
      } else {
        badge.className = "tag tag-warn";
        badge.textContent = "🟡 ควรตรวจเช็ก";
        explain.textContent = effReal < 70 || effReal > 98
          ? `ประสิทธิภาพจริง (${effReal}%) อยู่นอกช่วงปกติ 70–98% อาจจดการชาร์จไม่ครบ หรือค่า kWh/100km หน้าปัดเป็นค่า Trip สั้นๆ`
          : "หน่วยจากบิลกับที่จดไว้ต่างกันเกิน 15% ลองเช็กว่าลืมบันทึกชาร์จรอบใดหรือไม่";
      }
    } else {
      badge.className = "tag tag-warn";
      badge.textContent = "รอข้อมูลครบ";
      explain.textContent = "กรอกยอดบิล หน่วยรวม และช่วงเลขไมล์เริ่ม–จบ เพื่อให้ระบบกระทบยอดพลังงาน 3 ทางอัตโนมัติครับ";
      $("realEffPct").textContent = "-";
    }

    // Avg real efficiency across verified bills
    const verEffs = state.bills.filter((b) => b.mode === "verified" && b.realEff > 0 && b.realEff <= 100);
    $("avgRealEffPct").textContent = verEffs.length
      ? `${Math.round(verEffs.reduce((s, b) => s + Number(b.realEff), 0) / verEffs.length)}% (${verEffs.length} รอบ)`
      : "-";

    state.lastBillPreview = {
      acUnits: Number(acUnits.toFixed(2)),
      dcUnits: Number(effDcUnits.toFixed(2)),
      dcCost: Number(effDcCost.toFixed(2)),
      avgBillRate: Number(avgBillRate.toFixed(2)),
      appliedAcRate: Number(appliedAcRate.toFixed(2)),
      carAcCost: Number(carAcCost.toFixed(2)),
      homeCost: Number(homeCost.toFixed(2)),
      totalEvCost: Number(totalEvCost.toFixed(2)),
      effDist,
      odoStart,
      odoEnd,
      hasOdoDelta,
      ftVal,
      topRate,
      dashNetKwh,
      paidKwh,
      realEff: hasOdoDelta && paidKwh > 0 ? Math.min(100, Math.round((dashNetKwh / paidKwh) * 100)) : 0,
      savedBaht: hasOdoDelta ? Math.max(0, Math.round((effDist * icePerKm) - totalEvCost)) : 0
    };
  }

  function saveBill() {
    calcReverseBill();
    const month = $("billMonth").value;
    const billDate = $("billDate").value;
    const billBaht = Number($("billBaht").value) || 0;
    const billUnits = Number($("billUnits").value) || 0;
    if (!month || !billDate || billBaht <= 0 || billUnits <= 0) {
      return alert("กรุณากรอกรอบบิล วันที่บิลออก ยอดเงิน และหน่วยรวมให้ครบ");
    }

    const p = state.lastBillPreview;
    const mode = state.billMode;
    const isEst = mode === "estimated";
    const evKwh100 = Number(state.dash.kwh100) || CFG.EV_KWH_PER_100KM;
    const iceKmPerL = state.settings.iceKmPerL || 12;

    const cycleDist = p.hasOdoDelta ? p.effDist : Math.round((p.acUnits + p.dcUnits) * (100 / evKwh100));
    const iceCost = (cycleDist / iceKmPerL) * state.fuelPrice;
    const savedBaht = Math.max(0, Math.round(iceCost - p.totalEvCost));

    const record = {
      month,
      billDate,
      billBaht,
      billUnits,
      odoStart: p.odoStart,
      odo: p.odoEnd || p.odoStart,
      cycleDist,
      acUnits: p.acUnits,
      dcUnits: p.dcUnits,
      dcCost: p.dcCost,
      avgRate: p.avgBillRate,
      appliedRate: p.appliedAcRate,
      allocMode: state.settings.billAllocMode,
      ft: p.ftVal || 0,
      topRate: p.topRate || 0,
      carAcCost: p.carAcCost,
      homeCost: p.homeCost,
      totalEvCost: p.totalEvCost,
      savedBaht,
      realEff: isEst ? 0 : p.realEff,
      mode,
      backfillMethod: isEst ? $("backfillMethod").value : "",
      createdAt: new Date().toISOString()
    };

    const oldMonth = state.editingBillMonth;
    if (oldMonth && oldMonth !== month) {
      state.bills = state.bills.filter((b) => b.month !== oldMonth);
      if (!state.isDemo && state.db && state.user) {
        state.db.ref(`users/${state.user.uid}/bills/${oldMonth}`).remove();
      }
    }

    const idx = state.bills.findIndex((b) => b.month === month);
    if (idx >= 0) state.bills[idx] = record;
    else state.bills.push(record);
    state.bills.sort((a, b) => a.month.localeCompare(b.month));

    if (state.isDemo || !state.db) localStorage.setItem("q05_bills", JSON.stringify(state.bills));
    else state.db.ref(`users/${state.user.uid}/bills/${month}`).set(record);

    resetBillForm();
    renderAll();
    alert(`บันทึกบิลเดือน ${month} (${isEst ? "ประมาณการย้อนหลัง" : "จดจริง"}) เรียบร้อยครับ`);
  }

  function editBill(month) {
    const b = state.bills.find((x) => x.month === month);
    if (!b) return;
    state.editingBillMonth = month;
    $("billFormTitle").textContent = `แก้ไขบิล ${month}`;
    $("btnCancelBillEdit").classList.remove("hidden");
    $("billMonth").value = b.month;
    $("billDate").value = b.billDate || todayISO();
    $("billBaht").value = b.billBaht || "";
    $("billUnits").value = b.billUnits || "";
    $("billOdoStart").value = b.odoStart ?? Math.max(0, (Number(b.odo) || 0) - (Number(b.cycleDist) || 0));
    $("billOdoEnd").value = b.odo || "";
    $("billFt").value = b.ft || "";
    $("billTopRate").value = b.topRate || "";
    $("billEstDcKwh").value = b.dcUnits || 0;
    $("billEstDcCost").value = b.dcCost || 0;
    if (b.backfillMethod) $("backfillMethod").value = b.backfillMethod;

    const targetMode = (b.mode === "estimated" || isLegacySuspiciousBill(b)) ? "estimated" : "verified";
    setBillMode(targetMode);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetBillForm() {
    state.editingBillMonth = null;
    $("billFormTitle").textContent = "คำนวณย้อนกลับจากบิลการไฟฟ้า";
    $("btnCancelBillEdit").classList.add("hidden");
    $("billMonth").value = todayISO().slice(0, 7);
    $("billDate").value = todayISO();
    $("billBaht").value = "";
    $("billUnits").value = "";
    $("billFt").value = "";
    $("billTopRate").value = "";
    $("billEstDcKwh").value = "0";
    $("billEstDcCost").value = "0";
    setBillMode("verified");
    syncBillOdoDefaults();
    calcReverseBill();
  }

  function deleteBill(month) {
    if (!confirm(`ลบบิลรอบเดือน ${month}?`)) return;
    state.bills = state.bills.filter((b) => b.month !== month);
    if (state.isDemo || !state.db) localStorage.setItem("q05_bills", JSON.stringify(state.bills));
    else state.db.ref(`users/${state.user.uid}/bills/${month}`).remove();
    if (state.editingBillMonth === month) resetBillForm();
    renderAll();
  }

  // --- UNIFIED LIFETIME STATS (Single Source of Truth for Home & Bill) ---
  function computeLifetimeStats() {
    const billsSaved = state.bills.reduce((s, b) => s + (Number(b.savedBaht) || 0), 0);
    const hasEstimated = state.bills.some((b) => b.mode === "estimated");
    const hasLegacy = state.bills.some((b) => isLegacySuspiciousBill(b));

    const latestBillDate = state.bills.map((b) => b.billDate).filter(Boolean).sort().reverse()[0] || "";
    const cutoff = latestBillDate ? new Date(latestBillDate + "T23:59:59") : new Date(0);
    const unbilled = state.charges.filter((c) => new Date(c.date) > cutoff);

    const unbAcKwh = unbilled.filter((c) => c.isHome).reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const unbDcKwh = unbilled.filter((c) => !c.isHome).reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const unbDcCost = unbilled.filter((c) => !c.isHome).reduce((s, c) => s + (Number(c.cost) || 0), 0);

    const evKwh100 = Number(state.dash.kwh100) || CFG.EV_KWH_PER_100KM;
    const icePerKm = state.fuelPrice / (state.settings.iceKmPerL || 12);
    const homeRate = getLatestHomeRate();

    const unbKm = (unbAcKwh + unbDcKwh) * (100 / evKwh100);
    const unbEvCost = (unbAcKwh * homeRate) + unbDcCost;
    const unbSaved = Math.max(0, Math.round((unbKm * icePerKm) - unbEvCost));

    const totalBillKm = state.bills.reduce((s, b) => s + (Number(b.cycleDist) || 0), 0);
    const totalBillEvCost = state.bills.reduce((s, b) => s + (Number(b.totalEvCost ?? ((Number(b.carAcCost) || 0) + (Number(b.dcCost) || 0))) || 0), 0);
    const totalKm = totalBillKm + unbKm;
    const totalCost = totalBillEvCost + unbEvCost;

    return {
      totalSaved: billsSaved + unbSaved,
      billsSaved,
      unbSaved,
      billCount: state.bills.length,
      hasEstimated,
      hasLegacy,
      avgCostPerKm: totalKm > 0 && totalCost > 0 ? (totalCost / totalKm) : 0
    };
  }

  function renderLifetimeStats() {
    const st = computeLifetimeStats();
    $("homeSaved").textContent = `${st.totalSaved.toLocaleString()} ฿`;
    $("totalSavedBadge").textContent = `รวม ${st.totalSaved.toLocaleString()} ฿`;
    $("homeAvgCostKm").textContent = st.avgCostPerKm > 0 ? `${st.avgCostPerKm.toFixed(2)} ฿/กม.` : "- ฿/กม.";

    const parts = [];
    if (st.billCount > 0) parts.push(`บิล ${st.billCount} รอบ`);
    if (st.unbSaved > 0) parts.push(`+ชาร์จใหม่ ${st.unbSaved.toLocaleString()}฿`);
    if (st.hasLegacy) parts.push("⚠ ควรตรวจบิลเก่า");
    else if (st.hasEstimated) parts.push("มีประมาณการ");
    $("homeSavedSub").textContent = parts.join(" • ") || "ยังไม่มีข้อมูลบิล";

    const latestOdo = getLatestOdo();
    const nextSvc = state.settings.nextServiceKm || 15000;
    $("homeLatestOdo").textContent = latestOdo > 0
      ? `${latestOdo.toLocaleString()} / ${nextSvc.toLocaleString()} กม.`
      : `- / ${nextSvc.toLocaleString()} กม.`;
  }

  function renderSavingsTrend() {
    const chartEl = $("savingsTrendChart");
    const listEl = $("billHistoryList");

    if (!state.bills.length) {
      chartEl.innerHTML = `<div class="empty" style="width:100%;">บันทึกบิลเดือนแรกเพื่อดูกราฟแนวโน้มความประหยัด</div>`;
      listEl.innerHTML = "";
      return;
    }

    const maxSaved = Math.max(...state.bills.map((b) => Number(b.savedBaht) || 0), 100);
    chartEl.innerHTML = state.bills.slice(-6).map((b) => {
      const saved = Number(b.savedBaht) || 0;
      const hPct = Math.max(8, Math.round((saved / maxSaved) * 100));
      const shortM = b.month.slice(5) + "/" + b.month.slice(2, 4);
      const isEst = b.mode === "estimated" || isLegacySuspiciousBill(b);
      return `
        <div class="trend-col">
          <div class="trend-val num">${isEst ? "~" : ""}${saved.toLocaleString()}</div>
          <div class="trend-bar ${isEst ? "est" : ""}" style="height:${hPct}%"></div>
          <div class="trend-lbl num">${shortM}</div>
        </div>
      `;
    }).join("");

    listEl.innerHTML = state.bills.slice().reverse().map((b) => {
      const legacy = isLegacySuspiciousBill(b);
      const isEst = b.mode === "estimated";
      const tagHtml = legacy
        ? `<span class="tag tag-bad">⚠ ควรแก้ไข</span>`
        : isEst
          ? `<span class="tag tag-warn">ประมาณการ</span>`
          : `<span class="tag tag-ok">จริง</span>`;
      const ftText = b.ft > 0 ? ` • Ft ${Number(b.ft).toFixed(4)}` : "";
      const dcText = Number(b.dcUnits) > 0 ? ` • DC ${Number(b.dcUnits).toFixed(1)}kWh/${Number(b.dcCost || 0).toLocaleString()}฿` : "";
      return `
        <div class="list-item">
          <div style="flex:1;">
            <strong>รอบบิล ${b.month}${tagHtml}</strong>
            <div class="list-sub num">ออก ${b.billDate} • วิ่ง ${Number(b.cycleDist || 0).toLocaleString()} กม. • AC ${Number(b.carAcCost || 0).toFixed(0)} ฿${dcText}${ftText}</div>
          </div>
          <strong class="num accent">+${Number(b.savedBaht || 0).toLocaleString()} ฿</strong>
          <div class="item-actions">
            <button type="button" class="act-btn" data-edit-bill="${b.month}" title="แก้ไข">✏️</button>
            <button type="button" class="act-btn del" data-del-bill="${b.month}" title="ลบ">🗑️</button>
          </div>
        </div>
      `;
    }).join("");

    document.querySelectorAll("[data-edit-bill]").forEach((btn) => btn.addEventListener("click", () => editBill(btn.dataset.editBill)));
    document.querySelectorAll("[data-del-bill]").forEach((btn) => btn.addEventListener("click", () => deleteBill(btn.dataset.delBill)));
  }

  function renderChargeHistory() {
    const cycleDates = new Set(getChargesForBillCycle($("billDate").value).map((c) => c.id || (c.date + c.meterKwh)));
    const filtered = state.charges.map((c, origIdx) => ({ c, origIdx })).filter(({ c }) => {
      if (state.chargeFilter === "ac") return !!c.isHome;
      if (state.chargeFilter === "dc") return !c.isHome;
      if (state.chargeFilter === "cycle") return cycleDates.has(c.id || (c.date + c.meterKwh));
      return true;
    });

    $("chargeHistoryList").innerHTML = filtered.length
      ? filtered.slice(0, 30).map(({ c, origIdx }) => {
          const dStr = (c.date || "").slice(0, 10);
          const typeTag = c.isHome ? `<span class="tag tag-ac">AC</span>` : `<span class="tag tag-dc">DC</span>`;
          const actTag = c.isActual ? `<span class="tag tag-ok">${c.isHome ? "มิเตอร์จริง" : "สลิปจริง"}</span>` : "";
          const rateTxt = !c.isHome && c.meterKwh > 0 ? ` • ${(Number(c.cost || 0) / Number(c.meterKwh)).toFixed(2)} ฿/น.` : "";
          return `
            <div class="list-item">
              <div style="flex:1;">
                <strong>${escapeHtml(c.provider)}${typeTag}${actTag}</strong>
                <div class="list-sub num">${dStr} • ${c.socStart}% → ${c.socEnd}% • ${c.meterKwh} kWh${rateTxt}${c.note ? ` • ${escapeHtml(c.note)}` : ""}</div>
              </div>
              <strong class="num privacy">${c.isHome ? "บิลบ้าน" : `${Number(c.cost || 0).toLocaleString()} ฿`}</strong>
              <div class="item-actions">
                <button type="button" class="act-btn" data-edit-charge="${origIdx}" title="แก้ไข">✏️</button>
                <button type="button" class="act-btn del" data-del-charge="${origIdx}" title="ลบ">🗑️</button>
              </div>
            </div>
          `;
        }).join("")
      : `<div class="empty">ไม่พบประวัติการชาร์จในตัวกรองนี้</div>`;

    document.querySelectorAll("[data-edit-charge]").forEach((btn) => btn.addEventListener("click", () => editCharge(Number(btn.dataset.editCharge))));
    document.querySelectorAll("[data-del-charge]").forEach((btn) => btn.addEventListener("click", () => deleteCharge(Number(btn.dataset.delCharge))));
  }

  function shareBillSummary() {
    const month = $("billMonth").value || "-";
    const modeLbl = state.billMode === "estimated" ? "(ประมาณการ)" : "(จดจริง)";
    const dist = $("cycleDistKm").textContent;
    const acCost = $("revCarCost").textContent;
    const dcCost = $("revDcCost").textContent;
    const totalEv = $("revTotalEvCost").textContent;
    const homeCost = $("revHomeCost").textContent;
    const perKm = $("evCostPerKm").textContent;
    const badge = $("reconBadge").textContent;
    const text = `สรุปบิล My Q05 รอบ ${month} ${modeLbl}\n• ระยะทาง: ${dist}\n• ค่าชาร์จ AC บ้าน: ${acCost}\n• ค่าชาร์จ DC นอกบ้าน: ${dcCost}\n• รวมค่ารถ: ${totalEv} (${perKm})\n• ค่าไฟบ้านสุทธิ: ${homeCost}\n• สถานะข้อมูล: ${badge}`;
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
    const no = Number($("loanNo").value) || getNextLoanNo();
    const payDate = $("loanPayDate").value || todayISO();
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
    $("loanNo").value = getNextLoanNo();
    $("loanAmount").value = state.settings.loan.monthlyBaht;
    $("loanNote").value = "";
    $("loanSlipFile").value = "";
  }

  function deleteLoan(idx) {
    const l = state.loans[idx];
    if (!l || !confirm(`ลบประวัติงวดที่ ${l.no}?`)) return;
    state.loans.splice(idx, 1);
    syncCollection("loans", state.loans);
    syncLoanDefaults();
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
    $("homeLoanSub").textContent = `เหลือ ${Math.max(0, totalM - paidCount)} งวด`;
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
                <div class="list-sub num">${l.payDate}${l.note ? ` • ${escapeHtml(l.note)}` : ""}</div>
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

  // --- MAINTENANCE + OFFICIAL 11-STEP NEVO Q05 CHECKLIST ---
  function isMilestoneDone(m) {
    return state.maints.some((r) => {
      if (Number(r.milestoneKm) === m.km) return true;
      const isMaintCat = r.categoryId === "Maintenance" || (r.category || "").includes("เช็กระยะ");
      if (!isMaintCat) return false;
      const rOdo = Number(r.odo) || 0;
      return rOdo > 0 && Math.abs(rOdo - m.km) <= 1500;
    });
  }

  function renderServiceSchedule() {
    const sched = CFG.SERVICE_SCHEDULE || [];
    let doneCount = 0;
    let firstUndoneKm = null;

    const html = sched.map((m) => {
      const done = isMilestoneDone(m);
      if (done) doneCount += 1;
      else if (firstUndoneKm === null) firstUndoneKm = m.km;
      const isNext = !done && m.km === firstUndoneKm;
      return `
        <div class="svc-item ${done ? "done" : (isNext ? "next" : "")}">
          <div style="flex:1;">
            <strong class="num">${m.km.toLocaleString()} กม. (${m.months} ด.) ${done ? "✅" : (isNext ? "◀ ถัดไป" : "")}</strong>
            <div class="svc-meta">${m.items}<br/>อะไหล่ ${m.parts.toLocaleString()} + ค่าแรง ${m.labor.toLocaleString()} (${m.frt} ชม.)</div>
          </div>
          <div style="text-align:right;flex-shrink:0;">
            <div class="num" style="font-weight:700;">${m.total.toLocaleString()} ฿</div>
            ${done
              ? `<span class="tag tag-ok" style="margin:3px 0 0;">ทำแล้ว</span>`
              : `<button type="button" class="btn btn-primary btn-xs" style="margin-top:4px;" data-fill-svc="${m.km}">บันทึก</button>`}
          </div>
        </div>
      `;
    }).join("");

    $("svcDoneBadge").textContent = `${doneCount} / ${sched.length}`;
    $("svcScheduleList").innerHTML = html;

    const totalSpent = state.maints.reduce((s, r) => s + (Number(r.cost) || 0), 0);
    $("maintTotalSpent").textContent = `${totalSpent.toLocaleString()} ฿`;

    document.querySelectorAll("[data-fill-svc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const km = Number(btn.dataset.fillSvc);
        const m = sched.find((x) => x.km === km);
        if (!m) return;
        resetMaintForm();
        state.pendingMilestoneKm = km;
        $("maintCategory").value = "Maintenance";
        $("maintCost").value = m.total;
        $("maintOdo").value = Math.max(getLatestOdo(), km);
        $("maintNote").value = `เช็กระยะ ${km.toLocaleString()} กม. • ${m.items}`;
        $("maintFormTitle").textContent = `บันทึกเช็กระยะ ${km.toLocaleString()} กม.`;
        $("maintFormTitle").scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });
  }

  async function saveMaintenance() {
    const catId = $("maintCategory").value;
    const cost = Number($("maintCost").value) || 0;
    const odo = Number($("maintOdo").value) || 0;
    const note = $("maintNote").value.trim();
    const fileInput = $("maintFile");
    const prev = state.editingMaintIdx >= 0 ? state.maints[state.editingMaintIdx] : null;
    let fileUrl = prev ? (prev.fileUrl || "") : "";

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
    const milestoneKm = prev ? (prev.milestoneKm || null) : state.pendingMilestoneKm;
    const item = {
      id: prev ? prev.id : ("mnt_" + Date.now()),
      date: prev ? prev.date : new Date().toISOString(),
      categoryId: catId,
      category: cat ? cat.label : catId,
      cost,
      odo,
      note,
      fileUrl,
      milestoneKm
    };

    if (state.editingMaintIdx >= 0) state.maints[state.editingMaintIdx] = item;
    else state.maints.unshift(item);

    // Auto-advance nextServiceKm to the next undone official milestone
    if (catId === "Maintenance") {
      const nextUndone = (CFG.SERVICE_SCHEDULE || []).find((m) => !isMilestoneDone(m));
      if (nextUndone && nextUndone.km > state.settings.nextServiceKm - 5000) {
        state.settings.nextServiceKm = nextUndone.km;
        localStorage.setItem("q05_next_svc", String(nextUndone.km));
        $("setNextServiceKm").value = nextUndone.km;
        saveSettingsToCloud();
      }
    }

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
    $("maintFormTitle").scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function resetMaintForm() {
    state.editingMaintIdx = -1;
    state.pendingMilestoneKm = null;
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

  function renderMaintHistory() {
    $("maintHistoryList").innerHTML = state.maints.length
      ? state.maints.slice(0, 20).map((m, idx) => `
          <div class="list-item">
            <div style="flex:1;">
              <strong>${escapeHtml(m.category)}</strong>
              <div class="list-sub">${Number(m.odo || 0).toLocaleString()} กม.${m.note ? ` • ${escapeHtml(m.note)}` : ""}</div>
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

    document.querySelectorAll("[data-edit-maint]").forEach((btn) => btn.addEventListener("click", () => editMaint(Number(btn.dataset.editMaint))));
    document.querySelectorAll("[data-del-maint]").forEach((btn) => btn.addEventListener("click", () => deleteMaint(Number(btn.dataset.delMaint))));
  }

  // --- SMART REMINDERS (HOME TAB ONLY) ---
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
        btn: "ดูเช็กระยะ",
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

  // --- CAR VAULT, FUEL, BACKUP/RESTORE ---
  function save12v() {
    const v = Number($("batt12vInput").value);
    if (!v) return;
    localStorage.setItem("q05_12v", String(v));
    $("batt12vStatus").textContent = v < 12.2 ? `⚠️ แรงดัน ${v}V ต่ำกว่าเกณฑ์ ควรตรวจเช็กแบต 12V` : `✅ แรงดัน ${v}V ปกติ`;
  }

  function updateFuelUI() {
    $("homeFuelPrice").textContent = `${state.fuelPrice.toFixed(2)} ฿`;
    if (state.fuelIsLive && state.fuelUpdatedAt) {
      const d = state.fuelUpdatedAt.slice(5, 10).split("-").reverse().join("/");
      $("homeFuelLabel").textContent = `แก๊สโซฮอล์ 95 (อัปเดต ${d})`;
    } else {
      $("homeFuelLabel").textContent = "แก๊สโซฮอล์ 95 (ค่าสำรอง)";
    }
  }

  function loadFuelPrice() {
    if (!state.db) return;
    state.db.ref("global/fuel_price").on("value", (snap) => {
      const val = snap.val();
      if (val && val.gasohol95) {
        state.fuelPrice = Number(val.gasohol95);
        state.fuelUpdatedAt = val.updatedAt || "";
        state.fuelIsLive = true;
        updateFuelUI();
        renderAll();
      }
    });
  }

  function backupJson() {
    const payload = {
      version: CFG.VERSION,
      exportedAt: new Date().toISOString(),
      dash: state.dash,
      dashHistory: state.dashHistory,
      settings: state.settings,
      charges: state.charges,
      bills: state.bills,
      loans: state.loans,
      maintenance: state.maints
    };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    a.download = `my-q05-v7-backup-${todayISO()}.json`;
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
          localStorage.setItem("q05_dash_odo", String(state.dash.odo || 0));
          localStorage.setItem("q05_ev_100", String(state.dash.kwh100 || CFG.EV_KWH_PER_100KM));
          localStorage.setItem("q05_dash_at", state.dash.updatedAt || "");
        }
        if (Array.isArray(data.dashHistory)) state.dashHistory = data.dashHistory;
        if (data.settings) {
          state.settings = { ...state.settings, ...data.settings };
          if (data.settings.loan) state.settings.loan = { ...CFG.DEFAULT_LOAN, ...data.settings.loan };
          const s = state.settings;
          localStorage.setItem("q05_bill_alloc", s.billAllocMode || "avg");
          localStorage.setItem("q05_base_units", String(s.homeBaseUnits || CFG.HOME_BASE_UNITS));
          localStorage.setItem("q05_base_bill", String(s.homeBaseBill || CFG.HOME_BASE_BILL));
          localStorage.setItem("q05_eff_13a", String(s.acEff13a || 85));
          localStorage.setItem("q05_eff_7kw", String(s.acEff7kw || 90));
          localStorage.setItem("q05_ice_kml", String(s.iceKmPerL || CFG.ICE_KM_PER_LITER));
          localStorage.setItem("q05_fallback_fuel", String(s.fallbackFuel || CFG.DEFAULT_FUEL_G95));
          localStorage.setItem("q05_bill_day", String(s.billDay || CFG.DEFAULT_BILL_DAY));
          localStorage.setItem("q05_next_svc", String(s.nextServiceKm || CFG.DEFAULT_NEXT_SERVICE_KM));
          localStorage.setItem("q05_tax_expire", s.taxExpire || "");
          localStorage.setItem("q05_loan_cfg", JSON.stringify(s.loan));
          applyTheme(state.settings.theme);
          syncSettingsInputs();
          saveSettingsToCloud();
        }
        if (Array.isArray(data.charges)) state.charges = data.charges;
        if (Array.isArray(data.bills)) state.bills = data.bills;
        if (Array.isArray(data.loans)) state.loans = data.loans;
        if (Array.isArray(data.maintenance)) state.maints = data.maintenance;

        syncCollection("dashHistory", state.dashHistory);
        syncCollection("charges", state.charges);
        syncCollection("loans", state.loans);
        syncCollection("maintenance", state.maints);
        if (state.isDemo || !state.db) localStorage.setItem("q05_bills", JSON.stringify(state.bills));
        else {
          const obj = {};
          state.bills.forEach((b) => { if (b.month) obj[b.month] = b; });
          state.db.ref(`users/${state.user.uid}/bills`).set(obj);
        }
        if (!state.isDemo && state.db && state.user) {
          state.db.ref(`users/${state.user.uid}/dash`).set(state.dash);
        }
        syncDashInputs();
        syncLoanDefaults();
        syncBillOdoDefaults();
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
      state.dashHistory = JSON.parse(localStorage.getItem("q05_dashHistory") || "[]");
      if (!state.dashHistory.length && state.dash.odo > 0) {
        state.dashHistory = [{ id: "dash_init", date: state.dash.updatedAt || todayISO(), odo: state.dash.odo, kwh100: state.dash.kwh100, note: "ค่าเริ่มต้น" }];
      }
      syncLoanDefaults();
      syncBillOdoDefaults();
      renderAll();
      return;
    }

    state.db.ref(`users/${state.user.uid}/dash`).once("value", (snap) => {
      if (snap.val()) {
        state.dash = { ...state.dash, ...snap.val() };
        if (!state.dashHistory.length && state.dash.odo > 0) {
          state.dashHistory = [{ id: "dash_init", date: (state.dash.updatedAt || todayISO()).slice(0, 10), odo: state.dash.odo, kwh100: state.dash.kwh100, note: "นำเข้าจาก v6" }];
        }
        syncDashInputs();
        syncBillOdoDefaults();
        renderAll();
      }
    });
    state.db.ref(`users/${state.user.uid}/dashHistory`).on("value", (snap) => {
      if (snap.val()) {
        state.dashHistory = Object.values(snap.val()).filter(Boolean).sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.odo - a.odo));
        if (state.dashHistory.length) {
          const latest = state.dashHistory[0];
          state.dash = { odo: latest.odo, kwh100: latest.kwh100, updatedAt: latest.date };
        }
        syncDashInputs();
        syncBillOdoDefaults();
        renderAll();
      }
    });
    state.db.ref(`users/${state.user.uid}/settings`).once("value", (snap) => {
      if (snap.val()) {
        state.settings = { ...state.settings, ...snap.val() };
        if (snap.val().loan) state.settings.loan = { ...CFG.DEFAULT_LOAN, ...snap.val().loan };
        if (!state.fuelIsLive && state.settings.fallbackFuel) state.fuelPrice = state.settings.fallbackFuel;
        applyTheme(state.settings.theme);
        syncSettingsInputs();
        syncLoanDefaults();
        updateFuelUI();
        renderAll();
      }
    });
    state.db.ref(`users/${state.user.uid}/charges`).on("value", (snap) => {
      state.charges = snap.val() ? Object.values(snap.val()).filter(Boolean).sort((a, b) => (b.date || "").localeCompare(a.date || "")) : [];
      renderAll();
    });
    state.db.ref(`users/${state.user.uid}/bills`).on("value", (snap) => {
      state.bills = snap.val() ? Object.values(snap.val()).filter(Boolean).sort((a, b) => a.month.localeCompare(b.month)) : [];
      syncBillOdoDefaults();
      renderAll();
    });
    state.db.ref(`users/${state.user.uid}/loans`).on("value", (snap) => {
      state.loans = snap.val() ? Object.values(snap.val()).filter(Boolean).sort((a, b) => a.no - b.no) : [];
      syncLoanDefaults();
      renderAll();
    });
    state.db.ref(`users/${state.user.uid}/maintenance`).on("value", (snap) => {
      state.maints = snap.val() ? Object.values(snap.val()).filter(Boolean) : [];
      renderAll();
    });
  }

  function renderAll() {
    updateFuelUI();
    renderDashHistory();
    renderAcDcSummary();
    calcReverseBill();
    renderLifetimeStats();
    renderSavingsTrend();
    renderChargeHistory();
    renderLoans();
    renderServiceSchedule();
    renderMaintHistory();
    renderReminders();
  }

  function exportCSV() {
    const header = ["Date", "Mode", "Provider", "Start%", "End%", "NetKwh", "MeterKwh", "CostBaht", "EffectiveRate", "IsActual", "Note"];
    const rows = state.charges.map((c) => [
      (c.date || "").slice(0, 10),
      c.isHome ? "AC" : "DC",
      `"${String(c.provider || "").replace(/"/g, '""')}"`,
      c.socStart ?? "",
      c.socEnd ?? "",
      c.netKwh ?? "",
      c.meterKwh ?? "",
      c.cost ?? 0,
      !c.isHome && c.meterKwh > 0 ? (Number(c.cost || 0) / Number(c.meterKwh)).toFixed(2) : "",
      c.isActual ? "YES" : "NO",
      `"${String(c.note || "").replace(/"/g, '""')}"`
    ]);
    const csv = [header, ...rows].map((r) => r.join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" }));
    a.download = "q05_charges_v7.csv";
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
