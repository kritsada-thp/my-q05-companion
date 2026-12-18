window.APP_CONFIG = {
  APP_NAME: "My Q05",
  ADMIN_EMAILS: [
    "kritsada.do@thailandpost.com",
    "kritsada73.thp@gmail.com"
  ],

  FIREBASE: {
    apiKey: "AIzaSyCyKmU3t-MT2Sh440PJ2nY6v822l-TYsMo",
    authDomain: "my-q05-companion.firebaseapp.com",
    databaseURL: "https://my-q05-companion-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "my-q05-companion",
    storageBucket: "my-q05-companion.firebasestorage.app",
    messagingSenderId: "15599995020",
    appId: "1:15599995020:web:438caa1a0170b6707e93a9",
    measurementId: "G-RSB5FEL5SC"
  },

  GAS_URL: "https://script.google.com/macros/s/AKfycbycgLoAmTdhIrjnXk9MHWy9cThktf6GvapggqsqId5mXrkR_0uxzQlnveSAM3pi5xB5/exec",
  GAS_SECRET: "Q05_v8K9mP2xR7nT4wL6zB3cF5hJ1yD9",

  CAR: {
    name: "Changan NEVO Q05",
    plate: "8ขฒ 42",
    vin: "LS6CME0F4TC977415",
    batteryKwh: 51.9,
    obcKw: 7.0,
    color: "Metallic Grey",
    image: "./assets/nevo-q05-grey.png",
    homeEfficiency: 0.85,
    homeKw: 2.8,
    homeDefaultRate: 4.22,
    eqPreset: "62Hz:+4 | 125Hz:+3 | 250Hz:+1 | 500Hz:-2 | 1k:-1 | 2k:+1 | 4k:+2 | 8k:+3 | 16k:+4"
  },

  HOME_BASE_BILL: 900,
  ICE_KM_PER_LITER: 12,
  EV_KWH_PER_100KM: 16.0,
  DEFAULT_FUEL_G95: 35.50,
  DEFAULT_BILL_DAY: 18,
  DEFAULT_NEXT_SERVICE_KM: 10000,

  DEFAULT_LOAN: {
    bank: "",
    contractNo: "",
    monthlyBaht: 8950,
    totalMonths: 84,
    dueDay: 5
  },

  THEMES: [
    { id: "nevo-dark", name: "NEVO Dark", swatch: "#34d399" },
    { id: "midnight-blue", name: "Midnight Blue", swatch: "#60a5fa" },
    { id: "cyber-volt", name: "Cyber Volt", swatch: "#bef264" },
    { id: "crimson-sport", name: "Crimson Sport", swatch: "#fb7185" },
    { id: "titanium-grey", name: "Titanium Grey", swatch: "#cbd5e1" },
    { id: "aurora-purple", name: "Aurora Purple", swatch: "#c084fc" },
    { id: "ocean-teal", name: "Ocean Teal", swatch: "#2dd4bf" },
    { id: "amber-sunset", name: "Amber Sunset", swatch: "#fbbf24" },
    { id: "emerald-forest", name: "Emerald Forest", swatch: "#10b981" },
    { id: "minimal-light", name: "Minimal Light", swatch: "#f1f5f9" }
  ],

  PROVIDERS: [
    { id: "home_13a", name: "บ้าน • Portable 13A", rate: 4.22, eff: 0.85, kw: 2.8, isHome: true },
    { id: "home_7kw", name: "บ้าน • Wallbox 7kW", rate: 4.22, eff: 0.90, kw: 7.0, isHome: true },
    { id: "pluz", name: "EV Station PluZ", rate: 7.50, eff: 0.93, kw: 45, isHome: false },
    { id: "ea", name: "EA Anywhere", rate: 7.50, eff: 0.93, kw: 45, isHome: false },
    { id: "elexa", name: "EleXA", rate: 7.50, eff: 0.93, kw: 45, isHome: false },
    { id: "pea", name: "PEA VOLTA", rate: 7.20, eff: 0.93, kw: 45, isHome: false },
    { id: "mea", name: "MEA EV", rate: 7.50, eff: 0.93, kw: 45, isHome: false },
    { id: "spark", name: "Spark", rate: 7.50, eff: 0.93, kw: 45, isHome: false },
    { id: "igreen", name: "iGreen+", rate: 7.50, eff: 0.93, kw: 45, isHome: false },
    { id: "altervim", name: "Altervim Super Charge", rate: 7.50, eff: 0.93, kw: 45, isHome: false },
    { id: "onecharge", name: "OneCharge", rate: 7.50, eff: 0.93, kw: 45, isHome: false },
    { id: "tocharge", name: "ToCharge", rate: 7.50, eff: 0.93, kw: 45, isHome: false },
    { id: "evolt", name: "Evolt", rate: 7.50, eff: 0.93, kw: 45, isHome: false },
    { id: "sharge", name: "SHARGE / ReverSharger", rate: 7.50, eff: 0.93, kw: 45, isHome: false },
    { id: "onion", name: "On-ion", rate: 7.50, eff: 0.93, kw: 45, isHome: false },
    { id: "mg", name: "MG Super Charge", rate: 7.00, eff: 0.93, kw: 45, isHome: false },
    { id: "gwm", name: "GWM Charging", rate: 7.00, eff: 0.93, kw: 45, isHome: false }
  ],

  MAINT_CATEGORIES: [
    { id: "Maintenance", label: "เช็กระยะ / ซ่อมบำรุง" },
    { id: "Tires", label: "ยาง / ล้อ" },
    { id: "Battery12V", label: "แบตเตอรี่ 12V" },
    { id: "Wash", label: "ล้างรถ / เคลือบแก้ว" },
    { id: "Tax_Insurance", label: "ภาษี / พ.ร.บ. / ประกัน" },
    { id: "Documents_PDF", label: "เอกสาร PDF" },
    { id: "Warranty", label: "เคลมศูนย์บริการ" }
  ]
};
