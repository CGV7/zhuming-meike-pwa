/* 濯铭美客多助手 PWA：离线缓存注册、发布版本检查与安全切换。
 * 本文件由构建脚本注入当前 BUILD_ID / VERSION。
 */
(function () {
  "use strict";

  var BUILD_ID = "pwa-43d17aafd097";
  var VERSION = "1.0.0";
  var SW_URL = "./sw.js";
  var state = { job: null };
  var registrationPromise = null;
  var registrationError = null;
  var warmWaiters = [];
  var toastTimer = null;

  function now() {
    return new Date().toISOString();
  }

  function envelope() {
    return JSON.stringify({ ok: true, job: state.job });
  }

  function patchRunning(id, patch) {
    if (!state.job || state.job.jobId !== id || state.job.status !== "running") return;
    Object.keys(patch).forEach(function (key) {
      state.job[key] = patch[key];
    });
  }

  function fail(id, message) {
    if (!state.job || state.job.jobId !== id || state.job.status !== "running") return;
    state.job.status = "error";
    state.job.stage = "error";
    state.job.error = message;
    state.job.message = message;
    state.job.finishedAt = now();
  }

  function delay(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function getRegistration() {
    if (!registrationPromise) {
      try {
        registrationPromise = navigator.serviceWorker.register(SW_URL, {
          scope: "./",
          updateViaCache: "none",
        }).catch(function (error) {
          registrationError = error;
          registrationPromise = null;
          throw error;
        });
      } catch (error) {
        registrationError = error;
        return Promise.reject(error);
      }
    }
    return registrationPromise;
  }

  async function fetchPublishedVersion() {
    var url = new URL("version.json", document.baseURI);
    url.searchParams.set("_", String(Date.now()));
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 15000) : null;
    try {
      var response = await fetch(url.href, {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
        signal: controller ? controller.signal : undefined,
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      var data = await response.json();
      if (!data || typeof data.buildId !== "string" || !data.buildId) {
        throw new Error("invalid version manifest");
      }
      return data;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function waitForInstalled(worker, id) {
    return new Promise(function (resolve, reject) {
      var timer = null;
      function cleanup() {
        if (timer) clearTimeout(timer);
        worker.removeEventListener("statechange", onState);
      }
      function onState() {
        if (worker.state === "installed" || worker.state === "activated") {
          cleanup();
          resolve(worker);
        } else if (worker.state === "redundant") {
          cleanup();
          reject(new Error("新版本离线缓存安装失败"));
        }
      }
      worker.addEventListener("statechange", onState);
      timer = setTimeout(function () {
        cleanup();
        reject(new Error("新版本离线内容下载超时，请连接稳定的 Wi-Fi 后重试"));
      }, 300000);
      if (worker.state === "installed" || worker.state === "activated") onState();
      else if (worker.state === "redundant") onState();
    });
  }

  async function activateNewWorker(registration, newWorker) {
    var previousController = navigator.serviceWorker.controller;
    if (!newWorker) newWorker = registration.waiting;
    if (!newWorker) throw new Error("新版本尚未准备完成，请稍后再次检查");
    await new Promise(function (resolve, reject) {
      var finished = false;
      var timer = setTimeout(function () {
        if (finished) return;
        finished = true;
        navigator.serviceWorker.removeEventListener("controllerchange", onController);
        reject(new Error("切换新版本超时，请关闭并重新打开主屏幕应用后再试"));
      }, 20000);
      function onController() {
        if (finished) return;
        if (navigator.serviceWorker.controller && navigator.serviceWorker.controller !== previousController) {
          finished = true;
          clearTimeout(timer);
          navigator.serviceWorker.removeEventListener("controllerchange", onController);
          resolve();
        }
      }
      navigator.serviceWorker.addEventListener("controllerchange", onController);
      newWorker.postMessage({ type: "SKIP_WAITING" });
      onController();
    });
  }

  async function findUpdateWorker(registration) {
    for (var attempt = 0; attempt < 100; attempt++) {
      if (registration.installing || registration.waiting) return registration.installing || registration.waiting;
      await delay(100);
    }
    return null;
  }

  function removeWarmWaiter(waiter) {
    if (waiter.timer) clearTimeout(waiter.timer);
    var index = warmWaiters.indexOf(waiter);
    if (index !== -1) warmWaiters.splice(index, 1);
  }

  function requestWarmCache(timeoutMs) {
    return new Promise(function (resolve, reject) {
      var waiter = { resolve: resolve, reject: reject, timer: null };
      function arm() {
        if (waiter.timer) clearTimeout(waiter.timer);
        waiter.timer = setTimeout(function () {
          removeWarmWaiter(waiter);
          reject(new Error("离线图片缓存等待超时"));
        }, timeoutMs || 900000);
      }
      waiter.resolve = function () {
        removeWarmWaiter(waiter);
        resolve();
      };
      waiter.reject = function (error) {
        removeWarmWaiter(waiter);
        reject(error);
      };
      warmWaiters.push(waiter);
      arm();
      navigator.serviceWorker.ready
        .then(function () {
          var worker = navigator.serviceWorker.controller;
          if (!worker) {
            return new Promise(function (done) {
              navigator.serviceWorker.addEventListener("controllerchange", function onReady() {
                navigator.serviceWorker.removeEventListener("controllerchange", onReady);
                done();
              });
            });
          }
        })
        .then(function () {
          if (warmWaiters.indexOf(waiter) === -1) return;
          navigator.serviceWorker.controller.postMessage({ type: "WARM_CACHE", buildId: BUILD_ID });
        })
        .catch(function (error) {
          if (waiter.timer) waiter.reject(error);
        });
    });
  }

  function onWarmProgress(data) {
    warmWaiters.slice().forEach(function (waiter) {
      clearTimeout(waiter.timer);
      waiter.timer = setTimeout(function () {
        removeWarmWaiter(waiter);
        waiter.reject(new Error("离线图片缓存等待超时"));
      }, 900000);
    });
    var totalFiles = Number(data.total) || 1;
    var doneFiles = Number(data.done) || 0;
    if (state.job && state.job.status === "running" && state.job.stage === "download") {
      var percent = 20 + Math.min(72, Math.floor((doneFiles / totalFiles) * 72));
      patchRunning(state.job.jobId, {
        percent: percent,
        message: "正在缓存新版本离线图片 " + doneFiles + "/" + totalFiles + "…",
      });
    } else if (warmWaiters.length) {
      toast("正在准备离线图片 " + doneFiles + "/" + totalFiles + "…", true);
    }
  }

  function onWarmDone(data) {
    document.documentElement.setAttribute("data-pwa-offline", "ready");
    var waiters = warmWaiters.splice(0, warmWaiters.length);
    waiters.forEach(function (waiter) { waiter.resolve(); });
    if (!state.job || state.job.status !== "running") {
      toast("离线内容已缓存完成，可以断网使用", false);
    }
  }

  function onWarmError(data) {
    document.documentElement.setAttribute("data-pwa-offline", "partial");
    var error = new Error(data.message || "仍有离线图片尚未缓存");
    var waiters = warmWaiters.splice(0, warmWaiters.length);
    waiters.forEach(function (waiter) { waiter.reject(error); });
    if (!state.job || state.job.status !== "running") {
      toast("离线文字已就绪，部分图片尚未缓存；保持联网后重新打开可继续", false);
    }
  }

  async function performCheck(id, started) {
    var registration = await getRegistration();
    if (!registration.active) {
      patchRunning(id, { percent: 8, message: "正在完成首次离线缓存，请保持联网…" });
      await navigator.serviceWorker.ready;
    }
    patchRunning(id, { stage: "check", percent: 12, message: "正在检查已发布的新版本…" });
    var remote;
    try {
      remote = await fetchPublishedVersion();
    } catch (error) {
      fail(
        id,
        "无法检查更新，请确认手机已联网后重试。已缓存的离线内容仍可正常阅读，不会受影响。"
      );
      return;
    }
    if ((state.job && state.job.jobId !== id) || state.job.status !== "running") return;
    var total = window.__ML_KB__ && Array.isArray(window.__ML_KB__.articles) ? window.__ML_KB__.articles.length : 0;
    if (remote.buildId === BUILD_ID) {
      state.job.status = "up_to_date";
      state.job.stage = "done";
      state.job.percent = 100;
      state.job.message = "已是最新版本";
      state.job.finishedAt = now();
      state.job.result = {
        status: "up_to_date",
        pwaMode: true,
        version: VERSION,
        buildId: BUILD_ID,
        total: total,
        checkedAt: now(),
        elapsedSeconds: Math.max(0.1, Math.round((Date.now() - started) / 100) / 10),
      };
      return;
    }

    patchRunning(id, {
      stage: "download",
      percent: 16,
      targetBuildId: remote.buildId,
      message: "发现新版本 v" + (remote.version || "") + "，正在下载离线内容…",
    });
    try {
      await registration.update();
      var worker = await findUpdateWorker(registration);
      if (!worker) throw new Error("未找到可安装的新版本，请稍后再试");
      await waitForInstalled(worker, id);
      patchRunning(id, {
        stage: "download",
        percent: 24,
        message: "新版本应用已下载完成，正在切换…",
      });
      await activateNewWorker(registration, worker);
    } catch (error) {
      fail(
        id,
        "下载或切换新版本失败，可能是网络中断或手机存储空间不足。旧版本离线内容没有被替换，请稍后重试。"
      );
      return;
    }
    patchRunning(id, {
      stage: "download",
      percent: 24,
      message: "新版本已切换，正在准备离线图片…",
    });
    try {
      await requestWarmCache(900000);
    } catch (error) {
      fail(
        id,
        "新版本已接管，但仍有部分离线图片尚未缓存。请保持联网稍后重新打开或再次检查更新，已缓存的文字与图片不受影响。"
      );
      return;
    }
    if (!state.job || state.job.jobId !== id || state.job.status !== "running") return;
    state.job.status = "synced";
    state.job.stage = "done";
    state.job.percent = 100;
    state.job.message = "更新完成";
    state.job.finishedAt = now();
    state.job.result = {
      status: "synced",
      pwaUpdate: true,
      pwaMode: true,
      version: remote.version || VERSION,
      buildId: remote.buildId,
      previousVersion: VERSION,
      previousBuildId: BUILD_ID,
      total: total,
      added: 0,
      updated: 1,
      removed: 0,
      checkedAt: now(),
      elapsedSeconds: Math.max(0.1, Math.round((Date.now() - started) / 100) / 10),
    };
  }

  function startSyncCheck() {
    if (state.job && state.job.status === "running") return envelope();
    if (!("serviceWorker" in navigator)) {
      // 返回错误状态，由 app.js 继续使用既有错误面板渲染。
      state.job = {
        jobId: "pwa-unsupported",
        status: "error",
        pwaMode: true,
        error: "此浏览器不支持离线应用功能。请使用 iPhone 的 Safari 或新版 Chrome 打开 HTTPS 地址。",
        message: "此浏览器不支持离线应用功能。请使用 iPhone 的 Safari 或新版 Chrome 打开 HTTPS 地址。",
        finishedAt: now(),
        result: {},
      };
      return envelope();
    }
    var started = Date.now();
    var id = "pwa-" + started + "-" + Math.random().toString(16).slice(2, 8);
    state.job = {
      jobId: id,
      status: "running",
      stage: "check",
      percent: 4,
      message: "正在连接更新服务…",
      startedAt: now(),
      pwaMode: true,
    };
    performCheck(id, started).catch(function () {
      fail(id, "检查更新时遇到意外问题，旧版本离线内容没有被替换，请稍后重试。");
    });
    return envelope();
  }

  function toast(text, persistent) {
    try {
      var box = document.getElementById("pwaCacheToast");
      if (!box) {
        box = document.createElement("div");
        box.id = "pwaCacheToast";
        box.setAttribute("role", "status");
        box.style.cssText =
          "position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom,0px));z-index:600;" +
          "transform:translateX(-50%);max-width:calc(100vw - 32px);padding:11px 16px;border-radius:12px;" +
          "border:1px solid rgba(100,226,168,.28);background:#12241f;color:#c8f7e4;font-size:12.5px;" +
          "line-height:1.6;text-align:center;box-shadow:0 16px 44px rgba(0,0,0,.45);pointer-events:none";
        document.body.appendChild(box);
      }
      box.textContent = text;
      if (toastTimer) clearTimeout(toastTimer);
      if (!persistent) {
        toastTimer = setTimeout(function () {
          var existing = document.getElementById("pwaCacheToast");
          if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
        }, 5200);
      }
    } catch (error) {
      /* 可忽略：仅提示离线缓存已就绪 */
    }
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", function (event) {
      var data = event.data;
      if (!data) return;
      var expectedBuild =
        state.job && state.job.status === "running" && state.job.targetBuildId ? state.job.targetBuildId : BUILD_ID;
      if (data.buildId && data.buildId !== expectedBuild) return;
      if (data.type === "PWA_WARM_PROGRESS") {
        if (warmWaiters.length) onWarmProgress(data);
      } else if (data.type === "PWA_WARM_DONE") {
        onWarmDone(data);
      } else if (data.type === "PWA_WARM_ERROR") {
        onWarmError(data);
      }
    });
    getRegistration().catch(function () {});
    navigator.serviceWorker.ready
      .then(async function () {
        document.documentElement.setAttribute("data-pwa-offline", "warming");
        try {
          if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
        } catch (error) {
          /* 忽略：安装到主屏幕后通常已有持久存储。 */
        }
        if (!state.job || state.job.status !== "running") toast("正在准备离线图片，请保持联网…", true);
        try {
          await requestWarmCache(900000);
        } catch (error) {
          /* 部分图片缓存失败时仍可离线阅读文字和已缓存图片；下次打开会接着补齐。 */
        }
      })
      .catch(function () {});
  }

  window.MeikePWA = {
    version: VERSION,
    buildId: BUILD_ID,
    getSyncStatus: envelope,
    startSyncCheck: startSyncCheck,
    getRegistration: getRegistration,
  };
})();
