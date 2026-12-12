import { money, num } from "./ledger.js";

export function download(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export async function share(file) {
  if (!navigator.canShare?.({ files: [file] })) {
    download(file);
    return "download";
  }
  try {
    await navigator.share({ files: [file] });
    return "shared";
  } catch (err) {
    if (err.name === "AbortError") return "cancelled";
    download(file);
    return "download";
  }
}
export const filename = (s, ext) => `照护账本_${s.from}_${s.to}.${ext}`;
export async function workbook(s) {
  if (!window.ExcelJS)
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.onload = resolve;
      script.onerror = reject;
      script.src = "./vendor/exceljs.min.js";
      document.head.append(script);
    });
  const wb = new window.ExcelJS.Workbook();
  const ws = wb.addWorksheet("收支明细", {
    views: [{ state: "frozen", ySplit: 2 }],
    pageSetup: { fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  ws.columns = [16, 25, 20, 18, 32].map((width) => ({ width }));
  ws.mergeCells("A1:E1");
  ws.getCell("A1").value = `周转时间  ${s.from} ～ ${s.to}`;
  ws.getCell("A1").font = { size: 16, bold: true };
  ws.getCell("A1").alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 34;
  function header(values) {
    const row = ws.addRow(values);
    row.height = 24;
    row.eachCell((cell) => {
      cell.font = { bold: true };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFD9E4E1" },
      };
    });
  }
  const format = "#,##0.00;[Red]-#,##0.00;0.00";
  header(["时间", "项目", "类别", "金额", "备注"]);
  const entries = s.prior.length
    ? [
        {
          date: s.from,
          name: "上次结余",
          cat: "结余",
          cents: s.carry,
          note: "由此前记录自动计算",
        },
        ...s.rows,
      ]
    : s.rows;
  for (const r of entries) {
    const row = ws.addRow([r.date, r.name, r.cat, r.cents / 100, r.note]);
    row.height =
      21 *
      Math.max(
        1,
        Math.ceil(r.note.length / 15),
        Math.ceil(r.name.length / 12),
        Math.ceil(r.cat.length / 9),
      );
    row.getCell(4).numFmt = format;
    row.eachCell((cell) => {
      cell.alignment = { vertical: "middle", wrapText: true };
      cell.border = { bottom: { style: "thin", color: { argb: "FFE0E5E4" } } };
    });
  }
  const end = ws.rowCount;
  ws.addRow([]);
  header([null, "类别", "金额"]);
  const first = ws.rowCount + 1;
  for (const g of s.groups) {
    const row = ws.addRow([null, g.cat]);
    const n = row.number;
    row.height = 22;
    row.getCell(3).value = {
      formula: `SUMPRODUCT(--EXACT($C$3:$C$${end},B${n}),$D$3:$D$${end})`,
      result: g.value / 100,
    };
    row.getCell(3).numFmt = format;
  }
  const last = ws.rowCount;
  const total = ws.addRow([
    null,
    "合计",
    last < first
      ? 0
      : { formula: `SUM(C${first}:C${last})`, result: s.balance / 100 },
  ]);
  total.getCell(3).numFmt = format;
  total.font = { bold: true };
  total.height = 24;
  return new File([await wb.xlsx.writeBuffer()], filename(s, "xlsx"), {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
export async function summaryImage(s, landscape) {
  const canvas = document.createElement("canvas");
  const width = 400,
    height = 332 + 48 * s.groups.length;
  const scale = Math.min(3, 8000 / height);
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(landscape, 0, 0, width, 164);
  function label(
    text,
    x,
    y,
    size = 16,
    color = "#1a2c27",
    weight = 500,
    max = 350,
  ) {
    ctx.font =
      weight +
      " " +
      size +
      "px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.textAlign = x > 200 ? "right" : "left";
    ctx.fillStyle = color;
    ctx.fillText(text, x, y, max);
  }
  label("照护账本", 24, 37, 20, "#fff", 650);
  label(s.from + "  ～  " + s.to, 24, 65, 14, "#e6f4ef");
  label("本期结余（元）", 24, 99, 14, "#e6f4ef");
  label((s.balance < 0 ? "−" : "") + num(s.balance), 24, 141, 34, "#fff", 650);
  label("分类汇总", 24, 202, 18, "#1a2c27", 650);
  label(s.rows.length + " 笔记录", 376, 202, 14, "#60706a");
  let y = 234;
  for (const g of s.groups) {
    ctx.fillStyle = "#e3eae6";
    ctx.fillRect(24, y - 19, 352, 1);
    label(
      g.cat === "结余" ? "上次结余" : g.cat,
      24,
      y + (g.refund ? 1 : 11),
      16,
      "#1a2c27",
      500,
      198,
    );
    if (g.refund)
      label(
        "含退费 " + num(g.refund) + " 元",
        24,
        y + 19,
        12,
        "#61716b",
        400,
        190,
      );
    label(
      money(g.value),
      376,
      y + 11,
      17,
      g.value > 0 ? "#137365" : "#1a2c27",
      600,
      149,
    );
    y += 48;
  }
  ctx.fillStyle = "#f0f7f4";
  ctx.fillRect(0, y - 12, width, 110);
  label("本期收款", 24, y + 16, 14, "#536962");
  label(num(s.income) + " 元", 376, y + 16, 15);
  label(s.net < 0 ? "净退费" : "净支出", 24, y + 44, 14, "#536962");
  label(num(s.net) + " 元", 376, y + 44, 15);
  label(s.balance < 0 ? "还差" : "剩余", 24, y + 76, 17, "#125b50", 650);
  label(num(s.balance) + " 元", 376, y + 76, 17, "#125b50", 650);
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw Error("无法生成图片");
  return new File([blob], filename(s, "png"), { type: "image/png" });
}
