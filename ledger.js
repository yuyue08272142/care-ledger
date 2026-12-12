export function localDate(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export function month(offset = 0, base = new Date()) {
  const y = base.getFullYear(),
    m = base.getMonth() + offset;
  return {
    from: localDate(new Date(y, m, 1)),
    to: localDate(new Date(y, m + 1, 0)),
  };
}
export function emptyLedger() {
  return {
    version: 1,
    autoMonth: true,
    ...month(),
    categories: {
      expense: ["住院费", "护工费", "日常开支"],
      income: ["家人转入", "其他收款"],
    },
    rows: [],
  };
}
export const categoryType = (kind) =>
  kind === "income" ? "income" : "expense";
export function parseCents(value) {
  const normalized = value
    .trim()
    .replace("。", ".")
    .replace(/^(\d+),(\d{1,2})$/, "$1.$2");
  if (!/^\d{1,8}(\.\d{0,2})?$/.test(normalized)) return null;
  const [whole, decimal = ""] = normalized.split(".");
  return Number(whole) * 100 + Number(decimal.padEnd(2, "0")) || null;
}
export const num = (cents) =>
  (Math.abs(cents) / 100).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export const money = (cents) =>
  (cents < 0 ? "−" : cents > 0 ? "+" : "") + num(cents);
export const sum = (rows) => rows.reduce((s, r) => s + r.cents, 0);
export function validDate(day) {
  return (
    typeof day === "string" &&
    /^[1-9]\d{3}-\d{2}-\d{2}$/.test(day) &&
    localDate(new Date(day + "T12:00:00")) === day
  );
}
function validText(s, len) {
  return typeof s === "string" && s.length <= len && !/[\x00-\x1f]/.test(s);
}
export function validate(book) {
  const fail = () => {
    throw new Error("账本格式或内容有误，请检查备份文件。");
  };
  if (
    book?.version !== 1 ||
    !validDate(book.from) ||
    !validDate(book.to) ||
    book.from > book.to ||
    !Array.isArray(book.rows)
  )
    fail();
  if (book.autoMonth !== undefined && typeof book.autoMonth !== "boolean")
    fail();
  for (const field of ["changed", "backedUp", "remindFrom"])
    if (
      book[field] !== undefined &&
      (!Number.isSafeInteger(book[field]) ||
        book[field] < 0 ||
        book[field] > 8640000000000000)
    )
      fail();
  const names = new Set(["结余"]);
  for (const k of ["expense", "income"]) {
    const list = book.categories?.[k];
    if (!Array.isArray(list) || !list.length) fail();
    for (const cat of list) {
      if (
        !validText(cat, 16) ||
        !cat.trim() ||
        cat.trim() !== cat ||
        names.has(cat)
      )
        fail();
      names.add(cat);
    }
  }
  const ids = new Set();
  let opening = false,
    volume = 0;
  for (const r of book.rows) {
    if (
      !r ||
      !validDate(r.date) ||
      !validText(r.id, 64) ||
      !/^[a-zA-Z0-9_-]+$/.test(r.id) ||
      ids.has(r.id) ||
      !validText(r.name, 40) ||
      !r.name.trim() ||
      !validText(r.note, 120) ||
      !Number.isInteger(r.cents) ||
      !r.cents ||
      Math.abs(r.cents) > 9999999999
    )
      fail();
    ids.add(r.id);
    volume += Math.abs(r.cents);
    if (!Number.isSafeInteger(volume)) fail();
    if (r.kind === "opening") {
      if (opening || r.cat !== "结余") fail();
      opening = true;
    } else if (
      !["expense", "income", "refund"].includes(r.kind) ||
      !book.categories[categoryType(r.kind)].includes(r.cat) ||
      r.cents < 0 !== (r.kind === "expense")
    )
      fail();
  }
  return book;
}
export function summarize(book) {
  const { from, to } = book;
  const sorted = book.rows
    .filter((r) => r.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date));
  const prior = sorted.filter((r) => r.date < from);
  const rows = sorted.slice(prior.length);
  const initial = rows.filter((r) => r.kind === "opening");
  const carry = sum(prior);
  const opening = carry + sum(initial);
  const income = sum(rows.filter((r) => r.kind === "income"));
  const gross = Math.abs(sum(rows.filter((r) => r.kind === "expense")));
  const refund = sum(rows.filter((r) => r.kind === "refund"));
  const net = gross - refund;
  const balance = opening + income - net;
  const groups = [];
  if (prior.length || initial.length)
    groups.push({
      cat: "结余",
      value: opening,
      rows: initial,
      carry,
      hasPrior: prior.length > 0,
    });
  for (const cat of [...book.categories.income, ...book.categories.expense]) {
    const entries = rows.filter((r) => r.cat === cat);
    if (entries.length)
      groups.push({
        cat,
        value: sum(entries),
        rows: entries,
        refund: sum(entries.filter((r) => r.kind === "refund")),
      });
  }
  return {
    rows,
    prior,
    opening,
    income,
    gross,
    refund,
    net,
    balance,
    groups,
    carry,
    from,
    to,
  };
}
export function description({ income, gross, refund, opening, balance }) {
  return `本期收款 ${num(income)} 元，支出 ${num(gross)} 元${refund ? "，退费 " + num(refund) + " 元" : ""}。${opening ? "计入上次结余后，" : ""}${balance < 0 ? "还差 " + num(balance) + " 元。" : balance > 0 ? "剩余 " + num(balance) + " 元。" : "收支正好相抵。"}`;
}
export function upsert(book, record) {
  const rows = book.rows.filter((r) => r.id !== record.id);
  const adding = rows.length === book.rows.length;
  rows.push(record);
  const type = categoryType(record.kind);
  const categories = { ...book.categories };
  if (record.kind !== "opening" && !categories[type].includes(record.cat))
    categories[type] = [...categories[type], record.cat];
  const next = { ...book, rows, categories };
  // A correction made from the carry-over details must not change the report period.
  if (adding && (record.date < book.from || record.date > book.to)) {
    if (record.date < book.from) next.from = record.date;
    if (record.date > book.to) next.to = record.date;
    next.autoMonth = false;
  }
  return validate(next);
}
