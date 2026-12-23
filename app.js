/* global window, document, localStorage */
(function () {
  "use strict";

  var KB = window.__ML_KB__;
  var $ = function (selector, root) {
    return (root || document).querySelector(selector);
  };
  var $$ = function (selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  };

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  var ICONS = {
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    arrowLeft: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
    external:
      '<path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5 16 12l-6 3.5v-7Z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    guide:
      '<path d="M12 6.5C10.7 5.2 8.9 4.5 7 4.5H3v14h4c1.9 0 3.7.7 5 2 1.3-1.3 3.1-2 5-2h4v-14h-4c-1.9 0-3.7.7-5 2Z"/><path d="M12 6.5v14"/>',
    platform:
      '<path d="M3 10v4a1 1 0 0 0 1 1h2l4 4V5L6 9H4a1 1 0 0 0-1 1Z"/><path d="M14 8a5 5 0 0 1 0 8M17 5a9 9 0 0 1 0 14"/>',
    insight:
      '<path d="M4 17 10 11l4 4 6-8"/><path d="M15 7h5v5"/>',
    map:
      '<circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="6" r="2.4"/><circle cx="18" cy="18" r="2.4"/><path d="M8.2 11.1 15.7 7M8.2 12.9l7.5 4"/>',
  };

  function ico(name) {
    return (
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      (ICONS[name] || "") +
      "</svg>"
    );
  }

  function fatal(message) {
    var view = $("#view");
    if (!view) return;
    view.innerHTML =
      '<section class="view"><div class="empty-state"><span class="empty-icon">' +
      ico("search") +
      '</span><h2>离线知识库暂时无法加载</h2><p>' +
      esc(message) +
      "</p></div></section>";
  }

  if (
    !KB ||
    !Array.isArray(KB.articles) ||
    !Array.isArray(KB.modules) ||
    !KB.meta
  ) {
    fatal("没有找到知识库数据文件 data/kb-data.js。请确认整个文件夹完整解压，并保持 index.html 与 data 目录在同一级。");
    return;
  }

  var MODULE_MAP = {};
  var CATEGORY_MAP = {};
  var ARTICLE_MAP = {};
  KB.modules.forEach(function (module) {
    MODULE_MAP[module.id] = module;
    (module.categories || []).forEach(function (category) {
      CATEGORY_MAP[category.id] = { category: category, module: module };
    });
  });
  KB.articles.forEach(function (article) {
    ARTICLE_MAP[article.id] = article;
    article._title = String(article.title || "").toLowerCase();
    article._summary = String(article.summary || "").toLowerCase();
    article._body = String(article.searchText || "").toLowerCase();
    article._hay = [
      article.title,
      article.summary,
      article.categoryName,
      MODULE_MAP[article.moduleId] ? MODULE_MAP[article.moduleId].name : "",
      article.searchText,
    ]
      .join("\n")
      .toLowerCase();
  });

  var state = {
    route: null,
    fontScale: loadFontScale(),
    lastFocusBeforeLightbox: null,
  };

  function loadFontScale() {
    try {
      var raw = parseFloat(localStorage.getItem("ml-kb-font-scale"));
      if (isFinite(raw) && raw >= 0.9 && raw <= 1.2) return raw;
    } catch (error) {
      /* file:// origins may not allow localStorage in some browsers */
    }
    return 1;
  }

  function saveFontScale(value) {
    try {
      localStorage.setItem("ml-kb-font-scale", String(value));
    } catch (error) {
      /* ignore */
    }
  }

  function applyFontScale() {
    document.documentElement.style.setProperty("--article-scale", String(state.fontScale));
    $$(".font-btn").forEach(function (button) {
      var dir = button.getAttribute("data-font");
      var next = state.fontScale + (dir === "inc" ? 0.05 : -0.05);
      button.disabled = next < 0.895 || next > 1.205;
    });
  }

  function accentStyle(module) {
    return "--accent:" + module.accent + ";--accent-rgb:" + module.accentRgb;
  }

  function accentStyleForArticle(article) {
    var module = MODULE_MAP[article.moduleId];
    return module ? accentStyle(module) : "";
  }

  function num(value) {
    var n = Number(value || 0);
    try {
      return n.toLocaleString("zh-CN");
    } catch (error) {
      return String(n);
    }
  }

  function prettyDate(value) {
    return String(value || "").replace(/-/g, ".");
  }

  function moduleHash(moduleId, categoryId, sort) {
    var params = [];
    if (categoryId) params.push("cat=" + encodeURIComponent(categoryId));
    if (sort && sort !== "latest") params.push("sort=" + encodeURIComponent(sort));
    return "#/module/" + encodeURIComponent(moduleId) + (params.length ? "?" + params.join("&") : "");
  }

  function searchHash(query, moduleId) {
    var params = ["q=" + encodeURIComponent(query || "")];
    if (moduleId && moduleId !== "all") params.push("module=" + encodeURIComponent(moduleId));
    return "#/search?" + params.join("&");
  }

  function articleHash(id) {
    return "#/article/" + encodeURIComponent(id);
  }

  function parseRoute() {
    var raw = (location.hash || "").replace(/^#\/?/, "");
    if (!raw) return { name: "home" };
    var queryIndex = raw.indexOf("?");
    var pathPart = queryIndex === -1 ? raw : raw.slice(0, queryIndex);
    var queryPart = queryIndex === -1 ? "" : raw.slice(queryIndex + 1);
    var params = {};
    try {
      new URLSearchParams(queryPart).forEach(function (value, key) {
        params[key] = value;
      });
    } catch (error) {
      /* ignore malformed query strings */
    }
    var parts = pathPart.split("/").filter(Boolean).map(function (part) {
      try {
        return decodeURIComponent(part);
      } catch (error) {
        return part;
      }
    });

    if (parts[0] === "module" && parts[1] && MODULE_MAP[parts[1]]) {
      var module = MODULE_MAP[parts[1]];
      var cat = params.cat && CATEGORY_MAP[params.cat] && CATEGORY_MAP[params.cat].module.id === module.id
        ? params.cat
        : null;
      var sort = ["latest", "title"].indexOf(params.sort) !== -1 ? params.sort : "latest";
      return { name: "module", moduleId: module.id, cat: cat, sort: sort };
    }
    if (parts[0] === "article") {
      return { name: "article", id: parts[1] || "" };
    }
    if (parts[0] === "search") {
      return {
        name: "search",
        q: params.q || "",
        module: MODULE_MAP[params.module] ? params.module : "all",
      };
    }
    return { name: "home" };
  }

  function sortArticles(list, sort) {
    var result = list.slice();
    if (sort === "title") {
      result.sort(function (a, b) {
        return String(a.title || "").localeCompare(String(b.title || ""), "zh-CN");
      });
    } else {
      result.sort(function (a, b) {
        return String(b.dateTime || "").localeCompare(String(a.dateTime || ""));
      });
    }
    return result;
  }

  function tokenize(query) {
    var seen = {};
    return String(query || "")
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(function (token) {
        if (!token || seen[token]) return false;
        seen[token] = true;
        return true;
      });
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function highlight(text, tokens) {
    var safe = String(text == null ? "" : text);
    if (!tokens.length) return esc(safe);
    var ordered = tokens.slice().sort(function (a, b) {
      return b.length - a.length;
    });
    var re = new RegExp(ordered.map(escapeRegExp).join("|"), "gi");
    var out = "";
    var last = 0;
    var match;
    while ((match = re.exec(safe))) {
      if (match.index > last) out += esc(safe.slice(last, match.index));
      out += "<mark>" + esc(match[0]) + "</mark>";
      last = match.index + match[0].length;
      if (match.index === re.lastIndex) re.lastIndex += 1;
    }
    out += esc(safe.slice(last));
    return out;
  }

  function countOccurrences(haystack, needle) {
    if (!needle) return 0;
    var count = 0;
    var index = 0;
    while ((index = haystack.indexOf(needle, index)) !== -1) {
      count += 1;
      index += needle.length;
    }
    return count;
  }

  function makeSnippet(article, tokens) {
    var text = String(article.searchText || "");
    var lower = text.toLowerCase();
    var index = -1;
    tokens.forEach(function (token) {
      var found = lower.indexOf(token);
      if (found !== -1 && (index === -1 || found < index)) index = found;
    });
    if (index === -1) return article.summary || "";
    var start = Math.max(0, index - 52);
    var end = Math.min(text.length, index + 138);
    return (
      (start > 0 ? "…" : "") +
      text.slice(start, end).replace(/\s+/g, " ").trim() +
      (end < text.length ? "…" : "")
    );
  }

  function searchArticles(query, restrictedModule, tokens) {
    var terms = tokens || tokenize(query);
    if (!terms.length) return [];
    var results = [];
    KB.articles.forEach(function (article) {
      if (restrictedModule && restrictedModule !== "all" && article.moduleId !== restrictedModule) return;
      var matched = terms.every(function (token) {
        return article._hay.indexOf(token) !== -1;
      });
      if (!matched) return;
      var title = article._title;
      var summary = article._summary;
      var category = (article.categoryName + " " + (MODULE_MAP[article.moduleId] ? MODULE_MAP[article.moduleId].name : "")).toLowerCase();
      var score = 0;
      terms.forEach(function (token) {
        score += countOccurrences(title, token) * 120;
        score += countOccurrences(summary, token) * 30;
        score += countOccurrences(category, token) * 15;
        score += Math.min(countOccurrences(article._body, token), 80) * 2;
        if (title.indexOf(token) === 0) score += 50;
      });
      var recency = Date.parse(article.dateTime || "") || 0;
      score += recency / 1e15;
      results.push({
        article: article,
        score: score,
        snippet: makeSnippet(article, terms),
      });
    });
    results.sort(function (a, b) {
      return b.score - a.score || String(b.article.dateTime).localeCompare(String(a.article.dateTime));
    });
    return results;
  }

  function footerHtml() {
    var stats = KB.meta.stats || {};
    return (
      '<footer class="site-footer">' +
      '<img class="footer-mark" src="assets/brand/zhuoming-logo.jpg" alt="" width="28" height="28" aria-hidden="true">' +
      "<div>" +
      "<p>内容整理自 <a href=\"" +
      esc(KB.meta.source) +
      '" target="_blank" rel="noopener noreferrer">美客多中国官网 · 卖家大学</a>，版权归美客多（Mercado Libre）所有，仅供离线学习与内部参考。</p>' +
      '<p class="footer-meta">离线构建 ' +
      esc(KB.meta.generatedDate) +
      " · " +
      num(stats.articles) +
      " 篇文章 · " +
      num(stats.categories) +
      " 个分类" +
      "</p>" +
      "</div>" +
      "</footer>"
    );
  }

  function articleCard(article) {
    var module = MODULE_MAP[article.moduleId];
    if (!module) return "";
    var cover = article.cover
      ? '<img src="' + esc(article.cover) + '" alt="" loading="lazy" decoding="async">'
      : '<span class="cover-placeholder" aria-hidden="true">' + esc(String(module.name).slice(0, 2)) + "</span>";
    return (
      '<article class="article-card" style="' +
      accentStyle(module) +
      '">' +
      '<a class="article-card-link" href="' +
      articleHash(article.id) +
      '" aria-label="阅读：' +
      esc(article.title) +
      '">' +
      '<div class="card-cover">' +
      cover +
      '<span class="card-cat">' +
      esc(article.categoryName) +
      "</span>" +
      "</div>" +
      '<div class="card-body">' +
      '<div class="card-meta"><time datetime="' +
      esc(article.date) +
      '">' +
      prettyDate(article.date) +
      "</time></div>" +
      "<h3>" +
      esc(article.title) +
      "</h3>" +
      '<p class="card-summary">' +
      esc(article.summary) +
      "</p>" +
      '<div class="card-foot">' +
      '<span class="card-more">阅读全文' +
      ico("arrow") +
      "</span>" +
      "</div>" +
      "</div>" +
      "</a>" +
      "</article>"
    );
  }

  function mapModuleHtml(module) {
    var categories = module.categories || [];
    return (
      '<div class="map-branch" style="' +
      accentStyle(module) +
      '">' +
      '<a class="map-module" href="#/module/' +
      encodeURIComponent(module.id) +
      '" data-map-node="module-' +
      esc(module.id) +
      '">' +
      '<span class="map-module-icon">' +
      ico(module.icon) +
      "</span>" +
      '<span class="map-module-copy"><strong>' +
      esc(module.name) +
      "</strong><span>" +
      num(module.articleCount) +
      " 篇 · " +
      num(module.categoryCount) +
      " 个分类</span></span>" +
      '<span class="map-module-arrow">' +
      ico("arrow") +
      "</span>" +
      "</a>" +
      '<div class="map-cat-group">' +
      categories
        .map(function (category) {
          return (
            '<a class="map-cat" href="' +
            moduleHash(module.id, category.id) +
            '" data-map-node="cat-' +
            esc(category.id) +
            '"><span class="map-cat-name">' +
            esc(category.name) +
            '</span><span class="map-cat-count">' +
            num(category.count) +
            "</span></a>"
          );
        })
        .join("") +
      "</div>" +
      "</div>"
    );
  }

  function mindMapHtml() {
    var stats = KB.meta.stats || {};
    return (
      '<div class="mind-map" id="mindMap">' +
      '<svg class="map-links" id="mapLinks" aria-hidden="true"></svg>' +
      '<div class="map-root" data-map-node="root">' +
      '<img class="map-root-mark" src="assets/brand/zhuoming-logo.jpg" alt="" width="38" height="38" aria-hidden="true">' +
      "<strong>美客多卖家大学</strong>" +
      "<span>" +
      num(stats.articles) +
      " 篇文章 · " +
      num(stats.modules) +
      " 大模块</span>" +
      "</div>" +
      '<div class="map-branches">' +
      KB.modules.map(mapModuleHtml).join("") +
      "</div>" +
      "</div>"
    );
  }

  function heroHtml() {
    var stats = KB.meta.stats || {};
    return (
      '<section class="hero">' +
      '<span class="hero-kicker">MERCADO LIBRE · SELLER UNIVERSITY</span>' +
      '<h1>美客多卖家大学 <span class="hero-title-accent">离线知识库</span></h1>' +
      '<p class="hero-lead">把平台动态、运营课堂与选品洞察，按分类整理成一座可搜索的离线知识库。所有正文和图片都保存在本地，不联网也能阅读。</p>' +
      '<div class="hero-chips">' +
      '<span class="hero-chip"><span class="chip-dot"></span><strong>' +
      num(stats.articles) +
      "</strong> 篇文章</span>" +
      '<span class="hero-chip"><span class="chip-dot"></span><strong>' +
      num(stats.categories) +
      "</strong> 个分类</span>" +
      '<span class="hero-chip"><span class="chip-dot"></span><strong>' +
      num(stats.modules) +
      "</strong> 大模块</span>" +
      "</div>" +
      "</section>"
    );
  }

  function homeView() {
    var latest = sortArticles(KB.articles, "latest").slice(0, 6);
    return (
      '<section class="view home-view">' +
      heroHtml() +
      '<section class="panel map-panel" aria-labelledby="mapTitle">' +
      '<div class="section-head">' +
      '<div><span class="eyebrow">KNOWLEDGE MAP</span><h2 id="mapTitle">知识地图</h2></div>' +
      '<p class="section-hint">从中心主题出发，点击任意模块或分类节点，直接进入对应内容。</p>' +
      "</div>" +
      '<div class="mind-map-wrap">' +
      mindMapHtml() +
      "</div>" +
      "</section>" +
      '<section class="home-section" aria-labelledby="recentTitle">' +
      '<div class="section-head">' +
      '<div><span class="eyebrow">LATEST UPDATES</span><h2 id="recentTitle">最近更新</h2></div>' +
      '<p class="section-hint">按发布时间排序，最近更新的 6 篇内容。</p>' +
      "</div>" +
      '<div class="article-grid">' +
      latest.map(articleCard).join("") +
      "</div>" +
      "</section>" +
      footerHtml() +
      "</section>"
    );
  }

  function moduleView(route) {
    var module = MODULE_MAP[route.moduleId];
    var category = route.cat ? CATEGORY_MAP[route.cat] : null;
    var list = KB.articles.filter(function (article) {
      return (
        article.moduleId === module.id &&
        (!route.cat || article.categoryId === route.cat)
      );
    });
    list = sortArticles(list, route.sort);

    var pillHtml = [
      '<a class="filter-pill' +
        (route.cat ? "" : " is-active") +
        '" href="' +
        moduleHash(module.id, null, route.sort) +
        '">全部 <span>' +
        num(module.articleCount) +
        "</span></a>",
    ].concat(
      (module.categories || []).map(function (cat) {
        return (
          '<a class="filter-pill' +
          (route.cat === cat.id ? " is-active" : "") +
          '" href="' +
          moduleHash(module.id, cat.id, route.sort) +
          '">' +
          esc(cat.name) +
          " <span>" +
          num(cat.count) +
          "</span></a>"
        );
      })
    ).join("");

    var selected = {};
    ["latest", "title"].forEach(function (value) {
      selected[value] = route.sort === value ? " selected" : "";
    });

    var content = list.length
      ? '<div class="article-grid">' + list.map(articleCard).join("") + "</div>"
      : '<div class="empty-state"><span class="empty-icon">' +
        ico("search") +
        '</span><h2>这个分类下暂时没有内容</h2><p>可以切换到其他分类，或回到知识地图浏览全部模块。</p><div class="empty-actions"><a class="btn btn-primary" href="#/home">返回知识地图</a></div></div>';

    return (
      '<section class="view module-view" style="' +
      accentStyle(module) +
      '">' +
      '<nav class="breadcrumb" aria-label="面包屑"><a href="#/home">知识总览</a><span class="sep">/</span><span class="current">' +
      esc(module.name) +
      "</span>" +
      (category ? '<span class="sep">/</span><span class="current">' + esc(category.category.name) + "</span>" : "") +
      "</nav>" +
      '<header class="module-header">' +
      '<span class="module-header-icon">' +
      ico(module.icon) +
      "</span>" +
      '<div class="module-header-copy"><span class="eyebrow">KNOWLEDGE MODULE</span><h1>' +
      esc(module.name) +
      '</h1><p class="module-desc">' +
      esc(module.description) +
      '</p><div class="module-stats"><span>' +
      num(module.articleCount) +
      " 篇内容</span><span>" +
      num(module.categoryCount) +
      " 个分类</span><span>最近更新 " +
      prettyDate(module.updatedAt) +
      "</span></div></div>" +
      "</header>" +
      '<div class="module-controls">' +
      '<div class="category-pills" aria-label="分类筛选">' +
      pillHtml +
      "</div>" +
      '<label class="sort-control"><span>排序</span><span class="select-wrap"><select data-sort aria-label="排序方式">' +
      '<option value="latest"' +
      selected.latest +
      ">最新发布</option>" +
      '<option value="title"' +
      selected.title +
      ">标题排序</option>" +
      "</select></span></label>" +
      "</div>" +
      '<div class="list-info"><span>共 <strong>' +
      num(list.length) +
      "</strong> 篇</span><span class=\"sep\">·</span><span>当前分类：<strong class=\"accent-text\">" +
      esc(route.cat ? (category ? category.category.name : "") : "全部内容") +
      "</strong></span></div>" +
      content +
      footerHtml() +
      "</section>"
    );
  }

  function relatedCard(article) {
    var module = MODULE_MAP[article.moduleId];
    if (!module) return "";
    var thumb = article.cover
      ? '<img src="' + esc(article.cover) + '" alt="" loading="lazy" decoding="async">'
      : "";
    return (
      '<a class="related-card" href="' +
      articleHash(article.id) +
      '">' +
      '<span class="related-thumb">' +
      thumb +
      "</span>" +
      '<span class="related-copy"><span>' +
      esc(article.categoryName) +
      "</span><strong>" +
      esc(article.title) +
      "</strong></span>" +
      "</a>"
    );
  }

  function articleView(route) {
    var article = ARTICLE_MAP[route.id];
    if (!article) {
      return notFoundView("没有找到这篇文章", "链接可能已经失效，或者这篇文章不在当前离线库中。", "#/home", "返回知识地图");
    }
    var module = MODULE_MAP[article.moduleId];
    if (!module) {
      return notFoundView("文章分类缺失", "知识库数据中找不到这篇文章所属的模块。", "#/home", "返回知识地图");
    }

    var backHref = moduleHash(module.id, article.categoryId);
    var badges =
      '<a class="badge badge-accent" href="#/module/' +
      encodeURIComponent(module.id) +
      '">' +
      ico(module.icon) +
      esc(module.name) +
      "</a>" +
      '<a class="badge" href="' +
      moduleHash(module.id, article.categoryId) +
      '">' +
      esc(article.categoryName) +
      "</a>";

    var meta =
      '<div class="article-meta">' +
      "<span>" +
      ico("calendar") +
      '<time datetime="' +
      esc(article.date) +
      '">' +
      prettyDate(article.date) +
      "</time></span>" +
      "</div>";

    var cover = article.cover
      ? '<figure class="article-cover"><img src="' +
        esc(article.cover) +
        '" alt="' +
        esc(article.title) +
        ' 的封面图" loading="eager" decoding="async"></figure>'
      : "";

    var toc = "";
    if (Array.isArray(article.toc) && article.toc.length >= 3) {
      toc =
        '<details class="article-toc" open><summary>本文目录 · ' +
        article.toc.length +
        ' 节</summary><div class="toc-grid">' +
        article.toc
          .map(function (item, index) {
            return (
              '<button type="button" class="toc-link' +
              (item.level === 3 ? " toc-level-3" : "") +
              '" data-toc-target="' +
              esc(item.id) +
              '"><span class="toc-index">' +
              String(index + 1).padStart(2, "0") +
              "</span><span>" +
              esc(item.title) +
              "</span></button>"
            );
          })
          .join("") +
        "</div></details>";
    }

    var attachments = "";
    if (Array.isArray(article.attachments) && article.attachments.length) {
      attachments =
        '<section class="article-attachments" aria-labelledby="attachmentsTitle"><h2 id="attachmentsTitle">' +
        ico("file") +
        "附件下载</h2><ul class=\"attachment-list\">" +
        article.attachments
          .map(function (att) {
            return (
              '<li><a class="attachment-link" href="' +
              esc(att.href) +
              '" download><span class="attachment-icon">' +
              ico("file") +
              '</span><span class="attachment-copy"><span class="attachment-title">' +
              esc(att.title) +
              '</span><span class="attachment-meta">' +
              esc(att.type || "文件") +
              (att.sizeLabel ? " · " + esc(att.sizeLabel) : "") +
              " · 本地文件</span></span></a></li>"
            );
          })
          .join("") +
        "</ul></section>";
    }

    var source =
      '<section class="article-source">' +
      "<div><strong>内容来源</strong><p>" +
      esc(KB.meta.notice) +
      "</p></div>" +
      '<a class="btn btn-primary" href="' +
      esc(article.sourceUrl) +
      '" target="_blank" rel="noopener noreferrer">查看官网原文' +
      ico("external") +
      "</a>" +
      "</section>";

    var relatedSource = KB.articles.filter(function (item) {
      return item.id !== article.id && item.categoryId === article.categoryId;
    });
    if (!relatedSource.length) {
      relatedSource = KB.articles.filter(function (item) {
        return item.id !== article.id && item.moduleId === article.moduleId;
      });
    }
    var related = sortArticles(relatedSource, "latest").slice(0, 4);
    var relatedHtml = related.length
      ? '<section class="article-related" aria-labelledby="relatedTitle"><div class="section-head"><div><span class="eyebrow">CONTINUE READING</span><h2 id="relatedTitle">继续阅读</h2></div><p class="section-hint">同分类或同一模块下的相关内容。</p></div><div class="related-grid">' +
        related.map(relatedCard).join("") +
        "</div></section>"
      : "";

    var toolbar =
      '<div class="article-toolbar">' +
      '<a class="back-link" href="' +
      backHref +
      '">' +
      ico("arrowLeft") +
      "返回 " +
      esc(article.categoryName) +
      "</a>" +
      (article.hasBody
        ? '<div class="text-tools" aria-label="正文字号"><button class="font-btn" type="button" data-font="dec" aria-label="减小正文字号">A−</button><button class="font-btn" type="button" data-font="inc" aria-label="增大正文字号">A+</button></div>'
        : "") +
      "</div>";

    return (
      '<section class="view article-view" style="' +
      accentStyle(module) +
      '">' +
      '<nav class="breadcrumb" aria-label="面包屑"><a href="#/home">知识总览</a><span class="sep">/</span><a href="#/module/' +
      encodeURIComponent(module.id) +
      '">' +
      esc(module.name) +
      '</a><span class="sep">/</span><a href="' +
      backHref +
      '">' +
      esc(article.categoryName) +
      '</a><span class="sep">/</span><span class="current">正文</span></nav>' +
      toolbar +
      '<article class="article-doc">' +
      '<header class="article-head">' +
      '<div class="article-badges">' +
      badges +
      "</div>" +
      "<h1>" +
      esc(article.title) +
      "</h1>" +
      (article.summary ? '<p class="article-summary">' + esc(article.summary) + "</p>" : "") +
      meta +
      "</header>" +
      cover +
      toc +
      '<div class="article-body" id="articleBody">' +
      article.content +
      "</div>" +
      attachments +
      source +
      "</article>" +
      relatedHtml +
      footerHtml() +
      "</section>"
    );
  }

  function notFoundView(title, text, href, action) {
    return (
      '<section class="view"><div class="empty-state"><span class="empty-icon">' +
      ico("search") +
      "</span><h2>" +
      esc(title) +
      "</h2><p>" +
      esc(text) +
      '</p><div class="empty-actions"><a class="btn btn-primary" href="' +
      esc(href) +
      '">' +
      esc(action) +
      "</a></div></div>" +
      footerHtml() +
      "</section>"
    );
  }

  function resultItem(result, tokens) {
    var article = result.article;
    var module = MODULE_MAP[article.moduleId];
    if (!module) return "";
    return (
      '<a class="result-item" href="' +
      articleHash(article.id) +
      '" style="' +
      accentStyle(module) +
      '">' +
      '<div class="result-main">' +
      '<span class="result-meta"><span class="result-cat">' +
      esc(module.name) +
      " · " +
      esc(article.categoryName) +
      "</span><span>" +
      prettyDate(article.date) +
      "</span></span>" +
      "<h2>" +
      highlight(article.title, tokens) +
      "</h2><p>" +
      highlight(result.snippet, tokens) +
      "</p>" +
      "</div>" +
      '<span class="result-arrow">' +
      ico("arrow") +
      "</span>" +
      "</a>"
    );
  }

  function searchView(route) {
    var query = String(route.q || "").trim();
    var tokens = tokenize(query);
    var scope = route.module === "all" ? "全部模块" : moduleName(route.module);
    var filterHtml =
      '<a class="filter-pill' +
      (route.module === "all" ? " is-active" : "") +
      '" href="' +
      searchHash(query, "all") +
      '">全部模块</a>' +
      KB.modules
        .map(function (module) {
          return (
            '<a class="filter-pill' +
            (route.module === module.id ? " is-active" : "") +
            '" href="' +
            searchHash(query, module.id) +
            '">' +
            esc(module.name) +
            "</a>"
          );
        })
        .join("");

    if (!query) {
      return (
        '<section class="view search-view">' +
        '<header class="page-head"><span class="eyebrow">SEARCH</span><h1>搜索知识库</h1><p>输入关键词，检索 ' +
        num(KB.meta.stats.articles) +
        ' 篇文章的标题、摘要与正文。支持用空格分隔多个关键词。</p></header>' +
        '<div class="empty-state"><span class="empty-icon">' +
        ico("search") +
        '</span><h2>从关键词开始</h2><p>例如：海外仓、Listing、KYC、广告、选品、配送时效。也可以直接浏览下方的知识模块。</p><div class="empty-actions">' +
        KB.modules
          .map(function (module) {
            return (
              '<a class="btn btn-ghost" href="#/module/' +
              encodeURIComponent(module.id) +
              '">' +
              esc(module.name) +
              "</a>"
            );
          })
          .join("") +
        "</div></div>" +
        footerHtml() +
        "</section>"
      );
    }

    var results = searchArticles(query, route.module, tokens);
    var content;
    if (results.length) {
      content =
        '<div class="search-summary"><span>共 <strong>' +
        num(results.length) +
        "</strong> 篇匹配</span><span>按相关度排序</span></div>" +
        '<div class="search-results">' +
        results
          .map(function (result) {
            return resultItem(result, tokens);
          })
          .join("") +
        "</div>";
    } else {
      content =
        '<div class="empty-state"><span class="empty-icon">' +
        ico("search") +
        "</span><h2>没有找到匹配内容</h2><p>没有同时包含这些关键词的文章。可以试试更短的关键词、拆分词语，或者切换到全部模块。</p><div class=\"empty-actions\"><a class=\"btn btn-primary\" href=\"" +
        searchHash(query, "all") +
        '">在全部模块中搜索</a><a class="btn btn-ghost" href="#/home">返回知识地图</a></div></div>';
    }

    return (
      '<section class="view search-view">' +
      '<header class="page-head"><span class="eyebrow">SEARCH</span><h1>搜索结果</h1><p>关键词 “<strong>' +
      esc(query) +
      "</strong>” · 在" +
      esc(scope) +
      "中找到 <strong>" +
      num(results.length) +
      "</strong> 篇内容</p></header>" +
      '<div class="search-filter-row" aria-label="搜索范围">' +
      filterHtml +
      "</div>" +
      content +
      footerHtml() +
      "</section>"
    );
  }

  function moduleName(id) {
    return MODULE_MAP[id] ? MODULE_MAP[id].name : "全部模块";
  }

  function updateSidebar(route) {
    var activeModuleId = null;
    var activeCategoryId = null;
    if (route.name === "module") {
      activeModuleId = route.moduleId;
      activeCategoryId = route.cat;
    } else if (route.name === "article") {
      var article = ARTICLE_MAP[route.id];
      if (article) {
        activeModuleId = article.moduleId;
        activeCategoryId = article.categoryId;
      }
    }

    var home = $("#navHome");
    if (home) {
      var homeActive = route.name === "home";
      home.classList.toggle("is-active", homeActive);
      if (homeActive) home.setAttribute("aria-current", "page");
      else home.removeAttribute("aria-current");
    }

    $$("[data-sidebar-module]").forEach(function (element) {
      var active = element.getAttribute("data-sidebar-module") === activeModuleId;
      element.classList.toggle("is-active", active);
      if (active) element.setAttribute("aria-current", "page");
      else element.removeAttribute("aria-current");
    });

    var panel = $("#sidebarCats");
    if (!panel) return;
    var module = activeModuleId ? MODULE_MAP[activeModuleId] : null;
    if (!module) {
      panel.hidden = true;
      panel.innerHTML = "";
      return;
    }
    panel.hidden = false;
    panel.innerHTML =
      '<div class="nav-label"><span>分类筛选</span><span class="nav-label-module" style="color:' +
      esc(module.accent) +
      '">' +
      esc(module.name) +
      "</span></div>" +
      '<a class="cat-link' +
      (!activeCategoryId ? " is-active" : "") +
      '" href="' +
      moduleHash(module.id) +
      '">全部内容<span>' +
      num(module.articleCount) +
      "</span></a>" +
      (module.categories || [])
        .map(function (category) {
          return (
            '<a class="cat-link' +
            (activeCategoryId === category.id ? " is-active" : "") +
            '" href="' +
            moduleHash(module.id, category.id) +
            '" style="--accent:' +
            esc(module.accent) +
            '"><span class="cat-dot"></span>' +
            esc(category.name) +
            "<span>" +
            num(category.count) +
            "</span></a>"
          );
        })
        .join("");
  }

  function renderFromHash() {
    var route = parseRoute();
    var previous = state.route;
    closeNav();
    closeLightbox();
    hideSearchPanel();

    if (route.name === "search") {
      setSearchValue(route.q || "");
    } else if (route.name === "home" || route.name === "module") {
      setSearchValue("");
    }

    var html;
    if (route.name === "module") {
      html = moduleView(route);
    } else if (route.name === "article") {
      html = articleView(route);
    } else if (route.name === "search") {
      html = searchView(route);
    } else {
      html = homeView();
    }

    var view = $("#view");
    if (!view) return;
    view.innerHTML = html;
    state.route = route;
    updateSidebar(route);
    applyFontScale();
    updateDocumentTitle(route);
    updateHeaderHeight();
    updateScrollUi();

    if (route.name === "home") {
      window.requestAnimationFrame(drawMapLinks);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawMapLinks);
    }
    if (previous) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  function updateDocumentTitle(route) {
    if (route.name === "module") {
      document.title = moduleName(route.moduleId) + " · 美客多卖家大学知识库";
    } else if (route.name === "article") {
      var article = ARTICLE_MAP[route.id];
      document.title = (article ? article.title : "文章") + " · 美客多卖家大学知识库";
    } else if (route.name === "search") {
      document.title = (route.q ? "“" + route.q + "”的搜索结果" : "搜索") + " · 美客多卖家大学知识库";
    } else {
      document.title = "美客多卖家大学 · 离线知识库";
    }
  }

  /* ------------------------------------------------------------------------
     Mind-map connectors
     ------------------------------------------------------------------------ */

  function drawMapLinks() {
    var map = $("#mindMap");
    var svg = $("#mapLinks");
    var root = map ? map.querySelector(".map-root") : null;
    if (!map || !svg || !root) return;
    if (window.matchMedia && window.matchMedia("(max-width: 960px)").matches) {
      svg.innerHTML = "";
      return;
    }
    var mapRect = map.getBoundingClientRect();
    if (!mapRect.width || !mapRect.height) return;
    svg.setAttribute("viewBox", "0 0 " + mapRect.width + " " + mapRect.height);
    var rootRect = root.getBoundingClientRect();
    var rootX = rootRect.right - mapRect.left;
    var rootY = rootRect.top - mapRect.top + rootRect.height / 2;
    var pieces = [];
    $$(".map-branch", map).forEach(function (branch) {
      var moduleNode = $(".map-module", branch);
      if (!moduleNode) return;
      var moduleRect = moduleNode.getBoundingClientRect();
      var moduleX = moduleRect.left - mapRect.left;
      var moduleY = moduleRect.top - mapRect.top + moduleRect.height / 2;
      var accent = branch.style.getPropertyValue("--accent").trim() || "#ffe600";
      pieces.push(
        '<path d="' +
          pathBetween(rootX, rootY, moduleX, moduleY) +
          '" fill="none" stroke="' +
          esc(accent) +
          '" stroke-width="1.8" stroke-linecap="round" stroke-opacity="0.62"/>'
      );
      var moduleRight = moduleRect.right - mapRect.left;
      $$(".map-cat", branch).forEach(function (categoryNode) {
        var catRect = categoryNode.getBoundingClientRect();
        var catX = catRect.left - mapRect.left;
        var catY = catRect.top - mapRect.top + catRect.height / 2;
        pieces.push(
          '<path d="' +
            pathBetween(moduleRight, moduleY, catX, catY) +
            '" fill="none" stroke="' +
            esc(accent) +
            '" stroke-width="1.15" stroke-linecap="round" stroke-opacity="0.28"/>'
        );
      });
    });
    svg.innerHTML = pieces.join("");
  }

  function pathBetween(x1, y1, x2, y2) {
    if (x2 <= x1) return "M" + x1 + " " + y1 + " L" + x2 + " " + y2;
    var bend = Math.max(22, (x2 - x1) * 0.48);
    return (
      "M" +
      x1.toFixed(1) +
      " " +
      y1.toFixed(1) +
      " C" +
      (x1 + bend).toFixed(1) +
      " " +
      y1.toFixed(1) +
      " " +
      (x2 - bend).toFixed(1) +
      " " +
      y2.toFixed(1) +
      " " +
      x2.toFixed(1) +
      " " +
      y2.toFixed(1)
    );
  }

  /* ------------------------------------------------------------------------
     Search UI
     ------------------------------------------------------------------------ */

  var searchInput = $("#searchInput");
  var searchPanel = $("#searchPanel");
  var searchClear = $("#searchClear");
  var searchShell = $("#searchShell");

  function setSearchValue(value) {
    if (!searchInput) return;
    searchInput.value = value || "";
    if (searchShell) searchShell.classList.toggle("has-query", Boolean(value));
    if (searchClear) searchClear.hidden = !value;
  }

  function hideSearchPanel() {
    if (!searchPanel) return;
    searchPanel.hidden = true;
    if (searchInput) searchInput.setAttribute("aria-expanded", "false");
  }

  function renderSearchPanel() {
    if (!searchInput || !searchPanel || !searchShell) return;
    var query = searchInput.value.trim();
    searchShell.classList.toggle("has-query", Boolean(query));
    if (searchClear) searchClear.hidden = !query;
    if (!query) {
      hideSearchPanel();
      return;
    }
    var tokens = tokenize(query);
    var results = searchArticles(query, "all", tokens);
    var top = results.slice(0, 5);
    var body =
      '<div class="search-panel-head"><span>快速结果</span><span>' +
      num(results.length) +
      " 篇匹配</span></div>";
    if (top.length) {
      body += top
        .map(function (result) {
          var article = result.article;
          var module = MODULE_MAP[article.moduleId];
          return (
            '<a class="quick-result" href="' +
            articleHash(article.id) +
            '"><span class="quick-result-title">' +
            highlight(article.title, tokens) +
            '</span><span class="quick-result-meta">' +
            esc(module ? module.name : "") +
            " / " +
            esc(article.categoryName) +
            " · " +
            prettyDate(article.date) +
            '</span><span class="quick-result-snippet">' +
            highlight(result.snippet, tokens) +
            "</span></a>"
          );
        })
        .join("");
      body +=
        '<a class="search-all" href="' +
        searchHash(query, "all") +
        '"><span>查看全部 ' +
        num(results.length) +
        ' 条结果</span><span class="search-all-key">↵</span></a>';
    } else {
      body +=
        '<div class="search-panel-empty">没有找到与 “' +
        esc(query) +
        '” 相关的内容<br><span>试试更短的关键词，或按回车查看完整搜索页。</span></div>';
    }
    searchPanel.innerHTML = body;
    searchPanel.hidden = false;
    searchInput.setAttribute("aria-expanded", "true");
  }

  /* ------------------------------------------------------------------------
     Official update check & sync
     ------------------------------------------------------------------------ */

  var SYNC_NOTICE_KEY = "ml-kb-sync-notice-v1";
  var syncButton = $("#syncBtn");
  var syncButtonLabel = $("#syncBtnLabel");
  var syncPanel = $("#syncPanel");
  var syncContent = $("#syncContent");
  var syncClose = $("#syncClose");
  var syncWrap = $("#syncWrap");
  var syncState = { job: null, timer: null, panelOpen: false, reloading: false };
  var pwaSync =
    !window.MeikeAndroid && window.MeikePWA && typeof window.MeikePWA.getSyncStatus === "function"
      ? window.MeikePWA
      : null;
  var deviceSync =
    window.MeikeAndroid && typeof window.MeikeAndroid.getSyncStatus === "function"
      ? window.MeikeAndroid
      : pwaSync;

  function syncSvg(kind) {
    var shapes = {
      refresh:
        '<path d="M20 7v5h-5"></path><path d="M4 17v-5h5"></path><path d="M6.1 8.3a7 7 0 0 1 11.6-1.4L20 12"></path><path d="M4 12l2.3 5.1a7 7 0 0 0 11.6-1.4"></path>',
      check: '<path d="m5 12.5 4.4 4.4L19 7.2"></path>',
      alert: '<path d="M12 8v5"></path><circle cx="12" cy="16.5" r=".8" fill="currentColor" stroke="none"></circle><circle cx="12" cy="12" r="9"></circle>',
      info: '<circle cx="12" cy="12" r="9"></circle><path d="M12 11v5"></path><circle cx="12" cy="7.6" r=".8" fill="currentColor" stroke="none"></circle>',
    };
    return (
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      (shapes[kind] || shapes.info) +
      "</svg>"
    );
  }

  function openSyncPanel(focusPanel) {
    if (!syncPanel || !syncButton) return;
    syncPanel.hidden = false;
    syncState.panelOpen = true;
    syncButton.setAttribute("aria-expanded", "true");
    if (focusPanel) syncPanel.focus({ preventScroll: true });
  }

  function closeSyncPanel(restoreFocus) {
    if (!syncPanel || !syncButton) return;
    syncPanel.hidden = true;
    syncState.panelOpen = false;
    syncButton.setAttribute("aria-expanded", "false");
    if (restoreFocus && !syncState.reloading) syncButton.focus({ preventScroll: true });
  }

  function syncTimeLabel(value) {
    var date = new Date(value || "");
    if (isNaN(date.getTime())) return "";
    function pad(number) {
      return String(number).padStart(2, "0");
    }
    return (
      date.getFullYear() +
      "-" +
      pad(date.getMonth() + 1) +
      "-" +
      pad(date.getDate()) +
      " " +
      pad(date.getHours()) +
      ":" +
      pad(date.getMinutes()) +
      ":" +
      pad(date.getSeconds())
    );
  }

  function syncMetaLine(result, finishedAt) {
    var pieces = [];
    var checked = syncTimeLabel(result.checkedAt || result.lastCheckedAt || finishedAt);
    if (checked) pieces.push("检查时间 " + checked);
    var elapsed = Number(result.elapsedSeconds);
    if (isFinite(elapsed) && elapsed >= 0) pieces.push("用时 " + elapsed.toFixed(1) + " 秒");
    return pieces.join(" · ");
  }

  function syncHeader(kind, eyebrow, title) {
    return (
      '<div class="sync-head"><span class="sync-badge sync-badge-' +
      kind +
      '">' +
      syncSvg(kind === "success" ? "check" : kind === "error" ? "alert" : kind === "busy" ? "refresh" : "info") +
      '</span><div class="sync-head-copy"><span class="sync-eyebrow">' +
      esc(eyebrow) +
      '</span><h2 id="syncTitle">' +
      esc(title) +
      "</h2></div></div>"
    );
  }

  function syncAction(action, label, primary) {
    return (
      '<button class="sync-action ' +
      (primary ? "sync-action-primary" : "sync-action-ghost") +
      '" type="button" data-sync-action="' +
      action +
      '">' +
      esc(label) +
      "</button>"
    );
  }

  function renderSyncRunning(job) {
    if (!syncContent) return;
    var percent = Math.max(2, Math.min(100, Number(job.percent) || 2));
    var syncing = job.stage === "build" || job.stage === "download";
    var pwa = Boolean(job.pwaMode);
    var title = pwa
      ? syncing ? "正在下载新版本" : "正在检查新版本"
      : syncing ? "正在同步官网内容" : "正在检查官网更新";
    var message = job.message || (pwa ? "正在连接更新服务…" : syncing ? "发现更新，准备写入离线库…" : "正在连接美客多官网…");
    syncContent.innerHTML =
      syncHeader(
        "busy",
        pwa ? (syncing ? "UPDATING OFFLINE APP" : "CHECKING FOR NEW VERSION") : syncing ? "SYNCING OFFICIAL CONTENT" : "CHECKING FOR UPDATES",
        title
      ) +
      '<div class="sync-progress" role="progressbar" aria-label="更新进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
      percent +
      '"><span style="width:' +
      percent +
      '%"></span></div>' +
      '<p class="sync-message" role="status" aria-live="polite">' +
      esc(message) +
      "</p>" +
      '<p class="sync-foot">' +
      (pwa ? "检查更新需要联网。已缓存的离线内容不受影响，请保持应用开启。" : "检查更新需要联网。现有离线内容仍可正常使用，请保持页面打开。") +
      "</p>";
  }

  function renderSyncFinal(job) {
    if (!syncContent) return;
    var result = job.result || {};
    if (job.status === "synced") {
      if (result.pwaMode && result.pwaUpdate) {
        syncContent.innerHTML =
          syncHeader("success", "UPDATE COMPLETE", "已更新到新版本") +
          '<p class="sync-lead">新版本已下载并切换完成，当前版本 <strong>v' +
          esc(result.version || "") +
          "</strong>。</p>" +
          '<p class="sync-message is-calm">离线内容已刷新并保存在这台设备上，现在可以断网阅读，共 ' +
          num(result.total) +
          " 篇文章。</p>" +
          '<p class="sync-foot">' +
          esc(syncMetaLine(result, job.finishedAt)) +
          "</p>" +
          '<div class="sync-actions">' +
          syncAction("close", "查看更新", true) +
          "</div>";
        return;
      }
      var warningNote = "";
      if (result.warningCount) {
        warningNote =
          '<p class="sync-warning">有 ' +
          num(result.warningCount) +
          " 项官网图片或附件暂不可用，已自动跳过，不影响其他内容。</p>";
      }
      syncContent.innerHTML =
        syncHeader("success", "SYNC COMPLETE", "同步完成，已是最新内容") +
        '<div class="sync-counts">' +
        '<div class="sync-count is-added"><strong>+' +
        num(result.added) +
        "</strong><span>新增</span></div>" +
        '<div class="sync-count is-updated"><strong>' +
        num(result.updated) +
        "</strong><span>更新</span></div>" +
        '<div class="sync-count is-removed"><strong>−' +
        num(result.removed) +
        "</strong><span>下架</span></div>" +
        "</div>" +
        '<p class="sync-lead">官网的更新已直接写入离线知识库，当前共 <strong>' +
        num(result.total) +
        "</strong> 篇文章。</p>" +
        warningNote +
        '<p class="sync-foot">' +
        esc(syncMetaLine(result, job.finishedAt)) +
        "</p>" +
        '<div class="sync-actions">' +
        syncAction("close", "查看更新", true) +
        "</div>";
      return;
    }
    if (job.status === "up_to_date") {
      if (result.pwaMode) {
        syncContent.innerHTML =
          syncHeader("success", "YOU ARE UP TO DATE", "已是最新版本") +
          '<p class="sync-lead">当前应用版本 <strong>v' +
          esc(result.version || "") +
          "</strong>，没有发现新的发布版本。</p>" +
          '<p class="sync-message is-calm">离线内容已经缓存在这台设备上，可以继续安心阅读。</p>' +
          '<p class="sync-foot">' +
          esc(syncMetaLine(result, job.finishedAt)) +
          "</p>" +
          '<div class="sync-actions">' +
          syncAction("close", "关闭", false) +
          syncAction("retry", "再次检查", true) +
          "</div>";
        return;
      }
      syncContent.innerHTML =
        syncHeader("success", "YOU ARE UP TO DATE", "已是最新版本") +
        '<p class="sync-lead">已核对官网 <strong>' +
        num(result.total) +
        "</strong> 篇文章，没有发现新增、内容更新或下架。</p>" +
        '<p class="sync-message is-calm">' +
        "当前离线库无需改动，可以继续安心阅读。" +
        "</p>" +
        '<p class="sync-foot">' +
        esc(syncMetaLine(result, job.finishedAt)) +
        "</p>" +
        '<div class="sync-actions">' +
        syncAction("close", "关闭", false) +
        syncAction("retry", "再次检查", true) +
        "</div>";
      return;
    }
    syncContent.innerHTML =
      syncHeader("error", "CHECK INTERRUPTED", "这次没有同步成功") +
      '<p class="sync-lead">' +
      esc(job.error || job.message || "暂时无法完成更新检查，请稍后重试。") +
      "</p>" +
      '<p class="sync-foot">离线内容没有被替换，可以继续阅读。请检查网络连接后再试。</p>' +
      '<div class="sync-actions">' +
      syncAction("close", "关闭", false) +
      syncAction("retry", "重试", true) +
      "</div>";
  }

  function setSyncBusy(job) {
    if (!syncButton || !syncButtonLabel) return;
    var busy = Boolean(job && job.status === "running");
    syncButton.classList.toggle("is-busy", busy);
    syncButton.setAttribute("aria-busy", busy ? "true" : "false");
    var syncing = busy && (job.stage === "build" || job.stage === "download");
    syncButtonLabel.textContent = busy ? (syncing ? "同步中…" : "检查中…") : "检查更新";
    syncButton.setAttribute("aria-label", busy ? "正在检查更新" : "检查更新并同步");
  }

  function clearSyncTimer() {
    if (syncState.timer) {
      window.clearTimeout(syncState.timer);
      syncState.timer = null;
    }
  }

  function syncFail(message) {
    clearSyncTimer();
    var job = {
      jobId: "local-error",
      status: "error",
      error: message,
      message: message,
      finishedAt: new Date().toISOString(),
      result: {},
    };
    syncState.job = job;
    setSyncBusy(null);
    openSyncPanel(false);
    renderSyncFinal(job);
  }

  function scheduleSyncPoll(jobId) {
    clearSyncTimer();
    syncState.timer = window.setTimeout(function () {
      if (syncState.job && syncState.job.status === "running" && syncState.job.jobId === jobId) {
        pollSyncJob(jobId);
      }
    }, 450);
  }

  function handleSyncJob(job) {
    if (!job) {
      setSyncBusy(null);
      return;
    }
    syncState.job = job;
    if (job.status === "running") {
      setSyncBusy(job);
      if (syncState.panelOpen) renderSyncRunning(job);
      scheduleSyncPoll(job.jobId);
      return;
    }
    clearSyncTimer();
    setSyncBusy(null);
    if (job.status === "synced") {
      openSyncPanel(false);
      renderSyncFinal(job);
      if (syncState.reloading) return;
      syncState.reloading = true;
      try {
        sessionStorage.setItem(SYNC_NOTICE_KEY, JSON.stringify({ result: job.result || {}, finishedAt: job.finishedAt || "" }));
        sessionStorage.setItem("ml-kb-skip-splash-once", "1");
      } catch (error) {
        /* file:// 或无痕模式可能不允许 sessionStorage，不影响写入磁盘的同步结果 */
      }
      window.setTimeout(function () {
        window.location.reload();
      }, 850);
      return;
    }
    if (syncState.panelOpen) renderSyncFinal(job);
  }

  function pollSyncJob(jobId) {
    if (deviceSync) {
      try {
        var deviceStatus = JSON.parse(deviceSync.getSyncStatus());
        if (!deviceStatus || !deviceStatus.ok) {
          throw new Error((deviceStatus && deviceStatus.error) || "无法读取应用内的更新状态。");
        }
        handleSyncJob(deviceStatus.job);
      } catch (error) {
        syncFail("无法读取应用内的更新状态，请重新点击「检查更新」。");
      }
      return;
    }
    window
      .fetch("/api/jobs/" + encodeURIComponent(jobId), { cache: "no-store" })
      .then(function (response) {
        return response
          .json()
          .catch(function () {
            return {};
          })
          .then(function (data) {
            if (!response.ok || !data.ok) throw new Error(data.error || "无法读取更新进度。");
            return data;
          });
      })
      .then(function (data) {
        handleSyncJob(data.job);
      })
      .catch(function () {
        syncFail("与本地更新服务的连接中断了。请保持启动窗口开启，然后重新点击「检查更新」。");
      });
  }

  function startSyncCheck() {
    if (!syncButton || syncState.reloading) return;
    if (syncState.job && syncState.job.status === "running") {
      openSyncPanel(true);
      renderSyncRunning(syncState.job);
      return;
    }
    if (!deviceSync && (location.protocol === "file:" || typeof window.fetch !== "function")) {
      syncFail("更新检测需要在桌面程序中进行。请关闭当前页，双击文件夹里的「美客多卖家大学离线知识库.exe」，在打开的窗口中点击「检查更新」。");
      return;
    }
    clearSyncTimer();
    var starting = {
      jobId: "starting",
      status: "running",
      stage: "starting",
      percent: 2,
      message: pwaSync ? "正在连接更新服务…" : "正在连接美客多官网…",
      pwaMode: Boolean(pwaSync),
    };
    syncState.job = starting;
    setSyncBusy(starting);
    openSyncPanel(false);
    renderSyncRunning(starting);
    if (pwaSync) {
      try {
        var pwaStart = JSON.parse(pwaSync.startSyncCheck());
        if (!pwaStart || !pwaStart.ok || !pwaStart.job) {
          throw new Error((pwaStart && pwaStart.error) || "应用内更新服务暂时无法启动，请稍后重试。");
        }
        handleSyncJob(pwaStart.job);
      } catch (error) {
        syncFail(String((error && error.message) || error || "应用内更新服务暂时无法启动，请稍后重试。"));
      }
      return;
    }
    window
      .fetch("/api/check-sync", { method: "POST", headers: { "X-ML-Sync": "1" }, cache: "no-store" })
      .then(function (response) {
        return response
          .json()
          .catch(function () {
            return {};
          })
          .then(function (data) {
            if (!response.ok || !data.ok || !data.job) {
              throw new Error(data.error || "本地更新服务暂时无法启动检查。");
            }
            return data;
          });
      })
      .then(function (data) {
        handleSyncJob(data.job);
      })
      .catch(function (error) {
        var message = String((error && error.message) || error || "");
        if (/failed to fetch|networkerror|load failed|network request failed/i.test(message) || !message) {
          message = "无法连接本地更新服务。请关闭并重新打开桌面程序后再试，现有离线内容不受影响。";
        }
        syncFail(message);
      });
  }

  function bindSyncEvents() {
    if (!syncButton || !syncPanel || !syncContent) return;
    syncButton.addEventListener("click", function () {
      if (syncState.job && syncState.job.status === "running") {
        openSyncPanel(true);
        renderSyncRunning(syncState.job);
      } else {
        startSyncCheck();
      }
    });
    if (syncClose) {
      syncClose.addEventListener("click", function () {
        closeSyncPanel(true);
      });
    }
    syncContent.addEventListener("click", function (event) {
      var actionButton = event.target.closest("[data-sync-action]");
      if (!actionButton) return;
      var action = actionButton.getAttribute("data-sync-action");
      if (action === "retry") {
        startSyncCheck();
      } else if (action === "close") {
        closeSyncPanel(true);
      }
    });
    document.addEventListener("click", function (event) {
      if (!syncPanel.hidden && syncWrap && !syncWrap.contains(event.target)) closeSyncPanel(false);
    });
  }

  function restoreSyncUi() {
    if (!syncButton) return;
    try {
      var raw = sessionStorage.getItem(SYNC_NOTICE_KEY);
      if (raw) {
        sessionStorage.removeItem(SYNC_NOTICE_KEY);
        var notice = JSON.parse(raw);
        if (notice && notice.result) {
          syncState.job = {
            jobId: "restored",
            status: "synced",
            result: notice.result,
            finishedAt: notice.finishedAt || notice.result.checkedAt || "",
          };
          setSyncBusy(null);
          openSyncPanel(true);
          renderSyncFinal(syncState.job);
          return;
        }
      }
    } catch (error) {
      try {
        sessionStorage.removeItem(SYNC_NOTICE_KEY);
      } catch (ignore) {
        /* ignore */
      }
    }
    if (deviceSync) {
      try {
        var deviceRestore = JSON.parse(deviceSync.getSyncStatus());
        if (deviceRestore && deviceRestore.ok && deviceRestore.job && deviceRestore.job.status === "running") {
          openSyncPanel(false);
          handleSyncJob(deviceRestore.job);
        }
      } catch (error) {
        /* 内嵌同步状态暂不可用时，点击按钮可重新检查。 */
      }
      return;
    }
    if ((location.protocol === "http:" || location.protocol === "https:") && typeof window.fetch === "function") {
      window
        .fetch("/api/status", { cache: "no-store" })
        .then(function (response) {
          return response.ok ? response.json() : null;
        })
        .then(function (data) {
          if (data && data.ok && data.job && data.job.status === "running") {
            openSyncPanel(false);
            handleSyncJob(data.job);
          }
        })
        .catch(function () {
          /* 从 file:// 打开或本地服务未运行时，按钮会在点击时给出说明。 */
        });
    }
  }

  /* ------------------------------------------------------------------------
     Mobile navigation, lightbox, scroll UI, header height
     ------------------------------------------------------------------------ */

  function openNav() {
    document.body.classList.add("nav-open");
    var button = $("#mobileMenuBtn");
    var backdrop = $("#sidebarBackdrop");
    if (button) button.setAttribute("aria-expanded", "true");
    if (backdrop) backdrop.hidden = false;
  }

  function closeNav() {
    if (!document.body.classList.contains("nav-open")) {
      var backdrop = $("#sidebarBackdrop");
      if (backdrop) backdrop.hidden = true;
      var button = $("#mobileMenuBtn");
      if (button) button.setAttribute("aria-expanded", "false");
      return;
    }
    document.body.classList.remove("nav-open");
    var button2 = $("#mobileMenuBtn");
    var backdrop2 = $("#sidebarBackdrop");
    if (button2) button2.setAttribute("aria-expanded", "false");
    if (backdrop2) backdrop2.hidden = true;
  }

  function openLightbox(image) {
    var lightbox = $("#lightbox");
    var lightboxImg = $("#lightboxImg");
    var caption = $("#lightboxCaption");
    if (!lightbox || !lightboxImg) return;
    state.lastFocusBeforeLightbox = document.activeElement;
    lightboxImg.src = image.currentSrc || image.src;
    lightboxImg.alt = image.alt || "";
    if (caption) caption.textContent = image.alt || "";
    lightbox.hidden = false;
    document.body.classList.add("lightbox-open");
    var close = $("#lightboxClose");
    if (close) close.focus();
  }

  function closeLightbox() {
    var lightbox = $("#lightbox");
    if (!lightbox || lightbox.hidden) return;
    lightbox.hidden = true;
    var lightboxImg = $("#lightboxImg");
    if (lightboxImg) lightboxImg.src = "";
    document.body.classList.remove("lightbox-open");
    if (state.lastFocusBeforeLightbox && state.lastFocusBeforeLightbox.focus) {
      state.lastFocusBeforeLightbox.focus();
    }
    state.lastFocusBeforeLightbox = null;
  }

  var scrollScheduled = false;
  function updateScrollUi() {
    var scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    var toTop = $("#toTop");
    if (toTop) toTop.hidden = scrollTop < 520;
    var progress = $("#topbarProgress");
    var route = state.route || parseRoute();
    if (!progress) return;
    if (route.name !== "article") {
      progress.hidden = true;
      return;
    }
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var ratio = max > 0 ? Math.min(1, Math.max(0, scrollTop / max)) : 0;
    progress.hidden = false;
    progress.style.transform = "scaleX(" + ratio.toFixed(4) + ")";
  }

  function onScroll() {
    if (scrollScheduled) return;
    scrollScheduled = true;
    window.requestAnimationFrame(function () {
      scrollScheduled = false;
      updateScrollUi();
    });
  }

  var headerHeightScheduled = false;
  function updateHeaderHeight() {
    if (headerHeightScheduled) return;
    headerHeightScheduled = true;
    window.requestAnimationFrame(function () {
      headerHeightScheduled = false;
      var header = $("#topbar");
      if (!header) return;
      var height = header.getBoundingClientRect().height;
      document.documentElement.style.setProperty("--header-h", height + "px");
      if ($("#mindMap")) drawMapLinks();
    });
  }

  /* ------------------------------------------------------------------------
     Sidebar build and event wiring
     ------------------------------------------------------------------------ */

  function buildSidebar() {
    var cards = $("#moduleCards");
    if (!cards) return;
    cards.innerHTML = KB.modules
      .map(function (module) {
        return (
          '<a class="module-card" data-sidebar-module="' +
          esc(module.id) +
          '" href="#/module/' +
          encodeURIComponent(module.id) +
          '" style="' +
          accentStyle(module) +
          '">' +
          '<span class="module-icon">' +
          ico(module.icon) +
          "</span>" +
          '<span class="module-copy"><span class="module-name">' +
          esc(module.name) +
          '</span><span class="module-meta">' +
          num(module.categoryCount) +
          " 个分类 · " +
          num(module.articleCount) +
          " 篇</span></span>" +
          '<span class="module-arrow">' +
          ico("arrow") +
          "</span>" +
          "</a>"
        );
      })
      .join("");
  }

  function bindEvents() {
    window.addEventListener("hashchange", renderFromHash);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", function () {
      updateHeaderHeight();
      if (window.innerWidth > 960) closeNav();
      if ($("#mindMap")) drawMapLinks();
    });

    var mobileButton = $("#mobileMenuBtn");
    if (mobileButton) {
      mobileButton.addEventListener("click", function () {
        if (document.body.classList.contains("nav-open")) closeNav();
        else openNav();
      });
    }
    var backdrop = $("#sidebarBackdrop");
    if (backdrop) backdrop.addEventListener("click", closeNav);
    var sidebar = $("#sidebar");
    if (sidebar) {
      sidebar.addEventListener("click", function (event) {
        if (event.target.closest("a")) closeNav();
      });
    }

    if (searchInput) {
      searchInput.addEventListener("focus", function () {
        if (searchInput.value.trim()) renderSearchPanel();
      });
      searchInput.addEventListener("input", function () {
        var value = searchInput.value;
        renderSearchPanel();
        var route = state.route;
        if (route && route.name === "search" && !value.trim()) {
          location.hash = "#/home";
        }
      });
      searchInput.addEventListener("keydown", function (event) {
        if (event.isComposing) return;
        if (event.key === "Enter") {
          var q = searchInput.value.trim();
          if (!q) return;
          event.preventDefault();
          var current = state.route;
          var moduleId = current && current.name === "search" ? current.module : "all";
          location.hash = searchHash(q, moduleId);
          hideSearchPanel();
        } else if (event.key === "Escape") {
          hideSearchPanel();
          searchInput.blur();
        } else if (event.key === "ArrowDown") {
          var first = searchPanel && searchPanel.querySelector(".quick-result");
          if (first) {
            event.preventDefault();
            first.focus();
          }
        }
      });
    }
    if (searchClear) {
      searchClear.addEventListener("click", function () {
        setSearchValue("");
        hideSearchPanel();
        var route = state.route;
        if (route && route.name === "search") location.hash = "#/home";
        if (searchInput) searchInput.focus();
      });
    }
    document.addEventListener("click", function (event) {
      if (searchShell && !searchShell.contains(event.target)) hideSearchPanel();
    });
    document.addEventListener("focusin", function (event) {
      if (searchShell && searchInput && searchPanel && !searchPanel.hidden) {
        if (!searchShell.contains(event.target)) hideSearchPanel();
      }
    });
    document.addEventListener("keydown", function (event) {
      var target = event.target;
      var isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (event.key === "Escape") {
        var lightbox = $("#lightbox");
        if (lightbox && !lightbox.hidden) {
          closeLightbox();
          return;
        }
        if (syncPanel && !syncPanel.hidden) {
          closeSyncPanel(true);
          return;
        }
        if (document.body.classList.contains("nav-open")) {
          closeNav();
          return;
        }
        if (searchPanel && !searchPanel.hidden) {
          hideSearchPanel();
          return;
        }
      }
      if (
        (event.key === "/" && !isTyping && !event.ctrlKey && !event.metaKey && !event.altKey) ||
        ((event.ctrlKey || event.metaKey) && !event.altKey && String(event.key).toLowerCase() === "k")
      ) {
        if (!searchInput) return;
        event.preventDefault();
        searchInput.focus();
        searchInput.select();
      }
    });

    var view = $("#view");
    if (view) {
      view.addEventListener("click", function (event) {
        var image = event.target.closest(".article-body img");
        if (image && !image.closest("a")) {
          openLightbox(image);
          return;
        }
        var toc = event.target.closest("[data-toc-target]");
        if (toc) {
          var id = toc.getAttribute("data-toc-target");
          var heading = id ? document.getElementById(id) : null;
          if (heading) {
            heading.scrollIntoView({
              behavior: prefersReducedMotion() ? "auto" : "smooth",
              block: "start",
            });
          }
          return;
        }
        var fontButton = event.target.closest(".font-btn");
        if (fontButton) {
          var direction = fontButton.getAttribute("data-font");
          var next = state.fontScale + (direction === "inc" ? 0.05 : -0.05);
          next = Math.round(Math.min(1.2, Math.max(0.9, next)) * 100) / 100;
          state.fontScale = next;
          saveFontScale(next);
          applyFontScale();
        }
      });
      view.addEventListener("change", function (event) {
        var select = event.target.closest("[data-sort]");
        if (!select) return;
        var route = state.route;
        if (!route || route.name !== "module") return;
        location.hash = moduleHash(route.moduleId, route.cat, select.value);
      });
    }

    var top = $("#toTop");
    if (top) {
      top.addEventListener("click", function () {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
      });
    }
    var lightbox = $("#lightbox");
    if (lightbox) {
      lightbox.addEventListener("click", function (event) {
        if (event.target === lightbox) closeLightbox();
      });
    }
    var lightboxClose = $("#lightboxClose");
    if (lightboxClose) lightboxClose.addEventListener("click", closeLightbox);

    if (window.ResizeObserver) {
      var observer = new ResizeObserver(function () {
        updateHeaderHeight();
        if ($("#mindMap")) drawMapLinks();
      });
      var header = $("#topbar");
      if (header) observer.observe(header);
    }
  }

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function initialise() {
    var stats = KB.meta.stats || {};
    var statsLabel = $("#topStats");
    if (statsLabel) {
      statsLabel.textContent = num(stats.articles) + " 篇 · " + num(stats.categories) + " 分类";
    }
    if (searchInput) {
      searchInput.placeholder = "搜索 " + num(stats.articles) + " 篇文章、分类或关键词…";
    }
    buildSidebar();
    bindEvents();
    bindSyncEvents();
    setSearchValue("");
    applyFontScale();
    renderFromHash();
    updateHeaderHeight();
    updateScrollUi();
    restoreSyncUi();
  }

  initialise();
})();
