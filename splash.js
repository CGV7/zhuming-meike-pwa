/* 启动动画：暗场、徽标浮起、标题逐字显影；只在真正启动页面时播放。 */
(function () {
  "use strict";

  var splash = document.getElementById("splash");
  if (!splash) return;
  var root = document.documentElement;
  var skipOnce = false;

  // 同步成功后的自动刷新不算重新启动，不重复播放动画。
  try {
    skipOnce = sessionStorage.getItem("ml-kb-skip-splash-once") === "1";
    if (skipOnce) sessionStorage.removeItem("ml-kb-skip-splash-once");
  } catch (error) {
    /* 极少数隐私模式不允许 sessionStorage 时，仍按正常启动处理 */
  }
  var reduceMotion = Boolean(
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  if (skipOnce || reduceMotion) {
    if (splash.parentNode) splash.parentNode.removeChild(splash);
    return;
  }

  var name = document.getElementById("splName");
  if (name) {
    var text = name.textContent.trim();
    name.textContent = "";
    Array.from(text).forEach(function (character, index) {
      var span = document.createElement("span");
      span.style.setProperty("--i", String(index));
      span.textContent = character;
      name.appendChild(span);
    });
  }

  root.style.overflow = "hidden";
  window.setTimeout(function () {
    splash.classList.add("spl-hide");
    root.style.overflow = "";
    window.setTimeout(function () {
      if (splash.parentNode) splash.parentNode.removeChild(splash);
    }, 800);
  }, 3250);
})();
