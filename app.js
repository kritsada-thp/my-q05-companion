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
    chargeMode: "home", // "home" | "dc"
    fuelPrice: CFG.DEFAULT_FUEL_G95,
    charges: [],
    maints: [],
    lastPrimaryValue: 0
  };

  function init() {
    populateStatic();
    bindEvents();
    initFirebase();
    calcCharge();
    calcTrip();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  function populateStatic() {
    const c = CFG.CAR;
    $("carTitle").textContent = c.name;
    $("carSub").textContent = `${c.plate} • ${c.color} • OBC ${c.obcKw}kW`;
    $("infoPlate").textContent = c.plate;
    $("infoVin").textContent = c.vin;
    $("homeFuelPrice").textContent = `${state.fuelPrice.toFixed(2)} ฿`;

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
  }

  function bindEvents() {
    $("btnGoogleLogin").addEventListener("click", loginGoogle);
    $("btnDemoLogin").addEventListener("click", enterDemoMode);
    $("btnLogout").addEventListener("click", logout);
    $("btnPrivacy").addEventListener("click", () => {
      document.querySelectorAll(".privacy").forEach((el) => el.classList.toggle("blur"));
    });

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll(".shortcut-card").forEach((card) => {
      card.addEventListener("click", () => {
        if (card.dataset.mode) setChargeMode(card.dataset.mode);
        switchTab(card.dataset.goto);
      });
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

    ["billBaht", "billUnits"].forEach((id) => $(id).addEventListener("input", calcReverseBill));
    $("btnExportCsv").addEventListener("click", exportCSV);

    ["tripDist", "tripSoc", "tripSpeed"].forEach((id) => $(id).addEventListener("input", calcTrip));

    $("btnSaveMaint").addEventListener("click", saveMaintenance);
    $("btnCopyVin").addEventListener("click", () => navigator.clipboard.writeText(CFG.CAR.vin));
    $("btnSave12v").addEventListener("click", save12v);
  }

  function initFirebase() {
    if (!window.firebase || !CFG.FIREBASE.apiKey) return;
    firebase.initializeApp(CFG.FIREBASE);
    state.db = firebase.database();

    firebase.auth().getRedirectResult().catch((err) => {
      if (err && err.message) console.warn(err.message);
    });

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
  if (!window.firebase || !firebase.apps.length) {
    alert("ไม่พบการตั้งค่า Firebase");
    return;
  }
  const provider = new firebase.auth.GoogleAuthProvider();
  try {
    // ในโหมด PWA มือถือ Popup จะรักษา Session ได้ดีกว่า Redirect
    await firebase.auth().signInWithPopup(provider);
  } catch (err) {
    // กรณีเบราว์เซอร์บล็อก Popup ค่อยสลับไปใช้ Redirect
    if (err.code === "auth/popup-blocked" || err.code === "auth/operation-not-supported-in-this-environment") {
      firebase.auth().signInWithRedirect(provider);
    } else {
      alert("ล็อกอินไม่สำเร็จ: " + err.message);
    }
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

  function calcCharge() {
    const start = Math.min(100, Math.max(0, Number($("socStart").value) || 0));
    const end = Math.min(100, Math.max(0, Number($("socEnd").value) || 0));
    const diff = Math.max(0, end - start);

    // Update Live Gauge Bar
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
    persist("charges", item);
    renderAll();
    switchTab("bill");
  }

  function calcReverseBill() {
    const acUnits = state.charges.filter((c) => c.isHome).reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const dcUnits = state.charges.filter((c) => !c.isHome).reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const dcCost = state.charges.filter((c) => !c.isHome).reduce((s, c) => s + (Number(c.cost) || 0), 0);

    $("sumAcUnits").textContent = `${acUnits.toFixed(2)} kWh`;
    $("sumDcUnits").textContent = `${dcUnits.toFixed(2)} kWh`;
    $("homeAcKwh").textContent = `${acUnits.toFixed(1)} kWh`;

    const estKm = (acUnits + dcUnits) * 6.2;
    const iceCost = (estKm / CFG.ICE_KM_PER_LITER) * state.fuelPrice;
    const evCostEst = (acUnits * CFG.CAR.homeDefaultRate) + dcCost;
    $("homeSaved").textContent = `${Math.max(0, Math.round(iceCost - evCostEst)).toLocaleString()} ฿`;

    const billBaht = Number($("billBaht").value) || 0;
    const billUnits = Number($("billUnits").value) || 0;

    if (billBaht > 0 && billUnits > 0) {
      const avg = billBaht / billUnits;
      const carCost = acUnits * avg;
      const homeUnits = Math.max(0, billUnits - acUnits);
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
      $("netHomeUnits").textContent = `${homeUnits.toFixed(2)} kWh`;
      $("diffFromBase").textContent = `${diff >= 0 ? "+" : ""}${diff.toFixed(2)} ฿`;
    }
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
      date: new Date().toISOString(),
      category: cat ? cat.label : catId,
      cost,
      odo,
      note,
      fileUrl
    };
    state.maints.unshift(item);
    persist("maintenance", item);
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

  function persist(node, item) {
    if (state.isDemo || !state.db) {
      localStorage.setItem(`q05_${node}`, JSON.stringify(node === "charges" ? state.charges : state.maints));
      return;
    }
    state.db.ref(`users/${state.user.uid}/${node}`).push(item);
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
      renderAll();
      return;
    }

    state.db.ref(`users/${state.user.uid}/charges`).on("value", (snap) => {
      state.charges = snap.val() ? Object.values(snap.val()).reverse() : [];
      renderAll();
    });
    state.db.ref(`users/${state.user.uid}/maintenance`).on("value", (snap) => {
      state.maints = snap.val() ? Object.values(snap.val()).reverse() : [];
      renderAll();
    });
  }

  function renderAll() {
    calcReverseBill();
    $("chargeHistoryList").innerHTML = state.charges.length
      ? state.charges.slice(0, 12).map((c) => `
          <div class="list-item">
            <div>
              <strong>${c.provider}</strong>
              <div class="list-sub num">${c.socStart}% → ${c.socEnd}% • ${c.meterKwh} kWh</div>
            </div>
            <strong class="num privacy">${c.isHome ? "บิลบ้าน" : `${c.cost} ฿`}</strong>
          </div>
        `).join("")
      : `<div class="empty">ยังไม่มีประวัติการชาร์จ</div>`;

    $("maintHistoryList").innerHTML = state.maints.length
      ? state.maints.slice(0, 12).map((m) => `
          <div class="list-item">
            <div>
              <strong>${m.category}</strong>
              <div class="list-sub">${m.odo.toLocaleString()} กม.${m.note ? ` • ${m.note}` : ""}</div>
            </div>
            <div style="text-align:right;">
              <strong class="num privacy">${m.cost.toLocaleString()} ฿</strong>
              ${m.fileUrl ? `<div><a class="list-link" href="${m.fileUrl}" target="_blank" rel="noopener">เปิดไฟล์</a></div>` : ""}
            </div>
          </div>
        `).join("")
      : `<div class="empty">ยังไม่มีรายการบำรุงรักษา</div>`;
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
