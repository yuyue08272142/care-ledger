import {
  categoryType,
  description,
  emptyLedger,
  localDate,
  money,
  month,
  num,
  parseCents,
  sum,
  summarize,
  upsert,
  validate,
  validDate,
} from "./ledger.js";
import { download, share, summaryImage, workbook } from "./export.js";
import { landscape } from "./landscape.js";

const $ = (selector) => document.querySelector(selector);
const phone = $(".cl-phone"),
  view = $(".cl-view"),
  content = $(".cl-content"),
  overlay = $(".cl-overlay"),
  sheet = $(".cl-sheet");
const key = "care-book/v1";
const standalone =
  navigator.standalone || window.matchMedia("(display-mode: standalone)").matches;
const iPhoneBrowser = !standalone && /iPhone|iPod/.test(navigator.userAgent);
const escape = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (n) => `<svg aria-hidden="true"><use href="#glyph-${n}"/></svg>`;
const short = (day) => day.slice(5).replace("-", "/");
const display = (day) => day.replaceAll("-", "/");
const types = {
  expense: "支出",
  income: "收款",
  refund: "退费",
  opening: "初始结余",
};
let book,
  snapshot,
  report,
  page = "list",
  previous,
  expanded,
  toastTimer,
  fileURL;
function toast(text) {
  const box = $("#toast");
  clearTimeout(toastTimer);
  box.hidden = false;
  box.textContent = text;
  toastTimer = setTimeout(() => (box.hidden = true), 2900);
}
function message(text, error = false) {
  const msg = $(".cl-msg");
  if (!msg) return toast(text);
  msg.setAttribute("role", error ? "alert" : "status");
  msg.textContent = text;
}
function close() {
  overlay.hidden = true;
  if (fileURL) URL.revokeObjectURL(fileURL);
  fileURL = null;
  sheet.replaceChildren();
  for (const child of phone.children) child.inert = false;
  previous?.focus?.({ preventScroll: true });
}
function dialog(title, body, action, save) {
  $("#toast").hidden = true;
  if (overlay.hidden) previous = document.activeElement;
  sheet.innerHTML = `<form novalidate><div class="cl-sheethead"><span id="cl-title">${title}</span><button type="button" data-close aria-label="关闭">${icon("x")}</button></div>${body}<div class="cl-msg" role="status"></div>${action ? `<button type="submit" class="cl-main">${action}</button>` : ""}</form>`;
  const form = $("form");
  form.onsubmit = (e) => {
    e.preventDefault();
    save?.(form.elements);
  };
  $("[data-close]").onclick = close;
  for (const child of phone.children) if (child !== overlay) child.inert = true;
  overlay.hidden = false;
  sheet.scrollTop = 0;
  $("[data-close]").focus({ preventScroll: true });
  return form;
}
overlay.onclick = (e) => {
  if (e.target === overlay) close();
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !overlay.hidden) close();
});

function load() {
  try {
    snapshot = localStorage.getItem(key);
    book = snapshot ? validate(JSON.parse(snapshot)) : emptyLedger();
    if (book.autoMonth) Object.assign(book, month());
    render();
  } catch {
    phone.innerHTML =
      '<div class="cl-empty">暂时无法读取本机账本。请检查浏览器存储权限并重新打开，保留现有网站数据。</div>';
  }
}
function commit(next, notice, change = true) {
  try {
    if (localStorage.getItem(key) !== snapshot) {
      message("其他窗口已修改账本，请刷新后重试。", true);
      return false;
    }
    if (change)
      next = {
        ...next,
        changed: Date.now(),
        remindFrom: next.remindFrom || Date.now(),
      };
    const raw = JSON.stringify(validate(next));
    localStorage.setItem(key, raw);
    snapshot = raw;
    book = next;
  } catch {
    message("未能保存，请检查输入和本机存储空间。原账本未改动。", true);
    return false;
  }
  close();
  expanded = null;
  render();
  view.scrollTop = 0;
  if (notice) toast(notice);
  return true;
}
function badge(cat) {
  const [name, style] =
    cat === "住院费"
      ? ["hospital", "hospital"]
      : cat === "护工费"
        ? ["heart-handshake", "care"]
        : cat === "日常开支"
          ? ["shopping-bag", "daily"]
          : cat === "结余"
            ? ["history", "opening"]
            : book.categories.income.includes(cat)
              ? ["wallet", "income"]
              : ["receipt-text", "daily"];
  return `<span class="cl-icon ${style}">${icon(name)}</span>`;
}
function amount(n) {
  return `<span class="cl-money ${n > 0 ? "cl-plus" : ""}">${money(n)}</span>`;
}
function item(r, compact = false) {
  const details = [
    compact ? display(r.date) : "",
    r.kind === "refund" && !r.name.includes("退费") ? "退费" : "",
    !compact &&
    r.cat !== r.name &&
    r.kind !== "opening" &&
    !r.name.startsWith(r.cat)
      ? r.cat
      : "",
    r.kind === "opening" && r.note === "结余" ? "" : r.note,
  ]
    .filter(Boolean)
    .join(" · ");
  return `<button type="button" class="cl-row" data-edit="${r.id}">${compact ? "" : badge(r.cat)}<span class="cl-label">${escape(r.name)}${details ? `<span class="cl-caption">${escape(details)}</span>` : ""}</span>${amount(r.cents)}</button>`;
}
function details() {
  const dates = new Map();
  for (const row of [...report.rows].reverse()) {
    if (!dates.has(row.date)) dates.set(row.date, []);
    dates.get(row.date).push(row);
  }
  if (!dates.size) {
    const first = !book.rows.length;
    const install = first && iPhoneBrowser
      ? `<button class="cl-install" data-action="install">
           ${icon("ios-share")}<span class="cl-label">先添加到主屏幕<span class="cl-caption">从桌面图标打开后，再记账或导入备份</span></span>${icon("chevron-right")}
         </button>`
      : "";
    return install + `<div class="cl-empty">${icon(first ? "notebook-pen" : "calendar-days")}<strong>${first ? "记下第一笔收支" : "这段时间没有记录"}</strong>${first ? "有费用时，点下方「记一笔」。" : "可以切换日期查看其他记录。"}<div class="empty-actions">${first ? '<button data-action="opening">设置初始结余</button><button data-action="import">从备份恢复</button>' : '<button data-action="period">选择日期</button>'}</div></div>`;
  }
  let html = "";
  for (const [date, rows] of dates) {
    const weekday = "日一二三四五六"[new Date(date + "T12:00:00").getDay()];
    const year =
      date.slice(0, 4) === localDate().slice(0, 4)
        ? ""
        : date.slice(0, 4) + "年";
    html += `<div class="cl-date">${year}${+date.slice(5, 7)}月${+date.slice(8)}日<span>周${weekday}</span></div><div class="cl-group">${rows.map((r) => item(r)).join("")}</div>`;
  }
  return html;
}
function summary() {
  let html = '<div class="cl-group">';
  for (const [i, g] of report.groups.entries()) {
    const open = expanded === i;
    const hint = g.refund
      ? `含退费 ${num(g.refund)} 元`
      : g.hasPrior
        ? "含此前 " + report.prior.length + " 笔记录"
        : "";
    html += `<button class="cl-row" data-cat="${i}" aria-expanded="${open}">${badge(g.cat)}<span class="cl-label">${escape(g.cat === "结余" ? "上次结余" : g.cat)}${hint ? `<span class="cl-caption">${hint}</span>` : ""}</span>${amount(g.value)}${icon(open ? "chevron-down" : "chevron-right")}</button>`;
    if (open)
      html += `<div class="cl-sublist">${[
        ...(g.hasPrior ? report.prior : []),
        ...g.rows,
      ]
        .reverse()
        .map((r) => item(r, true))
        .join("")}</div>`;
  }
  return (
    html +
    `</div><div class="cl-text">${description(report)}</div><div class="actions"><button data-action="image">${icon("share-2")}分享图片</button><button data-action="excel">${icon("file-spreadsheet")}导出 Excel</button></div>`
  );
}
function render() {
  const { from, to } = book;
  report = summarize(book);
  const { opening, income, net, balance } = report;
  const currentYear = localDate().slice(0, 4);
  const label = (d) =>
    from.startsWith(currentYear) && to.startsWith(currentYear)
      ? short(d)
      : display(d).slice(2);
  $("#cl-period").textContent = label(from) + " – " + label(to);
  $(".cl-hero-content").innerHTML =
    `本期结余（元）<div class="cl-balance">${balance < 0 ? "−" : ""}${num(balance)}</div><div class="cl-stats"><div>上次结余<b>${money(opening)}</b></div><div>本期收款<b>${num(income)}</b></div><div>${net < 0 ? "净退费" : "净支出"}<b>${num(net)}</b></div></div>`;
  for (const el of document.querySelectorAll("nav [data-action]"))
    el.setAttribute(
      "aria-current",
      el.dataset.action === page ? "page" : "false",
    );
  const overdue =
    book.rows.length &&
    book.changed > (book.backedUp || 0) &&
    Date.now() - (book.backedUp || book.remindFrom) >= 7 * 86400000;
  $("#reminder").innerHTML = overdue
    ? '<button data-action="backup">有更新尚未备份 · 立即备份</button>'
    : "";
  content.innerHTML =
    `<div class="cl-section">${page === "list" ? "收支明细" : "分类汇总"}<span>共 ${report.rows.length} 笔</span></div>` +
    (page === "list" ? details() : summary());
}
function period() {
  const firstDay = book.rows[0]?.date || localDate();
  const ranges = [
    month(),
    month(-1),
    {
      from: book.rows.reduce((d, r) => (r.date < d ? r.date : d), firstDay),
      to: book.rows.reduce((d, r) => (r.date > d ? r.date : d), firstDay),
    },
  ];
  const form = dialog(
    "周转时间",
    `<div class="cl-options"><button type="button">本月</button><button type="button">上月</button><button type="button">全部记录</button></div><label>开始日期<input type="date" name="start" value="${book.from}"></label><label>结束日期<input type="date" name="end" value="${book.to}"></label>`,
    "查看账本",
    () => {
      if (!preview()) return;
      commit(
        {
          ...book,
          from: start.value,
          to: end.value,
          autoMonth:
            start.value === ranges[0].from && end.value === ranges[0].to,
        },
        "",
        false,
      );
    },
  );
  const { start, end } = form.elements;
  function preview() {
    if (
      !validDate(start.value) ||
      !validDate(end.value) ||
      start.value > end.value
    ) {
      message("请选择有效的起止日期。", true);
      return false;
    }
    const s = summarize({ ...book, from: start.value, to: end.value });
    message(
      `共 ${s.rows.length} 笔。开始日期前的记录自动计入上次结余（${money(s.carry)} 元）。`,
    );
    return true;
  }
  form.querySelectorAll(".cl-options button").forEach(
    (el, i) =>
      (el.onclick = () => {
        start.value = ranges[i].from;
        end.value = ranges[i].to;
        preview();
      }),
  );
  form.oninput = preview;
  preview();
}

function editor(old, opening = old?.kind === "opening") {
  let kind = old?.kind || (opening ? "opening" : "expense");
  let negative = old?.cents < 0;
  const choices = opening ? ["剩余", "欠款"] : ["支出", "收款", "退费"];
  const selected = {
    expense: book.categories.expense[0],
    income: book.categories.income[0],
  };
  if (old && !opening) selected[categoryType(kind)] = old.cat;
  const form = dialog(
    opening ? "初始结余" : old ? "编辑记录" : "记一笔",
    `
    <div class="cl-types">${choices.map((t) => `<button type="button">${t}</button>`).join("")}</div>
    <label class="cl-amount">¥<input aria-label="金额" name="price" maxlength="11" inputmode="decimal" placeholder="0.00" autocomplete="off"></label>
    <div class="cl-options" aria-label="类别" hidden></div>
    <label hidden id="custom">新类别<input name="category" placeholder="输入类别名称" maxlength="16"></label>
    <label>项目<input name="project" placeholder="默认使用类别名称" maxlength="40"></label>
    <label>日期<input name="day" type="date"></label>
    <label>备注<input name="memo" placeholder="选填" maxlength="120"></label>
    `,
    old ? "保存修改" : "保存",
    save,
  );
  const { day, price, category, project, memo } = form.elements;
  day.value = old?.date || (opening ? book.from : localDate());
  price.value = old ? (Math.abs(old.cents) / 100).toFixed(2) : "";
  project.value = old?.name || "";
  memo.value = old?.note || "";
  function currentCat() {
    return opening
      ? "结余"
      : selected[categoryType(kind)] || category.value.trim();
  }
  function suggested() {
    return opening
      ? "上次结余"
      : currentCat() + (kind === "refund" ? "退费" : "");
  }
  function notice() {
    const outside = day.value && (day.value < book.from || day.value > book.to);
    if (outside && old) {
      message(
        day.value < book.from
          ? "这笔记录计入上次结余，修改后仍保留当前周转时间。"
          : "这笔记录晚于结束日期，保存后不会显示在本期。",
      );
      return;
    }
    message(
      outside
        ? "保存后会扩展周转时间，包含这笔记录。"
        : opening
          ? "只需填写一次。此后各期会自动结转。"
          : kind === "refund"
            ? "退费会抵扣所选类别的支出。"
            : "",
    );
  }
  function select(control) {
    const auto = !project.value || project.value === suggested();
    control?.();
    if (auto) project.value = suggested();
    form
      .querySelectorAll(".cl-types button")
      .forEach((b, i) =>
        b.setAttribute(
          "aria-pressed",
          opening ? i === Number(negative) : types[kind] === choices[i],
        ),
      );
    if (!opening) {
      const list = $(".cl-options"),
        type = categoryType(kind),
        categories = book.categories[type];
      list.hidden = false;
      list.innerHTML = [...categories, ""]
        .map(
          (cat) =>
            `<button type="button" aria-pressed="${cat === selected[type]}">${escape(cat || "＋ 新类别")}</button>`,
        )
        .join("");
      list.querySelectorAll("button").forEach(
        (b, i) =>
          (b.onclick = () => {
            select(() => {
              selected[type] = categories[i] || "";
            });
            if (!selected[type]) category.focus();
          }),
      );
      $("#custom").hidden = !!selected[type];
      if (!selected[type] && auto) project.value = "";
    }
    notice();
  }
  form.querySelectorAll(".cl-types button").forEach(
    (b, i) =>
      (b.onclick = () =>
        select(() => {
          if (opening) negative = i === 1;
          else kind = ["expense", "income", "refund"][i];
        })),
  );
  day.oninput = notice;
  project.onfocus = () => project.select();
  select();
  if (old) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "cl-remove";
    button.textContent = "删除这笔记录";
    button.onclick = () => {
      if (
        confirm(
          `删除「${old.name}」${money(old.cents)} 元？此操作会影响之后的结余。`,
        )
      )
        commit(
          { ...book, rows: book.rows.filter((r) => r.id !== old.id) },
          "已删除",
        );
    };
    form.append(button);
  }
  function save() {
    const cents = parseCents(price.value),
      cat = currentCat();
    if (!cents) {
      message("请输入大于 0 的金额，整数最多 8 位，小数最多 2 位。", true);
      price.focus();
      return;
    }
    if (!validDate(day.value)) {
      message("请选择有效日期。", true);
      return;
    }
    if (!cat) {
      message("请填写类别名称。", true);
      return;
    }
    if (
      !opening &&
      (cat === "结余" ||
        book.categories[kind === "income" ? "expense" : "income"].includes(cat))
    ) {
      message("类别与另一种收支类型重名，请换个名称。", true);
      return;
    }
    const record = {
      id: old?.id || crypto.randomUUID(),
      date: day.value,
      cat,
      kind,
      name: project.value.trim() || suggested(),
      note: memo.value.trim(),
      cents: (opening ? negative : kind === "expense") ? -cents : cents,
    };
    let next;
    try {
      next = upsert(book, record);
    } catch {
      message("请检查金额、项目、类别和备注格式。", true);
      return;
    }
    if (!old) page = "list";
    commit(next, "已保存到本机");
  }
  price.focus({ preventScroll: true });
  price.select();
}
function installGuide() {
  dialog(
    "添加到主屏幕",
    `<ol class="cl-steps">
      <li>用 iPhone 的 Safari 打开账本，点 ${icon("ios-share")}「分享」。如果没看到，先点「…」。</li>
      <li>选择「添加到主屏幕」。如有「作为网页 App 打开」选项，请开启，再点「添加」。</li>
      <li>回到主屏幕，联网点开「照护账本」。右上角「…」里显示「离线可用」后，断网也能记账。</li>
    </ol>
    <p class="cl-text">Safari 和主屏幕图标打开的账本可能各自保存数据。以后请固定从主屏幕进入。${book.rows.length ? "请先备份这里的记录，再到主屏幕的空账本里恢复。" : ""}</p>
    ${book.rows.length ? '<button type="button" data-action="backup" class="cl-main">备份全部记录</button>' : ""}`,
  );
}
function settings() {
  const opening = book.rows.find((r) => r.kind === "opening");
  const action = (id, symbol, title, hint) =>
    `<button type="button" class="cl-row" data-action="${id}"><span class="cl-icon">${icon(symbol)}</span><span class="cl-label">${title}<span class="cl-caption">${hint}</span></span>${icon("chevron-right")}</button>`;
  const offline = navigator.serviceWorker?.controller
    ? "离线可用"
    : "请联网打开，等待离线准备完成";
  dialog(
    "账本设置",
    (standalone ? "" : action(
      "install",
      "ios-share",
      "添加到 iPhone 主屏幕",
      "查看安装步骤和离线使用说明",
    )) +
    action(
      "opening",
      "history",
      "初始结余",
      opening
        ? display(opening.date) + " · " + money(opening.cents) + " 元"
        : "从已有余额或欠款开始记账",
    ) +
      action(
        "backup",
        "download",
        "备份全部记录",
        book.backedUp
          ? "最近确认备份于 " + localDate(new Date(book.backedUp))
          : "保存为 JSON 文件，可选 iCloud 云盘",
      ) +
      action("import", "upload", "从备份恢复", "导入前可预览笔数和结余") +
      action(
        "excel",
        "file-spreadsheet",
        "导出 Excel",
        "当前所选时间的明细和分类汇总",
      ) +
      `<p class="cl-text"><span id="offline">${offline}</span> · 本机共 ${book.rows.length} 笔<br>账目只保存在当前设备。请固定从主屏幕图标进入，清理网站数据或更换手机前请先备份。每隔 7 天有未备份的修改时，打开账本会提醒你。</p>`,
  );
}
function backup() {
  const file = new File(
    [JSON.stringify(book, null, 2)],
    "照护账本备份_" + localDate() + ".json",
    { type: "application/json" },
  );
  dialog(
    "备份全部记录",
    `<p>共 ${book.rows.length} 笔，包括全部日期、类别和备注。</p><p class="cl-text">文件未加密。请将它存到自己的「文件」或 iCloud 云盘，确认保存后再标记为已备份。</p><div class="actions"><button type="button" id="share-file">${icon("share-2")}保存到文件</button><button type="button" id="download">下载备份</button></div>`,
    "确认已备份",
    () => commit({ ...book, backedUp: Date.now() }, "已更新备份时间", false),
  );
  const mark = $("form .cl-main");
  mark.disabled = true;
  $("#share-file").onclick = async () => {
    if ((await share(file)) !== "cancelled") mark.disabled = false;
  };
  $("#download").onclick = () => {
    download(file);
    mark.disabled = false;
  };
}
function restore() {
  const form = dialog(
    "从备份恢复",
    '<label class="picker">选择 JSON 备份<input type="file" accept=".json,application/json"></label><p class="cl-text">恢复会替换本机账本。建议先备份当前数据。</p>',
    "确认恢复",
    () => {
      if (!pending) return;
      if (
        book.rows.length &&
        !confirm("确定替换本机的 " + book.rows.length + " 笔记录？")
      )
        return;
      page = "list";
      commit(
        { ...pending, autoMonth: false, backedUp: 0, remindFrom: Date.now() },
        "已恢复 " + pending.rows.length + " 笔",
      );
    },
  );
  const submit = form.querySelector(".cl-main");
  submit.disabled = true;
  let pending;
  const input = form.querySelector("input");
  input.onchange = async () => {
    const file = input.files[0];
    pending = null;
    submit.disabled = true;
    if (!file) return;
    try {
      if (file.size > 15000000) throw Error();
      const imported = validate(JSON.parse(await file.text()));
      if (file !== input.files[0] || !form.isConnected) return;
      pending = imported;
      message(
        `备份共 ${pending.rows.length} 笔，全部记录结余 ${money(sum(pending.rows))} 元。恢复后显示 ${display(pending.from)} – ${display(pending.to)}。`,
      );
      submit.disabled = false;
    } catch {
      message("无法读取这份备份，请选择有效的账本 JSON 文件。", true);
    }
  };
}
async function exportReport(type) {
  const image = type === "image";
  const form = dialog(
    image ? "分享总结" : "导出 Excel",
    '<div class="preview">正在生成…</div>',
  );
  try {
    const file = await (image
      ? summaryImage(report, $("canvas"))
      : workbook(report));
    if (!form.isConnected) return;
    fileURL = URL.createObjectURL(file);
    $(".preview").innerHTML =
      (image
        ? `<img alt="分类汇总预览" src="${fileURL}">`
        : `<p>${display(report.from)} – ${display(report.to)}</p><p class="cl-text">包含明细、分类汇总和合计，共 ${report.rows.length} 笔。</p>`) +
      `<div class="actions"><button type="button" id="share-file">${icon("share-2")}分享</button><button type="button" id="download">${icon("download")}下载${image ? "图片" : "Excel"}</button></div>`;
    $("#share-file").hidden = !navigator.canShare?.({ files: [file] });
    $("#share-file").onclick = () => share(file);
    $("#download").onclick = () => download(file);
  } catch {
    if (form.isConnected)
      message("生成失败，请检查本机剩余空间或联网重新打开。", true);
  }
}
phone.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const { action, edit, cat } = button.dataset;
  if (edit) editor(book.rows.find((r) => r.id === edit));
  if (cat !== undefined) {
    expanded = expanded === +cat ? null : +cat;
    render();
  }
  switch (action) {
    case "list":
    case "summary":
      page = action;
      expanded = null;
      render();
      view.scrollTop = 0;
      break;
    case "opening":
      editor(
        book.rows.find((r) => r.kind === "opening"),
        true,
      );
      break;
    case "add":
      editor();
      break;
    case "period":
      period();
      break;
    case "settings":
      settings();
      break;
    case "install":
      installGuide();
      break;
    case "backup":
      backup();
      break;
    case "import":
      restore();
      break;
    case "excel":
    case "image":
      exportReport(action);
      break;
  }
});
landscape($("canvas"));
load();
window.addEventListener("storage", (e) => {
  if ((e.key === key || !e.key) && overlay.hidden) load();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && overlay.hidden) load();
});
if ("serviceWorker" in navigator)
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if ($("#offline")) $("#offline").textContent = "离线可用";
  });
if ("serviceWorker" in navigator)
  navigator.serviceWorker
    .register("./sw.js")
    .catch(() => toast("离线功能尚未就绪，请联网重试。"));
