const express = require("express");
const path = require("path");
const { GarminConnect } = require("garmin-connect");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "1mb" }));
app.use(express.static(__dirname));

const session = {
  gc: null,
  connected: false,
  email: null,
  lastSyncAt: null,
  training: null,
  error: null,
  authMode: "none", // none | password | token
  tokenLoaded: false,
};

const safeNum = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const get = (obj, pathArr, d = null) => {
  for (const p of pathArr) {
    if (obj && obj[p] !== undefined && obj[p] !== null) return obj[p];
  }
  return d;
};

function paceFrom(distanceM, durationSec) {
  const km = safeNum(distanceM) / 1000;
  if (km <= 0 || safeNum(durationSec) <= 0) return "0:00/km";
  const secPerKm = durationSec / km;
  const mm = Math.floor(secPerKm / 60);
  const ss = Math.round(secPerKm % 60)
    .toString()
    .padStart(2, "0");
  return `${mm}:${ss}/km`;
}

function mapToTrainingProfile(metrics) {
  const ratio = safeNum(metrics.ratio, 0);
  const runningCount = safeNum(metrics.runningActivities7d, 0);

  let status = "maintaining";
  if (ratio >= 1.08 && runningCount >= 3) status = "progressing";
  else if (runningCount === 0) status = "detraining";
  else if (ratio < 0.75) status = "recovering";

  const score = Math.round(Math.max(0, Math.min(100, ratio * 62 + runningCount * 7)));
  return { status, score };
}

function normalizeActivity(a) {
  return {
    id: a?.activityId,
    name: a?.activityName || a?.activityType?.typeKey || "Activity",
    type: a?.activityType?.typeKey || "unknown",
    start: a?.startTimeLocal || a?.startTimeGMT || null,
    durationSec: safeNum(a?.duration || a?.durationInSeconds, 0),
    distanceM: safeNum(a?.distance, 0),
    calories: safeNum(a?.calories || a?.activeKilocalories, 0),
    avgHr: safeNum(a?.averageHR || a?.averageHeartRate, 0),
    maxHr: safeNum(a?.maxHR || a?.maxHeartRate, 0),
  };
}

function buildTrainingData(bundle) {
  const { steps, heartRate, sleepData, hydrationOz, weightLb, activities, runningDetails, countActivities, profile, userSettings, workouts } = bundle;

  const now = new Date();
  const start7 = new Date(now);
  start7.setDate(now.getDate() - 7);

  const normalized = (activities || []).map(normalizeActivity);
  const last7d = normalized.filter((a) => {
    if (!a.start) return false;
    const d = new Date(a.start);
    return d >= start7 && d <= now;
  });

  const running7d = last7d.filter((a) => (a.type || "").toLowerCase().includes("running"));

  const sevenDayLoad = last7d.reduce((acc, a) => acc + a.durationSec / 60 + a.calories * 0.08, 0);
  const goalLoad = Math.max(200, 42 * Math.max(1, running7d.length));
  const ratio = sevenDayLoad / goalLoad;

  const totalRunDistance = running7d.reduce((acc, a) => acc + a.distanceM, 0);
  const totalRunDuration = running7d.reduce((acc, a) => acc + a.durationSec, 0);

  const sleepSeconds = safeNum(get(sleepData, ["dailySleepDTO"], {})?.sleepTimeSeconds, 0);
  const sleepHours = Math.floor(sleepSeconds / 3600);
  const sleepMinutes = Math.floor((sleepSeconds % 3600) / 60);

  const restingHr = safeNum(
    get(heartRate, ["restingHeartRate", "allMetrics", "averageRestingHeartRate"], 0),
    0
  );

  const vo2 = safeNum(
    get(profile, ["vo2MaxValue", "vo2Max", "vO2MaxValue"], null) ||
      get(userSettings, ["vO2MaxValue", "vo2Max", "vo2MaxValue"], 0),
    0
  );

  const latestActivity = normalized[0] || null;
  const latestRunningActivity = running7d[0] || null;

  const metrics = {
    steps: safeNum(steps, 0),
    restingHr,
    vo2,
    hydrationOz: safeNum(hydrationOz, 0),
    weightLb: safeNum(weightLb, 0),
    sleepHours,
    sleepMinutes,

    activities7d: last7d.length,
    runningActivities7d: running7d.length,
    distance7d: Math.round(totalRunDistance),
    avgPace7d: paceFrom(totalRunDistance, totalRunDuration),
    sevenDayLoad: Math.round(sevenDayLoad),
    goalLoad: Math.round(goalLoad),
    ratio,

    latestActivity,
    latestRunningActivity,

    raw: {
      countActivities: countActivities || null,
      workoutsCount: Array.isArray(workouts) ? workouts.length : 0,
      profile: profile || null,
      userSettings: userSettings || null,
      runningDetails: runningDetails || [],
    },
  };

  return {
    ...metrics,
    profile: mapToTrainingProfile(metrics),
  };
}

async function hydrateSessionWithClient(gc, emailHint = null, authMode = "password") {
  session.gc = gc;
  session.connected = true;
  session.authMode = authMode;
  session.tokenLoaded = true;

  try {
    const profile = await gc.getUserProfile().catch(() => null);
    const guessedEmail =
      get(profile, ["emailAddress", "displayName", "userName", "username"], null) || emailHint || "connected-user";
    session.email = guessedEmail;
  } catch {
    session.email = emailHint || "connected-user";
  }

  const training = await fetchTraining();
  session.training = training;
  session.lastSyncAt = new Date().toISOString();
}

function exportSessionTokens() {
  if (!session.gc) return null;

  try {
    const tokens = session.gc.exportToken();
    if (!tokens?.oauth1 || !tokens?.oauth2) return null;
    return tokens;
  } catch {
    return null;
  }
}

function resetSession() {
  session.gc = null;
  session.connected = false;
  session.email = null;
  session.lastSyncAt = null;
  session.training = null;
  session.error = null;
  session.authMode = "none";
  session.tokenLoaded = false;
}

async function fetchTraining() {
  if (!session.gc) throw new Error("Not connected");
  const gc = session.gc;
  const now = new Date();

  const [
    steps,
    heartRate,
    sleepData,
    hydrationOz,
    weightLb,
    activities,
    countActivities,
    profile,
    userSettings,
    workouts,
  ] = await Promise.all([
    gc.getSteps(now).catch(() => 0),
    gc.getHeartRate(now).catch(() => null),
    gc.getSleepData(now).catch(() => null),
    gc.getDailyHydration(now).catch(() => 0),
    gc.getDailyWeightInPounds(now).catch(() => 0),
    gc.getActivities(0, 30).catch(() => []),
    gc.countActivities().catch(() => null),
    gc.getUserProfile().catch(() => null),
    gc.getUserSettings().catch(() => null),
    gc.getWorkouts(0, 25).catch(() => []),
  ]);

  const running = (activities || []).filter((a) => (a?.activityType?.typeKey || "").toLowerCase().includes("running"));
  const runningTop = running.slice(0, 5);

  const runningDetails = await Promise.all(
    runningTop.map(async (a) => {
      try {
        const detail = await gc.getActivity({ activityId: a.activityId });
        return {
          activityId: a.activityId,
          avgRunCadence: safeNum(detail?.averageRunCadence, 0),
          maxRunCadence: safeNum(detail?.maxRunCadence, 0),
          aerobicTrainingEffect: safeNum(detail?.aerobicTrainingEffect, 0),
          anaerobicTrainingEffect: safeNum(detail?.anaerobicTrainingEffect, 0),
          avgPower: safeNum(detail?.avgPower, 0),
          normPower: safeNum(detail?.normPower, 0),
          trainingStressScore: safeNum(detail?.trainingStressScore, 0),
        };
      } catch {
        return null;
      }
    })
  );

  return buildTrainingData({
    steps,
    heartRate,
    sleepData,
    hydrationOz,
    weightLb,
    activities,
    runningDetails: runningDetails.filter(Boolean),
    countActivities,
    profile,
    userSettings,
    workouts,
  });
}

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    connected: session.connected,
    email: session.email,
    lastSyncAt: session.lastSyncAt,
    authMode: session.authMode,
    tokenLoaded: session.tokenLoaded,
  });
});

app.post("/api/garmin/connect", async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ ok: false, error: "Missing email or password" });

  try {
    const gc = new GarminConnect({ username: email, password });
    await gc.login();
    await hydrateSessionWithClient(gc, email, "password");

    return res.json({
      ok: true,
      connected: true,
      email: session.email,
      lastSyncAt: session.lastSyncAt,
      training: session.training,
      authMode: session.authMode,
      tokenExportAvailable: !!exportSessionTokens(),
    });
  } catch (err) {
    resetSession();
    session.error = err?.message || "Garmin login failed";
    return res.status(401).json({ ok: false, error: session.error });
  }
});

app.post("/api/garmin/sync", async (req, res) => {
  if (!session.connected || !session.gc) return res.status(401).json({ ok: false, error: "Not connected to Garmin" });

  try {
    const training = await fetchTraining();
    session.training = training;
    session.lastSyncAt = new Date().toISOString();
    return res.json({ ok: true, training, lastSyncAt: session.lastSyncAt });
  } catch (err) {
    session.error = err?.message || "Sync failed";
    return res.status(500).json({ ok: false, error: session.error });
  }
});

app.post("/api/garmin/disconnect", (req, res) => {
  resetSession();
  res.json({ ok: true });
});

app.get("/api/garmin/token/status", (req, res) => {
  const tokens = exportSessionTokens();
  res.json({
    ok: true,
    hasLiveSession: !!session.gc,
    hasExportableToken: !!tokens,
    authMode: session.authMode,
  });
});

app.get("/api/garmin/token/export", (req, res) => {
  const tokens = exportSessionTokens();
  if (!tokens) return res.status(404).json({ ok: false, error: "No active token to export" });

  return res.json({
    ok: true,
    authMode: session.authMode,
    tokens,
    note: "Store these securely. They allow reconnect without password.",
  });
});

app.post("/api/garmin/token/import", async (req, res) => {
  const { oauth1, oauth2 } = req.body || {};
  if (!oauth1 || !oauth2) {
    return res.status(400).json({ ok: false, error: "Missing oauth1/oauth2 token payload" });
  }

  try {
    const gc = new GarminConnect({ username: "placeholder", password: "placeholder" });
    gc.loadToken(oauth1, oauth2);

    // Validate by making an authenticated request.
    await gc.getUserProfile();
    await hydrateSessionWithClient(gc, null, "token");

    return res.json({
      ok: true,
      connected: true,
      email: session.email,
      authMode: session.authMode,
      lastSyncAt: session.lastSyncAt,
      training: session.training,
    });
  } catch (err) {
    resetSession();
    session.error = err?.message || "Token import failed";
    return res.status(401).json({ ok: false, error: session.error });
  }
});

app.get("/api/training", (req, res) => {
  if (!session.connected || !session.training) return res.status(404).json({ ok: false, error: "No training data yet" });

  res.json({
    ok: true,
    connected: true,
    email: session.email,
    lastSyncAt: session.lastSyncAt,
    training: session.training,
  });
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, () => {
  console.log(`Pixel Runner Pet running at http://localhost:${PORT}`);
});
