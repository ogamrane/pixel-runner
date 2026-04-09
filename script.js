const STORAGE_KEY = "pixel_runner_pet_v3";
const TICK_MS = 1000;

const clamp = (v, min = 0, max = 100) => Math.max(min, Math.min(max, v));
const n = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

const el = {
  hungerBar: document.getElementById("hungerBar"),
  happinessBar: document.getElementById("happinessBar"),
  energyBar: document.getElementById("energyBar"),
  hygieneBar: document.getElementById("hygieneBar"),
  healthBar: document.getElementById("healthBar"),
  hungerVal: document.getElementById("hungerVal"),
  happinessVal: document.getElementById("happinessVal"),
  energyVal: document.getElementById("energyVal"),
  hygieneVal: document.getElementById("hygieneVal"),
  healthVal: document.getElementById("healthVal"),
  ageVal: document.getElementById("ageVal"),
  speech: document.getElementById("speech"),
  sleepBtn: document.getElementById("sleepBtn"),
  resetBtn: document.getElementById("resetBtn"),
  canvas: document.getElementById("petCanvas"),

  fuelBtn: document.getElementById("fuelBtn"),
  easyRunBtn: document.getElementById("easyRunBtn"),
  intervalBtn: document.getElementById("intervalBtn"),
  longRunBtn: document.getElementById("longRunBtn"),
  recoveryBtn: document.getElementById("recoveryBtn"),

  connectBtn: document.getElementById("connectBtn"),
  syncBtn: document.getElementById("syncBtn"),
  disconnectBtn: document.getElementById("disconnectBtn"),
  garminEmail: document.getElementById("garminEmail"),
  garminPassword: document.getElementById("garminPassword"),
  connectionStatus: document.getElementById("connectionStatus"),

  trainState: document.getElementById("trainState"),
  trainScore: document.getElementById("trainScore"),
  trainLoad: document.getElementById("trainLoad"),
  trainRuns: document.getElementById("trainRuns"),
  trainDist: document.getElementById("trainDist"),
  trainPace: document.getElementById("trainPace"),
  trainSteps: document.getElementById("trainSteps"),
  trainSleep: document.getElementById("trainSleep"),
  trainHydration: document.getElementById("trainHydration"),
  trainWeight: document.getElementById("trainWeight"),
  trainRhr: document.getElementById("trainRhr"),
  trainVo2: document.getElementById("trainVo2"),
  trainLast: document.getElementById("trainLast"),
};

const ctx = el.canvas.getContext("2d");

const createNewPet = () => ({
  hunger: 82,
  happiness: 76,
  energy: 74,
  hygiene: 80,
  health: 88,
  bornAt: Date.now(),
  lastUpdated: Date.now(),
  sleeping: false,
  alive: true,
  message: "Runner pet ready. Sync Garmin and let's train!",
  trainingStatus: "unknown",
  trainingScore: 0,
  lastTrainingSync: null,
});

let pet = loadPet();
let animFrame = 0;
let lastRenderMood = "idle";
let trainingData = null;
let garminConnected = false;
let garminAuthMode = "none";

function loadPet() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createNewPet();
    return { ...createNewPet(), ...JSON.parse(raw) };
  } catch {
    return createNewPet();
  }
}

function savePet() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(pet));
}

function setMessage(text) {
  pet.message = text;
  el.speech.textContent = text;
}

function ageMinutes() {
  return Math.floor((Date.now() - pet.bornAt) / 60000);
}

function paceFrom(distanceM, durationSec) {
  const km = n(distanceM) / 1000;
  if (km <= 0 || n(durationSec) <= 0) return "0:00/km";
  const secPerKm = durationSec / km;
  const min = Math.floor(secPerKm / 60);
  const sec = Math.round(secPerKm % 60)
    .toString()
    .padStart(2, "0");
  return `${min}:${sec}/km`;
}

function applyDecay(secondsElapsed) {
  if (!pet.alive) return;
  const dt = Math.max(0, secondsElapsed);

  let fuelDecay = pet.sleeping ? 0.28 : 0.62;
  let moraleDecay = pet.sleeping ? 0.08 : 0.36;
  let legsDecay = pet.sleeping ? 0.16 : 0.48;
  let energyDelta = pet.sleeping ? +1.25 : -0.58;

  if (pet.trainingStatus === "progressing") {
    moraleDecay *= 0.7;
    energyDelta += 0.2;
  } else if (pet.trainingStatus === "recovering") {
    legsDecay *= 1.12;
    energyDelta -= 0.12;
  } else if (pet.trainingStatus === "detraining") {
    moraleDecay *= 1.3;
    energyDelta -= 0.3;
  }

  pet.hunger = clamp(pet.hunger - fuelDecay * dt);
  pet.happiness = clamp(pet.happiness - moraleDecay * dt);
  pet.hygiene = clamp(pet.hygiene - legsDecay * dt);
  pet.energy = clamp(pet.energy + energyDelta * dt);

  const weakStats = [pet.hunger, pet.happiness, pet.energy, pet.hygiene].filter((s) => s < 25).length;
  const strongStats = [pet.hunger, pet.happiness, pet.energy, pet.hygiene].filter((s) => s > 75).length;

  pet.health -= weakStats * 0.95 * dt;
  if (strongStats >= 3) pet.health += 0.32 * dt;
  if (pet.hygiene < 15) pet.health -= 0.65 * dt;
  if (pet.trainingStatus === "progressing") pet.health += 0.08 * dt;
  if (pet.trainingStatus === "detraining") pet.health -= 0.13 * dt;

  pet.health = clamp(pet.health);

  if (pet.health <= 0) {
    pet.alive = false;
    pet.sleeping = false;
    setMessage("Runner pet retired... Press NEW PET.");
  }
}

function mood() {
  if (!pet.alive) return "dead";
  if (pet.sleeping) return "sleep";
  if (pet.health < 28 || pet.hygiene < 20) return "sick";
  if (pet.trainingStatus === "progressing" && pet.energy > 45) return "run";
  if (pet.happiness > 74 && pet.energy > 38) return "happy";
  if (pet.energy < 24) return "tired";
  return "idle";
}

function actionFuel() {
  if (!pet.alive) return;
  pet.hunger = clamp(pet.hunger + 22);
  pet.energy = clamp(pet.energy + 10);
  pet.health = clamp(pet.health + 3);
  setMessage("Carbs loaded. Ready to run!");
}

function actionEasyRun() {
  if (!pet.alive) return;
  if (pet.energy < 18) return setMessage("Too tired for a run. Recover first.");
  pet.happiness = clamp(pet.happiness + 12);
  pet.energy = clamp(pet.energy - 12);
  pet.hunger = clamp(pet.hunger - 9);
  pet.hygiene = clamp(pet.hygiene - 7);
  pet.health = clamp(pet.health + 5);
  setMessage("Easy run done. Nice aerobic work.");
}

function actionIntervals() {
  if (!pet.alive) return;
  if (pet.energy < 35) return setMessage("Need more energy before intervals.");
  pet.happiness = clamp(pet.happiness + 16);
  pet.energy = clamp(pet.energy - 24);
  pet.hunger = clamp(pet.hunger - 16);
  pet.hygiene = clamp(pet.hygiene - 15);
  pet.health = clamp(pet.health + 6);
  setMessage("Speed session complete! Fast feet ⚡");
}

function actionLongRun() {
  if (!pet.alive) return;
  if (pet.energy < 42) return setMessage("Long run needs more rest + fuel.");
  pet.happiness = clamp(pet.happiness + 19);
  pet.energy = clamp(pet.energy - 29);
  pet.hunger = clamp(pet.hunger - 24);
  pet.hygiene = clamp(pet.hygiene - 18);
  pet.health = clamp(pet.health + 7);
  setMessage("Long run complete. Endurance boosted!");
}

function actionRecovery() {
  if (!pet.alive) return;
  pet.hygiene = clamp(pet.hygiene + 18);
  pet.energy = clamp(pet.energy + 12);
  pet.health = clamp(pet.health + 10);
  pet.happiness = clamp(pet.happiness + 4);
  setMessage("Recovery protocol: mobility + hydration.");
}

function actionSleepToggle() {
  if (!pet.alive) return;
  pet.sleeping = !pet.sleeping;
  setMessage(pet.sleeping ? "Sleeping for adaptation..." : "Awake and laced up.");
}

function drawPixel(x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 1, 1);
}

function drawRunner(currentMood) {
  ctx.clearRect(0, 0, 32, 32);

  const phase = animFrame % 6;
  const y = currentMood === "run" ? 7 : 8;

  // moving track + lane marks
  for (let x = 0; x < 32; x++) {
    const c = x % 2 ? "#171a35" : "#1c2143";
    drawPixel(x, 25, c);
    drawPixel(x, 26, c);
  }
  for (let i = 0; i < 32; i += 4) {
    drawPixel((i + phase) % 32, 26, "#7a73a3");
    drawPixel((i + phase + 1) % 32, 26, "#7a73a3");
  }

  const skin = "#ffd7b0";
  const shirt = pet.trainingStatus === "progressing" ? "#5effcb" : "#68bcff";
  const short = "#20203a";
  const shoe = pet.trainingStatus === "progressing" ? "#ffe08f" : "#ffcb6b";
  const hair = "#3a2530";
  const outline = "#0c0c12";

  // speed trail
  if (currentMood === "run") {
    drawPixel(5 + (phase % 2), y + 8, "#a4fff0");
    drawPixel(4 + (phase % 2), y + 9, "#7aeedb");
    drawPixel(3 + (phase % 2), y + 10, "#4cc9ff");
  }

  // head + hair band
  for (let py = 0; py < 4; py++) {
    for (let px = 0; px < 4; px++) drawPixel(10 + px, y + py, skin);
  }
  drawPixel(10, y, hair);
  drawPixel(11, y, hair);
  drawPixel(12, y, "#ff6ea9");
  drawPixel(13, y, "#ff6ea9");

  // torso / bib
  for (let py = 0; py < 5; py++) {
    for (let px = 0; px < 5; px++) drawPixel(11 + px, y + 4 + py, shirt);
  }
  drawPixel(12, y + 6, "#fff");
  drawPixel(13, y + 6, "#fff");

  // shorts
  for (let py = 0; py < 2; py++) {
    for (let px = 0; px < 5; px++) drawPixel(11 + px, y + 9 + py, short);
  }

  // arms (swing cycle)
  if (phase < 3) {
    drawPixel(10, y + 6, skin);
    drawPixel(9, y + 7, skin);
    drawPixel(16, y + 5, skin);
    drawPixel(17, y + 4, skin);
  } else {
    drawPixel(10, y + 5, skin);
    drawPixel(9, y + 4, skin);
    drawPixel(16, y + 6, skin);
    drawPixel(17, y + 7, skin);
  }

  // legs + stride variation
  const strideA = phase === 0 || phase === 3;
  const strideB = phase === 1 || phase === 4;

  if (strideA) {
    drawPixel(12, y + 11, skin);
    drawPixel(11, y + 12, skin);
    drawPixel(10, y + 13, skin);
    drawPixel(15, y + 11, skin);
    drawPixel(16, y + 12, skin);
    drawPixel(17, y + 13, skin);
    drawPixel(9, y + 14, shoe);
    drawPixel(10, y + 14, shoe);
    drawPixel(17, y + 14, shoe);
    drawPixel(18, y + 14, shoe);
  } else if (strideB) {
    drawPixel(12, y + 11, skin);
    drawPixel(12, y + 12, skin);
    drawPixel(11, y + 13, skin);
    drawPixel(15, y + 11, skin);
    drawPixel(15, y + 12, skin);
    drawPixel(16, y + 13, skin);
    drawPixel(10, y + 14, shoe);
    drawPixel(11, y + 14, shoe);
    drawPixel(16, y + 14, shoe);
    drawPixel(17, y + 14, shoe);
  } else {
    drawPixel(12, y + 11, skin);
    drawPixel(13, y + 12, skin);
    drawPixel(14, y + 13, skin);
    drawPixel(15, y + 11, skin);
    drawPixel(14, y + 12, skin);
    drawPixel(13, y + 13, skin);
    drawPixel(14, y + 14, shoe);
    drawPixel(15, y + 14, shoe);
  }

  // face expression
  if (currentMood === "sleep") {
    drawPixel(11, y + 1, "#8aa1d0");
    drawPixel(13, y + 1, "#8aa1d0");
    drawPixel(12, y + 2, "#8aa1d0");
    drawPixel(21, y + 1, "#9fbbff"); // z
  } else if (currentMood === "dead") {
    drawPixel(11, y + 1, "#785f77");
    drawPixel(13, y + 1, "#785f77");
    drawPixel(12, y + 2, "#785f77");
  } else {
    drawPixel(11, y + 1, "#111");
    drawPixel(13, y + 1, "#111");
    drawPixel(12, y + 2, currentMood === "happy" || currentMood === "run" ? "#111" : "#6d4f3a");
    if (currentMood === "run" || currentMood === "sick") {
      drawPixel(14, y + 1, "#9dd7ff"); // sweat drop
    }
  }

  // outline accents
  [
    [10, y],
    [13, y],
    [11, y + 10],
    [15, y + 10],
    [10, y + 4],
    [16, y + 8],
  ].forEach(([px, py]) => drawPixel(px, py, outline));

  if (currentMood === "run") {
    drawPixel(23, 8 + (phase % 2), "#ffe08f");
    drawPixel(24, 9 + (phase % 2), "#ffe08f");
    drawPixel(25, 10 + (phase % 2), "#ffe08f");
  }
}

function renderTrainingPanel() {
  const t = trainingData;

  if (!t) {
    el.trainState.textContent = "unknown";
    el.trainScore.textContent = String(pet.trainingScore || 0);
    el.trainLoad.textContent = "0/0";
    el.trainRuns.textContent = "0";
    el.trainDist.textContent = "0 km";
    el.trainPace.textContent = "0:00/km";
    el.trainSteps.textContent = "0";
    el.trainSleep.textContent = "0h 0m";
    el.trainHydration.textContent = "0 oz";
    el.trainWeight.textContent = "0 lb";
    el.trainRhr.textContent = "0";
    el.trainVo2.textContent = "0";
    el.trainLast.textContent = "none";
    return;
  }

  el.trainState.textContent = t.profile?.status || "unknown";
  el.trainScore.textContent = String(t.profile?.score ?? 0);
  el.trainLoad.textContent = `${n(t.sevenDayLoad, 0)}/${n(t.goalLoad, 0)}`;
  el.trainRuns.textContent = String(n(t.runningActivities7d, t.activities7d || 0));
  el.trainDist.textContent = `${(n(t.distance7d, 0) / 1000).toFixed(1)} km`;
  el.trainPace.textContent = t.avgPace7d || "0:00/km";
  el.trainSteps.textContent = String(n(t.steps, 0));
  el.trainSleep.textContent = `${n(t.sleepHours, 0)}h ${n(t.sleepMinutes, 0)}m`;
  el.trainHydration.textContent = `${n(t.hydrationOz, 0)} oz`;
  el.trainWeight.textContent = `${n(t.weightLb, 0).toFixed(1)} lb`;
  el.trainRhr.textContent = String(n(t.restingHr, 0));
  el.trainVo2.textContent = String(n(t.vo2, 0));

  if (t.latestRunningActivity || t.latestActivity) {
    const a = t.latestRunningActivity || t.latestActivity;
    const mins = Math.round(n(a.durationSec, 0) / 60);
    el.trainLast.textContent = `${a.name || a.type || "run"} (${mins}m)`;
  } else {
    el.trainLast.textContent = "none";
  }
}

function renderConnectionStatus(text, ok = false) {
  el.connectionStatus.textContent = `Status: ${text}`;
  el.connectionStatus.style.color = ok ? "#9cffce" : "#ff9fbc";
}

function render() {
  const m = mood();
  lastRenderMood = m;

  [
    ["hunger", el.hungerBar, el.hungerVal],
    ["happiness", el.happinessBar, el.happinessVal],
    ["energy", el.energyBar, el.energyVal],
    ["hygiene", el.hygieneBar, el.hygieneVal],
    ["health", el.healthBar, el.healthVal],
  ].forEach(([k, bar, lbl]) => {
    const v = Math.round(pet[k]);
    bar.style.width = `${v}%`;
    lbl.textContent = String(v);
  });

  el.ageVal.textContent = `${ageMinutes()}m`;
  el.sleepBtn.textContent = pet.sleeping ? "Wake" : "Sleep";

  const disabled = !pet.alive;
  [el.fuelBtn, el.easyRunBtn, el.intervalBtn, el.longRunBtn, el.recoveryBtn, el.sleepBtn].forEach((b) => {
    b.disabled = disabled;
  });

  el.syncBtn.disabled = !garminConnected;
  el.speech.textContent = pet.message;

  renderTrainingPanel();
  drawRunner(m);
}

function tick() {
  const now = Date.now();
  const elapsed = (now - pet.lastUpdated) / 1000;
  applyDecay(elapsed);
  pet.lastUpdated = now;
  animFrame = (animFrame + 1) % 4;

  if (pet.alive) {
    const m = mood();
    if (m !== lastRenderMood) {
      if (m === "sick") setMessage("Legs are heavy... recovery needed.");
      else if (m === "run") setMessage("In the zone! Keep building.");
      else if (m === "tired") setMessage("Low battery. Sleep + fuel.");
      else if (m === "idle") setMessage("Ready for today's run.");
    }
  }

  render();
  savePet();
}

function resetPet() {
  pet = createNewPet();
  setMessage("A new runner pet laced up!");
  render();
  savePet();
}

function adaptPetFromTraining(training) {
  trainingData = training;
  const status = training?.profile?.status || "unknown";
  const score = n(training?.profile?.score, 0);
  const runCount = n(training?.runningActivities7d, 0);

  pet.trainingStatus = status;
  pet.trainingScore = score;
  pet.lastTrainingSync = Date.now();

  if (status === "progressing") {
    pet.happiness = clamp(pet.happiness + 14);
    pet.energy = clamp(pet.energy + 8);
    pet.health = clamp(pet.health + 8);
    setMessage(`Great block! ${runCount} runs this week. I'm getting stronger.`);
  } else if (status === "recovering") {
    pet.energy = clamp(pet.energy - 3);
    pet.hygiene = clamp(pet.hygiene - 2);
    pet.health = clamp(pet.health + 5);
    setMessage("Recovery week detected. Adaptation in progress.");
  } else if (status === "detraining") {
    pet.happiness = clamp(pet.happiness - 10);
    pet.energy = clamp(pet.energy - 8);
    pet.health = clamp(pet.health - 6);
    setMessage("Let's get back to consistent running.");
  } else {
    setMessage("Training synced. Keep moving.");
  }

  savePet();
  render();
}

async function api(path, method = "GET", body = null) {
  const res = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : null,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(data.error || `Request failed: ${res.status}`);
  return data;
}

async function loadExistingTraining() {
  try {
    const health = await api("/api/health");
    garminConnected = !!health.connected;

    garminAuthMode = health.authMode || "none";

    if (garminConnected) {
      renderConnectionStatus(`connected as ${health.email} (${garminAuthMode})`, true);
      const payload = await api("/api/training");
      adaptPetFromTraining(payload.training);
    } else {
      renderConnectionStatus("offline");
    }
  } catch {
    garminConnected = false;
    renderConnectionStatus("backend unreachable");
  }
}

async function connectGarmin() {
  const email = el.garminEmail.value.trim();
  const password = el.garminPassword.value;
  if (!email || !password) return renderConnectionStatus("enter Garmin email and password");

  el.connectBtn.disabled = true;
  renderConnectionStatus("connecting...");
  try {
    const payload = await api("/api/garmin/connect", "POST", { email, password });
    garminConnected = true;
    garminAuthMode = payload.authMode || "password";
    renderConnectionStatus(`connected as ${payload.email} (${garminAuthMode})`, true);
    adaptPetFromTraining(payload.training);
    el.garminPassword.value = "";
  } catch (err) {
    garminConnected = false;
    renderConnectionStatus(`error: ${err.message}`);
  } finally {
    el.connectBtn.disabled = false;
    render();
  }
}

async function syncGarmin() {
  if (!garminConnected) return renderConnectionStatus("not connected");

  el.syncBtn.disabled = true;
  renderConnectionStatus("syncing...");
  try {
    const payload = await api("/api/garmin/sync", "POST");
    adaptPetFromTraining(payload.training);
    renderConnectionStatus(`synced (${garminAuthMode}) ${new Date(payload.lastSyncAt).toLocaleString()}`, true);
  } catch (err) {
    renderConnectionStatus(`sync failed: ${err.message}`);
  } finally {
    el.syncBtn.disabled = false;
    render();
  }
}

async function disconnectGarmin() {
  try {
    await api("/api/garmin/disconnect", "POST");
  } catch {
    // ignore
  }

  garminConnected = false;
  garminAuthMode = "none";
  trainingData = null;
  pet.trainingStatus = "unknown";
  pet.trainingScore = 0;
  renderConnectionStatus("offline");
  setMessage("Garmin disconnected. Manual training mode enabled.");
  savePet();
  render();
}

function init() {
  const now = Date.now();
  applyDecay((now - pet.lastUpdated) / 1000);
  pet.lastUpdated = now;

  el.fuelBtn.addEventListener("click", () => {
    actionFuel();
    render();
    savePet();
  });

  el.easyRunBtn.addEventListener("click", () => {
    actionEasyRun();
    render();
    savePet();
  });

  el.intervalBtn.addEventListener("click", () => {
    actionIntervals();
    render();
    savePet();
  });

  el.longRunBtn.addEventListener("click", () => {
    actionLongRun();
    render();
    savePet();
  });

  el.recoveryBtn.addEventListener("click", () => {
    actionRecovery();
    render();
    savePet();
  });

  el.sleepBtn.addEventListener("click", () => {
    actionSleepToggle();
    render();
    savePet();
  });

  el.resetBtn.addEventListener("click", () => {
    if (confirm("Start over with a new runner pet?")) resetPet();
  });

  el.connectBtn.addEventListener("click", connectGarmin);
  el.syncBtn.addEventListener("click", syncGarmin);
  el.disconnectBtn.addEventListener("click", disconnectGarmin);

  render();
  savePet();
  loadExistingTraining();
  setInterval(tick, TICK_MS);
}

init();
